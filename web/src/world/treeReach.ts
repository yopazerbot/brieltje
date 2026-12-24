/**
 * Which copies of a shape are drawn in full: each by its own distance from the eye, not by the tile it stands in
 * (world/tiles.ts Piece `lod`). By tile, everything in the 200 m square round you and in those whose edge you were near
 * was drawn leaf by leaf, trees at the far end of the next square too: 9 million triangles a frame at home, which a
 * fast graphics card hides and a laptop's built-in one doesn't.
 */

/** Metres: how far the full trees, shrubs and hedges reach. Never beyond what tiles.ts TREES makes sure is there (60 m and a tile's margin). */
export const FULL = 70;
/** Metres the eye moves before they are divided again. */
export const STEP = 4;

/**
 * Copy the matrices `from` to `to` of `source` that lie within `reach` metres of (x, z) on the map, or with `far` those
 * that don't, into `out` from matrix `at` on. Returns how many there are now in `out`.
 */
export function divide(source: Float32Array, from: number, to: number, x: number, z: number, reach: number, far: boolean, out: Float32Array, at: number): number {
  const r2 = reach * reach;
  for (let k = from; k < to; k++) {
    const dx = source[k * 16 + 12] - x;
    const dz = source[k * 16 + 14] - z;
    if (dx * dx + dz * dz < r2 === far) continue;
    const o = at * 16;
    for (let i = 0, s = k * 16; i < 16; i++) out[o + i] = source[s + i];
    at++;
  }
  return at;
}

/** A number for which of them lie within reach: the same one, nothing to copy or send to the graphics chip again. */
export function within(source: Float32Array, from: number, to: number, x: number, z: number, reach: number): number {
  const r2 = reach * reach;
  let h = 17;
  for (let k = from; k < to; k++) {
    const dx = source[k * 16 + 12] - x;
    const dz = source[k * 16 + 14] - z;
    if (dx * dx + dz * dz < r2) h = (Math.imul(h, 31) + k + 1) | 0;
  }
  return h;
}

/**
 * What a view takes in on the map: a wedge from (x, z) along (dx, dz), `half` the angle to each side. A tree behind you
 * isn't drawn, but the graphics chip worked through all its leaves to find that out: of the copies the scene's own
 * drawing takes only those in the wedge (world/tiles.ts look). The sun's shadows, what glass mirrors and what a bullet
 * can hit keep them all.
 */
export interface Wedge { x: number; z: number; dx: number; dz: number; half: number }

/** Metres round a copy's foot that its leaves may reach, a tall tree's crown leaning towards you with some to spare. */
export const ROOM = 18;
/** How much wider than the view the wedge is made (radians), so a small turn needs no new one. */
export const SPARE = 0.25;
/** Metres you may walk in a wedge before the next. */
const WALK = 4;

/**
 * The wedge a camera sees: its matrix in the world and its projection, both as three stores them. Looking up or down
 * widens it, to all round once straight up or down is in the picture; the same up as down, so a mirror in the ground
 * under the eye sees the same.
 */
export function wedgeOf(world: ArrayLike<number>, projection: ArrayLike<number>): Wedge {
  const [fx, fy, fz] = [-world[8], -world[9], -world[10]];
  const flat = Math.hypot(fx, fz);
  const across = 1 / Math.abs(projection[0]);
  const up = 1 / Math.abs(projection[5]);
  const ahead = flat - up * Math.abs(fy); // how far out over the map the view's nearest corner lies
  const seen = { x: world[12], z: world[14], dx: flat ? fx / flat : 0, dz: flat ? fz / flat : -1 };
  return { ...seen, half: ahead > 1e-3 ? Math.atan2(across, ahead) : Math.PI };
}

/** The wedge to pick by for a view: a little wider, and with no picking left where it would be about all round. */
export function widen(w: Wedge): Wedge {
  const half = w.half + SPARE;
  return { ...w, half: half < 1.5 ? half : Math.PI };
}

/** Whether what was picked for `had` still holds all that `now` sees. */
export function holds(had: Wedge, now: Wedge): boolean {
  if (had.half === Math.PI) return now.half + SPARE >= 1.5; // all of them: until there is something to leave out again
  if (Math.hypot(now.x - had.x, now.z - had.z) > WALK) return false;
  const turned = Math.acos(Math.max(-1, Math.min(1, now.dx * had.dx + now.dz * had.dz)));
  return turned + now.half <= had.half;
}

/** Put the copies in the wedge first, in place; returns how many they are. */
export function seenFirst(at: Float32Array, count: number, w: Wedge): number {
  if (w.half === Math.PI) return count;
  // The wedge drawn back, so that its sides pass ROOM (and what you may walk) outside the view's own.
  const back = (ROOM + WALK) / Math.sin(w.half);
  const ax = w.x - w.dx * back;
  const az = w.z - w.dz * back;
  const cos = Math.cos(w.half);
  const seen = (k: number): boolean => {
    const x = at[k * 16 + 12] - ax;
    const z = at[k * 16 + 14] - az;
    return x * w.dx + z * w.dz >= Math.hypot(x, z) * cos;
  };
  let a = 0;
  let b = count - 1;
  for (;;) {
    while (a <= b && seen(a)) a++;
    while (a <= b && !seen(b)) b--;
    if (a >= b) return a;
    for (let i = 0, p = a * 16, q = b * 16; i < 16; i++, p++, q++) {
      const was = at[p];
      at[p] = at[q];
      at[q] = was;
    }
    a++;
    b--;
  }
}
