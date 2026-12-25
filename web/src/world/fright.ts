/**
 * What a bang does to the people about (world/villagers.ts `alarm`): a shot, an explosion, a bullet striking near them.
 *
 * As a big game stages it: nobody reacts at once or alike. The sound takes its time to get there, and each person takes
 * a moment of their own. Near by, most run off, away from it, and some duck where they stand with their hands over their
 * head; further off they stop and look towards it. Those who run stop some way off and look back. Once it has been quiet
 * for a while they walk back to where the shared clock has them (shared/villagers.mjs).
 *
 * Only for show, on each page by itself: the server goes on judging a hit by the shared clock. Nobody runs far from their
 * place, so its rules hold for them. A child runs along with whoever it walks with, and one by itself only looks up; on
 * the school grounds nobody runs or ducks.
 *
 * Only sums here: no scene, so it can be tested by itself (fright.test.mjs).
 */

/** Metres within which each gun, an explosion (`blast`) and a bullet's impact make people run or duck. */
export const FRIGHT_M: Readonly<Record<string, number>> = {
  pistol: 32, rifle: 42, shotgun: 45, sniper: 55, launcher: 22, bazooka: 40, laser: 14, blast: 65, impact: 9,
};
/** They stop and look up to this many times as far. An impact is too soft for that. */
export const LOOK_K = 1.8;
/** How far one runs from its place at most (m): then it turns round and looks. */
export const STRAY_M = 24;
/** Speed of sound (m/s). */
const SOUND = 340;

export type Way = 'run' | 'duck' | 'look';
export interface Fright {
  way: Way;
  /** Where the bang was */
  x: number;
  z: number;
  /** On the villagers' clock (s): from when it shows, until when it lasts */
  at: number;
  until: number;
  /** Which way it runs (a unit vector) */
  dx: number;
  dz: number;
  /** How fast it runs (m/s) */
  pace: number;
  /** How long it has got nowhere (s), against a wall */
  stuck: number;
  /** How long it has run freely since it last turned off (s) */
  free: number;
  /** How often it has had to turn off, and whether it may duck when there is no way out */
  turns: number;
  /** Which way round it turns: 1 or -1 once it has turned off, so it feels its way along a wall instead of back and forth */
  sense: number;
  ducks: boolean;
  /** A kerb too high or a drop right ahead, and when to look again (the villagers' own look-up) */
  shut: boolean;
  look: number;
  /** Still getting up from a seat (s) */
  up: number;
}
export interface Hearer {
  /** Its number, or its leader's: those who walk together do the same */
  id: number;
  x: number;
  z: number;
  /** What it can do: a rider rides on, one who may only look, one who may not duck (sitting, with a child or a dog), one who only ducks (behind a counter) */
  can: 'all' | 'run' | 'look' | 'duck';
  /** How fast it can run (m/s) */
  pace: number;
}

/** 0..1, always the same for a number and a use of it. */
export function lot(id: number, use: number): number {
  let h = Math.imul(id + 1, 0x9e3779b1) ^ Math.imul(use + 1, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

/** The way off from the bang, up to 30 degrees to one side: people spread out. */
function off(h: Hearer, x: number, z: number): [number, number] {
  let dx = h.x - x;
  let dz = h.z - z;
  const L = Math.hypot(dx, dz);
  const turn = L < 0.3 ? lot(h.id, 3) * Math.PI * 2 : (lot(h.id, 3) - 0.5) * (Math.PI / 3);
  if (L < 0.3) [dx, dz] = [1, 0];
  else [dx, dz] = [dx / L, dz / L];
  const c = Math.cos(turn);
  const s = Math.sin(turn);
  return [dx * c - dz * s, dx * s + dz * c];
}

/** What a bang of kind `what` at (x, z) does to one person who was `was` (null: at ease), at `now` on their clock. */
export function hear(h: Hearer, was: Fright | null, what: string, x: number, z: number, now: number): Fright | null {
  const near = FRIGHT_M[what] ?? 0;
  const d = Math.hypot(h.x - x, h.z - z);
  const close = d <= near && h.can !== 'look';
  if (!close && (what === 'impact' || d > near * LOOK_K)) return was;
  const quiet = 5 + 5 * lot(h.id, 1); // how long it stays so after the last bang
  if (was && was.way !== 'look') {
    if (!close) return was;
    // Again: it goes on for longer. Running towards the new one, it turns; ducking for a while, it makes a run for it.
    was.until = Math.max(was.until, now + quiet);
    if (was.way === 'duck' && h.can !== 'duck' && now - was.at > 4 + 3 * lot(h.id, 4)) was.way = 'run';
    const L = d || 1;
    if (was.way === 'run' && was.dx * ((x - h.x) / L) + was.dz * ((z - h.z) / L) > 0.2) [was.dx, was.dz] = off(h, x, z);
    was.x = x;
    was.z = z;
    return was;
  }
  // Already looking up: it is quicker off the mark.
  const at = now + d / SOUND + (was ? 0.08 : 0.16) + (was ? 0.2 : 0.45) * lot(h.id, 2);
  if (!close) {
    if (was) {
      was.until = Math.max(was.until, now + 2.5);
      return was;
    }
    return { way: 'look', x, z, at, until: at + 2 + 2 * lot(h.id, 1), dx: 0, dz: 0, pace: 0, stuck: 0, free: 0, turns: 0, sense: 0, ducks: false, shut: false, look: 0, up: 0 };
  }
  const [dx, dz] = off(h, x, z);
  const way: Way = h.can === 'duck' || (h.can === 'all' && lot(h.id, 5) < 0.35) ? 'duck' : 'run';
  return { way, x, z, at, until: at + quiet, dx, dz, pace: h.pace, stuck: 0, free: 0, turns: 0, sense: 0, ducks: h.can === 'all', shut: false, look: 0, up: 0 };
}

/** It ran `moved` of the `asked` metres in `dt`: held up for a quarter of a second, it turns off along what is in its
 * way (true), to the side that leads away from the bang. Cornered, it ducks, or stands and looks. */
export function held(f: Fright, x: number, z: number, moved: number, asked: number, dt: number): boolean {
  if (moved > asked * 0.45) {
    f.stuck = 0;
    f.free += dt;
    if (f.free > 1) f.turns = f.sense = 0; // clear of it
    return false;
  }
  f.stuck += dt;
  if (f.stuck < 0.25) return false;
  f.stuck = 0;
  f.free = 0;
  if (++f.turns > 5) {
    f.way = f.ducks ? 'duck' : 'look';
    return true;
  }
  const c = Math.cos(1.2);
  const s = Math.sin(1.2);
  const left = [f.dx * c - f.dz * s, f.dx * s + f.dz * c];
  const right = [f.dx * c + f.dz * s, f.dz * c - f.dx * s];
  const away = (d: number[]) => d[0] * (x - f.x) + d[1] * (z - f.z);
  f.sense ||= away(left) > away(right) ? 1 : -1;
  [f.dx, f.dz] = f.sense > 0 ? left : right;
  return true;
}
