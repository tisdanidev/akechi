// Flashcard review: one card at a time, sorted into three piles. Quizlet's
// idea (tap to flip, swipe to sort, undo) with a middle pile:
//   right = Good, left = Bad, up or down = Kinda (a deliberate, near-vertical swipe)
// Each pile is an SRS grade (srs.js PILE_GRADE), so schedules carry on as before.
// Motion values (Motion, vendored in app/vendor) drive the card; the page is
// rebuilt from the store after every sort, and `session` survives that.

import { h, header, toast } from '../ui.js';
import { keys, gauge, reduceMotion } from '../../p3kit/p3.js';
import { animate, motionValue } from '../../vendor/motion.js';
import { sortInto, preview, dueCards, isDue, PILES } from '../srs.js';

const LABEL = { bad: 'Bad', kinda: 'Kinda', good: 'Good' };
const KEY = { bad: '←', kinda: '↑↓', good: '→' };
const BACK_IN = { bad: 'Back in about 10 minutes', kinda: 'Back a bit sooner than Good', good: 'Back in a day or more' };

// Swipe rules. Left/right sort after SIDE px (or a quick flick). Kinda asks for
// more: the swipe must stay inside a narrow cone around straight up/down
// (|dy| > KINDA_CONE × |dx|, about ±25°) and travel KINDA_REACH × as far, so a
// tap or a sloppy diagonal never lands in it.
const TAP = 8; // px of movement that still counts as a tap (flip)
const SIDE_MIN = 80;
const SIDE_MAX = 140;
const SIDE_SHARE = 0.3; // of the card's width
const KINDA_CONE = 2.1;
const KINDA_REACH = 1.3;
const FLICK = 0.6; // px/ms
const KINDA_FLICK = 0.9;

let session = null; // { deckId, round, queue, pos, piles, history, flipped, enter, pop }
let held = false; // a drag or a fly-out is running: remote re-renders wait (main.js)
let live = null; // the screen's key handlers while it's on screen

/** main.js asks before re-rendering for a change from another device. */
export const busy = () => held;

function fresh(deckId, queue, { round = 1, practice = false } = {}) {
  return { deckId, round, practice, queue, pos: 0, piles: { bad: [], kinda: [], good: [] }, history: [], flipped: false, enter: 'next', pop: null };
}

function shuffle(list) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

/**
 * A new session: the deck's due cards (most overdue first), or with
 * `practice` every card, shuffled, to go through a finished deck again.
 */
export function startSession(store, deck, now, practice = false) {
  const own = store.all('cards').filter((c) => c.deckId === deck.id);
  const queue = practice ? shuffle(own.map((c) => c.id)) : dueCards(own, now).map((c) => c.id);
  session = fresh(deck.id, queue, { practice });
}

/**
 * Shuffles the cards still to sort (the queue from `pos` on). Sorted cards keep
 * their places, so Undo still finds them. The top card always changes, so the
 * shuffle is visible.
 */
function shuffleRest(ctx) {
  const s = session;
  if (!s || held || s.queue.length - s.pos < 2) return;
  const rest = s.queue.slice(s.pos);
  const top = rest[0];
  shuffle(rest);
  if (rest[0] === top) {
    const j = 1 + Math.floor(Math.random() * (rest.length - 1));
    [rest[0], rest[j]] = [rest[j], rest[0]];
  }
  s.queue.splice(s.pos, rest.length, ...rest);
  s.flipped = false;
  s.enter = 'next';
  ctx.refresh();
  toast(`${rest.length} cards shuffled`, 'Shuffled');
}

/** The card at the front of the queue; cards deleted meanwhile drop out. */
function current(store) {
  while (session.pos < session.queue.length) {
    const c = store.get('cards', session.queue[session.pos]);
    if (c && c.deckId === session.deckId) return c;
    session.queue.splice(session.pos, 1);
  }
  return null;
}

export function study(ctx, deck) {
  const practice = ctx.params.get('all') === '1';
  if (!session || session.deckId !== deck.id || (session.round === 1 && session.practice !== practice)) startSession(ctx.store, deck, ctx.now(), practice);
  const card = current(ctx.store);
  return card ? cardScreen(ctx, deck, card) : doneScreen(ctx, deck);
}

