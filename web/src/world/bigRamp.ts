import * as THREE from 'three';
import { climbLine, climbTop, HALF_CLIMB, HALF_RUN, LANDING, LAND_TO, landTop, legs, LIP, onRun, PLATFORM, POSTS, rails, RAILS_TO, runSlope, runTop, runWay } from '../../shared/bigRamp.mjs';
import type { Woodwork } from './trail';

/**
 * The big ramp of the track in the woods as it is drawn (shared/bigRamp.mjs has its shape), in the track's own wood
 * (world/trail.ts Woodwork): planks across on two beams, round legs with a cross between them, rails, the platform between
 * the trunks, the kicker with its painted lip, and the landing's walls of stacked logs. Its earth is the track's.
 */

type V3 = [number, number, number];
const POST = '#7b6a55';
const DARK = '#6f5f4c';
const PAINT = '#d9a21b';
const LOG = '#7a644c';
/** A plank's width with its gap (m), and how far its middle lies under what one stands on. */
const PLANK = 0.19;
const DOWN = 0.022;

/** `base`: the flat ground's height; `ground(x, z)`: the relief over it. `few`: a phone and Low. */
export function rampWood(w: Woodwork, base: number, ground: (x: number, z: number) => number, few: boolean): void {
  const climb = climbLine();
  const wide = few ? PLANK * 1.6 : PLANK;

  // ---- the planks: up the boardwalk, over the platform, down the run
  /** One plank at `s`: its middle, the way it goes there, how steep, and half its length. */
  const plank = (x: number, z: number, y: number, dx: number, dz: number, slope: number, half: number, across: number, colour?: string) => {
    const l = Math.hypot(1, slope);
    const side = new THREE.Vector3(dx / l, slope / l, dz / l);
    const at = (t: number): V3 => [x - dz * t, base + y - DOWN, z + dx * t];
    w.board(at(-half - 0.05), at(half + 0.05), across * l * 0.95, 0.044, side, colour);
  };
  const from = 1.4; // on the start's own deck it has no planks
  const n = Math.round((climb.long - 0.6 - from) / wide);
  for (let i = 0; i < n; i++) {
    const s = from + (i + 0.5) * ((climb.long - 0.6 - from) / n);
    const [x, z, dx, dz] = climb.at(s);
    if (onPlatform(x, z, dx, dz)) continue;
    plank(x, z, climbTop(s) + (s < 3 ? 0.004 : 0), dx, dz, (climbTop(s + 0.1) - climbTop(s - 0.1)) / 0.2, HALF_CLIMB, (climb.long - 0.6 - from) / n);
  }
  const [rx, rz] = runWay();
  const over = Math.round(PLATFORM.long / wide);
  for (let i = 0; i < over; i++) plank(...onRun(((i + 0.5) * PLATFORM.long) / over), PLATFORM.y, rx, rz, 0, PLATFORM.half, PLATFORM.long / over);
  const m = Math.round((LIP - PLATFORM.long) / wide);
  for (let i = 0; i < m; i++) {
    const step = (LIP - PLATFORM.long) / m;
    const u = PLATFORM.long + (i + 0.5) * step;
    // Its edge up there and its lip are painted: where it begins, and where it ends.
    plank(...onRun(u), runTop(u), rx, rz, runSlope(u), HALF_RUN, step, i === 0 || i >= m - 2 ? PAINT : undefined);
  }

  // ---- the beams under them, along both sides
  const beam = (list: V3[], r: number) => { for (let i = 1; i < list.length; i++) w.pole(list[i - 1], list[i], r, r, POST, 7); };
  for (const t of [-HALF_CLIMB + 0.1, HALF_CLIMB - 0.1]) {
    const list: V3[] = [];
    for (let s = 2.4; s < climb.long - 1.6; s += few ? 2.9 : 1.45) {
      const [x, z, dx, dz] = climb.at(s);
      list.push([x - dz * t, base + climbTop(s) - 0.13, z + dx * t]);
    }
    beam(list, 0.085);
  }
  for (const t of [-1.75, -0.6, 0.6, 1.75]) beam([0.05, PLATFORM.long - 0.05].map((u) => at(u, t, PLATFORM.y - 0.14)), 0.09);
  for (const u of [0.16, PLATFORM.long / 2, PLATFORM.long - 0.16]) beam([-PLATFORM.half - 0.1, PLATFORM.half + 0.1].map((t) => at(u, t, PLATFORM.y - 0.31)), 0.1);
  for (const t of [-HALF_RUN + 0.1, HALF_RUN - 0.1]) {
    const list: V3[] = [];
    for (let u = PLATFORM.long; u < LIP; u += few ? 1.6 : 0.8) list.push(at(u, t, runTop(u) - 0.15));
    list.push(at(LIP - 0.02, t, runTop(LIP) - 0.15));
    beam(list, 0.09);
  }

  // ---- its legs, two by two with a cross between them
  const all = legs(ground);
  const foot = ([x, z]: readonly number[]) => base + ground(x, z);
  for (const [x, z, top, r] of all) w.pole([x, base + ground(x, z) - 0.4, z], [x, base + top, z], r * 1.08, r * 0.94, POST, 9, 0.04);
  const near = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  for (let i = 0; i + 1 < all.length; i++) {
    const [a, b] = [all[i], all[i + 1]];
    const d = near(a, b);
    if (d > 4 || Math.abs(a[2] - b[2]) > 0.3) continue;
    const low = Math.max(foot(a), foot(b)) + 0.5;
    const high = base + Math.min(a[2], b[2]) - 0.1;
    // A cross every so many metres up: the tall ones have two or three over each other.
    const rows = Math.max(1, Math.round((high - low) / 3.4));
    if (high - low < 1) continue;
    for (let k = 0; k < rows; k++) {
      const [y0, y1] = [low + ((high - low) * k) / rows, low + ((high - low) * (k + 1)) / rows - 0.12];
      w.pole([a[0], y0, a[1]], [b[0], y1, b[1]], 0.045, 0.042, DARK, 6);
      if (!few) w.pole([b[0], y0, b[1]], [a[0], y1, a[1]], 0.045, 0.042, DARK, 6);
      if (k) w.pole([a[0], y0 - 0.06, a[1]], [b[0], y0 - 0.06, b[1]], 0.05, 0.05, DARK, 6);
    }
    // And one slanting on to the next two, so that the whole of it stands firm.
    const next = all.slice(i + 2).find((c) => near(a, c) < 3.6 && near(b, c) > near(a, c));
    if (!few && next && i % 4 === 0 && high - low > 2.4) w.pole([a[0], low + 0.2, a[1]], [next[0], base + next[2] - 0.25, next[1]], 0.045, 0.042, DARK, 6);
  }

  // ---- rails: a post every other metre, a pole on top and one half-way
  for (const row of rails()) {
    const keep = row.filter((_, i) => i % 2 === 0 || i === row.length - 1);
    keep.forEach(([x, z, y], i) => {
      w.pole([x, base + y - 0.24, z], [x, base + y + 1.02, z], 0.045, 0.04, POST, 7);
      if (!i) return;
      const [px, pz, py] = keep[i - 1];
      for (const up of few ? [1.0, 0.52] : [1.0, 0.68, 0.36]) w.pole([px, base + py + up, pz], [x, base + y + up, z], up === 1 ? 0.042 : 0.03, up === 1 ? 0.04 : 0.03, POST, 6);
    });
  }
  // A low kerb further down the run, to the lip.
  for (const t of [-HALF_RUN, HALF_RUN]) {
    const list: V3[] = [];
    for (let u = RAILS_TO; u < LIP; u += few ? 2 : 1) list.push(at(u, t, runTop(u) + 0.05));
    list.push(at(LIP, t, runTop(LIP) + 0.05));
    beam(list, 0.05);
  }

  // ---- its foot: two posts a quad doesn't fit between, and a board that shows what is up there
  {
    const [x, z, dx, dz] = climb.at(POSTS.s);
    const y = base + climbTop(POSTS.s);
    for (const t of [-POSTS.t, POSTS.t]) {
      const [px, pz] = [x - dz * t, z + dx * t];
      w.pole([px, y - 0.4, pz], [px, y + POSTS.h - 0.2, pz], POSTS.r, POSTS.r, POST, 9, 0.03);
      w.pole([px, y + POSTS.h - 0.2, pz], [px, y + POSTS.h, pz], POSTS.r * 1.02, POSTS.r * 0.9, PAINT, 9, 0.02);
    }
    sign(w, x, z, dx, dz, base + ground(x, z));
  }

  // ---- the landing: its front and its sides of logs lying on each other, upright ones before them, a pole along the top
  const start = LIP + LANDING.at;
  const out = LANDING.half + 0.12;
  const thick = 0.24;
  const lie = (u: number, t: number, up: number): V3 => {
    const [x, z] = onRun(u, t);
    return [x, base + ground(...onRun(Math.max(start, u), 0)) + up, z];
  };
  const top = LANDING.h - 0.06;
  for (let k = 0; (k + 0.5) * thick < top + 0.1; k++) {
    const y = Math.min(top, (k + 0.5) * thick);
    w.pole(lie(start - 0.12, -out - 0.22, y), lie(start - 0.12, out + 0.22, y), 0.13, 0.12, LOG, 9, 0.05);
    // Along the side as far as the earth stands higher than this one.
    let to = start;
    while (to < LAND_TO && landTop(to - start) > y + 0.02) to += 0.25;
    // (over ground that falls away: in lengths, each at its own height)
    for (const side of [-1, 1]) {
      for (let u = start - 0.36; u < to - 0.3; u += 4.4) w.pole(lie(u, side * out, y), lie(Math.min(to, u + 4.4), side * out, y), 0.12, 0.125, LOG, 9, 0.05);
    }
  }
  for (const side of [-1, 1]) {
    for (let u = start + 0.5; landTop(u - start) > 0.7; u += 2.3) w.pole(lie(u, side * (out + 0.2), -0.4), lie(u, side * (out + 0.2), landTop(u - start) + 0.12), 0.08, 0.075, POST, 8);
    w.pole(lie(start - 0.32, side * (out - 0.5), -0.4), lie(start - 0.32, side * (out - 0.5), LANDING.h + 0.02), 0.085, 0.08, POST, 8);
  }
  // A pole along the top of either side, down to where the earth runs out.
  for (const side of [-1, 1]) {
    const edge: V3[] = [];
    for (let u = start; landTop(u - start) > 0.12; u += few ? 1.6 : 0.8) edge.push(lie(u, side * out, landTop(u - start) + 0.03));
    beam(edge, 0.1);
  }
  w.pole(lie(start - 0.32, 0, -0.4), lie(start - 0.32, 0, LANDING.h + 0.02), 0.085, 0.08, POST, 8);
  // Its front edge painted, as the lip: that is what you have to clear.
  w.pole(lie(start - 0.02, -out, LANDING.h + 0.02), lie(start - 0.02, out, LANDING.h + 0.02), 0.07, 0.07, PAINT, 8, 0.02);

  function at(u: number, t: number, y: number): V3 {
    const [x, z] = onRun(u, t);
    return [x, base + y, z];
  }
}

