// Exams: dates with a countdown, plus the time studied for each subject.

import { h, header, empty, field, formData, dialog, subjectSelect, subjectTag, confirmBox } from '../ui.js';
import { dayKey, shortDate, relDays, daysBetween, minutes } from '../dates.js';

export function render(ctx) {
  const { store } = ctx;
  const today = dayKey(ctx.now());
  const exams = store.all('exams').sort((a, b) => a.date.localeCompare(b.date) || (a.time || '').localeCompare(b.time || ''));
  const upcoming = exams.filter((e) => e.date >= today);
  const past = exams.filter((e) => e.date < today).reverse();
  const sessions = store.all('sessions');

  const row = (e) => {
    const n = daysBetween(today, e.date);
    const studied = e.subjectId ? sessions.filter((s) => s.subjectId === e.subjectId).reduce((t, s) => t + s.minutes, 0) : 0;
    return h(
      'li.item',
      h('div.count', { class: n <= 7 && n >= 0 ? 'soon' : '' }, n >= 0 ? h('span.n', n) : '✓', n >= 0 ? h('span.u', n === 1 ? 'day' : 'days') : null),
      h(
        'div.grow',
        h('div.title', e.title),
        h('div.meta', subjectTag(store, e.subjectId), shortDate(e.date), e.time && ` · ${e.time}`, e.location && ` · ${e.location}`),
        e.subjectId && studied ? h('div.meta', `${minutes(studied)} studied for this subject`) : null,
      ),
      h('button', { onclick: () => edit(ctx, e) }, 'Edit'),
    );
  };

  return h(
    'section.page',
    header('Exams', upcoming.length ? `Next: ${upcoming[0].title}, ${relDays(today, upcoming[0].date)}` : null, h('button.primary', { onclick: () => edit(ctx) }, 'Add exam')),
    h('div.card', h('h2', 'Upcoming'), upcoming.length ? h('ul.list', upcoming.map(row)) : empty('No upcoming exams.')),
    past.length ? h('div.card', h('h2', 'Past'), h('ul.list', past.map(row))) : null,
  );
}

/** The add/edit exam dialog. `defaults` pre-fills a new exam (the planner passes a date). Resolves true when saved. */
export function edit(ctx, exam, defaults = {}) {
  const { store } = ctx;
  const e = exam || { date: dayKey(ctx.now()), ...defaults };
  return dialog(exam ? 'Edit exam' : 'Add exam', (close) =>
    h(
      'form.stack',
      {
        onsubmit: (ev) => {
          ev.preventDefault();
          const f = formData(ev.target);
          if (!f.title.trim() || !f.date) return;
          store.put('exams', { id: e.id, title: f.title.trim(), subjectId: f.subjectId || null, date: f.date, time: f.time || '', location: f.location.trim(), notes: f.notes.trim() });
          close(true);
        },
      },
      field('Exam', h('input', { name: 'title', required: true, value: e.title || '', placeholder: 'e.g. Biology Paper 1', maxlength: 120 })),
      field('Subject', subjectSelect(store, 'subjectId', e.subjectId || '')),
      h('div.grid2', field('Date', h('input', { name: 'date', type: 'date', required: true, value: e.date })), field('Time', h('input', { name: 'time', type: 'time', value: e.time || '' }))),
      field('Where', h('input', { name: 'location', value: e.location || '', maxlength: 120 })),
      field('Notes', h('textarea', { name: 'notes', rows: 3, maxlength: 2000 }, e.notes || '')),
      h(
        'div.row.end',
        exam &&
          h(
            'button.danger.left',
            {
              type: 'button',
              onclick: async () => {
                if (await confirmBox('Delete exam?', e.title, 'Delete', true)) {
                  store.remove('exams', e.id);
                  close(true);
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
