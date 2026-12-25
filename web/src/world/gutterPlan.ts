import type { Opening, Prism, RoofSpec } from './houseData';
import { inside, type BlockGrid, type Houses } from './houseKeys';
import { eaveOf, OVER, roofOver, roofRect, type GroundAt, type RoofGrid } from './housePlan';

/**
 * Where the gutters of the pitched roofs run and where their downpipes stand, in numbers only (world/surroundings.ts
 * `gutters` builds them).
 *
 * The data often has a house's roof in two, one a hand over the other: until 25 Dec 2026 the upper one's gutter ran straight
 * across the lower one's tiles. A gutter runs only where its eave lies free (`parts`).
 *
 * A roof is the rectangle that fits its house best, and a house is seldom one: its downpipe stood 6 cm off the rectangle's
 * side, 30 cm from its end, wall or not. One in eight hung free in the air, 40 cm to 2 m off any wall, and one in seven
 * stood inside the walls of an extension; many ran down across a window. Now the wall is looked up: along the eave from its
 * end inwards, and from the other end, the place nearest to the gutter wins, clear of windows and doors. From a gutter
 * that reaches out over its wall the pipe bends back to it. An eave over nothing (a carport's, a porch's) has none, nor one
 * against a wall as high.
 */
export interface EavePipe {
  /** Its middle on the plan */
  x: number;
  z: number;
  /** From the wall under its gutter down to what it stands on: the ground, or the flat roof of an extension */
  top: number;
  bottom: number;
  /** m: from the pipe's middle out to the gutter's */
  out: number;
}

export interface GutterPlan {
  /**
   * For each eave the parts of it (from and to, m along it from the end of its overhang) that get a gutter: along the first
   * side of the roof's rectangle (world/housePlan.ts roofRect), the one opposite, then a hip's two ends.
   */
  parts: [number, number][][];
  /** Under the first two of them */
  pipes: [EavePipe | null, EavePipe | null];
}

type Pt = [number, number];

/** m: a gutter's middle past the roof's edge, and a pipe's middle off its wall */
export const GUTTER_OUT = 0.07;
export const PIPE_OFF = 0.06;
/** m: how far a wall may stand back from the roof's rectangle, or out of it under the overhang */
const BACK = 1.4;
const FRONT = 0.2;
/** m: from an end of the eave, the places tried */
const STEP = 0.25;
const TRIES = 10;
/** m: the shortest pipe, and how far one stays from a window or a door */
const SHORTEST = 1.5;
const CLEAR = 0.25;
/** m: with another roof's tiles this close under a gutter it lies on them; the step it is looked at in, and its shortest part */
const LIES = 0.3;
const LOOK = 0.5;
const PART = 0.8;

/** The height of a roof's edge along one of its eaves (counted as GutterPlan's parts). */
function edgeOf(r: RoofSpec, W: number, k: number): number {
  if (k === 1 && r.closed) return r.closed.far - ((r.ridge - r.closed.far) / Math.max(0.01, W - r.closed.at)) * OVER;
  return r.shape === 'shed' ? r.y - 0.15 : eaveOf(r, W);
}

