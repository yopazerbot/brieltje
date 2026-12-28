import * as THREE from 'three';
import type { Seat } from '../net/avatars';

/**
 * Getting on a bike and off it (Yoshi: "proper leg movement at all speeds and all movements"). The rider was on the saddle
 * in one frame and beside the bike in one frame. Now as a person does it: a step to the bike's side, the hands to the
 * grips, and, standing on the foot away from the bike, the other leg back over the rack and down to its pedal while the
 * hips come over onto the saddle. From the left or the right, whichever side they stand on. Off it is the same backwards.
 *
 * Your own figure (world/bike.ts) and everyone else's (net/avatars.ts) do it alike. Drawing only: you ride as soon as
 * before, and setting off at once the leg comes over the rolling bike, the other foot on its pedal.
 */
export type BikeSeat = Seat & { root: NonNullable<Seat['root']>; bike: NonNullable<Seat['bike']> };

/** Where one stands beside it: on the ground, facing `yaw` (as a camera's); the balls of the feet and the wrists there, where known (Body.limbs). */
export interface Stood { x: number; y: number; z: number; yaw: number; feet?: [THREE.Vector3, THREE.Vector3]; hands?: [THREE.Vector3, THREE.Vector3] }

/** Further than this (m) from the bike's middle where one stood is no step away: on it (or off it) at once. */
export const SADDLE_NEAR = 2.6;
/** Off a bike that still rolls faster than this (m/s): on one's feet at once. */
export const SADDLE_FAST = 2.5;

/** The step to the bike: s it takes at least, and more for every `far` m; how high the feet go (m). */
const WALK = { time: 0.2, more: 0.36, far: 1.2, lift: 0.08 };
/** The leg over it: s it takes from the left and from the right, and the share of that after which the other foot leaves the ground (from the right the leg that went over stands there first). */
const SWING = { left: 0.85, right: 1.05, lifts: 0.72 };
/**
 * Beside the bike (m from its middle, out to their side and behind it): the hips, the ball of the foot they stand on (where
 * it stands with someone on the bike: STAND.at in bikeStand.ts), and that of the one that goes over.
 */
export const BESIDE = { hips: [0.4, 0.3], stands: [0.36, 0.22], swings: [0.25, 0.52] } as const;
/** The ball of the foot that goes over, `at` parts of the swing: how far out to their side, up and behind the bike's middle (m), its heel up (rad). Then its pedal. */
const OVER = { at: [0, 0.24, 0.47, 0.7, 1], out: [0.25, 0.3, 0, -0.28], up: [0, 0.5, 0.92, 0.6], behind: [0.52, 0.9, 0.8, 0.42], heel: [0, 0.9, 1.15, 0.7] } as const;
/**
 * Walking off at once: the leg comes back over the bike up to `leg` times as quick, and the last step after themselves up to
 * `step` times (all of it hurried, they leapt a metre in 0.1 s). `more` quicker for every m from where they got off.
 * Further than `far` m from the bike they are on their feet at once.
 */
const LEAVE = { more: 10, leg: 4, step: 1.8, far: 4.5 };
/**
 * Another player's place goes from the bike's own to beside it between two states, as late as the network is. Until it is
 * there (over `seat` m from the bike's and no faster than `runs` m/s) they sit on, `most` s at most: then they get off at the
 * side they stand on, and nothing hurries them.
 */
const COMES = { seat: 0.3, runs: 7, most: 0.8 };
/** Standing at ease: the balls of the feet out to their sides and ahead of the middle, left then right (m). */
const EASE = [[-0.17, 0.18], [0.08, 0.075]] as const;
/** Leaning over the bars (rad): as it rides, and so much further as the leg goes over. How far up on the toes (m). */
const LEAN = { bars: 0.3, over: 0.26, up: 0.05 };

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const turn = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** A smooth line through `v` at the moments `at` (0..1), standing still at both ends. */
export function through(at: readonly number[], v: readonly number[], u: number): number {
  const n = at.length;
  let i = 0;
  while (i < n - 2 && u > at[i + 1]) i++;
  const slope = (j: number) => (j <= 0 || j >= n - 1 ? 0 : (v[j + 1] - v[j - 1]) / (at[j + 1] - at[j - 1]));
  const d = at[i + 1] - at[i];
  const t = clamp((u - at[i]) / d, 0, 1);
  const a = t * t * (3 - 2 * t);
  return v[i] * (1 - a) + v[i + 1] * a + d * (t * (1 - t) * (1 - t) * slope(i) - t * t * (1 - t) * slope(i + 1));
}

