import { pathSides, type Edge } from './edgeStrips';
import type { Pt } from './groundLayers';

/**
 * Where the grass meets a road without a kerb (world/roadDetail.ts draws the road): the outer edge of its earth verge,
 * side by side, and the dead ends of the gravel lanes out in the fields. world/grassEdges.ts lets the grass grow over
 * them: the verge was a brown band of the same width all along, and a lane stopped in the meadow on a straight cut.
 */

/** A road as drawn: its middle line, half widths and paved aprons (+ side, - side in turn), per station the kerbs (1, 2), and its verge's width. */
export interface Verged {
  p: number[];
  w: number[];
  q: number[];
  k: number[];
  /** The earth between the paving and the grass, in metres, without its fringe */
  verge: number;
  /** Whether the profile has kerbs where `k` says so */
  kerbs: boolean;
  /** Of gravel: its dead ends grow over */
  loose: boolean;
}

/** The verge's own width wanders up to a quarter over its size, its fringe up to this far past that (world/roadDetail.ts), in metres. */
const FRINGE = 0.42;
export const past = (verge: number): number => verge * 1.25 + FRINGE;
/** How far the longest tufts may hang over the road's own edge (most stop on the verge). */
const OVER = 0.65;
/** How high the grass lies there over the lawn: over the road's 2 cm and the creases between its points. */
const LIFT = 0.045;
const STEP = 1.2;
/** A dead end: no other road within this many metres; the grass comes this far in. */
const LONELY = 6;
const END = 7;
/** Where that grass starts, past the end: clear of the gravel's own last bits. */
const PAST = 0.5;

export function vergeEdges(roads: Verged[], others: { p: number[]; w: number[] }[]): Edge[] {
  const out: Edge[] = [];
  for (const r of roads) {
    const n = r.p.length / 2;
    const half = (k: number, side: 0 | 1) => r.w[2 * k + side] + r.q[2 * k + side] + past(r.verge);
    const into = past(r.verge) + OVER;
    for (const side of [0, 1] as const) {
      const kerb = (k: number) => r.kerbs && !!(r.k[k] & (1 << side));
      for (let a = 0; a < n - 1; ) {
        if (kerb(a)) {
          a++;
          continue;
        }
        let b = a;
        while (b + 1 < n && !kerb(b + 1)) b++;
        if (b > a) out.push({ line: pathSides(r.p.slice(2 * a, 2 * b + 2), (k) => half(a + k, side))[side], closed: false, into, lift: LIFT, step: STEP });
        a = b + 1;
      }
    }
    if (!r.loose) continue;
    for (const [k, on] of [[0, 1], [n - 1, n - 2]]) {
      const [ex, ez] = [r.p[2 * k], r.p[2 * k + 1]];
      if (others.some((o) => o.p !== r.p && beside(o, ex, ez) < LONELY)) continue;
      const [dx, dz] = [r.p[2 * on] - ex, r.p[2 * on + 1] - ez]; // into the lane
      const l = Math.hypot(dx, dz) || 1;
      const [x, z] = [ex - (dx / l) * PAST, ez - (dz / l) * PAST];
      const [plus, minus] = k ? [half(k, 1), half(k, 0)] : [half(k, 0), half(k, 1)]; // to the right and the left of that way
      const right: Pt = [x - (dz / l) * plus, z + (dx / l) * plus];
      const left: Pt = [x + (dz / l) * minus, z - (dx / l) * minus];
      out.push({ line: [left, right].reverse() as Pt[], closed: false, into: END, lift: LIFT, step: 0.8 });
    }
  }
  return out;
}

/** How far a spot lies from a road's side, by its stations (0 or less: on it). */
function beside(o: { p: number[]; w: number[] }, x: number, z: number): number {
  let best = Infinity;
  for (let k = 0; 2 * k < o.p.length; k++) best = Math.min(best, Math.hypot(o.p[2 * k] - x, o.p[2 * k + 1] - z) - Math.max(o.w[2 * k], o.w[2 * k + 1]));
  return best;
}
