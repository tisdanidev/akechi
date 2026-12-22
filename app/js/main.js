// Akechi's UI: navigation, routing, the focus clock, blocking and syncing.
// Views live in ./views; each renders the whole page from the store.

import { createStore } from './store.js';
import { createSync } from './sync.js';
import { h, confirmBox, toast, applyDesign, getDesign } from './ui.js';
import { abyss, screenTransition, roving, keys, reduceMotion } from '../p3kit/p3.js';
import { revolver } from '../p3kit/revolver.js';
import { wipe } from '../simple/wipe.js';
import { clock } from './dates.js';
import * as F from './focus.js';
import { blocker, notify, background, isNative } from './platform.js';
import * as today from './views/today.js';
import * as calendar from './views/calendar.js';
import * as exams from './views/exams.js';
import * as cards from './views/cards.js';
import * as focus from './views/focus.js';
import * as summary from './views/summary.js';
import * as blocking from './views/blocking.js';
import * as subjects from './views/subjects.js';
import * as settings from './views/settings.js';
import * as update from './update.js';

// `short` labels the chambers of the phone's menu wheel, which fit about 8 characters.
// `icon` names a glyph in ICONS (the Simple design's phone tab bar and page sheet);
// `tab` puts the page on that tab bar (the rest are under More).
const ROUTES = [
  { path: 'today', label: 'Today', icon: 'today', tab: true, view: today },
  { path: 'calendar', label: 'Calendar', icon: 'calendar', tab: true, view: calendar },
  { path: 'exams', label: 'Exams', icon: 'exams', view: exams },
  { path: 'cards', label: 'Flashcards', short: 'Cards', icon: 'cards', tab: true, view: cards },
  { path: 'focus', label: 'Focus', icon: 'focus', tab: true, view: focus },
  { path: 'summary', label: 'Summary', icon: 'summary', view: summary },
  { path: 'blocking', label: 'Blocking', short: 'Block', icon: 'blocking', view: blocking },
  { path: 'subjects', label: 'Subjects', icon: 'subjects', view: subjects },
  { path: 'settings', label: 'Settings', icon: 'settings', view: settings },
];
const ALIASES = { account: 'settings' }; // old links (the page was called Account)

