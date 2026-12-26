import * as THREE from 'three';
import { HALF, R } from '../../shared/pool.mjs';
import type { AtPlay, PlayHand } from './held';
import { offPlan, onPlan, type Round } from './round';

/**
 * How someone plays pool (toys/pool.ts): bent over the cloth behind the white, the left hand on it as a bridge, the cue
 * sliding over it, the right hand at its butt; between shots upright with the cue standing beside them. Given as where the
 * hands are in the world, for the figure (net/swat.ts PLAY), and where the cue is.
 */

/** The shot they are at: the white's middle, the way it goes (level, 1 long), how far the cue is drawn back (m), how high it strikes (-1 to 1), its slope (slopeFor). */
export interface Aim {
  white: THREE.Vector3;
  dir: THREE.Vector3;
  back: number;
  top: number;
  slope: number;
  /** m from the white back to the cushion's nose; the cloth's height (world) */
  rail: number;
  cloth: number;
}

/** m from the white to the bridge hand; from there to the shoulders, to the feet and to the hand at the butt */
const BRIDGE = 0.29;
const CHEST = 0.46;
const FEET = 0.82;
const GRIP = 0.74;
/** m from the feet a bridge hand can be at most: bent all the way, the arm straight */
const REACH = 0.85;
/** m the body stands to the left of the line it shoots along */
const BESIDE = 0.13;
/** From the hips to the shoulders (m), the most the back bends (rad), how much of that at the hips, how far the chest turns to bring the left shoulder ahead (rad), how far the hips go down (m) */
const TRUNK = 0.42;
const BEND = 1.4;
const HINGE = 0.62;
const TURN = 0.55;
const DROP = 0.05;
/**
 * The figures' own bones, from the hips' joint (`up` m over the floor) to the shoulders: how long each piece is and how much
 * of the bend it has by then; a shoulder `out` m from the middle, the arm to the palm. The shorter arm of the two figures.
 */
const BONES = { up: 0.97, long: [0.11, 0.08, 0.147, 0.075], has: [0, 0.62, 0.85, 1].map((v) => HINGE + (1 - HINGE) * v), out: 0.17, arm: 0.545 } as const;
/** The cue's slope over the cloth (rad): the least; the most, over a cushion or a ball */
const SLOPE = [0.045, 0.52] as const;
/** The rail's top over the cloth, the cushion's depth, half a cue with a little room (m) */
const RAIL = 0.052;
const DEEP = 0.04;
const ROOM = 0.012;
/** m from the white's middle the cue strikes at most, up or down */
export const STRIKE = 0.013;
/** The cue standing beside them: m ahead, to the right, its butt over the floor */
const BY = [0.2, 0.3, 0.015] as const;
const LONG = 1.42;

/** How steeply the cue comes down on the white, shot along (dx, dy) on the table (1 long): over the rail and over any ball behind it. */
export function slopeFor(balls: readonly { x: number; y: number; on: boolean }[], dx: number, dy: number, top: number): number {
  const w = balls[0];
  const up = R + top * STRIKE;
  // Back along the line to the cushion's nose, and over the rubber to the rail.
  const back = toCushion(w, dx, dy) + DEEP;
  let slope = Math.max(SLOPE[0], Math.atan((RAIL + ROOM - up) / Math.max(0.02, back)));
  balls.forEach((b, i) => {
    if (!i || !b.on) return;
    const [x, y] = [w.x - b.x, w.y - b.y];
    const d = x * dx + y * dy;
    const off = Math.abs(x * dy - y * dx);
    if (d > 0.03 && d < 1.2 && off < R + ROOM) slope = Math.max(slope, Math.atan((2 * R + ROOM - up) / Math.max(0.02, d - R * 0.6)));
  });
  return Math.min(SLOPE[1], slope);
}

/** How steep a cue is, from level (0) to the most there is (1). */
const steep = (slope: number): number => Math.max(0, Math.min(1, (slope - 0.1) / (SLOPE[1] - 0.1)));

const newHand = (): PlayHand => ({ w: 0, at: new THREE.Vector3(), along: new THREE.Vector3(), palm: new THREE.Vector3(), elbow: new THREE.Vector3(), curl: [0, 0, 0, 0, 0] });

