/**
 * What a player takes along from the Christmas market on the church square (Yoshi, 24 Dec 2026: "some fun but in-theme things
 * to include in the game for people to interact with"): where it is handed over, how much is in it, and how it travels to
 * the others. The server (server/treats.mjs) and the page (src/toys/treats.ts) share it. What there is to take, and at
 * which chalet: TREATS in marketPeople.mjs. No graphics.
 */
import { CHALETS } from './christmasMarket.mjs';
import { TREATS } from './marketPeople.mjs';

/** Before a counter: from and to this far out of its front, and this far along it either way from its middle (m). */
const OUT = [0.1, 1.45];
const ALONG = 1.15;

/** Where (x, z) is before chalet `i`: m along its front from its middle, and out of it. */
export function beforeStall(i, x, z) {
  const c = CHALETS[i], dx = x - c.x, dz = z - c.z, s = Math.sin(c.face), k = Math.cos(c.face);
  return [dx * k - dz * s, dx * s + dz * k];
}

/** Whether (x, z) is at the counter of chalet `i`, `room` m more on every side. */
export function atCounter(i, x, z, room = 0) {
  if (!CHALETS[i]) return false;
  const [along, out] = beforeStall(i, x, z);
  return out > OUT[0] - room && out < OUT[1] + room && Math.abs(along) < ALONG + room;
}

/** The chalet at whose counter (x, z) is; -1: none. */
export function counterAt(x, z, room = 0) {
  return CHALETS.findIndex((_, i) => atCounter(i, x, z, room));
}

/** What is held as it travels to the others: which of TREATS, and how many sips or bites are left in it. 0: nothing. */
export const treatCode = (h) => (h ? h.item + 8 * h.left : 0);

/** The same read back, whatever comes in: { item, left }, or null for nothing and for anything there isn't. */
export function readTreat(v) {
  if (!Number.isInteger(v) || v < 1 || v > 63) return null;
  const item = v & 7, left = v >> 3;
  return TREATS[item] && left <= TREATS[item].n ? { item, left } : null;
}
