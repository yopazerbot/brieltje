/**
 * Horror night (world/horror.ts), its numbers: which street lamp goes out when, how thick the fog is, how much power the
 * houses have left. Worked out from the wave alone, so every page of a game shows the same without a message for it.
 */

/** The share of the lamps round the place that are out once wave n is over; from the last one on: all of them. */
const OUT = [0, 0.15, 0.35, 0.55, 0.75, 0.9, 1];
/** They go one after another over a wave's first so many seconds. */
export const SPREAD_S = 45;
/** How far the fog closes in at wave 1, and how much more a wave, up to the most (world/weather.ts setMist: 1 is a fog wave's). */
const FOG = { first: 0.36, more: 0.05, most: 0.62 };

/** Without a torch of your own (a phone): never more of the lamps out, nor thicker fog, than one can still play in. */
const TORCHLESS = { out: 0.5, fog: 0.4 };

/** How many of the lamps are out, 0 to 1: `wave` the one being fought (or just over: `s` Infinity), `s` how long it has been on. */
export function shareOut(wave: number, s: number, torch = true): number {
  const w = Math.max(0, Math.floor(wave) || 0);
  const at = (n: number) => OUT[Math.min(OUT.length - 1, Math.max(0, n))];
  const p = w ? at(w - 1) + (at(w) - at(w - 1)) * Math.min(1, Math.max(0, s) / SPREAD_S) : 0;
  return torch ? p : Math.min(p, TORCHLESS.out);
}

/** A number from where a lamp stands, 0 to 1 (never 1): the same on every page. */
function lampNumber(x: number, z: number): number {
  let h = (Math.round(x * 10) * 73856093) ^ (Math.round(z * 10) * 19349663);
  h = Math.imul(h ^ (h >>> 15), 2246822519);
  h = Math.imul(h ^ (h >>> 13), 3266489917);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/**
 * The lamps within `r` m of (x, z) in the order they go out, from no side in particular and the same on every page: each
 * with its place in `lamps` (`i`) and its turn (`n`, 0 to 1): it is out once the share is over that. Evenly spread, so
 * every wave takes some, with ten lamps round the place or fifty.
 */
export function turns<L extends { x: number; y: number; z: number }>(lamps: readonly L[], x: number, z: number, r: number): { i: number; n: number; x: number; y: number; z: number }[] {
  return lamps
    .map((l, i) => ({ i, n: lampNumber(l.x, l.z), x: l.x, y: l.y, z: l.z }))
    .filter((l) => Math.hypot(l.x - x, l.z - z) < r)
    .sort((a, b) => a.n - b.n || a.x - b.x)
    .map((l, k, all) => ({ ...l, n: (k + 0.5) / all.length }));
}

/** The fog in and before wave `wave`. */
export function fogOf(wave: number, torch = true): number {
  const f = Math.min(FOG.most, FOG.first + FOG.more * Math.max(0, (Math.floor(wave) || 0) - 1));
  return torch ? f : Math.min(f, TORCHLESS.fog);
}

/** The power left for the houses' windows and the church's floodlights, 1 to 0, with `share` of the lamps out: the last to go. */
export function powerOf(share: number): number {
  const k = Math.min(1, Math.max(0, (share - 0.35) / 0.65));
  return 1 - k * k * (3 - 2 * k);
}
