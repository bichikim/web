use super::*;

const MAX_MODULES: usize = 64;
const MAX_IMPORT_DEPTH: usize = 32;
const MAX_PATH_BYTES: usize = 240;

#[cfg(test)]
#[path = "tests/modules.rs"]
mod tests;

pub(super) fn validate(entry: &str, modules: &[(String, String)]) -> Result<(), String> {
    if modules.len() > MAX_MODULES {
        return Err("프로젝트의 Luau 모듈은 64개 이하여야 합니다.".into());
    }
    let mut paths = BTreeSet::from([entry]);
    for (path, source) in modules {
        if !valid_path(path) || !paths.insert(path) {
            return Err(format!("Luau 모듈 경로가 잘못되었거나 중복됩니다: {path}"));
        }
        if source.len() > MAX_SOURCE_BYTES {
            return Err(format!("{path}: 스크립트 크기는 64 KiB 이하여야 합니다."));
        }
    }
    if !valid_path(entry) {
        return Err(format!("Luau 진입 파일 경로가 잘못되었습니다: {entry}"));
    }
    Ok(())
}

fn valid_segment(segment: &str) -> bool {
    !segment.is_empty()
        && segment
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'_' | b'-'))
}

pub(super) fn valid_path(path: &str) -> bool {
    path.len() <= MAX_PATH_BYTES
        && path
            .strip_suffix(".luau")
            .is_some_and(|stem| stem.split('/').all(valid_segment))
}

fn resolve(from: &str, request: &str) -> Option<String> {
    if request.len() > MAX_PATH_BYTES || !(request.starts_with("./") || request.starts_with("../"))
    {
        return None;
    }
    let mut path: Vec<_> = from
        .rsplit_once('/')
        .map_or_else(Vec::new, |(parent, _)| parent.split('/').collect());
    let request = request.strip_suffix(".luau").unwrap_or(request);
    for segment in request.split('/') {
        match segment {
            "." => {}
            ".." => {
                path.pop()?;
            }
            segment if valid_segment(segment) => path.push(segment),
            _ => return None,
        }
    }
    let path = path.join("/") + ".luau";
    valid_path(&path).then_some(path)
}

pub(super) fn load_entry(
    lua: &Lua,
    name: &str,
    source: &str,
    modules: Vec<(String, String)>,
) -> mlua::Result<Function> {
    let loader = Rc::new(Loader {
        sources: modules.into_iter().collect(),
        cache: lua.create_table()?,
        loading: RefCell::new(BTreeSet::new()),
        globals: lua.globals(),
    });
    loader.chunk(lua, name, source)?.call(())
}

struct Loader {
    sources: BTreeMap<String, String>,
    cache: Table,
    loading: RefCell<BTreeSet<String>>,
    globals: Table,
}

impl Loader {
    fn chunk(self: &Rc<Self>, lua: &Lua, name: &str, source: &str) -> mlua::Result<Function> {
        let env = lua.create_table()?;
        let metatable = lua.create_table()?;
        metatable.raw_set("__index", &self.globals)?;
        metatable.set_readonly(true);
        env.set_metatable(Some(metatable))?;
        let loader = Rc::clone(self);
        let from = name.to_owned();
        env.raw_set(
            "require",
            lua.create_function(move |lua, request: mlua::Value| {
                let mlua::Value::String(request) = request else {
                    return Err(mlua::Error::runtime("require 경로는 문자열이어야 합니다."));
                };
                let request = request.to_str()?;
                loader.require(lua, &from, request.as_ref())
            })?,
        )?;
        env.set_readonly(true);
        // Match the Luau sandbox's built-in fast calls in each immutable module environment.
        env.set_safeenv(true);
        lua.load(source)
            .set_name(format!("@assets/{name}"))
            .set_mode(ChunkMode::Text)
            .set_environment(env)
            .into_function()
    }

    fn require(self: &Rc<Self>, lua: &Lua, from: &str, request: &str) -> mlua::Result<mlua::Value> {
        let path = resolve(from, request).ok_or_else(|| {
            mlua::Error::runtime(format!("{from}: 허용된 프로젝트 상대 경로를 사용하세요."))
        })?;
        let source = self.sources.get(&path).ok_or_else(|| {
            mlua::Error::runtime(format!("{from}: Luau 모듈을 찾을 수 없습니다: {path}"))
        })?;
        let cached = self.cache.raw_get::<mlua::Value>(path.as_str())?;
        if !cached.is_nil() {
            return Ok(cached);
        }
        {
            let mut loading = self.loading.borrow_mut();
            if loading.contains(&path) {
                return Err(mlua::Error::runtime(format!("순환 require: {path}")));
            }
            if loading.len() >= MAX_IMPORT_DEPTH {
                return Err(mlua::Error::runtime("require 깊이 한도를 초과했습니다."));
            }
            loading.insert(path.clone());
        }
        let result = self
            .chunk(lua, &path, source)
            .and_then(|chunk| chunk.call::<mlua::Value>(()));
        self.loading.borrow_mut().remove(&path);
        let value = result?;
        if value.is_nil() {
            return Err(mlua::Error::runtime(format!(
                "{path}: 모듈은 값을 반환해야 합니다."
            )));
        }
        self.cache.raw_set(path.as_str(), value.clone())?;
        Ok(value)
    }
}
