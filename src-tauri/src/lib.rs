// Akechi's native side. The UI lives in ../app; this adds what a web page
// can't do: watching the app in front to block apps and sites during focus
// sessions (blocker.rs, ported from Togami), notifications, and running in
// the background with a tray (menu bar) icon so blocking keeps going when the
// window is closed.
//
// Accounts and syncing happen in the UI (app/js/sync.js) over HTTPS to
// Supabase, so there's nothing for them here.

mod blocker;
#[cfg(target_os = "macos")]
mod macos;
mod rules;
mod system;
#[cfg(desktop)]
mod tray;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default();
    // a second launch brings back the running Akechi (it may be hidden in the tray)
    #[cfg(desktop)]
    let builder = builder.plugin(tauri_plugin_single_instance::init(|app, _, _| system::show_main(app.clone())));
    let builder = builder
        .plugin(tauri_plugin_notification::init())
        .manage(blocker::Shared::default())
        .manage(blocker::LastSeen::default())
        .setup(|app| {
            blocker::start(app.handle().clone());
            #[cfg(desktop)]
            tray::setup(app.handle())?;
            Ok(())
        });
    #[cfg(desktop)]
    let builder = builder.on_window_event(tray::on_window_event);
    let builder = builder.invoke_handler(tauri::generate_handler![
        blocker::blocker_sync,
        blocker::blocker_seen,
        system::notify,
        system::app_version,
        system::access_status,
        system::access_request,
        system::show_main,
        system::app_exit,
    ]);
    let app = builder.build(tauri::generate_context!()).expect("Akechi failed to start");
    app.run(|_app, _event| {
        // macOS: clicking the Dock icon brings the window back (it may be hidden)
        #[cfg(target_os = "macos")]
        if let tauri::RunEvent::Reopen { .. } = _event {
            system::show_main(_app.clone());
        }
    });
}
