/** The quads of the track in the woods: what a four-wheeler has that a car (world/car.ts) hasn't. Its numbers at the wheel, its moving parts, and how its rider keeps their balance. */
import * as THREE from 'three';
import type { Bar } from '../net/grip';
import type { BikeSeat } from './bikeBoard';
import type { Obstacle } from './car';
import type { Point } from './collision';

/** What differs between a car and a quad at the wheel and behind it (world/car.ts reads them; its own are CAR). */
export interface Tune {
  /** m between the axles, and the wheels' radius */
  base: number;
  wheelR: number;
  /** rad at full lock, and m/s where half of it is left */
  steer: number;
  half: number;
  /** 1/s: how fast a slide is caught, and how far past the tyres' grip it may turn before it is */
  esc: number;
  hold: number;
  /** The tyres' grip on the ground, times; the front wheels' share of the motor's pull */
  tyre: number;
  front: number;
  /** How much of a bank's lean the tyres hold more; what knobbly tyres hold on anything (0..1); m/s2 it slows by when asked round faster than they hold; how much of the slope it feels */
  banked: number;
  knobs: number;
  scrub: number;
  slope: number;
  /** rad/s the rider can turn it with in the air, and the way it flies a little less (0: it flies on as it left) */
  aloft: number;
  /** rad the ground may tilt it, m its springs take of a twist, m a wheel's ground is looked for up or down, m its wheels hang in the air */
  tilt: number;
  twist: number;
  rise: number;
  hang: number;
  /** m the camera is behind it and over it, and the least it is content with */
  back: number;
  over: number;
  room: number;
  /** rad its inner wheels come up at most, hard round a bend */
  tip: number;
}

/**
 * A quad: short, light, on fat soft tyres. It goes round the track's banks at 8 m/s, slides its tail on the throttle
 * (most of the pull is at the back) and comes straight again by itself. In the rain it has most of that grip left.
 */
export const QUAD: Tune = {
  base: 1.28, wheelR: 0.305, steer: 0.42, half: 10.5, esc: 4, hold: 1.4, tyre: 1.1, front: 0.36, banked: 0.9, knobs: 0.65, scrub: 14, slope: 0.55, aloft: 0.8,
  tilt: 0.62, twist: 0.1, rise: 0.55, hang: 0.11, back: 4.1, over: 1.3, room: 2.5, tip: 0.2,
};

/** Its model's sizes (tools/quad.py): half the track in front and at the back, where the wishbones turn, the springs' ends, the seat. */
const HALF = [0.475, 0.46] as const;
const ARM_IN = 0.13;
const SPRING_A = [0.205, 0.665] as const;
const SPRING_B = [0.315, 0.318] as const;
const SPRING = Math.hypot(SPRING_A[0] - SPRING_B[0], SPRING_A[1] - SPRING_B[1]);
const COLUMN = new THREE.Vector3(0, 0.8, -0.335);
const GRIP = new THREE.Vector3(0.335, 1.105, -0.115);
const HIPS = 0.927; // m: the figures' hip joints over their own floor (world/bike.ts)
const SEAT = 0.91; // m: those joints when they sit
/** How far the bars turn for the wheels, times: 35 degrees at a standstill, some 10 at speed, where the rider leans in instead (the outer arm would be drawn out straight). */
const BARS = { slow: 1.45, fast: 0.72, at: 4.5 };
const barsFor = (m: QuadMotion) => m.turn * (BARS.fast + (BARS.slow - BARS.fast) * Math.exp(-((m.speed / BARS.at) ** 2)));

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const Z_BACK = new THREE.Vector3(0, 0, -1);
const Y = new THREE.Vector3(0, 1, 0);
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _p = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _bars = new THREE.Matrix4();
const _e = new THREE.Euler(0, 0, 0, 'YXZ');

/** The way it would fly from here if the ground let it go: its height, and its speed up (m/s). */
export interface Free { y: number; v: number }

/**
 * One frame of a quad's height over `floor` (the ground under its wheels, their mean), as rideHeight does for a car
 * (world/carBody.ts), but off a ramp with the whole of the speed up it had: a car's height follows its front wheels over
 * the lip and loses half. `climb`: its speed up along the slope it is on. Returns the speed (m/s, downwards) it landed at, or 0.
 */
