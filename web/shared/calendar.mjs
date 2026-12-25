/**
 * The Belgian calendar the page's seasons (src/world/season.ts) and the server go by: which day it is in Brussels, when
 * Advent begins, and the days the Christmas market stands on the church square. No graphics, no other imports.
 */

/** Day of the week of a calendar day: 0 Sunday to 6 Saturday. */
export function weekday(y, m, d) {
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** The first Sunday of Advent, as [month, day]: four Sundays before Christmas. */
export function firstAdvent(y) {
  const sunday = 24 - weekday(y, 12, 24); // the last Sunday before Christmas (24 December when it is one)
  const d = sunday - 21;
  return d >= 1 ? [12, d] : [11, d + 30];
}

/** The calendar day in Brussels at this moment (the machine's own day if it doesn't know the time zone). */
export function brusselsDay(now) {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Brussels', year: 'numeric', month: 'numeric', day: 'numeric' }).formatToParts(now);
    const get = (type) => Number(parts.find((p) => p.type === type)?.value);
    const day = { y: get('year'), m: get('month'), d: get('day') };
    if (Number.isInteger(day.y) && Number.isInteger(day.m) && Number.isInteger(day.d)) return day;
  } catch {
    // no time zone data: the machine's own day below
  }
  return { y: now.getFullYear(), m: now.getMonth() + 1, d: now.getDate() };
}

/** The Christmas market's last day, in January (Yoshi, 25 Dec 2026). The tree and the lights stay two days longer. */
export const MARKET_UNTIL = 4;

/** Whether the Christmas market stands on a calendar day: from the first Sunday of Advent up to and with 4 January. */
export function marketOn({ y, m, d }) {
  if (m === 1) return d <= MARKET_UNTIL;
  const [am, ad] = firstAdvent(y);
  return m > am || (m === am && d >= ad);
}

let known = { minute: NaN, on: false };
/** The same for a moment (ms since 1970), worked out once a minute: the server asks for every step of an officer. */
export function marketAt(ms) {
  const minute = Math.floor(ms / 60_000);
  if (minute !== known.minute) known = { minute, on: marketOn(brusselsDay(new Date(ms))) };
  return known.on;
}
