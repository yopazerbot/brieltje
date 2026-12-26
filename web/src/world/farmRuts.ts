import * as THREE from 'three';
import type { Prism, Surroundings } from './houseData';

/**
 * The farm tracks' shapes (world/farmTracks.ts draws them): which of the data's blocks are a wheel's rut, their two
 * sides, and the geometry that tells the shader how far in from its edge and how far along the rut a spot is.
 */

/** A rut's half width in the data, and how far past it the worn edge may wander (metres). */
export const HALF = 0.275;
export const EDGE = 0.13;
/** Metres between the ruts' stations, for the relief. */
const STEP = 1.3;
/** How long an end cut at a sharp angle is at most (metres). */
const SLANT = 3;
/** Metres over the lawn. */
const LIFT = 0.018;
/** Metres a square of them is wide. */
const SQUARE = 200;
/** Metres between two ruts' ends that are one rut, cut in two at a border of the data's tiles. */
const MEET = 0.9;

type P = [number, number];

/** An outline's length, and its width if it is a thin strip (twice its area over its length). */
function measure(ring: P[]): { round: number; wide: number } {
  let area = 0;
  let round = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    area += ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
    round += Math.hypot(ring[i][0] - ring[j][0], ring[i][1] - ring[j][1]);
  }
  return { round, wide: Math.abs(area) / round };
}

/** A track's strip: long, and as wide all along as a wheel's rut (a worn patch in a yard is a track too in the data: not these). */
export function isRut(ring: P[]): boolean {
  const { round, wide } = measure(ring);
  return round > 8 && wide > 0.44 && wide < 0.62;
}

/**
 * A strip's two long sides, each from one end to the other in the same direction, `STEP` apart at most: [x, z, inward x,
 * inward z, metres along], the inward step as long as keeps the strip's width in a bend. Its ends are the two short edges
 * across it, square or slanting (the data is cut at its tiles' borders, also at a sharp angle); one cut to a point ends in
 * that corner.
 */
export function sides(ring: P[]): [number, number, number, number, number][][] {
  const n = ring.length;
  const at = (i: number) => ring[((i % n) + n) % n];
  const dir = (i: number): P => {
    const [a, b] = [at(i), at(i + 1)];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
  };
  const ends: { i: number; square: number }[] = [];
  for (let i = 0; i < n; i++) {
    const [a, b] = [at(i), at(i + 1)];
    if (Math.abs(Math.hypot(b[0] - a[0], b[1] - a[1]) - 2 * HALF - 0.03) > 0.16) continue;
    const [p, q, r] = [dir(i - 1), dir(i), dir(i + 1)];
    ends.push({ i, square: Math.abs(p[0] * q[0] + p[1] * q[1]) + Math.abs(q[0] * r[0] + q[1] * r[1]) });
  }
  ends.sort((a, b) => a.square - b.square);
  let [e0, e1] = [-1, -1];
  if (ends.length && ends[0].square < 0.5) [e0, e1] = [ends[0].i, ends[1] && ends[1].square < 1.2 ? ends[1].i : -1];
  else {
    // Neither end is square: the two short edges round which the outline turns back, with the sides nearest to equally long.
    const turn = (i: number) => {
      const [a, b] = [dir(i - 1), dir(i)];
      return Math.atan2(a[0] * b[1] - a[1] * b[0], a[0] * b[0] + a[1] * b[1]);
    };
    const far = [0];
    for (let i = 0; i < n; i++) far.push(far[i] + Math.hypot(at(i + 1)[0] - at(i)[0], at(i + 1)[1] - at(i)[1]));
    const back = Array.from({ length: n }, (_, i) => i).filter((i) => far[i + 1] - far[i] < SLANT && Math.abs(turn(i) + turn(i + 1)) > 2.6);
    let least = 0.12 * far[n];
    for (const a of back) {
      for (const b of back) {
        const off = b > a + 1 ? Math.abs(far[b] - far[a + 1] - (far[n] - far[b + 1] + far[a])) : Infinity;
        if (off < least) [least, e0, e1] = [off, a, b];
      }
    }
    if (e0 < 0) return [];
  }
  let to = e1 + 1; // where the second side starts
  if (e1 < 0) {
    e1 = to = Array.from({ length: n }, (_, i) => i).findIndex((i) => dir(i - 1)[0] * dir(i)[0] + dir(i - 1)[1] * dir(i)[1] < -0.75);
    if (e1 < 0) return [];
  }
  if (e1 < e0) {
    e1 += n;
    to += n;
  }
  let turn = 0;
  for (let i = 0; i < n; i++) turn += at(i)[0] * at(i + 1)[1] - at(i + 1)[0] * at(i)[1];
  const hand = Math.sign(turn) || 1; // which side of an edge the strip lies on
  const side = (from: number, to: number) => {
    const out: [number, number, number, number, number][] = [];
    let along = 0;
    for (let i = from; i <= to; i++) {
      // The corner's inward direction, between those of the edges it joins (its end's own, at an end).
      const a = i > from ? dir(i - 1) : dir(i);
      const b = i < to ? dir(i) : dir(i - 1);
      const l = Math.max(0.8, (Math.hypot(a[0] + b[0], a[1] + b[1]) ** 2) / 2); // 2 straight on, 1 at a square corner
      const [nx, nz] = [(-(a[1] + b[1]) * hand) / l, ((a[0] + b[0]) * hand) / l];
      const [x, z] = at(i);
      const was = out[out.length - 1];
      if (was) {
        const far = Math.hypot(x - was[0], z - was[1]);
        const more = Math.ceil(far / STEP);
        for (let k = 1; k < more; k++) {
          const t = k / more;
          out.push([was[0] + (x - was[0]) * t, was[1] + (z - was[1]) * t, was[2] + (nx - was[2]) * t, was[3] + (nz - was[3]) * t, along + far * t]);
        }
        along += far;
      }
      out.push([x, z, nx, nz, along]);
    }
    return out;
  };
  const one = side(e0 + 1, e1);
  const other = side(to, e0 + n);
  // The second side runs back: told from its other end, so the tread and the puddles meet in the middle.
  const long = other.length ? other[other.length - 1][4] : 0;
  return [one, other.map(([x, z, nx, nz, s]) => [x, z, nx, nz, long - s] as [number, number, number, number, number])];
}

