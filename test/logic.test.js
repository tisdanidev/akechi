import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dayKey, addDays, daysBetween, monthGrid, shiftMonth, relDays, clock, minutes, periodRange, shiftPeriod } from '../app/js/dates.js';
import { newCard, review, dueCards, preview, sortInto, PILES } from '../app/js/srs.js';
import * as F from '../app/js/focus.js';
import { createStore } from '../app/js/store.js';
import { createSync } from '../app/js/sync.js';
import { credentials, pbkdf2, accountCode, suggest } from '../app/js/passphrase.js';

const DAY = 86_400_000;

function memStorage() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
}

test('dates', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2024-03-01', -1), '2024-02-29');
  assert.equal(daysBetween('2026-12-12', '2027-01-05'), 24);
  assert.equal(daysBetween('2026-03-28', '2026-03-30'), 2); // across a DST change
  assert.equal(shiftMonth('2026-01', -1), '2025-12');
  assert.equal(relDays('2026-12-12', '2026-12-13'), 'tomorrow');
  assert.equal(relDays('2026-12-12', '2026-12-09'), '3 days ago');
  assert.equal(clock(754), '12:34');
  assert.equal(clock(3754), '1:02:34');
  assert.equal(minutes(95), '1 h 35 min');
  assert.equal(dayKey(new Date(2026, 0, 5, 23, 59)), '2026-01-05');
});

test('month grid starts on Monday and covers the month', () => {
  const g = monthGrid('2026-12'); // 1 Dec 2026 is a Tuesday
  assert.equal(g[0][0], '2026-11-30');
  assert.ok(g.every((w) => w.length === 7));
  const flat = g.flat();
  assert.ok(flat.includes('2026-12-01') && flat.includes('2026-12-31'));
  assert.notEqual(g.at(-1)[0].slice(0, 7), '2027-01');
});

test('spaced repetition', () => {
  const t = 1_000_000;
  let c = newCard(t);
  assert.deepEqual(dueCards([c], t), [c]);
  c = review(c, 'good', t);
  assert.equal(c.interval, 1);
  c = review(c, 'good', t);
  assert.equal(c.interval, 3);
  c = review(c, 'good', t);
  assert.equal(c.interval, Math.round(3 * 2.5));
  const lapsed = review(c, 'again', t);
  assert.equal(lapsed.reps, 0);
  assert.equal(lapsed.lapses, 1);
  assert.equal(lapsed.due, t + 10 * 60_000);
  assert.ok(lapsed.ease < c.ease);
  assert.ok(review(c, 'easy', t).interval > review(c, 'good', t).interval);
  assert.ok(review(c, 'hard', t).interval < review(c, 'good', t).interval);
  // ease never drops below 1.3
  let low = newCard(t);
  for (let i = 0; i < 20; i++) low = review({ ...low, reps: 1 }, 'again', t);
  assert.equal(low.ease, 1.3);
});

test('three review piles', () => {
  const t = 1_000_000;
  const seen = review(review(newCard(t), 'good', t), 'good', t); // interval 3
  assert.deepEqual(PILES, ['bad', 'kinda', 'good']);
  assert.deepEqual(sortInto(seen, 'bad', t), review(seen, 'again', t));
  assert.deepEqual(sortInto(seen, 'kinda', t), review(seen, 'hard', t));
  assert.deepEqual(sortInto(seen, 'good', t), review(seen, 'good', t));
  // bad comes back soon, kinda sooner than good
  assert.ok(sortInto(seen, 'kinda', t).due < sortInto(seen, 'good', t).due);
  assert.deepEqual(preview(newCard(t), t), { bad: '10 min', kinda: '1 d', good: '1 d' });
  assert.deepEqual(preview(seen, t), { bad: '10 min', kinda: '4 d', good: '8 d' });
});

test('focus sessions', () => {
  const t0 = new Date(2026, 11, 12, 10, 0).getTime();
  const f = F.start({ topic: ' Alkenes ', minutes: 25 }, t0);
  assert.equal(f.topic, 'Alkenes');
  assert.equal(F.remainingSec(f, t0 + 60_000), 24 * 60);
  assert.equal(F.toSession(f, t0 + 30_000), null); // under a minute
  const early = F.toSession(f, t0 + 10 * 60_000);
  assert.deepEqual([early.minutes, early.completed, early.date], [10, false, '2026-12-12']);
  const done = F.toSession(f, t0 + 40 * 60_000);
  assert.deepEqual([done.minutes, done.completed], [25, true]);
  assert.deepEqual(F.minutesByDay([done, early]), { '2026-12-12': 35 });
});

