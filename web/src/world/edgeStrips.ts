import * as THREE from 'three';
import { runNow, type Pt } from './groundLayers';

/**
 * Where the grass creeps over the edge of loose ground (world/grassEdges.ts draws it): the strips along the outlines of
 * fields, gravel yards and gravel paths, wherever open grass lies on the other side.
 */

/** An outline the grass grows over: `into` how far at most (metres), `lift` how high over the lawn it lies there, `step` metres between its points. */
export interface Edge {
  line: Pt[];
  /** A ring (its last point joins its first), or the one side of a path: its ground to the right of the way it runs */
  closed: boolean;
  /** A ring round a gap in the ground (a glade in a wood): its ground lies outside it */
  gap?: boolean;
  into: number;
  lift: number;
  step: number;
}

/** How far the strip starts out on the lawn, where it can't be told from it (metres). */
const OUT = 0.12;
/** How far out on the lawn a strip takes its tone from: past the shading's soft step at the edge (metres). */
const TONE = 0.35;
/** The squares the strips are kept in, so that only the ones near the eye are drawn (metres). */
export const SQUARE = 160;

/** A path's two sides from its middle line (x, z in turn) and its half widths, each with its ground on its right. */
export function pathSides(p: number[], half: (k: number, side: 0 | 1) => number): [Pt[], Pt[]] {
  const n = p.length / 2;
  const [plus, minus]: [Pt[], Pt[]] = [[], []];
  for (let k = 0; k < n; k++) {
    const [a, b] = [Math.max(0, k - 1), Math.min(n - 1, k + 1)];
    const [dx, dz] = [p[2 * b] - p[2 * a], p[2 * b + 1] - p[2 * a + 1]];
    const l = Math.hypot(dx, dz) || 1;
    plus.push([p[2 * k] - (dz / l) * half(k, 0), p[2 * k + 1] + (dx / l) * half(k, 0)]);
    minus.push([p[2 * k] + (dz / l) * half(k, 1), p[2 * k + 1] - (dx / l) * half(k, 1)]);
  }
  // A step to the right of (dx, dz) on the plan is (-dz, dx): the plus side has the path on its left, so it runs back.
  return [plus.reverse(), minus];
}

/** The strips, each square of the map's as one shape. `height` the lawn's; `open`: whether open grass lies at a spot. */
export function edgeStrips(...of: Parameters<typeof makingStrips>): Map<string, THREE.BufferGeometry> {
  return runNow(makingStrips(...of));
}

/** The same, an outline at a time (world/groundLayers.ts runSoon, between frames). */
export function* makingStrips(edges: Edge[], height: (x: number, z: number) => number, open: (x: number, z: number) => boolean): Generator<void, Map<string, THREE.BufferGeometry>> {
  const squares = new Map<string, { pos: number[]; way: number[]; lawn: number[]; idx: number[] }>();
  for (const { line, closed, gap, into, lift, step } of edges) {
    yield;
    const n = line.length;
    let turn = 0;
    if (closed) for (let i = 0; i < n; i++) turn += line[i][0] * line[(i + 1) % n][1] - line[(i + 1) % n][0] * line[i][1];
    const hand = (closed ? Math.sign(turn) || 1 : 1) * (gap ? -1 : 1);
    // From out on the lawn to the furthest in, a wide strip in steps, so it follows the ground.
    const rows = Math.max(1, Math.round(into / 1.1));
    const across = [-OUT, ...Array.from({ length: rows }, (_, r) => (into * (r + 1)) / rows)];
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const [a, b] = [line[i], line[(i + 1) % n]];
      const far = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (far < 0.05) continue;
      const [dx, dz] = [(b[0] - a[0]) / far, (b[1] - a[1]) / far];
      const [nx, nz] = [-dz * hand, dx * hand]; // towards the ground it grows over
      const many = Math.ceil(far / step);
      // Whether the grass is there, at every station (at a corner a little along: beside the corner itself lies the next
      // side); a stretch without any is left out.
      const there: number[] = [];
      const aside = Math.min(0.3, far / 2);
      for (let k = 0; k <= many; k++) {
        const s = Math.min(far - aside, Math.max(aside, (far * k) / many));
        const [x, z] = [a[0] + dx * s, a[1] + dz * s];
        there.push(open(x - nx * 0.3, z - nz * 0.3) ? 1 : 0);
      }
      for (let k = 0; k < many; k++) {
        if (!there[k] && !there[k + 1]) continue;
        const mid: Pt = [a[0] + (dx * far * (k + 0.5)) / many, a[1] + (dz * far * (k + 0.5)) / many];
        const key = `${Math.floor(mid[0] / SQUARE)},${Math.floor(mid[1] / SQUARE)}`;
        let sq = squares.get(key);
        if (!sq) squares.set(key, (sq = { pos: [], way: [], lawn: [], idx: [] }));
        const at = sq.pos.length / 3;
        for (const j of [k, k + 1]) {
          const [x, z] = [a[0] + (dx * far * j) / many, a[1] + (dz * far * j) / many];
          for (const d of across) {
            const [px, pz] = [x + nx * d, z + nz * d];
            sq.pos.push(px, height(px, pz) + (d < 0 ? 0.02 : lift), pz);
            sq.way.push(d / into, there[j]);
            sq.lawn.push(x - nx * TONE, z - nz * TONE);
          }
        }
        for (let r = 0, w = across.length; r < w - 1; r++) {
          const c = at + r;
          if (hand > 0) sq.idx.push(c, c + 1, c + w, c + 1, c + w + 1, c + w);
          else sq.idx.push(c, c + w, c + 1, c + 1, c + w, c + w + 1);
        }
      }
    }
  }
  const out = new Map<string, THREE.BufferGeometry>();
  for (const [key, { pos, way, lawn, idx }] of squares) {
    yield;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(Int8Array.from(pos, (_, i) => (i % 3 === 1 ? 127 : 0)), 3, true));
    // 0 at the edge to 1 at its furthest in; whether the grass is there
    geo.setAttribute('way', new THREE.BufferAttribute(Int16Array.from(way, (v) => Math.round(v * 32767)), 2, true));
    geo.setAttribute('lawn', new THREE.Float32BufferAttribute(lawn, 2)); // the spot on the lawn it has its tone from
    geo.setIndex(idx);
    out.set(key, geo);
  }
  return out;
}

/** Whether a spot lies in one of the covers (each its outline, then the gaps in it), found by the squares they lie over. */
export function inCovers(covers: Pt[][][]): (x: number, z: number) => boolean {
  const CELL = 32;
  const cells = new Map<string, Pt[][][]>();
  for (const rings of covers) {
    const [xs, zs] = [rings[0].map((p) => p[0]), rings[0].map((p) => p[1])];
    for (let i = Math.floor(Math.min(...xs) / CELL); i <= Math.floor(Math.max(...xs) / CELL); i++) {
      for (let j = Math.floor(Math.min(...zs) / CELL); j <= Math.floor(Math.max(...zs) / CELL); j++) {
        const key = `${i},${j}`;
        const list = cells.get(key);
        if (list) list.push(rings);
        else cells.set(key, [rings]);
      }
    }
  }
  return (x, z) => (cells.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`) ?? []).some((rings) => {
    let odd = false;
    for (const ring of rings) {
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [[xi, zi], [xj, zj]] = [ring[i], ring[j]];
        if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) odd = !odd;
      }
    }
    return odd;
  });
}
