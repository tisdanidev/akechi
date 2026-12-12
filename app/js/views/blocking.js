// Blocking: the apps and sites blocked during focus sessions, and a list that
// is never blocked. Locked while a session runs.

import { h, header, empty, toast } from '../ui.js';
import { cleanEntry, looksLikeSite } from '../focus.js';
import { access, isNative } from '../platform.js';

export function render(ctx) {
  const { store } = ctx;
  const s = store.settings();
  const locked = Boolean(store.local('focus'));
  const save = (patch) => store.put('settings', { id: 'main', ...patch });

  const list = (title, items, onRemove, hint) =>
    h(
      'div.card',
      h('h2', title),
      hint && h('p.muted', hint),
      items.length
        ? h('ul.chips', items.map((x) => h('li.chip', h('span', x), !locked && h('button.icon', { 'aria-label': `Remove ${x}`, onclick: () => onRemove(x) }, '×'))))
        : empty('Nothing here.'),
    );

  const addForm = h(
    'form.row.add-block',
    {
      onsubmit: (e) => {
        e.preventDefault();
        const input = e.target.entry;
        const raw = input.value;
        if (!raw.trim()) return;
        const kind = e.target.kind.value === 'auto' ? (looksLikeSite(raw) ? 'site' : 'app') : e.target.kind.value;
        const v = cleanEntry(raw, kind);
        const key = kind === 'site' ? 'sites' : 'apps';
        if (s.blocklist[key].some((x) => x.toLowerCase() === v.toLowerCase())) return toast(`${v} is already blocked`);
        save({ blocklist: { ...s.blocklist, [key]: [...s.blocklist[key], v] } });
        input.value = '';
      },
    },
    h('input.grow', { name: 'entry', placeholder: 'youtube.com or Discord', disabled: locked, 'aria-label': 'App or site' }),
    h('select', { name: 'kind', disabled: locked, 'aria-label': 'Kind' }, h('option', { value: 'auto' }, 'Auto'), h('option', { value: 'site' }, 'Site'), h('option', { value: 'app' }, 'App')),
    h('button.primary', { type: 'submit', disabled: locked }, 'Block'),
  );

  const perm = access.needed ? h('div.card', h('h2', 'Permission'), h('p.muted', 'macOS needs Accessibility to read tab titles and close tabs.'), h('button', { onclick: () => access.request() }, 'Open Accessibility settings')) : null;

  return h(
    'section.page',
    header('Blocking', locked ? 'Locked while a focus session runs.' : 'Used by every focus session.'),
    h('div.card', h('h2', 'Add'), addForm, h('p.hint', 'Sites: every page and subdomain counts. Apps: matched by program name.')),
    list('Sites', s.blocklist.sites, (x) => save({ blocklist: { ...s.blocklist, sites: s.blocklist.sites.filter((y) => y !== x) } }), 'A blocked tab gets 5 seconds to be closed, then Akechi closes it.'),
    list('Apps', s.blocklist.apps, (x) => save({ blocklist: { ...s.blocklist, apps: s.blocklist.apps.filter((y) => y !== x) } })),
    !isNative && h('p.note', 'This is the browser build: blocking only works in the desktop app.'),
    perm,
  );
}
