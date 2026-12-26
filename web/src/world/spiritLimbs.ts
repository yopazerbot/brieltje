import * as THREE from 'three';

/**
 * How the Brook Spirit carries its weight (world/spiritPose.ts puts the bones there): the numbers only, no drawing.
 *
 * - `Gait`: it walks on its two arms and its two feet. Each stays where it stands in the world while the body moves over
 *   it; once its home has moved too far from it, the weight goes off it, it lifts, swings over and plants. Never two
 *   neighbours at once.
 * - `Sway`: the body on springs: a hit, a blow landing or a heavy step pushes it, it swings back past the middle and
 *   settles.
 */

const smooth = (x: number, a: number, b: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** A limb it walks on. */
export interface Foot {
  /** Which limb */
  arm: number;
  /** Where its tip is in the world */
  at: THREE.Vector3;
  from: THREE.Vector3;
  to: THREE.Vector3;
  /** 0..1 through a step, 1 while it stands */
  t: number;
  /** s since it last planted */
  stood: number;
  /** s until it lifts: the weight goes off it first (0: it isn't about to) */
  wait: number;
}

/** s a step takes, how far a home may run ahead of its foot, how high a foot lifts (m), s it stands still at most. */
const STEP = { time: 0.46, far: 1.35, torn: 3.2, lift: 1.15, restless: 5.5, wait: 0 };

export class Gait {
  readonly feet: Foot[];
  private placed = false;
  private home = new THREE.Vector3();
  private time = 0;

  private readonly how: typeof STEP;

  constructor(arms: readonly number[], how: typeof STEP = STEP) {
    this.how = how;
    this.feet = arms.map((arm) => ({ arm, at: new THREE.Vector3(), from: new THREE.Vector3(), to: new THREE.Vector3(), t: 1, stood: 0, wait: 0 }));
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
    const STEP = this.how;
    const h = this.home;
    if (!this.placed) {
      this.placed = true;
      this.feet.forEach((f, i) => {
        home(f.arm, f.at);
        f.from.copy(f.at);
        f.to.copy(f.at);
        f.t = 1;
        f.stood = i * 1.1;
        f.wait = 0;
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
      const busy = (g: Foot) => g.t < 1 || g.wait > 0;
      const next = busy(this.feet[(i + 1) % n]) || busy(this.feet[(i + n - 1) % n]);
      const due = off > STEP.far || (restless && f.stood > STEP.restless + 1.7 * Math.sin(i * 4.1 + this.time * 0.1));
      if (off > STEP.torn * 3) f.at.copy(h); // carried off: no step can catch up
      else if (f.wait > 0 || off > STEP.torn || (due && !next && this.lifted < 2)) {
        // Its weight off it first; at a run there is no time for that.
        if (STEP.wait > 0 && off < STEP.torn) {
          if (f.wait <= 0) f.wait = STEP.wait;
          f.wait -= dt;
          if (f.wait > 0) return;
        }
        f.wait = 0;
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
