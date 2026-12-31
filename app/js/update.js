// The auto-updater's UI. Akechi checks GitHub once each time it starts; if a
// newer version is out, a full-screen prompt covers the app.
//   - Desktop: "Update now" downloads the signed installer, installs it and
//     restarts Akechi (system.rs, tauri-plugin-updater).
//   - Android: "Update now" downloads the APK inside Akechi and hands it to
//     Android's installer (Updater.kt). The first time, Android asks to allow
//     "Install unknown apps" for Akechi; the update carries on once Akechi is
//     back in front. Progress is polled from update_progress.
// "Not now" closes the prompt until the next start. A focus session survives
// the restart (it's saved), so updating never needs to wait for one.

import { h } from './ui.js';
import { updater } from './platform.js';
import { gauge, keys } from '../p3kit/p3.js';

let info = null; // { version, notes }
let state = 'idle'; // idle | installing | permission | error
let error = '';
let progress = null; // Android: the last update_progress answer
let screen = null;
let current = '';

/** Checks once; shows the prompt if there's a newer version. Quiet on failure (offline). */
export async function checkOnStart() {
  if (!updater.available) return;
  try {
    current = await updater.version();
    info = await updater.check();
  } catch {
    return; // offline or GitHub unreachable: try again next start
  }
  if (info) show();
}

/**
 * Settings › Check for updates. Shows the prompt when a newer version is out (even after
 * "Not now"). Resolves to { status: 'new' | 'latest' | 'unavailable' | 'error', version, error }.
 */
export async function checkNow() {
  if (!updater.available) return { status: 'unavailable' };
  try {
    current = await updater.version();
    info = await updater.check();
  } catch (err) {
    return { status: 'error', version: current, error: String(err) };
  }
  if (!info) return { status: 'latest', version: current };
  if (state === 'error') state = 'idle';
  show();
  return { status: 'new', version: info.version };
}

/** Browser build: shows the prompt with a pretend update, to try the screen. */
export function preview() {
  info = { version: '9.9.9', notes: 'A preview of the update screen.' };
  current = '0.1.0';
  show();
}

function show() {
  // the pet (main.js) mentions it
  if (info) dispatchEvent(new CustomEvent('akechi:update', { detail: info.version }));
  if (!screen) {
    screen = h('dialog.update-screen', { 'aria-labelledby': 'update-title' });
    // Esc means "Not now", except while installing
    screen.addEventListener('cancel', (e) => {
      e.preventDefault();
      if (state !== 'installing') hide();
    });
    document.body.append(screen);
  }
  render();
  if (!screen.open) screen.showModal();
}

function hide() {
  screen?.close();
}

function render() {
  if (!screen) return;
  const busy = state === 'installing';
  const p = progress;
  const pct = p?.total > 0 ? Math.round((p.done / p.total) * 100) : null;
  screen.replaceChildren(
    h(
      'div.p3-panel.update-box',
      h('span.p3-toast__tag', 'Update'),
      h('h1.page-title', { id: 'update-title' }, `Akechi ${info.version}`),
      h('p.update-from', current ? `You have ${current}.` : null, ' A new version of Akechi is ready.'),
      info.notes && h('p.update-notes.pre', info.notes),
      busy && updater.apk && pct !== null ? h('div.update-gauge', gauge('DL', p.done, p.total, { color: 'var(--p3-hi)', text: `${pct}%` })) : null,
      h('p.update-status', { role: 'status', class: state === 'error' ? 'error' : '' }, statusText()),
      h(
        'div.update-actions',
        h('button.primary', { type: 'button', disabled: busy, onclick: install, autofocus: true }, state === 'error' ? 'Try again' : busy ? 'Updating…' : 'Update now'),
        h('button', { type: 'button', disabled: busy, onclick: hide }, 'Not now'),
      ),
      !busy && keys([['Enter', 'Update'], ['Esc', 'Not now']]),
    ),
  );
  if (!busy) screen.querySelector('button.primary')?.focus();
}

function statusText() {
  if (state === 'error') return `The update failed: ${error}`;
  if (state === 'permission') return 'Allow Akechi to install apps (Install unknown apps), then come back. The update carries on by itself.';
  if (state === 'installing') {
    if (!updater.apk) return 'Downloading and installing. Akechi restarts by itself when it’s done.';
    const p = progress;
    if (p?.phase === 'confirm') return 'Tap Update in Android’s dialog.';
    if (p?.phase === 'installing') return 'Installing… Akechi reopens when it’s done.';
    return 'Downloading the update…';
  }
  return 'Updating takes a moment and restarts Akechi. A running focus session carries on afterwards.';
}

async function install() {
  if (state === 'installing') return;
  if (!updater.available) {
    state = 'error';
    error = 'this is the browser preview, so there is nothing to install.';
    return render();
  }
  state = 'installing';
  error = '';
  progress = null;
  render();
  try {
    const started = await updater.install(); // desktop: restarts before this resolves
    if (updater.apk && started === false) {
      state = 'permission';
      return render();
    }
    if (updater.apk) poll();
  } catch (err) {
    state = 'error';
    error = String(err);
    render();
  }
}

/** Android: follows the download and install until Android replaces Akechi. */
async function poll() {
  while (state === 'installing') {
    try {
      progress = await updater.progress();
    } catch {
      progress = null;
    }
    if (progress?.phase === 'error') {
      state = 'error';
      error = progress.error || 'Android couldn’t install the update.';
    }
    render();
    await new Promise((r) => setTimeout(r, 500));
  }
}

// Android: back from the "Install unknown apps" page; carry on if it's allowed now
document.addEventListener('visibilitychange', () => {
  if (document.hidden || !updater.apk || state !== 'permission') return;
  updater
    .progress()
    .then((p) => {
      if (p?.allowed) {
        state = 'idle';
        install();
      }
    })
    .catch(() => {});
});