/** Whether a plank of the boardwalk there would lie in the platform's own. */
function onPlatform(x: number, z: number, dx: number, dz: number): boolean {
  const [ox, oz] = onRun(0);
  const [rx, rz] = runWay();
  return [0, -0.6, 0.6].every((t) => {
    const [px, pz] = [x - dz * t - ox, z + dx * t - oz];
    const [u, v] = [px * rx + pz * rz, -px * rz + pz * rx];
    return u > 0.02 && u < PLATFORM.long - 0.02 && Math.abs(v) < PLATFORM.half - 0.02;
  });
}

/** A board on two posts beside the boardwalk's foot, facing who stands on the start's deck: the ramp in three strokes. */
function sign(w: Woodwork, x: number, z: number, dx: number, dz: number, y: number): void {
  const right = new THREE.Vector3(-dz, 0, dx);
  const out = new THREE.Vector3(-dx, 0, -dz);
  const mid = new THREE.Vector3(x, y + 1.5, z).addScaledVector(right, HALF_CLIMB + 0.85);
  const at = (u: number, v: number, o = 0): V3 => {
    const p = mid.clone().addScaledVector(right, u).addScaledVector(out, o);
    return [p.x, p.y + v, p.z];
  };
  for (const u of [-0.42, 0.42]) {
    const p = at(u, 0, -0.06);
    w.pole([p[0], y - 0.4, p[2]], [p[0], y + 1.95, p[2]], 0.05, 0.045, POST, 8);
    w.solid(p[0], p[2], 0.05, 1.9);
  }
  const up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < 4; i++) w.board(at(-0.55, -0.27 + i * 0.18), at(0.55, -0.27 + i * 0.18), 0.172, 0.028, up, '#6d5b47');
  // (each stroke a thin board, its width across the board)
  const stroke = (a: [number, number], b: [number, number]) => {
    const [du, dv] = [b[0] - a[0], b[1] - a[1]];
    const l = Math.hypot(du, dv);
    const across = right.clone().multiplyScalar(-dv / l).addScaledVector(up, du / l);
    w.board(at(...a, 0.02), at(...b, 0.02), 0.06, 0.012, across, PAINT);
  };
  stroke([-0.46, 0.24], [-0.28, 0.24]);
  stroke([-0.29, 0.25], [-0.08, -0.2]);
  stroke([-0.1, -0.2], [0.05, -0.2]);
  stroke([0.03, -0.21], [0.14, -0.05]);
  stroke([0.2, 0.05], [0.4, 0.18]);
  stroke([0.42, 0.19], [0.27, 0.2]);
  stroke([0.41, 0.2], [0.38, 0.05]);
}