/** The parts of a roof's eaves that lie free: not on another roof's tiles, nor under them. */
export function freeEaves(r: RoofSpec, roofs: RoofGrid): [number, number][][] {
  const rect = roofRect(r);
  if (!rect) return [];
  const { c, L, W, along, across } = rect;
  const back = (v: Pt): Pt => [-v[0], -v[1]];
  // Each eave: its corner of the walls, the way along it, the way out, the walls' length under it.
  const eaves: [Pt, Pt, Pt, number][] = [[c[0], along, back(across), L]];
  if (r.shape !== 'shed' || r.closed) eaves.push([c[3], along, across, L]);
  if (r.shape === 'hip') eaves.push([c[0], across, back(along), W], [c[1], across, along, W]);
  return eaves.map(([[x, z], d, n, long], k) => {
    const y = edgeOf(r, W, k);
    const whole = long + 2 * OVER;
    const free = (at: number): boolean => {
      const s = at - OVER;
      const [px, pz] = [x + d[0] * s + n[0] * (OVER + GUTTER_OUT), z + d[1] * s + n[1] * (OVER + GUTTER_OUT)];
      return !roofs.at(px, pz).some((q) => q !== r && (roofOver(q, px, pz) ?? -Infinity) > y - LIES);
    };
    /** Where it changes between a place that is free and one that is not, to 3 cm. */
    const edge = (on: number, off: number): number => {
      for (let i = 0; i < 4; i++) {
        const mid = (on + off) / 2;
        if (free(mid)) on = mid;
        else off = mid;
      }
      return on;
    };
    const steps = Math.max(2, Math.ceil(whole / LOOK));
    const parts: [number, number][] = [];
    const add = (from: number, to: number) => to - from >= PART && parts.push([from, to]);
    let [from, last] = [-1, 0];
    for (let i = 0; i <= steps; i++) {
      const at = (whole * i) / steps;
      const ok = free(at);
      if (ok && from < 0) from = i ? edge(at, last) : 0;
      if (!ok && from >= 0) {
        add(from, edge(last, at));
        from = -1;
      }
      last = at;
    }
    if (from >= 0) add(from, whole);
    return parts;
  });
}

/** A wall block beside an eave, seen from it: its outline's corners along the eave and in from it, its ends, its heights. */
interface Beside {
  p: Prism;
  s: Float64Array;
  q: Float64Array;
  s0: number;
  s1: number;
}

function beside(p: Prism, [x, z]: Pt, d: Pt, n: Pt): Beside {
  const ring = p.p[0];
  const [s, q] = [new Float64Array(ring.length), new Float64Array(ring.length)];
  let [s0, s1] = [Infinity, -Infinity];
  for (let i = 0; i < ring.length; i++) {
    const [dx, dz] = [ring[i][0] - x, ring[i][1] - z];
    s[i] = dx * d[0] + dz * d[1];
    q[i] = -(dx * n[0] + dz * n[1]);
    s0 = Math.min(s0, s[i]);
    s1 = Math.max(s1, s[i]);
  }
  return { p, s, q, s0, s1 };
}

/**
 * How far in from the eave's wall line the outside of the walls lies at `a` along it and height y (under 0: out from it):
 * the first way into one of them, seen from outside. Null where none stands within reach. (Not a wall across an alley.)
 */
function faceAt(walls: Beside[], a: number, y: number): number | null {
  let face = Infinity;
  for (const w of walls) {
    if (a < w.s0 || a > w.s1 || y < w.p.y0 - 0.01 || y > w.p.y1 + 0.01) continue;
    const { s, q } = w;
    let [near, far] = [Infinity, -Infinity];
    for (let i = 0, j = s.length - 1; i < s.length; j = i++) {
      if (s[j] > a === s[i] > a) continue;
      const at = q[j] + ((q[i] - q[j]) * (a - s[j])) / (s[i] - s[j]);
      if (at < near) near = at;
      if (at > far) far = at;
    }
    if (far > -OVER && near < face) face = near;
  }
  return face > BACK ? null : face;
}

/**
 * Works out the gutters and pipes of one drawn roof (world/roofPlan.ts) after the other, given their set's walls, flat
 * roofs' lids, drawn roofs and the openings that are drawn (asked for once, with the first roof).
 */
