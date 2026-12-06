const UNAVAILABLE: &str = "게임 저장 공간에 접근할 수 없습니다.";
const READ_FAILED: &str = "저장 데이터를 읽지 못했습니다.";
const WRITE_FAILED: &str = "저장 데이터를 기록하지 못했습니다.";

pub(super) struct Store {
    #[cfg(target_arch = "wasm32")]
    key: String,
    #[cfg(not(target_arch = "wasm32"))]
    path: Option<std::path::PathBuf>,
}

#[cfg(target_arch = "wasm32")]
impl Store {
    pub(super) fn for_project(name: &str) -> Self {
        let name = name.strip_prefix("assets/").unwrap_or(name);
        Self {
            key: format!("tilekit:save:v1:{name}"),
        }
    }

    fn storage() -> Result<web_sys::Storage, &'static str> {
        web_sys::window()
            .and_then(|window| window.local_storage().ok().flatten())
            .ok_or(UNAVAILABLE)
    }

    pub(super) fn read(&self) -> Result<Option<String>, &'static str> {
        Self::storage()?
            .get_item(&self.key)
            .map_err(|_| READ_FAILED)
    }

    pub(super) fn write(&self, data: &str) -> Result<(), &'static str> {
        Self::storage()?
            .set_item(&self.key, data)
            .map_err(|_| WRITE_FAILED)
    }
}

#[cfg(not(target_arch = "wasm32"))]
mod native {
    use super::*;
    use std::env;
    use std::fs::{self, File};
    use std::io::{self, Read, Write};
    use std::path::{Path, PathBuf};
    use std::sync::atomic::{AtomicU64, Ordering};

    impl Store {
        pub(in super::super) fn for_project(name: &str) -> Self {
            let name = name.strip_prefix("assets/").unwrap_or(name);
            let path = if super::super::super::modules::valid_path(name) {
                data_dir().map(|path| path.join("tilekit/saves").join(format!("{name}.json")))
            } else {
                None
            };
            Self { path }
        }

        pub(in super::super) fn read(&self) -> Result<Option<String>, &'static str> {
            let path = self.path.as_deref().ok_or(UNAVAILABLE)?;
            let file = match File::open(path) {
                Ok(file) => file,
                Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok(None),
                Err(_) => return Err(READ_FAILED),
            };
            let mut data = String::new();
            file.take((super::super::MAX_BYTES + 1) as u64)
                .read_to_string(&mut data)
                .map_err(|_| READ_FAILED)?;
            Ok(Some(data))
        }

        pub(in super::super) fn write(&self, data: &str) -> Result<(), &'static str> {
            let path = self.path.as_deref().ok_or(UNAVAILABLE)?;
            replace_file(path, data).map_err(|_| WRITE_FAILED)
        }
    }

    fn data_dir() -> Option<PathBuf> {
        let absolute_env = |name| {
            env::var_os(name)
                .map(PathBuf::from)
                .filter(|path| path.is_absolute())
        };
        if cfg!(target_os = "windows") {
            return absolute_env("LOCALAPPDATA");
        }
        let home = absolute_env("HOME");
        if cfg!(target_os = "macos") {
            return home.map(|path| path.join("Library/Application Support"));
        }
        absolute_env("XDG_DATA_HOME").or_else(|| home.map(|path| path.join(".local/share")))
    }

    fn replace_file(path: &Path, data: &str) -> io::Result<()> {
        static NEXT_TEMP: AtomicU64 = AtomicU64::new(0);
        let parent = path.parent().expect("save file has a parent directory");
        fs::create_dir_all(parent)?;
        let serial = NEXT_TEMP.fetch_add(1, Ordering::Relaxed);
        let temp = parent.join(format!(".save-{}-{serial}.tmp", std::process::id()));
        let mut file = File::create_new(&temp)?;
        let result = file
            .write_all(data.as_bytes())
            .and_then(|()| file.sync_all());
        drop(file);
        let result = result.and_then(|()| fs::rename(&temp, path));
        if result.is_err() {
            let _ = fs::remove_file(&temp);
        }
        result
    }

    #[cfg(test)]
    #[test]
    fn save_file_survives_reopening_and_can_be_replaced() {
        let stamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap();
        let dir = env::temp_dir().join(format!("tilekit-save-{}-{stamp:?}", std::process::id()));
        let path = dir.join("project.luau.json");
        let store = Store {
            path: Some(path.clone()),
        };
        assert_eq!(store.read(), Ok(None));
        store.write(r#"{"coins":1}"#).unwrap();
        let reopened = Store { path: Some(path) };
        assert_eq!(reopened.read().unwrap().as_deref(), Some(r#"{"coins":1}"#));
        reopened.write(r#"{"coins":2}"#).unwrap();
        assert_eq!(store.read().unwrap().as_deref(), Some(r#"{"coins":2}"#));
        fs::remove_dir_all(dir).unwrap();
    }
}