// 24px line glyphs, drawn with currentColor
const ICONS = {
  today: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="3.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  exams: '<rect x="5" y="3" width="14" height="18" rx="3.5"/><path d="M9 8.5h6M9 12.5h6M9 16.5h3"/>',
  cards: '<rect x="3.5" y="7.5" width="12.5" height="13" rx="3"/><path d="M8 7.5V6.5a3 3 0 0 1 3-3h6.5a3 3 0 0 1 3 3V14a3 3 0 0 1-3 3H16"/>',
  focus: '<circle cx="12" cy="13.5" r="7.5"/><path d="M12 10v3.5l2.5 2M9.5 2.5h5"/>',
  summary: '<path d="M6 20v-8M12 20V5M18 20v-5"/>',
  blocking: '<circle cx="12" cy="12" r="8.5"/><path d="M6 6l12 12"/>',
  subjects: '<path d="M5 18.5V5.5a2.5 2.5 0 0 1 2.5-2.5H19v15H7.5A2.5 2.5 0 0 0 5 20.5 2.5 2.5 0 0 0 7.5 23"/><path d="M5 18.5A2.5 2.5 0 0 1 7.5 18"/>',
  settings: '<path d="M4 7h9M19 7h1M4 17h3M13 17h7"/><circle cx="16" cy="7" r="2.5"/><circle cx="10" cy="17" r="2.5"/>',
  more: '<rect x="4" y="4" width="6.5" height="6.5" rx="2"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="2"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="2"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="2"/>',
};
function icon(name) {
  const el = h('span.ico', { 'aria-hidden': 'true' });
  el.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONS[name]}</svg>`;
  return el;
}
const simple = () => document.documentElement.dataset.design === 'simple';

const store = createStore();
const sync = createSync({ store });
const now = () => Date.now();

// ---------- routing ----------

function route() {
  const [raw, query] = location.hash.replace(/^#\/?/, '').split('?');
  const path = ALIASES[raw] || raw;
  const r = ROUTES.find((x) => x.path === path) || ROUTES[0];
  return { r, params: new URLSearchParams(query || '') };
}

const ctx = {
  store,
  sync,
  now,
  params: new URLSearchParams(),
  go(hash) {
    if (location.hash === hash) render();
    else location.hash = hash;
  },
  refresh: () => render(),
  /** A view that held back remote changes (its busy() said so) calls this once it's done. */
  settle() {
    if (!deferred) return;
    deferred = false;
    render();
  },
  startFocus,
  endFocus: () => endFocus(false),
  simulateBlock: (t) => blocker.simulate(t, t.includes('.') ? 'site' : 'app'),
};

// ---------- shell (P3 Kit: abyss, command menu, screen transitions) ----------

applyDesign(getDesign()); // also applies the colour theme

const main = h('main.main', { id: 'main', tabindex: -1 });
const syncDot = h('span.sync-dot', { 'aria-hidden': true });
const topSyncDot = h('span.sync-dot', { 'aria-hidden': true });
const focusChip = h('button.focus-chip', { hidden: true, onclick: () => ctx.go('#/focus') });

// the camp menu: a light bar snaps to the cursor; the cursor returns to the open page
const navButtons = ROUTES.map((r, i) =>
  h('li.p3-cmd__item', h('button.p3-cmd__btn', { type: 'button', style: { '--i': i }, onclick: () => openRoute(i) }, icon(r.icon), h('span.nav-label', r.label), h('span.p3-cmd__hint', String(i + 1)))),
);
const navList = h('ul.p3-cmd.p3-cmd--compact.nav', h('span.p3-lightbar'), navButtons);
const menu = roving(
  navList,
  navButtons.map((li) => li.firstChild),
  { onConfirm: (i) => openRoute(i), onCancel: () => main.focus() },
);
const activeIndex = () => ROUTES.indexOf(route().r);
navList.addEventListener('pointerleave', () => !navList.contains(document.activeElement) && menu.set(activeIndex()));
navList.addEventListener('focusout', (e) => !navList.contains(e.relatedTarget) && menu.set(activeIndex()));

const sidebar = h(
  'nav.sidebar',
  { 'aria-label': 'Main' },
  h('div.brand', h('span.brand-name', 'Akechi'), syncDot),
  navList,
  focusChip,
  keys([['↑↓', 'Move'], ['Enter', 'Open'], ['Esc', 'Menu']]),
);
const topbar = h('header.topbar', h('span.topbar-title'), topSyncDot, h('span.topbar-right'));

// phones: the command cylinder, tucked into the bottom-right corner, opens from a
// round button on its hub (the kit's mobile dock). Desktop keeps the side menu.
const wheel = revolver({
  label: 'Main',
  options: ROUTES.map((r) => r.short || r.label),
  index: 0,
  size: 340,
  pin: 225,
  tapToFire: true,
  onFire: (i) => openRoute(i),
});
const wheelBox = h('div.dock-wheel', { inert: true }, wheel.el);
const dockToggle = h('button.dock-toggle', { type: 'button', 'aria-label': 'Open menu', 'aria-expanded': 'false', onclick: () => setDock(!dockOpen()) }, h('i'), h('i'), h('i'));
// the Simple design's phone menu instead: a tab bar along the bottom, and More
// opens a sheet with every page. CSS shows one menu or the other.
const tabButtons = ROUTES.filter((r) => r.tab).map((r) =>
  h('button.tab', { type: 'button', 'data-path': r.path, onclick: () => openRoute(ROUTES.indexOf(r)) }, icon(r.icon), h('span', r.short || r.label)),
);
const moreTab = h('button.tab', { type: 'button', 'aria-expanded': 'false', onclick: () => setDock(!dockOpen()) }, icon('more'), h('span', 'More'));
const tabbar = h('nav.tabbar', { 'aria-label': 'Main' }, tabButtons, moreTab);
const sheetButtons = ROUTES.map((r, i) => h('button.sheet-item', { type: 'button', onclick: () => openRoute(i) }, icon(r.icon), h('span', r.label)));
const sheet = h('div.dock-sheet', { inert: true, role: 'dialog', 'aria-label': 'All pages' }, h('div.sheet-grid', sheetButtons));
// arrow keys move around the 3-column grid
sheet.addEventListener('keydown', (e) => {
  const i = sheetButtons.indexOf(document.activeElement);
  const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -3, ArrowDown: 3 }[e.key];
  if (i < 0 || !step) return;
  e.preventDefault();
  sheetButtons[Math.min(sheetButtons.length - 1, Math.max(0, i + step))].focus();
});

const dock = h('div.dock', h('div.dock-scrim', { 'aria-hidden': true, onclick: () => setDock(false, false) }), wheelBox, dockToggle, sheet, tabbar);
document.body.append(abyss(), h('div.app', topbar, sidebar, main), dock);

const wide = matchMedia('(min-width: 900px)');
const dockOpen = () => dock.dataset.open === 'true';

function setDock(open, refocus = true) {
  dock.dataset.open = String(open);
  wheelBox.inert = !open || simple();
  sheet.inert = !open || !simple();
  dockToggle.setAttribute('aria-expanded', String(open));
  dockToggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
  moreTab.setAttribute('aria-expanded', String(open));
  wheel.set(activeIndex());
  // the chamber at the pin (or the open page's tile) takes focus, so arrows and Enter work straight away
  if (open) requestAnimationFrame(() => (simple() ? sheetButtons[activeIndex()].focus() : wheel.focus()));
  else if (refocus) (simple() ? moreTab : dockToggle).focus();
}
wide.addEventListener('change', () => wide.matches && dockOpen() && setDock(false, false));

function openRoute(i) {
  if (dockOpen()) setDock(false, false);
  ctx.go(`#/${ROUTES[i].path}`);
}

