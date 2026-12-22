// Small DOM helpers shared by the views. The look comes from the P3 Kit
// (app/p3kit): dialogs are p3-modal panels and toasts are p3-toast banners.

import { shatter } from '../p3kit/p3.js';
import { systemBars } from './platform.js';

/** h('button.primary', { onclick }, 'Save') */
export function h(tag, props, ...children) {
  const [name, ...classes] = tag.split('.');
  const el = document.createElement(name || 'div');
  if (classes.length) el.className = classes.join(' ');
  if (props && (typeof props !== 'object' || props instanceof Node || Array.isArray(props))) {
    children.unshift(props);
    props = null;
  }
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    // setProperty, because assigning el.style['--c'] silently drops custom properties
    else if (k === 'style' && typeof v === 'object') for (const [p, x] of Object.entries(v)) p.startsWith('--') ? el.style.setProperty(p, x) : (el.style[p] = x);
    else if (k === 'class') el.className += (el.className ? ' ' : '') + v;
    else if (k in el && k !== 'list' && k !== 'form') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : String(c));
  }
  return el;
}

/** A labelled form field. */
export const field = (label, input, hint) => h('label.field', h('span.label', label), input, hint && h('span.hint', hint));

/** Reads a form's named fields into an object. */
export const formData = (form) => Object.fromEntries(new FormData(form).entries());

/** A page header: title, optional subtitle and actions on the right. */
export const header = (title, sub, ...actions) => h('header.page-head', h('div', h('h1.page-title', title), sub && h('p.sub', sub)), actions.length ? h('div.actions', actions) : null);

export const empty = (text) => h('p.empty', text);

/** A modal dialog. `body(close)` returns its content. Resolves when closed. */
export function dialog(title, body) {
  return new Promise((resolve) => {
    const d = h('dialog.p3-modal.dialog', { 'aria-label': title });
    const close = (v) => {
      d.close();
      d.remove();
      resolve(v);
    };
    d.append(h('div.p3-panel', h('div.dialog-head', h('h2.p3-panel__title', title), h('button.icon', { type: 'button', 'aria-label': 'Close', onclick: () => close(null) }, '×')), body(close)));
    d.addEventListener('cancel', (e) => {
      e.preventDefault();
      close(null);
    });
    document.body.append(d);
    d.showModal();
  });
}

export function confirmBox(title, text, yes = 'OK', danger = false) {
  return dialog(title, (close) =>
    h(
      'div',
      h('p', text),
      h('div.row.end', h('button', { type: 'button', onclick: () => close(false) }, 'Cancel'), h(danger ? 'button.danger' : 'button.primary', { type: 'button', onclick: () => close(true) }, yes)),
    ),
  );
}

let toasts = null;

/** A banner that slams in from the left. `tag` is a short pixel label. */
export function toast(text, tag = 'Notice') {
  if (!toasts) document.body.append((toasts = h('div.p3-toasts', { role: 'status', 'aria-live': 'polite' })));
  while (toasts.children.length > 2) toasts.firstChild.remove();
  const t = h('div.p3-toast', h('span.p3-toast__tag', tag), h('span', text));
  toasts.append(t);
  setTimeout(() => {
    t.dataset.leaving = 'true';
    setTimeout(() => t.remove(), 220);
  }, 3000);
}

// ---------- theme (P3 Kit: sees | portable | darkhour), saved per device ----------

export const THEMES = [
  { id: 'sees', label: 'Tide' },
  { id: 'portable', label: 'Rose' },
  { id: 'darkhour', label: 'Dark Hour' },
];
const THEME_KEY = 'akechi.theme';

export function getTheme() {
  try {
    const t = localStorage.getItem(THEME_KEY);
    if (THEMES.some((x) => x.id === t)) return t;
  } catch {
    /* storage unavailable */
  }
  return 'sees';
}

/** Applies a theme. With `animate`, the old colour shatters away (theme changes only, Persona design only). */
export function applyTheme(id, animate = false) {
  const root = document.documentElement;
  if (animate && root.dataset.p3Theme !== id && getDesign() === 'p3') shatter(getComputedStyle(root).getPropertyValue('--p3-abyss').trim());
  root.dataset.p3Theme = id;
  try {
    localStorage.setItem(THEME_KEY, id);
  } catch {
    /* ignore */
  }
  const abyss = getComputedStyle(root).getPropertyValue('--p3-abyss').trim();
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', abyss);
  systemBars(abyss);
}

// ---------- design: Simple (simple/simple.css, the default) or Persona (the P3 Kit), saved per device ----------
// Simple is plain black and rounded. It restyles the same markup through
// <html data-design="simple">; the colour theme picks its accent colour.

export const DESIGNS = [
  { id: 'simple', label: 'Simple' },
  { id: 'p3', label: 'Persona' },
];
const DEFAULT_DESIGN = 'simple';
const DESIGN_KEY = 'akechi.design';

export function getDesign() {
  try {
    const d = localStorage.getItem(DESIGN_KEY);
    if (DESIGNS.some((x) => x.id === d)) return d;
  } catch {
    /* storage unavailable */
  }
  return DEFAULT_DESIGN;
}

export function applyDesign(id) {
  document.documentElement.dataset.design = id;
  try {
    localStorage.setItem(DESIGN_KEY, id);
  } catch {
    /* ignore */
  }
  applyTheme(getTheme()); // the page background (and the system bars) changes with the design
}

export const COLORS = ['#3b6fd8', '#d8573b', '#2f9e6a', '#9b59c9', '#d89b1f', '#1f9fb0', '#c9417f', '#6b7280'];

/** <select> of subjects (with "No subject"). */
export function subjectSelect(store, name = 'subjectId', value = '') {
  const subs = store.all('subjects').sort((a, b) => a.name.localeCompare(b.name));
  return h('select', { name }, h('option', { value: '' }, 'No subject'), subs.map((s) => h('option', { value: s.id, selected: s.id === value }, s.name)));
}

/** Shoulder-button tabs: one choice from a few. `options` is [{ id, label }]. */
export function choice(label, options, value, onpick) {
  return h(
    'div.p3-tabs',
    { role: 'tablist', 'aria-label': label },
    options.map((o) => h('button.p3-tabs__tab', { type: 'button', role: 'tab', 'aria-selected': String(o.id === value), onclick: () => onpick(o.id) }, o.label)),
  );
}

export function subjectTag(store, id) {
  const s = id && store.get('subjects', id);
  if (!s) return null;
  return h('span.tag', { style: { '--c': s.color } }, s.name);
}
