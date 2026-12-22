import * as THREE from 'three';
import { DROP } from '../../shared/parachute.mjs';
import type { FallPose } from './parachutePilot';

/**
 * How a body moves in a drop (world/parachutes.ts flies it, world/parachutePilot.ts puts it on the figure's bones).
 *
 * In the free fall a skydiver's neutral position (the United States Parachute Association's description: the arch from
 * the hips, knees wider than the feet, shins up past a right angle, elbows bent square, hands level with the head), and
 * from it: the track (arms swept back, legs straight), the dive (all in line), the brake (arms forward, legs tucked),
 * the slide and the turn (one side dropped into the wind). Nobody lies still on the wind: every hand and foot hangs on
 * a spring of its own, so a change of posture passes through the body and overshoots a little, and the air shakes
 * them, slowly for the balance and quickly for the buffeting, more the faster they fall. Opening, the right hand goes
 * back to the handle and pulls while the left goes over the head to balance; the canopy's jerk throws the legs forward,
 * and under it they swing on after every turn, as the only thing hanging free.
 */

export const LIMBS = ['Grip_L', 'Grip_R', 'Elbow_L', 'Elbow_R', 'Foot_L', 'Foot_R', 'Shin_L', 'Shin_R'] as const;
type Limb = (typeof LIMBS)[number];

/** What the figure's trunk, hands and feet do on top of where its limbs reach (rad), for PilotPose.apply. */
export interface Live {
  /** Added to where each limb reaches (m, in the parachute's space) */
  off: FallPose;
  /** The back: arched backwards, turned to the left, bent to the right side */
  arch: number;
  twist: number;
  bend: number;
  /** The head: up, and to the left */
  nod: number;
  look: number;
  /** The hands: 0 open on the wind, 1 closed round the toggle */
  grip: number;
  /** 0..1: the palms turned to the wind (the free fall) */
  palms: number;
  /** 0..1: the feet hang from their shins, the toes pointed by `point` rad */
  hang: number;
  point: number;
}

/** The figure upright, facing -z (m): so -z is the ground and +z the sky once it lies on the wind. Left as given, right mirrored. */
const pose = (hand: number[], elbow: number[], foot: number[], knee: number[]): FallPose => {
  const p = {} as FallPose;
  for (const [n, at] of [['Grip', hand], ['Elbow', elbow], ['Foot', foot], ['Shin', knee]] as const) {
    p[`${n}_L` as Limb] = new THREE.Vector3(-at[0], at[1], at[2]);
    p[`${n}_R` as Limb] = new THREE.Vector3(at[0], at[1], at[2]);
  }
  return p;
};
const BOX = pose([0.52, 1.74, 0.3], [0.6, 1.38, 0.3], [0.27, 0.36, 0.4], [0.32, 0.5, -0.3]);
const TRACK = pose([0.4, 0.9, 0.16], [0.5, 1.2, 0.26], [0.15, 0.08, 0.1], [0.14, 0.45, -0.3]);
const DIVE = pose([0.25, 0.84, 0.05], [0.4, 1.12, 0.18], [0.08, 0.06, 0.08], [0.1, 0.45, -0.3]);
const BRAKE = pose([0.55, 1.72, 0.02], [0.66, 1.42, 0.12], [0.3, 0.52, 0.36], [0.4, 0.62, -0.4]);
/** The right hand at the handle at the bottom of the pack, then pulled clear; the left hand over the head. */
const HANDLE = new THREE.Vector3(0.24, 0.98, 0.24);
const PULLED = new THREE.Vector3(0.6, 1.12, 0.3);
const HANDLE_ELBOW = new THREE.Vector3(0.62, 1.2, 0.34);
const BALANCE = new THREE.Vector3(-0.12, 1.86, -0.14);

