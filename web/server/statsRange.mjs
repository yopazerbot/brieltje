// The periods of the admin overview (server/stats.mjs, web/public/admin/): a preset or a range the admin picks, as
// Belgian dates (YYYY-MM-DD), the period it is compared with, and the buckets of its chart. Pure date math on the
// calendar, never on a clock: a 23 or 25 hour day (the clock change) can't skip or repeat a date.

/** The longest range the overview answers: five years and a day for a leap year. */
export const MAX_DAYS = 1827;
/** A chart shows at most this many bars per day; a longer range gets a bar per week, then per month. */
const DAY_BARS = 92;
const WEEK_BARS = 400; // days: up to about 57 weeks, then months
/** A period shorter than this is drawn inside this many days, the period's own days lit. */
const MIN_WINDOW = 30;

export const PRESETS = ['today', 'yesterday', 'd7', 'd14', 'd30', 'month', 'lastMonth', 'quarter', 'lastQuarter', 'year', 'all'];

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
const utc = (d) => {
  const [, y, m, n] = DAY.exec(d).map(Number);
  return Date.UTC(y, m - 1, n);
};
const iso = (ms) => new Date(ms).toISOString().slice(0, 10);

/** A real calendar date written YYYY-MM-DD (not 2026-02-30, not 2026-13-01), from the year 2000 to 9999. */
export function isDay(s) {
  if (typeof s !== 'string') return false;
  const m = DAY.exec(s);
  if (!m || Number(m[1]) < 2000) return false;
  return iso(utc(s)) === s;
}
/** The date `n` days from `d`. */
export const plus = (d, n) => iso(utc(d) + n * 86400_000);
/** Days from `a` to `b`, both counted: 1 for one day. */
export const span = (a, b) => Math.round((utc(b) - utc(a)) / 86400_000) + 1;
const ymd = (d) => d.split('-').map(Number);
const make = (y, m, n) => iso(Date.UTC(y, m - 1, n));
/** The last day of month `m` (1 to 12) of year `y`. */
const lastOf = (y, m) => make(y, m + 1, 0);
const quarterStart = (y, m) => make(y, Math.floor((m - 1) / 3) * 3 + 1, 1);
/** The Monday of the week of `d` (weeks start on Monday, as in Belgium). */
export const mondayOf = (d) => plus(d, -((new Date(utc(d)).getUTCDay() + 6) % 7));
/** The start of the bucket that holds `d`: the day, its Monday, or the first of its month. */
export const bucketStart = (d, by) => (by === 'week' ? mondayOf(d) : by === 'month' ? `${d.slice(0, 7)}-01` : by === 'day' ? d : '');

/**
 * A preset's range on Belgian day `today`, with the period it is compared with (null: none). The rolling ones
 * (yesterday, 7, 14, 30 days) compare with as many days just before. The calendar ones compare with the
 * calendar period before: this month so far with last month as far (clipped to its length), last month with
 * the month before. Today compares with yesterday until the same time (`until`, the page adds the hours).
 * All time starts at `first`, the first counted day.
 */
export function presetRange(name, today, first) {
  const [y, m, d] = ymd(today);
  const rolling = (n, end = today) => {
    const from = plus(end, -(n - 1));
    return { from, to: end, prevFrom: plus(from, -n), prevTo: plus(from, -1) };
  };
  switch (name) {
    case 'today': return { from: today, to: today, prevFrom: plus(today, -1), prevTo: plus(today, -1), until: true };
    case 'yesterday': return rolling(1, plus(today, -1));
    case 'd7': return rolling(7);
    case 'd14': return rolling(14);
    case 'd30': return rolling(30);
    case 'month': {
      const from = make(y, m, 1);
      const prevFrom = make(y, m - 1, 1);
      const prevEnd = plus(from, -1);
      const to = plus(prevFrom, d - 1);
      return { from, to: today, prevFrom, prevTo: to < prevEnd ? to : prevEnd };
    }
    case 'lastMonth': {
      const from = make(y, m - 1, 1);
      return { from, to: lastOf(y, m - 1), prevFrom: make(y, m - 2, 1), prevTo: plus(from, -1) };
    }
    case 'quarter': {
      const from = quarterStart(y, m);
      const [qy, qm] = ymd(from);
      const prevFrom = make(qy, qm - 3, 1);
      const prevEnd = plus(from, -1);
      const to = plus(prevFrom, span(from, today) - 1);
      return { from, to: today, prevFrom, prevTo: to < prevEnd ? to : prevEnd };
    }
    case 'lastQuarter': {
      const cur = quarterStart(y, m);
      const [cy, cm] = ymd(cur);
      const from = make(cy, cm - 3, 1);
      return { from, to: plus(cur, -1), prevFrom: make(cy, cm - 6, 1), prevTo: plus(from, -1) };
    }
    case 'year': {
      // Last year until the same date; 29 February compares until 28 February.
      const sameDay = m === 2 && d === 29 ? make(y - 1, 2, 28) : make(y - 1, m, d);
      return { from: make(y, 1, 1), to: today, prevFrom: make(y - 1, 1, 1), prevTo: sameDay };
    }
    case 'all': {
      const from = isDay(first) && first <= today ? (span(first, today) > MAX_DAYS ? plus(today, -(MAX_DAYS - 1)) : first) : today;
      return { from, to: today, prevFrom: null, prevTo: null };
    }
    default: return null;
  }
}

/**
 * A range the admin typed: real dates, from before or on to, not after `today`, at most MAX_DAYS long. It is
 * compared with as many days just before. An error is a code the page turns into words.
 */
export function customRange(from, to, today) {
  if (!isDay(from) || !isDay(to)) return { error: 'badDate' };
  if (from > to) return { error: 'order' };
  if (to > today) return { error: 'future' };
  const n = span(from, to);
  if (n > MAX_DAYS) return { error: 'tooLong' };
  return { from, to, prevFrom: plus(from, -n), prevTo: plus(from, -1) };
}

/**
 * The chart of a period: a bar per day, per week or per month, so a long range keeps a readable number of bars.
 * A period shorter than 30 days is drawn in the 30 days that end with it, its own days lit (as the page did).
 * Buckets are clipped to the window: a week or month at an edge holds only the window's days.
 */
export function chartOf(from, to) {
  const n = span(from, to);
  const start = n < MIN_WINDOW ? plus(to, -(MIN_WINDOW - 1)) : from;
  const days = span(start, to);
  const by = days <= DAY_BARS ? 'day' : days <= WEEK_BARS ? 'week' : 'month';
  const buckets = [];
  for (let d = start; d <= to;) {
    const b = bucketStart(d, by);
    const next = by === 'day' ? plus(d, 1) : by === 'week' ? plus(b, 7) : make(ymd(b)[0], ymd(b)[1] + 1, 1);
    const end = plus(next, -1);
    buckets.push({ key: b, from: d, to: end < to ? end : to });
    d = next;
  }
  return { from: start, to, by, buckets };
}
