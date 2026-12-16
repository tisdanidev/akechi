// Summary: time studied on each subject for a day, a week, a month or all time.
// `#/summary?range=day|week|month|all&at=YYYY-MM-DD` (at = any day in the period).

import { h, header, empty, choice } from '../ui.js';
import { dayKey, shortDate, monthName, minutes, periodRange, shiftPeriod } from '../dates.js';
import { minutesBySubject } from '../focus.js';

const RANGES = [
  { id: 'day', label: 'Day' },
  { id: 'week', label: 'Week' },
  { id: 'month', label: 'Month' },
  { id: 'all', label: 'All time' },
];

export function render(ctx) {
  const { store } = ctx;
  const today = dayKey(ctx.now());
  const range = RANGES.some((r) => r.id === ctx.params.get('range')) ? ctx.params.get('range') : 'week';
  const asked = ctx.params.get('at');
  const at = /^\d{4}-\d{2}-\d{2}$/.test(asked || '') && asked <= today ? asked : today;
  const { from, to } = periodRange(range, at);
  const current = !to || to >= today;

  const sessions = store.all('sessions').filter((s) => (!from || s.date >= from) && (!to || s.date <= to));
  const rows = minutesBySubject(sessions);
  const total = rows.reduce((n, r) => n + r.minutes, 0);
  const top = rows[0]?.minutes || 0;
  const days = new Set(sessions.map((s) => s.date)).size;

  const go = (r, a) => ctx.go(`#/summary?range=${r}` + (a && a !== today ? `&at=${a}` : ''));
  const label = periodLabel(range, at, from, to, today);

  const nav =
    range === 'all'
      ? null
      : h(
          'div.period-nav',
          h('button', { type: 'button', 'aria-label': `Previous ${range}`, onclick: () => go(range, shiftPeriod(range, at, -1)) }, '‹'),
          h('span.period', { 'aria-live': 'polite' }, label),
          h('button', { type: 'button', 'aria-label': `Next ${range}`, disabled: current, onclick: () => go(range, minDay(shiftPeriod(range, at, 1), today)) }, '›'),
        );

  return h(
    'section.page',
    header('Summary', 'Time studied on each subject'),
    h('div.card', choice('Period', RANGES, range, (r) => go(r, at)), nav),
    h(
      'div.stats',
      stat('Studied', total ? minutes(total) : '—'),
      stat('Sessions', String(sessions.length)),
      stat(range === 'day' ? 'Subjects' : 'Days studied', String(range === 'day' ? rows.length : days)),
    ),
    h(
      'div.card',
      h('h2', 'By subject'),
      rows.length
        ? h(
            'ul.list.subject-hours',
            rows.map((r) => {
              const s = r.subjectId && store.get('subjects', r.subjectId);
              const name = s ? s.name : r.subjectId ? 'Removed subject' : 'No subject';
              const pct = Math.round((r.minutes / total) * 100);
              return h(
                'li.item.subj-row',
                { style: { '--c': s ? s.color : 'var(--p3-text-dim)' } },
                h('div.subj-line', h('span.subj-name', name), h('span.subj-time', minutes(r.minutes)), h('span.subj-pct', `${pct}%`)),
                h('div.subj-bar', { 'aria-hidden': true }, h('span', { style: { width: `${Math.max(2, (r.minutes / top) * 100)}%` } })),
              );
            }),
          )
        : empty(range === 'all' ? 'Nothing studied yet. Finished focus sessions show up here.' : `Nothing studied ${range === 'day' ? 'on this day' : `this ${range}`}.`),
    ),
  );
}

const minDay = (a, b) => (a < b ? a : b);

function periodLabel(range, at, from, to, today) {
  if (range === 'day') return at === today ? `Today, ${shortDate(at)}` : shortDate(at);
  if (range === 'month') return monthName(at.slice(0, 7));
  if (range === 'week') {
    const [a, b] = [shortDate(from).slice(4), shortDate(to).slice(4)];
    const span = from.slice(5, 7) === to.slice(5, 7) ? `${a.split(' ')[0]} – ${b}` : `${a} – ${b}`;
    return (from <= today && today <= to ? 'This week, ' : '') + span;
  }
  return 'All time';
}

function stat(label, value) {
  return h('div.stat', h('span.v', value), h('span.l', label));
}
