// Subjects: names and colours used by exams, plans, sessions and decks.

import { h, header, empty, COLORS, confirmBox } from '../ui.js';
import { minutes } from '../dates.js';

export function render(ctx) {
  const { store } = ctx;
  const subs = store.all('subjects').sort((a, b) => a.name.localeCompare(b.name));
  const sessions = store.all('sessions');
  const add = h(
    'form.row',
    {
      onsubmit: (e) => {
        e.preventDefault();
        const name = e.target.name.value.trim();
        if (!name) return;
        store.put('subjects', { name, color: COLORS[subs.length % COLORS.length] });
        e.target.reset();
      },
    },
    h('input.grow', { name: 'name', placeholder: 'e.g. Chemistry', maxlength: 60, 'aria-label': 'Subject name' }),
    h('button.primary', { type: 'submit' }, 'Add'),
  );
  return h(
    'section.page',
    header('Subjects', 'Tag exams, study blocks, sessions and decks with a subject.'),
    h('div.card', add),
    h(
      'div.card',
      subs.length
        ? h(
            'ul.list',
            subs.map((s) => {
              const total = sessions.filter((x) => x.subjectId === s.id).reduce((n, x) => n + x.minutes, 0);
              return h(
                'li.item',
                h('input.swatch', { type: 'color', value: s.color, 'aria-label': `Colour of ${s.name}`, onchange: (e) => store.put('subjects', { id: s.id, color: e.target.value }) }),
                h('div.grow', h('input.inline', { value: s.name, maxlength: 60, 'aria-label': 'Name', onchange: (e) => e.target.value.trim() && store.put('subjects', { id: s.id, name: e.target.value.trim() }) }), h('div.meta', `${minutes(total)} studied`)),
                h(
                  'button.icon',
                  {
                    'aria-label': `Delete ${s.name}`,
                    onclick: async () => {
                      if (await confirmBox('Delete subject?', `${s.name} is removed; exams and cards that use it are kept without a subject.`, 'Delete', true)) store.remove('subjects', s.id);
                    },
                  },
                  '×',
                ),
              );
            }),
          )
        : empty('No subjects yet.'),
    ),
  );
}
