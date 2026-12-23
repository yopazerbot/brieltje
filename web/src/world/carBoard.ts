import * as THREE from 'three';
import type { Seat } from '../net/avatars';

/**
 * Getting into a car's seat and out of it (Yoshi: "the in/out animation for the car needs to be better"): over BOARD_S
 * the figure goes from where it stood by the car into its seat, and back out to where it then stands. Before, it was in
 * the seat at once and out on the ground at once, only the door swinging.
 *
 * In the order a person does it: a step towards the sill with the hips going down and over it (the feet still on the
 * ground), the hips into the seat leaning back with it, the foot nearest the car in first and over the sill, then the
 * other; the hands to the wheel or the lap last. Out it is the same backwards: the far foot comes out last and lands
 * where the player then stands. Your own figure (world/carPeople.ts) and everyone else's (net/avatars.ts) do it alike.
 */
export const BOARD_S = 0.8;
/** Further than this (m, along the ground) from the seat, where one stood is no step away: in (or out) at once. */
export const BOARD_NEAR = 3;

export type CarSeat = Seat & { root: { x: number; y: number; z: number }; quat: THREE.Quaternion; car: NonNullable<Seat['car']> };

const smooth = (a: number, b: number, x: number) => {
  const u = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return u * u * (3 - 2 * u);
};
const _up = new THREE.Quaternion();
const _e = new THREE.Euler();
const _r = new THREE.Vector3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _mid = new THREE.Vector3();
const _root = new THREE.Vector3();

/** A seat of its own (its points copied, not shared). */
export function seatCopy(s: CarSeat): CarSeat {
  const c = s.car;
  return {
    ...s,
    root: { ...s.root },
    quat: s.quat.clone(),
    car: { ...c, feet: [c.feet[0].clone(), c.feet[1].clone()], hands: [c.hands[0].clone(), c.hands[1].clone()], frame: c.frame?.clone(), bars: undefined },
  };
}

/** `dst` made as `src` (both made by seatCopy, or seats of world/carPeople.ts). */
export function copySeat(dst: CarSeat, src: CarSeat): CarSeat {
  Object.assign(dst, { x: src.x, y: src.y, z: src.z, yaw: src.yaw, pitch: src.pitch, tagUp: src.tagUp });
  Object.assign(dst.root, src.root);
  dst.quat.copy(src.quat);
  const d = dst.car, s = src.car;
  d.feet[0].copy(s.feet[0]);
  d.feet[1].copy(s.feet[1]);
  d.hands[0].copy(s.hands[0]);
  d.hands[1].copy(s.hands[1]);
  d.head = s.head;
  d.knees = s.knees;
  d.bars = s.bars;
  return dst;
}

/** Where one stands by the seat's door, on the ground at height `ground`: the driver's on the left, the passenger's on the right. */
export function doorOf(seat: CarSeat, ground: number, out = new THREE.Vector3()): THREE.Vector3 {
  _r.set(seat.tagUp ? 1 : -1, 0, 0).applyQuaternion(_up.setFromEuler(_e.set(0, seat.yaw + Math.PI, 0)));
  return out.set(seat.root.x, ground, seat.root.z).addScaledVector(_r, 0.78);
}

/**
 * Into `out` (made by seatCopy): `w` of the way (0 standing at `from`, on the ground, 1 seated) into `seat`. Seats
 * with `tagUp` 1 are the passenger's (in on the right foot first from the car's right), else the driver's.
 */
export function boarded(out: CarSeat, seat: CarSeat, from: THREE.Vector3, w: number): CarSeat {
  copySeat(out, seat);
  if (w >= 1) return out;
  const passenger = !!seat.tagUp;
  _up.setFromEuler(_e.set(0, seat.yaw + Math.PI, 0)); // standing upright, facing the car's way
  _r.set(1, 0, 0).applyQuaternion(_up); // the figure's right
  const sill = smooth(0, 0.45, w); // the step in and down to the sill
  const sit = smooth(0.3, 1, w); // the hips into the seat
  // The root: from the ground where one stood, a third of the way over and 25 cm down (the knees bend), then the seat.
  _root.set(seat.root.x, seat.root.y, seat.root.z);
  _mid.copy(from).lerp(_root, 0.35);
  _mid.y = from.y - 0.25;
  _a.copy(from).lerp(_mid, sill).lerp(_root, sit);
  out.root.x = _a.x;
  out.root.y = _a.y;
  out.root.z = _a.z;
  out.quat.copy(_up).slerp(seat.quat, sit);
  out.pitch = (seat.pitch ?? 0) * sit;
  out.car.head = seat.car.head * sit;
  // The feet: on the ground either side of where one stood, the one nearest the car in first, over the sill.
  const inner = passenger ? 0 : 1;
  for (let i = 0; i < 2; i++) {
    const f = i === inner ? smooth(0.3, 0.7, w) : smooth(0.55, 1, w);
    _b.copy(from).addScaledVector(_r, i === 0 ? -0.12 : 0.12);
    out.car.feet[i].copy(_b).lerp(seat.car.feet[i], f);
    out.car.feet[i].y += 0.3 * Math.sin(Math.PI * f);
  }
  // The hands: by the sides, then to the wheel or the lap.
  const hands = smooth(0.5, 1, w);
  for (let i = 0; i < 2; i++) {
    _b.set(0, 0.8, 0).add(_a).addScaledVector(_r, i === 0 ? -0.24 : 0.24);
    out.car.hands[i].copy(_b).lerp(seat.car.hands[i], hands);
  }
  if (hands < 0.98) out.car.bars = undefined; // they close round the wheel once there
  return out;
}