export function leap(h: { y: number; vy: number; air: boolean }, free: Free, floor: number, climb: number, dt: number): number {
  if (!(dt > 0) || !Number.isFinite(floor)) return 0;
  const v = free.v - 9.81 * dt;
  const y = free.y + ((free.v + v) / 2) * dt;
  if (h.air) {
    h.y = Math.max(floor, y);
    h.vy = Math.max(-15, v);
    [free.y, free.v] = [h.y, h.vy];
    if (y > floor) return 0;
    h.air = false;
    h.vy = free.v = 0;
    return Math.max(0, -v);
  }
  // On its wheels: up a step eased, down with the ground, no faster than it falls.
  const at = floor >= h.y ? h.y + (floor - h.y) * (1 - Math.exp(-dt * 55)) : floor;
  const rate = clamp((at - h.y) / dt, -15, Math.max(0.4, climb + 0.3));
  if (y > at + 0.05 && free.v > -8) {
    h.air = true;
    [h.y, h.vy] = [y, v];
    [free.y, free.v] = [y, v];
    return 0;
  }
  if (y <= at || rate >= v) [free.y, free.v] = [at, rate];
  else [free.y, free.v] = [y, v];
  h.y = Math.max(at, Math.min(free.y, at + 0.05));
  h.vy = rate;
  return 0;
}

/** How it moves this frame, for its rider: m/s2 to its right, m/s, off the ground, its height, its nose up (rad), m/s2 along it, its front wheels. */
export interface QuadMotion { across: number; speed: number; air: boolean; y: number; pitch: number; along: number; turn: number }

const newBar = (): Bar => ({ at: new THREE.Vector3(), along: new THREE.Vector3(), palm: new THREE.Vector3() });
const rider = (): BikeSeat => ({
  x: 0, y: 0, z: 0, yaw: 0, roll: 0, pitch: 0, root: { x: 0, y: 0, z: 0 },
  bike: { pedals: [new THREE.Vector3(), new THREE.Vector3()], grips: [new THREE.Vector3(), new THREE.Vector3()], bars: [newBar(), newBar()], tilt: [0.06, 0.06], lean: 0.3, out: [0.5, 0.5], at: { x: 0, y: 0, z: 0, yaw: 0, v: 0 } },
});

export class QuadRig {
  private arms: THREE.Object3D[] = [];
  private springs: THREE.Object3D[] = [];
  private bars: THREE.Object3D | null;
  private barsRest = new THREE.Quaternion();
  private barsBack = new THREE.Matrix4();
  /** rad its inner wheels are up (+: the right ones) */
  private tip = 0;
  // The rider: 0..1 up off the seat, how far to the side and fore and aft they lean, how far their knees give (m).
  private stand = 0;
  private side = 0;
  private fore = 0;
  private dip = 0;
  private dipV = 0;
  private rough = 0;
  private lastY = NaN;
  private lastV = 0;
  private motion: QuadMotion = { across: 0, speed: 0, air: false, y: 0, pitch: 0, along: 0, turn: 0 };
  readonly seats: [BikeSeat, BikeSeat] = [rider(), rider()];
  /** rad its bars tremble in your own hands, seen from your own eyes (world/riderEyes.ts; world/quadPeople.ts sets it) */
  shiver = 0;
  /** What both wear on their heads (world/helmet.ts; world/quadPeople.ts sets it) */
  helmet: BikeSeat['bike']['helmet'];

  /** `scene`: its model with the game's materials on. The one wishbone and the one spring in it go to all four corners. */
  constructor(scene: THREE.Object3D) {
    const arm = scene.getObjectByName('Arm');
    const spring = scene.getObjectByName('Shock');
    for (let i = 0; i < 4; i++) for (const [part, list] of [[arm, this.arms], [spring, this.springs]] as const) {
      if (!part) continue;
      const o = i ? part.clone() : part;
      if (i) scene.add(o);
      o.traverse((m) => (m.castShadow = false)); // under the body: its shadow has them
      list.push(o);
    }
    for (const a of this.arms) a.matrixAutoUpdate = false;
    this.bars = scene.getObjectByName('Steer') ?? null;
    if (this.bars) {
      this.barsRest.copy(this.bars.quaternion);
      this.barsBack.compose(this.bars.position, this.barsRest, _s.set(1, 1, 1)).invert();
    }
  }

