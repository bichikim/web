use serde::{Deserialize, Serialize};
use tauri::AppHandle;
#[cfg(target_os = "android")]
use tauri::Manager;

#[derive(Deserialize, Serialize)]
pub struct StoredSession {
    pub origin: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub cookie: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub email: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub otp_admission: Option<String>,
}

#[cfg(target_os = "android")]
struct SessionPlugin(tauri::plugin::PluginHandle<tauri::Wry>);

#[cfg(target_os = "android")]
pub fn init() -> tauri::plugin::TauriPlugin<tauri::Wry> {
    tauri::plugin::Builder::new("companion-session-storage")
        .setup(|app, api| {
            let handle =
                api.register_android_plugin("io.pomofi.poffocompanion", "SessionStoragePlugin")?;
            app.manage(SessionPlugin(handle));
            Ok(())
        })
        .build()
}

pub async fn read(app: &AppHandle) -> Result<Option<StoredSession>, &'static str> {
    #[cfg(target_os = "android")]
    {
        let data: String = app
            .state::<SessionPlugin>()
            .0
            .run_mobile_plugin_async("read", ())
            .await
            .map_err(|_| "session-storage")?;
        if data.is_empty() {
            return Ok(None);
        }
        serde_json::from_str(&data)
            .map(Some)
            .map_err(|_| "session-storage")
    }
    #[cfg(not(target_os = "android"))]
    {
        let _ = app;
        Ok(None)
    }
}

pub async fn write(app: &AppHandle, session: Option<StoredSession>) -> Result<(), &'static str> {
    #[cfg(target_os = "android")]
    {
        let plugin = app.state::<SessionPlugin>();
        match session {
            Some(session) => {
                plugin
                    .0
                    .run_mobile_plugin_async(
                        "write",
                        serde_json::json!({
                            "data": serde_json::to_string(&session).map_err(|_| "session-storage")?
                        }),
                    )
                    .await
            }
            None => plugin.0.run_mobile_plugin_async("clear", ()).await,
        }
        .map_err(|_| "session-storage")
    }
    #[cfg(not(target_os = "android"))]
    {
        let _ = (app, session);
        Ok(())
    }
}