const sizeOf = (text) => (text.length > 220 ? 'long' : text.length > 80 ? 'mid' : 'short');
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** Which pile a drag points at, and how far along it is (1 = lets go into it). */
function leanOf(dx, dy, width) {
  const side = clamp(width * SIDE_SHARE, SIDE_MIN, SIDE_MAX);
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  if (ax >= ay) return { pile: dx > 0 ? 'good' : 'bad', p: ax / side, side };
  if (ay > KINDA_CONE * ax) return { pile: 'kinda', p: ay / (side * KINDA_REACH), side };
  return { pile: null, p: 0, side };
}

/** The pile a released drag goes into, or null to spring back. */
function decide(dx, dy, vx, vy, width) {
  const { pile, p, side } = leanOf(dx, dy, width);
  if (!pile || p >= 1) return pile;
  if (pile === 'kinda') return Math.abs(vy) > KINDA_FLICK && Math.sign(vy) === Math.sign(dy) && p > 0.6 ? pile : null;
  return Math.abs(vx) > FLICK && Math.sign(vx) === Math.sign(dx) && Math.abs(dx) > side * 0.35 ? pile : null;
}

function cardScreen(ctx, deck, card) {
  const { store } = ctx;
  const s = session;
  const total = s.queue.length;
  // only a due card gets a new schedule; any other sort is practice
  const due = isDue(card, ctx.now());
  const times = due ? preview(card, ctx.now()) : { bad: 'practice', kinda: 'practice', good: 'practice' };
  const motion = !reduceMotion();

  const top = (tag) => h('div.fc-top', h('span.fc-tag', due ? tag : `${tag} · practice`), h('span.fc-num', `${s.pos + 1}/${total}`));
  const front = h('div.fc-face.fc-front', top('Question'), h(`div.fc-text.pre.${sizeOf(card.front)}`, card.front), h('div.fc-foot', h('span.hint-touch', 'Tap to flip'), h('span.hint-keys', 'Space to flip')));
  const back = h('div.fc-face.fc-back', top('Answer'), h('div.fc-q.pre', card.front), h(`div.fc-text.pre.${sizeOf(card.back)}`, card.back));
  const flipper = h('div.fc-flip', front, back);
  const stamps = Object.fromEntries(PILES.map((p) => [p, h(`div.fc-stamp.${p}`, { 'aria-hidden': 'true' }, LABEL[p])]));
  const fc = h('div.fc', { tabindex: 0, role: 'button' }, flipper, Object.values(stamps));
  const left = total - s.pos;
  const stage = h('div.fc-stage', { 'data-under': String(Math.min(left - 1, 2)) }, fc);

  const buttons = Object.fromEntries(
    PILES.map((p) => [
      p,
      h(
        `button.pile.${p}`,
        { type: 'button', 'aria-label': `${LABEL[p]}: ${s.piles[p].length} so far, ${due ? `back in ${times[p]}` : 'practice, schedule unchanged'}`, onclick: () => fling(p) },
        h('span.pile-mark', { 'aria-hidden': 'true' }),
        h('span.pile-name', LABEL[p]),
        h('span.pile-count', String(s.piles[p].length)),
        h('small', h('kbd.hint-keys', KEY[p]), times[p]),
      ),
    ]),
  );
  const undoBtn = h('button.undo', { type: 'button', disabled: !s.history.length, 'aria-keyshortcuts': 'Z', onclick: () => undo(ctx) }, 'Undo');

  // ----- motion values: position, tilt (follows x), lift, flip -----
  const x = motionValue(0);
  const y = motionValue(0);
  const scale = motionValue(1);
  const turn = motionValue(s.flipped ? 180 : 0);
  const paint = () => {
    fc.style.transform = `translate3d(${x.get()}px, ${y.get()}px, 0) rotate(${clamp(x.get() / 16, -18, 18)}deg) scale(${scale.get()})`;
  };
  x.on('change', paint);
  y.on('change', paint);
  scale.on('change', paint);
  const paintTurn = () => {
    flipper.style.transform = `rotateY(${turn.get()}deg)`;
  };
  turn.on('change', paintTurn);
  paintTurn();
  const faces = () => {
    front.setAttribute('aria-hidden', String(s.flipped));
    back.setAttribute('aria-hidden', String(!s.flipped));
    fc.setAttribute('aria-label', s.flipped ? 'Answer showing. Press Space to see the question again.' : 'Question showing. Press Space to see the answer.');
  };
  faces();

  let running = [];
  const stop = () => {
    running.forEach((a) => a.stop());
    running = [];
  };
  const run = (...anims) => {
    running.push(...anims);
    return Promise.all(anims);
  };
  const spring = (v, to, velocity = 0, opts = {}) => animate(v, to, { type: 'spring', stiffness: 520, damping: 34, velocity, ...opts });

  function showLean(dx, dy) {
    const { pile, p } = leanOf(dx, dy, stage.clientWidth);
    for (const k of PILES) {
      const on = k === pile;
      stamps[k].style.opacity = on ? String(clamp((p - 0.2) / 0.8, 0, 1)) : '0';
      buttons[k].classList.toggle('armed', on && p >= 1);
    }
    fc.dataset.lean = pile && p > 0.2 ? pile : '';
    fc.toggleAttribute('data-up', dy < 0); // swiping up, the Kinda stamp sits on the bottom edge so it stays in view
    fc.style.setProperty('--lean', String(pile ? clamp(p, 0, 1) : 0));
  }
  const clearLean = () => showLean(0, 0);

  function flip() {
    if (flying) return;
    s.flipped = !s.flipped;
    faces();
    if (!motion) return turn.jump(s.flipped ? 180 : 0);
    run(animate(turn, s.flipped ? 180 : 0, { type: 'spring', stiffness: 300, damping: 26 }));
  }

  let flying = false;
  /** Throws the card off toward `pile`, then records the sort. */
  async function fling(pile, vx = 0, vy = 0) {
    if (flying) return;
    flying = true;
    held = true;
    stop();
    showLean(...{ good: [1e3, 0], bad: [-1e3, 0], kinda: [0, vy > 0 || y.get() > 0 ? 1e3 : -1e3] }[pile]);
    const far = Math.max(innerWidth, innerHeight) * 1.1;
    const dir = { x: pile === 'good' ? 1 : pile === 'bad' ? -1 : 0, y: pile === 'kinda' ? (vy > 0 || y.get() > 0 ? 1 : -1) : 0 };
    if (motion) {
      const out = { type: 'spring', bounce: 0, duration: 0.38 };
      await run(
        dir.x ? animate(x, dir.x * far, { ...out, velocity: vx * 1000 }) : animate(x, x.get() * 0.5, out),
        dir.y ? animate(y, dir.y * far, { ...out, velocity: vy * 1000 }) : animate(y, y.get() + vy * 120, out),
      );
    }
    commit(ctx, card, pile, dir);
  }

  function settleBack(vx = 0, vy = 0) {
    clearLean();
    held = false;
    ctx.settle();
    if (!fc.isConnected) return; // a held-back render replaced the card
    run(spring(x, 0, vx * 1000), spring(y, 0, vy * 1000), spring(scale, 1));
  }

  // ----- drag -----
  let grab = null;
  fc.addEventListener('pointerdown', (e) => {
    if (flying || (e.pointerType === 'mouse' && e.button !== 0)) return;
    stop();
    grab = { id: e.pointerId, sx: e.clientX, sy: e.clientY, ox: x.get(), oy: y.get(), moved: false, samples: [[e.timeStamp, e.clientX, e.clientY]] };
    try {
      fc.setPointerCapture(e.pointerId);
    } catch {
      // the pointer is already gone; moves still arrive on the card
    }
    held = true;
  });
  fc.addEventListener('pointermove', (e) => {
    if (!grab || e.pointerId !== grab.id) return;
    const mx = e.clientX - grab.sx;
    const my = e.clientY - grab.sy;
    if (!grab.moved && Math.hypot(mx, my) < TAP) return;
    if (!grab.moved) {
      grab.moved = true;
      fc.classList.add('dragging');
      if (motion) run(spring(scale, 1.03));
    }
    x.set(grab.ox + mx);
    y.set(grab.oy + my);
    grab.samples.push([e.timeStamp, e.clientX, e.clientY]);
    while (grab.samples.length > 2 && e.timeStamp - grab.samples[0][0] > 100) grab.samples.shift();
    showLean(x.get(), y.get());
  });
  const release = (e, cancelled) => {
    if (!grab || e.pointerId !== grab.id) return;
    const g = grab;
    grab = null;
    fc.classList.remove('dragging');
    if (!g.moved) {
      held = false;
      ctx.settle();
      if (!cancelled && fc.isConnected) flip();
      return;
    }
    // velocity from the last ~100 ms, worked out here: a motion value's
    // getVelocity() reads about 0 right after set()
    const [t0, x0, y0] = g.samples[0];
    const dt = Math.max(16, e.timeStamp - t0);
    const vx = (e.clientX - x0) / dt;
    const vy = (e.clientY - y0) / dt;
    const pile = cancelled ? null : decide(x.get(), y.get(), vx, vy, stage.clientWidth);
    if (pile) fling(pile, vx, vy);
    else settleBack(vx, vy);
  };
  fc.addEventListener('pointerup', (e) => release(e, false));
  fc.addEventListener('pointercancel', (e) => release(e, true));
  fc.addEventListener('lostpointercapture', (e) => grab && release(e, true));

  // ----- arrival: from the stack, or back from a pile after Undo -----
  const enter = s.enter;
  s.enter = null;
  if (motion && enter === 'next') {
    y.jump(14);
    scale.jump(0.94);
    run(spring(y, 0, 0, { stiffness: 420, damping: 30 }), spring(scale, 1, 0, { stiffness: 420, damping: 30 }));
  } else if (motion && enter?.undo) {
    const far = Math.max(innerWidth, innerHeight) * 0.8;
    x.jump(enter.undo.x * far);
    y.jump(enter.undo.y * far);
    run(spring(x, 0, 0, { stiffness: 260, damping: 28 }), spring(y, 0, 0, { stiffness: 260, damping: 28 }));
  }
  paint();
  popCount(buttons, s);

  live = {
    el: fc,
    flip,
    fling,
    undo: () => undo(ctx),
    shuffle: () => shuffleRest(ctx),
  };

  const sub = s.round > 1 ? `Round ${s.round}: the Bad pile again · ${left} to go` : s.practice ? `Practice, whole deck · ${left} to go` : `${left} to go`;
  return h(
    'section.page.study',
    header(
      deck.name,
      sub,
      h('button', { type: 'button', disabled: left < 2, 'aria-keyshortcuts': 'S', title: 'Shuffle the cards still to go (S)', onclick: () => shuffleRest(ctx) }, 'Shuffle'),
      h('button', { onclick: () => ctx.go(`#/cards?deck=${deck.id}`) }, 'Stop'),
    ),
    h('div.study-progress', gauge('Done', s.pos, total, { text: `${s.pos} / ${total}` })),
    stage,
    h('div.piles', PILES.map((p) => buttons[p])),
    h(
      'div.study-foot',
      undoBtn,
      h('p.hint-touch', 'Swipe right for Good, left for Bad, straight up or down for Kinda'),
      h('div.hint-keys', keys([['Space', 'Flip'], ['←', 'Bad'], ['↑↓', 'Kinda'], ['→', 'Good'], ['Z', 'Undo'], ['S', 'Shuffle']])),
    ),
  );
}

