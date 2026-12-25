import * as THREE from 'three';
import type { RiderFeel } from './horses';
import type { Stood } from './bikeBoard';

/**
 * Getting on a horse and off it (Yoshi: "proper leg movement at all speeds and all movements"). Your own figure was in the
 * saddle in one frame, the others' slid up and into it in 0.4 s with the leg through the horse. Now as a rider does it: a
 * step to the horse's side, the near foot into its stirrup, up on it with the hands on the saddle, the other leg back over
 * the croup and down to its own stirrup, and the hips into the saddle. From the left or the right, whichever side they
 * stand on. Off it is the same backwards.
 *
 * Your own figure (world/horseCam.ts) and everyone else's (net/avatars.ts) do it alike. Drawing only: you ride as soon as
 * before, and the horse setting off at once takes them along.
 */
export interface HorseSeat { x: number; y: number; z: number; yaw: number; horse: RiderFeel }

/** What to draw: where the figure's root goes, its seat, and how far in (Pose.ride). */
export interface Mounted { at: THREE.Vector3; seat: HorseSeat; w: number }

/** Further than this (m) from the saddle where one stood is no step away: on it (or off it) at once. */
export const MOUNT_NEAR = 3.2;
/** Off a horse that still goes faster than this (m/s): on one's feet at once. */
export const MOUNT_FAST = 2.5;
/** The step to the horse: s it takes at least, and more for every m; how high the feet go (m). s up and over it, and how much quicker down. */
const WALK = { time: 0.2, more: 0.3, lift: 0.08 };
const UP_S = 1.3;
const DOWN = 1.15;
/** The figure's root under its seat (net/swat.ts SEAT_HIP), its hip joints over the seat there (RIDE.hipUp), and over the ground when standing (m). */
const HIP = { seat: 0.8, up: 0.085, stands: 0.93 };
/** The saddle's deepest point over the horse's own ground, and its stirrups' treads (world/horses.ts SADDLE, STIRRUP) (m). */
const SADDLE = 1.64;
/** Beside the horse, m out from its middle and ahead of the saddle: the hips, the foot for the stirrup, and the one that goes over. */
const BESIDE = { hips: [0.6, -0.25], stirrup: [0.5, -0.08], over: [0.56, -0.36] } as const;

/** Walking off at once, as from a bike (world/bikeBoard.ts LEAVE); and another player's place on its way from the saddle's to beside the horse (COMES there). */
const LEAVE = { more: 10, leg: 3.5, step: 2, far: 4.5 };
const COMES = { seat: 0.3, runs: 7, most: 0.8 };

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const turn = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const _hips = new THREE.Vector3();
const _a = new THREE.Vector3();

/** The side of the horse they stand on: 1 its left (its own +x), -1 its right; right behind or ahead of it the left. */
export function sideOf(seat: HorseSeat, from: { x: number; z: number }): 1 | -1 {
  return (from.x - seat.x) * Math.cos(seat.yaw) - (from.z - seat.z) * Math.sin(seat.yaw) < -0.15 ? -1 : 1;
}

/** Into `out`: `o` m out to `side` of the saddle and `ahead` of it, at the height `y`. */
function beside(seat: HorseSeat, side: number, o: number, ahead: number, y: number, out: THREE.Vector3): THREE.Vector3 {
  const s = Math.sin(seat.yaw), c = Math.cos(seat.yaw);
  return out.set(seat.x + c * o * side + s * ahead, y, seat.z - s * o * side + c * ahead);
}

function walkTime(seat: HorseSeat, from: Stood, side = sideOf(seat, from)): number {
  beside(seat, side, BESIDE.hips[0], BESIDE.hips[1], 0, _hips);
  const far = Math.hypot(_hips.x - from.x, _hips.z - from.z);
  return far < 0.05 ? 0 : WALK.time + WALK.more * far;
}
/** s it takes in all. */
export const mountTime = (seat: HorseSeat, from: Stood): number => walkTime(seat, from) + UP_S;

/** A seat of its own, as `s` is now. */
export function horseCopy(s: HorseSeat): HorseSeat {
  return { ...s, horse: { ...s.horse, stirrups: [s.horse.stirrups[0].clone(), s.horse.stirrups[1].clone()] } };
}
function keep(dst: HorseSeat, s: HorseSeat): void {
  const own = dst.horse.stirrups;
  own[0].copy(s.horse.stirrups[0]);
  own[1].copy(s.horse.stirrups[1]);
  Object.assign(dst, s, { horse: Object.assign(dst.horse, s.horse, { stirrups: own }) });
}

