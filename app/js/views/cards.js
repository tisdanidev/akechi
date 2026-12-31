// Flashcards: decks (optionally tied to a subject), cards, and review with
// spaced repetition (srs.js).

import { h, header, empty, field, formData, dialog, subjectSelect, subjectTag, confirmBox, choice } from '../ui.js';
import { newCard, dueCards } from '../srs.js';
import { study, startSession } from './study.js';

export { busy } from './study.js';

export function render(ctx) {
  const deckId = ctx.params.get('deck');
  const deck = deckId && ctx.store.get('decks', deckId);
  if (deck && ctx.params.get('study')) return study(ctx, deck);
  if (deck) return deckPage(ctx, deck);
  return decks(ctx);
}

// How the deck list is grouped: by folder or by subject. Remembered per device.
const SORTS = [
  { id: 'folder', label: 'Folders' },
  { id: 'subject', label: 'Subjects' },
];
const SORT_KEY = 'akechi.cards.by';

function savedSort() {
  try {
    return localStorage.getItem(SORT_KEY) === 'subject' ? 'subject' : 'folder';
  } catch {
    return 'folder';
  }
}

const byName = (a, b) => a.name.localeCompare(b.name);

/** Decks split into groups: [{ key, name, folder?, subjectId?, decks }]. Ungrouped decks come last. */
export function groupDecks(store, by) {
  const list = store.all('decks').sort(byName);
  if (by === 'subject') {
    const subs = store.all('subjects').sort(byName);
    const known = new Set(subs.map((s) => s.id));
    const groups = subs.map((s) => ({ key: s.id, name: s.name, subjectId: s.id, color: s.color, decks: list.filter((d) => d.subjectId === s.id) })).filter((g) => g.decks.length);
    const rest = list.filter((d) => !known.has(d.subjectId));
    if (rest.length) groups.push({ key: 'none', name: 'No subject', decks: rest });
    return groups;
  }
  const folders = store.all('folders').sort(byName);
  const known = new Set(folders.map((f) => f.id));
  // Empty folders stay visible so a new folder shows up straight away.
  const groups = folders.map((f) => ({ key: f.id, name: f.name, folder: f, decks: list.filter((d) => d.folderId === f.id) }));
  const rest = list.filter((d) => !known.has(d.folderId));
  if (rest.length) groups.push({ key: 'none', name: folders.length ? 'No folder' : 'All decks', decks: rest });
  return groups;
}

function decks(ctx) {
  const { store } = ctx;
  const now = ctx.now();
  const cards = store.all('cards');
  const by = ctx.params.get('by') === 'subject' || ctx.params.get('by') === 'folder' ? ctx.params.get('by') : savedSort();
  const totalDue = dueCards(cards, now).length;
  const hasDecks = store.all('decks').length > 0;
  const groups = groupDecks(store, by);
  const pick = (id) => {
    try {
      localStorage.setItem(SORT_KEY, id);
    } catch {
      // per-device convenience only
    }
    ctx.go(`#/cards?by=${id}`);
  };

  const deckCard = (d) => {
    const own = cards.filter((c) => c.deckId === d.id);
    const due = dueCards(own, now).length;
    const folder = d.folderId && store.get('folders', d.folderId);
    return h(
      'div.card.deck',
      h(
        'button.deck-open',
        { onclick: () => ctx.go(`#/cards?deck=${d.id}`) },
        h('div.title', d.name),
        // Show the other way of sorting on each deck, so both are visible at once.
        h('div.meta', by === 'folder' ? subjectTag(store, d.subjectId) : folder ? h('span.folder-name', folder.name) : null, `${own.length} cards`),
      ),
      h('div.row', h('span.pill', { class: due ? 'accent' : '' }, `${due} due`), studyButton(ctx, d, due, own.length)),
    );
  };

  const group = (g) => {
    const due = dueCards(
      cards.filter((c) => g.decks.some((d) => d.id === c.deckId)),
      now,
    ).length;
    const preset = by === 'folder' ? { folderId: g.folder?.id } : { subjectId: g.subjectId };
    return h(
      'section.deck-group',
      { 'aria-label': g.name },
      h(
        'div.group-head',
        h('h2', g.color ? { style: { '--c': g.color } } : null, g.color ? h('span.group-swatch', { 'aria-hidden': 'true' }) : null, g.name),
        h('span.meta', `${g.decks.length} ${g.decks.length === 1 ? 'deck' : 'decks'}${due ? ` · ${due} due` : ''}`),
        h(
          'div.actions',
          g.folder && h('button', { onclick: () => editFolder(ctx, g.folder) }, 'Edit folder'),
          g.key !== 'none' && h('button', { onclick: () => editDeck(ctx, null, preset) }, 'Add deck'),
        ),
      ),
      g.decks.length ? h('div.deck-grid', g.decks.map(deckCard)) : h('div.card.card-quiet', empty('No decks in this folder yet. Add one, or move a deck here with Edit deck.')),
    );
  };

  return h(
    'section.page',
    header(
      'Flashcards',
      totalDue ? `${totalDue} due for review` : 'Nothing due right now',
      h('button', { onclick: () => editFolder(ctx) }, 'New folder'),
      h('button.primary', { onclick: () => editDeck(ctx) }, 'New deck'),
    ),
    hasDecks || store.all('folders').length ? h('div.card', choice('Sort decks by', SORTS, by, pick)) : null,
    groups.length
      ? groups.map(group)
      : h('div.card', empty(by === 'subject' && hasDecks ? 'No decks yet.' : 'Make a deck for each subject or topic, then add cards to it. Folders keep related decks together.')),
  );
}

