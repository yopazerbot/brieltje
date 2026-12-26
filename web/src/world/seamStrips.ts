import * as THREE from 'three';
import { runNow, type Pt } from './groundLayers';

/**
 * Where hard paving meets the lawn (world/pavingSeams.ts draws it): the strips along the outlines of drives, paths,
 * terraces and pavements, wherever open grass lies on the other side.
 */

/** An outline of hard paving, and how high it lies over the lawn (metres; one for all of it, or one for each point). */
export interface Paved {
  line: Pt[];
  /** A ring (its last point joins its first), or one side of a street: the paving to the right of the way it runs */
  closed: boolean;
  /** A ring round a gap in the paving: the paving lies outside it */
  gap?: boolean;
  lift: number | number[];
}

/** Metres the tufts hang over the paving at most; the turf climbs to the paving's height over the last BANK metres; a bare corner reaches BARE metres into the lawn. */
export const INTO = 0.1;
export const BANK = 0.13;
export const BARE = 0.55;
/** Metres between the points along an edge at most, and the squares the strips are kept in, so that only the near ones are drawn. */
const STEP = 1.8;
const SQUARE = 56;
/** How high the strip lies over the paving, and over the lawn where it starts. */
const OVER = 0.012;
const START = 0.015;
/** The spot on the lawn a strip takes its tone from lies this far out (as world/edgeStrips.ts). */
const TONE = 0.35;
/** A corner of the lawn is worn where somebody cuts it: with a turn of at least some 40 degrees (its sine), sides this long, and two such corners in three. */
const TURN = 0.62;
const SIDE = 1;
const WORN = 0.66;
/** Metres along both sides over which a bare corner fades out. */
const FADES = 0.7;

const chance = (x: number, z: number, k: number): number => {
  const s = Math.sin(x * 12.9898 + z * 78.233 + k * 37.719) * 43758.5453;
  return s - Math.floor(s);
};

/** The strips, each square's as one shape. `height` the lawn's; `open`: whether open grass lies at a spot. */
export function seamStrips(...of: Parameters<typeof makingSeams>): Map<string, THREE.BufferGeometry> {
  return runNow(makingSeams(...of));
}

