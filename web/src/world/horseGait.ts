import * as THREE from 'three';
import { legTurn, type Leap } from './horseLeap';

/**
 * How a horse moves its body (world/horseFine.ts draws it; Medium and up). The herd says where it goes, how fast, and how
 * its back rises and tips (world/horses.ts); this works out what every joint does so that it goes there on its own feet.
 *
 * As big games do it, from what is measured on real horses: each gait is a timetable (when each hoof lands in a stride, and
 * for how long it carries), and a stride gets longer with the speed. A hoof that has landed stays on its spot of ground
 * until its time is up, whatever the body does over it; then it swings to where the body will be when it has to land.
 * From the hoof up the leg follows from its bones: a foreleg that carries is straight from elbow to fetlock and hangs from
 * a shoulder blade that turns; in a hind leg stifle and hock bend together, tied by a tendon as in the animal; the fetlock
 * gives under the weight, and the heel leaves the ground before the toe. Between two gaits the timetables blend.
 *
 * Standing it shifts its weight and rests a hind leg, looks about, turns its ears, flicks its tail and blinks; grazing it
 * spreads its forelegs and its lips reach the grass.
 */

/** Its legs, and which joints each has. */
export const LEGS = ['FL', 'FR', 'HL', 'HR'] as const;
const FORE = ['Blade', 'Arm', 'Fore', 'Knee', 'FCannon', 'FFet', 'FPast', 'FHoof'] as const;
const HIND = ['Thigh', 'Gaskin', 'Hock', 'HCannon', 'HFet', 'HPast', 'HHoof'] as const;

/** What the herd says of a horse this frame. */
/** How high the ground is at a place (m, in the world). */
export type Ground = (x: number, z: number) => number;

export interface HorseWay {
  /** m/s, less than 0 stepping back; and how fast it turns (rad/s) */
  speed: number;
  turn: number;
  /** Its stride (rad, a whole one is 2 pi; it runs back when the horse does), and how much of a walk, a trot and a gallop it is in */
  gait: number;
  weights: readonly [number, number, number];
  /** How its neck nods with that (rad, down), and how far its head is down in the grass (0..1) */
  nod: number;
  grazing: number;
  /** How high it is over the ground in a jump (m), and whether it still rises */
  jump: number;
  rising: boolean;
  /** The jump it is on its way to, in, or just out of (world/horseLeap.ts); none: only its height is known */
  leap?: Leap | null;
  /** Someone sits on it */
  ridden: boolean;
  /** Shaking its head */
  shaking: boolean;
  /** Where something near it is worth a look, in the world, or null */
  look: THREE.Vector3 | null;
}

const TAU = Math.PI * 2;
const clamp = (x: number, a: number, b: number): number => Math.min(b, Math.max(a, x));
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const step = (a: number, b: number, x: number): number => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const part = (x: number): number => x - Math.floor(x);
/** From one time in the stride to another the short way round. */
const round = (a: number, b: number, t: number): number => part(a + (part(b - a + 0.5) - 0.5) * t);
/** Through (when, how much), at rest at each. */
const keyed = (t: number, k: readonly (readonly [number, number])[]): number => {
  let i = 1;
  while (i < k.length - 1 && t > k[i][0]) i++;
  return mix(k[i - 1][1], k[i][1], step(k[i - 1][0], k[i][0], t));
};

/**
 * How long a stride is (m) at a speed, by how much of a walk, a trot and a gallop it is in. Measured on treadmills and in
 * the field: a walk of 1.6 to 1.8 m, a trot of 2.3 m at 3 to 3.8 m/s and 2.9 m at 4.5, a canter of 3.4 to 3.8 m at 6 to 7,
 * a gallop of about 5 m at 10.
 */
export function strideAt(speed: number, w: readonly [number, number, number]): number {
  const v = Math.abs(speed);
  if (speed < -0.05) return 0.95;
  return w[0] * (1.22 + 0.27 * Math.min(v, 2.6)) + w[1] * (1.3 + 0.35 * clamp(v, 2, 6)) + w[2] * (1.2 + 0.37 * clamp(v, 5, 11));
}

/** How fast its feet go over the ground (m/s): turning on the spot they go round about 0.6 m from its middle. */
export const paceOf = (speed: number, turn: number): number => Math.max(Math.abs(speed), 0.6 * Math.abs(turn));

/** Strides a second at a speed; in a tight turn as many as it takes that no hoof is turned on far while it stands. */
export const cadence = (speed: number, turn: number, w: readonly [number, number, number]): number =>
  Math.max(Math.abs(speed) / strideAt(speed, w), Math.abs(turn) / 1.15);

/**
 * How its body goes with its legs at that point of a stride (rad), walking, trotting or galloping: how high its back rises
 * (m), how it rocks (rad, head down), sways and nods. Twice a stride at a walk and a trot (highest between two landings),
 * once at a gallop. It moves no further than the herd's plain horses (world/horses.ts), whose back the view from the saddle follows.
 */
const PEAK = 0.36; // the part of a stride at which a galloping horse is highest: off the ground, its legs gathered under it
export function carriage(gait: number, w: readonly [number, number, number], moving: number): { bounce: number; rock: number; sway: number; nod: number } {
  const twice = 0.5 - 0.5 * Math.cos(2 * gait + Math.PI / 2); // highest at an eighth of a stride
  return {
    bounce: moving * (w[0] * 0.015 * (0.5 - 0.5 * Math.cos(2 * gait)) + w[1] * 0.06 * twice + w[2] * 0.085 * (0.5 + 0.5 * Math.cos(gait - TAU * PEAK))),
    rock: moving * w[2] * Math.sin(gait) * 0.07,
    sway: moving * w[0] * Math.sin(gait) * 0.02,
    nod: moving * (w[0] * Math.sin(gait * 2 + 0.5) * 0.05 + w[1] * Math.sin(gait * 2) * 0.03 + w[2] * (0.18 + Math.sin(gait + 1.2) * 0.1)),
  };
}

interface Table {
  /** When each leg lands (part of a stride), and for how much of it fore and hind legs carry */
  land: [number, number, number, number];
  duty: [number, number];
  /** How high the toe comes, fore and hind (m); how far the hoof tips up behind the leg (rad); how far the fetlock gives (rad) */
  high: [number, number];
  tip: [number, number];
  give: number;
}

/**
 * The timetable at a speed. Walk: left hind, left fore, right hind, right fore, a quarter of a stride apart. Trot: the
 * diagonal pairs, with a moment off the ground between them. Canter: a hind leg, then the other with the opposite foreleg,
 * then the leading foreleg, and a moment off the ground. Gallop: the pair falls apart into two beats. `lead`: 1 leading with
 * the left legs, -1 with the right.
 */