function editFolder(ctx, folder) {
  const { store } = ctx;
  return dialog(folder ? 'Edit folder' : 'New folder', (close) =>
    h(
      'form.stack',
      {
        onsubmit: (e) => {
          e.preventDefault();
          const f = formData(e.target);
          if (!f.name.trim()) return;
          store.put('folders', { id: folder?.id, name: f.name.trim() });
          close(true);
          if (!folder) ctx.go('#/cards?by=folder');
        },
      },
      field('Name', h('input', { name: 'name', required: true, value: folder?.name || '', maxlength: 80 })),
      h(
        'div.row.end',
        folder &&
          h(
            'button.danger.left',
            {
              type: 'button',
              onclick: async () => {
                if (!(await confirmBox('Delete folder?', `${folder.name} is removed; its decks and cards are kept without a folder.`, 'Delete', true))) return;
                store.batch(() => {
                  for (const d of store.all('decks')) if (d.folderId === folder.id) store.put('decks', { id: d.id, folderId: null });
                  store.remove('folders', folder.id);
                });
                close(true);
              },
            },
            'Delete',
          ),
        h('button', { type: 'button', onclick: () => close(false) }, 'Cancel'),
        h('button.primary', { type: 'submit' }, 'Save'),
      ),
    ),
  );
}

function folderSelect(store, value = '') {
  const folders = store.all('folders').sort(byName);
  return h('select', { name: 'folderId' }, h('option', { value: '' }, 'No folder'), folders.map((f) => h('option', { value: f.id, selected: f.id === value }, f.name)));
}

function startStudy(ctx, d, practice = false) {
  startSession(ctx.store, d, ctx.now(), practice);
  ctx.go(`#/cards?deck=${d.id}&study=1${practice ? '&all=1' : ''}`);
}

/** Review the due cards; a finished deck can still be practised from the top. */
function studyButton(ctx, d, due, count) {
  if (due) return h('button.primary', { onclick: () => startStudy(ctx, d) }, 'Review');
  return h('button', { disabled: !count, title: count ? 'Go through every card again. Schedules stay as they are.' : null, onclick: () => startStudy(ctx, d, true) }, 'Practise');
}

/*
 * The deck page is the card editor, Quizlet-style: every card is a Front/Back pair you
 * can type into straight away, saved as you go (no Edit button). A blank card waits at
 * the bottom, or right under the card you were on after Ctrl/⌘+Enter; filling it in and
 * pressing Tab (or Ctrl/⌘+Enter) adds it and opens a new blank card under it.
 */

// The blank card being typed. Kept here so a re-render doesn't lose it; after = the card it sits under (null: the end).
let draft = { deckId: null, after: null, front: '', back: '' };
const blank = (deckId, after = null) => ({ deckId, after, front: '', back: '' });
const draftFor = (deckId) => (draft.deckId === deckId ? draft : (draft = blank(deckId)));

const deckCards = (store, deckId) =>
  store
    .all('cards')
    .filter((c) => c.deckId === deckId)
    .sort((a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0));

// Edits to existing cards wait a moment (or for the field to lose focus), then save without a re-render.
const pending = new Map(); // card id -> { timer, run }

