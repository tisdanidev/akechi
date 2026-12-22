// Planner: an exam series (its dates and the exams in them), how much each exam
// matters, and the day-by-day rotation of subjects it works out (js/planner.js).
// `#/planner?series=id`. Today shows the selected day's part of the plan (dayCard).

import { h, header, empty, field, formData, dialog, choice, subjectTag, confirmBox, toast } from '../ui.js';
import { dayKey, addDays, shortDate, relDays, minutes, daysBetween } from '../dates.js';
import { buildPlan, seriesExams, excludedExams, seriesOn, priorityOf, PRIORITIES, DEFAULTS } from '../planner.js';
import { edit as editExam } from './exams.js';

const PAST_DAYS = 3; // the schedule shows this many days before today
const AHEAD_DAYS = 27; // and this many after (four weeks with today)

export function render(ctx) {
  const { store } = ctx;
  const today = dayKey(ctx.now());
  const exams = store.all('exams');
  const all = sortSeries(store.all('series'), exams, today);
  const series = all.find((s) => s.id === ctx.params.get('series')) || all[0];

  const head = header('Planner', 'Which subjects to study each day, up to your exams', h('button.primary', { onclick: () => editSeries(ctx) }, 'New series'));
  if (!series) {
    return h(
      'section.page',
      head,
      h(
        'div.card',
        h('h2', 'Plan an exam series'),
        h('p.muted', 'Pick the dates of your exams. Akechi takes the exams in those dates, works out the subjects, and rotates them day by day, with each subject studied the day before its exam.'),
        h('button.primary', { onclick: () => editSeries(ctx) }, 'New exam series'),
      ),
    );
  }

  const list = seriesExams(series, exams);
  const out = excludedExams(series, exams);
  const plan = buildPlan(series, exams);
  const studied = studiedSet(store.all('sessions'));
  const totalDays = plan.days.length;
  const left = plan.days.filter((d) => d.date >= today).length;

  return h(
    'section.page.planner',
    head,
    all.length > 1 ? h('div.card', choice('Exam series', all.map((s) => ({ id: s.id, label: s.name || 'Exam series' })), series.id, (id) => ctx.go(`#/planner?series=${id}`))) : null,
    h(
      'div.card',
      h('div.card-head', h('div', h('h2', series.name || 'Exam series'), h('p.muted', `${shortDate(series.from)} – ${shortDate(series.to)}`)), h('button', { onclick: () => editSeries(ctx, series) }, 'Edit')),
      h(
        'p.muted.series-rules',
        `${series.perDay || DEFAULTS.perDay} ${(series.perDay || DEFAULTS.perDay) === 1 ? 'subject' : 'subjects'} a day, ${minutes(series.minutes || DEFAULTS.minutes)} each, from ${shortDate(series.start || series.from)}.`,
      ),
    ),
    h(
      'div.stats',
      stat('Exams', String(list.length)),
      stat('Subjects', String(plan.subjects.length)),
      stat(left < totalDays && left > 0 ? 'Days left' : 'Study days', String(left < totalDays ? left : totalDays)),
    ),
    examsCard(ctx, series, list, out),
    plan.subjects.length ? subjectsCard(ctx, plan) : null,
    plan.days.length ? scheduleCard(ctx, series, plan, list, today, studied) : null,
  );
}

/** Current and upcoming series first (by their first day), then finished ones, latest first. */
function sortSeries(list, exams, today) {
  const end = (s) => seriesExams(s, exams).at(-1)?.date || s.to;
  const live = list.filter((s) => end(s) >= today).sort((a, b) => a.from.localeCompare(b.from));
  const done = list.filter((s) => end(s) < today).sort((a, b) => b.to.localeCompare(a.to));
  return [...live, ...done];
}

/** "date|subjectId" for every day a subject was studied (any focus session). */
function studiedSet(sessions) {
  return new Set(sessions.filter((s) => s.subjectId).map((s) => `${s.date}|${s.subjectId}`));
}

/** What a plan item is called: its subject, or the exam's title when it has none. */
function itemName(store, item) {
  if (!item.subjectId) return item.exam.title;
  return store.get('subjects', item.subjectId)?.name || 'Removed subject';
}
function itemTag(store, item) {
  const s = item.subjectId && store.get('subjects', item.subjectId);
  return h('span.tag', { style: { '--c': s ? s.color : 'var(--p3-text-dim)' } }, itemName(store, item));
}

