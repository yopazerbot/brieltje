/**
 * Where the leaves go on a green surface of any shape (the hand-made houses' ivy, clipped hedges and shrubs,
 * world/greenLeaves.ts): spots all over its triangles, about evenly, none closer to another than `apart`. Pure, so a
 * test can check it.
 */

/** x, y, z and the surface's way out there (nx, ny, nz), six numbers a spot. */
export type Spots = number[];

/** Faces looking further down than this get none: nobody sees them, and the ground is under most. */
const DOWN = -0.45;

/**
 * Spots over the triangles (`xyz` corners, `index`), `apart` metres from each other at least. The widest triangles come
 * first, so a thin side of a strip only gets leaves where the face beside it has none. The same surface always gives the
 * same spots.
 */
export function scatter(xyz: ArrayLike<number>, index: ArrayLike<number>, apart: number): Spots {
  const tris: { i: number; area: number; wide: number; n: [number, number, number] }[] = [];
  for (let i = 0; i + 2 < index.length; i += 3) {
    const [a, b, c] = [index[i] * 3, index[i + 1] * 3, index[i + 2] * 3];
    const [ux, uy, uz] = [xyz[b] - xyz[a], xyz[b + 1] - xyz[a + 1], xyz[b + 2] - xyz[a + 2]];
    const [vx, vy, vz] = [xyz[c] - xyz[a], xyz[c + 1] - xyz[a + 1], xyz[c + 2] - xyz[a + 2]];
    const [nx, ny, nz] = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    const twice = Math.hypot(nx, ny, nz);
    if (twice < 1e-6 || ny / twice < DOWN) continue;
    const longest = Math.max(Math.hypot(ux, uy, uz), Math.hypot(vx, vy, vz), Math.hypot(ux - vx, uy - vy, uz - vz));
    tris.push({ i, area: twice / 2, wide: Math.min(apart, twice / longest), n: [nx / twice, ny / twice, nz / twice] });
  }
  tris.sort((p, q) => q.wide - p.wide || p.i - q.i);
  let seed = 4711;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const out: Spots = [];
  const cells = new Map<number, number[]>();
  const cell = (x: number, y: number, z: number) => (x + 4096) * 67108864 + (y + 4096) * 8192 + (z + 4096); // cells `apart` wide
  let owed = 0;
  for (const { i, area, n } of tris) {
    const [a, b, c] = [index[i] * 3, index[i + 1] * 3, index[i + 2] * 3];
    // Some tries more than there is room for spots, so few bare places are left.
    for (owed += (area * 2.6) / (apart * apart); owed >= 1; owed--) {
      let [s, t] = [random(), random()];
      if (s + t > 1) [s, t] = [1 - s, 1 - t];
      const at = [0, 1, 2].map((k) => xyz[a + k] + (xyz[b + k] - xyz[a + k]) * s + (xyz[c + k] - xyz[a + k]) * t);
      const [cx, cy, cz] = at.map((v) => Math.floor(v / apart));
      let free = true;
      for (let dx = -1; dx <= 1 && free; dx++) {
        for (let dy = -1; dy <= 1 && free; dy++) {
          for (let dz = -1; dz <= 1 && free; dz++) {
            for (const o of cells.get(cell(cx + dx, cy + dy, cz + dz)) ?? []) {
              if ((out[o] - at[0]) ** 2 + (out[o + 1] - at[1]) ** 2 + (out[o + 2] - at[2]) ** 2 < apart * apart) { free = false; break; }
            }
          }
        }
      }
      if (!free) continue;
      const key = cell(cx, cy, cz);
      const here = cells.get(key);
      if (here) here.push(out.length);
      else cells.set(key, [out.length]);
      out.push(at[0], at[1], at[2], ...n);
    }
  }
  return out;
}
