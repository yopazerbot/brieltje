import { Damped } from './bikeLean';

/**
 * A city bike's two wheels over kerbs, steps and bumps (Yoshi, 28 Dec 2026: "also improve biking dynamics"). Every street
 * here has a kerb of some 8 cm, and one never felt it: the bike's middle eased up over it as over a cushion, both wheels at
 * once. Now each wheel has a height of its own. The front one is knocked up the kerb, hops a little when it was fast, and
 * the back one follows a moment later; down a kerb they drop off it, front then back, and land on short stiff tyres. A
 * mountain bike has springs for this (world/mtb.ts).
 *
 * Plain numbers and no page: bikeWheels.test.mjs.
 */
const G = 9.81;

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export const WHEELS = {
  /** Ground that jumps this much (m) past the slope it is on is a kerb and not a hill: at least, and for each metre gone since */
  edge: [0.018, 0.12],
  /** m/s it is knocked up a kerb: at least, for each m/s of speed, at most */
  climbs: [0.9, 0.34, 2.6],
  /** The share of that it still has at the top: a small hop */
  hops: 0.3,
  /** m the tyre touches a kerb before the axle is over it, and how much lower its edge counts there (a wheel of 0.35 m) */
  ahead: 0.15,
  round: 0.034,
  /** How hard a landing or a kerb has to be to feel it (m/s) */
  felt: 0.6,
} as const;

export class Wheels {
  /** Where each wheel stands (m): the front one, the back one; and the ground that was under it */
  readonly y: [number, number] = [NaN, NaN];
  private readonly ground: [number, number] = [NaN, NaN];
  private readonly vy: [number, number] = [0, 0];
  /** 0 on the ground, 1 on its way up a kerb, -1 off the ground */
  private readonly way: [number, number] = [0, 0];
  /** How hard each was knocked this frame (m/s): up a kerb, or down onto the ground */
  readonly hit: [number, number] = [0, 0];
  /** The rider's hips on the saddle, thrown up by a knock (m) */
  private readonly seat = new Damped();

  /** On the ground as it lies: put somewhere, got on. */
  rest(): void {
    this.y[0] = this.y[1] = NaN;
    this.vy[0] = this.vy[1] = this.way[0] = this.way[1] = this.hit[0] = this.hit[1] = 0;
    this.seat.rest(0);
  }

  /** m the rider is off the saddle (below 0: pressed into it) */
  get bump(): number {
    return clamp(this.seat.at, -0.012, 0.03);
  }

  /** The back wheel comes up: a hard stop against something, at `v` m/s. */
  kick(v: number): void {
    this.vy[1] = Math.max(this.vy[1], clamp(v * 0.16, 0, 1.5));
    this.way[1] = -1;
  }

  /** `dt` s at `v` m/s with the ground under the wheels at `front` and `back`, and `lip` where the front tyre's own front edge is (or the same). */
  step(dt: number, v: number, front: number, back: number, lip = front): void {
    const gone = Math.abs(v) * dt, slope = (front - back) / 1.12, grounds = [Math.max(front, Math.min(lip - WHEELS.round, front + 0.3)), back];
    const jumps = WHEELS.edge[0] + WHEELS.edge[1] * gone;
    for (const i of [0, 1] as const) {
      const g = grounds[i], was = this.ground[i];
      this.hit[i] = 0;
      this.ground[i] = g;
      if (Number.isNaN(this.y[i]) || Math.abs(g - this.y[i]) > 0.6) {
        this.y[i] = g;
        this.vy[i] = this.way[i] = 0;
        continue;
      }
      const jump = g - was - clamp(slope, -0.3, 0.3) * v * dt;
      if (jump > jumps && g > this.y[i]) {
        // A kerb: knocked up it, some of that left at the top.
        if (this.way[i] !== 1 && g - this.y[i] > WHEELS.round + 0.006) this.hit[i] = clamp(Math.abs(v) * WHEELS.climbs[1], WHEELS.climbs[0], WHEELS.climbs[2]);
        this.way[i] = 1;
      } else if (this.way[i] === 0 && jump < -jumps) this.way[i] = -1; // off one
      if (this.way[i] === 0) {
        this.y[i] = g;
        continue;
      }
      if (this.way[i] === 1) {
        const climb = clamp(Math.abs(v) * WHEELS.climbs[1], WHEELS.climbs[0], WHEELS.climbs[2]);
        this.y[i] += climb * dt;
        if (this.y[i] < g) continue;
        this.y[i] = g;
        this.vy[i] = climb * WHEELS.hops;
        this.way[i] = -1;
        continue;
      }
      this.y[i] += this.vy[i] * dt - (G * dt * dt) / 2;
      this.vy[i] -= G * dt;
      if (this.y[i] > g) continue;
      if (-this.vy[i] > WHEELS.felt) this.hit[i] = -this.vy[i];
      this.y[i] = g;
      this.vy[i] = this.way[i] = 0;
    }
    // The rider: thrown up a little by a knock, most by the back wheel under the saddle.
    const knock = this.hit[0] * 0.35 + this.hit[1];
    if (knock > 0) this.seat.by += Math.min(0.9, knock * 0.4);
    this.seat.to(0, 16, dt);
  }
}
