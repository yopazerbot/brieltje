/**
 * A square of ground without the rooms that stand on it, for what lies on the ground as a sheet of light (the street
 * lamps' pools: world/streetLights.ts). The sheet lights whatever is drawn at its height, so a lamp by a church shone on
 * the floor of its nave, through the wall (25 Dec 2026).
 */

/** Metres round a room's floor that belong to it: under its walls, and the sill between two rooms. */
const WALL = 0.2;

/** Whether (x, z) lies in the outline, or within WALL of it. */
function within(x: number, z: number, ring: readonly (readonly number[])[]): boolean {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, az] = ring[j];
    const [bx, bz] = ring[i];
    if (bz > z !== az > z && x < ((ax - bx) * (z - bz)) / (az - bz) + bx) hit = !hit;
    const [ex, ez] = [bx - ax, bz - az];
    const t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1)));
    if ((x - ax - t * ex) ** 2 + (z - az - t * ez) ** 2 < WALL * WALL) return true;
  }
  return hit;
}

/**
 * What is left of the square of `side` metres from (x0, z0) once the rooms (`rings`: their floors' outlines) are out of it,
 * as strips [x0, z0, x1, z1], cut in `parts` along each side; null when no room lies in it.
 */
export function outside(x0: number, z0: number, side: number, rings: readonly (readonly (readonly number[])[])[], parts = 16): number[][] | null {
  const step = side / parts;
  const strips: number[][] = [];
  let whole = true;
  for (let row = 0; row < parts; row++) {
    const z = z0 + row * step;
    let from = -1;
    for (let c = 0; c <= parts; c++) {
      const out = c < parts && !rings.some((r) => within(x0 + (c + 0.5) * step, z + step / 2, r));
      if (c < parts && !out) whole = false;
      if (out && from < 0) from = c;
      if (!out && from >= 0) {
        // The same strip as in the row before: one, taller.
        const same = strips.find((s) => s[0] === x0 + from * step && s[2] === x0 + c * step && s[3] === z);
        if (same) same[3] = z + step;
        else strips.push([x0 + from * step, z, x0 + c * step, z + step]);
        from = -1;
      }
    }
  }
  return whole ? null : strips;
}
