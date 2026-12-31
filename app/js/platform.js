// The boundary to native code (window.__TAURI__), with browser stand-ins so
// the app can be tried in any browser (where nothing is really blocked).
//   blocker    -> native thread watches the app in front (from Togami)
//   notify     -> system notification
//   access     -> Accessibility: macOS (tab titles, closing tabs), Android (all blocking)
//   updater    -> self-update from GitHub releases (desktop: signed installer; Android: APK)
//   background -> tray menu, 1 s heartbeat while hidden, quitting
//   pet        -> the desktop pet (pet.html) from an imported Togami pet pack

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
  /** Tray menu: "pet" (show or hide it) and "quit". */
  onTray(fn) {
    if (isNative) T.event.listen('tray-act', (e) => fn(e.payload));
  },
  /** A native tick every second; keeps the clock going while the window is hidden. */
  onHeartbeat(fn) {
    if (isNative) T.event.listen('heartbeat', fn);
  },
  exit: () => isNative && T.core.invoke('app_exit'),
  /** Brings the main window back (it may be hidden in the tray). */
  show: () => isNative && T.core.invoke('show_main').catch(() => {}),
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

// ---------- desktop pet (from Togami) ----------

// Desktop app: pet.html runs in its own transparent, always-on-top window.
// Browser build: it runs in an iframe in the corner of the page, and the pack
// comes from the gitignored packs/current folder at the repo root (served by
// vite.config.js). Android: an iframe too, with the installed pack (pet.js
// reads it through this page's bridge), scaled to fit the phone. Touch has no
// hover, so the page lays tap targets over the pet's hit rectangles and
// passes taps and long-presses on to it.
const ownWindows = isNative && !isAndroid;
const petActs = new Set();
let petFrame = null;
let petRects = [];
let petScale = 1;
let petTaps = null;
let petWidth = 560;
let petWired = false; // the page-wide listeners, added once

function petFrameEl() {
  if (petFrame) return petFrame;
  petFrame = document.createElement('iframe');
  petFrame.src = 'pet.html';
  petFrame.title = 'Pet';
  petFrame.className = 'pet-frame';
  petFrame.setAttribute('allowtransparency', 'true');
  document.body.append(petFrame);
  // the pack sets the window size (pet.json "window")
  const frame = petFrame;
  const manifest = isNative ? T.core.invoke('pet_pack').then((p) => p.manifest) : fetch('packs/current/pet.json').then((r) => r.json());
  manifest
    .then(({ window: w }) => {
      const width = w?.width || 560;
      const height = w?.height || 340;
      if (frame !== petFrame) return; // replaced by a newer pack
      frame.style.width = width + 'px';
      frame.style.height = height + 'px';
      petWidth = width;
      fitPet();
    })
    .catch(() => {});
  if (isAndroid) {
    petTaps = document.createElement('div');
    petTaps.className = 'pet-taps';
    document.body.append(petTaps);
    wireTaps();
  }
  if (petWired) return petFrame;
  petWired = true;
  addEventListener('resize', fitPet);
  addEventListener('message', (e) => {
    if (!petFrame || e.source !== petFrame.contentWindow) return;
    if (e.data?.type === 'pet-hit') {
      petRects = e.data.rects;
      placeTaps();
    }
    if (e.data?.type === 'pet-leave' && !isAndroid) petFrame.style.pointerEvents = 'none';
    if (e.data?.type === 'pet-act') for (const fn of petActs) fn(e.data);
  });
  if (isAndroid) {
    // a tap anywhere else closes the pet's menu
    addEventListener('pointerdown', (e) => petTaps && !petTaps.contains(e.target) && petFrame?.contentWindow?.postMessage({ type: 'touch-outside' }, '*'), true);
    return petFrame;
  }
  // the iframe only takes the pointer while it is over the pet
  addEventListener('pointermove', (e) => {
    if (!petFrame) return;
    const f = petFrame.getBoundingClientRect();
    const x = (e.clientX - f.left) / petScale;
    const y = (e.clientY - f.top) / petScale;
    const over = !petFrame.hidden && petRects.some(([l, t, w, h]) => x >= l && y >= t && x < l + w && y < t + h);
    if (over) petFrame.style.pointerEvents = 'auto';
  });
  return petFrame;
}

/** The pack's window is sized for a desktop; shrink it to fit narrow screens. */
function fitPet() {
  if (!petFrame) return;
  petScale = Math.min(1, (innerWidth * 0.9) / petWidth);
  petFrame.style.transform = petScale < 1 ? `scale(${petScale})` : '';
  placeTaps();
}