/** The bike's own place and speed, as `seat` was drawn. */
const placeOf = (seat: BikeSeat) => seat.bike.at!;

/** The side of the bike they stand on: -1 its left, 1 its right (right behind or ahead of it: the left, as most people do). */
export function sideOf(seat: BikeSeat, from: Stood): -1 | 1 {
  const b = placeOf(seat);
  return (from.x - b.x) * Math.cos(b.yaw) - (from.z - b.z) * Math.sin(b.yaw) > 0.15 ? 1 : -1;
}

/** Into `out`: the point `o` m out to `side`, `behind` m behind the bike's middle and `up` m over `y`. */
function beside(seat: BikeSeat, side: number, o: number, behind: number, y: number, out: THREE.Vector3): THREE.Vector3 {
  const b = placeOf(seat), s = Math.sin(b.yaw), c = Math.cos(b.yaw);
  return out.set(b.x + c * o * side + s * behind, y, b.z - s * o * side + c * behind);
}

const _hips = new THREE.Vector3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();

/** s the step to the bike takes from where they stand. */
function walkTime(seat: BikeSeat, from: Stood, side = sideOf(seat, from)): number {
  beside(seat, side, BESIDE.hips[0], BESIDE.hips[1], 0, _hips);
  const far = Math.hypot(_hips.x - from.x, _hips.z - from.z);
  return far < 0.05 ? 0 : WALK.time + (WALK.more * far) / WALK.far;
}
/** s it takes in all. */
export const saddleTime = (seat: BikeSeat, from: Stood): number => walkTime(seat, from) + (sideOf(seat, from) < 0 ? SWING.left : SWING.right);

/** A seat of its own: its points copied, but the grips and what closes round them the bike's own, which go on moving with it. */
export function bikeCopy(s: BikeSeat): BikeSeat {
  const b = s.bike;
  return { ...s, root: { ...s.root }, bike: { ...b, at: { ...b.at! }, pedals: [b.pedals[0].clone(), b.pedals[1].clone()], tilt: [...(b.tilt ?? [0, 0])], grips: b.grips } };
}

/** `dst` (made by bikeCopy) as `s` is now. */
function keep(dst: BikeSeat, s: BikeSeat): void {
  const b = dst.bike, now = s.bike;
  Object.assign(dst, { x: s.x, y: s.y, z: s.z, yaw: s.yaw, roll: s.roll, pitch: s.pitch });
  Object.assign(dst.root, s.root);
  Object.assign(b.at!, now.at);
  b.stands = now.stands;
  b.lean = now.lean; // (a mountain bike's rider: up on the pedals, further over the bars)
  b.out = now.out;
  b.head = now.head;
  for (const i of [0, 1] as const) b.pedals[i].copy(now.pedals[i]), (b.tilt![i] = now.tilt?.[i] ?? 0);
}

