// Spaced repetition for flashcards: a small SM-2 variant with four answers
// (again, hard, good, easy), like Anki's. Pure, tested.
//
// A card carries: due (ms), interval (days), ease, reps (successful reviews
// in a row), lapses.

const DAY = 86_400_000;
const MIN = 60_000;
export const GRADES = ['again', 'hard', 'good', 'easy'];

export function newCard(now) {
  return { due: now, interval: 0, ease: 2.5, reps: 0, lapses: 0 };
}

/** The card's scheduling after answering `grade` at `now`. */
export function review(card, grade, now) {
  let { interval = 0, ease = 2.5, reps = 0, lapses = 0 } = card;
  if (grade === 'again') {
    return { interval: 0, ease: Math.max(1.3, ease - 0.2), reps: 0, lapses: lapses + (reps > 0 ? 1 : 0), due: now + 10 * MIN };
  }
  if (grade === 'hard') {
    interval = reps === 0 ? 1 : Math.max(interval + 1, Math.round(interval * 1.2));
    ease = Math.max(1.3, ease - 0.15);
  } else if (grade === 'good') {
    interval = reps === 0 ? 1 : reps === 1 ? 3 : Math.round(interval * ease);
  } else if (grade === 'easy') {
    interval = reps === 0 ? 4 : Math.round(Math.max(interval + 1, interval * ease * 1.3));
    ease += 0.15;
  } else {
    throw new Error(`Unknown grade: ${grade}`);
  }
  return { interval, ease, reps: reps + 1, lapses, due: now + interval * DAY };
}

/** What each answer would schedule, for the buttons ("10 min", "3 d"). */
export function preview(card, now) {
  return Object.fromEntries(
    GRADES.map((g) => {
      const ms = review(card, g, now).due - now;
      return [g, ms < DAY ? `${Math.round(ms / MIN)} min` : `${Math.round(ms / DAY)} d`];
    }),
  );
}

export const isDue = (card, now) => (card.due ?? 0) <= now;

/** Due cards, most overdue first. */
export function dueCards(cards, now) {
  return cards.filter((c) => isDue(c, now)).sort((a, b) => (a.due ?? 0) - (b.due ?? 0));
}