/** From the white back along the line (dx, dy) on the table to the cushion's nose (m). */
export const toCushion = (w: { x: number; y: number }, dx: number, dy: number): number =>
  Math.min(dx ? (HALF[0] + Math.sign(dx) * w.x) / Math.abs(dx) : Infinity, dy ? (HALF[1] + Math.sign(dy) * w.y) / Math.abs(dy) : Infinity);

/** The bridge hand `want` m behind the white: how far it lies then, and how high over the cloth: on it, or on the rail where that is in the way. */
function handAt(rail: number, want: number): [number, number] {
  return want < rail - 0.09 ? [want, 0.004] : [Math.max(rail + DEEP + 0.035, Math.min(want, rail + DEEP + 0.075)), RAIL + 0.004];
}

/**
 * Someone standing `behind` m behind the white and `beside` m to the right of the line: how far behind it their bridge hand
 * goes best, and what is wrong with that place (m their hands fall short, and a little for how they have to stretch).
 */
function bridgeFor(rail: number, slope: number, behind: number, beside: number): { hand: number; high: number; wrong: number } {
  let best = { hand: BRIDGE, high: 0, wrong: Infinity };
  for (let want = BRIDGE; want < 0.95; want += 0.06) {
    const [hand, high] = handAt(rail, want);
    const left = Math.hypot(behind - hand, beside);
    const right = Math.hypot(behind - gripAt(hand, slope), beside + 0.2);
    const wrong = Math.max(0, left - REACH) * 4 + Math.max(0, right - 0.5) * 4 + Math.abs(left - FEET) * 0.3 + Math.abs(beside + BESIDE) * 0.12 + (hand - BRIDGE) * 0.3 + Math.max(0, 0.15 - behind) * 4;
    if (wrong < best.wrong) best = { hand, high, wrong };
  }
  return best;
}
/** m from the tip to the hand at the butt, with the bridge `hand` m from it. */
const gripAt = (hand: number, slope: number): number => Math.min(LONG - 0.1, hand + GRIP - 0.28 * steep(slope));

/**
 * Where they stand for a shot: behind the white on its line; where the table is in the way, round it, where both hands come
 * nearest to where they should be (`from`: where they are now, which they rather stay near).
 */
export function standFor(r: Round, white: { x: number; z: number }, dx: number, dz: number, slope = 0, from: readonly [number, number] | null = null): [number, number] {
  const c = Math.cos(r.yaw), s = Math.sin(r.yaw);
  const [wx, wz] = onPlan(r, white.x, white.z);
  const [ux, uz] = [dx * c - dz * s, dx * s + dz * c];
  const rail = toCushion({ x: wx, y: wz }, ux, uz);
  const far = handAt(rail, BRIDGE)[0] + FEET - 0.2 * steep(slope);
  let [px, pz] = [wx - ux * far + uz * BESIDE, wz - uz * far - ux * BESIDE];
  const [X, Z] = r.half;
  if (Math.abs(px) < X && Math.abs(pz) < Z) {
    const now = from && onPlan(r, from[0], from[1]);
    let least = Infinity;
    const at = (x: number, z: number) => {
      const [ox, oz] = [wx - x, wz - z];
      const cost = bridgeFor(rail, slope, ox * ux + oz * uz, ox * uz - oz * ux).wrong + (now ? 0.1 * Math.hypot(now[0] - x, now[1] - z) : 0);
      if (cost < least) [least, px, pz] = [cost, x, z];
    };
    for (let k = -1; k <= 1.0001; k += 0.05) for (const e of [-1, 1]) {
      at(k * X, e * Z);
      at(e * X, k * Z);
    }
  }
  return offPlan(r, px, pz);
}

/** How far ahead of the feet the shoulders come and how high they are over the floor, bent `bend` rad (m). */
function shoulders(bend: number): [number, number] {
  let ahead = 0, high = BONES.up - DROP;
  BONES.long.forEach((l, i) => {
    ahead += l * Math.sin(bend * BONES.has[i]);
    high += l * Math.cos(bend * BONES.has[i]);
  });
  return [ahead, high];
}

/**
 * How far to bend towards (ux, uz) for the left hand to get to a place (hx, hz) from the feet, `high` m over the floor: no
 * less than `least`, and further down the further off and the lower it is. The chest faces `face` and turns over the cue.
 */