/** Android: tap targets over the pet's hit rectangles. */
function placeTaps() {
  if (!petTaps || !petFrame) return;
  const f = petFrame.getBoundingClientRect();
  petTaps.hidden = petFrame.hidden;
  petTaps.replaceChildren(
    ...petRects.map(([l, t, w, h]) => {
      const d = document.createElement('div');
      Object.assign(d.style, { left: f.left + l * petScale + 'px', top: f.top + t * petScale + 'px', width: w * petScale + 'px', height: h * petScale + 'px' });
      return d;
    }),
  );
}

/** Android: a tap pokes (or presses the badge, menu or speech box), a long-press opens the menu. */
function wireTaps() {
  const at = (e) => {
    const f = petFrame.getBoundingClientRect();
    return { x: (e.clientX - f.left) / petScale, y: (e.clientY - f.top) / petScale };
  };
  const post = (type, e) => petFrame.contentWindow?.postMessage({ type, ...(e ? at(e) : {}) }, '*');
  let press = null;
  petTaps.addEventListener('pointerdown', (e) => {
    const p = { long: false };
    p.timer = setTimeout(() => {
      p.long = true;
      post('touch-menu', e);
    }, 480);
    press = p;
  });
  const end = (e) => {
    if (!press) return;
    clearTimeout(press.timer);
    if (!press.long && e.type === 'pointerup') post('touch-tap', e);
    press = null;
  };
  petTaps.addEventListener('pointerup', end);
  petTaps.addEventListener('pointercancel', end);
  petTaps.addEventListener('contextmenu', (e) => e.preventDefault());
}

export const pet = {
  /** Packs are imported in the apps; the browser build reads packs/current. */
  canImport: isNative,
  /** Android and the browser show the pet inside the page, not on the desktop. */
  inPage: !ownWindows,
  /** Name of the installed pet pack, or null. */
  async packName() {
    if (isNative) return T.core.invoke('pet_has_pack').catch(() => null);
    try {
      const r = await fetch('packs/current/pet.json');
      return r.ok ? (await r.json()).name || 'Pet' : null;
    } catch {
      return null;
    }
  },
  show() {
    if (!ownWindows) {
      petFrameEl().hidden = false;
      placeTaps();
      return Promise.resolve();
    }
    let pos = null;
    try {
      pos = JSON.parse(localStorage.getItem('akechi.pet.pos'));
    } catch {}
    return T.core.invoke('pet_show', { pos: Array.isArray(pos) ? pos : null });
  },
  hide() {
    if (!ownWindows) {
      if (petFrame) petFrame.hidden = true;
      placeTaps();
      return;
    }
    T.core.invoke('pet_hide').catch(() => {});
  },
  /** Reload the pet after a new pack (the desktop window reloads itself in pet_import). */
  reload() {
    if (ownWindows || !petFrame) return;
    petFrame.remove();
    petTaps?.remove();
    petFrame = petTaps = null;
    petRects = [];
    petScale = 1;
  },
  /** The session as the pet shows it (timer badge, Start menu). */
  state(s) {
    if (ownWindows) T.event.emitTo('pet', 'pet-state', s).catch(() => {});
    else petFrame?.contentWindow?.postMessage({ type: 'state', state: s }, '*');
  },
  /** Tell the pet something happened; it picks its own line. */
  say(moment, vars = {}) {
    if (ownWindows) T.event.emitTo('pet', 'pet-say', { moment, vars }).catch(() => {});
    else petFrame?.contentWindow?.postMessage({ type: 'say', moment, vars }, '*');
  },
  /** Install a pet pack from a .zip File. Resolves to the pack's name. */
  async import(file) {
    return T.core.invoke('pet_import', new Uint8Array(await file.arrayBuffer()));
  },
  remove: () => T.core.invoke('pet_remove'),
  /** Choices made on the pet: { act: 'ready' | 'hide' | 'hold' | 'open' | 'start', id }. */
  onAct(fn) {
    petActs.add(fn);
  },
};

if (ownWindows) T.event.listen('pet-act', (e) => petActs.forEach((fn) => fn(e.payload)));

/** Android: the colour behind the status and navigation bars. */
export function systemBars(color) {
  if (isNative && isAndroid) T.core.invoke('system_bars', { color, dark: true }).catch(() => {});
}
