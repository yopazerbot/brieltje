import { toRing } from './plots';

/**
 * The village's yards and drives as somebody laid them (tools/street.py traces them from the light patches of the
 * aerial photo). Two things gave the photo away on foot: scraps of a few square metres lying loose on a lawn, touching
 * nothing, and outlines of slanting cuts with sharp corners. The scraps go (the lawn is under them); the slanting corners
 * of the others are rounded, as an edging of small stones runs. Square corners and those at a wall stay as they are.
 * (Their steps and points are gone already: tools/tidy_yards.py.) Worn ground out in a meadow (world/yards.ts
 * wearLonePatches) has no corners at all: its edge wanders.
 * Changes the data in place, before anything is planned from it.
 */

type Pt = [number, number];
interface Block { m: string; p: Pt[][]; y0: number; y1: number; d?: number }

const PALE = new Set(['pave_light', 'pave_warm', 'gravel']);
/** A patch smaller than this (m²) that reaches nothing within REACH m is a scrap. */
const SCRAP = 26;
const REACH = 0.7;
/** The turn at a corner (degrees) that is rounded: less reads as a bend already, more is a square corner. */
const TURN: Pt = [18, 72];
/** How far from a corner the round starts, at most (m), and its share of the side. */
const CUT = 0.9;
/** Worn ground: m from bend to bend along its edge, and how far a bend lies in or out at most. */
const BEND = 1;
const WANDER = 0.28;
const G = 8;

const area = (r: Pt[]): number => {
  let a = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += r[j][0] * r[i][1] - r[i][0] * r[j][1];
  return Math.abs(a) / 2;
};

/** The outline with its slanting corners rounded; `fixed` says which corners stay. */
export function rounded(ring: Pt[], fixed: (x: number, z: number) => boolean): Pt[] {
  const out: Pt[] = [];
  const n = ring.length;
  for (let i = 0; i < n; i++) {
    const [a, b, c] = [ring[(i + n - 1) % n], ring[i], ring[(i + 1) % n]];
    const [l0, l1] = [Math.hypot(b[0] - a[0], b[1] - a[1]), Math.hypot(c[0] - b[0], c[1] - b[1])];
    const cos = ((b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1])) / (l0 * l1 || 1);
    const turn = (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI;
    if (turn < TURN[0] || turn > TURN[1] || l0 < 0.4 || l1 < 0.4 || fixed(b[0], b[1])) {
      out.push(b);
      continue;
    }
    const [k0, k1] = [Math.min(CUT, l0 * 0.42) / l0, Math.min(CUT, l1 * 0.42) / l1];
    const p: Pt = [b[0] + (a[0] - b[0]) * k0, b[1] + (a[1] - b[1]) * k0];
    const q: Pt = [b[0] + (c[0] - b[0]) * k1, b[1] + (c[1] - b[1]) * k1];
    const mid: Pt = [(p[0] + q[0]) / 4 + b[0] / 2, (p[1] + q[1]) / 4 + b[1] / 2];
    for (const v of turn > 40 ? [p, mid, q] : [p, q]) out.push([Math.round(v[0] * 100) / 100, Math.round(v[1] * 100) / 100]);
  }
  return out;
}

