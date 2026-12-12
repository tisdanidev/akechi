// Akechi's UI: navigation, routing, the focus clock, blocking and syncing.
// Views live in ./views; each renders the whole page from the store.

import { createStore } from './store.js';
import { createSync } from './sync.js';
import { h, confirmBox, toast } from './ui.js';
import { clock } from './dates.js';
import * as F from './focus.js';
import { blocker, notify, background, isNative } from './platform.js';
import * as today from './views/today.js';
import * as calendar from './views/calendar.js';
import * as exams from './views/exams.js';
import * as cards from './views/cards.js';
import * as focus from './views/focus.js';
import * as blocking from './views/blocking.js';
import * as subjects from './views/subjects.js';
import * as account from './views/account.js';

const ROUTES = [
  { path: 'today', label: 'Today', view: today },
  { path: 'calendar', label: 'Calendar', view: calendar },
  { path: 'exams', label: 'Exams', view: exams },
  { path: 'cards', label: 'Flashcards', view: cards },
  { path: 'focus', label: 'Focus', view: focus },
  { path: 'blocking', label: 'Blocking', view: blocking },
  { path: 'subjects', label: 'Subjects', view: subjects },
  { path: 'account', label: 'Account', view: account },
];

const store = createStore();
const sync = createSync({ store });
const now = () => Date.now();

// ---------- routing ----------

function route() {
  const [path, query] = location.hash.replace(/^#\/?/, '').split('?');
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
  startFocus,
  endFocus: () => endFocus(false),
  simulateBlock: (t) => blocker.simulate(t, t.includes('.') ? 'site' : 'app'),
};

// ---------- shell ----------

const main = h('main.main', { id: 'main', tabindex: -1 });
const navList = h('ul.nav');
const syncDot = h('span.sync-dot', { 'aria-hidden': true });
const focusChip = h('button.focus-chip', { hidden: true, onclick: () => ctx.go('#/focus') });
const sidebar = h('nav.sidebar', { 'aria-label': 'Main' }, h('div.brand', 'Akechi', syncDot), navList, focusChip);
const scrim = h('div.scrim', { onclick: () => setDrawer(false) });
const topbar = h(
  'header.topbar',
  h('button.icon.menu-btn', { 'aria-label': 'Menu', onclick: () => setDrawer(true) }, '☰'),
  h('span.topbar-title'),
  h('span.topbar-right'),
);
document.body.append(h('div.app', topbar, sidebar, scrim, main));

function setDrawer(open) {
  document.body.classList.toggle('drawer-open', open);
}

function renderNav(current) {
  navList.replaceChildren(
    ...ROUTES.map((r) => h('li', h('a', { href: `#/${r.path}`, class: r === current ? 'active' : '', 'aria-current': r === current ? 'page' : null, onclick: () => setDrawer(false) }, r.label))),
  );
  topbar.querySelector('.topbar-title').textContent = current.label;
}

let deferred = false;

function render() {
  const { r, params } = route();
  ctx.params = params;
  renderNav(r);
  const y = main.scrollTop;
  const sameView = main.dataset.view === r.path + '?' + params;
  main.replaceChildren(r.view.render(ctx));
  main.dataset.view = r.path + '?' + params;
  if (sameView) main.scrollTop = y;
  else {
    main.scrollTop = 0;
    window.scrollTo(0, 0);
  }
  renderStatus();
}

/** A change from another device mustn't wipe what's being typed: wait for blur. */
function renderSoon(source) {
  const a = document.activeElement;
  if (source === 'remote' && a && main.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) {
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
  syncDot.className = 'sync-dot ' + (i.user ? i.state : 'off');
  syncDot.title = i.user ? (i.state === 'error' ? i.error : 'Synced with your account') : 'Not signed in';
  const f = store.local('focus');
  focusChip.hidden = !f;
  if (f) focusChip.textContent = `Focus · ${clock(F.remainingSec(f, now()))}`;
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
    toast('Focus session finished');
  }
}

function tick() {
  const f = store.local('focus');
  if (!f) return;
  if (F.isOver(f, now())) return endFocus(true);
  const el = document.getElementById('focus-timer');
  if (el) el.textContent = clock(F.remainingSec(f, now()));
  renderStatus();
}

// ---------- blocked attempts ----------

let overlay = null;

blocker.onAttempt((a) => {
  const f = store.local('focus');
  if (!f) return;
  if (a.stage === 'warn' || !a.warned) store.local('focus', { ...f, attempts: (f.attempts || 0) + 1 });
  if (a.stage === 'warn') return toast(`${a.target} is blocked. Close the tab.`);
  overlay?.remove();
  overlay = h(
    'div.block-screen',
    { role: 'alertdialog', 'aria-label': 'Blocked' },
    h('div.block-box', h('h2', `${a.target} is blocked`), h('p', 'You’re focusing on ', h('b', f.topic || 'studying'), '.'), h('div.timer.small', clock(F.remainingSec(f, now())), ' left'), h('button.primary', { onclick: () => (overlay.remove(), (overlay = null)) }, 'Back to work')),
  );
  document.body.append(overlay);
});

// ---------- boot ----------

store.subscribe((source) => {
  syncBlocker();
  renderSoon(source);
  if (source === 'local') scheduleSync();
});
sync.subscribe(() => {
  renderStatus();
  if (route().r.path === 'account') renderSoon('remote');
});
addEventListener('hashchange', render);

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
render();
sync.syncNow();
if (!isNative) document.body.classList.add('browser');
