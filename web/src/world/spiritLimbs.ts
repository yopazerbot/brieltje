import * as THREE from 'three';

/**
 * How the brook spirit's limbs move (world/brookSpirit.ts draws them): the numbers only, no drawing, no rules.
 *
 * - `reachBend`: the bend that puts a tendril's tip on a point. A tendril's curve is a few numbers a frame (its angle
 *   along its length: a0 + a1 s + a curl at the tip + a wave), summed in ten steps in the vertex shader. Those steps lie
 *   in one plane, so the tip can be placed exactly: bend the arm until its chord has the right length (a search), then
 *   turn the whole of it so the chord points at the spot, and stretch it by what is left.
 * - `Gait`: it walks on its five back tendrils. Each tip stays where it stands in the world while the body moves over
 *   it; once its home has moved too far from it, it lifts, swings over and plants, never two neighbours at once.
 * - `Sway`: the body on springs: a hit, a blow landing or a heavy step pushes it, it swings back past the middle and
 *   settles.
 */

/** A tendril's frame as it was modelled: straight from its root along `dir`. */
export interface LimbFrame {
  root: THREE.Vector3;
  dir: THREE.Vector3;
  up: THREE.Vector3;
  side: THREE.Vector3;
  length: number;
}

/** What `reachBend` sets: the shader's a0 (turn at the root), a1 (bend along it), b0 (sideways) and stretch. */
export interface LimbPose {
  a0: number;
  a1: number;
  b0: number;
  stretch: number;
}

export const STEPS = 10;
/** How far a tendril gives (its length over its modelled length). */
export const STRETCH = { min: 0.8, max: 1.32 };