/** Into `out` (its seat made by horseCopy): `t` s on the way from standing at `from` into `seat`, at its `side`. */
export function mounted(out: Mounted, seat: HorseSeat, from: Stood, t: number, side = sideOf(seat, from)): Mounted {
  const walk = walkTime(seat, from, side);
  const step = walk > 0 ? clamp(t / walk, 0, 1) : 1;
  const u = clamp((t - walk) / UP_S, 0, 1);
  const w = walk > 0 ? smooth(0, 0.6, step) : smooth(0, 0.08, u);
  const lift = seat.y - SADDLE - from.y; // the horse stands higher or lower than they do, or rises with its gait
  const h = out.seat.horse, near = side > 0 ? 0 : 1;
  // The hips: beside the horse, up on the stirrup, over and down into the saddle.
  const o = BESIDE.hips[0] - 0.26 * smooth(0.22, 0.55, u) - (BESIDE.hips[0] - 0.26) * smooth(0.58, 0.92, u);
  const ahead = BESIDE.hips[1] * (1 - smooth(0.25, 0.6, u));
  const high = HIP.stands + (1.8 - HIP.stands) * smooth(0.2, 0.6, u) - (1.8 - SADDLE - HIP.up) * smooth(0.72, 1, u);
  beside(seat, side, o, ahead, 0, _hips);
  const go = smooth(0, 1, step);
  out.at.set(from.x + (_hips.x - from.x) * go, from.y + (high - HIP.seat - HIP.up + lift * smooth(0.2, 0.6, u)) * w, from.z + (_hips.z - from.z) * go);
  const yaw = from.yaw + turn(seat.yaw + Math.PI - from.yaw) * smooth(0, 0.9, step);
  Object.assign(out.seat, { x: seat.x, y: seat.y, z: seat.z, yaw: yaw - Math.PI });
  out.w = w;
  // The gait, once in the saddle; leaning over the withers on the way (as at a gallop).
  const sits = smooth(0.8, 1, u), r = seat.horse;
  Object.assign(h, { gait: r.gait, trot: r.trot * sits, speed: r.speed * sits, bounce: r.bounce * sits, pitch: r.pitch * sits, roll: r.roll * sits, jump: r.jump * sits });
  h.gallop = Math.max(r.gallop * sits, 0.75 * smooth(0.12, 0.45, u) * (1 - smooth(0.72, 1, u)));
  // Where each foot stood, its step to the horse, then up: the near one into its stirrup, the other over the croup.
  for (const i of [0, 1] as const) {
    const first = i === near, foot = h.stirrups[i], iron = r.stirrups[i];
    const spot = first ? BESIDE.stirrup : BESIDE.over;
    if (from.feet) _a.copy(from.feet[i]);
    else _a.set(from.x + Math.cos(from.yaw) * (i ? 0.12 : -0.12) - Math.sin(from.yaw) * 0.12, from.y, from.z - Math.sin(from.yaw) * (i ? 0.12 : -0.12) - Math.cos(from.yaw) * 0.12);
    const f = first ? smooth(0.35, 1, step) : smooth(0, 0.65, step);
    beside(seat, side, spot[0], spot[1], from.y, foot);
    if (first) {
      const s = smooth(0, 0.27, u);
      foot.lerp(iron, s);
      const bulge = 0.12 * Math.sin(Math.PI * s); // round the iron's outside
      foot.x += Math.cos(seat.yaw) * side * bulge;
      foot.z -= Math.sin(seat.yaw) * side * bulge;
    } else if (u > 0) {
      const down = smooth(0.77, 1, u);
      const x = spot[0] - 0.08 * smooth(0.25, 0.5, u) - 0.88 * smooth(0.54, 0.88, u);
      const z = spot[1] - 0.24 * smooth(0.3, 0.6, u);
      beside(seat, side, x, z, from.y + (1.9 + lift) * smooth(0.22, 0.6, u), foot);
      foot.lerp(iron, down);
    }
    foot.lerp(_a, 1 - f);
    foot.y += walk > 0 ? WALK.lift * Math.sin(Math.PI * f) : 0;
    (h.over ??= [0, 0])[i] = first ? 0 : smooth(0.49, 0.66, u) * (1 - smooth(0.84, 0.99, u));
  }
  // The hands on the saddle's front, until they take the reins.
  h.reins = u > 0.9 ? r.reins : undefined;
  h.holds = smooth(0.1, 1, step) * smooth(0, 0.14, u) * (1 - smooth(0.76, 1, u));
  h.pommel = beside(seat, side, 0.05, 0.24, seat.y + 0.13, h.pommel ?? new THREE.Vector3());
  return out;
}

