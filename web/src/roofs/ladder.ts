import type { LadderSpec } from '../../shared/roofways.mjs';
import type { LadderHold } from '../world/playground';

/**
 * A ladder against a gutter or up through a scaffold (shared/roofways.json): up its rails, then over the edge onto what it
 * leads to. Pure: where you are on it for how far you came, and how someone with their feet at a place holds it.
 */

/** m your feet's line is out from the rungs */
const OFF = 0.3;
/** m/s up and down it, and in a hurry */
export const PACE = { climb: 1, fast: 1.45 };
/** Where you take it: m from its foot, how far round you may look away from it (cos), how near its top floor's edge */
const REACH = { side: 0.4, out: 0.55, in: 0.35, facing: 0.35, top: 0.55 };
const MAX_DT = 0.1;

const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));

export interface OnLadder {
  x: number;
  z: number;
  feet: number;
}

export class WayLadder {
  /** The heading (yaw) that faces it */
  readonly yaw: number;
  /** m up the rails, and over the edge */
  readonly rails: number;
  readonly over: number;
  /** Your feet's line: at its foot, at its top, and where it leaves you */
  private readonly line: readonly [OnLadder, OnLadder, OnLadder];

  readonly spec: LadderSpec;

  constructor(spec: LadderSpec) {
    this.spec = spec;
    const [fx, fy, fz] = spec.foot;
    const [ix, iz] = spec.in;
    this.yaw = Math.atan2(-ix, -iz);
    const top = spec.slant * spec.rise - OFF;
    this.line = [
      { x: fx - ix * OFF, z: fz - iz * OFF, feet: fy },
      { x: fx + ix * top, z: fz + iz * top, feet: fy + spec.rise },
      { x: spec.exit[0], z: spec.exit[2], feet: spec.exit[1] },
    ];
    const far = (p: OnLadder, q: OnLadder): number => Math.hypot(q.x - p.x, q.z - p.z, q.feet - p.feet);
    this.rails = far(this.line[0], this.line[1]);
    this.over = far(this.line[1], this.line[2]);
  }

  get length(): number {
    return this.rails + this.over;
  }

  /** Where you are `s` m along it. */
  at(s: number): OnLadder {
    const [p, q, f] = s <= this.rails ? [this.line[0], this.line[1], s / this.rails] : [this.line[1], this.line[2], (s - this.rails) / this.over];
    const k = clamp(f, 0, 1);
    return { x: p.x + (q.x - p.x) * k, z: p.z + (q.z - p.z) * k, feet: p.feet + (q.feet - p.feet) * k };
  }

  /** How much `yaw` looks at it (1) or away from it (-1). */
  facing(yaw: number): number {
    return Math.cos(yaw - this.yaw);
  }

  /** At its foot and facing it: forward climbs. */
  atFoot(x: number, z: number, feet: number, yaw: number): boolean {
    const [along, side] = this.local(x, z);
    return Math.abs(feet - this.spec.foot[1]) < 0.35 && Math.abs(side) < REACH.side && along > -OFF - REACH.out && along < -OFF + REACH.in && this.facing(yaw) > REACH.facing;
  }

  /** Taken hold of from where you are, going at (vx, vz) m/s: how far along it, or null. */
  grab(p: { x: number; z: number; feet: number; yaw: number; vx: number; vz: number }, moveY: number): number | null {
    if (moveY > 0.3 && this.atFoot(p.x, p.z, p.feet, p.yaw)) return 0;
    const [, top, out] = this.line;
    const [dx, dz] = [top.x - out.x, top.z - out.z];
    const far = Math.hypot(dx, dz);
    const along = ((p.x - out.x) * dx + (p.z - out.z) * dz) / far;
    const side = Math.abs((p.x - out.x) * dz - (p.z - out.z) * dx) / far;
    // Down it from the top: walking out over the edge there.
    if (Math.abs(p.feet - out.feet) > 0.5 || side > REACH.side || along < 0 || along > far || (p.vx * dx + p.vz * dz) / far < 0.3) return null;
    return this.length - clamp(along / far, 0, 1) * this.over;
  }

  /** `s` after `dt` at `pace` m/s (+ up), the rungs passed on the way, and whether it is over. */
  step(s: number, pace: number, dt: number): { s: number; rungs: number; end: 'top' | 'bottom' | null } {
    const to = clamp(s + pace * Math.min(MAX_DT, Math.max(0, dt)), 0, this.length);
    const rung = (v: number): number => Math.floor((this.at(Math.min(v, this.rails)).feet - this.spec.foot[1]) / this.spec.rung + 1e-6);
    return { s: to, rungs: Math.abs(rung(to) - rung(s)), end: to >= this.length ? 'top' : to <= 0 && pace < 0 ? 'bottom' : null };
  }

  /** How your figure holds it, `s` m along it (net/swat.ts LADDER). */
  hold(s: number): LadderHold {
    return this.shape(Math.min(this.spec.rise, this.at(Math.min(s, this.rails)).feet - this.spec.foot[1]), 1 - clamp((s - this.rails) / this.over, 0, 1));
  }

  /** Someone else with their feet at (x, y, z): how they hold it, or null when they aren't on it. */
  other(x: number, z: number, y: number): LadderHold | null {
    const [along, side] = this.local(x, z);
    const { spec } = this;
    const up = y - spec.foot[1];
    if (Math.abs(side) > spec.half + 0.2 || up < 0.04 || up > Math.max(this.line[1].feet, this.line[2].feet) - spec.foot[1] + 0.1) return null;
    if (up < spec.rise - 0.02 && Math.abs(along - (spec.slant * up - OFF)) < 0.22) return this.shape(up, 1);
    // Over its top: along the line to where it leaves them, and as high as that line there.
    const [, top, out] = this.line;
    const from = spec.slant * spec.rise - OFF;
    const to = (out.x - spec.foot[0]) * spec.in[0] + (out.z - spec.foot[2]) * spec.in[1];
    const k = (along - from) / (to - from);
    if (k < -0.15 || k > 0.92 || Math.abs(y - (top.feet + (out.feet - top.feet) * clamp(k, 0, 1))) > 0.09) return null;
    return this.shape(spec.rise, 1 - clamp(k, 0, 1));
  }

  private shape(up: number, hold: number): LadderHold {
    const { spec } = this;
    return { up, hold, rung: spec.rung, slant: spec.slant, off: OFF, rail: spec.half, grab: 0, top: spec.rise + 0.85, yaw: this.yaw, rails: true };
  }

  /** (m in from its foot, m to the side) of a place. */
  private local(x: number, z: number): [number, number] {
    const [dx, dz] = [x - this.spec.foot[0], z - this.spec.foot[2]];
    const [ix, iz] = this.spec.in;
    return [dx * ix + dz * iz, dx * iz - dz * ix];
  }
}
