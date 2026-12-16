// Focus sessions: a timer with blocking on until it ends. Pure, tested.
// A running session lives in the store's device-only state; when it ends it
// becomes a `sessions` record, which is what "time studied" adds up.

import { dayKey } from './dates.js';

export const MIN_LOG = 60_000; // shorter than a minute isn't logged

export function start({ subjectId = null, topic = '', planId = null, minutes = 25 }, now) {
  return { subjectId, topic: topic.trim(), planId, minutes: Math.max(1, Math.round(minutes)), start: now, attempts: 0 };
}

export const endsAt = (f) => f.start + f.minutes * 60_000;
export const remainingSec = (f, now) => Math.max(0, (endsAt(f) - now) / 1000);
export const isOver = (f, now) => now >= endsAt(f);

/** The session record for a focus session that ended at `now` (finished or
 *  ended early), or null if it was too short to count. */
export function toSession(f, now) {
  const end = Math.min(now, endsAt(f));
  const ms = end - f.start;
  if (ms < MIN_LOG) return null;
  return {
    date: dayKey(f.start),
    start: f.start,
    minutes: Math.round(ms / 60_000),
    subjectId: f.subjectId,
    topic: f.topic,
    planId: f.planId,
    completed: now >= endsAt(f),
    attempts: f.attempts,
  };
}

/** Minutes studied per date key. */
export function minutesByDay(sessions) {
  const out = {};
  for (const s of sessions) out[s.date] = (out[s.date] || 0) + s.minutes;
  return out;
}

/** Minutes studied towards a planned block. */
export function planProgress(plan, sessions) {
  return sessions.filter((s) => s.planId === plan.id).reduce((n, s) => n + s.minutes, 0);
}

/** The lists the native blocker should use right now. */
export function blockConfig(focus, settings) {
  if (!focus) return { active: false, apps: [], sites: [] };
  const allowed = new Set(settings.allowlist.map((x) => x.toLowerCase()));
  const keep = (x) => !allowed.has(x.toLowerCase());
  return { active: true, apps: settings.blocklist.apps.filter(keep), sites: settings.blocklist.sites.filter(keep) };
}

/** "https://www.YouTube.com/watch" -> "youtube.com"; an app name stays as typed. */
export function cleanEntry(text, kind) {
  const t = text.trim();
  if (kind === 'app') return t;
  return t
    .toLowerCase()
    .replace(/^[a-z]+:\/\//, '')
    .replace(/^www\./, '')
    .split(/[/?#]/)[0];
}

/** Does a typed entry look like a website (has a dot, no spaces)? */
export const looksLikeSite = (text) => /^[^\s]+\.[a-z]{2,}([/?#].*)?$/i.test(text.trim().replace(/^[a-z]+:\/\//i, ''));

/** Minutes studied per subject between two date keys (inclusive; null = no limit),
 *  most first. Sessions without a subject are grouped under subjectId null. */
export function minutesBySubject(sessions, from = null, to = null) {
  const by = new Map();
  for (const s of sessions) {
    if ((from && s.date < from) || (to && s.date > to)) continue;
    const id = s.subjectId || null;
    by.set(id, (by.get(id) || 0) + (Number(s.minutes) || 0));
  }
  return [...by].filter(([, m]) => m > 0).map(([subjectId, minutes]) => ({ subjectId, minutes })).sort((a, b) => b.minutes - a.minutes);
}
