import * as THREE from 'three';

/**
 * How a zombie strikes, and how it stands at you in between (25 Dec 2026). All of them threw both arms up over their heads,
 * let them drop, and then stood upright with their arms hanging until the next one. Now one strikes with its right hand, one
 * with its left, or it grabs with both: it turns away and its hand goes back (you see it coming, for a quarter of a second and more),
 * then it falls forward into it, the hips first, the chest, the arm last. Between two of them it stays bent at you with its
 * hands clawing by turns.
 *
 * Worked out on each kind's own skeleton from the stance its walk has (world/zombies.ts bakes them into its picture next to
 * the clips of the file), so a kind keeps its own way of standing. The hand is in front of it when the server lets the
 * swipe land (shared/zombies.mjs `impact`, 450 ms); nothing about when or how far it hits is decided here.
 */
export const STRIKES = ['SwipeR', 'SwipeL', 'Grab'] as const;
export type Strike = (typeof STRIKES)[number];
/** s: how long a strike takes (the server's 900 ms), when it lands, and one round of the claws in between */
export const SWIPE_S = 0.9;
export const LANDS = 0.45;
export const REACH_S = 1.6;

export type V3 = readonly [number, number, number];
export type Key<T extends readonly number[]> = readonly [t: number, v: T];

/** Rows of the bone picture kept free per skeleton for climbing (world/climbers.ts bakes them when a Zombies game begins) */
export const CLIMB_ROWS = 75;
/** And of the one who throws stones for its throw (world/hurler.ts), after those: 2.2 s */
export const THROW_ROWS = 67;

/** Which strike a zombie does the `n`th time: each its own order, never the same one three times running. */
export const strikeOf = (id: number, n: number): Strike => STRIKES[(id * 7 + n * (id % 2 ? 1 : 2)) % 3];

/** The keys' value at `t`: through each of them, without swinging past (a flat tangent at a turning point). */
export function along<T extends readonly number[]>(keys: readonly Key<T>[], t: number): number[] {
  const n = keys.length;
  if (t <= keys[0][0]) return [...keys[0][1]];
  if (t >= keys[n - 1][0]) return [...keys[n - 1][1]];
  let i = 0;
  while (keys[i + 1][0] < t) i++;
  const [t0, a] = keys[i], [t1, b] = keys[i + 1], h = t1 - t0, u = (t - t0) / h;
  const slope = (k: number, c: number): number => {
    if (k <= 0 || k >= n - 1) return 0;
    const l = (keys[k][1][c] - keys[k - 1][1][c]) / (keys[k][0] - keys[k - 1][0]);
    const r = (keys[k + 1][1][c] - keys[k][1][c]) / (keys[k + 1][0] - keys[k][0]);
    return l * r <= 0 ? 0 : (2 * l * r) / (l + r);
  };
  const u2 = u * u, u3 = u2 * u;
  return a.map((_, c) => (2 * u3 - 3 * u2 + 1) * a[c] + (u3 - 2 * u2 + u) * h * slope(i, c) + (3 * u2 - 2 * u3) * b[c] + (u3 - u2) * h * slope(i + 1, c));
}

