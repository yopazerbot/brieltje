import type { CableSpec, RopeSpec } from '../../shared/roofways.mjs';
import type { WayRope } from './rope';

/**
 * A cable to slide down, hanging by your hands from a trolley's bar (shared/roofways.json `cables`): off a floor on a roof,
 * past the stalls and onto your feet on the square. It hangs steep at first and flatter below, so it gathers speed by
 * itself and loses it again. Fast for a moment, and never further ahead than the server lets a runner be
 * (server/roofways.test.mjs goes down it). Pure: where it has you, who takes it, who else is on it.
 */

/** How much of the slope pulls you (the wheels take the rest), how the air slows you (1/s), a little that always drags (m/s2); m before its end where a rope brakes it, and the pace you come off with */
export const SLIDE = { pull: 0.64, air: 0.26, stick: 0.2, brake: 3.4, off: 2.3 };
/** m along it where the trolley waits */
export const WAITS = 0.3;

const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));

/** It hangs and bends as a rope does (roofs/rope.ts WayRope). */
export const asRope = (c: CableSpec): RopeSpec => ({ id: c.id, kind: 'single', a: c.a, b: c.b, sag: c.sag, dip: c.dip, decks: [c.deck, c.ground] });

export class WayCable {
  readonly spec: CableSpec;
  readonly rope: WayRope;

  /** `rope`: a WayRope made with asRope(spec). */
  constructor(spec: CableSpec, rope: WayRope) {
    this.spec = spec;
    this.rope = rope;
  }

  /** How high the feet of who hangs from it are, `d` m along it. */
  feet(d: number): number {
    return this.rope.under(d / this.rope.length) - this.spec.drop;
  }

  /** Where that is. */
  at(d: number): { x: number; z: number; feet: number } {
    const { a } = this.spec;
    const { way } = this.rope;
    return { x: a[0] + way[0] * d, z: a[2] + way[1] * d, feet: this.feet(d) };
  }

  /** `dt` s on: how far along it, and how fast (m/s). */
  step(d: number, v: number, dt: number): [number, number] {
    const down = (this.feet(d - 0.1) - this.feet(d + 0.1)) / 0.2;
    let a = (9.81 * down * SLIDE.pull) / (1 + down * down) - SLIDE.air * v - SLIDE.stick;
    if (d > this.spec.end - SLIDE.brake && v > SLIDE.off) a -= (v - SLIDE.off) * 3.2;
    const go = Math.max(0.5, v + a * dt);
    return [Math.min(this.spec.end, d + go * dt), go];
  }

  /** Whether someone at (x, z) on its floor, their feet at `feet`, walks out under it (vx, vz: m/s). */
  takes(x: number, z: number, feet: number, vx: number, vz: number): boolean {
    const [d, side] = this.rope.local(x, z);
    const [wx, wz] = this.rope.way;
    return d > -0.55 && d < 0.6 && Math.abs(side) < 0.6 && Math.abs(feet - this.spec.deck) < 0.25 && vx * wx + vz * wz > 0.35;
  }

  /** How far along it someone else is, their feet at (x, y, z); null when they aren't on it. */
  other(x: number, z: number, y: number): number | null {
    const [d, side] = this.rope.local(x, z);
    if (d < 0.2 || d > this.spec.end || Math.abs(side) > 0.35) return null;
    return Math.abs(y - this.feet(clamp(d, 0, this.spec.end))) < 0.4 && y > this.spec.ground + 0.25 ? d : null;
  }
}
