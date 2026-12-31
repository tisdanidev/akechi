// Settings: the account (sign in to sync between devices, sync status),
// appearance (design, colour, motion), the pet (a Togami pet pack) and updates.

import { h, header, field, formData, toast, dialog, confirmBox, choice, THEMES, getTheme, applyTheme, DESIGNS, getDesign, applyDesign } from '../ui.js';
import { normalize, suggest, accountCode, MIN_LENGTH } from '../passphrase.js';
import { getMotionPref, setMotionPref } from '../../p3kit/p3.js';
import { checkNow } from '../update.js';
import { updater, pet, isAndroid } from '../platform.js';

let busy = false;
let error = '';
let shown = false; // passphrase visible
let draft = ''; // keeps the field's text across re-renders
let updateCheck = { state: 'idle', text: '' }; // Check for updates: idle | checking | done

export function render(ctx) {
  const { sync } = ctx;
  const info = sync.info();
  const code = info.user && accountCode(info.user.email);
  return h(
    'section.page',
    header('Settings', info.user ? (code ? `Signed in · account ${code}` : `Signed in as ${info.user.email}`) : 'Sign in to sync between your phone and computer.'),
    info.user ? signedIn(ctx, info) : signIn(ctx),
    appearance(ctx),
    petCard(ctx),
    updates(ctx),
    server(ctx),
  );
}

function signIn(ctx) {
  const { sync } = ctx;
  if (!sync.configured()) {
    return h('div.card', h('h2', 'Syncing isn’t set up'), h('p.muted', 'This build has no sync server. Everything is saved on this device. A server can be set below for testing.'));
  }
  const input = h('input', {
    name: 'phrase',
    type: shown ? 'text' : 'password',
    required: true,
    value: draft,
    autocomplete: 'current-password',
    autocapitalize: 'off',
    autocorrect: 'off',
    spellcheck: false,
    oninput: (e) => (draft = e.target.value),
  });
  const form = h(
    'form.stack',
    {
      onsubmit: async (e) => {
        e.preventDefault();
        const phrase = draft;
        if (normalize(phrase).length < MIN_LENGTH) {
          error = `Use at least ${MIN_LENGTH} characters. A few random words work well.`;
          return ctx.refresh();
        }
        busy = true;
        error = '';
        ctx.refresh();
        try {
          let ok = await sync.signIn(phrase);
          if (!ok) {
            busy = false;
            ctx.refresh();
            const make = await confirmBox(
              'New account?',
              'No account uses this passphrase yet. Make one with it? Write the passphrase down: it’s the only way into your account, and it can’t be reset. To join an account you already have, cancel and check the spelling.',
              'Make account',
            );
            if (make) {
              busy = true;
              ctx.refresh();
              ok = await sync.createAccount(phrase);
            }
          }
          if (ok) {
            draft = '';
            shown = false;
            toast('Signed in. This device now syncs with your account.', 'Synced');
          }
        } catch (err) {
          error = err.message;
        }
        busy = false;
        ctx.refresh();
      },
    },
    field('Passphrase', input),
    h(
      'div.row.wrap',
      h('button', { type: 'button', onclick: () => ((shown = !shown), ctx.refresh()) }, shown ? 'Hide' : 'Show'),
      h(
        'button',
        {
          type: 'button',
          onclick: () => {
            draft = suggest();
            shown = true;
            error = '';
            ctx.refresh();
          },
        },
        'Suggest one',
      ),
    ),
    error && h('p.error', error),
    h('button.primary.wide', { type: 'submit', disabled: busy }, busy ? 'Please wait…' : 'Sign in'),
  );
  return h(
    'div.card',
    h('h2', 'Sign in'),
    h('p.muted', 'One passphrase is your whole account. Type the same one on your computer and your phone and they share everything. A new passphrase makes a new account; what you already have on this device is added to it.'),
    h('p.hint', 'Capitals and extra spaces don’t matter. There’s no reset, so keep it somewhere safe.'),
    form,
  );
}