export function timetable(speed: number, w: readonly [number, number, number], lead: number, out?: Table): Table {
  const v = Math.abs(speed);
  const o = out ?? { land: [0, 0, 0, 0], duty: [0, 0], high: [0, 0], tip: [0, 0], give: 0 };
  const fast = step(6.9, 8.8, v);
  // First the trailing hind leg, then the leading one, the trailing foreleg, the leading one.
  const run = [mix(0.58, 0.565, fast), mix(0.79, 0.68, fast), mix(0.79, 0.915, fast), mix(0.985, 1.035, fast)];
  const back = speed < -0.05;
  const walk = back ? [0.5, 0, 0, 0.5] : [0.19, 0.69, 0.94, 0.44]; // (it steps back by diagonal pairs)
  const trot = [0.675, 0.175, 0.175, 0.675];
  const l = lead > 0;
  const gallop = [l ? run[3] : run[2], l ? run[2] : run[3], l ? run[1] : run[0], l ? run[0] : run[1]];
  for (let k = 0; k < 4; k++) {
    const a = w[1] > 0.001 ? round(walk[k], trot[k], w[1] / Math.max(1e-6, w[0] + w[1])) : walk[k];
    o.land[k] = w[2] > 0.001 ? round(a, gallop[k], w[2]) : part(a);
  }
  const slow = back ? 0.62 : clamp(0.645 - 0.03 * (v - 1.5), 0.6, 0.68), mid = clamp(0.56 - 0.045 * v, 0.34, 0.46), quick = clamp(0.42 - 0.017 * v, 0.24, 0.34);
  o.duty[0] = w[0] * slow + w[1] * mid + w[2] * quick;
  o.duty[1] = w[0] * slow + w[1] * mid + w[2] * (quick + 0.015);
  const up = back ? 0.5 : clamp(v / 1.5, 0.45, 1.15);
  o.high[0] = w[0] * 0.095 * up + w[1] * 0.19 + w[2] * mix(0.23, 0.3, fast);
  o.high[1] = w[0] * 0.075 * up + w[1] * 0.12 + w[2] * mix(0.15, 0.2, fast);
  o.tip[0] = w[0] * 1.15 + w[1] * 1.6 + w[2] * mix(1.8, 2.1, fast);
  o.tip[1] = w[0] * 1.05 + w[1] * 1.35 + w[2] * mix(1.5, 1.8, fast);
  o.give = w[0] * 0.14 + w[1] * 0.32 + w[2] * mix(0.4, 0.48, fast);
  return o;
}

/** Two numbers in the leg's plane: up and ahead. */
interface P2 { y: number; z: number }
const ang = (y: number, z: number): number => Math.atan2(z, y); // turning about x (its left) adds to this
const wrap = (a: number): number => a - TAU * Math.round(a / TAU);
const turn2 = (v: P2, a: number, o: P2): P2 => ({ y: o.y + v.y * Math.cos(a) - v.z * Math.sin(a), z: o.z + v.y * Math.sin(a) + v.z * Math.cos(a) });
const sub = (a: P2, b: P2): P2 => ({ y: a.y - b.y, z: a.z - b.z });
const len = (a: P2): number => Math.hypot(a.y, a.z);
/** The third corner of a triangle over a line from a (`ra` away) to b (`rb` away); `side`: 1 ahead of the line down from a to b, -1 behind it. */
function corner(a: P2, ra: number, b: P2, rb: number, side: number): P2 {
  const d = Math.max(1e-6, Math.hypot(b.y - a.y, b.z - a.z));
  const x = clamp((ra * ra - rb * rb + d * d) / (2 * d), -ra, ra);
  const h = Math.sqrt(Math.max(0, ra * ra - x * x)) * side;
  const uy = (b.y - a.y) / d, uz = (b.z - a.z) / d;
  return { y: a.y + uy * x + uz * h, z: a.z + uz * x - uy * h };
}

interface Leg {
  fore: boolean;
  side: 1 | -1;
  bones: Record<string, THREE.Object3D>;
  /** Its joints in the standing pose, in the horse's frame, and the tip of its toe on the ground */
  j: P2[];
  x: number; // of its root
  at: THREE.Vector3; // and where that lies in the bone it hangs on
  footX: number;
  toe: P2;
  /** Where the middle of its stance is under the body (m ahead of where it stands at rest) */
  under: number;
  behind: number; // and at a gallop, more
  carries: boolean;
  p: number; // how far through its stance, or its swing (0..1)
  /** The toe's spot on the ground in the world, or over which it is on its way; where it lifted off, in the horse's frame */
  spot: THREE.Vector3;
  from: THREE.Vector3;
  yaw: number;
  fromYaw: number;
  /** The hoof and the pastern as they are tipped now (rad) */
  tip: number;
  bend: number;
  arm: number; // how the upper arm was turned as it lifted off
  own: number; // s left of a step of its own, standing; 0: none
  late: number; // how far out of reach its spot was (m)
  air: number; // drawn up over a jump (0..1)
  gone: boolean; // and not on its way down yet
}

/** How far a hind leg's hip is from its fetlock for how much stifle and hock are bent (rad), worked out once. */
interface Reach { bend: Float32Array; long: Float32Array }

const GLIDE = 0.035; // m
const BLADE = 0.45; // how much of the leg's swing the shoulder blade takes
const HEEL = 0.8; // from this part of its stance on the heel comes up
const SWING = 0.13; // s at the least from the ground to the ground
const OFF = 0.95; // rad the hoof is tipped as the toe leaves the ground
const STILL = 0.12; // m/s: slower than this it stands

export interface Landed { leg: number; at: THREE.Vector3 }

const _m = new THREE.Matrix4();
const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _e = new THREE.Euler();
const _o: Table = { land: [0, 0, 0, 0], duty: [0, 0], high: [0, 0], tip: [0, 0], give: 0 };

