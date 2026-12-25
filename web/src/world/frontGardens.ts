import { inside, stable } from './houseKeys';
import { overlaps, toRing, type FrontKind } from './plots';

/**
 * What grows in the front gardens of the village's houses, in numbers only (world/backGardens.ts calls this for each
 * home; world/frontPlants.ts draws it). Between the street and the front door there was bare lawn. As a garden is laid
 * out, and as big games fill a plot: first the ways and the lawn, then the beds, then the plants by their place in them.
 * A bed runs along the front wall, off the doors, low under the windows and taller between them; one behind a low garden
 * wall or a mesh fence; and on some lawns stands a round one. Made up, not any real garden's: each is picked by the house's
 * key, two or three kinds of plants to a garden, so every player sees the same. Looks only, nothing to walk against.
 */

type Pt = [number, number];

/**
 * The kinds of plants: a clipped box ball, a leafy evergreen, a low mound (heather, hebe), a dry ornamental grass, a columnar
 * conifer; in the main house's own garden (tools/garden.py) upright perennials with spikes of flowers, and ferns; and in the
 * bed by the church (world/churchBed.ts) hydrangeas.
 */
export const Plant = { Ball: 0, Shrub: 1, Mound: 2, Grass: 3, Column: 4, Flower: 5, Fern: 6, Hydrangea: 7 } as const;
export type Plant = (typeof Plant)[keyof typeof Plant];
export const PLANTS = 8;
/** x, z, height (m), width (m), turn (radians), tone (0 to 1); `y`: the ground's height there, where it isn't the relief's (a basin's floor, a pot) */
export interface FrontPlant { kind: Plant; x: number; z: number; h: number; w: number; turn: number; tone: number; y?: number }

/** The rows of the main house's garden (house_shell.json `plants`, tools/garden.py): kind, x, ground, z, height, width, turn, tone. */
export const ownPlants = (rows: number[][] = []): FrontPlant[] => rows.map(([kind, x, y, z, h, w, turn, tone]) => ({ kind: kind as Plant, x, y, z, h, w, turn, tone }));

/** Shares of the homes with a bed along the front, behind the boundary, and a round one on the lawn. */
const WALL_BED = 0.8;
const EDGE_BED = 0.65;
const ROUND_BED = 0.5;
/** Along a wall in steps of this (m); no bed shorter than SHORT, none within DOOR of a door's edge. */
const STEP = 0.5;
const SHORT = 1.5;
const DOOR = 0.45;
/** A plant's height where no window limits it (m); before a hand-made house, whose windows we don't know, */
const TALL = 1.35;
const TALL_MODEL = 0.6;
/** and how far its door may lie before or behind the outline it stands on (m): a porch, a deep reveal. */
const DOOR_REACH = 2.5;

/** Two or three kinds that go together, by the garden. */
const MIXES: Plant[][] = [
  [Plant.Ball, Plant.Mound],
  [Plant.Shrub, Plant.Mound, Plant.Grass],
  [Plant.Shrub, Plant.Ball],
  [Plant.Grass, Plant.Mound],
  [Plant.Shrub, Plant.Mound, Plant.Ball],
];

export interface FrontContext {
  key: number;
  /** The home's wall blocks' outlines, clockwise or not */
  rings: Pt[][];
  /** The way its front looks (a unit vector) */
  front: Pt;
  /** The openings on its ground floor: the span, k as the data's, the sill's height over the ground */
  openings: { a: Pt; b: Pt; k: string; sill: number }[];
  /** Before a hand-made house, of which only the doors are known: the outlines of all of them near by, and their doors' ways out */
  models?: Pt[][];
  /** Whether an outline is free lawn: nothing standing, paved, kept clear or put down (world/backGardens.ts) */
  clear: (ring: Pt[], margin: number, paved?: boolean, close?: number) => boolean;
}
export interface FrontGarden { beds: Pt[][]; plants: FrontPlant[] }

const r3 = (v: number) => Math.round(v * 1000) / 1000;