function signedIn(ctx, info) {
  const { sync } = ctx;
  const when = info.at ? new Date(info.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : null;
  const status = info.state === 'syncing' ? 'Syncing…' : info.state === 'error' ? `Couldn’t sync: ${info.error}` : when ? `Synced at ${when}` : 'Not synced yet';
  return h(
    'div.card',
    h('h2', 'Account'),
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

const ACCENTS = { sees: 'Blue', portable: 'Pink', darkhour: 'Green' };

/** Design, colour and motion: saved on this device only. */
function appearance(ctx) {
  const simple = getDesign() === 'simple';
  return h(
    'div.card',
    h('h2', 'Appearance'),
    h('p.muted', 'Saved on this device.'),
    h(
      'div.setting',
      h('span.label', 'Design'),
      choice('Design', DESIGNS, getDesign(), (id) => (applyDesign(id), ctx.refresh())),
      h('p.hint', simple ? 'Simple: plain black, rounded and quiet.' : 'Persona: deep water, sharp corners and animated menus.'),
    ),
    h(
      'div.setting',
      h('span.label', simple ? 'Accent colour' : 'Colour'),
      // Simple uses each theme only for its accent, so it names the colour instead
      choice('Colour', simple ? THEMES.map((t) => ({ ...t, label: ACCENTS[t.id] })) : THEMES, getTheme(), (id) => (applyTheme(id, true), ctx.refresh())),
    ),
    h(
      'div.setting',
      h('span.label', 'Motion'),
      choice('Motion', [{ id: 'system', label: 'Follow system' }, { id: 'always', label: 'Always animate' }, { id: 'reduce', label: 'Reduce' }], getMotionPref(), (id) => (setMotionPref(id), ctx.refresh())),
    ),
    h('p.hint', 'Windows turns animations off when Settings › Accessibility › Animation effects is off. Pick “Always animate” to keep them.'),
  );
}

/** The pet: import a Togami pet pack (.zip), show or hide it, remove it. Per device. */
function petCard(ctx) {
  const p = ctx.pet;
  const name = p.name();
  const where = pet.inPage ? 'in the corner of Akechi' : 'on your desktop';
  const file = h('input', { type: 'file', accept: '.zip,application/zip', hidden: true, onchange: (e) => e.target.files[0] && p.import(e.target.files[0]) });
  return h(
    'div.card',
    h('h2', pet.inPage ? 'Pet' : 'Desktop pet'),
    name
      ? h(
          'div.setting',
          h('span.label', `Show ${name}`),
          choice(`Show ${name}`, [{ id: 'on', label: 'On' }, { id: 'off', label: 'Off' }], p.on() ? 'on' : 'off', (id) => p.setOn(id === 'on')),
          h('p.hint', `Sits ${where} and reacts to your focus sessions. ${isAndroid ? 'Tap to poke, press and hold for options.' : pet.inPage ? 'Click to poke, right-click for options.' : 'Drag to move, right-click for options.'}`),
        )
      : h('p.muted', pet.canImport ? `Import a pet pack (a .zip with pet.json, its style and its frames) to get a character ${where} that reacts to your focus sessions. Packs made for Togami work as they are.` : 'Browser version: put an unzipped pet pack in the packs/current folder of the project and reload.'),
    pet.canImport &&
      h(
        'div.row.wrap',
        h('button', { type: 'button', disabled: Boolean(p.busy()), onclick: () => file.click() }, p.busy() || (name ? 'Replace pet pack' : 'Import pet pack')),
        name && h('button', { type: 'button', onclick: async () => (await confirmBox(`Remove ${name}?`, 'The pet pack is deleted from this device. You can import it again later.', 'Remove', true)) && p.remove() }, 'Remove pet'),
        file,
      ),
  );
}

/** Check for updates by hand. A newer version opens the same full-screen prompt as on start. */
function updates(ctx) {
  const checking = updateCheck.state === 'checking';
  return h(
    'div.card',
    h('h2', 'Updates'),
    h('p.muted', updater.available ? 'Akechi checks each time it starts. You can also check now.' : 'Updates come with the desktop and Android apps. The browser version is always the latest.'),
    h(
      'div.row',
      h(
        'button',
        {
          type: 'button',
          disabled: checking || !updater.available,
          onclick: async () => {
            updateCheck = { state: 'checking', text: '' };
            ctx.refresh();
            const r = await checkNow();
            const text =
              r.status === 'latest'
                ? `You have the latest version${r.version ? ` (${r.version})` : ''}.`
                : r.status === 'new'
                  ? `Akechi ${r.version} is out.`
                  : r.status === 'error'
                    ? 'Couldn’t reach GitHub. Check your connection and try again.'
                    : '';
            updateCheck = { state: 'done', text };
            ctx.refresh();
          },
        },
        checking ? 'Checking…' : 'Check for updates',
      ),
      updateCheck.text && h('p.hint.grow', { role: 'status' }, updateCheck.text),
    ),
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
      h('p.muted', 'A Supabase project URL and publishable key, saved on this device only. See supabase/.'),
      field('Project URL', h('input', { name: 'url', type: 'url', value: s?.url || '', placeholder: 'https://xxxx.supabase.co' })),
      field('Publishable key', h('input', { name: 'key', value: s?.key || '' })),
      h('div.row.end', h('button.primary', { type: 'submit' }, 'Save')),
    ),
  );
}