/** Into `out` (made by bikeCopy, with `grips` of its own): `t` s on the way from standing at `from` onto `seat`, at its `side`. */
export function saddled(out: BikeSeat, seat: BikeSeat, from: Stood, t: number, side = sideOf(seat, from)): BikeSeat {
  const at = placeOf(seat);
  const walk = walkTime(seat, from, side);
  const step = walk > 0 ? clamp(t / walk, 0, 1) : 1; // the step to the bike
  const u = clamp((t - walk) / (side < 0 ? SWING.left : SWING.right), 0, 1); // the leg over it
  const over = smooth(0.32, 0.92, u); // the hips onto the saddle
  const swings = side < 0 ? 1 : 0; // the foot that goes over: the right one from the left
  // The hips: to the bike's side, up on the toes, over onto the saddle.
  beside(seat, side, BESIDE.hips[0], BESIDE.hips[1], from.y, _hips);
  _a.set(from.x, from.y, from.z).lerp(_hips, smooth(0, 1, step)).lerp(_b.set(seat.root.x, _hips.y, seat.root.z), over);
  _a.y += (seat.root.y - from.y) * smooth(0.35, 0.95, u) + LEAN.up * Math.sin(Math.PI * smooth(0.1, 0.9, u));
  Object.assign(out.root, { x: _a.x, y: _a.y, z: _a.z });
  const yaw = from.yaw + turn(at.yaw - from.yaw) * smooth(0, 0.9, step);
  Object.assign(out, { x: seat.x, y: seat.y, z: seat.z, yaw: yaw - Math.PI, roll: (seat.roll ?? 0) * over, pitch: (seat.pitch ?? 0) * over });
  const b = out.bike;
  b.stands = (seat.bike.stands ?? 0) * over;
  b.lean = (seat.bike.lean ?? LEAN.bars) * smooth(0.3, 1, step) + LEAN.over * Math.sin(Math.PI * clamp(u / 0.95, 0, 1));
  b.out = swings ? [0, smooth(0.04, 0.3, u) * (1 - smooth(0.6, 0.9, u))] : [smooth(0.04, 0.3, u) * (1 - smooth(0.6, 0.9, u)), 0];
  const cos = Math.cos(yaw), sin = Math.sin(yaw);
  const rolls = smooth(0.3, 0.9, Math.abs(at.v)); // it rolls off already: the foot they stand on is on its pedal
  for (const i of [0, 1] as const) {
    // Where it stood, and its step to the bike: the one that goes over first.
    if (from.feet) _b.copy(from.feet[i]);
    else _b.set(from.x + Math.cos(from.yaw) * EASE[i][0] - Math.sin(from.yaw) * EASE[i][1], from.y, from.z - Math.sin(from.yaw) * EASE[i][0] - Math.cos(from.yaw) * EASE[i][1]);
    const w = i === swings ? smooth(0, 0.6, step) : smooth(0.4, 1, step);
    const [o, behind] = i === swings ? BESIDE.swings : BESIDE.stands;
    const foot = b.pedals[i].copy(_b).lerp(beside(seat, side, o, behind, from.y, _hips), w);
    foot.y += walk > 0 ? WALK.lift * Math.sin(Math.PI * w) : 0;
    const p = seat.bike.pedals[i], heel = seat.bike.tilt?.[i] ?? 0;
    if (i === swings) {
      if (u > 0) {
        // Its pedal (or the ground on the far side, the bike standing) as it lies beside the bike.
        const dx = p.x - at.x, dz = p.z - at.z, c = Math.cos(at.yaw), q = Math.sin(at.yaw);
        const go = Math.min(1, u / (swings ? 1 : SWING.lifts));
        beside(seat, side, through(OVER.at, [...OVER.out, (dx * c - dz * q) * side], go), through(OVER.at, [...OVER.behind, dx * q + dz * c], go), 0, foot);
        foot.y = through(OVER.at, [...OVER.up.map((h) => from.y + h), p.y], go);
        b.tilt![i] = through(OVER.at, [...OVER.heel, heel], go);
      } else b.tilt![i] = 0;
    } else {
      const up = Math.max(smooth(SWING.lifts, 1, u), rolls * step);
      foot.lerp(p, up);
      foot.y += 0.05 * Math.sin(Math.PI * up);
      b.tilt![i] = 0.3 * Math.sin(Math.PI * smooth(0.1, 0.9, u)) * (1 - up) + heel * Math.max(up, smooth(0.5, 1, u));
    }
  }
  // The hands from the sides to the grips; they close round them once there.
  const hold = walk > 0 ? smooth(0.25, 0.95, step) : smooth(0, 0.2, u);
  for (const i of [0, 1] as const) {
    const s = i ? 1 : -1;
    if (from.hands) b.grips[i].copy(from.hands[i]);
    else b.grips[i].set(_a.x + cos * 0.25 * s, _a.y + 0.88, _a.z - sin * 0.25 * s);
    b.grips[i].lerp(seat.bike.grips[i], hold);
  }
  b.bars = hold > 0.98 ? seat.bike.bars : undefined;
  return out;
}

