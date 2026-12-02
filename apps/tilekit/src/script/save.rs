#[path = "save/store.rs"]
mod store;

use super::*;
use mlua::Value;
use serde_json::{Map, Number, Value as Json};

const MAX_BYTES: usize = 256 * 1024;
const MAX_DEPTH: usize = 32;
const MAX_ITEMS: usize = 16_384;
const TOO_LARGE: &str = "저장 데이터는 256 KiB 이하여야 합니다.";
const TOO_MANY: &str = "저장 데이터는 값 16,384개 이하여야 합니다.";
const TOO_DEEP: &str = "저장 데이터는 순환 참조 없이 32단계 이하여야 합니다.";
const INVALID_DATA: &str = "저장 데이터 형식이 잘못되었습니다.";

#[cfg(target_arch = "wasm32")]
pub(crate) fn has_record(name: &str) -> Result<bool, String> {
    if !modules::valid_path(name) {
        return Err("Luau 진입 파일 경로가 잘못되었습니다.".into());
    }
    Ok(store::Store::for_project(name).read()?.is_some())
}

pub(super) fn install(
    lua: &Lua,
    engine: &Table,
    state: &Rc<RefCell<HostState>>,
    name: &str,
) -> mlua::Result<()> {
    let api = lua.create_table()?;
    let store = Rc::new(store::Store::for_project(name));
    let read_store = store.clone();
    let read_state = state.clone();
    api.set(
        "read",
        lua.create_function(move |lua, ()| {
            if read_state.borrow().in_pure_read() {
                return Ok((
                    None,
                    Some("순수 계산 중에는 저장 데이터를 읽을 수 없습니다."),
                ));
            }
            match read_store
                .read()
                .and_then(|data| data.as_deref().map(|data| decode(lua, data)).transpose())
            {
                Ok(table) => Ok((table, None)),
                Err(error) => Ok((None, Some(error))),
            }
        })?,
    )?;
    let write_state = state.clone();
    api.set(
        "write",
        lua.create_function(move |_, value: Value| {
            let state = write_state.borrow();
            if state.phase != Phase::Running || state.in_pure_read() {
                return Ok((
                    false,
                    Some("게임 실행 중의 입력 또는 효과에서 저장할 수 있습니다."),
                ));
            }
            drop(state);
            match encode(value).and_then(|data| store.write(&data)) {
                Ok(()) => Ok((true, None)),
                Err(error) => Ok((false, Some(error))),
            }
        })?,
    )?;
    api.set_readonly(true);
    engine.set("save", api)
}

struct Limits {
    bytes: usize,
    items: usize,
}

impl Limits {
    fn new() -> Self {
        Self {
            bytes: MAX_BYTES,
            items: MAX_ITEMS,
        }
    }

    fn visit(&mut self, depth: usize) -> Result<(), &'static str> {
        if depth > MAX_DEPTH {
            return Err(TOO_DEEP);
        }
        self.items = self.items.checked_sub(1).ok_or(TOO_MANY)?;
        self.reserve(1)
    }

    fn reserve(&mut self, bytes: usize) -> Result<(), &'static str> {
        self.bytes = self.bytes.checked_sub(bytes).ok_or(TOO_LARGE)?;
        Ok(())
    }
}

fn encode(value: Value) -> Result<String, &'static str> {
    if !matches!(value, Value::Table(_)) {
        return Err("저장할 데이터는 일반 Luau 테이블이어야 합니다.");
    }
    let data = to_json(value, 1, &mut Limits::new())?.to_string();
    if data.len() > MAX_BYTES {
        return Err(TOO_LARGE);
    }
    Ok(data)
}

fn to_json(value: Value, depth: usize, limits: &mut Limits) -> Result<Json, &'static str> {
    limits.visit(depth)?;
    match value {
        Value::Boolean(value) => Ok(Json::Bool(value)),
        Value::Integer(value) => Ok(Json::Number(value.into())),
        Value::Number(value) => Number::from_f64(value)
            .map(Json::Number)
            .ok_or("저장할 숫자는 유한해야 합니다."),
        Value::String(value) => Ok(Json::String(text(value, limits)?)),
        Value::Table(value) if value.metatable().is_none() => table_to_json(value, depth, limits),
        _ => Err("일반 테이블, 불리언, 유한한 숫자와 UTF-8 문자열만 저장할 수 있습니다."),
    }
}

fn text(value: mlua::LuaString, limits: &mut Limits) -> Result<String, &'static str> {
    let value = value
        .to_str()
        .map_err(|_| "저장할 문자열은 UTF-8이어야 합니다.")?;
    // Escape sequences can make the final JSON larger. Check its exact size after encoding.
    limits.reserve(value.len())?;
    Ok(value.to_owned())
}

fn table_to_json(table: Table, depth: usize, limits: &mut Limits) -> Result<Json, &'static str> {
    let mut fields = Map::new();
    let mut items = Vec::new();
    for pair in table.pairs::<Value, Value>() {
        let (key, value) = pair.map_err(|_| INVALID_DATA)?;
        let value = to_json(value, depth + 1, limits)?;
        match key {
            Value::String(key) if items.is_empty() => {
                fields.insert(text(key, limits)?, value);
            }
            Value::Integer(index) if fields.is_empty() && index > 0 => items.push((index, value)),
            _ => return Err("테이블에는 문자열 키 또는 1부터 연속된 배열 인덱스를 사용하세요."),
        }
    }
    if items.is_empty() {
        return Ok(Json::Object(fields));
    }
    items.sort_unstable_by_key(|&(index, _)| index);
    if !items
        .iter()
        .zip(1..)
        .all(|((index, _), expected)| *index == expected)
    {
        return Err("배열 인덱스는 1부터 빈 칸 없이 이어져야 합니다.");
    }
    Ok(Json::Array(
        items.into_iter().map(|(_, value)| value).collect(),
    ))
}

fn decode(lua: &Lua, data: &str) -> Result<Table, &'static str> {
    if data.len() > MAX_BYTES {
        return Err(TOO_LARGE);
    }
    let data = serde_json::from_str(data).map_err(|_| INVALID_DATA)?;
    match from_json(lua, data, 1, &mut Limits::new())? {
        Value::Table(table) => Ok(table),
        _ => Err(INVALID_DATA),
    }
}

fn from_json(
    lua: &Lua,
    data: Json,
    depth: usize,
    limits: &mut Limits,
) -> Result<Value, &'static str> {
    limits.visit(depth)?;
    let lua_error = |_| "Luau 메모리에 저장 데이터를 읽을 수 없습니다.";
    match data {
        Json::Array(items) => {
            let table = lua.create_table().map_err(lua_error)?;
            for (index, item) in items.into_iter().enumerate() {
                table
                    .raw_set(index + 1, from_json(lua, item, depth + 1, limits)?)
                    .map_err(lua_error)?;
            }
            Ok(Value::Table(table))
        }
        Json::Object(fields) => {
            let table = lua.create_table().map_err(lua_error)?;
            for (key, item) in fields {
                table
                    .raw_set(key, from_json(lua, item, depth + 1, limits)?)
                    .map_err(lua_error)?;
            }
            Ok(Value::Table(table))
        }
        Json::Bool(value) => Ok(Value::Boolean(value)),
        Json::Number(value) => value.as_f64().map(Value::Number).ok_or(INVALID_DATA),
        Json::String(value) => lua
            .create_string(value)
            .map(Value::String)
            .map_err(lua_error),
        Json::Null => Err(INVALID_DATA),
    }
}

#[cfg(test)]
#[path = "save/tests.rs"]
mod tests;
