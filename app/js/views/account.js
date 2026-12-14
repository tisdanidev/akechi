// Account: sign in or up to sync between devices; sync status.

import { h, header, field, formData, toast, dialog, choice, THEMES, getTheme, applyTheme } from '../ui.js';
import { getMotionPref, setMotionPref } from '../../p3kit/p3.js';

let mode = 'in'; // 'in' | 'up'
let busy = false;
let error = '';

export function render(ctx) {
  const { sync } = ctx;
  const info = sync.info();
  return h('section.page', header('Account', info.user ? `Signed in as ${info.user.email}` : 'Sign in to sync between your phone and computer.'), info.user ? signedIn(ctx, info) : signIn(ctx), appearance(ctx), server(ctx));
}

function signIn(ctx) {
  const { sync } = ctx;
  if (!sync.configured()) {
    return h('div.card', h('h2', 'Syncing isn’t set up'), h('p.muted', 'This build has no sync server. Everything is saved on this device. A server can be set below for testing.'));
  }
  const form = h(
    'form.stack',
    {
      onsubmit: async (e) => {
        e.preventDefault();
        const f = formData(e.target);
        busy = true;
        error = '';
        ctx.refresh();
        try {
          const ok = mode === 'in' ? await sync.signIn(f.email.trim(), f.password) : await sync.signUp(f.email.trim(), f.password);
          if (!ok) toast('Check your email to confirm your account, then sign in.');
          if (!ok) mode = 'in';
        } catch (err) {
          error = err.message;
        }
        busy = false;
        ctx.refresh();
      },
    },
    field('Email', h('input', { name: 'email', type: 'email', required: true, autocomplete: 'email' })),
    field('Password', h('input', { name: 'password', type: 'password', required: true, minlength: 6, autocomplete: mode === 'in' ? 'current-password' : 'new-password' })),
    error && h('p.error', error),
    h('button.primary.wide', { type: 'submit', disabled: busy }, busy ? 'Please wait…' : mode === 'in' ? 'Sign in' : 'Create account'),
    h(
      'button.link',
      {
        type: 'button',
        onclick: () => {
          mode = mode === 'in' ? 'up' : 'in';
          error = '';
          ctx.refresh();
        },
      },
      mode === 'in' ? 'New here? Create an account' : 'Have an account? Sign in',
    ),
  );
  return h('div.card', h('h2', mode === 'in' ? 'Sign in' : 'Create account'), h('p.muted', 'What you already have on this device is added to the account.'), form);
}

function signedIn(ctx, info) {
  const { sync } = ctx;
  const when = info.at ? new Date(info.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : null;
  const status = info.state === 'syncing' ? 'Syncing…' : info.state === 'error' ? `Couldn’t sync: ${info.error}` : when ? `Synced at ${when}` : 'Not synced yet';
  return h(
    'div.card',
    h('h2', 'Sync'),
    h('p', { class: info.state === 'error' ? 'error' : 'muted' }, status, info.pending ? ` · ${info.pending} changes waiting` : ''),
    h(
      'div.row.wrap',
      h('button.primary', { disabled: info.state === 'syncing', onclick: () => sync.syncNow() }, 'Sync now'),
      h(
        'button',
        {
          onclick: async () => {
            const erase = await dialog('Sign out?', (close) =>
              h(
                'div',
                h('p', 'Keep a copy of your data on this device, or remove it? It stays in your account either way.'),
                h('div.row.end.wrap', h('button', { type: 'button', onclick: () => close(false) }, 'Keep on device'), h('button.danger', { type: 'button', onclick: () => close(true) }, 'Remove from device')),
              ),
            );
            if (erase === null) return;
            await sync.signOut(erase);
          },
        },
        'Sign out',
      ),
    ),
  );
}

/** Theme and motion: saved on this device only. */
function appearance(ctx) {
  return h(
    'div.card',
    h('h2', 'Appearance'),
    h('p.muted', 'Saved on this device.'),
    h('div.setting', h('span.label', 'Colour'), choice('Colour', THEMES, getTheme(), (id) => (applyTheme(id, true), ctx.refresh()))),
    h(
      'div.setting',
      h('span.label', 'Motion'),
      choice('Motion', [{ id: 'system', label: 'Follow system' }, { id: 'always', label: 'Always animate' }, { id: 'reduce', label: 'Reduce' }], getMotionPref(), (id) => (setMotionPref(id), ctx.refresh())),
    ),
    h('p.hint', 'Windows turns animations off when Settings › Accessibility › Animation effects is off. Pick “Always animate” to keep them.'),
  );
}

function server(ctx) {
  const { sync } = ctx;
  const s = sync.serverInfo();
  return h(
    'details.card',
    h('summary', 'Sync server (testing)'),
    h(
      'form.stack',
      {
        onsubmit: (e) => {
          e.preventDefault();
          const f = formData(e.target);
          sync.setServer(f.url ? f.url : null, f.key || '');
          toast('Saved on this device', 'Saved');
        },
      },
      h('p.muted', 'A Supabase project URL and anon key, saved on this device only. See supabase/schema.sql.'),
      field('Project URL', h('input', { name: 'url', type: 'url', value: s?.url || '', placeholder: 'https://xxxx.supabase.co' })),
      field('Anon key', h('input', { name: 'key', value: s?.key || '' })),
      h('div.row.end', h('button.primary', { type: 'submit' }, 'Save')),
    ),
  );
}