const smooth = (x: number, a: number, b: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** The chord of a bend with its root straight ahead: how long (of an arm of 1) and how far down it points. */
export function chord(a1: number, curl: number, wa = 0, phase = 0): { length: number; angle: number } {
  let x = 0;
  let y = 0;
  for (let k = 0; k < STEPS; k++) {
    const s = (k + 0.5) / STEPS;
    const al = a1 * s + curl * smooth(s, 0.55, 1) + wa * s * (Math.sin(5 * s - phase) + 0.45 * Math.sin(2.3 * s - 0.55 * phase));
    x += Math.cos(al);
    y += Math.sin(al);
  }
  return { length: Math.hypot(x, y) / STEPS, angle: Math.atan2(y, x) };
}

const W = new THREE.Vector3();

/**
 * The bend that puts limb `f`'s tip on `target` (both in the body's own space): arched up over the way there, its tip
 * curled by `curl` (below 0: laid flat along the ground). `least`: the least it is bent, so it never looks like a rod.
 */
export function reachBend(f: LimbFrame, target: THREE.Vector3, curl: number, least: number, out: LimbPose): LimbPose {
  W.copy(target).sub(f.root);
  const d = Math.max(W.length(), 1e-3);
  const want = d / f.length;
  // More bend, shorter chord: halve the range until the chord fits the arm at its own length.
  let lo = least;
  let hi = 5;
  if (chord(lo, curl).length > want) {
    for (let i = 0; i < 12; i++) {
      const mid = (lo + hi) / 2;
      if (chord(mid, curl).length > want) lo = mid;
      else hi = mid;
    }
  }
  const c = chord(lo, curl);
  const down = Math.asin(Math.min(1, Math.max(-1, -W.dot(f.up) / d)));
  out.a1 = lo;
  out.a0 = down - c.angle;
  out.b0 = Math.atan2(W.dot(f.side), W.dot(f.dir));
  out.stretch = Math.min(STRETCH.max, Math.max(STRETCH.min, want / Math.max(c.length, 1e-3)));
  return out;
}

/** A limb it walks on. */
export interface Foot {
  /** Which tendril */
  arm: number;
  /** Where its tip is in the world */
  at: THREE.Vector3;
  from: THREE.Vector3;
  to: THREE.Vector3;
  /** 0..1 through a step, 1 while it stands */
  t: number;
  /** s since it last planted */
  stood: number;
}

/** s a step takes, how far a home may run ahead of its foot, how high a foot lifts (m), s it stands still at most. */
const STEP = { time: 0.46, far: 1.35, torn: 3.2, lift: 1.15, restless: 5.5 };

export class Gait {
  readonly feet: Foot[];
  private placed = false;
  private home = new THREE.Vector3();
  private time = 0;

  constructor(arms: readonly number[]) {
    this.feet = arms.map((arm) => ({ arm, at: new THREE.Vector3(), from: new THREE.Vector3(), to: new THREE.Vector3(), t: 1, stood: 0 }));
  }

  /** Forget where the feet stand (it came up elsewhere): the next step puts them under it. */
  reset(): void {
    this.placed = false;
  }

  /** How many feet are off the ground. */
  get lifted(): number {
    return this.feet.filter((f) => f.t < 1).length;
  }

  /**
   * One frame. `home(arm, out)`: where that foot wants to stand now, on the ground; `lead`: how the body moves (m/s),
   * for a foot to land ahead of it; `restless`: whether it shifts its feet now and then standing still; `planted`: a
   * foot came down.
   */
  step(dt: number, home: (arm: number, out: THREE.Vector3) => void, lead: THREE.Vector3, restless: boolean, planted?: (foot: Foot) => void): void {
    this.time += dt;
    const h = this.home;
    if (!this.placed) {
      this.placed = true;
      this.feet.forEach((f, i) => {
        home(f.arm, f.at);
        f.from.copy(f.at);
        f.to.copy(f.at);
        f.t = 1;
        f.stood = i * 1.1;
      });
      return;
    }
    const n = this.feet.length;
    this.feet.forEach((f, i) => {
      if (f.t < 1) {
        f.t = Math.min(1, f.t + dt / STEP.time);
        // Out quickly, down hard: it hangs over the spot and drops onto it.
        const k = smooth(f.t, 0, 0.85);
        f.at.lerpVectors(f.from, f.to, k);
        f.at.y += STEP.lift * Math.sin(Math.PI * Math.min(1, f.t ** 0.8));
        if (f.t >= 1) {
          f.at.copy(f.to);
          f.stood = 0;
          planted?.(f);
        }
        return;
      }
      f.stood += dt;
      home(f.arm, h);
      const off = Math.hypot(h.x - f.at.x, h.z - f.at.z);
      const next = this.feet[(i + 1) % n].t < 1 || this.feet[(i + n - 1) % n].t < 1;
      const due = off > STEP.far || (restless && f.stood > STEP.restless + 1.7 * Math.sin(i * 4.1 + this.time * 0.1));
      if (off > STEP.torn * 3) f.at.copy(h); // carried off: no step can catch up
      else if (off > STEP.torn || (due && !next && this.lifted < 2)) {
        f.from.copy(f.at);
        f.to.set(h.x + lead.x * STEP.time * 1.4, h.y, h.z + lead.z * STEP.time * 1.4);
        f.t = 0;
      }
    });
  }
}

/** A value on a spring: pushed, it swings past its middle and settles. */
export class Spring {
  v = 0;
  speed = 0;
  private readonly stiff: number;
  private readonly damp: number;

  constructor(stiff: number, damp: number) {
    this.stiff = stiff;
    this.damp = damp;
  }

  step(target: number, dt: number): number {
    // Small steps, so a slow frame doesn't blow it up.
    for (let left = Math.min(dt, 0.1); left > 1e-6; left -= 1 / 120) {
      const h = Math.min(left, 1 / 120);
      this.speed += (this.stiff * (target - this.v) - this.damp * this.speed) * h;
      this.v += this.speed * h;
    }
    return this.v;
  }
}

/** The body on its limbs: where it is off its middle (m) and how it tilts (rad), each on a spring. */
export class Sway {
  readonly x = new Spring(42, 6.5);
  readonly y = new Spring(48, 7.5);
  readonly z = new Spring(42, 6.5);
  readonly pitch = new Spring(38, 5.5);
  readonly roll = new Spring(38, 5.5);

  /** A push in the body's own space (m/s): the top of it goes with the push, so it rocks too. */
  push(x: number, y: number, z: number): void {
    this.x.speed += x;
    this.y.speed += y;
    this.z.speed += z;
    this.pitch.speed += z * 0.3;
    this.roll.speed -= x * 0.3;
  }
}