/** How far a hand and a foot drop into the wind on the side they slide or turn to (m, towards the ground). */
const INTO = { hand: 0.24, foot: 0.12 };
/** The limbs' springs: how quick (rad/s) and how damped (1: no overshoot). */
const HANG = { hand: 10, foot: 8, damping: 0.5 };
/** The air's shaking of a hand (m; a foot 0.7 of it): the slow balance, and the quick buffeting. */
const AIR = { slow: 0.045, fast: 0.012 };
/** The legs under the canopy: a pendulum of their own (rad/s), and how hard the opening throws them forward (rad/s). */
const LEGS = { rate: 4.6, damping: 0.16, throw: 3.4, most: 0.95 };

const smooth = (a: number, b: number, x: number): number => {
  const u = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return u * u * (3 - 2 * u);
};
/** Slow and never the same: three waves that don't fit each other. `k`: which one of them all. */
const drift = (t: number, k: number): number => 0.5 * Math.sin(t * 2.1 + k * 1.7) + 0.3 * Math.sin(t * 3.37 + k * 4.1) + 0.2 * Math.sin(t * 5.3 + k * 2.9);
const buffet = (t: number, k: number): number => Math.sin(t * 43 + k * 2.3) * (0.55 + 0.45 * Math.sin(t * 6.1 + k * 3.7));

interface Swing {
  a: number;
  v: number;
}

export interface DropMove {
  /** 0..1 each: tracking, diving, braking; -1..1: sliding to the right, turning to the right */
  track: number;
  dive: number;
  brake: number;
  slide: number;
  turn: number;
  /** m/s down */
  down: number;
  /** Seconds since the canopy began to open, or null in the free fall */
  openT: number | null;
  /** The pendulum round the canopy now (rad): forward and back, and to the side */
  pitch: number;
  roll: number;
  /** 0..1 in the flare */
  flare: number;
  /** Seconds since the landing, or null in the air */
  landed: number | null;
}

const _p = new THREE.Vector3();
const vectors = (): FallPose => Object.fromEntries(LIMBS.map((n) => [n, new THREE.Vector3()])) as FallPose;

export class Skydive {
  /** Where the hands, elbows, feet and knees are in the free fall (m, in the parachute's space) */
  readonly limbs = vectors();
  readonly live: Live = { off: vectors(), arch: 0, twist: 0, bend: 0, nod: 0, look: 0, grip: 1, palms: 0, hang: 0, point: 0 };
  /** The whole body on the wind: rolled, pitched (rad) and lifted (m) */
  readonly body = { roll: 0, pitch: 0, lift: 0 };
  private speed = vectors();
  private started = false;
  private thigh: Swing = { a: 0, v: 0 };
  private shin: Swing = { a: 0, v: 0 };
  private side: Swing = { a: 0, v: 0 };
  private thrown = false;
  /** Each its own moment: two people falling together don't move alike */
  private t = Math.random() * 100;

