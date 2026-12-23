import type { Prism, Ring } from './houseData';

/**
 * The clipped hedges among a street model's greenery (tools/molenhoek.py: one mesh with the hedges, box balls and
 * conifers): each is a plain box, so it is the greenery's only part with just eight corners, four low and four high.
 * `xyz`: every corner of the mesh in turn; `index`: its triangles. Returned as hedge blocks, for the leaves over them
 * (world/streetModel.ts, world/hedgeCards.ts). Left out: what is under MIN_HIGH (the narrower layer on top of a hedge)
 * or thinner than MIN_WIDE (ivy on a fence, which has its own way of growing).
 */
const MIN_HIGH = 0.4;
const MIN_WIDE = 0.4;

export function hedgeBoxes(xyz: ArrayLike<number>, index: ArrayLike<number>): Prism[] {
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
    if (Math.min(...sides) < MIN_WIDE) continue;
    out.push({ m: 'hedge', y0, y1, p: [ring] });
  }
  return out;
}
