use tauri::{
    plugin::{PluginHandle, TauriPlugin},
    Manager, Wry,
};

struct CameraAccess(PluginHandle<Wry>);

pub fn init() -> TauriPlugin<Wry> {
    tauri::plugin::Builder::new("companion-camera-access")
        .setup(|app, api| {
            let plugin =
                api.register_android_plugin("io.pomofi.poffocompanion", "CameraAccessPlugin")?;
            app.manage(CameraAccess(plugin));
            Ok(())
        })
        .build()
}

#[tauri::command]
pub async fn companion_open_camera_settings(
    caller: tauri::Webview,
    app: tauri::AppHandle,
) -> Result<(), String> {
    super::ensure_local_webview(&caller)?;
    app.state::<CameraAccess>()
        .0
        .run_mobile_plugin_async("openSettings", ())
        .await
        .map_err(|error| error.to_string())
}
