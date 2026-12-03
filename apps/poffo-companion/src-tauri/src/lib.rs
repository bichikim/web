use tauri::Manager;

mod companion;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            app.manage(companion::Companion::new()?);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            companion::companion_signed_in,
            companion::companion_request_code,
            companion::companion_sign_in,
            companion::companion_sign_out,
            companion::companion_reply,
            companion::companion_cancel
        ])
        .run(tauri::generate_context!())
        .expect("Poffo Companion failed to start");
}
