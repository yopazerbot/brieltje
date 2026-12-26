/**
 * How much of the world the minimap shows (ui/minimap.ts), in px of its circle for a metre: close enough to tell the
 * rooms apart indoors, the streets round you outside, and more of the way ahead the faster you go or the higher you are,
 * as the radar of an open-world game does.
 */

/** North in the game (x, z), a unit vector: up on the big map (ui/bigmap.ts toV). */
export const NORTH = { x: -0.665617623, z: 0.746292959 };

export const INDOORS = 7;
/** The least of it, in a hall or a church: a room that wide shows most of itself at once. */
const HALL = 4;
export const ON_FOOT = 2.7;
/** A car at speed, from FAST m/s on; running (RUN) changes nothing yet. */
const DRIVING = 1.35;
const RUN = 4.6;
const FAST = 16;
/** A helicopter or a parachute, from HIGH m over the ground on; a roof you climbed shows a little more than the street. */
const FLYING = 1.1;
const LOW = 5;
const HIGH = 45;

const share = (v: number, from: number, to: number) => Math.min(1, Math.max(0, (v - from) / (to - from)));

/** The scale in a building `long` m from end to end. */
export const roomScale = (long: number) => Math.min(INDOORS, Math.max(HALL, 180 / long));

/** How far its floor has come up over its plain outline on the ground (0 to 1): as the scale goes from the street's to the building's own (`room`). */
export function roomsShown(scale: number, room: number): number {
  return share(Math.log(scale / ON_FOOT) / Math.log(room / ON_FOOT), 0.1, 0.75);
}

/** The scale for where you are now: in a building (its own scale, else 0), how fast you go (m/s), how high over the ground you are (m). */
export function scaleFor(room: number, speed: number, height: number): number {
  if (room) return room;
  // In equal times, not in equal px: halving the scale looks as big a step from 4 to 2 as from 2 to 1.
  const byWay = ON_FOOT * (DRIVING / ON_FOOT) ** share(speed, RUN, FAST);
  const byHeight = ON_FOOT * (FLYING / ON_FOOT) ** share(height, LOW, HIGH);
  return Math.min(byWay, byHeight);
}

/**
 * The scale drawn, `dt` s further on its way to `to`. Out goes quickly, and so does the step into a room; back in from a
 * drive is slow, so a car that brakes for a corner doesn't pump the map.
 */
export function easeScale(from: number, to: number, dt: number): number {
  if (!(from > 0)) return to;
  const slow = to > from && to <= ON_FOOT ? 1.6 : 0.35; // s
  const next = from * (to / from) ** (1 - Math.exp(-dt / slow));
  return Math.abs(next / to - 1) < 0.003 ? to : next;
}

/** A picture of the ground kept round you: drawn at `res` px a metre, `half` m to each side, good for scales down to `least`. */
export interface Piece {
  res: number;
  half: number;
  least: number;
}
/** Close (rooms), the streets, and far (a drive, the air): the first one that shows enough is drawn. */
const PIECES = [
  { res: INDOORS, least: 5 },
  { res: ON_FOOT, least: 1.8 },
  { res: 1.6, least: FLYING },
];

/**
 * Which piece shows the ground at `scale` on a circle of `size` px. `last` is the one drawn now: it stays a little past
 * its own end, so a scale that hangs about there doesn't make it draw both by turns.
 */
export function pieceFor(scale: number, size: number, last: Piece | null): Piece {
  for (const p of PIECES) {
    const kept = last?.res === p.res;
    if (scale < p.least * (kept ? 0.94 : 1.02) && p !== PIECES[PIECES.length - 1]) continue;
    const seen = size / 2 / (p.least * 0.94); // m from you to the edge at its smallest scale
    return { ...p, half: seen + slackOf(seen) };
  }
  throw new Error('no piece'); // never: the last one takes any scale
}

/** How far you can go before a piece that shows `seen` m has to be drawn again (m). */
export const slackOf = (seen: number) => Math.max(12, seen * 0.4);