/** Someone on their way onto a bike or off it. */
export class Saddling {
  private readonly seat: BikeSeat; // as last ridden
  private readonly out: BikeSeat;
  private readonly from: Stood;
  private side: -1 | 1 = -1; // of the bike they get off at
  private leg = NaN; // getting off: s the leg still has to go, and which part of the step there is left (1..0)
  private step = 1;
  private readonly spot = { x: 0, z: 0 }; // where they got off
  private late = 0; // s since another player got off, as long as their place isn't there yet
  private t: number;

  /** Onto `seat` from where they stand; `sits`: on it already (just seen, or about to get off). */
  constructor(seat: BikeSeat, stood: Stood, sits = false) {
    this.seat = bikeCopy(seat);
    this.out = bikeCopy(seat);
    this.out.bike.grips = [new THREE.Vector3(), new THREE.Vector3()];
    this.from = { ...stood };
    this.t = sits ? Infinity : 0;
  }

  /** On their feet: the last frame of getting off is drawn. */
  ends = false;

  /** On the saddle. */
  get sits(): boolean {
    return this.t === Infinity;
  }

  /** A frame on the bike: the seat to draw. */
  on(dt: number, seat: BikeSeat): BikeSeat {
    keep(this.seat, seat);
    this.leg = NaN;
    this.late = 0;
    if (this.sits) return seat;
    this.t += dt * (1 + Math.min(1, 0.4 * Math.abs(seat.bike.at!.v)));
    if (this.t >= saddleTime(seat, this.from)) this.t = Infinity;
    return this.sits ? seat : saddled(this.out, this.seat, this.from, this.t);
  }

  /** A frame off it, to where they stand now: the seat to draw, the last one once it `ends`. */
  off(dt: number, stood: Stood, other = false): BikeSeat {
    if (other && Number.isNaN(this.leg) && this.comes(dt, stood)) return this.sits ? this.seat : saddled(this.out, this.seat, this.from, this.t);
    Object.assign(this.from, { feet: undefined, hands: undefined }, stood); // (not where their feet were as they got on)
    const starts = Number.isNaN(this.leg), was = this.side < 0 ? SWING.left : SWING.right;
    if (starts) this.side = sideOf(this.seat, this.from);
    const swing = this.side < 0 ? SWING.left : SWING.right, walk = walkTime(this.seat, this.from, this.side);
    this.leg = starts ? clamp(this.t - walk, 0, swing) : (this.leg * swing) / was;
    if (starts) this.step = walk > 0 ? clamp(this.t / walk, 0, 1) : 0;
    // Walking off at once: quicker (LEAVE).
    if (starts) Object.assign(this.spot, { x: stood.x, z: stood.z });
    const quick = 1 + LEAVE.more * Math.hypot(stood.x - this.spot.x, stood.z - this.spot.z);
    if (this.leg > 0) this.leg = Math.max(0, this.leg - dt * Math.min(LEAVE.leg, quick));
    else this.step = walk > 0 ? this.step - (dt * Math.min(LEAVE.step, quick)) / walk : 0;
    this.t = this.leg > 0 ? walk + this.leg : walk * Math.max(0, this.step);
    const b = this.seat.bike;
    // Too far from it, or the bike gone (someone else rides it off): on their feet.
    const gone = Math.hypot(b.grips[0].x - b.at!.x, b.grips[0].z - b.at!.z) > 1.2;
    this.ends = (this.leg <= 0 && this.step <= 0) || gone || Math.hypot(stood.x - b.at!.x, stood.z - b.at!.z) > LEAVE.far;
    return saddled(this.out, this.seat, this.from, this.ends ? 0 : this.t, this.side);
  }

  /** COMES: another player's place is still the bike's, or on its way from there. */
  private comes(dt: number, stood: Stood): boolean {
    const at = this.seat.bike.at!, step = this.late > 0 ? Math.hypot(stood.x - this.spot.x, stood.z - this.spot.z) : Infinity;
    Object.assign(this.spot, { x: stood.x, z: stood.z });
    this.late += dt;
    return this.late < COMES.most && (step > COMES.runs * dt || Math.hypot(stood.x - at.x, stood.z - at.z) < COMES.seat);
  }
}