/** The count that just went up gets a little bump. */
function popCount(buttons, s) {
  const p = s.pop;
  s.pop = null;
  if (!p || reduceMotion()) return;
  animate(buttons[p].querySelector('.pile-count'), { scale: [1.7, 1] }, { type: 'spring', stiffness: 500, damping: 18 });
}

function commit(ctx, card, pile, dir) {
  const s = session;
  const now = ctx.now();
  // practice (a card that isn't due) leaves the schedule alone, so going
  // through a finished deck again never pushes its real reviews around
  const before = isDue(card, now) ? { due: card.due, interval: card.interval, ease: card.ease, reps: card.reps, lapses: card.lapses } : null;
  s.history.push({ id: card.id, pile, pos: s.pos, before, dir, flipped: s.flipped });
  s.piles[pile].push(card.id);
  s.pos++;
  s.flipped = false;
  s.enter = 'next';
  s.pop = pile;
  held = false;
  if (before) ctx.store.put('cards', { id: card.id, ...sortInto(card, pile, now) }); // re-renders
  else ctx.refresh();
}

/** Puts the last sorted card back on top of the stack, with its old schedule. */
function undo(ctx) {
  const s = session;
  const last = s?.history.pop();
  if (!last || held) return;
  s.piles[last.pile] = s.piles[last.pile].filter((id) => id !== last.id);
  s.pos = last.pos;
  s.flipped = last.flipped;
  s.enter = { undo: last.dir };
  if (last.before) ctx.store.put('cards', { id: last.id, ...last.before }); // re-renders
  else ctx.refresh();
}