function examsCard(ctx, series, list, out) {
  const { store } = ctx;
  const setPriority = (examId, p) => {
    const priority = { ...(series.priority || {}) };
    if (p === 'normal') delete priority[examId];
    else priority[examId] = p;
    store.put('series', { id: series.id, priority });
  };
  const setExcluded = (examId, take) => {
    const set = new Set(series.excluded || []);
    take ? set.add(examId) : set.delete(examId);
    store.put('series', { id: series.id, excluded: [...set] });
  };
  return h(
    'div.card',
    h('div.card-head', h('h2', 'Exams'), h('button', { onclick: () => editExam(ctx, null, { date: series.from }) }, 'Add exam')),
    h('p.muted', 'Every exam dated in the series is in it. Give an exam more or less priority to change how often its subject comes round.'),
    list.length
      ? h(
          'ul.list',
          list.map((e) =>
            h(
              'li.item.series-exam',
              h(
                'div.grow',
                h('div.title', e.title),
                h('div.meta', subjectTag(store, e.subjectId), shortDate(e.date), e.time && ` · ${e.time}`, !e.subjectId && ' · no subject, planned under its own name'),
                h('div.prio', choice(`Priority for ${e.title}`, PRIORITIES, priorityOf(series, e.id), (p) => setPriority(e.id, p))),
              ),
              h('button.icon', { 'aria-label': `Take ${e.title} out of the series`, title: 'Take out of the series', onclick: () => setExcluded(e.id, true) }, '×'),
            ),
          ),
        )
      : empty(`No exams between ${shortDate(series.from)} and ${shortDate(series.to)} yet. Add them here or on the Exams page.`),
    out.length
      ? [
          h('h3', 'Taken out'),
          h(
            'ul.list',
            out.map((e) => h('li.item', h('div.grow', h('div.title', e.title), h('div.meta', subjectTag(store, e.subjectId), shortDate(e.date))), h('button', { onclick: () => setExcluded(e.id, false) }, 'Put back'))),
          ),
        ]
      : null,
  );
}

function subjectsCard(ctx, plan) {
  const { store } = ctx;
  const top = Math.max(1, ...Object.values(plan.counts));
  return h(
    'div.card',
    h('h2', 'Subjects'),
    h(
      'ul.list.subject-hours',
      plan.subjects.map((s) => {
        const item = { subjectId: s.subjectId, exam: s.exams[0] };
        const color = (s.subjectId && store.get('subjects', s.subjectId)?.color) || 'var(--p3-text-dim)';
        const n = plan.counts[s.key];
        return h(
          'li.item.subj-row',
          { style: { '--c': color } },
          h('div.subj-line', h('span.subj-name', itemName(store, item)), h('span.subj-time', `${n} ${n === 1 ? 'day' : 'days'}`), h('span.subj-pct', `${s.exams.length} ${s.exams.length === 1 ? 'exam' : 'exams'}`)),
          h('div.subj-bar', { 'aria-hidden': true }, h('span', { style: { width: `${Math.max(2, (n / top) * 100)}%` } })),
        );
      }),
    ),
  );
}

function scheduleCard(ctx, series, plan, list, today, studied) {
  const { store } = ctx;
  const examsOn = list.reduce((m, e) => ((m[e.date] ||= []).push(e), m), {});
  // by default a window round today: a few days back, four weeks ahead
  const from = addDays(today, -PAST_DAYS);
  const to = addDays(today, AHEAD_DAYS);
  const showAll = ctx.params.get('days') === 'all';
  const shown = showAll ? plan.days : plan.days.filter((d) => d.date >= from && d.date <= to);
  const hidden = plan.days.length - shown.length;
  const q = `#/planner?series=${series.id}`;
  const toggle = showAll ? h('button', { onclick: () => ctx.go(q) }, 'Show fewer') : hidden ? h('button', { onclick: () => ctx.go(`${q}&days=all`) }, `Show all ${plan.days.length} days`) : null;
  return h(
    'div.card',
    h('div.card-head', h('h2', 'Schedule'), toggle),
    shown.length ? null : empty(plan.days[0].date > today ? `Studying starts ${shortDate(plan.days[0].date)}.` : 'The plan has finished.'),
    h(
      'ol.list.schedule',
      shown.map((d) => {
        const exams = examsOn[d.date] || [];
        const rel = daysBetween(today, d.date);
        return h(
          'li.item.plan-day',
          { class: [d.date === today && 'today', d.date < today && 'past'].filter(Boolean).join(' ') },
          h('div.plan-date', h('span.d', rel === 0 ? 'Today' : rel === 1 ? 'Tomorrow' : shortDate(d.date).slice(0, 3)), h('span.n', shortDate(d.date).slice(4))),
          h(
            'div.grow',
            exams.length ? h('div.plan-exams', exams.map((e) => h('span.exam-chip', 'Exam: ', e.title))) : null,
            h(
              'ul.plan-items',
              d.items.map((i) =>
                h(
                  'li',
                  itemTag(store, i),
                  i.eve ? h('span.eve', 'exam tomorrow') : null,
                  i.subjectId && studied.has(`${d.date}|${i.subjectId}`) ? h('span.got', { title: 'Studied' }, '✓') : null,
                ),
              ),
            ),
          ),
        );
      }),
    ),
  );
}

function stat(label, value) {
  return h('div.stat', h('span.v', value), h('span.l', label));
}

