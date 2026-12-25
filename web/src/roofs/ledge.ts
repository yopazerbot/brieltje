import type { LedgeSpec } from '../../shared/roofways.mjs';

/**
 * An edge you pull yourself up on (shared/roofways.json `ledges`): a gutter or a flat roof's rim with a jute sack over it,
 * as high as you can just reach. Only these few. Anywhere else an edge is climbed up to the chest (player.ts MANTLE), so no
 * wall or home opens up that was shut. Pure: who can take it, and where it has you after so much of it.
 */

/** s it takes; m before the edge you do it from; from how near and how far past the sack's ends; how far round you may look (cos) */
export const PULL = { time: 1.5, before: 0.34, near: 0.85, side: 0.1, facing: 0.45 };

const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));
const ease = (k: number): number => (k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k));

/** How far up (0 to 1) and how far over the edge (0 to 1) after a share `k` of it: a hold first, then up, then over. */
export const course = (k: number): { up: number; over: number } => ({ up: ease((k - 0.16) / 0.56), over: ease((k - 0.6) / 0.4) });

export class Ledge {
  /** The heading (yaw) that faces it, and how long it is (m) */
  readonly yaw: number;
  readonly length: number;
  readonly spec: LedgeSpec;
  /** Along it from a to b (x, z) */
  private readonly way: readonly [number, number];

  constructor(spec: LedgeSpec) {
    this.spec = spec;
    this.yaw = Math.atan2(-spec.in[0], -spec.in[1]);
    const [dx, dz] = [spec.b[0] - spec.a[0], spec.b[2] - spec.a[2]];
    this.length = Math.hypot(dx, dz);
    this.way = [dx / this.length, dz / this.length];
  }

  /** The edge's height. */
  get top(): number {
    return this.spec.a[1];
  }

  /** (m before the edge, m along it from its start) of a place. */
  local(x: number, z: number): [number, number] {
    const { a, in: into } = this.spec;
    const [dx, dz] = [x - a[0], z - a[2]];
    return [-(dx * into[0] + dz * into[1]), dx * this.way[0] + dz * this.way[1]];
  }

  /** Whether someone at (x, z), their feet at `feet`, looking `yaw`, can pull themselves up here. */
  reach(x: number, z: number, feet: number, yaw: number): boolean {
    const [before, along] = this.local(x, z);
    return before > -0.05 && before < PULL.near && along > -PULL.side && along < this.length + PULL.side && Math.abs(feet - this.spec.feet) < 0.3 && Math.cos(yaw - this.yaw) > PULL.facing;
  }

  /** A point of the edge, `along` m from its start (x, z). */
  edge(along: number): [number, number] {
    return [this.spec.a[0] + this.way[0] * along, this.spec.a[2] + this.way[1] * along];
  }

  /** Where you are so far up and over it, `along` m from its start. */
  at(up: number, over: number, along: number): { x: number; z: number; feet: number } {
    const { in: into, feet, floor, go } = this.spec;
    const [ex, ez] = this.edge(clamp(along, 0.15, this.length - 0.15));
    const m = -PULL.before + (PULL.before + go) * over;
    const rim = this.top + 0.02;
    // Up a slope behind it as it goes, down from a rim at the end.
    const in_ = floor > rim ? clamp(m / go, 0, 1) : ease((over - 0.55) / 0.45);
    return { x: ex + into[0] * m, z: ez + into[1] * m, feet: over > 0 ? Math.max(feet + (rim - feet) * up, 0) + (floor - rim) * in_ : feet + (rim - feet) * up };
  }

  /** Someone else at (x, y, z): how far up and over it they are, and where along it; null when they aren't at it. */
  other(x: number, z: number, y: number): { up: number; over: number; along: number } | null {
    const { feet, floor, go } = this.spec;
    const [before, along] = this.local(x, z);
    if (along < -0.1 || along > this.length + 0.1 || before > PULL.before + 0.25 || before < -go * 0.85) return null;
    const over = clamp((PULL.before - before) / (PULL.before + go), 0, 1);
    const up = clamp((y - feet) / (this.top + 0.02 - feet), 0, 1);
    if (up < 0.06 || y > Math.max(this.top, floor) + 0.15 || (over > 0.3 && up < 0.8)) return null;
    return { up, over, along };
  }
}
