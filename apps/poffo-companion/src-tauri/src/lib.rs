use tauri::Manager;

#[cfg(target_os = "android")]
mod camera_access;
mod companion;
mod display_refresh_rate;
#[cfg(target_os = "android")]
mod puppet_surface;
mod session_storage;

#[cfg(target_os = "android")]
fn ensure_local_webview(caller: &tauri::Webview) -> Result<(), String> {
    let url = caller.url().map_err(|error| error.to_string())?;
    if caller.label() == "main"
        && (url.host_str() == Some("tauri.localhost")
            || (cfg!(debug_assertions)
                && url.host_str() == Some("localhost")
                && url.port() == Some(1432)))
    {
        Ok(())
    } else {
        Err("This command belongs to the local Companion window".into())
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default();
    #[cfg(target_os = "android")]
    let builder = builder
        .plugin(camera_access::init())
        .plugin(display_refresh_rate::init())
        .plugin(puppet_surface::init())
        .plugin(session_storage::init());

    let builder = builder.setup(|app| {
        app.manage(companion::Companion::new(app.handle())?);
        Ok(())
    });
    let builder = builder.invoke_handler(tauri::generate_handler![
        #[cfg(target_os = "android")]
        camera_access::companion_open_camera_settings,
        companion::account::companion_account,
        companion::account::companion_saved_archive_scope,
        companion::history::companion_list_memories,
        companion::history::companion_delete_memory,
        companion::account::companion_request_code,
        companion::account::companion_sign_in,
        companion::account::companion_sign_out,
        companion::companion_reply,
        companion::companion_cloud_voice,
        companion::companion_replay_voice,
        companion::companion_voice_catalog,
        companion::history::companion_conversation,
        companion::companion_cancel,
        display_refresh_rate::companion_display_refresh_rate,
        #[cfg(target_os = "android")]
        puppet_surface::puppet_android_attach,
        #[cfg(target_os = "android")]
        puppet_surface::puppet_android_position,
        #[cfg(target_os = "android")]
        puppet_surface::puppet_android_rate,
        #[cfg(target_os = "android")]
        puppet_surface::puppet_android_open,
        #[cfg(target_os = "android")]
        puppet_surface::puppet_android_play,
        #[cfg(target_os = "android")]
        puppet_surface::puppet_android_present,
        #[cfg(target_os = "android")]
        puppet_surface::puppet_android_redraw,
        #[cfg(target_os = "android")]
        puppet_surface::puppet_android_backdrop_blur,
        #[cfg(target_os = "android")]
        puppet_surface::puppet_android_stage_colors,
        #[cfg(target_os = "android")]
        puppet_surface::puppet_android_stage_picture,
        #[cfg(target_os = "android")]
        puppet_surface::puppet_android_close,
    ]);
    builder
        .run(tauri::generate_context!())
        .expect("Poffo Companion failed to start");
}
