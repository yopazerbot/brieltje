import type { Prism, Ring } from './houseData';

/**
 * The clipped hedges among a street model's greenery (tools/molenhoek.py: one mesh with the hedges, box balls and
 * conifers): each is a plain box, so it is the greenery's only part with just eight corners, four low and four high.
 * `xyz`: every corner of the mesh in turn; `index`: its triangles. Returned as hedge blocks, for the leaves over them
 * (world/streetModel.ts, world/hedgeCards.ts). Left out: what is under MIN_HIGH (the narrower layer on top of a hedge)
 * or thinner than `wide` (by default MIN_WIDE: ivy on a fence is thinner, IVY_WIDE).
 */
const MIN_HIGH = 0.4;
const MIN_WIDE = 0.4;
export const IVY_WIDE = 0.25;

export function hedgeBoxes(xyz: ArrayLike<number>, index: ArrayLike<number>, wide = MIN_WIDE): Prism[] {
  // Corners that stand on the same spot are one (a box has each three times, one for each side it belongs to).
  const spots = new Map<string, number>();
  const spot: number[] = [];
  const at: [number, number, number][] = [];
  for (let i = 0; i * 3 < xyz.length; i++) {
    const p: [number, number, number] = [xyz[i * 3], xyz[i * 3 + 1], xyz[i * 3 + 2]];
    const key = p.map((v) => v.toFixed(3)).join();
    let k = spots.get(key);
    if (k === undefined) {
      k = at.length;
      spots.set(key, k);
      at.push(p);
    }
    spot.push(k);
  }
  // The parts: what hangs together by its triangles.
  const root = at.map((_, i) => i);
  const find = (i: number): number => {
    while (root[i] !== i) i = root[i] = root[root[i]];
    return i;
  };
  const used = new Set<number>();
  for (let t = 0; t + 2 < index.length; t += 3) {
    const [a, b, c] = [spot[index[t]], spot[index[t + 1]], spot[index[t + 2]]];
    for (const k of [a, b, c]) used.add(k);
    root[find(a)] = find(b);
    root[find(b)] = find(c);
  }
  const parts = new Map<number, number[]>();
  for (const k of used) {
    const r = find(k);
    const part = parts.get(r);
    if (part) part.push(k);
    else parts.set(r, [k]);
  }
  const out: Prism[] = [];
  for (const part of parts.values()) {
    if (part.length !== 8) continue;
    const p = part.map((k) => at[k]).sort((a, b) => a[1] - b[1]);
    const y0 = p[0][1];
    const y1 = p[7][1];
    if (y1 - y0 < MIN_HIGH || p[3][1] - y0 > 0.02 || y1 - p[4][1] > 0.02) continue;
    const foot = p.slice(0, 4);
    const cx = foot.reduce((s, q) => s + q[0], 0) / 4;
    const cz = foot.reduce((s, q) => s + q[2], 0) / 4;
    const ring: Ring = foot.map(([x, , z]): [number, number] => [x, z]).sort((a, b) => Math.atan2(a[1] - cz, a[0] - cx) - Math.atan2(b[1] - cz, b[0] - cx));
    const sides = ring.map((q, i) => Math.hypot(ring[(i + 1) % 4][0] - q[0], ring[(i + 1) % 4][1] - q[1]));
    if (Math.min(...sides) < wide) continue;
    out.push({ m: 'hedge', y0, y1, p: [ring] });
  }
  return out;
}

/**
 * Draws the corners of `boxes` in by `by` metres, on every side and at the top, so leaves laid over the boxes' first
 * faces stand out of them; the narrower layer on their tops sinks into them, out of the leaves' way. Changes `xyz`; returns which corners belong to a box.
 */
export function tuckIn(xyz: Float32Array, boxes: Prism[], by: number): Uint8Array {
  const own = new Uint8Array(xyz.length / 3);
  for (const { y0, y1, p } of boxes) {
    const [a, b, c] = p[0] as Ring;
    const [ux, uz, vx, vz] = [b[0] - a[0], b[1] - a[1], c[0] - b[0], c[1] - b[1]];
    const [hu, hv] = [Math.hypot(ux, uz) / 2, Math.hypot(vx, vz) / 2];
    const [cx, cz] = [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2];
    for (let i = 0; i < own.length; i++) {
      const y = xyz[3 * i + 1];
      if (own[i] || y < y0 - 0.01 || y > y1 + 0.1) continue;
      const [x, z] = [xyz[3 * i] - cx, xyz[3 * i + 2] - cz];
      const u = (x * ux + z * uz) / (2 * hu);
      const v = (x * vx + z * vz) / (2 * hv);
      if (Math.abs(u) > hu + 0.01 || Math.abs(v) > hv + 0.01) continue;
      own[i] = 1;
      const [iu, iv] = [Math.sign(u) * Math.max(0.02, Math.abs(u) - by) - u, Math.sign(v) * Math.max(0.02, Math.abs(v) - by) - v];
      xyz[3 * i] += (iu * ux) / (2 * hu) + (iv * vx) / (2 * hv);
      xyz[3 * i + 2] += (iu * uz) / (2 * hu) + (iv * vz) / (2 * hv);
      if (y > y1 + 0.005) xyz[3 * i + 1] = y1 - by - 0.02;
      else if (y > y0 + 0.2) xyz[3 * i + 1] -= by;
    }
  }
  return own;
}