function doneScreen(ctx, deck) {
  const s = session;
  const total = s.queue.length;
  const back = () => ctx.go(`#/cards?deck=${deck.id}`);
  const again = () => {
    session = fresh(deck.id, [...s.piles.bad], { round: s.round + 1, practice: s.practice });
    ctx.refresh();
  };
  const count = ctx.store.all('cards').filter((c) => c.deckId === deck.id).length;
  const practise = (primary) =>
    count
      ? h(
          primary ? 'button.primary' : 'button',
          {
            onclick: () => {
              startSession(ctx.store, deck, ctx.now(), true);
              ctx.go(`#/cards?deck=${deck.id}&study=1&all=1`);
            },
          },
          `Practise all ${count} ${count === 1 ? 'card' : 'cards'}`,
        )
      : null;
  const undoBtn = h('button.undo', { type: 'button', disabled: !s.history.length, onclick: () => undo(ctx) }, 'Undo');
  live = { el: null, undo: () => undo(ctx) };

  if (!total) {
    return h(
      'section.page.study',
      header(deck.name, null, h('button', { onclick: back }, 'Stop')),
      h(
        'div.card.study-done',
        h('h2', 'Nothing due'),
        h('p.muted', count ? 'You’re done with this deck for now. Practise it anyway: practice doesn’t change when cards come back.' : 'This deck has no cards yet.'),
        h('div.row.wrap', practise(true), h('button', { onclick: back }, 'Back to deck')),
      ),
    );
  }
  const bad = s.piles.bad.length;
  return h(
    'section.page.study',
    header(deck.name, s.round > 1 ? `Round ${s.round} done` : 'All sorted', h('button', { onclick: back }, 'Stop')),
    h(
      'div.card.study-done',
      h('h2', bad ? `${total - bad} of ${total} without a slip` : `All ${total} sorted`),
      h(
        'div.pile-sum',
        PILES.map((p) => h(`div.pile-total.${p}`, h('span.pile-mark', { 'aria-hidden': 'true' }), h('span.pile-name', LABEL[p]), h('span.pile-big', String(s.piles[p].length)), h('small', BACK_IN[p]))),
      ),
      h(
        'div.row.wrap',
        undoBtn,
        bad ? h('button.primary', { onclick: again }, `Go again with the ${bad} Bad ${bad === 1 ? 'card' : 'cards'}`) : null,
        practise(false),
        h('button', { class: bad ? '' : 'primary', onclick: back }, 'Back to deck'),
      ),
    ),
  );
}