/** Someone on their way onto a horse or off it. */
export class Mounting {
  private readonly seat: HorseSeat; // as last ridden
  private readonly out: Mounted;
  private readonly from: Stood;
  private side: 1 | -1 = 1; // of the horse they get off at
  private leg = NaN; // getting off: s of the way down still to go, and which part of the step there is left (1..0)
  private step = 1;
  private readonly spot = { x: 0, z: 0 }; // where they got off
  private late = 0; // s since another player got off, as long as their place isn't there yet
  private t: number;
  /** On their feet: the last frame of getting off is drawn. */
  ends = false;

  /** Onto `seat` from where they stand; `sits`: in the saddle already (just seen, or about to get off). */
  constructor(seat: HorseSeat, stood: Stood, sits = false) {
    this.seat = horseCopy(seat);
    this.out = { at: new THREE.Vector3(), seat: horseCopy(seat), w: 0 };
    this.from = { ...stood };
    this.t = sits || Math.hypot(stood.x - seat.x, stood.z - seat.z) > MOUNT_NEAR ? Infinity : 0;
  }

  /** In the saddle. */
  get sits(): boolean {
    return this.t === Infinity;
  }

  /** Slow enough to get off step by step. */
  get slow(): boolean {
    return Math.abs(this.seat.horse.speed) < MOUNT_FAST;
  }

  private ridden(seat: HorseSeat): Mounted {
    const o = this.out;
    keep(o.seat, seat);
    Object.assign(o.seat.horse, { over: undefined, holds: 0 });
    o.at.set(seat.x, seat.y - HIP.seat, seat.z);
    o.w = 1;
    return o;
  }

  /** A frame on the horse: what to draw. */
  on(dt: number, seat: HorseSeat): Mounted {
    keep(this.seat, seat);
    this.leg = NaN;
    this.late = 0;
    if (!this.sits && (this.t += dt * (1 + Math.min(1, 0.25 * Math.abs(seat.horse.speed)))) >= mountTime(seat, this.from)) this.t = Infinity;
    return this.sits ? this.ridden(seat) : mounted(this.out, this.seat, this.from, this.t);
  }

  /** A frame off it, to where they stand now: what to draw, the last time once it `ends`. */
  off(dt: number, stood: Stood, other = false): Mounted {
    if (other && Number.isNaN(this.leg) && this.comes(dt, stood)) return this.sits ? this.ridden(this.seat) : mounted(this.out, this.seat, this.from, this.t);
    Object.assign(this.from, { feet: undefined, hands: undefined }, stood); // (not where their feet were as they got on)
    const starts = Number.isNaN(this.leg);
    if (starts) this.side = sideOf(this.seat, this.from);
    const walk = walkTime(this.seat, this.from, this.side);
    if (starts) (this.leg = clamp(this.t - walk, 0, UP_S)), (this.step = walk > 0 ? clamp(this.t / walk, 0, 1) : 0);
    // Walking off at once: quicker (LEAVE).
    if (starts) Object.assign(this.spot, { x: stood.x, z: stood.z });
    const quick = 1 + LEAVE.more * Math.hypot(stood.x - this.spot.x, stood.z - this.spot.z);
    if (this.leg > 0) this.leg = Math.max(0, this.leg - dt * DOWN * Math.min(LEAVE.leg, quick));
    else this.step = walk > 0 ? this.step - (dt * DOWN * Math.min(LEAVE.step, quick)) / walk : 0;
    this.t = this.leg > 0 ? walk + this.leg : walk * Math.max(0, this.step);
    Object.assign(this.seat.horse, { trot: 0, gallop: 0, speed: 0, bounce: 0, jump: 0 });
    if ((this.leg <= 0 && this.step <= 0) || Math.hypot(stood.x - this.seat.x, stood.z - this.seat.z) > LEAVE.far) (this.t = 0), (this.ends = true);
    return mounted(this.out, this.seat, this.from, this.t, this.side);
  }

  /** COMES: another player's place is still the horse's, or on its way from there. */
  private comes(dt: number, stood: Stood): boolean {
    const step = this.late > 0 ? Math.hypot(stood.x - this.spot.x, stood.z - this.spot.z) : Infinity;
    Object.assign(this.spot, { x: stood.x, z: stood.z });
    this.late += dt;
    return this.late < COMES.most && (step > COMES.runs * dt || Math.hypot(stood.x - this.seat.x, stood.z - this.seat.z) < COMES.seat);
  }
}
