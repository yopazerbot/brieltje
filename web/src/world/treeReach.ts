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