export function planGutters(houses: Houses, lids: BlockGrid, roofs: RoofGrid, openings: () => Opening[], groundAt: GroundAt): (r: RoofSpec) => GutterPlan {
  let cells: Map<number, Opening[]> | null = null;
  const cell = (x: number, z: number) => (Math.floor(x / 5) + 4096) * 8192 + Math.floor(z / 5) + 4096;
  /** Whether a window or a door comes too close to a pipe at (x, z) between two heights. */
  const busy = (x: number, z: number, y0: number, y1: number): boolean => {
    if (!cells) {
      cells = new Map();
      for (const o of openings()) {
        const key = cell((o.a[0] + o.b[0]) / 2, (o.a[1] + o.b[1]) / 2);
        const list = cells.get(key);
        if (list) list.push(o);
        else cells.set(key, [o]);
      }
    }
    for (let i = -1; i <= 1; i++) {
      for (let j = -1; j <= 1; j++) {
        for (const o of cells.get(cell(x + i * 5, z + j * 5)) ?? []) {
          if (o.y[0] > y1 || o.y[1] < y0) continue;
          const [dx, dz] = [o.b[0] - o.a[0], o.b[1] - o.a[1]];
          const t = Math.max(0, Math.min(1, ((x - o.a[0]) * dx + (z - o.a[1]) * dz) / (dx * dx + dz * dz || 1)));
          if (Math.hypot(o.a[0] + dx * t - x, o.a[1] + dz * t - z) < CLEAR + PIPE_OFF) return true;
        }
      }
    }
    return false;
  };

  return (r) => {
    const plan: GutterPlan = { parts: freeEaves(r, roofs), pipes: [null, null] };
    const rect = roofRect(r);
    if (!rect) return plan;
    const { c, L, W, along: d, across } = rect;
    for (const k of [0, 1] as const) {
      const parts = plan.parts[k];
      if (!parts?.length) continue;
      const top = edgeOf(r, W, k) - 0.2;
      // The walls' line under the eave: from `from`, `d` along it, `n` out of it.
      const from: Pt = k ? c[3] : c[0];
      const n: Pt = k ? across : [-across[0], -across[1]];
      const to: Pt = [from[0] + d[0] * L, from[1] + d[1] * L];
      const box: [number, number, number, number] = [Math.min(from[0], to[0]) - BACK, Math.min(from[1], to[1]) - BACK, Math.max(from[0], to[0]) + BACK, Math.max(from[1], to[1]) + BACK];
      const blocks = houses.near(box);
      if (!blocks.length) continue;
      const walls = blocks.map((p) => beside(p, from, d, n));
      blocks.push(...lids.inBox(box));
      let best = Infinity;
      for (let i = 0; i < 2 * TRIES; i++) {
        // From the end that has it by custom (opposite corners on the two sides), then from the other one.
        const other = i >= TRIES;
        const step = OVER + (i % TRIES) * STEP;
        const cost = step + (other ? 0.8 : 0);
        if (cost >= best || step > L / 2 + STEP) continue;
        const a = other === (k === 1) ? step : L - step;
        if (!parts.some(([s0, s1]) => a + OVER > s0 + 0.1 && a + OVER < s1 - 0.1)) continue;
        const face = faceAt(walls, a, top - 0.15);
        if (face === null || face < -FRONT) continue;
        const worth = cost + 3 * Math.max(0, face - 0.1);
        if (worth >= best) continue;
        // The same wall 12 cm to either side: not on its very corner.
        const flat = (s: number, y: number) => Math.abs((faceAt(walls, a + s, y) ?? Infinity) - face) < 0.1;
        if (!flat(-0.12, top - 0.15) || !flat(0.12, top - 0.15)) continue;
        const out = PIPE_OFF - face;
        const [x, z] = [from[0] + d[0] * a + n[0] * out, from[1] + d[1] * a + n[1] * out];
        // Down to the ground, or to the roof of an extension that stands there.
        let bottom = groundAt(x, z) - 0.05;
        for (const b of blocks) if (b.y0 < top && b.y1 > bottom && inside(b.p[0], x, z)) bottom = b.y1;
        if (top - bottom < SHORTEST) continue;
        // The wall behind it all the way down, and no window or door beside it.
        if (!flat(0, bottom + (top - bottom) * 0.12) || !flat(0, bottom + (top - bottom) * 0.5) || busy(x, z, bottom, top)) continue;
        best = worth;
        plan.pipes[k] = { x, z, top, bottom, out: OVER + GUTTER_OUT - out };
      }
    }
    return plan;
  };
}
