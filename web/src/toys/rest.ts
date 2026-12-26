import type { Held, OnBench, Rider, ToyInput } from './held';
import { BENCHES } from './benchPlaces';
import { AHEAD, feetAt, perchNear, seatUnder, type Desk, type Floors, type Perch } from './perch';
import { creak, rustle } from './toySound';

/**
 * Sitting down on what is there to sit on (Yoshi, 24 Dec 2026: "fun but in-theme things to include in the game for people to
 * interact with"): the benches of the square, the school, the cemetery and the football ground, the cafés' chairs, a low
 * wall. You step before it, turn round and let yourself down with your feet where they are; you look about you; a step, the
 * jump key or the use key gets you up again.
 *
 * No message of its own, as with the swings (toys/toys.ts): the server hears where you are and that you are down (the crouch
 * it knows), and the others see from that place that you sit, for nobody stands inside a bench.
 */

const EYE = 1.65;
/** m from the seat to your eyes, sitting up */
const SEAT_EYE = 0.79;
/** m/s to the seat, s down onto it and up from it, s the keys are told */
const PACE = 1.5;
const DOWN = 0.95;
const UP = 0.75;
const TELL = 5;

type Point = [number, number];
const smooth = (t: number): number => {
  const k = Math.max(0, Math.min(1, t));
  return k * k * (3 - 2 * k);
};
const turnTo = (from: number, to: number): number => Math.atan2(Math.sin(to - from), Math.cos(to - from));

/** Another player: where they last stood, and the seat they are on. */
interface Other {
  /** Last heard of (s, `clock`) */
  seen: number;
  x: number;
  z: number;
  on: { top: number; rail: number; from: Point; desk: Desk | null } | null;
}

export interface Seated {
  slope: number;
  yaw: number;
  bench: OnBench;
}

export class Rest {
  /** The seat offered now (`look`), and the one you are on */
  near: Perch | null = null;
  private at: Perch | null = null;
  private phase: 'go' | 'down' | 'sat' | 'up' = 'go';
  private t = 0;
  private k = 0;
  /** The way your figure faces as it steps before the seat */
  private face = 0;
  private from: Point = [0, 0];
  private turning = false;
  private off = false;
  private told = 0;
  private asked = { x: NaN, z: NaN, yaw: NaN, at: -1 };
  private others = new Map<string, Other>();
  private clock = 0;
  /** Filmed from behind: the view keeps its way as you turn round to sit (main.ts) */
  outside = false;
  /** Whether someone who isn't a player sits there (world/villagers.ts) */
  taken: (x: number, z: number) => boolean = () => false;

  constructor(private world: Floors) {}

  /** On a seat, or going down onto it or up from it. */
  get sitting(): boolean {
    return !!this.at && this.phase !== 'go';
  }

  /** At a seat in any way, the steps before it too. */
  get busy(): boolean {
    return !!this.at;
  }

  /** Sat down and still there: how long (s); 0 when not. */
  get settled(): number {
    return this.at && this.phase === 'sat' ? this.t : 0;
  }

  /** The seat you are on. */
  get place(): Perch | null {
    return this.at;
  }

  /** The free place on the bench beside you, its top (world); null: none. */
  get beside(): [number, number, number] | null {
    const s = this.at;
    if (!s) return null;
    for (const side of [0.74, -0.74]) {
      const [x, z] = [s.x + Math.cos(s.yaw) * side, s.z - Math.sin(s.yaw) * side];
      const top = seatUnder(this.world, BENCHES, x, z, s.floor, 0.05);
      if (top && Math.abs(top.y - s.y) < 0.1 && !this.sitAt(x, z) && !this.taken(x, z)) return [x, top.y, z];
    }
    return null;
  }

  /** Whether you sit out of doors: nothing over your head. */
  get outdoors(): boolean {
    const s = this.at;
    return !!s && this.world.boxFree(s.x, s.z, 0, 0.1, 0.1, s.floor + 1.75, s.floor + 7);
  }

  /** The keys are still news. */
  get telling(): boolean {
    return this.phase === 'sat' && this.told < TELL;
  }

