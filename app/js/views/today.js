// Today: tiles for the next week (today first, then the six days after it),
// and for the selected day: the date, the next exam's countdown, the study
// plan, time studied and flashcards due.

import { h, empty, subjectTag } from '../ui.js';
import { dayKey, addDays, daysBetween, shortDate, minutes, weekday, relDays, fromKey } from '../dates.js';
import { minutesByDay, planProgress } from '../focus.js';
import { dueCards } from '../srs.js';
import { planRow } from './calendar.js';
import { dayCard } from './planner.js';
import { dayHud, periodOf, gauge } from '../../p3kit/p3.js';

const DAYS = 7; // today + the next six days (Tuesday -> next Monday)

export function render(ctx) {
  const { store } = ctx;
  const now = ctx.now();
  const today = dayKey(now);
  const week = Array.from({ length: DAYS }, (_, i) => addDays(today, i));
  const asked = ctx.params.get('day');
  const day = week.includes(asked) ? asked : today;
  const isToday = day === today;

  const sessions = store.all('sessions');
  const studiedBy = minutesByDay(sessions);
  const allPlans = store.all('plans');
  const allExams = store.all('exams');
  const plans = allPlans.filter((p) => p.date === day);
  const planned = plans.reduce((n, p) => n + Number(p.minutes || 0), 0);
  const exams = allExams.filter((e) => e.date >= day).sort((a, b) => a.date.localeCompare(b.date) || (a.time || '').localeCompare(b.time || ''));
  // cards due by the end of the selected day
  const dueBy = isToday ? now : fromKey(addDays(day, 1)).getTime() - 1;
  const due = dueCards(store.all('cards'), dueBy).length;
  const next = exams[0];
  const untilNext = next && daysBetween(day, next.date);
  const label = isToday ? 'today' : weekday(day);

  const tiles = h(
    'div.week-tiles',
    { role: 'tablist', 'aria-label': 'Next 7 days' },
    week.map((k) => {
      const hasExam = allExams.some((e) => e.date === k);
      const hasPlan = allPlans.some((p) => p.date === k);
      return h(
        'button.week-tile',
        {
          type: 'button',
          role: 'tab',
          'aria-selected': String(k === day),
          'aria-label': shortDate(k),
          class: [k === day && 'sel', k === today && 'today'].filter(Boolean).join(' '),
          onclick: () => ctx.go(k === today ? '#/today' : `#/today?day=${k}`),
        },
        h('span.wd', k === today ? 'Today' : weekday(k)),
        h('span.dn', Number(k.slice(8))),
        h('span.dots', hasExam && h('span.dot.exam'), hasPlan && h('span.dot.plan')),
      );
    }),
  );

  return h(
    'section.page',
    tiles,
    h(
      'div.today-hero',
      dayHud(isToday ? new Date(now) : fromKey(day), isToday ? periodOf(new Date(now)) : cap(relDays(today, day))),
      next
        ? h('div.countdown', h('span.n', untilNext), h('span.what', untilNext === 1 ? 'day until ' : 'days until ', h('b', next.title)))
        : h('div.countdown.muted', 'No exams coming up'),
    ),
    h(
      'div.stats',
      stat(isToday ? 'Studied today' : 'Studied', minutes(studiedBy[day] || 0)),
      stat(isToday ? 'Planned today' : 'Planned', planned ? minutes(planned) : '—'),
      stat(isToday ? 'Cards due' : 'Cards due by then', String(due), due && isToday ? () => ctx.go('#/cards') : null),
    ),
    planned ? h('div.card.card-quiet', gauge('Plan', studiedBy[day] || 0, planned, { text: `${Math.min(100, Math.round(((studiedBy[day] || 0) / planned) * 100))}%` })) : null,
    h(
      'div.card',
      h('div.card-head', h('h2', isToday ? 'Today’s plan' : `Plan for ${shortDate(day)}`), h('button', { onclick: () => ctx.go(`#/calendar?day=${day}`) }, 'Plan')),
      plans.length
        ? h('ul.list', plans.sort((a, b) => (a.done === b.done ? 0 : a.done ? 1 : -1)).map((p) => planRow(ctx, p, planProgress(p, sessions))))
        : empty(`Nothing planned for ${label}. Add study blocks from the calendar.`),
    ),
    dayCard(ctx, day, isToday),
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

const cap = (s) => s[0].toUpperCase() + s.slice(1);

function stat(label, value, onclick) {
  return h(onclick ? 'button.stat' : 'div.stat', { onclick, type: onclick ? 'button' : null }, h('span.v', value), h('span.l', label));
}
