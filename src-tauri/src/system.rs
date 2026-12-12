// Notifications, the Accessibility permission (macOS), showing the window and quitting.

use tauri::{AppHandle, Manager};
use tauri_plugin_notification::NotificationExt;

#[tauri::command]
pub fn notify(app: AppHandle, title: String, body: String) {
    let _ = app.notification().builder().title(title).body(body).show();
}

#[tauri::command]
pub fn app_version(app: AppHandle) -> String {
    app.package_info().version.to_string()
}

/// Blocking's permission: Accessibility on macOS (tab titles, closing tabs). None elsewhere.
#[tauri::command]
pub async fn access_status() -> Option<bool> {
    #[cfg(target_os = "macos")]
    return Some(crate::macos::trusted(false));
    #[cfg(not(target_os = "macos"))]
    None
}

/// macOS: asks for Accessibility, or opens its page in System Settings if
/// macOS has asked before (it only shows its own question once).
#[tauri::command]
pub async fn access_request() {
    #[cfg(target_os = "macos")]
    if !crate::macos::trusted(true) {
        let _ = std::process::Command::new("/usr/bin/open").arg("x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility").spawn();
    }
}

/// Brings the main window back (from the tray, a second launch or the Dock).
#[tauri::command]
pub fn show_main(app: AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
    }
}

/// Quits Akechi (the UI asks first if a focus session is running).
#[tauri::command]
pub fn app_exit(app: AppHandle) {
    app.exit(0);
}
