// Flashcards: decks (optionally tied to a subject), cards, and review with
// spaced repetition (srs.js).

import { h, header, empty, field, formData, dialog, subjectSelect, subjectTag, confirmBox, choice } from '../ui.js';
import { newCard, review, preview, dueCards, GRADES } from '../srs.js';

let revealed = null; // id of the card whose back is showing
let reviewedThisRun = 0;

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
      h('div.row', h('span.pill', { class: due ? 'accent' : '' }, `${due} due`), h('button.primary', { disabled: !due, onclick: () => startStudy(ctx, d) }, 'Review')),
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

function startStudy(ctx, d) {
  revealed = null;
  reviewedThisRun = 0;
  ctx.go(`#/cards?deck=${d.id}&study=1`);
}

function deckPage(ctx, deck) {
  const { store } = ctx;
  const now = ctx.now();
  const cards = store.all('cards').filter((c) => c.deckId === deck.id).sort((a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0));
  const due = dueCards(cards, now).length;
  const add = h(
    'form.stack',
    {
      onsubmit: (e) => {
        e.preventDefault();
        const f = formData(e.target);
        if (!f.front.trim() || !f.back.trim()) return;
        store.put('cards', { deckId: deck.id, front: f.front.trim(), back: f.back.trim(), createdAt: now, ...newCard(now) });
        e.target.reset();
        e.target.querySelector('textarea').focus();
      },
    },
    h('div.grid2', field('Front', h('textarea', { name: 'front', rows: 3, required: true, maxlength: 2000 })), field('Back', h('textarea', { name: 'back', rows: 3, required: true, maxlength: 4000 }))),
    h('div.row.end', h('button.primary', { type: 'submit' }, 'Add card')),
  );
  return h(
    'section.page',
    header(
      deck.name,
      `${cards.length} cards · ${due} due`,
      h('button', { onclick: () => ctx.go('#/cards') }, 'All decks'),
      h('button', { onclick: () => editDeck(ctx, deck) }, 'Edit deck'),
      h('button.primary', { disabled: !due, onclick: () => startStudy(ctx, deck) }, 'Review'),
    ),
    h('div.card', h('h2', 'Add a card'), add),
    h(
      'div.card',
      h('h2', 'Cards'),
      cards.length
        ? h(
            'ul.list',
            cards.map((c) =>
              h(
                'li.item.flash',
                h('div.grow', h('div.title.pre', c.front), h('div.meta.pre', c.back)),
                h('button', { onclick: () => editCard(ctx, c) }, 'Edit'),
              ),
            ),
          )
        : empty('No cards yet.'),
    ),
  );
}

function study(ctx, deck) {
  const { store } = ctx;
  const now = ctx.now();
  const due = dueCards(store.all('cards').filter((c) => c.deckId === deck.id), now);
  const back = h('button', { onclick: () => ctx.go(`#/cards?deck=${deck.id}`) }, 'Stop');
  if (!due.length) {
    return h(
      'section.page',
      header(deck.name, null, back),
      h('div.card.study-done', h('h2', 'All done'), h('p', reviewedThisRun ? `You reviewed ${reviewedThisRun} cards.` : 'No cards are due.'), h('p.muted', 'Cards you got wrong come back in about 10 minutes.'), h('button.primary', { onclick: () => ctx.go('#/cards') }, 'Back to decks')),
    );
  }
  const card = due[0];
  const show = revealed === card.id;
  const times = preview(card, now);
  const answer = (g) => {
    store.put('cards', { id: card.id, ...review(card, g, ctx.now()) });
    revealed = null;
    reviewedThisRun++;
  };
  return h(
    'section.page.study',
    header(deck.name, `${due.length} left`, back),
    h(
      'div.card.flashcard',
      h('div.face.pre', card.front),
      show ? [h('hr'), h('div.face.pre', card.back)] : null,
    ),
    show
      ? h(
          'div.grades',
          GRADES.map((g) => h(`button.grade.${g}`, { onclick: () => answer(g) }, h('span', g[0].toUpperCase() + g.slice(1)), h('small', times[g]))),
        )
      : h(
          'button.primary.wide',
          {
            onclick: () => {
              revealed = card.id;
              ctx.refresh();
            },
          },
          'Show answer',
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

function editCard(ctx, card) {
  const { store } = ctx;
  return dialog('Edit card', (close) =>
    h(
      'form.stack',
      {
        onsubmit: (e) => {
          e.preventDefault();
          const f = formData(e.target);
          if (!f.front.trim() || !f.back.trim()) return;
          store.put('cards', { id: card.id, front: f.front.trim(), back: f.back.trim() });
          close(true);
        },
      },
      field('Front', h('textarea', { name: 'front', rows: 3, required: true }, card.front)),
      field('Back', h('textarea', { name: 'back', rows: 4, required: true }, card.back)),
      h(
        'div.row.end',
        h(
          'button.danger.left',
          {
            type: 'button',
            onclick: () => {
              store.remove('cards', card.id);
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
