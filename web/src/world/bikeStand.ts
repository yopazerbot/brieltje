import * as THREE from 'three';

/**
 * A ridden bike that stands rests on its rider's left foot (world/bike.ts). Below a crawl that foot comes off its pedal
 * to the ground beside it, the bike leans onto it and the rider slides off the saddle that way; the right foot brings its
 * pedal up, to push off with. Riding on, the foot pushes off and finds its pedal again. Walked back or round, it steps along.
 *
 * Drawing only: it goes by where the bike is, how fast and whether someone is on it, so every page shows the same.
 */
export const STAND = {
  /** m/s: slower than this the foot goes down (`braking`: slowing down, sooner), faster than `up` it comes up again */
  down: 0.35,
  braking: 0.9,
  up: 0.55,
  /** s it takes down, and back up to its pedal */
  time: [0.26, 0.34],
  /** rad the bike leans onto that leg */
  lean: 0.2,
  /** m the rider's hips go off the saddle: to that side, down and ahead */
  slide: [0.06, 0.04, 0.05],
  /** m the ball of the foot stands ahead of the bike's middle and out to its left */
  at: [-0.22, 0.36],
  /** rad its heel is up */
  heel: 0.5,
  /** Walked back or round: a step once its place is this far off (m), taking this long (s), this high (m) */
  step: 0.2,
  takes: 0.26,
  lift: 0.06,
  /** rad the cranks stand at with the right pedal ahead and up, and how fast they are brought there (1/s) */
  crank: 0.75,
  bring: 5,
};

/** The heel up (rad) of a foot on its pedal: least as it pushes down ahead, most as it comes up behind. `ahead`, `up`: -1..1 round the crank. */
export const pedalTilt = (ahead: number, up: number) => 0.24 - 0.17 * ahead - 0.05 * up;

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const ease = (t: number) => t * t * (3 - 2 * t);

export class StandFoot {
  /** The ball of the foot on the ground, or on its way over it (world) */
  readonly at = new THREE.Vector3();
  private readonly from = new THREE.Vector3();
  private readonly to = new THREE.Vector3();
  private on = false;
  private w = 0; // 0 on its pedal, 1 on the ground
  private t = 1; // the step under way, 0..1 (1: none)

  /** How much it stands: 0 riding, 1 on its foot. */
  get rests(): number {
    return ease(this.w);
  }

  /** One frame of a bike with a rider: its speed now and a frame ago (m/s), where it is, and the ground's height. */
  move(dt: number, speed: number, before: number, bike: { x: number; y: number; z: number; yaw: number }, ground: (x: number, z: number) => number): void {
    this.on = speed < (this.on ? STAND.up : STAND.down) || (speed < STAND.braking && speed < before - dt);
    const was = this.w;
    this.w = clamp(this.w + (this.on ? dt / STAND.time[0] : -dt / STAND.time[1]), 0, 1);
    if (this.w <= 0) return;
    // Its place beside the bike, as far on as the bike still goes until it is there.
    const s = Math.sin(bike.yaw);
    const c = Math.cos(bike.yaw);
    const place = (left: number) => {
      const ahead = STAND.at[0] + speed * left;
      const x = bike.x - s * ahead - c * STAND.at[1];
      const z = bike.z - c * ahead + s * STAND.at[1];
      return this.to.set(x, clamp(ground(x, z), bike.y - 0.1, bike.y + 0.2), z);
    };
    if (was < 1 && this.on) {
      this.at.copy(place((1 - this.w) * STAND.time[0] * 0.5));
      this.t = 1;
    } else if (this.t < 1) {
      this.t = Math.min(1, this.t + dt / STAND.takes);
      this.at.lerpVectors(this.from, this.to, ease(this.t));
      this.at.y += STAND.lift * Math.sin(Math.PI * this.t);
    } else if (this.on) {
      const ahead = STAND.at[0];
      if (Math.hypot(bike.x - s * ahead - c * STAND.at[1] - this.at.x, bike.z - c * ahead + s * STAND.at[1] - this.at.z) > STAND.step) {
        this.from.copy(this.at);
        place(STAND.takes + STAND.step / Math.max(0.5, Math.abs(speed)) / 2); // ahead of its place by as much as it was behind
        this.t = 0;
      }
    }
  }

  /** Nobody on it. */
  clear(): void {
    this.w = 0;
    this.t = 1;
    this.on = false;
  }

  /** The foot on its way between its pedal and the ground: `pedal` becomes the place of its ball. */
  blend(pedal: THREE.Vector3): void {
    if (this.w <= 0) return;
    pedal.lerp(this.at, this.rests);
    if (this.w < 1) pedal.y += 0.04 * Math.sin(Math.PI * this.w);
  }

  /** How far the cranks turn back this frame (rad, 0 or more) to have the right pedal ready. */
  brings(crank: number, dt: number): number {
    if (this.w < 1) return 0;
    const turn = 2 * Math.PI;
    const left = (((STAND.crank - crank) % turn) + turn) % turn;
    return left > turn - 0.6 ? 0 : left * (1 - Math.exp(-dt * STAND.bring));
  }
}
