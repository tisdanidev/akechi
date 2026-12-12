// Flashcards: decks (optionally tied to a subject), cards, and review with
// spaced repetition (srs.js).

import { h, header, empty, field, formData, dialog, subjectSelect, subjectTag, confirmBox } from '../ui.js';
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

function decks(ctx) {
  const { store } = ctx;
  const now = ctx.now();
  const cards = store.all('cards');
  const list = store.all('decks').sort((a, b) => a.name.localeCompare(b.name));
  const totalDue = dueCards(cards, now).length;
  return h(
    'section.page',
    header('Flashcards', totalDue ? `${totalDue} due for review` : 'Nothing due right now', h('button.primary', { onclick: () => editDeck(ctx) }, 'New deck')),
    list.length
      ? h(
          'div.deck-grid',
          list.map((d) => {
            const own = cards.filter((c) => c.deckId === d.id);
            const due = dueCards(own, now).length;
            return h(
              'div.card.deck',
              h('button.deck-open', { onclick: () => ctx.go(`#/cards?deck=${d.id}`) }, h('div.title', d.name), h('div.meta', subjectTag(store, d.subjectId), `${own.length} cards`)),
              h('div.row', h('span.pill', { class: due ? 'accent' : '' }, `${due} due`), h('button.primary', { disabled: !due, onclick: () => startStudy(ctx, d) }, 'Review')),
            );
          }),
        )
      : h('div.card', empty('Make a deck for each subject or topic, then add cards to it.')),
  );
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

function editDeck(ctx, deck) {
  const { store } = ctx;
  return dialog(deck ? 'Edit deck' : 'New deck', (close) =>
    h(
      'form.stack',
      {
        onsubmit: (e) => {
          e.preventDefault();
          const f = formData(e.target);
          if (!f.name.trim()) return;
          const d = store.put('decks', { id: deck?.id, name: f.name.trim(), subjectId: f.subjectId || null });
          close(true);
          if (!deck) ctx.go(`#/cards?deck=${d.id}`);
        },
      },
      field('Name', h('input', { name: 'name', required: true, value: deck?.name || '', maxlength: 80 })),
      field('Subject', subjectSelect(store, 'subjectId', deck?.subjectId || '')),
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