  /** How far the camera behind you turns round a point ahead of the seat (m, x and z): at your back is a wall, often. */
  get ahead(): Point | null {
    const s = this.at;
    return s && this.k > 0 ? [-Math.sin(s.yaw) * 0.28 * this.k, -Math.cos(s.yaw) * 0.28 * this.k] : null;
  }

  /** The place to sit within reach of someone standing there at `speed` m/s; looked for anew when they have moved. */
  look(p: { x: number; z: number; feet: number; yaw: number }, speed: number, clock: number): Perch | null {
    if (this.at || speed > 1.2) return (this.near = null);
    const a = this.asked;
    if (clock - a.at < 0.5 && Math.hypot(p.x - a.x, p.z - a.z) < 0.04 && Math.abs(turnTo(a.yaw, p.yaw)) < 0.05) return this.near;
    this.asked = { x: p.x, z: p.z, yaw: p.yaw, at: clock };
    return (this.near = perchNear(this.world, BENCHES, p.x, p.z, p.feet, p.yaw, (x, z) => !this.sitAt(x, z) && !this.taken(x, z)));
  }

  /** How far (rad) you look beside the seat at hand; with it right under you, any look goes past it. Infinity: there is none. */
  glance(p: { x: number; z: number; yaw: number }): number {
    const s = this.near;
    if (!s) return Infinity;
    return Math.hypot(p.x - s.x, p.z - s.z) < 0.35 ? 1 : 0.1 + Math.abs(turnTo(p.yaw, Math.atan2(p.x - s.x, p.z - s.z)));
  }

  /** Whether a player, you too, sits at (x, z). */
  sitAt(x: number, z: number): boolean {
    if (this.at && Math.hypot(this.at.x - x, this.at.z - z) < 0.42) return true;
    for (const o of this.others.values()) if (o.on && Math.hypot(o.x - x, o.z - z) < 0.42) return true;
    return false;
  }

  /** Sit down on the seat offered; `face`: the way your figure faces now. */
  sit(face: number): void {
    if (!this.near) return;
    Object.assign(this, { at: this.near, near: null, phase: 'go', t: 0, k: 0, face, turning: true, off: false });
  }

  stand(): void {
    if (this.phase === 'go') this.at = null;
    else this.off = true;
  }

  drop(): void {
    this.at = null;
  }

  step(p: Rider, dt: number, input: ToyInput, looked: boolean): Held | null {
    const s = this.at;
    if (!s) return null;
    this.t += dt;
    const push = Math.hypot(input.moveX, input.moveY) > 0.45;
    let turn = 0;
    if (looked) this.turning = false;
    if (this.turning && !this.outside) {
      const left = turnTo(p.yaw, s.yaw);
      turn = left * (1 - Math.exp(-dt * 4.5));
      if (Math.abs(left) < 0.01) this.turning = false;
    }
    const base = { vx: 0, vy: 0, vz: 0, turn, mat: 'pave' };
    if (this.phase === 'go') {
      // Before the seat, the back to it.
      const [dx, dz] = [s.from[0] - p.x, s.from[1] - p.z];
      const left = Math.hypot(dx, dz);
      const pace = Math.min(PACE, 0.35 + left * 3.5, 0.4 + this.t * 5);
      const go = Math.min(left, pace * dt);
      const [x, z] = left > 1e-4 ? [p.x + (dx / left) * go, p.z + (dz / left) * go] : [p.x, p.z];
      this.face += turnTo(this.face, s.yaw) * (1 - Math.exp(-dt * 6.5));
      const feet = p.feet + (s.floor - p.feet) * (1 - Math.exp(-dt * 9));
      if (push && this.t > 0.35) {
        this.at = null;
        return { ...base, x, z, feet, eye: [0, EYE, 0], done: true };
      }
      if ((left < 0.02 && Math.abs(turnTo(this.face, s.yaw)) < 0.12) || this.t > 2.2) {
        Object.assign(this, { phase: 'down', t: 0, from: [x, z] });
        rustle(0.6);
      }
      return { ...base, x, z, feet, vx: left > 1e-4 && dt > 0 ? (dx / left) * (go / dt) : 0, vz: left > 1e-4 && dt > 0 ? (dz / left) * (go / dt) : 0, eye: [0, EYE, 0] };
    }
    this.face = s.yaw;
    const was = this.k;
    if (this.phase === 'down') {
      this.k = smooth(this.t / DOWN);
      if (this.t >= DOWN) Object.assign(this, { phase: 'sat', t: 0, k: 1 });
      if (was < 0.93 && this.k >= 0.93) creak(0.7);
    } else if (this.phase === 'sat') {
      this.told += dt;
      if (this.off || input.jumpPressed || (push && this.t > 0.3)) {
        Object.assign(this, { phase: 'up', t: 0, off: false, turning: false });
        creak(0.35);
      }
    } else {
      this.k = 1 - smooth(this.t / UP);
    }
    const k = this.k;
    const [x, z] = [this.from[0] + (s.x - this.from[0]) * k, this.from[1] + (s.z - this.from[1]) * k];
    // The eyes: down with the body, ahead over the feet half way.
    const lean = Math.sin(Math.PI * k);
    const f = 0.2 * lean + 0.02 * k;
    const eye: [number, number, number] = [-Math.sin(s.yaw) * f, EYE + (s.y - s.floor + SEAT_EYE - EYE) * k - 0.05 * lean, -Math.cos(s.yaw) * f];
    if (this.phase === 'up' && this.t >= UP) {
      this.at = null;
      rustle(0.4);
      return { ...base, x, z, feet: s.floor, eye: [0, EYE, 0], done: true };
    }
    return { ...base, x, z, feet: s.floor, eye, sitting: true };
  }