function queueSave(ctx, id, row, wait) {
  clearTimeout(pending.get(id)?.timer);
  const run = () => {
    clearTimeout(pending.get(id)?.timer);
    pending.delete(id);
    const front = row.querySelector('[name=front]').value.trim();
    const back = row.querySelector('[name=back]').value.trim();
    const card = ctx.store.get('cards', id);
    // a card needs both sides; a half-empty one keeps its old text until it's filled in again
    if (!card || !front || !back || (card.front === front && card.back === back)) return;
    ctx.quietly(() => ctx.store.put('cards', { id, front, back }));
  };
  pending.set(id, { run, timer: setTimeout(run, wait) });
}
const flushSaves = () => [...pending.values()].forEach((p) => p.run());

/** Focus a field with the caret at the end of its text. */
function focusEnd(el) {
  if (!el) return;
  el.focus();
  el.setSelectionRange(el.value.length, el.value.length);
}
const draftField = (name) => focusEnd(document.querySelector(`.deck-cards [data-key="new:${name}"]`));

/** Move the blank card (under a card, or to the end with null) and put the cursor in it. */
function moveDraft(ctx, deckId, after) {
  flushSaves();
  draftFor(deckId).after = after;
  ctx.refresh();
  draftField('front');
}

/** Add the blank card if both sides are filled in; a new blank card opens right under it. */
function addDraft(ctx, deckId) {
  const { store } = ctx;
  const d = draftFor(deckId);
  const front = d.front.trim();
  const back = d.back.trim();
  if (!front || !back) return draftField(front ? 'back' : 'front');
  flushSaves();
  const cards = deckCards(store, deckId);
  const i = d.after ? cards.findIndex((c) => c.id === d.after) : -1;
  const now = ctx.now();
  // createdAt orders the deck: between its neighbours when inserted, after the last card otherwise
  const createdAt = i >= 0 && i < cards.length - 1 ? ((cards[i].createdAt ?? 0) + (cards[i + 1].createdAt ?? 0)) / 2 : Math.max(now, (cards.at(-1)?.createdAt ?? 0) + 1);
  store.batch(() => {
    const card = store.put('cards', { deckId, front, back, createdAt, ...newCard(now) });
    draft = blank(deckId, card.id);
  });
  draftField('front');
}

function cardRow(ctx, deckId, card, n) {
  const id = card ? card.id : 'new';
  const d = draftFor(deckId);
  const area = (name, label, maxlength) =>
    field(label, h('textarea', { name, rows: 2, required: !!card, maxlength, 'data-key': `${id}:${name}`, value: card ? card[name] : d[name] }));
  return h(
    'li.edit-card' + (card ? '' : '.draft'),
    { 'data-id': id },
    h(
      'div.edit-card__head',
      h('span.edit-card__n', card ? String(n) : 'New card'),
      card &&
        h(
          'button.icon',
          {
            type: 'button',
            tabindex: -1, // Tab and Shift+Tab go field to field
            title: 'Delete card',
            'aria-label': `Delete card ${n}`,
            onclick: () => {
              flushSaves();
              ctx.store.remove('cards', card.id);
            },
          },
          '×',
        ),
    ),
    h('div.grid2', area('front', 'Front', 2000), area('back', 'Back', 4000)),
  );
}

/**
 * Keys in the editor. Tab: Front → Back → the next card's Front; on the blank card's
 * filled Back it adds the card. Shift+Tab goes back the same way. Ctrl/⌘+Enter adds the
 * blank card, or on any other card opens a blank card right under it.
 */
function editorKeys(ctx, deckId, e) {
  const t = e.target;
  if (t.tagName !== 'TEXTAREA' || e.isComposing) return;
  const row = t.closest('.edit-card');
  const id = row.getAttribute('data-id');
  const front = row.querySelector('[name=front]');
  const back = row.querySelector('[name=back]');
  const go = (el) => {
    e.preventDefault();
    focusEnd(el);
  };
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
    e.preventDefault();
    if (id === 'new') addDraft(ctx, deckId);
    else moveDraft(ctx, deckId, id);
    return;
  }
  if (e.key !== 'Tab' || e.altKey || e.ctrlKey || e.metaKey) return;
  if (e.shiftKey) {
    if (t === back) go(front);
    else if (row.previousElementSibling) go(row.previousElementSibling.querySelector('[name=back]'));
  } else if (t === front) go(back);
  else if (id === 'new') {
    if (back.value.trim()) {
      e.preventDefault();
      addDraft(ctx, deckId);
    }
  } else if (row.nextElementSibling) go(row.nextElementSibling.querySelector('[name=front]'));
  else {
    // the last card: Tab opens a blank card under it, like Quizlet
    e.preventDefault();
    moveDraft(ctx, deckId, null);
  }
}

