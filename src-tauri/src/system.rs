// Notifications, self-updates, permissions, showing the window and quitting.
//
// Updates come from GitHub releases of tisdanidev/akechi. The UI checks once
// each time Akechi starts, and shows a full-screen prompt if there is a newer
// version.
//   - Desktop: the updater plugin reads latest.json from the newest release,
//     downloads that installer, checks its signature against the public key
//     in tauri.conf.json, installs it and restarts.
//   - Android: reads latest-android.json from the same release ({ version,
//     notes, url }), downloads the APK inside Akechi and hands it to
//     Android's installer (Updater.kt). Android installs it over the old one
//     only if it is signed with the same key. It is a separate file so the
//     desktop updater never sees an entry it can't read.
// (Both ported from Togami.)
//
// Commands that reach the Kotlin plugin on Android are async: a plain command
// runs on the main thread, which the plugin needs to answer.

use serde::Serialize;
use std::sync::Mutex;
use tauri::{AppHandle, State};
#[cfg(desktop)]
use tauri::Manager;
use tauri_plugin_notification::NotificationExt;

#[cfg(desktop)]
type Pending = tauri_plugin_updater::Update;
#[cfg(mobile)]
type Pending = String; // the APK's link

#[derive(Default)]
pub struct PendingUpdate(Mutex<Option<Pending>>);

#[derive(Serialize)]
pub struct UpdateInfo {
    version: String,
    notes: Option<String>,
}

#[tauri::command]
pub fn notify(app: AppHandle, title: String, body: String) {
    let _ = app.notification().builder().title(title).body(body).show();
}

#[tauri::command]
pub fn app_version(app: AppHandle) -> String {
    app.package_info().version.to_string()
}

// ---------- updates ----------

#[cfg(desktop)]
#[tauri::command]
pub async fn update_check(app: AppHandle, pending: State<'_, PendingUpdate>) -> Result<Option<UpdateInfo>, String> {
    use tauri_plugin_updater::UpdaterExt;
    let update = app.updater().map_err(|e| e.to_string())?.check().await.map_err(|e| e.to_string())?;
    let info = update.as_ref().map(|u| UpdateInfo { version: u.version.clone(), notes: u.body.clone() });
    *pending.0.lock().unwrap() = update;
    Ok(info)
}

#[cfg(desktop)]
#[tauri::command]
pub async fn update_install(app: AppHandle, pending: State<'_, PendingUpdate>) -> Result<bool, String> {
    let update = pending.0.lock().unwrap().take().ok_or("No update has been found yet.")?;
    update.download_and_install(|_, _| {}, || {}).await.map_err(|e| e.to_string())?;
    app.restart();
}

#[cfg(mobile)]
const RELEASES: &str = "https://github.com/tisdanidev/akechi/";

/// "0.1.10" > "0.1.9"
#[cfg(any(mobile, test))]
fn newer(remote: &str, local: &str) -> bool {
    let parts = |v: &str| v.trim_start_matches('v').split(['.', '-', '+']).take(3).map(|p| p.parse::<u64>().unwrap_or(0)).collect::<Vec<_>>();
    parts(remote) > parts(local)
}

#[cfg(mobile)]
#[tauri::command]
pub async fn update_check(app: AppHandle, pending: State<'_, PendingUpdate>) -> Result<Option<UpdateInfo>, String> {
    #[cfg(target_os = "android")]
    let body = crate::android::update_latest()?;
    #[cfg(not(target_os = "android"))]
    let body = String::new();
    let latest: serde_json::Value = if body.trim().is_empty() { serde_json::Value::Null } else { serde_json::from_str(&body).map_err(|e| e.to_string())? };
    let version = latest["version"].as_str().unwrap_or_default().to_string();
    let url = latest["url"].as_str().unwrap_or_default().to_string();
    let local = app.package_info().version.to_string();
    if version.is_empty() || !url.starts_with(RELEASES) || !newer(&version, &local) {
        *pending.0.lock().unwrap() = None;
        return Ok(None);
    }
    *pending.0.lock().unwrap() = Some(url);
    Ok(Some(UpdateInfo { version, notes: latest["notes"].as_str().map(str::to_string) }))
}