  /** Its rider's balance and how far it tips, from how it moves; returns the tip (rad, about its length). */
  move(dt: number, m: QuadMotion, most: number): number {
    this.motion = m;
    const d = Math.min(Math.max(dt, 0), 0.05);
    if (!(d > 0)) return this.tip;
    const k = (r: number) => 1 - Math.exp(-d * r);
    // Hard round a bend at speed the inner wheels come off the ground, and down again: never over.
    const hard = Math.abs(m.speed) > 4 ? clamp((Math.abs(m.across) / 9.81 - 0.72) * 1.1, 0, most) : 0;
    this.tip += (Math.sign(m.across) * hard - this.tip) * k(hard > Math.abs(this.tip) ? 5 : 9);
    // The ground's knocks, felt through the seat.
    if (Number.isNaN(this.lastY) || Math.abs(m.y - this.lastY) > 1.5) {
      this.lastY = m.y;
      this.lastV = 0;
    }
    const v = clamp((m.y - this.lastY) / d, -12, 12);
    const jolt = v - this.lastV;
    this.lastY = m.y;
    this.lastV = v;
    this.rough += (Math.min(1, Math.abs(jolt / d) / 16) - this.rough) * k(Math.abs(jolt / d) / 16 > this.rough ? 9 : 1.1);
    const up = m.air ? 0.85 : Math.abs(m.speed) < 2.5 ? 0 : clamp(this.rough * 1.5 + Math.abs(m.pitch) * 1.7 - 0.12, 0, 1);
    this.stand += (up - this.stand) * k(up > this.stand ? 6 : 2.2);
    this.dipV += (-190 * this.dip - 19 * this.dipV) * d - jolt * (0.25 + 0.3 * this.stand);
    this.dip = clamp(this.dip + this.dipV * d, -0.2, 0.1);
    this.side += (clamp(m.across * 0.034, -0.3, 0.3) - this.side) * k(7);
    this.fore += (clamp(m.pitch * 0.9 + m.along * 0.012, -0.4, 0.4) - this.fore) * k(6);
    return this.tip;
  }

  /** Its wishbones and springs from where its wheels are under its `body` (whose model hangs `roll` m under its origin), and its bars. */
  place(body: THREE.Object3D, wheels: { pivot: THREE.Object3D }[], roll: number): void {
    body.updateMatrix();
    _m.copy(body.matrix).invert();
    for (const w of wheels) {
      const i: number | undefined = w.pivot.userData.corner;
      if (i === undefined) continue;
      const [s, f] = [i % 2 ? 1 : -1, i < 2 ? 1 : -1];
      const hub = _p.copy(w.pivot.position).applyMatrix4(_m);
      const lift = hub.y + roll - QUAD.wheelR;
      const k = lift / (HALF[i < 2 ? 0 : 1] - ARM_IN); // m up a metre outwards
      const z = (-f * QUAD.base) / 2;
      const arm = this.arms[i];
      if (arm) {
        arm.matrix.set(s, 0, 0, 0, k, 1, 0, -k * ARM_IN, 0, 0, f, z, 0, 0, 0, 1);
        arm.matrixWorldNeedsUpdate = true;
      }
      const spring = this.springs[i];
      if (spring) {
        _a.set(s * SPRING_A[0], SPRING_A[1], z);
        _b.set(s * SPRING_B[0], SPRING_B[1] + k * (SPRING_B[0] - ARM_IN), z).sub(_a);
        const long = _b.length();
        spring.position.copy(_a);
        spring.quaternion.setFromUnitVectors(Z_BACK, _b.divideScalar(long));
        spring.scale.set(1, 1, long / SPRING);
      }
    }
    this.bars?.quaternion.copy(this.barsRest).multiply(_q.setFromAxisAngle(Y, barsFor(this.motion) + this.shiver));
  }

