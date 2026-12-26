/**
 * A long robe that hangs from somebody's waist and swings with them (tools/church_party.py: twelve strings round it, each
 * with three joints and the hem). Each string is a rope of four points: the first goes with the hips, the others fall, lag
 * behind, are held off the floor, and keep to the strings beside them, so it stays one cloth. The legs in it push it out where
 * they are, also between two strings: at the height of a knee, a heel or a toe the cloth goes round all of them. Worked out in
 * the world, so that turning round makes it fly out. A few thousand sums a frame: nothing for one or two figures.
 */
type F = Float32Array;

/** Down (m/s²), what is left of its speed each step, steps a second and at most a frame */
const FALLS = 9.8;
const KEEPS = 0.965;
const STEP = 1 / 90;
const MOST = 5;
/** How strongly each point is drawn to where it hangs when nobody moves, by how far down it is: cloth is stiff, and most so by the belt */
const STIFF = [0, 0.16, 0.06, 0.035] as const;
/** How near the hem comes to the floor (m) */
const FLOOR = 0.05;
/** How far two strings may come together and apart, of what they are at rest: its folds open, and most at the hem */
const NEAR = [1, 0.6, 0.5, 0.4] as const;
const WIDE = [1, 1.25, 1.6, 2.1] as const;
/** m under the hem's points within which a foot still pushes it */
const UNDER = 0.05;
/** Points of a ball the cloth goes over: how far out and how far aside, of its radius */
const SHOULDERS = [[1, 0], [0.62, 0.78], [0.62, -0.78]] as const;
/** How much of what it is pushed out it keeps as speed */
const FLIES = 0.35;
/** m a figure is put elsewhere at once: the robe goes with them */
const JUMP = 0.7;

/** What the robe goes round, in the world: balls (x y z and how thick, its folds' valleys counted in) along both legs. */
export type Legs = F;

export class Robe {
  /** The points, x y z each: string by string, from the belt down */
  readonly at: F;
  private readonly was: F;
  private readonly want: F;
  private readonly n: number;
  private readonly long: F;
  private readonly side: F;
  /** At the height of one of the balls: where each string is (x z), between which of its points and how far; -1: it doesn't come so low */
  private readonly ring: F;
  private readonly from: Int8Array;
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
    this.ring = new Float32Array(this.n * 3);
    this.from = new Int8Array(this.n);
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
          const q = next + j * 3, d = far(at, o, q), l = side[k * 4 + j], to = Math.max(l * NEAR[j], Math.min(l * WIDE[j], d));
          if (to !== d) {
            const e = ((d - to) / d) * 0.5;
            for (let i = 0; i < 3; i++) {
              const g = (at[q + i] - at[o + i]) * e;
              (at[o + i] += g), (at[q + i] -= g);
            }
          }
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
      for (let b = 0; b < legs.length; b += 4) this.round(legs, b);
    }
  }

  /** The cloth round ball `b` of `l`: the two strings on its side of the robe go out until it is behind the line between them. */
  private round(l: F, b: number): void {
    const { at, n, ring, from } = this, [x, y, z, r] = [l[b], l[b + 1], l[b + 2], l[b + 3]];
    let [cx, cz, m] = [0, 0, 0];
    for (let k = 0; k < n; k++) {
      let j = 0;
      const top = k * 12;
      while (j < 3 && at[top + j * 3 + 4] > y) j++;
      // (just under the hem it still is the hem's: that hangs lower between the strings)
      const o = top + Math.min(j, 2) * 3, t = j > 2 ? 1 : Math.max(0, (at[o + 1] - y) / Math.max(1e-4, at[o + 1] - at[o + 4]));
      from[k] = j > 2 && at[o + 4] - y > UNDER ? -1 : Math.min(j, 2);
      ring[k * 3] = at[o] + (at[o + 3] - at[o]) * t;
      ring[k * 3 + 1] = at[o + 2] + (at[o + 5] - at[o + 2]) * t;
      ring[k * 3 + 2] = t;
      (cx += ring[k * 3]), (cz += ring[k * 3 + 1]), m++;
    }
    (cx /= m), (cz /= m);
    const [ox, oz] = [x - cx, z - cz], long = Math.hypot(ox, oz);
    if (long < 1e-4) return;
    // Its outermost point, and one on either shoulder of it: a string may stand well behind it and the next one before it.
    for (let i = 0; i < 3; i++) {
      const [ahead, aside] = SHOULDERS[i], [px, pz] = [ox + (ahead * ox - aside * oz) * (r / long), oz + (ahead * oz + aside * ox) * (r / long)];
      this.out(px, pz, cx, cz);
    }
  }

  /** The cloth at the height of `ring` as far out as (px, pz) from its middle (cx, cz). */
  private out(px: number, pz: number, cx: number, cz: number): void {
    const { at, was, n, ring, from } = this, d = Math.hypot(px, pz), ux = px / d, uz = pz / d;
    for (let k = 0; k < n; k++) {
      const q = (k + 1) % n, [ax, az, bx, bz] = [ring[k * 3] - cx, ring[k * 3 + 1] - cz, ring[q * 3] - cx, ring[q * 3 + 1] - cz];
      // Which of its sides the way out goes through, and how far along it (e) and out (R).
      const [ex, ez] = [bx - ax, bz - az], den = ux * ez - uz * ex;
      if (Math.abs(den) < 1e-7) continue;
      const R = (ax * ez - az * ex) / den, e = (ax * uz - az * ux) / den;
      if (R <= 0 || e < 0 || e > 1 || R >= d) continue;
      if (from[k] < 0 && from[q] < 0) return;
      const w = [1 - e, e], push = (d - R) / (w[0] ** 2 + w[1] ** 2);
      for (let i = 0; i < 2; i++) {
        const s = i ? q : k, j = Math.max(0, from[s]), t = ring[s * 3 + 2], o = s * 12 + j * 3, g = push * w[i];
        // The belt stays where it is: then the point under it takes all.
        const up = j ? 1 - t : 0, down = j ? t : 1, h = g / (j ? up * up + down * down : Math.max(0.35, t));
        (at[o] += ux * h * up), (at[o + 2] += uz * h * up), (at[o + 3] += ux * h * down), (at[o + 5] += uz * h * down);
        const f = 1 - FLIES;
        (was[o] += ux * h * up * f), (was[o + 2] += uz * h * up * f), (was[o + 3] += ux * h * down * f), (was[o + 5] += uz * h * down * f);
        (ring[s * 3] += ux * g), (ring[s * 3 + 1] += uz * g);
      }
      return;
    }
  }
}

const far = (a: F, o: number, q: number): number => Math.hypot(a[q] - a[o], a[q + 1] - a[o + 1], a[q + 2] - a[o + 2]);
