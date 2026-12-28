/**
 * Which trees are drawn in full: by the distance of the square they stand on (world/copySquares.ts), not of the tile
 * (world/tiles.ts Piece `lod`). By tile, everything in the 200 m square round you and in those whose edge you were near
 * was drawn leaf by leaf, trees at the far end of the next square too: 9 million triangles a frame at home, which a
 * fast graphics card hides and a laptop's built-in one doesn't.
 */

/** Metres: how far the full trees, shrubs and hedges reach. Never beyond what tiles.ts TREES makes sure is there (60 m and a tile's margin). */
export const FULL = 70;
/** Metres the eye moves before they are divided again. */
export const STEP = 4;

/**
 * What a view takes in on the map: a wedge from (x, z) along (dx, dz), `half` the angle to each side. A tree behind you
 * isn't drawn, but the graphics chip worked through all its leaves to find that out: of the copies the scene's own
 * drawing takes only those on the squares in the wedge (world/tiles.ts look). What a bullet can hit are all of them.
 */
export interface Wedge { x: number; z: number; dx: number; dz: number; half: number }

/** How much wider than the view the wedge is made (radians), so a small turn needs no new one; and at the least, looking down steeply. */
export const SPARE = 0.25;
const LEAST = 0.1;
/** The widest to each side (radians) that is worth picking by: beyond it there is next to nothing behind you to leave out. */
const WIDE = 1.5;
/** Metres you may walk in a wedge before the next. */
export const WALK = 4;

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
  return { ...w, half: w.half + LEAST < WIDE ? Math.min(WIDE, w.half + SPARE) : Math.PI };
}

/** Whether what was picked for `had` still holds all that `now` sees. */
export function holds(had: Wedge, now: Wedge): boolean {
  if (had.half === Math.PI) return now.half + LEAST >= WIDE; // all of them: until there is something to leave out again
  if (Math.hypot(now.x - had.x, now.z - had.z) > WALK) return false;
  const turned = Math.acos(Math.max(-1, Math.min(1, now.dx * had.dx + now.dz * had.dz)));
  return turned + now.half <= had.half;
}
