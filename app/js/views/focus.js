// Focus: start a timed session on a subject/topic (or a planned study block).
// Blocking is on until it ends; the time studied goes to the calendar.

import { h, header, empty, field, formData, subjectSelect, subjectTag, confirmBox } from '../ui.js';
import { clock, minutes, shortDate } from '../dates.js';
import * as F from '../focus.js';
import { isNative } from '../platform.js';
import { gauge } from '../../p3kit/p3.js';

export function render(ctx) {
  const f = ctx.store.local('focus');
  return f ? running(ctx, f) : setup(ctx);
}

function running(ctx, f) {
  const { store } = ctx;
  const s = store.settings();
  const blocked = s.blocklist.apps.length + s.blocklist.sites.length;
  return h(
    'section.page.focus-run',
    h(
      'div.card.timer-card',
      h('p.muted', 'Focusing on'),
      h('h2.focus-what', f.topic || 'Study', ' ', subjectTag(store, f.subjectId)),
      h('div.timer', { id: 'focus-timer' }, clock(F.remainingSec(f, ctx.now()))),
      h('div.focus-gauge', { id: 'focus-gauge' }, gauge('Time', F.remainingSec(f, ctx.now()), f.minutes * 60, { color: 'var(--p3-hi)', text: `${f.minutes} min` })),
      h('p.muted', `${blocked} apps and sites blocked until it ends`, f.attempts ? ` · ${f.attempts} blocked ${f.attempts === 1 ? 'attempt' : 'attempts'}` : ''),
      h(
        'button.danger',
        {
          onclick: async () => {
            if (await confirmBox('End early?', 'The time so far still counts, but the session is marked as ended early.', 'End session', true)) ctx.endFocus();
          },
        },
        'End early',
      ),
    ),
    !isNative && h('div.card', h('h2', 'Browser test'), h('p.muted', 'Nothing is really blocked in the browser. Pretend to open something blocked:'), h('div.row.wrap', [...s.blocklist.sites.slice(0, 2), ...s.blocklist.apps.slice(0, 1)].map((t) => h('button', { onclick: () => ctx.simulateBlock(t) }, t)))),
  );
}

function setup(ctx) {
  const { store, params } = ctx;
  const plan = params.get('plan') && store.get('plans', params.get('plan'));
  const sessions = store.all('sessions');
  const left = plan ? Math.max(5, Number(plan.minutes || 0) - F.planProgress(plan, sessions)) : store.settings().focusMinutes;
  const recent = sessions.sort((a, b) => b.start - a.start).slice(0, 8);
  const form = h(
    'form.stack',
    {
      onsubmit: (e) => {
        e.preventDefault();
        const v = formData(e.target);
        const mins = Number(v.minutes);
        if (!(mins >= 1)) return;
        store.put('settings', { id: 'main', focusMinutes: plan ? store.settings().focusMinutes : mins });
        ctx.startFocus({ subjectId: v.subjectId || null, topic: v.topic, planId: plan?.id ?? null, minutes: mins });
      },
    },
    plan && h('p.note', 'For your planned block: ', h('b', plan.topic || 'Study'), ` (${shortDate(plan.date)})`),
    h('div.grid2', field('Subject', subjectSelect(store, 'subjectId', plan?.subjectId || '')), field('Minutes', h('input', { name: 'minutes', type: 'number', min: 1, max: 480, value: left, inputmode: 'numeric', required: true }))),
    field('What are you working on?', h('input', { name: 'topic', value: plan?.topic || '', maxlength: 120, placeholder: 'e.g. Past paper, Q1–5' })),
    h('div.row.wrap', [15, 25, 45, 60, 90].map((m) => h('button', { type: 'button', onclick: (e) => (e.target.form.minutes.value = m) }, `${m} min`))),
    h('button.primary.wide', { type: 'submit' }, 'Start focus'),
  );
  return h(
    'section.page',
    header('Focus', 'Distracting apps and sites are blocked until the timer ends.', h('button', { onclick: () => ctx.go('#/blocking') }, 'Blocklist')),
    h('div.card', form),
    h(
      'div.card',
      h('h2', 'Recent sessions'),
      recent.length
        ? h('ul.list', recent.map((s) => h('li.item', h('div.grow', h('div.title', s.topic || 'Focus session'), h('div.meta', subjectTag(store, s.subjectId), `${shortDate(s.date)} · ${minutes(s.minutes)}`, s.completed ? '' : ' · ended early')))))
        : empty('Your finished sessions show up here and on the calendar.'),
    ),
  );
}
