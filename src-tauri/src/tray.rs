// Running in the background (from Togami). Closing the window only hides it:
// a focus session's timer and blocking keep going, and a tray (menu bar)
// icon brings the window back or quits. Quitting goes through the UI, which
// asks first while a focus session is running. The tray can also show or
// hide the desktop pet.
//
// A hidden WebView2 page has its timers slowed down, so the window gets a
// heartbeat event every second that drives the UI's clock, and the window is
// started with Chromium flags that turn background throttling off.

use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, Window, WindowEvent};
use tauri_plugin_notification::NotificationExt;

/// The main window's additionalBrowserArgs (tauri.conf.json). WebView2 needs every
/// window to use the same ones, so the pet window (pet.rs) passes these too.
pub const BROWSER_ARGS: &str = "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection,IntensiveWakeUpThrottling,CalculateNativeWinOcclusion --disable-background-timer-throttling --disable-renderer-backgrounding --disable-backgrounding-occluded-windows";

static TOLD_BACKGROUND: AtomicBool = AtomicBool::new(false);

pub fn setup(app: &AppHandle) -> tauri::Result<()> {
    let name = app.package_info().name.clone();
    let open = MenuItem::with_id(app, "open", format!("Open {name}"), true, None::<&str>)?;
    let pet = MenuItem::with_id(app, "pet", "Show or hide the pet", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", format!("Quit {name}"), true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&open, &pet, &quit])?;
    let mut tray = TrayIconBuilder::with_id("main")
        .tooltip(&name)
        .menu(&menu)
        .show_menu_on_left_click(cfg!(target_os = "macos"))
        .on_menu_event(|app, event| match event.id().as_ref() {
            "open" => crate::system::show_main(app.clone()),
            id => {
                let _ = app.emit_to("main", "tray-act", id);
            }
        })
        .on_tray_icon_event(|tray, event| {
            if cfg!(target_os = "macos") {
                return;
            }
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = event {
                crate::system::show_main(tray.app_handle().clone());
            }
        });
    if let Some(icon) = app.default_window_icon() {
        tray = tray.icon(icon.clone());
    }
    tray.build(app)?;

    let handle = app.clone();
    std::thread::spawn(move || loop {
        let _ = handle.emit_to("main", "heartbeat", ());
        std::thread::sleep(Duration::from_secs(1));
    });
    Ok(())
}

/// Closing the main window hides it; the first time, a notification says where Akechi went.
pub fn on_window_event(window: &Window, event: &WindowEvent) {
    if window.label() != "main" {
        return;
    }
    match event {
        WindowEvent::CloseRequested { api, .. } => {
            api.prevent_close();
            let _ = window.hide();
            if !TOLD_BACKGROUND.swap(true, Ordering::Relaxed) {
                let name = window.app_handle().package_info().name.clone();
                let _ = window
                    .app_handle()
                    .notification()
                    .builder()
                    .title(format!("{name} is still running"))
                    .body(if cfg!(target_os = "macos") {
                        "Focus sessions and blocking keep going. Use the menu bar icon or the Dock to open it."
                    } else {
                        "Focus sessions and blocking keep going. Use the tray icon to open or quit it."
                    })
                    .show();
            }
        }
        // never leave the pet (and the blocker) running without the main window
        WindowEvent::Destroyed => window.app_handle().exit(0),
        _ => {}
    }
}