/** A strike with one hand. Its side is +: out to that side, turning to that side takes the hand back. Degrees, and shares of the arm's length. */
const SWIPE = {
  /** The striking hand from its shoulder: out, up, ahead */
  hand: [[0.09, [0.45, 0.25, 0.3]], [0.22, [0.62, 0.42, -0.4]], [0.3, [0.78, 0.36, -0.16]], [0.375, [0.62, 0.2, 0.5]], [LANDS, [0.08, 0.02, 0.97]], [0.53, [-0.44, -0.2, 0.74]], [0.64, [-0.62, -0.44, 0.42]], [0.77, [-0.22, -0.2, 0.62]]] as Key<V3>[],
  /** The other one: held out at you, then thrown back as it turns */
  other: [[0.12, [0.02, 0.06, 0.93]], [0.25, [-0.06, 0.08, 0.95]], [LANDS, [0.42, -0.2, 0.5]], [0.61, [0.6, -0.4, 0.05]], [0.77, [0.25, -0.15, 0.6]]] as Key<V3>[],
  /** Hips, spine, chest: bent ahead, turned to its side, leant to its side */
  hips: [[0, [0, 0, 0]], [0.21, [-3, 12, 0]], [LANDS, [6, -10, 0]], [0.6, [8, -15, 0]], [SWIPE_S, [0, 0, 0]]] as Key<V3>[],
  spine: [[0, [0, 0, 0]], [0.225, [-5, 14, 5]], [LANDS, [8, -12, -4]], [0.62, [12, -18, -6]], [SWIPE_S, [0, 0, 0]]] as Key<V3>[],
  chest: [[0, [0, 0, 0]], [0.24, [-7, 20, 6]], [LANDS, [9, -18, -4]], [0.63, [14, -26, -7]], [SWIPE_S, [0, 0, 0]]] as Key<V3>[],
  /** Its head: how much of the way up to your eyes it looks (0 hanging as it walks .. 1), and tipped to its side */
  head: [[0, [0.6, 0]], [0.25, [0.7, 10]], [LANDS, [1, -6]], [0.63, [1, -9]], [SWIPE_S, [0.6, 0]]] as Key<readonly [number, number]>[],
  /** The hips themselves: to its side, up, ahead (m) */
  go: [[0, [0, 0, 0]], [0.2, [0.03, -0.015, -0.06]], [LANDS, [-0.02, -0.055, 0.14]], [0.6, [-0.03, -0.07, 0.14]], [SWIPE_S, [0, 0, 0]]] as Key<V3>[],
  /** Its hands bent back (+) or clawing (-), the striking one and the other */
  wrist: [[0, [0, 0]], [0.23, [38, -20]], [0.38, [30, -10]], [0.5, [-40, 10]], [0.66, [-30, 0]], [SWIPE_S, [0, 0]]] as Key<readonly [number, number]>[],
};
/** With both: wide open, then shut on you, the head coming along. */
const GRAB = {
  hand: [[0.1, [0.5, 0.3, 0.45]], [0.23, [0.86, 0.3, 0.12]], [0.31, [0.8, 0.24, 0.34]], [LANDS, [0.04, 0.04, 0.95]], [0.56, [-0.18, -0.06, 0.78]], [0.74, [-0.05, -0.12, 0.62]]] as Key<V3>[],
  hips: [[0, [0, 0, 0]], [0.21, [-2, 0, 0]], [LANDS, [8, 0, 0]], [0.62, [9, 0, 0]], [SWIPE_S, [0, 0, 0]]] as Key<V3>[],
  spine: [[0, [0, 0, 0]], [0.225, [-6, 0, 4]], [LANDS, [9, 0, -3]], [0.62, [12, 0, -4]], [SWIPE_S, [0, 0, 0]]] as Key<V3>[],
  chest: [[0, [0, 0, 0]], [0.24, [-8, 0, 5]], [LANDS, [10, 0, -4]], [0.63, [14, 0, -5]], [SWIPE_S, [0, 0, 0]]] as Key<V3>[],
  head: [[0, [0.6, 0]], [0.25, [0.8, 9]], [LANDS, [1, -5]], [0.63, [1, -7]], [SWIPE_S, [0.6, 0]]] as Key<readonly [number, number]>[],
  go: [[0, [0, 0, 0]], [0.2, [0, 0.005, -0.07]], [LANDS, [0, -0.05, 0.16]], [0.6, [0, -0.06, 0.16]], [SWIPE_S, [0, 0, 0]]] as Key<V3>[],
  wrist: [[0, [0, 0]], [0.23, [35, 35]], [0.37, [25, 25]], [0.5, [-35, -35]], [0.7, [-25, -25]], [SWIPE_S, [0, 0]]] as Key<readonly [number, number]>[],
};
/** The front foot steps into it and back: how far ahead and up (m); the heel of the other comes up (degrees). */
const STEP: Key<V3>[] = [[0.2, [0, 0, 0]], [0.3, [0.08, 0.055, 0]], [0.4, [0.15, 0, 4]], [0.47, [0.15, 0, 24]], [0.64, [0.15, 0, 26]], [0.75, [0.08, 0.04, 8]], [0.86, [0, 0, 0]]];

/** A limb: its first bone, the second, and the one at its end; how long both are. */
export interface Limb { a: THREE.Object3D; b: THREE.Object3D; end: THREE.Object3D; la: number; lb: number }

