import * as THREE from 'three';

/**
 * How a tree branches, for the leaf-card trees (world/cardTrees.ts): the limbs off the trunk, the branches off those
 * and the branchlets off those, as curves with their thickness, in the crown's own units (1 across, HEIGHT up from its
 * middle). Grown, not drawn: every shoot runs on from its parent at its kind's angle, wanders a little each step, turns
 * towards the light (or hangs, a birch's) and ends at the crown's outline; a child is always thinner than the wood it
 * leaves. Until 16 Dec 2026 a bare crown was four or five limbs with loose sprays of twigs round them: against a winter
 * sky you saw specks on sticks.
 *
 * The near and the far crown of a shape take the same skeleton, so a tree keeps its outline where one takes over from
 * the other; the far one only draws its thick wood.
 */

type V = THREE.Vector3;

/** One length of wood: its points from its foot to its tip, each with its radius. `level`: 0 the stem, 1 a limb, 2 a branch, 3 a branchlet. */
export interface Shoot {
  points: V[];
  radii: number[];
  level: number;
}

export interface Growth {
  /** Pseudo-random, 0 to 1 */
  rand: () => number;
  /** Whether a point lies within the crown's outline */
  inside: (p: V) => boolean;
}

const UP = new THREE.Vector3(0, 1, 0);

/** A point (and the way it runs there) at `t` (0 foot, 1 tip) along a shoot, with its radius. */
export function onShoot(s: Shoot, t: number): { at: V; dir: V; r: number } {
  const f = THREE.MathUtils.clamp(t, 0, 1) * (s.points.length - 1);
  const i = Math.min(s.points.length - 2, Math.floor(f));
  const k = f - i;
  return {
    at: s.points[i].clone().lerp(s.points[i + 1], k),
    dir: s.points[i + 1].clone().sub(s.points[i]).normalize(),
    r: s.radii[i] + (s.radii[i + 1] - s.radii[i]) * k,
  };
}

/**
 * Grow one shoot: `length` from `foot` along `dir`, in `steps`, each wandering up to `wander` radians off the last and
 * turned by `tropism` (per step, towards the sky; under 0 towards the ground). Its wood tapers from `r0` to `r1`, quicker
 * at its end, as a shoot's does.
 */
export function shoot(g: Growth, foot: V, dir: V, length: number, r0: number, r1: number, steps: number, wander: number, tropism: number, level: number): Shoot {
  const points = [foot.clone()];
  const radii = [r0];
  const d = dir.clone().normalize();
  const step = length / steps;
  const turn = new THREE.Vector3();
  for (let i = 1; i <= steps; i++) {
    turn.set(g.rand() - 0.5, g.rand() - 0.5, g.rand() - 0.5).multiplyScalar(2 * wander);
    d.add(turn).addScaledVector(UP, tropism).normalize();
    points.push(points[i - 1].clone().addScaledVector(d, step));
    const t = i / steps;
    radii.push(r1 + (r0 - r1) * (1 - Math.pow(t, 1.25)));
  }
  return { points, radii, level };
}

/** A way off `dir` at `angle`, turned `roll` round it. */
export function offAt(dir: V, angle: number, roll: number): V {
  const side = (Math.abs(dir.y) > 0.95 ? new THREE.Vector3(1, 0, 0) : UP.clone()).cross(dir).normalize();
  const over = dir.clone().cross(side).normalize();
  return dir.clone().multiplyScalar(Math.cos(angle))
    .addScaledVector(side, Math.sin(angle) * Math.cos(roll))
    .addScaledVector(over, Math.sin(angle) * Math.sin(roll)).normalize();
}

/** How far it is from `at` along `dir` to the crown's outline (found by halving; 0 outside it). */
export function roomTo(g: Growth, at: V, dir: V): number {
  const p = new THREE.Vector3();
  const inside = (k: number) => g.inside(p.copy(at).addScaledVector(dir, k));
  if (!inside(0)) return 0;
  let lo = 0;
  let hi = 8;
  for (let i = 0; i < 12; i++) {
    const mid = (lo + hi) / 2;
    if (inside(mid)) lo = mid;
    else hi = mid;
  }
  return lo;
}

