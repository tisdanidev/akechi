// Calendar dates as local "YYYY-MM-DD" keys. Pure, tested.

const pad = (n) => String(n).padStart(2, '0');

/** Local date key for a timestamp or Date. */
export function dayKey(t = Date.now()) {
  const d = new Date(t);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Local midnight of a date key, as a Date. */
export function fromKey(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(key, n) {
  const d = fromKey(key);
  d.setDate(d.getDate() + n);
  return dayKey(d);
}

/** Whole days from a to b (b later = positive). DST-safe. */
export function daysBetween(a, b) {
  const [ay, am, ad] = a.split('-').map(Number);
  const [by, bm, bd] = b.split('-').map(Number);
  return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86_400_000);
}

/** The weeks of a month as rows of 7 date keys, Monday first, padded with days of the
 *  neighbouring months. `month` is "YYYY-MM". */
export function monthGrid(month) {
  const first = fromKey(month + '-01');
  const offset = (first.getDay() + 6) % 7; // Monday = 0
  let key = addDays(month + '-01', -offset);
  const weeks = [];
  do {
    const week = [];
    for (let i = 0; i < 7; i++) {
      week.push(key);
      key = addDays(key, 1);
    }
    weeks.push(week);
  } while (key.slice(0, 7) === month);
  return weeks;
}

export function shiftMonth(month, n) {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export const weekday = (key) => WEEKDAYS[fromKey(key).getDay()];
export const monthName = (month) => `${MONTHS[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`;
/** "Sat 12 Dec" */
export function shortDate(key) {
  const d = fromKey(key);
  return `${WEEKDAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()].slice(0, 3)}`;
}

/** "today", "tomorrow", "in 5 days", "3 days ago" */
export function relDays(from, to) {
  const n = daysBetween(from, to);
  if (n === 0) return 'today';
  if (n === 1) return 'tomorrow';
  if (n === -1) return 'yesterday';
  return n > 0 ? `in ${n} days` : `${-n} days ago`;
}

/** 95 -> "1 h 35 min", 40 -> "40 min" */
export function minutes(n) {
  n = Math.round(n);
  if (n < 60) return `${n} min`;
  const h = Math.floor(n / 60);
  const m = n % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

/** 754 seconds -> "12:34", 3754 -> "1:02:34" */
export function clock(sec) {
  sec = Math.max(0, Math.ceil(sec));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

/** The date keys a summary period covers, inclusive: the day itself, its Monday-first
 *  week, its calendar month, or everything (`from`/`to` null) for 'all'. */
export function periodRange(range, at) {
  if (range === 'day') return { from: at, to: at };
  if (range === 'week') {
    const from = addDays(at, -((fromKey(at).getDay() + 6) % 7));
    return { from, to: addDays(from, 6) };
  }
  if (range === 'month') {
    const month = at.slice(0, 7);
    return { from: month + '-01', to: addDays(shiftMonth(month, 1) + '-01', -1) };
  }
  return { from: null, to: null };
}

/** `at` moved by n periods (days, weeks or months). */
export function shiftPeriod(range, at, n) {
  if (range === 'day') return addDays(at, n);
  if (range === 'week') return addDays(at, 7 * n);
  if (range === 'month') return shiftMonth(at.slice(0, 7), n) + '-01';
  return at;
}