const RAD = Math.PI / 180;
/** Your eyes, from where it stands as it strikes: up and ahead (m); and how far back a neck bends (rad) */
const YOU = { up: 1.62, ahead: 0.95 };
const NECK = 60 * RAD;
/** From the ankle to the tip of the shoe (m) */
const TOE = 0.2;
const _p = new THREE.Vector3(), _q = new THREE.Vector3(), _d = new THREE.Vector3(), _e = new THREE.Vector3(), _pole = new THREE.Vector3();
const _w = new THREE.Quaternion(), _r = new THREE.Quaternion(), _u = new THREE.Quaternion();
const _x = new THREE.Vector3(1, 0, 0), _y = new THREE.Vector3(0, 1, 0), _z = new THREE.Vector3(0, 0, 1);

/** Turns `o` by `q` (in the figure's own axes) on top of how it stands now. */
export function turn(o: THREE.Object3D, q: THREE.Quaternion): void {
  o.getWorldQuaternion(_w).premultiply(q);
  o.quaternion.copy(o.parent!.getWorldQuaternion(_u).invert().multiply(_w));
  o.updateMatrixWorld(true);
}
/** Points `o` so that `child` lies the way of `to` from it. */
function point(o: THREE.Object3D, child: THREE.Object3D, to: THREE.Vector3): void {
  o.getWorldPosition(_p);
  child.getWorldPosition(_q).sub(_p).normalize();
  turn(o, _r.setFromUnitVectors(_q, _d.copy(to).sub(_p).normalize()));
}

/** Two bones to a place, the joint between them out the way of `pole`. */
export function bend(l: Limb, to: THREE.Vector3, pole: THREE.Vector3): void {
  l.a.getWorldPosition(_p);
  const way = to.clone().sub(_p), far = Math.min((l.la + l.lb) * 0.995, Math.max(Math.abs(l.la - l.lb) + 0.02, way.length()));
  way.normalize();
  const out = pole.clone().addScaledVector(way, -pole.dot(way)).normalize();
  const cos = Math.min(1, Math.max(-1, (l.la * l.la + far * far - l.lb * l.lb) / (2 * l.la * far)));
  const end = _p.clone().addScaledVector(way, far);
  const joint = _p.clone().addScaledVector(way, l.la * cos).addScaledVector(out, l.la * Math.sqrt(1 - cos * cos));
  point(l.a, l.b, joint);
  point(l.b, l.end, end);
}

/** One zombie's skeleton standing in its stance: where everything is, to strike from. Put the figure in the stance first. */
export class Striker {
  private hips: THREE.Object3D;
  private line: THREE.Object3D[];
  private shoulders: THREE.Object3D[];
  private arms: Limb[];
  private legs: Limb[];
  private rest: { o: THREE.Object3D; q: THREE.Quaternion }[];
  private hipsAt: THREE.Vector3;
  /** Each hand from its shoulder in the stance, as shares of the arm: to its side, up, ahead */
  readonly held: V3[];
  private ankles: THREE.Vector3[];
  private feet: THREE.Quaternion[];
  /** Which foot is ahead (0 its left) */
  private front: number;
  /** Undoes how the chest's and the head's bone lie when it stands up straight and looks level ahead */
  private level: THREE.Quaternion[];

  /** `inverses`: the skeleton's (boneInverses). Null when a bone is missing (another file). */
  static of(bones: readonly THREE.Object3D[], inverses: readonly THREE.Matrix4[]): Striker | null {
    const named = new Map(bones.map((b) => [b.name.replace(/_\d+$/, '').replace(/[._\s]/g, '').toLowerCase(), b]));
    const all = ['hips', 'spine', 'chest', 'neck', 'head', 'shoulderl', 'shoulderr', 'upperarml', 'upperarmr', 'lowerarml', 'lowerarmr', 'handl', 'handr', 'upperlegl', 'upperlegr', 'lowerlegl', 'lowerlegr', 'footl', 'footr'];
    return all.every((n) => named.get(n)?.parent) ? new Striker((n) => named.get(n)!, all.map((n) => named.get(n)!), (o) => inverses[bones.indexOf(o)]) : null;
  }