  /** Your own figure at the seat (world/footCam.ts), or null. */
  get mine(): Seated | null {
    const s = this.at;
    if (!s) return null;
    const feet = this.phase === 'go' ? null : feetAt(this.k, this.from, s.x, s.z, s.yaw, s.rail);
    return { slope: 0, yaw: this.face, bench: { k: this.k, top: s.y - s.floor, feet, desk: s.desk } };
  }

  /**
   * Another player at (x, y, z) facing `yaw`, each frame: sitting when they are down (`crouch`) inside a seat. How far down
   * they are is read from how far they have come from where they stood.
   */
  other(name: string, x: number, z: number, y: number, yaw: number, crouch: boolean): Seated | null {
    let o = this.others.get(name);
    if (!crouch) {
      if (!o) this.others.set(name, (o = { seen: this.clock, x, z, on: null }));
      Object.assign(o, { seen: this.clock, x, z, on: null });
      return null;
    }
    const far = o ? Math.hypot(o.x - x, o.z - z) : 9;
    if (!o?.on) {
      const seat = seatUnder(this.world, BENCHES, x, z, y, 0.14, yaw);
      if (!seat) return null;
      // From where they stood just before; else as if they had always sat here.
      const from: Point = o && far < 0.75 ? [o.x, o.z] : [x - Math.sin(yaw) * AHEAD, z - Math.cos(yaw) * AHEAD];
      this.others.set(name, (o = { seen: this.clock, x, z, on: { top: seat.y, rail: seat.rail, from, desk: seat.desk } }));
      if (far < 0.75) rustle(0.7, { x, y: y + 0.6, z });
    }
    o.seen = this.clock;
    const { top, rail, from, desk } = o.on!;
    const gone = Math.hypot(x - from[0], z - from[1]);
    if (gone > 1.2) {
      o.on = null; // somewhere else
      return null;
    }
    const k = Math.min(1, gone / AHEAD);
    if (gone > 0.02) [o.x, o.z] = [x, z];
    // Where they will sit: on the way they have come, as far as the hips go back.
    const [sx, sz] = k > 0.97 || gone < 0.02 ? [x, z] : [from[0] + ((x - from[0]) / gone) * AHEAD, from[1] + ((z - from[1]) / gone) * AHEAD];
    return { slope: 0, yaw, bench: { k, top: top - y, feet: feetAt(k, from, sx, sz, yaw, rail), desk } };
  }

  /** Once a frame: who has gone leaves their seat to others. */
  update(dt: number): void {
    this.clock += dt;
    for (const [name, o] of this.others) if (this.clock - o.seen > 3) this.others.delete(name);
  }
}
