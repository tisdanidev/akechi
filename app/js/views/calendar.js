// Calendar: a month of exams, planned study and time studied; a day's detail
// where study blocks (subject, topic, minutes) are planned.

import { h, header, empty, field, formData, subjectSelect, subjectTag, confirmBox } from '../ui.js';
import { dayKey, monthGrid, shiftMonth, monthName, shortDate, minutes, relDays } from '../dates.js';
import { minutesByDay, planProgress } from '../focus.js';

export function render(ctx) {
  const { store, params } = ctx;
  const today = dayKey(ctx.now());
  const day = params.get('day') || today;
  const month = params.get('month') || day.slice(0, 7);
  const go = (m, d) => ctx.go(`#/calendar?month=${m}&day=${d ?? day}`);

  const plans = store.all('plans');
  const exams = store.all('exams');
  const sessions = store.all('sessions');
  const studied = minutesByDay(sessions);
  const byDay = (list) => list.reduce((m, x) => ((m[x.date] ||= []).push(x), m), {});
  const plansBy = byDay(plans);
  const examsBy = byDay(exams);

  const grid = h(
    'div.cal',
    ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => h('div.cal-wd', d)),
    monthGrid(month).flat().map((k) => {
      const ps = plansBy[k] || [];
      const es = examsBy[k] || [];
      const plannedMin = ps.reduce((n, p) => n + Number(p.minutes || 0), 0);
      return h(
        'button.cal-day',
        {
          type: 'button',
          class: [k.slice(0, 7) !== month && 'out', k === today && 'today', k === day && 'sel', es.length && 'has-exam'].filter(Boolean).join(' '),
          onclick: () => go(month, k),
          'aria-label': shortDate(k),
        },
        h('span.num', Number(k.slice(8))),
        h(
          'span.marks',
          es.map((e) => h('span.mark.exam', { title: e.title }, e.title)),
          plannedMin ? h('span.mark.plan', minutes(plannedMin)) : null,
          studied[k] ? h('span.mark.done', `✓ ${minutes(studied[k])}`) : null,
        ),
      );
    }),
  );

  return h(
    'section.page',
    header(
      'Calendar',
      null,
      h('button', { onclick: () => go(shiftMonth(month, -1)), 'aria-label': 'Previous month' }, '‹'),
      h('button', { onclick: () => go(today.slice(0, 7), today) }, 'Today'),
      h('button', { onclick: () => go(shiftMonth(month, 1)), 'aria-label': 'Next month' }, '›'),
    ),
    h('div.cal-layout', h('div.card.cal-card', h('h2.cal-title', monthName(month)), grid), dayPanel(ctx, day, today, plansBy[day] || [], examsBy[day] || [], sessions)),
  );
}

function dayPanel(ctx, day, today, plans, exams, sessions) {
  const { store } = ctx;
  const logged = sessions.filter((s) => s.date === day);
  const form = h(
    'form.stack',
    {
      onsubmit: (e) => {
        e.preventDefault();
        const f = formData(e.target);
        if (!f.topic.trim() && !f.subjectId) return;
        store.put('plans', { date: day, subjectId: f.subjectId || null, topic: f.topic.trim(), minutes: Number(f.minutes) || 30, done: false });
      },
    },
    h('div.grid2', field('Subject', subjectSelect(store)), field('Minutes', h('input', { name: 'minutes', type: 'number', min: 5, max: 600, step: 5, value: 30, inputmode: 'numeric' }))),
    field('Topic', h('input', { name: 'topic', placeholder: 'e.g. Organic chemistry: alkenes', maxlength: 120 })),
    h('button.primary', { type: 'submit' }, 'Add study block'),
  );
  return h(
    'div.card.day-panel',
    h('div.card-head', h('h2', shortDate(day)), h('span.pill', relDays(today, day))),
    exams.length ? h('ul.list', exams.map((e) => h('li.item.exam-item', h('div.grow', h('div.title', 'Exam: ', e.title), h('div.meta', subjectTag(store, e.subjectId), e.time, e.location && ` · ${e.location}`))))) : null,
    h('h3', 'Study plan'),
    plans.length ? h('ul.list', plans.map((p) => planRow(ctx, p, planProgress(p, sessions)))) : empty('No study blocks yet.'),
    form,
    logged.length
      ? [h('h3', 'Studied'), h('ul.list', logged.map((s) => h('li.item', h('div.grow', h('div.title', s.topic || 'Focus session'), h('div.meta', subjectTag(store, s.subjectId), minutes(s.minutes), s.completed ? '' : ' · ended early')))))]
      : null,
  );
}

/** One planned study block, with done, focus and delete. Also used on Today. */
export function planRow(ctx, p, progress) {
  const { store } = ctx;
  return h(
    'li.item',
    { class: p.done ? 'done' : '' },
    h('input', { type: 'checkbox', checked: p.done, 'aria-label': 'Done', onchange: (e) => store.put('plans', { id: p.id, done: e.target.checked }) }),
    h('div.grow', h('div.title', p.topic || 'Study'), h('div.meta', subjectTag(store, p.subjectId), `${minutes(progress)} / ${minutes(Number(p.minutes) || 0)}`)),
    !p.done && h('button', { onclick: () => ctx.go(`#/focus?plan=${p.id}`) }, 'Focus'),
    h(
      'button.icon',
      {
        'aria-label': 'Delete',
        onclick: async () => {
          if (await confirmBox('Delete study block?', p.topic || 'This study block will be removed.', 'Delete', true)) store.remove('plans', p.id);
        },
      },
      '×',
    ),
  );
}
