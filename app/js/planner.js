// The study planner: which subjects to study on which day for an exam series.
// Pure, tested in test/logic.test.js.
//
// A series is { name, from, to, start, perDay, minutes, excluded: [examId], priority: { examId: 'less'|'extra' } }.
// Its exams are every exam dated from..to that isn't excluded, so exams added to
// the calendar later join it by themselves. Subjects come from those exams; an exam
// without a subject counts as its own "subject", named after the exam.
//
// The rotation, day by day from `start` to the day before the last exam:
//   1. A subject with an exam tomorrow is always studied today.
//   2. The other slots (perDay in all) go round the subjects that still have an exam
//      to come, by smooth weighted round-robin: every slot, each subject gains its
//      weight in credit, the one with the most credit is picked and pays back the
//      total. Over time each subject gets days in proportion to its weight, spread
//      out evenly rather than in clumps.
//   3. Weight = priority (less 0.5, normal 1, extra 2) × a nearness boost that grows
//      as the subject's next exam gets closer: ×2 the day before, ×1.5 a week out,
//      ×1.2 a month out. Days studied because of rule 1 also pay back, so a subject
//      doesn't get extra turns just after its exam-eve.
// The plan only depends on the series and its exams, so it stays the same from one
// day to the next unless they change.

import { addDays, daysBetween } from './dates.js';

export const PRIORITIES = [
  { id: 'less', label: 'Less', weight: 0.5 },
  { id: 'normal', label: 'Normal', weight: 1 },
  { id: 'extra', label: 'Extra', weight: 2 },
];
const WEIGHT = Object.fromEntries(PRIORITIES.map((p) => [p.id, p.weight]));

export const DEFAULTS = { perDay: 2, minutes: 60 };

const byDate = (a, b) => a.date.localeCompare(b.date) || (a.time || '').localeCompare(b.time || '');

/** The exams in a series, in date order. */
export function seriesExams(series, exams) {
  const out = new Set(series.excluded || []);
  return exams.filter((e) => e.date >= series.from && e.date <= series.to && !out.has(e.id)).sort(byDate);
}

/** Exams in the series' dates that were taken out of it. */
export function excludedExams(series, exams) {
  const out = new Set(series.excluded || []);
  return exams.filter((e) => e.date >= series.from && e.date <= series.to && out.has(e.id)).sort(byDate);
}

/** The subjects a list of exams covers: [{ key, subjectId, exams }] in order of their first exam. */
export function examSubjects(exams) {
  const groups = new Map();
  for (const e of [...exams].sort(byDate)) {
    const key = e.subjectId ? `s:${e.subjectId}` : `x:${e.id}`;
    if (!groups.has(key)) groups.set(key, { key, subjectId: e.subjectId || null, exams: [] });
    groups.get(key).exams.push(e);
  }
  return [...groups.values()];
}

export const priorityOf = (series, examId) => (WEIGHT[series.priority?.[examId]] ? series.priority[examId] : 'normal');

/**
 * The plan: { subjects, days: [{ date, items: [{ key, subjectId, exam, eve }] }], counts: { key: days } }.
 * `exam` is the subject's next exam after that day; `eve` means that exam is the next day.
 */
export function buildPlan(series, allExams) {
  const exams = seriesExams(series, allExams);
  const subjects = examSubjects(exams);
  const days = [];
  const counts = Object.fromEntries(subjects.map((s) => [s.key, 0]));
  if (!subjects.length) return { subjects, days, counts };

  const perDay = Math.max(1, Math.round(Number(series.perDay) || DEFAULTS.perDay));
  const last = exams[exams.length - 1].date;
  const credit = Object.fromEntries(subjects.map((s) => [s.key, 0]));
  const rank = new Map(subjects.map((s, i) => [s.key, i]));

  for (let d = series.start || series.from; d < last; d = addDays(d, 1)) {
    const tomorrow = addDays(d, 1);
    // subjects with an exam still to come, with their next one
    const active = [];
    for (const s of subjects) {
      const next = s.exams.find((e) => e.date > d);
      if (!next) continue;
      const away = daysBetween(d, next.date); // 1 or more
      const weight = WEIGHT[priorityOf(series, next.id)] * (1 + 7 / (away + 6));
      active.push({ s, next, weight, eve: next.date === tomorrow });
    }
    const total = active.reduce((n, a) => n + a.weight, 0);
    const forced = active.filter((a) => a.eve);
    const slots = Math.min(active.length, Math.max(perDay, forced.length));
    const picked = [];
    for (let k = 0; k < slots; k++) {
      for (const a of active) credit[a.s.key] += a.weight;
      const pool = forced.find((a) => !picked.includes(a)) ? forced : active;
      let best = null;
      for (const a of pool) {
        if (picked.includes(a)) continue;
        if (!best || credit[a.s.key] > credit[best.s.key] + 1e-9 || (Math.abs(credit[a.s.key] - credit[best.s.key]) <= 1e-9 && (a.next.date < best.next.date || (a.next.date === best.next.date && rank.get(a.s.key) < rank.get(best.s.key))))) best = a;
      }
      credit[best.s.key] -= total;
      picked.push(best);
    }
    picked.sort((a, b) => Number(b.eve) - Number(a.eve) || a.next.date.localeCompare(b.next.date) || rank.get(a.s.key) - rank.get(b.s.key));
    for (const a of picked) counts[a.s.key]++;
    days.push({ date: d, items: picked.map((a) => ({ key: a.s.key, subjectId: a.s.subjectId, exam: a.next, eve: a.eve })) });
  }
  return { subjects, days, counts };
}

/** The series whose plan covers a day (from its start to the day before its last exam). */
export function seriesOn(seriesList, allExams, day) {
  return seriesList.filter((s) => {
    const ex = seriesExams(s, allExams);
    return ex.length && day >= (s.start || s.from) && day < ex[ex.length - 1].date;
  });
}