/** What side shoots a length of wood carries. */
export interface Fork {
  count: number;
  /** Where along the parent the first leaves it (0 to 1); the rest spread to its tip */
  from: number;
  /** Radians off the parent: at its foot and at its tip (the tips' shoots run closer along) */
  angle: [number, number];
  /** The longest they get, at the parent's foot and at its tip; never past the crown's outline by more than a little */
  length: [number, number];
  steps: number;
  wander: number;
  tropism: number;
  /** Their thickness at the foot as a share of the parent's there, and at their tip (radius) */
  thick: number;
  tip: number;
  /** Their share of the room left to the outline they may fill (about 1) */
  fill: number;
  /** Flattened towards the level (0 none, 1 flat): a beech's and a fruit tree's branches lie out in shelves */
  flat?: number;
}

/** The side shoots of `parent`, one after another round it (the golden angle, as leaves and buds stand), each its own. */
export function fork(g: Growth, parent: Shoot, f: Fork): Shoot[] {
  const out: Shoot[] = [];
  const roll0 = g.rand() * Math.PI * 2;
  for (let i = 0; i < f.count; i++) {
    const s = (i + 0.25 + g.rand() * 0.5) / f.count;
    const t = f.from + (1 - f.from) * s * 0.97;
    const { at, dir, r } = onShoot(parent, t);
    const angle = (f.angle[0] + (f.angle[1] - f.angle[0]) * s) * (0.8 + g.rand() * 0.4);
    const way = offAt(dir, angle, roll0 + i * 2.39996 + (g.rand() - 0.5) * 0.9);
    if (f.flat) {
      way.y *= 1 - f.flat;
      way.normalize();
    }
    const room = roomTo(g, at, way) * f.fill;
    const want = (f.length[0] + (f.length[1] - f.length[0]) * s) * (0.75 + g.rand() * 0.5);
    const length = Math.min(want, Math.max(room, want * 0.3));
    out.push(shoot(g, at, way, length, Math.max(r * f.thick, f.tip), f.tip, f.steps, f.wander, f.tropism, parent.level + 1));
  }
  return out;
}

/** Somewhere to put a tube's corners: the crown's parts (world/cardTrees.ts). */
export interface Corners {
  idx: number[];
  vertex(p: V, n: V, u: number, v: number, c: THREE.Color): number;
  /** The tube's radius at each corner, for the material to keep a thin branch a pixel wide far off (world/leafCards.ts barkMaterial) */
  readonly radii: number[];
}

/**
 * A shoot as a tube, `sides` round, without a seam between its lengths (each ring of corners shared, its faces lit round).
 * `colour(p, r)`: the bark's at a point and thickness. The bark runs round it `u` and up it by its length.
 */
export function tube(out: Corners, s: Shoot, sides: number, u: [number, number], colour: (p: V, r: number) => THREE.Color): void {
  const n = s.points.length;
  const x = new THREE.Vector3();
  const y = new THREE.Vector3();
  const axis = new THREE.Vector3();
  let v = 0;
  let last: number[] = [];
  for (let i = 0; i < n; i++) {
    axis.copy(s.points[Math.min(n - 1, i + 1)]).sub(s.points[Math.max(0, i - 1)]).normalize();
    // Carried along from ring to ring, so the tube doesn't twist.
    if (i === 0) x.copy(Math.abs(axis.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : UP);
    x.addScaledVector(axis, -x.dot(axis)).normalize();
    y.copy(axis).cross(x).normalize();
    if (i > 0) v += s.points[i].distanceTo(s.points[i - 1]) * 3;
    const c = colour(s.points[i], s.radii[i]);
    const ring: number[] = [];
    for (let k = 0; k <= sides; k++) {
      const a = (k / sides) * Math.PI * 2;
      const normal = x.clone().multiplyScalar(Math.cos(a)).addScaledVector(y, Math.sin(a));
      out.radii.push(s.radii[i]);
      ring.push(out.vertex(s.points[i].clone().addScaledVector(normal, s.radii[i]), normal, u[0] + (u[1] - u[0]) * (k / sides), v, c));
    }
    for (let k = 0; i > 0 && k < sides; k++) out.idx.push(last[k], last[k + 1], ring[k + 1], last[k], ring[k + 1], ring[k]);
    last = ring;
  }
}
