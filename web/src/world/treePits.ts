import type { Prism } from './houseData';

type Pt = [number, number];

/**
 * Earth round the trees that stand in paving. The laser scan has a tree's top, the aerial photo the yard under its crown, so
 * some eighty trunks came straight up out of a drive or a terrace, not a stone cut for them. Now each stands in a bed of
 * earth as anyone paving round a tree leaves: a square in line with the nearest side of the paving, wider for a big tree, open
 * to the lawn where that side is close. Drawn only: walked over as the paving.
 *
 * Plain arithmetic on the plan (treePits.test.mjs).
 */

/** m: half of a bed's side for a tree so high; closer to the paving's edge than this past the bed, it runs on to the edge. */
const half = (h: number) => Math.min(0.95, Math.max(0.45, 0.34 + 0.042 * h));
const OPEN = 0.3;
/** Paving that somebody laid by hand, stone by stone. */
const LAID = /^(pave_light|pave_warm|pave_grey|concrete|forecourt)$/;
/** m: the squares the paving is looked up by */
const CELL = 16;

const inside = (x: number, z: number, rings: Pt[][]): boolean => {
  let on = false;
  for (const r of rings) {
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      if (r[i][1] > z !== r[j][1] > z && x < ((r[j][0] - r[i][0]) * (z - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) on = !on;
    }
  }
  return on;
};

/** The beds for `trees` (x, z, and h: how high) that stand in the paving among `prisms`: covers over it (`over`). */
export function treePits(trees: readonly { x: number; z: number; h: number }[], prisms: readonly Prism[]): Prism[] {
  const cells = new Map<string, Prism[]>();
  for (const p of prisms) {
    if (p.d === undefined || !LAID.test(p.m) || p.y1 - p.y0 > 0.15) continue;
    const xs = p.p[0].map((q) => q[0]);
    const zs = p.p[0].map((q) => q[1]);
    for (let i = Math.floor(Math.min(...xs) / CELL); i <= Math.floor(Math.max(...xs) / CELL); i++) {
      for (let j = Math.floor(Math.min(...zs) / CELL); j <= Math.floor(Math.max(...zs) / CELL); j++) {
        const key = `${i},${j}`;
        const here = cells.get(key);
        if (here) here.push(p);
        else cells.set(key, [p]);
      }
    }
  }
  const out: Prism[] = [];
  for (const t of trees) {
    const yard = cells.get(`${Math.floor(t.x / CELL)},${Math.floor(t.z / CELL)}`)?.find((p) => inside(t.x, t.z, p.p));
    if (!yard) continue;
    // The nearest side of it: how far, and which way it runs.
    let near = Infinity;
    let [ux, uz, nx, nz] = [1, 0, 0, 1];
    for (const r of yard.p) {
      for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
        const [dx, dz] = [r[i][0] - r[j][0], r[i][1] - r[j][1]];
        const l = Math.hypot(dx, dz);
        if (l < 0.05) continue;
        const k = Math.max(0, Math.min(1, ((t.x - r[j][0]) * dx + (t.z - r[j][1]) * dz) / (l * l)));
        const [ox, oz] = [r[j][0] + dx * k - t.x, r[j][1] + dz * k - t.z];
        const far = Math.hypot(ox, oz);
        if (far >= near) continue;
        near = far;
        [ux, uz] = [dx / l, dz / l];
        [nx, nz] = ox * -uz + oz * ux < 0 ? [uz, -ux] : [-uz, ux]; // out over that side
      }
    }
    const h = half(t.h);
    const to = near < h + OPEN ? near + 0.02 : h;
    const at = (a: number, b: number): Pt => [t.x + ux * a + nx * b, t.z + uz * a + nz * b];
    const ring = [at(-h, -h), at(h, -h), at(h, to), at(-h, to)];
    // Clockwise on the plan, as the other covers.
    const turn = ring.reduce((s, [x, z], i) => s + x * ring[(i + 1) % 4][1] - ring[(i + 1) % 4][0] * z, 0);
    out.push({ m: 'bed_soil', y0: -0.15, y1: yard.y1 - 0.004, d: 8, over: true, p: [turn < 0 ? ring : ring.reverse()] });
  }
  return out;
}
