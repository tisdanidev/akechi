// Small DOM helpers shared by the views.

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
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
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
export const header = (title, sub, ...actions) => h('header.page-head', h('div', h('h1', title), sub && h('p.sub', sub)), actions.length ? h('div.actions', actions) : null);

export const empty = (text) => h('p.empty', text);

/** A modal dialog. `body(close)` returns its content. Resolves when closed. */
export function dialog(title, body) {
  return new Promise((resolve) => {
    const d = h('dialog.dialog');
    const close = (v) => {
      d.close();
      d.remove();
      resolve(v);
    };
    d.append(h('div.dialog-head', h('h2', title), h('button.icon', { type: 'button', 'aria-label': 'Close', onclick: () => close(null) }, '×')), body(close));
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

export function toast(text) {
  const t = h('div.toast', { role: 'status' }, text);
  document.body.append(t);
  setTimeout(() => t.remove(), 3500);
}

export const COLORS = ['#3b6fd8', '#d8573b', '#2f9e6a', '#9b59c9', '#d89b1f', '#1f9fb0', '#c9417f', '#6b7280'];

/** <select> of subjects (with "No subject"). */
export function subjectSelect(store, name = 'subjectId', value = '') {
  const subs = store.all('subjects').sort((a, b) => a.name.localeCompare(b.name));
  return h('select', { name }, h('option', { value: '' }, 'No subject'), subs.map((s) => h('option', { value: s.id, selected: s.id === value }, s.name)));
}

export function subjectTag(store, id) {
  const s = id && store.get('subjects', id);
  if (!s) return null;
  return h('span.tag', { style: { '--c': s.color } }, s.name);
}