  /** One frame. `fall`: how much of the free fall's posture still shows (0..1). */
  step(m: DropMove, fall: number, dt: number): void {
    this.t += dt;
    const { t, live } = this;
    const wind = Math.min(1.25, Math.max(0, m.down) / DROP.fallDown);
    if (fall > 0) this.onTheWind(m, wind, dt);
    // The legs under the canopy.
    const open = m.openT ?? 0;
    if (m.openT === null) this.thrown = false;
    else if (!this.thrown && open > DROP.open + 0.1) {
      this.thrown = true;
      if (open < DROP.deploy) this.thigh.v += LEGS.throw, (this.shin.v += LEGS.throw * 1.3);
    }
    const hanging = m.openT !== null && m.landed === null ? 1 - fall : 0;
    const legs = (s: Swing, target: number, rate: number): void => {
      for (let left = Math.min(dt, 0.2); left > 1e-6; left -= 1 / 60) {
        const h = Math.min(left, 1 / 60);
        s.v += (rate * rate * (target - s.a) - 2 * LEGS.damping * rate * s.v) * h;
        s.a = Math.max(-LEGS.most, Math.min(LEGS.most, s.a + s.v * h));
      }
    };
    legs(this.thigh, -m.pitch * 0.9 + 0.1 + 0.32 * m.flare + 0.02 * drift(t * 0.7, 3), LEGS.rate);
    legs(this.shin, this.thigh.a - 0.16 * (1 - m.flare) + 0.03 * drift(t * 0.8, 5), LEGS.rate * 1.35);
    legs(this.side, -m.roll * 1.1 - 0.16 * m.turn, LEGS.rate);
    for (const [s, k] of [['L', 0], ['R', 1]] as const) {
      // One leg a little ahead of the other: nobody hangs symmetrically.
      const th = this.thigh.a + (k ? -0.05 : 0.07) + 0.03 * drift(t * 0.6, 7 + k);
      const sh = this.shin.a + (k ? -0.09 : 0.03) + 0.04 * drift(t * 0.7, 9 + k);
      const knee = live.off[`Shin_${s}`].set(Math.sin(this.side.a) * 0.4, 0.43 * (1 - Math.cos(th)), -0.43 * Math.sin(th));
      live.off[`Foot_${s}`].set(knee.x * 1.9, knee.y + 0.42 * (1 - Math.cos(sh)), knee.z - 0.42 * Math.sin(sh)).multiplyScalar(hanging);
      knee.multiplyScalar(hanging);
      // The hands on the toggles, never quite still.
      live.off[`Grip_${s}`].set(0.008 * drift(t, 11 + k), 0.014 * drift(t * 0.9, 13 + k), 0.01 * drift(t, 15 + k)).multiplyScalar(hanging);
      live.off[`Elbow_${s}`].copy(live.off[`Grip_${s}`]);
    }
    // The trunk. In the free fall arched, flat in a track, tucked in a brake; the head up at the horizon.
    const flat = Math.min(1, m.track + m.dive);
    const side = Math.max(-1, Math.min(1, m.slide + m.turn * 0.8));
    const jolt = m.openT === null ? 0 : smooth(DROP.open, DROP.open + 0.18, open) * (1 - smooth(DROP.open + 0.25, DROP.open + 0.9, open));
    const knees = m.landed === null ? 0 : smooth(0, 0.14, m.landed) * (1 - smooth(0.3, 1.1, m.landed));
    const arch = 0.5 * (1 - flat) + 0.02 * m.track - 0.3 * m.brake * (1 - flat) + 0.05 * drift(t, 21);
    const up = 1 - fall;
    live.arch = arch * fall + up * (0.05 - 0.12 * m.flare) - 0.42 * jolt - 0.38 * knees;
    live.twist = fall * (-0.16 * side + 0.05 * drift(t * 0.8, 23)) + up * -0.16 * m.turn;
    live.bend = fall * (0.12 * side + 0.04 * drift(t * 0.9, 25)) + up * 0.1 * m.turn;
    // Looking where they are going: ahead on the wind, at the ground diving, into a turn, down at the landing place.
    live.nod = fall * (0.5 + 0.3 * m.track - 0.25 * m.dive + 0.05 * drift(t * 0.6, 27)) + up * (-0.22 - 0.12 * m.flare + 0.05 * drift(t * 0.4, 29)) + 0.5 * jolt * up;
    live.look = -0.4 * (fall * side + up * m.turn) + (fall * 0.08 + up * 0.14) * drift(t * 0.33, 31);
    // The hand is open on the wind, closes on the handle, opens again and takes the toggle.
    live.grip = m.openT === null ? 0.2 : Math.max(0.2, 1 - fall);
    live.palms = fall;
    live.hang = m.landed !== null ? 0 : fall + 0.7 * up * (1 - m.flare);
    live.point = 0.75 * fall + 0.45 * up;
    const b = this.body;
    b.roll = fall * wind * (0.05 * drift(t * 0.7, 33) + 0.006 * buffet(t, 35));
    b.pitch = fall * wind * (0.045 * drift(t * 0.6, 37) + 0.004 * buffet(t, 39));
    b.lift = fall * wind * 0.05 * drift(t * 0.8, 41);
  }