  /**
   * Its two seats as it is drawn this frame (`frame`: its model's place in the world, `yaw` its heading): astride it, the
   * driver's hands on the bars, the second one's on the rail beside them; up on the pegs over rough ground, the hips to
   * the inside of a bend and back down a slope, the knees taking the landing.
   */
  sit(frame: THREE.Matrix4, yaw: number): [BikeSeat, BikeSeat] {
    _e.setFromRotationMatrix(frame);
    const { x: pitch, z: roll } = _e;
    _bars.compose(COLUMN, _q.copy(this.barsRest).multiply(_a.set(0, 0, 0) && _turn.setFromAxisAngle(Y, barsFor(this.motion) + this.shiver)), _s.set(1, 1, 1)).multiply(this.barsBack).premultiply(frame);
    for (let i = 0; i < 2; i++) {
      const seat = this.seats[i];
      const up = this.stand * (i ? 0.15 : 1); // (the one behind stays on the seat: standing, no hand reaches the rail)
      // The hips in the quad's own frame.
      const y = SEAT + (i ? 0.05 : 0) + 0.27 * up + clamp(this.dip, -0.2 * (0.25 + up), 0.08);
      const z = (i ? 0.575 : 0.2 - 0.03 * up) - (i ? 0.1 : 0.32) * this.fore * (0.35 + 0.65 * up);
      const hips = _p.set(this.side * (i ? 0.2 : 0.42), y, z - (i ? 0 : 0.12 * Math.abs(this.side))).applyMatrix4(frame);
      seat.x = hips.x;
      seat.y = hips.y;
      seat.z = hips.z;
      seat.yaw = yaw - Math.PI;
      seat.pitch = pitch * (0.75 - 0.4 * up);
      seat.roll = roll * 0.7 - this.side * (i ? 0.5 : 0.8);
      _a.set(0, -HIPS, 0).applyEuler(_e.set(seat.pitch, yaw, seat.roll, 'YXZ'));
      seat.root.x = hips.x + _a.x;
      seat.root.y = hips.y + _a.y;
      seat.root.z = hips.z + _a.z;
      const b = seat.bike;
      b.helmet = this.helmet;
      b.lean = i ? 0.1 + 0.25 * up : 0.26 + 0.5 * up + 0.5 * clamp(this.fore, -0.15, 0.4) + 0.55 * Math.abs(this.side) - 0.8 * Math.min(0, this.dip);
      b.out![0] = b.out![1] = i ? 0.8 : 0.62 - 0.2 * up;
      Object.assign(b.at!, { x: frame.elements[12], y: frame.elements[13], z: frame.elements[14], yaw, v: this.motion.speed });
      for (let h = 0; h < 2; h++) {
        const s = h ? 1 : -1;
        b.pedals[h].set(s * 0.345, i ? 0.535 : 0.385, i ? 0.31 : -0.05).applyMatrix4(frame);
        const bar = b.bars![h];
        if (i) {
          // The rail beside the seat, from outside.
          bar.at.set(s * 0.222, 0.945, 0.62).applyMatrix4(frame);
          bar.palm.set(-s * 0.45, -0.89, 0).transformDirection(frame);
          bar.along.set(-s * 0.35, -0.25, -0.9).transformDirection(frame);
        } else {
          bar.at.set(s * GRIP.x, GRIP.y, GRIP.z).applyMatrix4(_bars);
          bar.palm.set(-s * 0.2, -0.75, -0.6).transformDirection(_bars);
          bar.along.set(-s * 0.15, -0.6, 0.78).negate().transformDirection(_bars);
        }
        b.grips[h].copy(bar.at);
      }
    }
    _e.order = 'YXZ';
    return this.seats;
  }
}
const _turn = new THREE.Quaternion();

/** How far along the way from `a` to `b` (0..1) a camera may go before the trunk `o`: 1, it stands beside it. */
export function before(o: Obstacle, a: Point, b: Point): number {
  const dx = b.x - a.x, dz = b.z - a.z;
  const ox = o.x - a.x, oz = o.z - a.z;
  const len2 = dx * dx + dz * dz;
  const reach = o.r + 0.22;
  if (len2 < 1e-6 || ox * ox + oz * oz > (Math.sqrt(len2) + reach) ** 2) return 1;
  const t = (ox * dx + oz * dz) / len2;
  if (t <= 0) return 1; // ahead of what it follows
  const off2 = ox * ox + oz * oz - t * t * len2;
  if (off2 >= reach * reach) return 1;
  return Math.max(0.12, Math.min(1, t - Math.sqrt((reach * reach - off2) / len2)));
}

/** The camera's share `k` of the way from `a` to `b` with the trunks in between: closer at once, away again slowly (`was`: last frame's). */
export function shy(trees: readonly Obstacle[], a: Point, b: Point, k: number, was: number, dt: number): number {
  let near = k;
  for (const o of trees) near = Math.min(near, before(o, a, b));
  return near < was ? was + (near - was) * (1 - Math.exp(-dt * 30)) : was + (near - was) * (1 - Math.exp(-dt * 2.5));
}
