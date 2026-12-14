// The boundary to native code (window.__TAURI__), with browser stand-ins so
// the app can be tried in any browser (where nothing is really blocked).
//   blocker    -> native thread watches the app in front (from Togami)
//   notify     -> system notification
//   access     -> Accessibility: macOS (tab titles, closing tabs), Android (all blocking)
//   updater    -> self-update from GitHub releases (desktop: signed installer; Android: APK)
//   background -> tray menu, 1 s heartbeat while hidden, quitting

const T = globalThis.__TAURI__;
export const isNative = Boolean(T);
export const isMac = /Mac/.test(globalThis.navigator?.platform || '');
export const isAndroid = /Android/i.test(globalThis.navigator?.userAgent || '');

// ---------- blocker ----------

const attemptListeners = new Set();
let lastSync = '';

export const blocker = {
  /** `config` = { active, apps, sites } */
  sync(config) {
    const key = JSON.stringify(config);
    if (key === lastSync) return;
    lastSync = key;
    if (isNative) T.core.invoke('blocker_sync', { config }).catch(() => (lastSync = ''));
  },
  /** fn({ target, kind: 'app'|'site', stage: 'warn'|'block', warned }) */
  onAttempt(fn) {
    attemptListeners.add(fn);
    return () => attemptListeners.delete(fn);
  },
  /** Browser build: pretend something blocked was opened. */
  simulate(target, kind) {
    for (const fn of attemptListeners) fn({ target, kind, stage: 'block', warned: false });
  },
};

if (isNative) {
  T.event.listen('blocked-attempt', (e) => attemptListeners.forEach((fn) => fn(e.payload)));
}

// ---------- notifications ----------

export function notify(title, body) {
  if (isNative) return void T.core.invoke('notify', { title, body }).catch(() => {});
  try {
    if (globalThis.Notification?.permission === 'granted') new Notification(title, { body });
  } catch {}
}

// ---------- Accessibility (macOS, Android) ----------

export const access = {
  needed: isNative && (isMac || isAndroid),
  /** Android: App info, for "Allow restricted settings" (Android 13+, apps installed from a file). */
  appInfo: () => isNative && T.core.invoke('app_info').catch(() => {}),
  granted: () => (isNative ? T.core.invoke('access_status').catch(() => null) : Promise.resolve(null)),
  request: () => isNative && T.core.invoke('access_request').catch(() => {}),
};

// ---------- background ----------

export const background = {
  /** Tray menu: "quit". */
  onTray(fn) {
    if (isNative) T.event.listen('tray-act', (e) => fn(e.payload));
  },
  /** A native tick every second; keeps the clock going while the window is hidden. */
  onHeartbeat(fn) {
    if (isNative) T.event.listen('heartbeat', fn);
  },
  exit: () => isNative && T.core.invoke('app_exit'),
};

// ---------- updates ----------

export const updater = {
  available: isNative,
  /** Android: the update is a new APK that Akechi downloads and hands to Android's installer. */
  apk: isNative && isAndroid,
  /** Resolves to { version, notes } when a newer version is out, else null. */
  check: () => T.core.invoke('update_check'),
  /** Desktop: installs and restarts. Android: resolves to false when "Install unknown apps" must be allowed first. */
  install: () => T.core.invoke('update_install'),
  /** Android: { phase, done, total, error, allowed }. */
  progress: () => T.core.invoke('update_progress'),
  version: () => (isNative ? T.core.invoke('app_version') : Promise.resolve('0.1.0')),
};

/** Android: the colour behind the status and navigation bars. */
export function systemBars(color) {
  if (isNative && isAndroid) T.core.invoke('system_bars', { color, dark: true }).catch(() => {});
}