/** Plants along a bed from `a` in the direction `d`, `len` long, at its middle line; `cap` gives the tallest at a distance along. */
function row(key: number, salt: number, a: Pt, d: Pt, len: number, deep: number, cap: (t: number) => number, out: FrontPlant[]): void {
  const mix = MIXES[Math.floor(stable(key, 401) * MIXES.length)];
  let t = 0.3;
  for (let i = 0; t < len - 0.2 && i < 60; i++) {
    const h = (n: number) => stable(key, salt + i * 9 + n);
    const kind = mix[Math.floor(h(0) * mix.length)];
    const top = cap(t);
    const tall = kind === Plant.Ball ? 0.48 + 0.26 * h(1) : kind === Plant.Shrub ? 0.75 + 0.6 * h(1) : kind === Plant.Mound ? 0.3 + 0.2 * h(1) : 0.75 + 0.5 * h(1);
    const height = Math.min(tall, top);
    const width = kind === Plant.Ball ? height : kind === Plant.Shrub ? Math.min(deep * 1.15, 0.8 + 0.5 * h(2)) : kind === Plant.Mound ? 0.55 + 0.3 * h(2) : 0.7 + 0.35 * h(2);
    // Off the middle line a little, the low ones to the front.
    const off = (h(3) - 0.5) * deep * 0.3 + (kind === Plant.Mound ? deep * 0.18 : 0);
    out.push({ kind, x: r3(a[0] + d[0] * (t + width / 2 - 0.2) + d[1] * off), z: r3(a[1] + d[1] * (t + width / 2 - 0.2) - d[0] * off), h: r3(height), w: r3(width), turn: r3(h(4) * 6.283), tone: r3(h(5)) });
    t += width * (0.8 + 0.5 * h(6)) + (h(7) < 0.12 ? 0.5 : 0); // now and then a gap
  }
}

/** The front of one home. */
export function frontGarden(c: FrontContext): FrontGarden {
  const out: FrontGarden = { beds: [], plants: [] };
  const h = (n: number) => stable(c.key, n);
  if (h(402) < WALL_BED) {
    const deep = 0.85 + 0.6 * h(403);
    c.rings.forEach((ring, ri) => {
      for (let i = 0; i < ring.length; i++) {
        const [p, q] = [ring[i], ring[(i + 1) % ring.length]];
        const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
        if (len < SHORT) continue;
        // Along the wall with the house on the left hand: the way out is to the right.
        let d: Pt = [(q[0] - p[0]) / len, (q[1] - p[1]) / len];
        let from = p;
        const mid: Pt = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
        if (inside(ring, mid[0] + d[1] * 0.1, mid[1] - d[0] * 0.1)) [d, from] = [[-d[0], -d[1]], q];
        const n: Pt = [d[1], -d[0]];
        if (n[0] * c.front[0] + n[1] * c.front[1] < 0.9) continue;
        const at = (t: number, o: number): Pt => [r3(from[0] + d[0] * t + n[0] * o), r3(from[1] + d[1] * t + n[1] * o)];
        // The openings in this wall: their spans along it.
        const holes = c.openings.flatMap((o) => {
          const s = (e: Pt) => [(e[0] - from[0]) * d[0] + (e[1] - from[1]) * d[1], (e[0] - from[0]) * n[0] + (e[1] - from[1]) * n[1]];
          const [a, b] = [s(o.a), s(o.b)];
          const reach = c.models ? DOOR_REACH : 0.35;
          return Math.abs(a[1]) < reach && Math.abs(b[1]) < reach ? [{ k: o.k, sill: o.sill, t0: Math.min(a[0], b[0]), t1: Math.max(a[0], b[0]) }] : [];
        });
        const cap = (t: number) => holes.reduce((m, o) => (t > o.t0 - 0.3 && t < o.t1 + 0.3 ? Math.min(m, Math.max(0.25, o.sill - 0.08)) : m), c.models ? TALL_MODEL : TALL);
        const free = (t: number) => {
          if (holes.some((o) => (o.k !== 'w' || o.sill < 0.3) && t + STEP > o.t0 - DOOR && t < o.t1 + DOOR)) return false;
          return c.clear([at(t, 0.28), at(t + STEP, 0.28), at(t + STEP, deep + 0.15), at(t, deep + 0.15)], 0, true, 0.25);
        };
        let start = -1;
        for (let t = 0.15; ; t += STEP) {
          const ok = t + STEP <= len - 0.1 && free(t);
          if (ok && start < 0) start = t;
          if (ok || start < 0) {
            if (t + STEP > len) break;
            continue;
          }
          const bed = [at(start, 0.03), at(t, 0.03), at(t, deep), at(start, deep)];
          // A hand-made house's outlines lie over one another a little apart: no bed into one, nor twice along one wall.
          const twice = c.models && [...c.models, ...out.beds].some((r) => overlaps(bed, r));
          if (t - start >= SHORT && !twice) {
            out.beds.push(bed);
            row(c.key, 1000 + 700 * ri + 37 * i, at(start, deep * 0.5), d, t - start, deep, (s) => cap(start + s), out.plants);
          }
          start = -1;
          if (t + STEP > len) break;
        }
      }
    });
  }
  // A round bed on the lawn before the house, with one taller plant and low ones round it.
  if (h(411) < ROUND_BED) {
    const all = c.rings.flat();
    const across: Pt = [-c.front[1], c.front[0]];
    const f = Math.max(...all.map((p) => p[0] * c.front[0] + p[1] * c.front[1]));
    const s = all.map((p) => p[0] * across[0] + p[1] * across[1]);
    const [s0, s1] = [Math.min(...s), Math.max(...s)];
    const r = 0.75 + 0.45 * h(412);
    for (let k = 0; k < 8; k++) {
      const df = f + r + 1.6 + 4 * h(420 + k);
      const ds = s0 + (s1 - s0) * h(430 + k);
      const [x, z]: Pt = [c.front[0] * df + across[0] * ds, c.front[1] * df + across[1] * ds];
      const ring = Array.from({ length: 12 }, (_, i) => [r3(x + Math.cos((i * Math.PI) / 6) * r * (0.94 + 0.12 * h(440 + i))), r3(z + Math.sin((i * Math.PI) / 6) * r * (0.94 + 0.12 * h(440 + i)))] as Pt);
      if (!c.clear(ring, 0.5, true, 0.4)) continue;
      out.beds.push(ring);
      const column = h(413) < 0.45;
      out.plants.push({ kind: column ? Plant.Column : h(414) < 0.5 ? Plant.Grass : Plant.Shrub, x: r3(x), z: r3(z), h: r3(column ? 1.7 + 1.1 * h(415) : 1.1 + 0.4 * h(415)), w: r3(column ? 0.7 + 0.2 * h(416) : 1 + 0.2 * h(416)), turn: r3(h(417) * 6.283), tone: r3(h(418)) });
      const n = 4 + Math.floor(3 * h(419));
      for (let i = 0; i < n; i++) {
        const a = ((i + 0.6 * h(450 + i)) / n) * 2 * Math.PI;
        const ball = h(409) < 0.35;
        const tall = ball ? 0.36 + 0.1 * h(460 + i) : 0.22 + 0.16 * h(460 + i);
        out.plants.push({ kind: ball ? Plant.Ball : Plant.Mound, x: r3(x + Math.cos(a) * r * 0.68), z: r3(z + Math.sin(a) * r * 0.68), h: r3(tall), w: r3(ball ? tall : 0.42 + 0.2 * h(470 + i)), turn: r3(a), tone: r3(h(480 + i)) });
      }
      break;
    }
  }
  return out;
}

