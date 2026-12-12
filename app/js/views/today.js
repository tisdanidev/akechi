// Today: the date, what's coming up, today's study plan and due flashcards.

import { h, header, empty, subjectTag } from '../ui.js';
import { dayKey, daysBetween, shortDate, minutes, weekday, relDays } from '../dates.js';
import { minutesByDay, planProgress } from '../focus.js';
import { dueCards } from '../srs.js';
import { planRow } from './calendar.js';

export function render(ctx) {
  const { store } = ctx;
  const now = ctx.now();
  const today = dayKey(now);
  const sessions = store.all('sessions');
  const studied = minutesByDay(sessions)[today] || 0;
  const plans = store.all('plans').filter((p) => p.date === today);
  const planned = plans.reduce((n, p) => n + Number(p.minutes || 0), 0);
  const exams = store
    .all('exams')
    .filter((e) => e.date >= today)
    .sort((a, b) => a.date.localeCompare(b.date));
  const due = dueCards(store.all('cards'), now).length;
  const next = exams[0];

  return h(
    'section.page',
    h(
      'div.today-hero',
      h('div.big-date', h('span.day', today.slice(8)), h('span.md', h('span', weekday(today)), h('span', shortDate(today).split(' ').slice(2).join(' ')))),
      next
        ? h('div.countdown', h('span.n', daysBetween(today, next.date)), h('span', daysBetween(today, next.date) === 1 ? 'day until ' : 'days until ', h('b', next.title)))
        : h('div.countdown.muted', 'No exams coming up'),
    ),
    h(
      'div.stats',
      stat('Studied today', minutes(studied)),
      stat('Planned today', planned ? minutes(planned) : '—'),
      stat('Cards due', String(due), due ? () => ctx.go('#/cards') : null),
    ),
    h(
      'div.card',
      h('div.card-head', h('h2', 'Today’s plan'), h('button', { onclick: () => ctx.go(`#/calendar?day=${today}`) }, 'Plan')),
      plans.length ? h('ul.list', plans.sort((a, b) => (a.done === b.done ? 0 : a.done ? 1 : -1)).map((p) => planRow(ctx, p, planProgress(p, sessions)))) : empty('Nothing planned. Add study blocks from the calendar.'),
    ),
    h(
      'div.card',
      h('div.card-head', h('h2', 'Upcoming exams'), h('button', { onclick: () => ctx.go('#/exams') }, 'All exams')),
      exams.length
        ? h(
            'ul.list',
            exams.slice(0, 4).map((e) => h('li.item', h('div.grow', h('div.title', e.title), h('div.meta', subjectTag(store, e.subjectId), shortDate(e.date), e.time && ` · ${e.time}`)), h('span.pill', relDays(today, e.date)))),
          )
        : empty('Add your exams to see a countdown here.'),
    ),
  );
}

function stat(label, value, onclick) {
  return h(onclick ? 'button.stat' : 'div.stat', { onclick, type: onclick ? 'button' : null }, h('span.v', value), h('span.l', label));
}
