// Android: the bridge to the Kotlin plugin (gen/android/app/src/main/java/
// dev/tisdani/akechi/AkechiPlugin.kt), ported from Togami's android.rs. The
// plugin talks to BlockService, an Accessibility service the user switches on
// in Android's settings: which app is in front, the browser's address bar,
// going home and bringing Akechi back on top. It also reads
// latest-android.json and runs the auto-updater (Updater.kt).

use serde::de::DeserializeOwned;
use serde::Deserialize;
use serde_json::{json, Value};
use std::sync::OnceLock;
use tauri::plugin::{Builder, PluginHandle, TauriPlugin};
use tauri::Wry;

static PLUGIN: OnceLock<PluginHandle<Wry>> = OnceLock::new();

pub fn init() -> TauriPlugin<Wry> {
    Builder::new("akechi")
        .setup(|_app, api| {
            let handle = api.register_android_plugin("dev.tisdani.akechi", "AkechiPlugin")?;
            let _ = PLUGIN.set(handle);
            Ok(())
        })
        .build()
}

fn call<T: DeserializeOwned>(command: &str, payload: Value) -> Option<T> {
    PLUGIN.get()?.run_mobile_plugin(command, payload).ok()
}

#[derive(Deserialize)]
pub struct Front {
    pub package: String,
    pub exe: String,
    pub title: Option<String>,
    pub url: Option<String>,
}

#[derive(Deserialize)]
struct MaybeFront {
    front: Option<Front>,
}

/// The app in front, or None (Akechi itself, the home screen, system UI, or
/// the Accessibility service is off).
pub fn foreground() -> Option<Front> {
    call::<MaybeFront>("foreground", json!({}))?.front
}

pub fn push_away(package: &str, kind: &str) {
    let _ = call::<Value>("pushAway", json!({ "package": package, "kind": kind }));
}

#[derive(Deserialize)]
struct Flag {
    on: bool,
}

/// Is Akechi's Accessibility service switched on?
pub fn access_on() -> bool {
    call::<Flag>("accessStatus", json!({})).is_some_and(|f| f.on)
}

/// Opens Android's Accessibility settings.
pub fn access_request() {
    let _ = call::<Value>("accessRequest", json!({}));
}

/// Akechi's App info page (Android 13+ asks for "Allow restricted settings"
/// there before an app installed from a file may use Accessibility).
pub fn app_info() {
    let _ = call::<Value>("appInfo", json!({}));
}

pub fn bars(color: &str, dark: bool) {
    let _ = call::<Value>("bars", json!({ "color": color, "dark": dark }));
}

#[derive(Deserialize)]
struct Latest {
    body: Option<String>,
    error: Option<String>,
}

/// The text of latest-android.json in the newest release ("" when there is no release yet).
pub fn update_latest() -> Result<String, String> {
    let l = call::<Latest>("updateLatest", json!({})).ok_or("Couldn't check for updates.")?;
    match (l.body, l.error) {
        (_, Some(e)) => Err(e),
        (Some(b), None) => Ok(b),
        (None, None) => Ok(String::new()),
    }
}

#[derive(Deserialize)]
struct Started {
    started: bool,
}

/// The auto-updater (Updater.kt): downloads the APK and hands it to Android's
/// installer. false: Android first needs "Install unknown apps" for Akechi,
/// and its settings page is open.
pub fn update_install(url: &str) -> Result<bool, String> {
    call::<Started>("updateInstall", json!({ "url": url })).map(|s| s.started).ok_or_else(|| "Couldn't start the update.".into())
}

/// { phase: idle|downloading|installing|confirm|error, done, total, error, allowed }
pub fn update_state() -> Value {
    call::<Value>("updateState", json!({})).unwrap_or(Value::Null)
}

/// "Quit": Akechi goes to the background (the blocker keeps running).
pub fn exit() {
    let _ = call::<Value>("exit", json!({}));
}