test('summary periods and minutes per subject', () => {
  // 2026-12-16 is a Wednesday
  assert.deepEqual(periodRange('day', '2026-12-16'), { from: '2026-12-16', to: '2026-12-16' });
  assert.deepEqual(periodRange('week', '2026-12-16'), { from: '2026-12-14', to: '2026-12-20' });
  assert.deepEqual(periodRange('week', '2026-12-20'), { from: '2026-12-14', to: '2026-12-20' }); // Sunday ends the week
  assert.deepEqual(periodRange('month', '2024-02-10'), { from: '2024-02-01', to: '2024-02-29' });
  assert.deepEqual(periodRange('all', '2026-12-16'), { from: null, to: null });
  assert.equal(shiftPeriod('week', '2026-12-16', -1), '2026-12-09');
  assert.equal(shiftPeriod('month', '2026-12-31', 1), '2027-01-01');
  assert.equal(shiftPeriod('day', '2026-12-31', 1), '2027-01-01');
  const ss = [
    { date: '2026-12-16', subjectId: 'bio', minutes: 30 },
    { date: '2026-12-15', subjectId: 'chem', minutes: 50 },
    { date: '2026-12-16', subjectId: 'bio', minutes: 25 },
    { date: '2026-11-30', subjectId: 'chem', minutes: 100 },
    { date: '2026-12-16', subjectId: null, minutes: 10 },
  ];
  assert.deepEqual(F.minutesBySubject(ss, '2026-12-16', '2026-12-16'), [{ subjectId: 'bio', minutes: 55 }, { subjectId: null, minutes: 10 }]);
  assert.deepEqual(F.minutesBySubject(ss, '2026-12-14', '2026-12-20'), [{ subjectId: 'bio', minutes: 55 }, { subjectId: 'chem', minutes: 50 }, { subjectId: null, minutes: 10 }]);
  assert.deepEqual(F.minutesBySubject(ss)[0], { subjectId: 'chem', minutes: 150 });
});

test('blocklist entries and config', () => {
  assert.equal(F.cleanEntry('https://www.YouTube.com/watch?v=1', 'site'), 'youtube.com');
  assert.equal(F.cleanEntry(' Discord ', 'app'), 'Discord');
  assert.ok(F.looksLikeSite('youtube.com') && F.looksLikeSite('https://x.com/home'));
  assert.ok(!F.looksLikeSite('Epic Games') && !F.looksLikeSite('Discord'));
  const s = { blocklist: { apps: ['Discord'], sites: ['youtube.com', 'x.com'] }, allowlist: ['X.com'] };
  assert.deepEqual(F.blockConfig(null, s), { active: false, apps: [], sites: [] });
  assert.deepEqual(F.blockConfig({}, s), { active: true, apps: ['Discord'], sites: ['youtube.com'] });
});

test('store: records, tombstones, dirty tracking', () => {
  let t = 100;
  const storage = memStorage();
  const s = createStore({ storage, clock: () => t });
  const sub = s.put('subjects', { name: 'Chemistry', color: '#000' });
  assert.equal(s.all('subjects').length, 1);
  assert.equal(s.pending().length, 1);
  s.markPushed(s.pending());
  assert.equal(s.pending().length, 0);
  // an edit in the same millisecond still moves updatedAt forward
  const edited = s.put('subjects', { id: sub.id, name: 'Chem' });
  assert.equal(edited.updatedAt, 101);
  assert.equal(edited.color, '#000');
  s.remove('subjects', sub.id);
  assert.equal(s.all('subjects').length, 0);
  assert.deepEqual(s.pending()[0].deleted, true);
  // persisted
  const again = createStore({ storage, clock: () => t });
  assert.equal(again.pending().length, 1);
  assert.equal(again.settings().focusMinutes, 25);
});

test('store: remote merge, newer wins', () => {
  let t = 1000;
  const s = createStore({ storage: memStorage(), clock: () => t });
  const e = s.put('exams', { title: 'Bio', date: '2027-01-10' });
  // older remote copy is ignored, local stays dirty
  s.applyRemote([{ kind: 'exams', id: e.id, data: { title: 'Old' }, updatedAt: 500, deleted: false }]);
  assert.equal(s.get('exams', e.id).title, 'Bio');
  assert.equal(s.pending().length, 1);
  // newer remote copy wins and clears the dirty mark
  s.applyRemote([{ kind: 'exams', id: e.id, data: { title: 'Biology' }, updatedAt: 2000, deleted: false }]);
  assert.equal(s.get('exams', e.id).title, 'Biology');
  assert.equal(s.pending().length, 0);
  s.applyRemote([{ kind: 'exams', id: e.id, data: null, updatedAt: 3000, deleted: true }]);
  assert.equal(s.get('exams', e.id), null);
  // unknown kinds are ignored
  s.applyRemote([{ kind: 'evil', id: 'x', data: {}, updatedAt: 1, deleted: false }]);
});

test('store: claiming for an account', () => {
  const s = createStore({ storage: memStorage(), clock: () => 1 });
  s.put('subjects', { name: 'Maths' });
  s.markPushed(s.pending());
  s.claim('user-a'); // data made before sign-in goes up to the account
  assert.equal(s.pending().length, 1);
  s.markPushed(s.pending());
  s.claim('user-b'); // another account's data doesn't leak into this one
  assert.equal(s.all('subjects').length, 0);
});