/// Android: downloads the APK inside Akechi and hands it to Android's
/// installer. Resolves to false when Android first needs "Install unknown
/// apps" for Akechi (its settings page is opened); the UI then polls
/// update_progress.
#[cfg(mobile)]
#[tauri::command]
pub async fn update_install(pending: State<'_, PendingUpdate>) -> Result<bool, String> {
    let url = pending.0.lock().unwrap().clone().ok_or("No update has been found yet.")?;
    #[cfg(target_os = "android")]
    return crate::android::update_install(&url);
    #[cfg(not(target_os = "android"))]
    Err(format!("Download it from {url}"))
}

/// Android: how the download and install are going. Null elsewhere.
#[tauri::command]
pub async fn update_progress() -> serde_json::Value {
    #[cfg(target_os = "android")]
    return crate::android::update_state();
    #[cfg(not(target_os = "android"))]
    serde_json::Value::Null
}

// ---------- permissions ----------

/// Blocking's permission: Accessibility on macOS (tab titles, closing tabs)
/// and Android (all blocking). None elsewhere.
#[tauri::command]
pub async fn access_status() -> Option<bool> {
    #[cfg(target_os = "macos")]
    return Some(crate::macos::trusted(false));
    #[cfg(target_os = "android")]
    return Some(crate::android::access_on());
    #[cfg(not(any(target_os = "macos", target_os = "android")))]
    None
}

/// macOS: asks for Accessibility, or opens its page in System Settings if
/// macOS has asked before (it only shows its own question once).
/// Android: opens the Accessibility settings, where Akechi is switched on.
#[tauri::command]
pub async fn access_request() {
    #[cfg(target_os = "macos")]
    if !crate::macos::trusted(true) {
        let _ = std::process::Command::new("/usr/bin/open").arg("x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility").spawn();
    }
    #[cfg(target_os = "android")]
    crate::android::access_request();
}

/// Android: opens Akechi's App info (for "Allow restricted settings").
#[tauri::command]
pub async fn app_info() {
    #[cfg(target_os = "android")]
    crate::android::app_info();
}

/// Android: the colour behind the status and navigation bars, so they match the page.
#[tauri::command]
pub async fn system_bars(color: String, dark: bool) {
    #[cfg(target_os = "android")]
    crate::android::bars(&color, dark);
    #[cfg(not(target_os = "android"))]
    let _ = (color, dark);
}

// ---------- window ----------

/// Brings the main window back (from the tray, a second launch or the Dock).
#[tauri::command]
pub fn show_main(app: AppHandle) {
    #[cfg(desktop)]
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
    }
}

/// Quits Akechi (the UI asks first if a focus session is running).
/// Android only closes the screen; Android decides when the app stops.
#[tauri::command]
pub async fn app_exit(app: AppHandle) {
    #[cfg(target_os = "android")]
    {
        let _ = app;
        crate::android::exit();
    }
    #[cfg(not(target_os = "android"))]
    app.exit(0);
}

/// Mobile: a tick every second for the UI's clock loop (the desktop one is in tray.rs).
#[cfg(mobile)]
pub fn heartbeat(app: AppHandle) {
    use tauri::Emitter;
    std::thread::spawn(move || loop {
        let _ = app.emit_to("main", "heartbeat", ());
        std::thread::sleep(std::time::Duration::from_secs(1));
    });
}

#[cfg(test)]
mod tests {
    use super::newer;

    #[test]
    fn versions() {
        assert!(newer("0.1.10", "0.1.9"));
        assert!(newer("v0.2.0", "0.1.9"));
        assert!(!newer("0.1.0", "0.1.0"));
        assert!(!newer("0.0.9", "0.1.0"));
    }
}
