/**
 * The time of year as Belgium keeps it, for the November and December decorations (Yoshi): Sint-Maarten on the
 * church square in the week up to his feast day, Sinterklaas from his arrival until his, the Christmas lights and the
 * tree from Advent until Epiphany.
 *
 * - Sint-Maarten (world/sintmaarten.ts), the children's gift-bringer round Aalst (Lede included), who comes in the
 *   night of 10 to 11 November: from 4 November up to and with the 11th. His evenings (`sintMaartenEve`) are 4 up to
 *   and with 10 November: lanterns after dark, a carrot and some hay for his horse by a few front doors. On the 11th
 *   the horse has had them; on the 12th he is gone (Sinterklaas arrives on the 12th at the earliest, so they never
 *   meet).
 * - Sinterklaas (world/sinterklaas.ts): from the first Saturday after 11 November (Sint-Maarten), the usual day of
 *   his arrival, up to and with 6 December; on the 7th he is gone.
 * - Christmas (world/christmas.ts): from the first Sunday of Advent (the fourth Sunday before Christmas, between
 *   27 November and 3 December) up to and with 6 January (Epiphany, Driekoningen).
 * - Santa, de Kerstman (world/santa.ts): from 7 December, the day after Sinterklaas has gone, up to and with
 *   6 January. So the two are never on the square together.
 *
 * The day is the one in Brussels (Europe/Brussels), wherever the player is, so everyone sees the same thing on the
 * same day. Local and for show: nothing is sent or stored. The dev build can pretend another day
 * (briel.season.fake('2026-12-01'), main.ts); the game itself has no way to change it.
 * No graphics in here, so tests run it as is (season.test.mjs).
 */

export interface Season {
  sintMaarten: boolean;
  sintMaartenEve: boolean;
  sinterklaas: boolean;
  christmas: boolean;
  santa: boolean;
}

/** A calendar day: month 1 to 12. */
export interface Day {
  y: number;
  m: number;
  d: number;
}

/** Day of the week of a calendar day: 0 Sunday to 6 Saturday. */
function weekday(y: number, m: number, d: number): number {
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** The days of November Sint-Maarten is on the square: a week before his feast up to and with it (11 November). */
export const SINT_MAARTEN = { from: 4, feast: 11 };

/** The day in November Sinterklaas arrives: the first Saturday after 11 November. */
export function sinterklaasArrives(y: number): number {
  return 11 + ((6 - weekday(y, 11, 11) + 7) % 7 || 7);
}

/** The first Sunday of Advent, as [month, day]: four Sundays before Christmas. */
export function firstAdvent(y: number): [number, number] {
  const sunday = 24 - weekday(y, 12, 24); // the last Sunday before Christmas (24 December when it is one)
  const d = sunday - 21;
  return d >= 1 ? [12, d] : [11, d + 30];
}

/** What is on for a calendar day. */
export function seasonOn({ y, m, d }: Day): Season {
  const [am, ad] = firstAdvent(y);
  return {
    sintMaarten: m === 11 && d >= SINT_MAARTEN.from && d <= SINT_MAARTEN.feast,
    sintMaartenEve: m === 11 && d >= SINT_MAARTEN.from && d < SINT_MAARTEN.feast,
    sinterklaas: (m === 11 && d >= sinterklaasArrives(y)) || (m === 12 && d <= 6),
    christmas: (m === 1 && d <= 6) || (m === 12 && (am === 11 || d >= ad)) || (m === 11 && am === 11 && d >= ad),
    santa: (m === 12 && d >= 7) || (m === 1 && d <= 6),
  };
}

/** The calendar day in Brussels at this moment (the browser's own day if it doesn't know the time zone). */
export function brusselsDay(now: Date): Day {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Brussels', year: 'numeric', month: 'numeric', day: 'numeric' }).formatToParts(now);
    const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
    const day = { y: get('year'), m: get('month'), d: get('day') };
    if (Number.isInteger(day.y) && Number.isInteger(day.m) && Number.isInteger(day.d)) return day;
  } catch {
    // no time zone data: the browser's own day below
  }
  return { y: now.getFullYear(), m: now.getMonth() + 1, d: now.getDate() };
}