// Esc backs out to the menu (the wheel on phones); 1–9 jump straight to a page
document.addEventListener('keydown', (e) => {
  if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || document.querySelector('dialog[open], .block-screen')) return;
  const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable;
  if (e.key === 'Escape') {
    if (dockOpen()) return setDock(false);
    if (typing) e.target.blur();
    if (wide.matches) menu.focus();
    else setDock(true);
  } else if (!typing && /^[1-9]$/.test(e.key) && ROUTES[e.key - 1]) {
    openRoute(e.key - 1);
  }
});

function renderNav(current) {
  if (!navList.contains(document.activeElement)) menu.set(ROUTES.indexOf(current));
  if (!dockOpen()) wheel.set(ROUTES.indexOf(current));
  navButtons.forEach((li, i) => {
    if (ROUTES[i] === current) li.firstChild.dataset.page = 'true';
    else delete li.firstChild.dataset.page;
  });
  // Simple's tab bar: a page that isn't on it lights up More
  for (const b of [...tabButtons, moreTab]) b.removeAttribute('aria-current');
  (tabButtons.find((b) => b.dataset.path === current.path) || moreTab).setAttribute('aria-current', 'page');
  sheetButtons.forEach((b, i) => (ROUTES[i] === current ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')));
  topbar.querySelector('.topbar-title').textContent = current.label;
}

let deferred = false;
let shown = null; // the top-level page on screen
let enterTimer = 0;

/** Top-level page changes play the cover/reveal transition; anything else re-renders in place. */
function onHash() {
  const { r } = route();
  if (!shown || r.path === shown) return render();
  menu.set(ROUTES.indexOf(r)); // the selection moves at once; the screen swaps under cover
  // keyboard users browsing the menu stay on it (on the new page's entry); otherwise the new screen takes focus
  const done = () => (navList.contains(document.activeElement) ? menu.focus() : main.focus({ preventScroll: true }));
  if (simple()) {
    // Simple: a screen wipe, in the direction of travel along the menu. The tab bar
    // and title update at once; the page swaps under the wipe.
    const from = ROUTES.findIndex((x) => x.path === shown);
    renderNav(r);
    return wipe({ rect: wipeRect(), dir: ROUTES.indexOf(r) >= from ? 1 : -1, onCovered: () => render(), onDone: done });
  }
  screenTransition({ onCovered: () => render(true), onDone: done });
}

/** The content area: below the top bar and above the tab bar on phones, right of the sidebar on desktop. */
function wipeRect() {
  const vw = document.documentElement.clientWidth;
  if (wide.matches) {
    const left = sidebar.getBoundingClientRect().right;
    return { left, top: 0, width: vw - left, height: innerHeight };
  }
  const top = topbar.getBoundingClientRect().bottom;
  return { left: 0, top, width: vw, height: tabbar.getBoundingClientRect().top - top };
}

function render(entering = false) {
  deferred = false; // a full render shows everything, held-back changes included
  const { r, params } = route();
  ctx.params = params;
  renderNav(r);
  const y = main.scrollTop;
  const sameView = main.dataset.view === r.path + '?' + params;
  const page = r.view.render(ctx);
  main.replaceChildren(page);
  main.dataset.view = r.path + '?' + params;
  shown = r.path;
  if (sameView) main.scrollTop = y;
  else {
    main.scrollTop = 0;
    window.scrollTo(0, 0);
  }
  if (entering && !reduceMotion()) {
    // panels slide in from the left on a 42 ms stagger, once per screen change
    [...page.children].forEach((c, i) => c.style.setProperty('--i', i));
    main.classList.add('entering');
    clearTimeout(enterTimer);
    enterTimer = setTimeout(() => main.classList.remove('entering'), 900);
  }
  renderStatus();
}

/**
 * A change from another device mustn't wipe what's being typed (wait for blur)
 * or a card being swiped (the view's busy() says so; it calls ctx.settle() after).
 */
function renderSoon(source) {
  const a = document.activeElement;
  const typing = a && main.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName);
  if (source === 'remote' && (typing || route().r.view.busy?.())) {
    deferred = true;
    return;
  }
  render();
}
main.addEventListener('focusout', () => {
  if (deferred) {
    deferred = false;
    setTimeout(render);
  }
});

function renderStatus() {
  const i = sync.info();
  for (const dot of [syncDot, topSyncDot]) {
    dot.className = 'sync-dot ' + (i.user ? i.state : 'off');
    dot.title = i.user ? (i.state === 'error' ? i.error : 'Synced with your account') : 'Not signed in';
  }
  const f = store.local('focus');
  focusChip.hidden = !f;
  if (f) focusChip.replaceChildren(h('span.p3-cmd__hint', 'Focus'), clock(F.remainingSec(f, now())));
  topbar.querySelector('.topbar-right').textContent = f ? clock(F.remainingSec(f, now())) : '';
}

// ---------- focus ----------

function syncBlocker() {
  blocker.sync(F.blockConfig(store.local('focus'), store.settings()));
}

function startFocus(opts) {
  store.local('focus', F.start(opts, now()));
  syncBlocker();
  notify('Focus started', 'Distracting apps and sites are blocked until the timer ends.');
}

function endFocus(finished) {
  const f = store.local('focus');
  if (!f) return;
  const session = F.toSession(f, now());
  store.batch(() => {
    if (session) store.put('sessions', session);
    if (session && finished && f.planId) {
      const plan = store.get('plans', f.planId);
      if (plan && F.planProgress(plan, store.all('sessions')) >= Number(plan.minutes || 0)) store.put('plans', { id: plan.id, done: true });
    }
    store.local('focus', null);
  });
  syncBlocker();
  if (finished) {
    notify('Focus finished', session ? `${session.minutes} minutes studied.` : 'Nice work.');
    toast('Focus session finished', 'Done');
  }
}

function tick() {
  const f = store.local('focus');
  if (!f) return;
  if (F.isOver(f, now())) return endFocus(true);
  const el = document.getElementById('focus-timer');
  if (el) el.textContent = clock(F.remainingSec(f, now()));
  document.querySelector('#focus-gauge .p3-gauge__fill')?.style.setProperty('--v', String(F.remainingSec(f, now()) / (f.minutes * 60)));
  renderStatus();
}

// ---------- blocked attempts ----------

let overlay = null;

blocker.onAttempt((a) => {
  const f = store.local('focus');
  if (!f) return;
  if (a.stage === 'warn' || !a.warned) store.local('focus', { ...f, attempts: (f.attempts || 0) + 1 });
  if (a.stage === 'warn') return toast(`${a.target} is blocked. Close the tab.`, 'Blocked');
  overlay?.remove();
  overlay = h(
    'div.block-screen',
    { role: 'alertdialog', 'aria-label': 'Blocked' },
    h('div.p3-panel.block-box', h('span.p3-toast__tag', 'Blocked'), h('h2.page-title', a.target), h('p', 'You’re focusing on ', h('b', f.topic || 'studying'), '.'), h('div.timer.small', clock(F.remainingSec(f, now())), ' left'), h('button.primary', { onclick: () => (overlay.remove(), (overlay = null)) }, 'Back to work')),
  );
  document.body.append(overlay);
  overlay.querySelector('button').focus();
});

// ---------- boot ----------

store.subscribe((source) => {
  syncBlocker();
  renderSoon(source);
  if (source === 'local') scheduleSync();
});
sync.subscribe(() => {
  renderStatus();
  if (route().r.path === 'settings') renderSoon('remote');
});
addEventListener('hashchange', onHash);

let syncTimer = null;
function scheduleSync() {
  clearTimeout(syncTimer);
  syncTimer = setTimeout(() => sync.syncNow(), 2500);
}
setInterval(() => sync.syncNow(), 60_000);
addEventListener('online', () => sync.syncNow());
document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && sync.syncNow());

// the native heartbeat keeps the clock going while the window is hidden
let lastTick = 0;
const guardedTick = () => {
  if (Date.now() - lastTick < 900) return;
  lastTick = Date.now();
  tick();
};
setInterval(guardedTick, 1000);
background.onHeartbeat(guardedTick);
background.onTray(async (act) => {
  if (act !== 'quit') return;
  if (store.local('focus') && !(await confirmBox('Quit Akechi?', 'A focus session is running. Quitting ends it early and stops blocking.', 'Quit', true))) return;
  endFocus(false);
  background.exit();
});

// a session that ran out while the app was closed counts as finished
if (store.local('focus') && F.isOver(store.local('focus'), now())) endFocus(true);
syncBlocker();
if (!location.hash) history.replaceState(null, '', '#/today');
render(true);
main.focus({ preventScroll: true });
sync.syncNow();
if (!isNative) document.body.classList.add('browser');

// once per start: a newer version on GitHub covers the app with the update prompt
update.checkOnStart();
// browser build: try the prompt with akechiUpdatePreview() in the console
if (!isNative) globalThis.akechiUpdatePreview = update.preview;