/**
 * The bed behind a low garden wall or a mesh fence along the street (world/plots.ts `lines`): on its garden's side, where
 * the ground is free lawn. `onStreet` says which side that is.
 */
export function edgeBeds(lines: { kind: FrontKind; key: number; pts: Pt[] }[], clear: FrontContext['clear'], onStreet: (x: number, z: number) => boolean): FrontGarden {
  const out: FrontGarden = { beds: [], plants: [] };
  lines.forEach((line, li) => {
    if ((line.kind !== 'wall' && line.kind !== 'mesh') || line.key < 0 || stable(line.key, 501) > EDGE_BED) return;
    for (let i = 0; i + 1 < line.pts.length; i++) {
      const [p, q] = [line.pts[i], line.pts[i + 1]];
      const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (len < SHORT + 0.6) continue;
      const d: Pt = [(q[0] - p[0]) / len, (q[1] - p[1]) / len];
      const [mx, mz] = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
      const side = [1, -1].find((s) => [0.8, 1.6].some((o) => onStreet(mx - d[1] * s * o, mz + d[0] * s * o)) && ![0.8, 1.6].some((o) => onStreet(mx + d[1] * s * o, mz - d[0] * s * o)));
      if (!side) continue;
      const deep = 0.6 + 0.25 * stable(line.key, 502);
      const at = (t: number, o: number): Pt => [r3(p[0] + d[0] * t + d[1] * side * o), r3(p[1] + d[1] * t - d[0] * side * o)];
      let start = -1;
      for (let t = 0.3; ; t += STEP) {
        const ok = t + STEP <= len - 0.3 && clear([at(t, 0.42), at(t + STEP, 0.42), at(t + STEP, 0.2 + deep), at(t, 0.2 + deep)], 0, true, 0.25);
        if (ok && start < 0) start = t;
        if (!ok && start >= 0) {
          if (t - start >= SHORT) {
            out.beds.push([at(start, 0.18), at(t, 0.18), at(t, 0.18 + deep), at(start, 0.18 + deep)]);
            row(line.key, 3000 + 61 * i + 7 * (li % 5), at(start, 0.18 + deep / 2), d, t - start, deep, () => 0.95, out.plants);
          }
          start = -1;
        }
        if (t + STEP > len) break;
      }
    }
  });
  return out;
}

/** Whether a plant stands on a bed of `beds` (for the test). */
export const onBed = (beds: Pt[][], x: number, z: number, margin = 0.35): boolean => beds.some((b) => inside(b, x, z) || toRing(b, x, z) < margin);
