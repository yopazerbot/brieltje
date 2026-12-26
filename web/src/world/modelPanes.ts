/**
 * The windows of a model's glass, each once and with the way it faces, from what world/paneRooms.ts tells of every corner
 * (world/modelLight.ts lays the light before them). Plain numbers, for the tests.
 */
export interface Pane {
  /** its middle along the wall, at its foot */
  x: number; y: number; z: number;
  w: number; h: number;
  /** out of the house, flat */
  nx: number; nz: number;
}

/** m: a pane narrower or lower than this throws no light worth drawing. */
const SMALL = [0.45, 0.5];

/**
 * `xyz`: every corner in the world; `index`: the triangles; `at` (the window's middle at its foot, its height) and `width`
 * per corner. A pane drawn from both sides has no side of its own: it faces away from (`cx`, `cz`), the house's middle.
 */
export function panesOf(xyz: ArrayLike<number>, index: ArrayLike<number>, at: ArrayLike<number>, width: ArrayLike<number>, cx: number, cz: number): Pane[] {
  const found = new Map<string, Pane & { area: number; first: [number, number] }>();
  for (let t = 0; t + 2 < index.length; t += 3) {
    const i = index[t];
    if (!(width[i] >= SMALL[0] && at[i * 4 + 3] >= SMALL[1])) continue;
    const [a, b, c] = [index[t] * 3, index[t + 1] * 3, index[t + 2] * 3];
    const [ux, uy, uz] = [xyz[b] - xyz[a], xyz[b + 1] - xyz[a + 1], xyz[b + 2] - xyz[a + 2]];
    const [vx, vy, vz] = [xyz[c] - xyz[a], xyz[c + 1] - xyz[a + 1], xyz[c + 2] - xyz[a + 2]];
    const [nx, ny, nz] = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    const key = [0, 1, 2, 3].map((k) => at[i * 4 + k].toFixed(2)).join();
    let p = found.get(key);
    if (!p) found.set(key, (p = { x: at[i * 4], y: at[i * 4 + 1], z: at[i * 4 + 2], w: width[i], h: at[i * 4 + 3], nx: 0, nz: 0, area: 0, first: [nx, nz] }));
    p.nx += nx;
    p.nz += nz;
    p.area += Math.hypot(nx, ny, nz);
  }
  const out: Pane[] = [];
  for (const { area, first, ...p } of found.values()) {
    let n: [number, number] = [p.nx, p.nz];
    if (Math.hypot(...n) < 0.5 * area) {
      const away = first[0] * (p.x - cx) + first[1] * (p.z - cz);
      n = away < 0 ? [-first[0], -first[1]] : first;
    }
    const l = Math.hypot(...n);
    if (l > 1e-6) out.push({ ...p, nx: n[0] / l, nz: n[1] / l });
  }
  return out;
}
