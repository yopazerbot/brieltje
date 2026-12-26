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
  /** the same by the glass's own shading, a few degrees off in many a model: its room is looked up by this one (world/glassLook.ts) */
  sx: number; sz: number;
}

/** m: a pane narrower or lower than this throws no light worth drawing. */
const SMALL = [0.45, 0.5];

/**
 * `xyz`: every corner in the world; `index`: the triangles; `at` (the window's middle at its foot, its height) and `width`
 * per corner; `shade`: every corner's normal in the world. A pane drawn from both sides has no side of its own: it faces away from (`cx`, `cz`), the house's middle.
 */
export function panesOf(xyz: ArrayLike<number>, index: ArrayLike<number>, at: ArrayLike<number>, width: ArrayLike<number>, cx: number, cz: number, shade?: ArrayLike<number>): Pane[] {
  const found = new Map<string, Pane & { area: number; first: [number, number]; corner: number }>();
  for (let t = 0; t + 2 < index.length; t += 3) {
    const i = index[t];
    if (!(width[i] >= SMALL[0] && at[i * 4 + 3] >= SMALL[1])) continue;
    const [a, b, c] = [index[t] * 3, index[t + 1] * 3, index[t + 2] * 3];
    const [ux, uy, uz] = [xyz[b] - xyz[a], xyz[b + 1] - xyz[a + 1], xyz[b + 2] - xyz[a + 2]];
    const [vx, vy, vz] = [xyz[c] - xyz[a], xyz[c + 1] - xyz[a + 1], xyz[c + 2] - xyz[a + 2]];
    const [nx, ny, nz] = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    const key = [0, 1, 2, 3].map((k) => at[i * 4 + k].toFixed(2)).join();
    let p = found.get(key);
    if (!p) found.set(key, (p = { x: at[i * 4], y: at[i * 4 + 1], z: at[i * 4 + 2], w: width[i], h: at[i * 4 + 3], nx: 0, nz: 0, sx: 0, sz: 0, area: 0, first: [nx, nz], corner: i }));
    p.nx += nx;
    p.nz += nz;
    p.area += Math.hypot(nx, ny, nz);
  }
  const out: Pane[] = [];
  for (const { area, first, corner, ...p } of found.values()) {
    let n: [number, number] = [p.nx, p.nz];
    if (Math.hypot(...n) < 0.5 * area) {
      const away = first[0] * (p.x - cx) + first[1] * (p.z - cz);
      n = away < 0 ? [-first[0], -first[1]] : first;
    }
    const l = Math.hypot(...n);
    if (l < 1e-6) continue;
    const [nx, nz] = [n[0] / l, n[1] / l];
    let s = shade ? [shade[corner * 3], shade[corner * 3 + 2]] : [nx, nz];
    const k = Math.hypot(s[0], s[1]) * (s[0] * nx + s[1] * nz < 0 ? -1 : 1); // the glass turns its normal to whoever looks
    s = Math.abs(k) < 1e-6 ? [nx, nz] : [s[0] / k, s[1] / k];
    out.push({ ...p, nx, nz, sx: s[0], sz: s[1] });
  }
  return out;
}