function deckPage(ctx, deck) {
  const { store } = ctx;
  const cards = deckCards(store, deck.id);
  const due = dueCards(cards, ctx.now()).length;
  const d = draftFor(deck.id);
  if (d.after && !cards.some((c) => c.id === d.after)) d.after = null;
  const rows = cards.map((c, i) => cardRow(ctx, deck.id, c, i + 1));
  const at = d.after ? cards.findIndex((c) => c.id === d.after) + 1 : rows.length;
  rows.splice(at, 0, cardRow(ctx, deck.id, null));
  const list = h(
    'ol.deck-cards',
    {
      onkeydown: (e) => editorKeys(ctx, deck.id, e),
      oninput: (e) => {
        const row = e.target.closest('.edit-card');
        const id = row?.getAttribute('data-id');
        if (id === 'new') draftFor(deck.id)[e.target.name] = e.target.value;
        else if (id) queueSave(ctx, id, row, 600);
      },
      onchange: (e) => {
        const row = e.target.closest('.edit-card');
        const id = row?.getAttribute('data-id');
        if (id && id !== 'new') queueSave(ctx, id, row, 0);
      },
      onfocusout: (e) => {
        // an untouched blank card that was opened mid-deck goes back to the end once you leave it
        if (!e.target.closest('.draft')) return;
        setTimeout(() => {
          const dr = draftFor(deck.id);
          if (dr.after && !dr.front.trim() && !dr.back.trim() && !document.activeElement?.closest?.('.draft')) {
            dr.after = null;
            ctx.refresh();
          }
        });
      },
    },
    rows,
  );
  return h(
    'section.page',
    header(
      deck.name,
      `${cards.length} cards · ${due} due`,
      h('button', { onclick: () => ctx.go('#/cards') }, 'All decks'),
      h('button', { onclick: () => editDeck(ctx, deck) }, 'Edit deck'),
      studyButton(ctx, deck, due, cards.length),
    ),
    h(
      'div.card.stack',
      h('h2', 'Cards'),
      list,
      h(
        'div.row.end',
        h(
          'p.meta.key-hint',
          h('kbd', 'Tab'),
          ' goes Front → Back → next card, ',
          h('kbd', 'Shift'),
          '+',
          h('kbd', 'Tab'),
          ' goes back. ',
          h('kbd', 'Ctrl'),
          '+',
          h('kbd', 'Enter'),
          ' adds a card under the one you’re on.',
        ),
        h(
          'button.primary',
          {
            type: 'button',
            onclick: () => {
              const dr = draftFor(deck.id);
              if (dr.front.trim() && dr.back.trim()) addDraft(ctx, deck.id);
              else if (dr.after) moveDraft(ctx, deck.id, null);
              else draftField(dr.front.trim() ? 'back' : 'front');
            },
          },
          'Add card',
        ),
      ),
    ),
  );
}

function editDeck(ctx, deck, preset = {}) {
  const { store } = ctx;
  const folderId = deck ? deck.folderId : preset.folderId;
  const subjectId = deck ? deck.subjectId : preset.subjectId;
  return dialog(deck ? 'Edit deck' : 'New deck', (close) =>
    h(
      'form.stack',
      {
        onsubmit: (e) => {
          e.preventDefault();
          const f = formData(e.target);
          if (!f.name.trim()) return;
          const d = store.put('decks', { id: deck?.id, name: f.name.trim(), subjectId: f.subjectId || null, folderId: f.folderId || null });
          close(true);
          if (!deck) ctx.go(`#/cards?deck=${d.id}`);
        },
      },
      field('Name', h('input', { name: 'name', required: true, value: deck?.name || '', maxlength: 80 })),
      h('div.grid2', field('Folder', folderSelect(store, folderId || '')), field('Subject', subjectSelect(store, 'subjectId', subjectId || ''))),
      h(
        'div.row.end',
        deck &&
          h(
            'button.danger.left',
            {
              type: 'button',
              onclick: async () => {
                if (!(await confirmBox('Delete deck?', `${deck.name} and all its cards will be deleted.`, 'Delete', true))) return;
                store.batch(() => {
                  for (const c of store.all('cards')) if (c.deckId === deck.id) store.remove('cards', c.id);
                  store.remove('decks', deck.id);
                });
                close(true);
                ctx.go('#/cards');
              },
            },
            'Delete',
          ),
        h('button', { type: 'button', onclick: () => close(false) }, 'Cancel'),
        h('button.primary', { type: 'submit' }, 'Save'),
      ),
    ),
  );
}