test('sync: sign in, push, pull', async () => {
  const calls = [];
  const server = { rows: [] };
  const fetch = async (url, opts) => {
    const u = new URL(url);
    calls.push(`${opts.method} ${u.pathname}`);
    const body = opts.body && JSON.parse(opts.body);
    let out = null;
    if (u.pathname === '/auth/v1/token') out = { access_token: 'tok', refresh_token: 'ref', expires_in: 3600, user: { id: 'u1', email: 'a@b.c' } };
    if (u.pathname === '/rest/v1/records' && opts.method === 'POST') {
      assert.equal(opts.headers.authorization, 'Bearer tok');
      for (const r of body) server.rows.push({ ...r, synced_at: new Date(1_700_000_000_000 + server.rows.length).toISOString() });
    }
    if (u.pathname === '/rest/v1/records' && opts.method === 'GET') {
      const since = u.searchParams.get('synced_at')?.slice(3);
      out = server.rows.filter((r) => !since || r.synced_at > since);
    }
    return { ok: true, status: 200, text: async () => (out ? JSON.stringify(out) : '') };
  };
  const storage = memStorage();
  storage.setItem('akechi.server', JSON.stringify({ url: 'https://example.supabase.co/', key: 'anon' }));
  const store = createStore({ storage, clock: () => 5 });
  store.put('decks', { name: 'Bio' });
  // another device's row waiting on the server
  server.rows.push({ user_id: 'u1', kind: 'subjects', id: 's1', data: { name: 'Physics' }, updated_at: 9, deleted: false, synced_at: new Date(1_600_000_000_000).toISOString() });
  const derive = async (phrase) => ({ id: 'x', email: 'a@b.c', password: phrase });
  const sync = createSync({ store, fetch, storage, now: () => 1_700_000_000_000, derive });
  assert.equal(sync.configured(), true);
  assert.equal(await sync.signIn('secret phrase'), true);
  assert.equal(sync.info().user.email, 'a@b.c');
  assert.equal(sync.info().state, 'ok');
  assert.equal(store.pending().length, 0);
  assert.equal(server.rows.find((r) => r.kind === 'decks').data.name, 'Bio');
  assert.equal(store.get('subjects', 's1').name, 'Physics');
  assert.ok(calls.includes('POST /auth/v1/token') && calls.includes('POST /rest/v1/records'));
});

test('sync: a new passphrase asks first, then makes the account', async () => {
  const calls = [];
  let exists = false;
  const fetch = async (url, opts) => {
    const u = new URL(url);
    calls.push(opts.method + " " + u.pathname);
    const body = opts.body && JSON.parse(opts.body);
    const res = (status, out) => ({ ok: status < 300, status, text: async () => (out ? JSON.stringify(out) : '') });
    if (u.pathname === '/functions/v1/passphrase') {
      assert.deepEqual(body, { id: 'abc', password: 'pw' });
      exists = true;
      return res(200, { ok: true });
    }
    if (u.pathname === '/auth/v1/token') {
      if (!exists) return res(400, { code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' });
      return res(200, { access_token: 'tok', refresh_token: 'ref', expires_in: 3600, user: { id: 'u9', email: 'abc@akechi.invalid' } });
    }
    return res(200, []);
  };
  const storage = memStorage();
  storage.setItem('akechi.server', JSON.stringify({ url: 'https://example.supabase.co', key: 'pk' }));
  const store = createStore({ storage, clock: () => 5 });
  const sync = createSync({ store, fetch, storage, derive: async () => ({ id: 'abc', email: 'abc@akechi.invalid', password: 'pw' }) });
  assert.equal(await sync.signIn('new phrase here'), false);
  assert.equal(sync.info().user, null);
  assert.equal(await sync.createAccount('new phrase here'), true);
  assert.equal(sync.info().user.id, 'u9');
  assert.deepEqual(calls.slice(0, 3), ['POST /auth/v1/token', 'POST /functions/v1/passphrase', 'POST /auth/v1/token']);
});

test('passphrase: same account everywhere, with or without WebCrypto', async () => {
  const { pbkdf2Sync } = await import('node:crypto');
  const a = await credentials('  Tiger   LOTUS river ');
  const b = await credentials('tiger lotus river', { subtle: null });
  assert.deepEqual(a, b);
  assert.match(a.email, /^[0-9a-f]{32}@akechi\.invalid$/);
  assert.match(a.password, /^[0-9a-f]{64}$/);
  const enc = new TextEncoder();
  assert.equal(Buffer.from(pbkdf2(enc.encode('x'.repeat(70)), enc.encode('salt'), 50, 48)).toString('hex'), pbkdf2Sync('x'.repeat(70), 'salt', 50, 48, 'sha256').toString('hex'));
  assert.notEqual((await credentials('tiger lotus rivers')).id, a.id);
  assert.equal(accountCode(a.email), (a.id.slice(0, 4) + '-' + a.id.slice(4, 8)).toUpperCase());
  assert.equal(suggest(() => 0).split(' ').length, 5);
});