// Keys while reviewing: ← Bad, → Good, ↑/↓ Kinda, Space/Enter flips, S shuffles
// the cards still to go, Z or Backspace (or Ctrl+Z) undoes. Only when focus is on the page, not the menu.
document.addEventListener('keydown', (e) => {
  if (!live || e.defaultPrevented || e.altKey || e.metaKey || e.repeat) return;
  if (live.el ? !live.el.isConnected : !document.querySelector('.study-done')) return (live = null);
  if (document.querySelector('dialog[open], .block-screen')) return;
  const t = e.target;
  if (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || !(t === document.body || t.closest?.('#main'))) return;
  const k = e.key;
  if (k === 'z' || k === 'Z' || (k === 'Backspace' && !e.ctrlKey)) {
    e.preventDefault();
    live.undo();
    return;
  }
  if (e.ctrlKey || !live.el) return;
  if (k === 's' || k === 'S') {
    e.preventDefault();
    live.shuffle();
    return;
  }
  const onButton = t.tagName === 'BUTTON';
  const pile = { ArrowLeft: 'bad', ArrowRight: 'good', ArrowUp: 'kinda', ArrowDown: 'kinda' }[k];
  if (pile) {
    e.preventDefault();
    live.fling(pile, 0, k === 'ArrowDown' ? 1 : k === 'ArrowUp' ? -1 : 0);
  } else if ((k === ' ' || k === 'Enter') && !onButton) {
    e.preventDefault();
    live.flip();
  }
});
