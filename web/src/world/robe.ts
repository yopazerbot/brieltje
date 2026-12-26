/**
 * A long robe that hangs from somebody's waist and swings with them (tools/church_party.py: twelve strings round it, each
 * with three joints and the hem). Each string is a rope of four points: the first goes with the hips, the others fall, lag
 * behind, are pushed out by the legs and the floor, and keep to the strings beside them, so it stays one cloth. Worked out
 * in the world, so that turning round makes it fly out. A few hundred sums a step: nothing for one or two figures.
 */
type F = Float32Array;

/** Down (m/s²), what is left of its speed each step, steps a second and at most a frame */
const FALLS = 9.8;
const KEEPS = 0.965;
const STEP = 1 / 90;
const MOST = 5;
/** How strongly each point is drawn to where it hangs when nobody moves, by how far down it is: cloth is stiff, and most so by the belt */
const STIFF = [0, 0.16, 0.06, 0.035] as const;
/** m round the bones of a leg: the thigh, the shin; and how near the hem comes to the floor */
const LEG = [0.105, 0.085] as const;
const FLOOR = 0.03;
/** How far two strings may come together and apart, of what they are at rest */
const NEAR = 0.55;
const WIDE = 1.22;
/** m a figure is put elsewhere at once: the robe goes with them */
const JUMP = 0.7;

/** Where a leg's joints are now, in the world: hip, knee, ankle (x y z each) of the left and the right leg. */
export type Legs = F;

export class Robe {
  /** The points, x y z each: string by string, from the belt down */
  readonly at: F;
  private readonly was: F;
  private readonly want: F;
  private readonly n: number;
  private readonly long: F;
  private readonly side: F;
  private left = 0;
  private stood = false;

  /** `rest`: as the figure stands in its file, four points a string. */
  constructor(private readonly rest: readonly (readonly (readonly number[])[])[]) {
    this.n = rest.length;
    this.at = new Float32Array(this.n * 12);
    this.was = new Float32Array(this.n * 12);
    this.want = new Float32Array(this.n * 12);
    this.long = new Float32Array(this.n * 4);
    this.side = new Float32Array(this.n * 4);
    const far = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    rest.forEach((s, k) => s.forEach((p, j) => {
      this.long[k * 4 + j] = j ? far(p, s[j - 1]) : 0;
      this.side[k * 4 + j] = far(p, rest[(k + 1) % this.n][j]);
    }));
  }

  /**
   * `dt` s on. `hips`: the hips' turn and place in the world, as a matrix of three rows (x y z and where to), `sway`: the
   * same with the hips' lean taken out, which the lower part hangs by; `floor`: how high the floor is (m).
   */
  step(dt: number, hips: F, sway: F, legs: Legs, floor: number): void {
    const { at, was, want, n, rest } = this;
    for (let k = 0; k < n; k++) {
      for (let j = 0; j < 4; j++) {
        const m = j ? sway : hips, [x, y, z] = rest[k][j], o = (k * 4 + j) * 3;
        for (let i = 0; i < 3; i++) want[o + i] = m[i * 4] * x + m[i * 4 + 1] * y + m[i * 4 + 2] * z + m[i * 4 + 3];
      }
    }
    if (!this.stood || Math.hypot(at[0] - want[0], at[1] - want[1], at[2] - want[2]) > JUMP) {
      at.set(want);
      was.set(want);
      this.stood = true;
    }
    this.left = Math.min(this.left + dt, MOST * STEP);
    const steps = Math.floor(this.left / STEP);
    this.left -= steps * STEP;
    for (let s = 1; s <= steps; s++) this.once(s / steps, legs, floor);
    if (!steps) for (let k = 0; k < n; k++) at.set(want.subarray(k * 12, k * 12 + 3), k * 12);
  }

  private once(part: number, legs: Legs, floor: number): void {
    const { at, was, want, n, long, side } = this;
    for (let k = 0; k < n; k++) {
      const top = k * 12;
      for (let i = 0; i < 3; i++) at[top + i] += (want[top + i] - at[top + i]) * part;
      for (let j = 1; j < 4; j++) {
        const o = top + j * 3;
        for (let i = 0; i < 3; i++) {
          const p = at[o + i], v = (p - was[o + i]) * KEEPS;
          was[o + i] = p;
          at[o + i] = p + v + (i === 1 ? -FALLS * STEP * STEP : 0) + (want[o + i] - p) * STIFF[j];
        }
      }
    }
    for (let turn = 0; turn < 3; turn++) {
      for (let k = 0; k < n; k++) {
        const next = ((k + 1) % n) * 12;
        for (let j = 1; j < 4; j++) {
          const o = k * 12 + j * 3;
          // To the string beside it: neither on top of each other nor torn apart.
          const q = next + j * 3, d = far(at, o, q), l = side[k * 4 + j], to = Math.max(l * NEAR, Math.min(l * WIDE, d));
          if (to !== d) {
            const e = ((d - to) / d) * 0.5;
            for (let i = 0; i < 3; i++) {
              const g = (at[q + i] - at[o + i]) * e;
              (at[o + i] += g), (at[q + i] -= g);
            }
          }
          for (let s = 0; s < 2; s++) for (let b = 0; b < 2; b++) if (j < 3 || b) this.off(o, legs, s * 9 + b * 3, LEG[b]);
          if (at[o + 1] < floor + FLOOR) (at[o + 1] = floor + FLOOR), (was[o] += (at[o] - was[o]) * 0.4), (was[o + 2] += (at[o + 2] - was[o + 2]) * 0.4);
        }
      }
      // As long as it is, from the belt down.
      for (let k = 0; k < n; k++) {
        for (let j = 1; j < 4; j++) {
          const o = k * 12 + j * 3, d = far(at, o, o - 3) || 1e-6, e = long[k * 4 + j] / d;
          for (let i = 0; i < 3; i++) at[o + i] = at[o - 3 + i] + (at[o + i] - at[o - 3 + i]) * e;
        }
      }
    }
  }

  /** Point `o` out of the limb whose joints are at `l` and three further on, `r` thick: out on its own side of it. */
  private off(o: number, l: F, b: number, r: number): void {
    const { at } = this;
    const [ax, ay, az] = [l[b], l[b + 1], l[b + 2]], [dx, dy, dz] = [l[b + 3] - ax, l[b + 4] - ay, l[b + 5] - az];
    const t = Math.max(0, Math.min(1, ((at[o] - ax) * dx + (at[o + 1] - ay) * dy + (at[o + 2] - az) * dz) / (dx * dx + dy * dy + dz * dz || 1)));
    const [x, y, z] = [at[o] - ax - dx * t, at[o + 1] - ay - dy * t, at[o + 2] - az - dz * t], d = Math.hypot(x, y, z);
    if (d >= r || d < 1e-5) return;
    const e = (r - d) / d;
    (at[o] += x * e), (at[o + 1] += y * e * 0.3), (at[o + 2] += z * e);
  }
}

const far = (a: F, o: number, q: number): number => Math.hypot(a[q] - a[o], a[q + 1] - a[o + 1], a[q + 2] - a[o + 2]);