  private constructor(get: (n: string) => THREE.Object3D, all: THREE.Object3D[], inverse: (o: THREE.Object3D) => THREE.Matrix4) {
    const at = (o: THREE.Object3D) => o.getWorldPosition(new THREE.Vector3());
    const limb = (a: string, b: string, end: string): Limb => ({ a: get(a), b: get(b), end: get(end), la: at(get(a)).distanceTo(at(get(b))), lb: at(get(b)).distanceTo(at(get(end))) });
    this.hips = get('hips');
    this.line = ['spine', 'chest', 'neck', 'head'].map(get);
    this.level = [1, 3].map((i) => new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().extractRotation(inverse(this.line[i]))));
    this.shoulders = ['shoulderl', 'shoulderr'].map(get);
    this.arms = ['l', 'r'].map((s) => limb('upperarm' + s, 'lowerarm' + s, 'hand' + s));
    this.legs = ['l', 'r'].map((s) => limb('upperleg' + s, 'lowerleg' + s, 'foot' + s));
    this.rest = all.map((o) => ({ o, q: o.quaternion.clone() }));
    this.hipsAt = at(this.hips);
    this.held = this.arms.map((l, i) => {
      const v = at(l.end).sub(at(l.a)).divideScalar(l.la + l.lb);
      return [i ? -v.x : v.x, v.y, v.z];
    });
    this.ankles = this.legs.map((l) => at(l.end));
    this.feet = this.legs.map((l) => l.end.getWorldQuaternion(new THREE.Quaternion()));
    this.front = this.ankles[0].z >= this.ankles[1].z ? 0 : 1;
  }

  /** Puts the bones `t` s into a strike. */
  strike(what: Strike, t: number): void {
    const s = what === 'SwipeR' ? -1 : 1; // its side: its left is +x
    const both = what === 'Grab';
    const T = both ? GRAB : SWIPE;
    const hit = both || s > 0 ? 0 : 1; // the striking arm (0 its left)
    // The hands leave how it held them and come back to it (how it stands at you in between).
    const from = (i: number, keys: readonly Key<V3>[]): number[] => along([[0, this.held[i]], ...keys, [SWIPE_S, this.claw(i, 0)]], t);
    const hands: number[][] = [[], []];
    if (both) {
      hands[0] = from(0, GRAB.hand);
      hands[1] = from(1, GRAB.hand.map(([k, v]) => [k + (k === LANDS ? 0 : 0.02), [v[0], v[1] - 0.06, v[2]]] as const)); // not both alike
    } else {
      hands[hit] = from(hit, SWIPE.hand);
      hands[1 - hit] = from(1 - hit, SWIPE.other);
    }
    const w = along(T.wrist, t);
    const [ahead, up, heel] = along(STEP, t);
    this.put(along(T.go, t), [along(T.hips, t), along(T.spine, t), along(T.chest, t)], along(T.head, t), s, hands, hit ? [w[1], w[0]] : w, [ahead, up, heel]);
  }

  /** At you between two strikes, `t` s into its round: bent ahead, clawing by turns. */
  reach(t: number): void {
    const f = (t / REACH_S) * 2 * Math.PI, a = Math.sin(f), b = Math.cos(f);
    this.put([0.018 * a, -0.02 - 0.008 * Math.cos(2 * f), 0.015], [[2, 3 * a, 0], [4, 4 * a, 2 * a], [6, 6 * a, 3 * b]], [0.6, 7 + 3 * b], 1, [this.claw(0, f), this.claw(1, f)], [-14 - 22 * a, -14 + 22 * a], [0, 0, 0]);
  }

  /** Where hand `i` claws at (f: 0 to a round). */
  private claw(i: number, f: number): V3 {
    const a = Math.sin(f + (i ? 2.9 : 0)), b = Math.cos(f + (i ? 2.9 : 0));
    return [0.04 + 0.07 * b, 0.02 + 0.1 * a, 0.8 + 0.13 * a];
  }

  /**
   * One pose: the hips' own way, how hips, spine and chest bend, the head, the hands, the wrists, the front foot's step and the other's
   * heel (as the keys above have them; `s`: whose side is +). `front`: which foot steps, else the one ahead; `elbows`: which way each points.
   */
  put(go: number[], bends: number[][], head: number[], s: number, hands: readonly (readonly number[])[], wrist: number[], step: number[], { front = this.front, elbows = [] as (readonly number[] | null)[] } = {}): void {
    for (const r of this.rest) r.o.quaternion.copy(r.q);
    const tilt = (v: number[]) => _r.setFromAxisAngle(_y, v[1] * s * RAD).multiply(_u.setFromAxisAngle(_x, v[0] * RAD)).multiply(_u.setFromAxisAngle(_z, -v[2] * s * RAD));
    // The hips: where they go, low enough for both legs.
    const size = this.hipsAt.y / 0.8;
    _e.set(this.hipsAt.x + go[0] * s * size, this.hipsAt.y + go[1] * size, this.hipsAt.z + go[2] * size);
    this.hips.position.copy(this.hips.parent!.worldToLocal(_e.clone()));
    this.hips.updateMatrixWorld(true);
    turn(this.hips, tilt(bends[0]).clone());
    const goal = this.ankles.map((a, i) => {
      const g = a.clone();
      if (i === front) return g.add(_e.set(0, step[1] * size, step[0] * size));
      const h = step[2] * RAD; // on the tip of its shoe, which doesn't bend
      return g.add(_e.set(0, Math.sin(h) * TOE * size, ((1 - Math.cos(h)) * TOE + Math.sin(h) * 0.085) * size));
    });
    let drop = 0;
    this.legs.forEach((l, i) => {
      l.a.getWorldPosition(_p);
      const flat = Math.hypot(_p.x - goal[i].x, _p.z - goal[i].z), long = (l.la + l.lb) * 0.985;
      drop = Math.max(drop, _p.y - goal[i].y - Math.sqrt(Math.max(0, long * long - flat * flat)));
    });
    if (drop > 0) {
      this.hips.getWorldPosition(_e).y -= drop;
      this.hips.position.copy(this.hips.parent!.worldToLocal(_e.clone()));
      this.hips.updateMatrixWorld(true);
    }
    turn(this.line[0], tilt(bends[1]).clone());
    turn(this.line[1], tilt(bends[2]).clone());
    // The head keeps looking at you, whichever way the chest goes, and up to your eyes as far as its neck bends (you saw the tops of their heads).
    const round = bends[0][1] + bends[1][1] + bends[2][1];
    turn(this.line[2], tilt([0, -round * 0.4, head[1] * 0.4]).clone());
    turn(this.line[3], tilt([0, -round * 0.45, head[1] * 0.6]).clone());
    this.line[3].getWorldPosition(_p);
    const mid = this.ankles[0].clone().add(this.ankles[1]).multiplyScalar(0.5);
    const you = Math.atan2(mid.y - 0.08 + YOU.up - _p.y, mid.z + YOU.ahead - _p.z);
    const lift = (Math.min(you, this.up(0) + NECK) - this.up(1)) * head[0];
    turn(this.line[2], _r.setFromAxisAngle(_x, -lift * 0.45).clone());
    turn(this.line[3], _r.setFromAxisAngle(_x, -lift * 0.55).clone());
    this.arms.forEach((l, i) => {
      const side = i ? -1 : 1, h = hands[i], long = l.la + l.lb;
      turn(this.shoulders[i], _r.setFromAxisAngle(_y, -side * 14 * Math.max(0, h[2] - 0.6) * 2 * RAD).clone()); // the shoulder goes with the hand
      l.a.getWorldPosition(_p);
      const to = new THREE.Vector3(_p.x + side * h[0] * long, _p.y + h[1] * long, _p.z + h[2] * long);
      const e = elbows[i];
      bend(l, to, e ? _pole.set(side * e[0], e[1], e[2]) : _pole.set(side * 0.75, -0.65, -0.35 - Math.max(0, -h[2])));
      if (wrist[i]) {
        l.a.getWorldPosition(_p);
        l.b.getWorldPosition(_q);
        l.end.getWorldPosition(_e);
        const axis = new THREE.Vector3().crossVectors(_q.sub(_p), _e.sub(l.b.getWorldPosition(_d)));
        if (axis.lengthSq() < 1e-8) axis.set(-1, 0, 0);
        turn(l.end, _r.setFromAxisAngle(axis.normalize(), wrist[i] * RAD).clone());
      }
    });
    this.legs.forEach((l, i) => {
      bend(l, goal[i], _pole.set(i ? -0.12 : 0.12, 0, 1));
      // The foot as it stood, on its toes behind.
      l.end.quaternion.copy(l.b.getWorldQuaternion(_u).invert().multiply(_w.copy(this.feet[i]).premultiply(_r.setFromAxisAngle(_x, i === front ? 0 : step[2] * RAD))));
      l.end.updateMatrixWorld(true);
    });
  }

  /** How far up from level the chest (0) or the face (1) looks (rad). */
  private up(i: number): number {
    return Math.asin(Math.min(1, Math.max(-1, _e.set(0, 0, 1).applyQuaternion(this.line[i * 2 + 1].getWorldQuaternion(_w).multiply(this.level[i])).y)));
  }
}