/** Read 'YYYY-MM-DD' (or a longer ISO date, the rest ignored); null when it isn't one. */
export function parseDay(text: string): Day | null {
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(text.trim());
  if (!m) return null;
  const day = { y: Number(m[1]), m: Number(m[2]), d: Number(m[3]) };
  return day.m >= 1 && day.m <= 12 && day.d >= 1 && day.d <= 31 ? day : null;
}

let fake: Day | null = null;
let cached: { at: number; season: Season } | null = null;

/** Development only (main.ts briel.season): pretend it is this day ('2026-12-01'), or null for today again. */
export function fakeDay(text: string | null): Season {
  fake = text === null ? null : parseDay(text);
  cached = null;
  return seasonNow();
}

/** The calendar day now: Brussels', or the one the dev build pretends (world/santa.ts picks his words by it). */
export function dayNow(): Day {
  return fake ?? brusselsDay(new Date());
}

/** What is on now; worked out again once a minute (the day can turn while playing). */
export function seasonNow(): Season {
  const t = Date.now();
  if (!cached || t - cached.at > 60_000 || t < cached.at) cached = { at: t, season: seasonOn(fake ?? brusselsDay(new Date(t))) };
  return cached.season;
}

/**
 * The trees and the grass through the year, as they go round Lede (Yoshi, 3 Dec 2026: "Do it all", the trees and grass
 * following the calendar): each a number from 0 to 1, read by the leaf and grass shaders (main.ts applyLeafYear).
 * - `turn`: how far the broad-leaved crowns have turned (world/wind.ts autumn): from the third week of September to the
 *   end of October, and the leaves that hang on through the winter stay brown; the new leaves in April are green.
 * - `late`: the browning on top of that by the end of November (world/leafCards.ts), from 20 October to 25 November.
 * - `bare`: how many leaves have fallen (world/leafCards.ts): the first from about 10 October, three in five by 20
 *   November, all but a few (the oaks' brown ones) by 5 December; bare until mid-April, in full leaf again early in May.
 * - `dull`: the grass's winter (main.ts): from November it loses its summer green, darker and greyer from mid-December
 *   to the end of February, green again by mid-April.
 * Straight lines between those days: no year is the same, and a day either way doesn't show.
 */
export interface LeafYear {
  turn: number;
  late: number;
  bare: number;
  dull: number;
}

/** The day of the year as a number from 0 (1 January) on, ignoring leap days (a day either way doesn't show). */
function yearDay({ m, d }: Day): number {
  const starts = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];
  return starts[m - 1] + d - 1;
}

/** A value along points [year day, value] through the year (the last runs on into the first). */
function along(points: [number, number][], t: number): number {
  for (let i = 0; i < points.length; i++) {
    const [t0, v0] = points[i];
    const [t1, v1] = points[(i + 1) % points.length];
    const span = (t1 - t0 + 365) % 365 || 365;
    const into = (t - t0 + 365) % 365;
    if (into <= span) return v0 + (v1 - v0) * (into / span);
  }
  return points[0][1];
}

const at = (m: number, d: number): number => yearDay({ y: 0, m, d });

export function leafYear(day: Day): LeafYear {
  const t = yearDay(day);
  return {
    turn: along([[at(4, 1), 1], [at(4, 15), 0], [at(9, 20), 0], [at(10, 31), 1]], t),
    late: along([[at(4, 1), 1], [at(4, 15), 0], [at(10, 20), 0], [at(11, 25), 1]], t),
    bare: along([[at(4, 15), 1], [at(5, 5), 0], [at(10, 10), 0], [at(11, 20), 0.62], [at(12, 5), 1]], t),
    dull: along([[at(2, 28), 1], [at(4, 15), 0], [at(11, 1), 0], [at(12, 15), 1]], t),
  };
}