/** The outline of worn ground: no corners, its edge goes a little in and out, the same every time; `fixed` stays. */
export function wandering(ring: Pt[], fixed: (x: number, z: number) => boolean): Pt[] {
  const apart = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const next = (r: Pt[], i: number) => r[(i + 1) % r.length];
  const round = (r: Pt[]) => r.reduce((m, a, i) => m + apart(a, next(r, i)), 0);
  const step = Math.min(BEND, round(ring) / 14);
  let bends = ring.flatMap((a, i): Pt[] => {
    const b = next(ring, i), n = Math.max(1, Math.round(apart(a, b) / step));
    return Array.from({ length: n }, (_, k) => [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
  });
  const stay = bends.map(([x, z]) => fixed(x, z)), last = (i: number) => bends[(i + bends.length - 1) % bends.length];
  // Each bend towards the middle of its neighbours and half as far back: the corners go, the size stays.
  for (let k = 0; k < 10; k++) {
    const by = k % 2 ? -0.25 : 0.5;
    bends = bends.map((b, i) => (stay[i] ? b : [0, 1].map((j) => b[j] + by * ((last(i)[j] + next(bends, i)[j]) / 2 - b[j])) as Pt));
  }
  const far = Math.min(WANDER, (0.2 * area(bends)) / round(bends)); // less on a small or a narrow one
  return bends.map((b, i) => {
    const [a, c] = [last(i), next(bends, i)], l = apart(a, c) || 1;
    const off = stay[i] ? 0 : far * Math.sin(b[0] * 1.5 + 1.7 * Math.sin(b[1] * 1.3)) * Math.cos(b[1] * 1.8 + 1.3 * Math.sin(b[0] * 0.9));
    return [b[0] - ((c[1] - a[1]) / l) * off, b[1] + ((c[0] - a[0]) / l) * off].map((v) => Math.round(v * 100) / 100) as Pt;
  });
}

/**
 * `round`: the corners too, and the edge of the `worn` ground (not on a phone: every corner more is laid over the relief,
 * and costs memory).
 */
export function tidyPaving(data: { prisms?: Block[] }, onStreet: (x: number, z: number) => boolean, round = true, worn: Block[] = []): { scraps: number; rounded: number } {
  const prisms = data.prisms ?? [];
  const pale = prisms.filter((p) => PALE.has(p.m) && p.y1 <= 0);
  // What a patch may belong to: walls, and the streets' and yards' ground, by squares of G metres.
  const cells = new Map<string, Block[]>();
  const each = (r: Pt[], pad: number, f: (k: string) => void) => {
    const xs = r.map((q) => q[0]), zs = r.map((q) => q[1]);
    for (let i = Math.floor((Math.min(...xs) - pad) / G); i <= Math.floor((Math.max(...xs) + pad) / G); i++) for (let j = Math.floor((Math.min(...zs) - pad) / G); j <= Math.floor((Math.max(...zs) + pad) / G); j++) f(`${i},${j}`);
  };
  for (const p of prisms) {
    const wall = p.y1 - p.y0 > 1.5;
    if (!wall && !(p.y1 <= 0 && (PALE.has(p.m) || p.m === 'road' || p.m === 'pave_grey' || p.m === 'pave_walk' || p.m === 'concrete'))) continue;
    each(p.p[0], REACH, (k) => void (cells.get(k)?.push(p) ?? cells.set(k, [p])));
  }
  const near = (x: number, z: number, test: (p: Block) => boolean, within: number) =>
    (cells.get(`${Math.floor(x / G)},${Math.floor(z / G)}`) ?? []).some((p) => test(p) && toRing(p.p[0], x, z) < within);
  const gone = new Set<Block>();
  let count = 0;
  for (const p of pale) {
    const ring = p.p[0];
    if (area(ring) < SCRAP) {
      // Its corners and the middles of its sides.
      const pts = ring.flatMap((a, i): Pt[] => [a, [(a[0] + ring[(i + 1) % ring.length][0]) / 2, (a[1] + ring[(i + 1) % ring.length][1]) / 2]]);
      const mx = ring.reduce((s, q) => s + q[0], 0) / ring.length, mz = ring.reduce((s, q) => s + q[1], 0) / ring.length;
      const belongs = pts.some(([x, z]) => {
        const l = Math.hypot(x - mx, z - mz) || 1;
        return onStreet(x + ((x - mx) / l) * REACH, z + ((z - mz) / l) * REACH) || near(x, z, (q) => q !== p && !gone.has(q) && (!PALE.has(q.m) || area(q.p[0]) >= SCRAP), REACH);
      });
      if (!belongs) {
        gone.add(p);
        continue;
      }
    }
    if (!round) continue;
    const next = rounded(ring, (x, z) => near(x, z, (q) => q !== p, 0.35));
    if (next.length !== ring.length) {
      p.p = [next, ...p.p.slice(1)];
      count++;
    }
  }
  if (round) for (const p of worn) p.p = [wandering(p.p[0], (x, z) => near(x, z, (q) => q !== p, 0.35)), ...p.p.slice(1)];
  if (gone.size) data.prisms = prisms.filter((p) => !gone.has(p));
  return { scraps: gone.size, rounded: count };
}