const known = new WeakMap<P[], ReturnType<typeof sides>>();
/** A strip's sides, worked out once: each square asks where every other strip ends. */
function sidesOf(ring: P[]): ReturnType<typeof sides> {
  let two = known.get(ring);
  if (!two) known.set(ring, (two = sides(ring)));
  return two;
}

/** The ruts among the blocks to draw, taken out of them (with the odd corner of one that a tile's border cut off). */
export function takeRuts(village: Pick<Surroundings, 'prisms'>): P[][] {
  const ruts: P[][] = [];
  village.prisms = village.prisms?.filter((p: Prism) => {
    const ring = p.p[0] as P[];
    if (p.m !== 'track' || p.p.length !== 1 || measure(ring).wide > 0.62) return true;
    if (isRut(ring) && sidesOf(ring).length) ruts.push(ring);
    return false;
  });
  return ruts;
}

/** The ruts in squares of the map, so only those near are drawn. */
export function bySquare(ruts: P[][]): P[][][] {
  const squares = new Map<string, P[][]>();
  for (const ring of ruts) {
    const [x, z] = [0, 1].map((k) => Math.floor(ring.reduce((sum, p) => sum + p[k], 0) / ring.length / SQUARE));
    const key = `${x},${z}`;
    squares.get(key)?.push(ring) ?? squares.set(key, [ring]);
  }
  return [...squares.values()];
}

/**
 * Trodden spots in the same earth as the ruts (the jumping course's, before and after its fences: world/jumpPlace.ts worn):
 * ovals of [x, z, way (rad), half its length, half its width, how bare (0..1)], bare in the middle and ragged at the edge,
 * without a wheel's tread.
 */
export function patchGeometry(spots: readonly (readonly [number, number, number, number, number, number])[], height: (x: number, z: number) => number): THREE.BufferGeometry {
  const pos: number[] = [], uv: number[] = [], rut: number[] = [], idx: number[] = [], N = 18, R = [0, 0.4, 0.72, 1];
  spots.forEach(([x, z, way, long, wide, bare], s) => {
    const first = pos.length / 3, [sin, cos] = [Math.sin(way), Math.cos(way)];
    R.forEach((r, k) => {
      for (let i = 0; i < (k ? N : 1); i++) {
        // No two the same: the edge goes in and out a little.
        const a = (i / N) * Math.PI * 2, off = r * (1 + 0.13 * Math.sin(a * 2 + s * 1.7) + 0.08 * Math.sin(a * 5 + s * 2.9));
        const f = Math.cos(a) * long * off, q = Math.sin(a) * wide * off, px = x + sin * f - cos * q, pz = z + cos * f + sin * q;
        const into = (EDGE + HALF) * (1 - r) * 1.15;
        pos.push(px, height(px, pz) + LIFT, pz);
        uv.push(px, pz);
        rut.push(into, -(EDGE + HALF - into) * 1.2, bare * (1 - 0.45 * r * r)); // (along so that the shader's tread bars come out flat)
      }
    });
    const at = (k: number, i: number) => first + (k ? 1 + (k - 1) * N + (i % N) : 0);
    for (let i = 0; i < N; i++) {
      idx.push(at(0, 0), at(1, i), at(1, i + 1));
      for (let k = 1; k < R.length - 1; k++) idx.push(at(k, i), at(k + 1, i), at(k + 1, i + 1), at(k, i), at(k + 1, i + 1), at(k, i + 1));
    }
  });
  return finish(pos, uv, rut, idx);
}