  private onTheWind(m: DropMove, wind: number, dt: number): void {
    const { t } = this;
    const flat = Math.min(1, m.track + m.dive);
    const brake = m.brake * (1 - flat);
    const box = Math.max(0, 1 - flat - brake);
    const side = Math.max(-1, Math.min(1, m.slide + m.turn * 0.8)) * (1 - 0.7 * flat);
    const o = m.openT;
    const reach = o === null ? 0 : smooth(0, 0.2, o);
    const pull = o === null ? 0 : smooth(0.24, 0.4, o);
    LIMBS.forEach((n, i) => {
      const hand = i < 4;
      const right = n.endsWith('R');
      _p.copy(BOX[n]).multiplyScalar(box).addScaledVector(TRACK[n], m.track).addScaledVector(DIVE[n], m.dive).addScaledVector(BRAKE[n], brake);
      _p.divideScalar(Math.max(1e-3, box + m.track + m.dive + brake));
      // Into the slide or the turn: that side's hand and foot down into the wind, the other side's up.
      const down = (right ? 1 : -1) * side;
      _p.z -= down * (hand ? INTO.hand * (n[0] === 'E' ? 0.5 : 1) : n[0] === 'F' ? INTO.foot : 0);
      if (!hand && n[0] === 'F') _p.y -= Math.max(0, down) * 0.16; // and that leg longer
      if (reach > 0) {
        if (n === 'Grip_R') _p.lerp(HANDLE, reach).lerp(PULLED, pull);
        else if (n === 'Elbow_R') _p.lerp(HANDLE_ELBOW, reach);
        else if (n === 'Grip_L') _p.lerp(BALANCE, reach);
      }
      // The air, on the ends of the limbs most (the joints between follow by themselves).
      const loose = wind * (n[0] === 'G' ? 1 : n[0] === 'F' ? 0.75 : 0.45) * (1 - 0.45 * flat) * (reach > 0 ? 0.5 : 1);
      _p.x += AIR.slow * loose * drift(t, i * 3.1);
      _p.y += AIR.slow * 0.6 * loose * drift(t, i * 3.1 + 1);
      _p.z += AIR.slow * 1.3 * loose * drift(t, i * 3.1 + 2);
      const p = this.limbs[n];
      const v = this.speed[n];
      if (!this.started) {
        p.copy(_p);
        v.set(0, 0, 0);
      }
      const w = (hand ? HANG.hand : HANG.foot) * (reach > 0 ? 2.2 : 1);
      for (let left = Math.min(dt, 0.2); left > 1e-6; left -= 1 / 60) {
        const h = Math.min(left, 1 / 60);
        v.x += (w * w * (_p.x - p.x) - 2 * HANG.damping * w * v.x) * h;
        v.y += (w * w * (_p.y - p.y) - 2 * HANG.damping * w * v.y) * h;
        v.z += (w * w * (_p.z - p.z) - 2 * HANG.damping * w * v.z) * h;
        p.addScaledVector(v, h);
      }
    });
    this.started = true;
    // The quick shaking after the springs, which would swallow it.
    LIMBS.forEach((n, i) => {
      const k = AIR.fast * wind * wind * (n[0] === 'G' ? 1 : n[0] === 'F' ? 0.7 : 0.3) * (1 - 0.4 * m.dive);
      this.live.off[n].set(0, 0, 0);
      this.shake[n].set(0.4 * k * buffet(t, i * 1.9), 0, k * buffet(t, i * 1.9 + 5));
    });
  }

  /** The quick shaking of each limb in the free fall (m), added when the limbs are placed. */
  readonly shake = vectors();

  /** A fresh drop: from the pose itself, not from where the last one ended. */
  restart(): void {
    this.started = this.thrown = false;
    for (const s of [this.thigh, this.shin, this.side]) s.a = s.v = 0;
  }
}