export function bendFor(hx: number, hz: number, high: number, ux: number, uz: number, face: number, least: number): number {
  const turned = face - TURN;
  const [sx, sz] = [-Math.cos(turned) * BONES.out, Math.sin(turned) * BONES.out]; // the left shoulder from the chest's middle
  let b = least;
  for (; b < BEND; b += 0.05) {
    const [ahead, up] = shoulders(b);
    if (Math.hypot(hx - sx - ux * ahead, hz - sz - uz * ahead, high - up) < BONES.arm) break;
  }
  return Math.min(BEND, b);
}

/** One player at the table, as their figure stands there. */
export class CuePlayer {
  readonly left = newHand();
  readonly right = newHand();
  readonly pose: AtPlay = { yaw: 0, hands: [this.left, this.right], lean: [0, 0], twist: 0, feet: null, drop: 0, level: 0, hinge: 0 };
  /** The cue: its tip at `tip`, `turn` lays its length along the way back from it */
  readonly tip = new THREE.Vector3();
  readonly turn = new THREE.Quaternion();
  /** Down on the shot (1) or upright (0), eased */
  down = 0;
  /** m behind the white their bridge hand is on this shot, and their shoulders; whether that hand lies on the rail */
  hand = BRIDGE;
  chest = BRIDGE + CHEST;
  raised = false;
  private moving = 0;
  private was: [number, number] | null = null;
  private yaw = 0;
  private readonly feet: [[number, number], [number, number]] = [[0, 0], [0, 0]];
  private readonly to = new THREE.Vector3();
  private readonly along = new THREE.Vector3(0, 0, 1);