/** `ruts` as one shape. `height` the ground's; `paved`: whether a road or a drive lies at a spot (the track ends in it); `all`: every rut there is, for where one goes on in another. */
export function rutGeometry(ruts: P[][], height: (x: number, z: number) => number, paved: (x: number, z: number) => boolean, all = ruts): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  /** Metres in from the outer edge, metres along, how much of it is there (0 on a road) */
  const rut: number[] = [];
  const idx: number[] = [];
  const lines = ruts.map(sidesOf);
  // The middle of every strip's two ends: where two meet, at a border of the data's tiles, the rut goes on.
  const endsOf = (two: ReturnType<typeof sides>) => [-1, 1].map((way) => {
    const tips = two.map((line) => line.reduce((best, q) => (q[4] * way > best[4] * way ? q : best)));
    return [(tips[0][0] + tips[1][0]) / 2, (tips[0][1] + tips[1][1]) / 2] as P;
  });
  const ends = lines.map(endsOf);
  // Every rut's ends in squares as wide as two ends may lie apart: each asks the nine round it, not all there are.
  const tips = new Map<string, { q: P; ring: P[] }[]>();
  const square = (x: number, z: number, dx = 0, dz = 0) => `${Math.floor(x / MEET) + dx},${Math.floor(z / MEET) + dz}`;
  all.forEach((ring, o) => {
    for (const q of all === ruts ? ends[o] : endsOf(sidesOf(ring))) {
      const key = square(q[0], q[1]);
      tips.get(key)?.push({ q, ring }) ?? tips.set(key, [{ q, ring }]);
    }
  });
  const meets = (x: number, z: number, own: P[]): boolean => {
    for (let dx = -1; dx < 2; dx++) for (let dz = -1; dz < 2; dz++) {
      if (tips.get(square(x, z, dx, dz))?.some(({ q, ring }) => ring !== own && Math.hypot(q[0] - x, q[1] - z) < MEET)) return true;
    }
    return false;
  };
  ruts.forEach((ring, r) => {
    const goesOn = ends[r].map(([x, z]) => meets(x, z, ring));
    for (const line of lines[r]) {
      const end = Math.max(...line.map((q) => q[4]));
      line.forEach(([x, z, nx, nz, s], k) => {
        const here = pos.length / 3;
        // Fading out over its last metre and where it comes onto a road.
        const left = Math.min(goesOn[0] ? 9 : s, goesOn[1] ? 9 : end - s);
        const there = paved(x + nx * HALF, z + nz * HALF) ? 0 : Math.min(1, 0.15 + left / 1.2);
        // (The halves a finger over each other in the middle: no line of grass between them.)
        for (const [d, into] of [[0, -EDGE], [EDGE + HALF, HALF + 0.015]] as const) {
          const [px, pz] = [x + nx * into, z + nz * into];
          pos.push(px, height(px, pz) + LIFT, pz);
          uv.push(px, pz);
          rut.push(d, s, there);
        }
        if (k) idx.push(here - 2, here - 1, here, here, here - 1, here + 1);
      });
    }
  });
  return finish(pos, uv, rut, idx);
}

function finish(pos: number[], uv: number[], rut: number[], idx: number[]): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('rut', new THREE.Float32BufferAttribute(rut, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  geo.setIndex(idx);
  // Both sides wind their own way round: every triangle turned to face up.
  const a = geo.index!.array;
  for (let i = 0; i < a.length; i += 3) {
    const [p, q, s] = [a[i] * 3, a[i + 1] * 3, a[i + 2] * 3];
    if ((pos[q + 2] - pos[p + 2]) * (pos[s] - pos[p]) - (pos[q] - pos[p]) * (pos[s + 2] - pos[p + 2]) < 0) [a[i + 1], a[i + 2]] = [a[i + 2], a[i + 1]];
  }
  return geo;
}
