#[cfg(target_os = "android")]
pub fn init() -> tauri::plugin::TauriPlugin<tauri::Wry> {
    use tauri::Manager;

    tauri::plugin::Builder::new("display-refresh-rate")
        .setup(|app, api| {
            let handle = api
                .register_android_plugin("io.pomofi.poffocompanion", "DisplayRefreshRatePlugin")?;
            app.manage(handle);
            Ok(())
        })
        .build()
}

#[tauri::command]
pub async fn companion_display_refresh_rate(app: tauri::AppHandle) -> Result<Option<u16>, String> {
    #[cfg(target_os = "android")]
    {
        use tauri::Manager;
        app.state::<tauri::plugin::PluginHandle<tauri::Wry>>()
            .run_mobile_plugin_async("maximumRefreshRate", ())
            .await
            .map_err(|error| error.to_string())
    }
    #[cfg(not(target_os = "android"))]
    {
        let _ = app;
        Ok(None)
    }
}