/** The same, an outline at a time (world/groundLayers.ts runSoon, between frames). */
export function* makingSeams(edges: Paved[], height: (x: number, z: number) => number, open: (x: number, z: number) => boolean): Generator<void, Map<string, THREE.BufferGeometry>> {
  const squares = new Map<string, { pos: number[]; way: number[]; lawn: number[]; idx: number[] }>();
  for (const { line: raw, closed, gap, lift } of edges) {
    yield;
    // Points on top of each other have no way of their own.
    const keep = raw.map((_, i) => i).filter((i) => i === 0 || Math.hypot(raw[i][0] - raw[i - 1][0], raw[i][1] - raw[i - 1][1]) > 0.03);
    if (closed && keep.length > 2 && Math.hypot(raw[keep[keep.length - 1]][0] - raw[0][0], raw[keep[keep.length - 1]][1] - raw[0][1]) <= 0.03) keep.pop();
    const line = keep.map((i) => raw[i]);
    const high = keep.map((i) => (typeof lift === 'number' ? lift : lift[i]));
    const n = line.length;
    if (n < 2 || (closed && n < 3)) continue;
    let turn = 0;
    if (closed) for (let i = 0; i < n; i++) turn += line[i][0] * line[(i + 1) % n][1] - line[(i + 1) % n][0] * line[i][1];
    const hand = (closed ? Math.sign(turn) || 1 : 1) * (gap ? -1 : 1);
    const sides = closed ? n : n - 1;
    const long: number[] = [];
    const way: Pt[] = [];
    for (let i = 0; i < sides; i++) {
      const [a, b] = [line[i], line[(i + 1) % n]];
      long[i] = Math.hypot(b[0] - a[0], b[1] - a[1]);
      way[i] = [(b[0] - a[0]) / long[i], (b[1] - a[1]) / long[i]];
    }
    /** Towards the paving, square to a side. */
    const to = (i: number): Pt => [-way[i][1] * hand, way[i][0] * hand];
    // At a corner both sides' strips meet on the line that halves it, so there is no gap and no overlap.
    const mitre: Pt[] = [];
    const bare: number[] = [];
    for (let i = 0; i < n; i++) {
      const [before, after] = [closed ? (i + sides - 1) % sides : i - 1, i];
      bare[i] = 0;
      if (before < 0 || after >= sides) {
        mitre[i] = to(before < 0 ? after : before);
        continue;
      }
      const [p, q] = [to(before), to(after)];
      const k = 1 / Math.max(0.35, 1 + p[0] * q[0] + p[1] * q[1]);
      mitre[i] = [(p[0] + q[0]) * k, (p[1] + q[1]) * k];
      const away = -(way[after][0] * p[0] + way[after][1] * p[1]); // over 0: the lawn's own corner pokes out here
      if (away > TURN && long[before] > SIDE && long[after] > SIDE && chance(...line[i], 1) < WORN) bare[i] = 0.55 + 0.45 * chance(...line[i], 2);
    }
    for (let i = 0; i < sides; i++) {
      const far = long[i];
      const j = (i + 1) % n;
      const a = line[i];
      const across = to(i);
      const [from, till] = [bare[i] ? Math.min(FADES, far / 2) : 0, bare[j] ? Math.max(far - FADES, far / 2) : far];
      const many = Math.max(1, Math.ceil((till - from) / STEP));
      const at = [...(from ? [0] : []), ...Array.from({ length: many + 1 }, (_, k) => from + ((till - from) * k) / many), ...(till < far ? [far] : [])];
      // Whether the grass is there (at a corner a little along: beside the corner itself lies the next side).
      const aside = Math.min(0.3, far / 2);
      const there = at.map((s) => {
        const t = Math.min(far - aside, Math.max(aside, s));
        return open(a[0] + way[i][0] * t - across[0] * 0.3, a[1] + way[i][1] * t - across[1] * 0.3) ? 1 : 0;
      });
      for (let k = 0; k + 1 < at.length; k++) {
        if (!there[k] && !there[k + 1]) continue;
        const mid = (at[k] + at[k + 1]) / 2;
        const key = `${Math.floor((a[0] + way[i][0] * mid) / SQUARE)},${Math.floor((a[1] + way[i][1] * mid) / SQUARE)}`;
        let sq = squares.get(key);
        if (!sq) squares.set(key, (sq = { pos: [], way: [], lawn: [], idx: [] }));
        const start = sq.pos.length / 3;
        const wear = [k, k + 1].map((e) => (at[e] === 0 ? bare[i] : at[e] === far ? bare[j] : 0));
        const rows = wear[0] || wear[1] ? [-BARE, -BANK, 0, INTO] : [-BANK, 0, INTO];
        [k, k + 1].forEach((e, which) => {
          const s = at[e];
          const [x, z] = [a[0] + way[i][0] * s, a[1] + way[i][1] * s];
          const [nx, nz] = s === 0 ? mitre[i] : s === far ? mitre[j] : across;
          const up = high[i] + (high[j] - high[i]) * (s / far);
          for (const d of rows) {
            const [px, pz] = [x + nx * d, z + nz * d];
            sq.pos.push(px, height(px, pz) + (d < 0 ? START : up + OVER), pz);
            sq.way.push(d, there[e], wear[which], 0);
            sq.lawn.push(x - nx * TONE, z - nz * TONE);
          }
        });
        for (let r = 0, w = rows.length; r < w - 1; r++) {
          const c = start + r;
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
    // Metres over the paving (under 0: out on the lawn), whether the grass is there, how bare a corner is
    geo.setAttribute('way', new THREE.BufferAttribute(Int16Array.from(way, (v) => Math.round(v * 32767)), 4, true));
    geo.setAttribute('lawn', new THREE.Float32BufferAttribute(lawn, 2)); // the spot on the lawn it has its tone from
    geo.setIndex(idx);
    out.set(key, geo);
  }
  return out;
}