export class HorseGait {
  readonly legs: Leg[];
  /** The hooves that came down this frame */
  readonly landed: Landed[] = [];
  /** How far a leg was short of its spot this frame (m), the worst of the four: a check. */
  short = 0;
  /** How the mane and the forelock swing (m, in the horse's frame), and how hard it breathes (0..1) */
  readonly swing = new THREE.Vector3();
  private b: Record<string, THREE.Object3D> = {};
  private rest: Record<string, THREE.Vector3> = {};
  private reach: Reach;
  private lead = 1;
  private was = new THREE.Vector3(NaN, 0, 0);
  private wasYaw = 0;
  private vel = new THREE.Vector3();
  private wasVel = new THREE.Vector3();
  private still = 0; // s it has stood
  private air = 0; // in a jump (0..1)
  private t = 0;
  private restLeg = -1;
  private restW = [0, 0]; // how much each hind leg rests
  private next = { rest: 6, look: 4, ear: [1, 2], blink: 2, tail: 3 };
  private gaze = { yaw: 0, pitch: 0, toYaw: 0, toPitch: 0, until: 0 };
  private ears = [{ x: 0, y: 0, tx: 0, ty: 0 }, { x: 0, y: 0, tx: 0, ty: 0 }];
  private blink = 0;
  private tail = Array.from({ length: 5 }, () => ({ x: 0, z: 0, vx: 0, vz: 0 }));
  private flick = 0;
  private sway = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 };
  private rand: () => number;
  private iron = { a: 0, v: 0, on: 0 };
  private ahead = [0, 0]; // how far ahead of its middle a fore and a hind hoof land (m)

  /** `find`: a joint of its skeleton by name, in the standing pose; `seed`: no two do the same at the same time. */
  constructor(find: (name: string) => THREE.Object3D | undefined, seed = 1) {
    let s = (seed * 7919 + 13) % 2147483647;
    this.rand = () => ((s = (s * 48271) % 2147483647) / 2147483647);
    const joint = (name: string): THREE.Object3D => {
      const o = this.b[name] ?? find(name);
      if (!o) throw new Error(`the horse has no joint ${name}`);
      if (!this.b[name]) {
        this.b[name] = o;
        const at = new THREE.Vector3();
        for (let q: THREE.Object3D | null = o; q && q !== root.parent; q = q.parent) at.add(q.position);
        this.rest[name] = at;
      }
      return o;
    };
    const root = find('Root')!;
    for (const n of ['Root', 'Back', 'Hips', 'Chest', 'Neck1', 'Neck2', 'Neck3', 'Head', 'Jaw', 'EarL', 'EarR', 'LidL', 'LidR', 'Tail1', 'Tail2', 'Tail3', 'Tail4', 'Tail5', 'IronL', 'IronR']) joint(n);
    this.legs = LEGS.map((name) => {
      const fore = name[0] === 'F', S = name[1], names = fore ? FORE : HIND;
      const bones = Object.fromEntries(names.map((n) => [n, joint(n + S)]));
      for (const n of names) bones[n].rotation.order = 'ZYX';
      const at = (n: string): P2 => ({ y: this.rest[n + S].y, z: this.rest[n + S].z });
      const j = (fore ? ['Blade', 'Arm', 'Fore', 'FCannon', 'FPast', 'FHoof'] : ['Thigh', 'Gaskin', 'HCannon', 'HPast', 'HHoof']).map(at);
      const hoof = j[j.length - 1];
      return {
        fore, side: S === 'L' ? 1 : -1, bones, j, at: bones[names[0]].position.clone(), x: this.rest[names[0] + S].x, footX: this.rest[names[names.length - 1] + S].x,
        toe: { y: 0, z: hoof.z + (fore ? 0.089 : 0.0835) }, under: fore ? -0.105 : -0.03, behind: fore ? -0.09 : -0.05,
        carries: true, p: 0, spot: new THREE.Vector3(), from: new THREE.Vector3(), yaw: 0, fromYaw: 0, tip: 0, bend: 0, arm: 0, own: 0, late: 0, air: 0, gone: false,
      } as Leg;
    });
    this.reach = reachOf(this.legs[2].j);
    this.next.rest = 3 + 9 * this.rand();
  }

  /** Where a joint is in the standing pose, in the horse's frame. */
  standing(name: string): THREE.Vector3 {
    return this.rest[name];
  }

  /** The feet under it as it stands, wherever it is (it was put somewhere). */
  private place(group: THREE.Object3D, ground: Ground): void {
    for (const l of this.legs) {
      l.spot.set(l.footX, 0, l.toe.z).applyMatrix4(_m.makeRotationY(this.wasYaw)).add(_v.set(group.position.x, 0, group.position.z));
      l.spot.y = ground(l.spot.x, l.spot.z);
      Object.assign(l, { carries: true, p: 0.3, yaw: this.wasYaw, tip: 0, bend: 0, own: 0, late: 0, air: 0, gone: false });
    }
  }

  /**
   * One frame. `group` stands where the herd has put the horse (place, yaw, and how its back rises, tips and leans), over
   * ground as high as `ground` says at each hoof's own place; its joints are turned to go with that.
   */
  step(dt: number, group: THREE.Object3D, yaw: number, ground: Ground, h: HorseWay): void {
    this.landed.length = 0;
    this.short = 0;
    this.t += dt;
    const at = group.position;
    const jumped = Number.isNaN(this.was.x) || Math.hypot(at.x - this.was.x, at.z - this.was.z) > 1.5 + 14 * dt || Math.abs(at.y - this.was.y) > 2;
    if (jumped) {
      this.was.copy(at);
      this.wasYaw = yaw;
      this.vel.set(0, 0, 0);
      this.wasVel.set(0, 0, 0);
      this.place(group, ground);
    }
    if (dt > 0) {
      const k = 1 - Math.exp(-dt * 14);
      this.wasVel.copy(this.vel);
      this.vel.x += ((at.x - this.was.x) / dt - this.vel.x) * k;
      this.vel.y += ((at.y - this.was.y) / dt - this.vel.y) * k;
      this.vel.z += ((at.z - this.was.z) / dt - this.vel.z) * k;
    }
    this.was.copy(at);
    this.wasYaw = yaw;
    const pace = paceOf(h.speed, h.turn);
    this.still = pace < STILL && h.jump < 0.02 ? this.still + dt : 0;
    const w = h.weights, moving = Math.min(1, pace / 0.4);
    const back = h.speed < -0.05;
    const t = part((back ? -1 : 1) * h.gait / TAU);
    // It leads with the legs on the inside of a turn; it changes them in the air, or before it gallops.
    if (Math.abs(h.turn) > 0.12 && (w[2] < 0.3 || (t > 0.38 && t < 0.54)) && h.speed > 0) this.lead = h.turn > 0 ? 1 : -1;
    const table = timetable(h.speed, w, this.lead, _o);
    this.air += ((h.jump > 0.05 ? 1 : 0) - this.air) * (1 - Math.exp(-dt * (h.jump > 0.05 ? 12 : 16)));
    this.trunk(dt, h, t, moving);
    group.updateMatrixWorld(true);
    const long = 1 / Math.max(cadence(h.speed, h.turn, w), 0.04); // s a stride takes
    for (const k of [0, 1]) this.ahead[k] = clamp((h.speed * table.duty[k] * long) / 2, -0.4, 0.66);
    for (let i = 0; i < 4; i++) this.foot(dt, i, group, yaw, ground, h, table, t, pace, long);
    this.legs.forEach((l, i) => {
      this.leg(l, h);
      // Braking, the ground comes slower than reckoned: a hoof lands as far ahead as the leg reaches, no further.
      // (Not where the ground falls away under it: there it is short downwards, and closer by it is no nearer.)
      const came = this.landed.some((o) => o.leg === i);
      for (let k = 0; k < 4 && came && l.late > 0.002; k++) {
        const c = Math.cos(yaw), s = Math.sin(yaw), root = l.fore ? this.rest.Chest.z + 0.1 : this.rest.Hips.z, z = s * (l.spot.x - at.x) + c * (l.spot.z - at.z) - root;
        if (Math.abs(z) < 0.2) break;
        const by = -Math.sign(z) * Math.min(2 * l.late, Math.abs(z) - 0.2);
        l.spot.x += s * by;
        l.spot.z += c * by;
        l.spot.y = ground(l.spot.x, l.spot.z);
        for (const o of this.landed) if (o.leg === i) o.at.copy(l.spot);
        this.leg(l, h);
      }
      this.short = Math.max(this.short, l.late);
    });
    this.hairs(dt, h, yaw);
  }

  /** Back, hips, chest, neck, head and all that hangs on them. */
  private trunk(dt: number, h: HorseWay, t: number, moving: number): void {
    const b = this.b, w = h.weights;
    const wave = (when: number, times = 1): number => Math.cos(TAU * times * (t - when));
    const walk = moving * w[0], trot = moving * w[1], run = moving * w[2];
    this.idle(dt, h);
    const [rl, rr] = this.restW; // a hip drops on the side of the leg that rests
    // The hip of the hind leg that swings drops; the loins bend as the hind legs come under it at a gallop, and stretch as they push.
    b.Hips.rotation.set(
      (h.leap?.mode ? 0.35 : 1) * run * (-0.05 - 0.135 * wave(0.56)) + (h.leap ? h.leap.hips : this.air * (h.rising ? 0.1 : -0.12)) - 0.02 * trot,
      walk * 0.05 * wave(0.94) + trot * 0.02 * wave(0.175),
      walk * 0.05 * wave(0.25) + trot * 0.025 * wave(0.36) + 0.075 * (rr - rl),
    );
    b.Chest.rotation.set(run * 0.03 * wave(0.05) + (h.leap?.chest ?? 0), walk * -0.03 * wave(0.19) - trot * 0.015 * wave(0.675), walk * 0.025 * wave(0.5) - trot * 0.012 * wave(0.36));
    b.Back.position.x = this.rest.Back.x - this.rest.Root.x + 0.018 * (rl - rr);
    // The neck: down to the grass (the withers come down with it), or nodding with its stride; it looks where it goes, or at
    // what it looks at.
    const g = h.grazing * h.grazing * (3 - 2 * h.grazing), up = 1 - g;
    b.Back.rotation.x = 0.04 * g;
    b.Hips.rotation.x -= 0.04 * g;
    b.Chest.rotation.x += 0.18 * g;
    // (it slides out of the chest, down and ahead, or it folds deep behind the shoulder's point)
    b.Neck1.position.copy(this.rest.Neck1).sub(this.rest.Chest).add(_v.set(0, -0.05 * g, 0.12 * g));
    const look = this.gaze;
    const bend = clamp(look.yaw, -0.9, 0.9) * up + clamp(h.turn, -1, 1) * 0.16 * moving * up;
    const nod = h.nod * up;
    b.Neck1.rotation.set(GRASS[0] * g + nod * 0.62 + look.pitch * 0.4, bend * 0.34, 0, 'YXZ');
    b.Neck2.rotation.set(GRASS[1] * g + nod * 0.28 + look.pitch * 0.3, bend * 0.26, 0, 'YXZ');
    b.Neck3.rotation.set(GRASS[2] * g + nod * 0.1, bend * 0.2, 0, 'YXZ');
    const chew = g > 0.85 ? Math.sin(this.t * 8.5) : 0;
    const shake = h.shaking ? Math.sin(this.t * 25) * 0.16 : 0;
    b.Head.rotation.set(GRASS[3] * g - nod * 0.55 - look.pitch * 0.35 + (g > 0.85 ? 0.05 * Math.max(0, Math.sin(this.t * 1.7)) + 0.02 * chew : 0) + run * 0.05, bend * 0.2 + shake * 0.4, shake, 'YXZ');
    b.Jaw.rotation.x = g > 0.85 ? 0.05 + 0.045 * chew : h.ridden ? 0.012 + 0.012 * Math.max(0, Math.sin(this.t * 0.9)) * Math.max(0, Math.sin(this.t * 6)) : 0;
    b.Jaw.rotation.y = g > 0.85 ? 0.03 * Math.cos(this.t * 8.5) : 0;
    for (const [i, s] of [[0, 1], [1, -1]] as const) {
      const e = this.ears[i], q = 1 - Math.exp(-dt * 11);
      e.x += (e.tx - e.x) * q;
      e.y += (e.ty - e.y) * q;
      const flat = 0.35 * run; // a little back at a gallop
      b[i ? 'EarR' : 'EarL'].rotation.set(e.x * (1 - 0.6 * run) - flat, s * (e.y + 0.5 * flat), -s * 0.12 * flat, 'YXZ');
      // The upper lids, about the long way of each eye: a little down when it has stood long, quite down as it blinks.
      const lid = Math.max(this.blink, this.still > 20 && !h.ridden ? 0.3 : 0);
      b[i ? 'LidR' : 'LidL'].setRotationFromAxisAngle(_v.set(-s * 0.3105, -0.5638, 0.7653), -s * lid * 1.05);
    }
    this.hang(dt, h, run, trot);
  }

  /** The tail, and the irons nobody stands in: each joint a spring after the one before it. */
  private hang(dt: number, h: HorseWay, run: number, trot: number): void {
    const b = this.b, d = Math.min(dt, 0.05);
    const c = Math.cos(this.wasYaw), s = Math.sin(this.wasYaw);
    const ax = dt > 0 ? clamp((this.vel.x - this.wasVel.x) / dt, -30, 30) : 0, az = dt > 0 ? clamp((this.vel.z - this.wasVel.z) / dt, -30, 30) : 0, ay = dt > 0 ? clamp((this.vel.y - this.wasVel.y) / dt, -30, 30) : 0;
    const ahead = ax * s + az * c, side = ax * c - az * s;
    const v = Math.max(0, h.speed);
    const up = 0.34 * trot + 0.62 * run + 0.25 * this.air; // it carries it higher the faster it goes
    const steps = Math.max(1, Math.ceil(d / 0.012)), q = d / steps;
    for (let n = 0; n < steps; n++) {
      for (let i = 0; i < 5; i++) {
        const p = this.tail[i], before = i ? this.tail[i - 1] : null;
        const stiff = [150, 60, 42, 34, 28][i], damp = [15, 7.5, 5.5, 4.6, 4.2][i];
        const blown = i ? 0.028 * v * (1 - 0.1 * i) : 0; // the air holds it back
        const tx = (i ? 0.25 * (before!.x - (i === 1 ? up : 0)) : up) + blown * (i === 1 ? 0.4 : 1) * (i > 2 ? 0.55 : 1) + clamp(ahead, -8, 8) * 0.012 + clamp(ay, -20, 20) * (i > 1 ? 0.004 : 0.0015);
        const tz = (i ? 0.55 * before!.z : 0) - clamp(side, -8, 8) * 0.012 + clamp(h.turn, -1.5, 1.5) * 0.05 * (i ? 1 : 0.5) + (i < 3 ? this.flick * [0.3, 0.34, 0.25][i] : 0);
        p.vx += ((tx - p.x) * stiff - p.vx * damp) * q;
        p.vz += ((tz - p.z) * stiff - p.vz * damp) * q;
        p.x = clamp(p.x + p.vx * q, -0.25, 1.3);
        p.z = clamp(p.z + p.vz * q, -0.9, 0.9);
      }
      const r = this.iron;
      r.v += ((clamp(ahead, -12, 12) * 0.05 - r.a) * 55 - r.v * 3.2) * q;
      r.a = clamp(r.a + r.v * q, -0.8, 0.8);
    }
    this.tail.forEach((p, i) => b[`Tail${i + 1}`].rotation.set(p.x, 0, p.z));
    const r = this.iron;
    r.on += ((h.ridden ? 1 : 0) - r.on) * (1 - Math.exp(-dt * 6));
    // A foot in it turns the iron across, on a leather that turns with it.
    for (const [n, k] of [['IronL', 1], ['IronR', -1]] as const) {
      b[n].rotation.set(r.a * (1 - r.on), k * 1.45 * r.on, 0, 'YXZ');
      b[n].position.z = this.rest[n].z - this.rest.Back.z - 0.045 * r.on;
    }
  }

  /** What it does of its own accord: the leg it rests, where it looks, its ears, its eyes, a flick of the tail. */
  private idle(dt: number, h: HorseWay): void {
    const n = this.next, r = this.rand;
    n.rest -= dt;
    const quiet = this.still > 1.5 && !h.ridden && h.grazing < 0.3;
    if (!quiet) this.restLeg = -1;
    else if (n.rest <= 0) {
      n.rest = 14 + 26 * r();
      const other = this.restLeg === 2 ? 3 : 2;
      this.restLeg = r() < 0.3 && this.restLeg >= 0 ? -1 : this.restLeg < 0 ? (r() < 0.5 ? 2 : 3) : other;
    }
    for (const i of [0, 1]) this.restW[i] += clamp((this.restLeg === 2 + i ? 1 : 0) - this.restW[i], -dt / 0.9, dt / 1.3);
    // A look round: at who is near, or at nothing in particular.
    const g = this.gaze;
    g.until -= dt;
    n.look -= dt;
    if (n.look <= 0) {
      n.look = 5 + 9 * r();
      g.until = h.look ? 3 + 3 * r() : 1.5 + 2.5 * r();
      [g.toYaw, g.toPitch] = [(r() - 0.5) * 1.1, (r() - 0.5) * 0.16];
    }
    let [yaw, pitch] = g.until > 0 ? [g.toYaw, g.toPitch] : [0, 0];
    if (g.until > 0 && h.look) {
      _v.copy(h.look).sub(this.was);
      const a = wrap(Math.atan2(_v.x, _v.z) - this.wasYaw), far = Math.hypot(_v.x, _v.z);
      if (Math.abs(a) < 2.2 && far > 0.6) [yaw, pitch] = [clamp(a, -0.95, 0.95), clamp(0.1 - 0.2 * (h.look.y - this.was.y - 1.7) / Math.max(1.2, far), -0.15, 0.25)];
    }
    const calm = this.still > 0.4 && !h.ridden ? 1 : 0.12;
    const k = 1 - Math.exp(-dt * 2.6);
    g.yaw += (yaw * calm - g.yaw) * k;
    g.pitch += (pitch * calm - g.pitch) * k;
    for (const i of [0, 1]) {
      if ((n.ear[i] -= dt) > 0) continue;
      n.ear[i] = 0.7 + 3.6 * r();
      const e = this.ears[i], what = r();
      // Pricked ahead, out to the side, or back to who rides it.
      if (what < (h.ridden ? 0.45 : 0.62)) [e.tx, e.ty] = [0.12 * r(), -0.15 * r()];
      else if (what < 0.82) [e.tx, e.ty] = [-0.1 - 0.15 * r(), 0.5 + 0.5 * r()];
      else [e.tx, e.ty] = [-0.35 - 0.2 * r(), 1.1 + 0.7 * r()];
    }
    if ((n.blink -= dt) <= 0) n.blink = 2.5 + 6 * r();
    this.blink = n.blink < 0.2 ? Math.sin((n.blink / 0.2) * Math.PI) : 0;
    if ((n.tail -= dt) <= 0) n.tail = 3 + 9 * r();
    this.flick = n.tail < 0.85 ? Math.sin((n.tail / 0.85) * TAU) * (h.ridden && this.still === 0 ? 0.35 : 0.95) : 0;
  }

  /** A hoof on its spot, or on its way to the next one. */
  private foot(dt: number, i: number, group: THREE.Object3D, yaw: number, ground: Ground, h: HorseWay, table: Table, t: number, pace: number, long: number): void {
    const l = this.legs[i], end = l.fore ? 0 : 1;
    const duty = table.duty[end], since = part(t - table.land[i]);
    const stands = this.still > 0;
    // Where it belongs: under the shoulder or the hip, nearer the middle the faster it goes; the forelegs apart to graze.
    const w = h.weights, close = 1 - 0.3 * w[1] - 0.45 * w[2];
    const spread = l.fore ? (l.side > 0 ? 0.24 : -0.16) * step(0.1, 0.6, h.grazing) : 0;
    const rests = l.fore ? 0 : this.restW[l.side > 0 ? 0 : 1];
    const x = l.footX * close - 0.012 * l.side * rests, z = l.toe.z + (stands ? spread + 0.075 * rests : l.under * step(0.3, 1.4, pace) + l.behind * w[2]);
    const c = Math.cos(yaw), s = Math.sin(yaw), at = group.position;
    const put = (px: number, pz: number, y: number): void => void l.spot.set(at.x + c * px + s * pz, y, at.z - s * px + c * pz);
    const under = (px: number, pz: number): number => ground(at.x + c * px + s * pz, at.z - s * px + c * pz);
    const lift = (): void => {
      const dx = l.spot.x - at.x, dz = l.spot.z - at.z;
      l.from.set(c * dx - s * dz, l.spot.y, s * dx + c * dz); // (its height in the world)
      l.fromYaw = wrap(l.yaw - yaw);
      l.carries = false;
      l.p = 0;
    };
    const turn = h.leap ? legTurn(h.leap, l.fore, l.side === this.lead) : null;
    if (turn) {
      // A jump: each leg by the seconds of it.
      l.own = 0;
      l.air += (turn.air - l.air) * (1 - Math.exp(-dt * 45));
      if (l.carries) {
        if (turn.hold) {
          l.p = Math.min(0.97, l.p + dt / 0.24);
          if (l.late < 0.03) return;
        }
        lift();
        return;
      }
      if (turn.hold && l.p < 1 && l.air < 0.4 && !l.gone) turn.left = 0;
      if (turn.left === null) {
        // Up under it: where it would come down, if it came down now.
        l.p += (0.5 - l.p) * (1 - Math.exp(-dt * 20));
        l.gone = true;
        const e = 1 - Math.exp(-dt * 18);
        const dx = l.spot.x - at.x, dz = l.spot.z - at.z, px = c * dx - s * dz, pz = s * dx + c * dz;
        const qx = mix(px, x, e), qz = mix(pz, !l.fore && h.leap!.f < 0.5 ? z - 0.6 : z + 0.4 * this.ahead[end], e); // (a hind leg is left behind first)
        put(qx, qz, under(qx, qz));
        l.from.set(qx, l.spot.y, qz);
        l.fromYaw = 0;
        l.yaw = yaw;
        return;
      }
      if (l.gone) {
        l.gone = false;
        l.p = 0.5;
      }
      l.p = Math.min(1, l.p + (turn.left > dt ? ((1 - l.p) * dt) / turn.left : 1));
      const p = l.p, e = p >= 1 ? 1 : 1 - (1 - (p - 0.0)) ** 2, tz = l.toe.z + turn.ahead;
      put(mix(l.from.x, x, e), mix(l.from.z, tz, e), 0);
      l.spot.y = ground(l.spot.x, l.spot.z);
      l.yaw = yaw;
      if (p < 1) return;
      l.carries = true;
      l.p = 0;
      this.landed.push({ leg: i, at: l.spot.clone() });
      return;
    }
    if (l.gone) [l.gone, l.p] = [false, 0.45]; // over it, and down in its own time
    // Over a jump each leg leaves the ground in its turn: the forelegs first, and they come down first.
    const j = h.leap ? 0 : h.jump, up = l.fore ? (h.rising ? step(0.02, 0.35, j) : step(0.12, 0.75, j)) : h.rising ? step(0.12, 0.6, j) : step(0.04, 0.4, j);
    l.air += (up - l.air) * (1 - Math.exp(-dt * 40));
    if (j > 0.05 || (l.air > 0.05 && !h.leap)) {
      l.carries = false;
      l.own = 0;
      l.p = 0.97;
      l.from.set(x, 0, z + 0.7 * this.ahead[end]);
      l.fromYaw = 0;
      put(l.from.x, l.from.z, (l.from.y = under(l.from.x, l.from.z)));
      l.yaw = yaw;
      return;
    }
    if (l.carries) {
      if (stands) {
        // Standing: a hoof that ended up too far from where it belongs takes a step, one at a time.
        const dx = at.x + c * x + s * z - l.spot.x, dz = at.z - s * x + c * z - l.spot.z;
        const off = Math.hypot(dx, dz) + 0.25 * Math.abs(wrap(yaw - l.yaw));
        if (off > (rests > 0 && rests < 1 ? 0.03 : 0.085) && this.still > 0.12 && this.legs.every((o) => o.carries)) {
          lift();
          l.own = 0.42;
        } else l.p += (0.3 - l.p) * (1 - Math.exp(-dt * 8)); // the heel down again
      } else {
        const left = since < duty ? (duty - since) * long : 0;
        l.p = left > dt ? l.p + ((1 - l.p) * dt) / left : 1;
        if (l.p >= 1 || (l.p > 0.5 && l.late > (l.p > 0.85 ? 0.012 : 0.06))) lift(); // (braking hard it leaves the ground sooner, as soon as the leg is at its end)
      }
      if (l.carries) return;
    }
    // On its way: to where the body will be when it lands, as far ahead as it will be left behind while it carries. It goes
    // by the body, not by the ground: off the ground at the speed the ground has under the horse, and nearly so back onto it.
    const own = l.own > 0;
    let left = own ? l.own : since < duty && l.p > 0.5 ? 0.03 : (1 - since) * long;
    if (stands && !own) left = Math.min(left, Math.max(0.03, 0.4 * (1 - l.p)));
    left = l.p > 0.98 && left < 0.05 ? 0 : Math.min(left, 0.9);
    // (from one gait to the next its turn may come at once: a leg takes SWING seconds all the same)
    l.p = Math.min(1, l.p + Math.min(left > dt ? ((1 - l.p) * dt) / left : 1, dt / SWING));
    if (own) l.own = Math.max(0, l.own - dt) || (l.p < 1 ? 1e-3 : 0);
    const carry = own || stands ? 0 : duty * long; // s
    const half = clamp((h.turn * carry) / 2, -0.5, 0.5), z1 = z + (own || stands ? 0 : this.ahead[end]);
    const tx = Math.cos(half) * x + Math.sin(half) * z1, tz = Math.cos(half) * z1 - Math.sin(half) * x;
    const gone = own || stands ? 0 : h.speed * (1 - duty) * long, pull = -gone * Math.min(1, 0.7 / Math.max(0.01, Math.abs(gone)));
    const p = l.p, q = 1 - p, e = p * p * (3 - 2 * p);
    put(mix(l.from.x, tx, e), mix(l.from.z, tz, e) + pull * (p * q * q - 0.8 * p * p * q), p < 1 ? mix(l.from.y, under(tx, tz), step(0.05, 0.75, p)) : under(tx, tz));
    l.yaw = yaw + mix(l.fromYaw, half, e);
    if (p < 1) return;
    l.carries = true;
    l.p = 0;
    if (!own) this.landed.push({ leg: i, at: l.spot.clone() });
    l.own = 0;
  }

  /** The leg's joints from its hoof up. */
  private leg(l: Leg, h: HorseWay): void {
    const w = h.weights, table = _o, end = l.fore ? 0 : 1, p = l.p;
    const still = this.still > 0, own = l.own > 0;
    // Where the toe is, and how hoof and pastern are tipped.
    const toe = _v;
    let tip: number, bend: number;
    const yaw = l.yaw;
    const give = still ? 0.02 : table.give;
    if (l.carries) {
      toe.copy(l.spot);
      const heel = step(HEEL, 1.04, p) ** 1.15;
      tip = OFF * heel;
      bend = -give * Math.sin(Math.PI * Math.min(1, p / 0.93)) ** 0.8 + 0.62 * OFF * heel;
      if (!l.fore) {
        const r = this.restW[l.side > 0 ? 0 : 1];
        if (r > 0) [tip, bend] = [mix(tip, 0.62, r), mix(bend, 0.42, r)];
      }
    } else {
      toe.copy(l.spot);
      const [a, b] = l.fore ? [0.95, 1.35] : [0.85, 1.5];
      const top = (a / (a + b)) ** a * (b / (a + b)) ** b;
      const high = own ? 0.05 : still ? 0.03 : table.high[end];
      toe.y += (high * p ** a * (1 - p) ** b) / top;
      const most = own || still ? 0.6 : table.tip[end];
      const off = l.tip;
      tip = keyed(p, [[0, off], [0.3, most], [0.84, 0.02], [0.93, -0.09], [1, 0]]);
      bend = keyed(p, [[0, 0.62 * off], [0.32, 0.78 * most], [0.82, 0.05], [1, 0]]);
    }
    const parent = l.fore ? this.b.Chest : this.b.Hips;
    const base = l.fore ? this.rest.Chest : this.rest.Hips;
    const J = l.j, n = J.length;
    // The body's own tipping, taken off: the hoof is flat on the ground, not on the horse.
    _e.setFromRotationMatrix(parent.matrixWorld, 'YXZ');
    const tilt = _e.x, own2 = _e.y;
    // From the toe to the joint in the hoof, and on to the fetlock, in the world; then in the frame of chest or hips.
    const hoof = J[n - 1], past = J[n - 2], root = J[0];
    _m.copy(parent.matrixWorld).invert();
    const rise = (): void => {
      const a1 = turn2(sub(hoof, l.toe), tip, { y: 0, z: 0 });
      _w.set(toe.x + Math.sin(yaw) * a1.z, toe.y + a1.y, toe.z + Math.cos(yaw) * a1.z).applyMatrix4(_m).add(base);
    };
    rise();
    if (l.carries && p > 0.4 && !still) {
      // A leg at the end of its reach lifts its heel sooner: as far as it takes.
      const from = tip, was = bend;
      const lacks = (): number => {
        const d = Math.hypot(_w.x - l.x, root.y - _w.y), f = turn2(sub(past, hoof), bend - tilt, { y: root.y - d, z: _w.z });
        return Math.hypot(f.y - root.y, f.z - root.z) - this.most(l, f);
      };
      if (lacks() > 0) {
        let a = 0, b = Math.max(0, 1.25 - from);
        for (let k = 0; k < 7; k++) {
          const m = (a + b) / 2;
          tip = from + m;
          bend = was + 0.62 * m;
          rise();
          if (lacks() > 0) a = m;
          else b = m;
        }
        tip = from + b;
        bend = was + 0.62 * b;
        rise();
      }
    }
    if (l.carries) l.tip = tip;
    if (l.air > 0.001) {
      // Over a jump: the forelegs tucked up, the hind legs left behind, then drawn after.
      const up = h.rising ? 1 : 0.55;
      let zz = l.fore ? root.z + 0.36 : root.z - 0.56 + 0.5 * (1 - up), yy = l.fore ? 0.62 + 0.12 * (1 - up) : 0.52 - 0.07 * up, arch = l.fore ? 1.5 : 1.1;
      const q = h.leap;
      if (q?.mode) {
        // The higher the jump the tighter: knees up and hooves under the elbows; behind the hocks fold as it comes over.
        const big = clamp(q.rise / 1.1, 0.35, 1.1), back = q.mode === 2 ? step(0.38, 0.72, q.f) : 0;
        if (l.fore) {
          // (reckoned from the elbow, brought up with the arm: the forearm nearly level, the cannon folded back under it, the hoof from there)
          const e = turn2(sub(J[2], J[1]), -0.7, J[1]), rf = len(sub(J[3], J[2])), rc = len(sub(past, J[3])), d = rf - rc + mix(0.12, 0.05, big), a = mix(0.95, 0.35, big);
          const f = turn2(sub(past, hoof), 1.3, { y: 0, z: 0 });
          arch = 1.3 + tilt;
          [zz, yy] = [e.z + d * Math.cos(a) - f.z, e.y - d * Math.sin(a) - f.y];
        } else {
          [zz, yy] = [root.z + mix(-0.7, -0.36, back), mix(0.42, mix(0.6, 0.72, big), back)];
          arch = mix(0.7, 1.35, back);
        }
      }
      _w.lerp(_e2.set(l.footX * 0.8, yy - (q?.slack ?? 0), zz), l.air);
      tip = mix(tip, l.fore ? 1.9 : 1.5, l.air);
      bend = mix(bend, arch, l.air);
    }
    const lean = Math.atan2(_w.x - l.x, root.y - _w.y) - Math.atan2(l.footX - l.x, root.y - hoof.y);
    const drop = Math.hypot(_w.x - l.x, root.y - _w.y) * Math.cos(Math.atan2(l.footX - l.x, root.y - hoof.y));
    const coffin: P2 = { y: root.y - drop, z: _w.z };
    const pastern = bend - tilt;
    const fet = turn2(sub(past, hoof), pastern, coffin);
    let up1: number, low: number; // the absolute turn of forearm or gaskin, and of the cannon
    const B = l.bones;
    let first: number, second = 0;
    if (l.fore) {
      const [top, arm0, elbow0, knee] = J;
      const swing = wrap(ang(fet.y - top.y, fet.z - top.z) - ang(past.y - top.y, past.z - top.z)); // against as it stands: + is back
      // The blade lies in muscle: where the leg is at its longest it glides down along the ribs, a few centimetres.
      const need = clamp(len(sub(fet, top)) - this.most(l, fet) + GLIDE + 0.012, 0, 0.09), glide = GLIDE * (1 - (1 - Math.min(1, need / (2 * GLIDE))) ** 2);
      const d = Math.max(1e-6, len(sub(fet, top))), gy = ((fet.y - top.y) / d) * glide, gz = ((fet.z - top.z) / d) * glide;
      const blade = { y: top.y + gy, z: top.z + gz }, arm = { y: arm0.y + gy, z: arm0.z + gz }, elbow = { y: elbow0.y + gy, z: elbow0.z + gz };
      B.Blade.position.y = l.at.y + gy;
      B.Blade.position.z = l.at.z + gz;
      first = clamp(BLADE * swing, -0.3, 0.3);
      const point = turn2(sub(arm, blade), first, blade);
      const ra = len(sub(elbow, arm)), rf = len(sub(knee, elbow0)), rc = len(sub(past, knee));
      const straight = (rf + rc) * 0.9994;
      const far = len(sub(fet, point));
      this.miss(l, far - ra - straight);
      const elbowAt = corner(point, ra, fet, Math.min(straight, far + ra), -1);
      const rest = ang(elbow.y - arm.y, elbow.z - arm.z);
      let turned = wrap(ang(elbowAt.y - point.y, elbowAt.z - point.z) - rest);
      if (l.carries) l.arm = turned;
      else {
        // In the air the upper arm goes from where it was as the hoof left to where it will be as it lands, a little higher between.
        const goal = this.landingArm(l, point, ra, straight);
        turned = mix(l.arm, goal, step(0.05, 0.95, p)) + Math.sin(Math.PI * Math.min(1, p * 1.05)) * (0.1 * w[0] + 0.16 * w[1] + 0.2 * w[2]) * (still ? 0.4 : 1);
        turned = mix(turned, h.leap?.mode ? -0.7 : -0.55, l.air);
      }
      turned = clamp(turned, -0.75, 0.6);
      second = turned;
      const E = turn2(sub(elbow, arm), turned, point);
      const K = corner(E, rf, fet, rc, 1);
      up1 = wrap(ang(K.y - E.y, K.z - E.z) - ang(knee.y - elbow0.y, knee.z - elbow0.z));
      low = wrap(ang(fet.y - K.y, fet.z - K.z) - ang(past.y - knee.y, past.z - knee.z));
      if (low < up1) low = up1; // a knee doesn't bend forward
      B.Blade.rotation.set(first, 0, lean);
      B.Arm.rotation.x = second - first;
      B.Fore.rotation.x = up1 - second;
      B.Knee.rotation.x = B.FCannon.rotation.x = (low - up1) / 2;
      B.FFet.rotation.x = B.FPast.rotation.x = wrap(pastern - low) / 2;
      B.FHoof.rotation.set(tip - tilt - pastern, clamp(wrap(yaw - own2), -0.5, 0.5), -lean);
    } else {
      const hip = J[0];
      const far = len(sub(fet, hip));
      const flex = this.flexFor(far);
      this.miss(l, far - this.reach.long[0]);
      const a = chain(J, flex);
      first = wrap(ang(fet.y - hip.y, fet.z - hip.z) - ang(a.fet.y - hip.y, a.fet.z - hip.z));
      up1 = first + a.gaskin;
      low = first + a.cannon;
      B.Thigh.rotation.set(first, 0, lean);
      B.Gaskin.rotation.x = a.gaskin;
      B.Hock.rotation.x = B.HCannon.rotation.x = (a.cannon - a.gaskin) / 2;
      B.HFet.rotation.x = B.HPast.rotation.x = wrap(pastern - low) / 2;
      B.HHoof.rotation.set(tip - tilt - pastern, clamp(wrap(yaw - own2), -0.5, 0.5), -lean);
    }
  }

  /** How far from the top of a leg its fetlock can be, on that side of it (m). */
  private most(l: Leg, fet: P2): number {
    const J = l.j;
    if (!l.fore) return this.reach.long[0];
    const [blade, arm, elbow, knee, past] = J;
    const swing = wrap(ang(fet.y - blade.y, fet.z - blade.z) - ang(past.y - blade.y, past.z - blade.z));
    const point = turn2(sub(arm, blade), clamp(BLADE * swing, -0.3, 0.3), blade);
    const long = len(sub(elbow, arm)) + (len(sub(knee, elbow)) + len(sub(past, knee))) * 0.9994;
    return len(sub(fet, blade)) - len(sub(fet, point)) + long * 0.995 + GLIDE;
  }

  private miss(l: Leg, by: number): void {
    l.late = l.carries ? Math.max(0, by) : 0;
  }

  /** How the upper arm will be turned when the leg comes down straight on its spot. */
  private landingArm(l: Leg, point: P2, ra: number, straight: number): number {
    const [, arm, elbow] = l.j, hoof = l.j[5], past = l.j[4];
    // The spot as it will be seen from the shoulder: as far ahead as a stance reaches.
    const ahead = hoof.z + l.under + this.ahead[0];
    const fet = { y: past.y, z: ahead + past.z - hoof.z };
    const e = corner(point, ra, fet, straight, -1);
    return wrap(ang(e.y - point.y, e.z - point.z) - ang(elbow.y - arm.y, elbow.z - arm.z));
  }

  private flexFor(far: number): number {
    const { bend, long } = this.reach;
    if (far >= long[0]) return bend[0];
    let a = 0, b = long.length - 1;
    if (far <= long[b]) return bend[b];
    while (b - a > 1) {
      const m = (a + b) >> 1;
      if (long[m] > far) a = m;
      else b = m;
    }
    return mix(bend[a], bend[b], (long[a] - far) / Math.max(1e-6, long[a] - long[b]));
  }

  /** Mane and forelock: they lag behind the neck, bounce with it, and stream back in the wind of its own speed. */
  private hairs(dt: number, h: HorseWay, yaw: number): void {
    if (dt <= 0) return;
    const s = this.sway, d = Math.min(dt, 0.05);
    const c = Math.cos(yaw), n = Math.sin(yaw);
    const ax = clamp((this.vel.x - this.wasVel.x) / dt, -25, 25), ay = clamp((this.vel.y - this.wasVel.y) / dt, -25, 25), az = clamp((this.vel.z - this.wasVel.z) / dt, -25, 25);
    const to = { x: -(ax * c - az * n) * 0.004 - h.turn * 0.02, y: -ay * 0.006 + Math.max(0, h.speed) * 0.004, z: -(ax * n + az * c) * 0.004 - Math.max(0, h.speed) * 0.0085 };
    const steps = Math.max(1, Math.ceil(d / 0.012)), q = d / steps;
    for (let i = 0; i < steps; i++) for (const k of ['x', 'y', 'z'] as const) {
      const v = `v${k}` as 'vx' | 'vy' | 'vz';
      s[v] += ((to[k] - s[k]) * 95 - s[v] * 9) * q;
      s[k] = clamp(s[k] + s[v] * q, -0.12, 0.12);
    }
    this.swing.set(s.x, s.y, s.z);
  }
}

const _e2 = new THREE.Vector3();

/** Neck and head to reach the grass with its lips (rad): three pieces of the neck, the head. */
const GRASS = [1.15, 0.302, 0, -1.222] as const;

/** A hind leg with stifle and hock bent by `flex` more than standing: how far gaskin and cannon are turned from the thigh, and where its fetlock is. */
function chain(J: P2[], flex: number): { gaskin: number; cannon: number; fet: P2 } {
  const [, k, hock, past] = J;
  // The stifle bends the shin back, the hock the cannon forward again: about as much, as the tendons between them have it.
  const gaskin = flex, cannon = flex - 1.04 * flex;
  const j = turn2(sub(hock, k), gaskin, k);
  return { gaskin, cannon, fet: turn2(sub(past, hock), cannon, j) };
}

function reachOf(J: P2[]): Reach {
  const n = 80, bend = new Float32Array(n), long = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    bend[i] = mix(-0.42, 1.5, i / (n - 1));
    long[i] = len(sub(chain(J, bend[i]).fet, J[0]));
  }
  return { bend, long };
}