  /** One frame, standing at (x, z) on `floor` and facing `yaw` when upright; `aim`: the shot they are at, when it is theirs and they are in their place. */
  step(dt: number, x: number, z: number, floor: number, yaw: number, aim: Aim | null): AtPlay {
    const soft = (rate: number) => 1 - Math.exp(-dt * rate);
    const v = this.was && dt > 0 ? Math.hypot(x - this.was[0], z - this.was[1]) / dt : 0;
    this.was = [x, z];
    this.moving += (Math.min(1, v / 0.7) - this.moving) * soft(10);
    this.down += ((aim ? 1 : 0) * (1 - this.moving) - this.down) * soft(aim ? 5 : 7);
    const k = this.down;
    const p = this.pose;

    // Upright: the cue beside them, the right hand round it; carried as they walk.
    const fx = -Math.sin(this.yaw || yaw), fz = -Math.cos(this.yaw || yaw);
    this.yaw = yaw + 1e-9;
    const [rx, rz] = [-fz, fx];
    const lift = BY[2] + 0.09 * this.moving;
    _tip.set(x + fx * (BY[0] + 0.1 * this.moving) + rx * BY[1], floor + lift + LONG, z + fz * (BY[0] + 0.1 * this.moving) + rz * BY[1]);
    _way.set(-fx * 0.1 * this.moving, -1, -fz * 0.1 * this.moving).normalize();
    const r = this.right;
    r.at.copy(_tip).addScaledVector(_way, LONG - 1.02);
    r.along.set(fx * 0.8 - rx * 0.45, -0.25, fz * 0.8 - rz * 0.45).normalize();
    r.palm.set(-rx * 0.8 - fx * 0.35, 0, -rz * 0.8 - fz * 0.35).normalize();
    r.elbow.set(x + rx * 0.6 - fx * 0.35, floor + 0.85, z + rz * 0.6 - fz * 0.35);
    r.curl = [0.75, 0.85, 0.88, 0.9, 0.9];
    r.w = 1;
    this.tip.copy(_tip);
    this.to.copy(_way);
    const l = this.left;
    l.w = 0;
    p.lean = [0, 0];
    p.twist = 0;
    p.drop = 0;
    p.level = 0;
    p.yaw = yaw;

    if (aim && k > 0.002) {
      const d = aim.dir;
      const [ax, az] = [-d.z, d.x]; // to the right of the line
      _way.set(-d.x * Math.cos(aim.slope), Math.sin(aim.slope), -d.z * Math.cos(aim.slope));
      _tip.copy(aim.white).addScaledVector(d, -R - 0.002).addScaledVector(_up, aim.top * STRIKE).addScaledVector(_way, aim.back);
      // As far as the arms go: the bridge a hand behind the white, or where they can reach.
      const [ox, oz] = [aim.white.x - x, aim.white.z - z];
      const { hand: bridge, high } = bridgeFor(aim.rail, aim.slope, ox * d.x + oz * d.z, -(ox * ax + oz * az));
      const up = steep(aim.slope);
      const grip = gripAt(bridge, aim.slope) + aim.back * 0.4;
      _a.copy(aim.white).addScaledVector(d, -R - 0.002).addScaledVector(_up, aim.top * STRIKE); // the tip at the white: the bridge stays as the cue slides
      _b.copy(_a).addScaledVector(_way, bridge);
      // The hand lies on the cloth or the rail, a little to the left, the cue over it between the thumb and the first finger.
      l.at.set(_b.x - ax * 0.022, aim.cloth + high + 0.016 + 0.05 * up, _b.z - az * 0.022);
      l.along.set(d.x * 0.92 + ax * 0.3, -0.1 - 0.35 * up, d.z * 0.92 + az * 0.3).normalize();
      l.palm.set(ax * 0.18, -0.98, az * 0.18).normalize();
      l.elbow.set(x - ax * 0.5 + d.x * 0.5, floor + 0.75, z - az * 0.5 + d.z * 0.5);
      l.curl = [0.12, 0.3, 0.12, 0.12, 0.16];
      l.w = k;
      _c.copy(_tip).addScaledVector(_way, grip);
      r.at.lerp(_c, k);
      r.along.lerp(_v.set(-ax * 0.12, -0.96, -az * 0.12), k).normalize();
      r.palm.lerp(_v.set(-ax, -0.1, -az), k).normalize();
      r.elbow.lerp(_v.set(_c.x - d.x * 0.35 + ax * 0.12, _c.y + 0.6, _c.z - d.z * 0.35 + az * 0.12), k);
      r.curl = [0.6, 0.7, 0.72, 0.78, 0.8];
      this.tip.lerp(_tip, k);
      this.to.lerp(_way, k).normalize();
      // The body over the line, the shoulders behind the white.
      const chest = bridge + CHEST + 0.12 * up;
      this.hand = bridge;
      this.chest = chest;
      this.raised = high >= RAIL;
      const [sx, sz] = [aim.white.x - d.x * chest - ax * 0.06 - x, aim.white.z - d.z * chest - az * 0.06 - z];
      const by = Math.hypot(sx, sz) || 1;
      const face = Math.atan2(-(d.x * 0.6 + (sx / by) * 0.4), -(d.z * 0.6 + (sz / by) * 0.4));
      const bend = bendFor(l.at.x - x, l.at.z - z, l.at.y - floor, sx / by, sz / by, face, Math.min(BEND, Math.asin(Math.min(1, by / TRUNK))));
      p.lean = [(sx / by) * bend * k, (sz / by) * bend * k];
      p.drop = DROP * k;
      p.level = 0.8;
      p.hinge = HINGE;
      p.twist = -TURN * k;
      p.yaw = yaw + Math.atan2(Math.sin(face - yaw), Math.cos(face - yaw)) * k;
      // The left foot ahead, the right one back under the line.
      const [bx, bz] = [-Math.sin(face), -Math.cos(face)];
      this.feet[0] = [x + bx * 0.17 + bz * 0.15, z + bz * 0.17 - bx * 0.15];
      this.feet[1] = [x - bx * 0.2 - bz * 0.13, z - bz * 0.2 + bx * 0.13];
    }
    p.feet = aim && this.moving < 0.25 ? this.feet : null;
    this.turn.setFromUnitVectors(this.along, this.to);
    return p;
  }

  /** The cue laid right on the line of a shot, whatever the hands are doing yet: how you see it as you aim. */
  lay(aim: Pick<Aim, 'white' | 'dir' | 'back' | 'top' | 'slope'>, cue: THREE.Object3D): void {
    const d = aim.dir;
    _way.set(-d.x * Math.cos(aim.slope), Math.sin(aim.slope), -d.z * Math.cos(aim.slope));
    cue.position.copy(aim.white).addScaledVector(d, -R - 0.002).addScaledVector(_up, aim.top * STRIKE).addScaledVector(_way, aim.back);
    cue.quaternion.setFromUnitVectors(this.along, _way);
  }
}

const _up = new THREE.Vector3(0, 1, 0);
const _tip = new THREE.Vector3();
const _way = new THREE.Vector3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _v = new THREE.Vector3();