/** The new/edit series dialog. */
function editSeries(ctx, series) {
  const { store } = ctx;
  const today = dayKey(ctx.now());
  const next = store
    .all('exams')
    .filter((e) => e.date >= today)
    .sort((a, b) => a.date.localeCompare(b.date))[0];
  const from0 = next?.date || addDays(today, 14);
  const s = series || { name: '', from: from0, to: addDays(from0, 14), start: today, perDay: DEFAULTS.perDay, minutes: DEFAULTS.minutes };
  return dialog(series ? 'Edit exam series' : 'New exam series', (close) =>
    h(
      'form.stack',
      {
        onsubmit: (ev) => {
          ev.preventDefault();
          const f = formData(ev.target);
          if (!f.from || !f.to) return;
          const [from, to] = f.from <= f.to ? [f.from, f.to] : [f.to, f.from];
          const saved = store.put('series', {
            id: s.id,
            name: f.name.trim() || 'Exam series',
            from,
            to,
            start: f.start || today,
            perDay: Math.min(4, Math.max(1, Number(f.perDay) || DEFAULTS.perDay)),
            minutes: Math.min(600, Math.max(5, Number(f.minutes) || DEFAULTS.minutes)),
            excluded: s.excluded || [],
            priority: s.priority || {},
          });
          close(true);
          if (!series) {
            const n = seriesExams(saved, store.all('exams')).length;
            toast(n ? `${n} ${n === 1 ? 'exam' : 'exams'} found in those dates` : 'No exams in those dates yet. Add some.', 'Planner');
          }
          ctx.go(`#/planner?series=${saved.id}`);
        },
      },
      field('Name', h('input', { name: 'name', value: s.name || '', placeholder: 'e.g. Mocks, Summer exams', maxlength: 60 })),
      h('div.grid2', field('First exam day', h('input', { name: 'from', type: 'date', required: true, value: s.from })), field('Last exam day', h('input', { name: 'to', type: 'date', required: true, value: s.to }))),
      field('Start studying on', h('input', { name: 'start', type: 'date', required: true, value: s.start || today }), 'The rotation begins on this day.'),
      h(
        'div.grid2',
        field('Subjects a day', h('select', { name: 'perDay' }, [1, 2, 3, 4].map((n) => h('option', { value: n, selected: n === Number(s.perDay || DEFAULTS.perDay) }, String(n))))),
        field('Minutes each', h('input', { name: 'minutes', type: 'number', min: 5, max: 600, step: 5, value: s.minutes || DEFAULTS.minutes, inputmode: 'numeric' })),
      ),
      h(
        'div.row.end',
        series &&
          h(
            'button.danger.left',
            {
              type: 'button',
              onclick: async () => {
                if (await confirmBox('Delete exam series?', 'The plan goes; your exams and study blocks stay.', 'Delete', true)) {
                  store.remove('series', s.id);
                  close(true);
                  ctx.go('#/planner');
                }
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

/** Today: what the planner says to study on `day`, with buttons to put it on the day's plan. Null when no series covers it. */
export function dayCard(ctx, day, isToday) {
  const { store } = ctx;
  const exams = store.all('exams');
  const covering = seriesOn(store.all('series'), exams, day);
  if (!covering.length) return null;
  const plans = store.all('plans').filter((p) => p.date === day);
  const items = [];
  for (const s of covering) {
    const d = buildPlan(s, exams).days.find((x) => x.date === day);
    for (const i of d?.items || []) items.push({ ...i, series: s });
  }
  const planned = (i) => plans.some((p) => (i.subjectId ? p.subjectId === i.subjectId : p.topic === revision(i)));
  const add = (list) =>
    store.batch(() => {
      for (const i of list) if (!planned(i)) store.put('plans', { date: day, subjectId: i.subjectId, topic: revision(i), minutes: Number(i.series.minutes) || DEFAULTS.minutes, done: false });
    });
  const missing = items.filter((i) => !planned(i));
  return h(
    'div.card.planner-day',
    h(
      'div.card-head',
      h('h2', isToday ? 'Study today' : `Study on ${shortDate(day)}`),
      h('button', { onclick: () => ctx.go(`#/planner?series=${covering[0].id}`) }, 'Planner'),
    ),
    items.length
      ? h(
          'ul.list',
          items.map((i) =>
            h(
              'li.item',
              h('div.grow', h('div.title', itemName(store, i)), h('div.meta', i.eve ? h('b.eve-text', 'Exam tomorrow') : `${i.exam.title} ${relDays(day, i.exam.date)}`)),
              planned(i) ? h('span.pill', 'Planned') : h('button', { onclick: () => add([i]) }, 'Add to plan'),
            ),
          ),
        )
      : empty('Nothing from the planner on this day.'),
    missing.length > 1 ? h('button.primary.wide', { onclick: () => add(missing) }, `Add all ${missing.length} to the plan`) : null,
  );
}

const revision = (i) => `Revision for ${i.exam.title}`;
