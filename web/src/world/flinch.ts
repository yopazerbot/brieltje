/**
 * How a body takes a shot, by where it lands (24 Dec 2026): the zombies' (world/zombies.ts) and the players' (net/limp.ts
 * Jolt). Filmed frame by frame, a zombie that was hit lit up white all over for a sixth of a second and gave the same small
 * flinch wherever the shot went, and a player only leaned away from it. In the games that feel best the
 * body says where: the head snaps back, a shoulder is turned away, the belly folds over it, a leg gives. No wound and no
 * blood: the movement says it.
 *
 * It goes over whatever clip they play. A hit pushes a few joints, and their springs bring them back within half a
 * second or so; shot after shot, they are held back and shaken. What comes out is one rigid move for each bone (three
 * rows of four numbers), about its own joint and after its parent's, for the bone picture of world/zombies.ts. Where the
 * hips are pushed, the legs bend after them, so the feet stay where they stood.
 *
 * Only what is seen: who is hit, how hard and what it does to them is the horde's own (shared/zombies.mjs, the server's
 * when playing together). Plain numbers and no three.js, so it has a test of its own. Everything in the figure's own
 * frame: x to its left, y up, z ahead; metres and radians.
 */
export type Part = 'head' | 'chest' | 'belly' | 'armL' | 'armR' | 'legL' | 'legR';

/** A skeleton as this needs it: its bones by index (parents before their children), pairs as [left, right]. */
export interface Skeleton {
  parent: number[];
  hips: number;
  spine: number;
  chest: number;
  neck: number;
  head: number;
  upper: [number, number];
  lower: [number, number];
  hand: [number, number];
  thigh: [number, number];
  shin: [number, number];
  foot: [number, number];
}

/** The skeleton of a model by its bones' names ('UpperArm.L', 'UpperArmL_2'), or null when one it needs is missing. */
export function skeletonOf(names: readonly string[], parent: number[]): Skeleton | null {
  const plain = names.map((n) => n.replace(/_\d+$/, '').replace(/[._\s]/g, '').toLowerCase());
  const at = (n: string) => plain.indexOf(n);
  const pair = (n: string): [number, number] => [at(n + 'l'), at(n + 'r')];
  const s: Skeleton = {
    parent, hips: at('hips'), spine: at('spine'), chest: at('chest'), neck: at('neck'), head: at('head'),
    upper: pair('upperarm'), lower: pair('lowerarm'), hand: pair('hand'), thigh: pair('upperleg'), shin: pair('lowerleg'), foot: pair('foot'),
  };
  const all = [s.hips, s.spine, s.chest, s.neck, s.head, ...s.upper, ...s.lower, ...s.hand, ...s.thigh, ...s.shin, ...s.foot];
  return all.some((b) => b < 0) || parent.some((p, i) => p >= i) ? null : s;
}

/**
 * The springs, each `[w, damping]` (1/s, of critical) and how far it may go (rad; the hips m): the back from the hips up,
 * the chest over it, the head, the arms (slow and loose: they come after the body), the hips' push along the ground, how
 * far the knees give (m) and the knee that was hit.
 */
const SPRING = {
  back: [12, 0.55, 0.5], chest: [15, 0.5, 0.5], head: [20, 0.42, 0.85], armL: [10, 0.38, 1.4], armR: [10, 0.38, 1.4],
  hips: [11, 0.8, 0.14], sink: [10, 0.8, 0.16], kneeL: [11, 0.75, 1], kneeR: [11, 0.75, 1],
} as const;
type Joint = keyof typeof SPRING;
const JOINTS = Object.keys(SPRING) as Joint[];
/** The speed that takes a joint 1 from rest, its spring holding it back. */
const KICK = Object.fromEntries(JOINTS.map((j) => {
  const [w, d] = SPRING[j];
  return [j, w / Math.exp((-d / Math.sqrt(1 - d * d)) * Math.acos(d))];
})) as Record<Joint, number>;

/**
 * What a hit of strength 1 (the pistol) does, by part. The trunk turns about its lower end by the shot's own lever (how
 * far from that point it passes): `back` and `chest` rad per metre of it, `twist` about the upright, so a shot off the
 * middle turns the shoulders. The head follows late (`whip` of the trunk's turn, the other way at first), as do the arms.
 */
export const HIT = {
  trunk: { back: 0.42, chest: 0.36, twistBack: 0.8, twistChest: 1.7, whip: 0.7, arms: 0.9, hips: 0.022 },
  head: { snap: 0.5, chest: 0.13, back: 0.05, arms: 0.2 },
  belly: { fold: 0.24, hips: 0.045, sink: 0.028, head: 0.12, arms: 0.42 },
  arm: { fling: 0.95, trunk: 0.85 },
  leg: { knee: 0.55, sink: 0.065, tilt: 0.13, fold: 0.12, arms: 0.3 },
  /** The big one stands like a wall: this much of it */
  big: 0.3,
} as const;
/** How strong a hit is from the push its gun gives (world/zombies.ts PUSH: m/s, the pistol's 1.8). */
export const strengthOf = (push: number): number => Math.sqrt(Math.max(0.2, push) / 1.8);

type V3 = [number, number, number];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]);
  return l > 1e-6 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 0, 0];
};

/** How near the line p + t d comes to the piece a..b, and where along the line. */
function passes(p: V3, d: V3, a: V3, b: V3): [number, number] {
  const u: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const w: V3 = [a[0] - p[0], a[1] - p[1], a[2] - p[2]];
  const uu = u[0] * u[0] + u[1] * u[1] + u[2] * u[2], ud = u[0] * d[0] + u[1] * d[1] + u[2] * d[2];
  const uw = u[0] * w[0] + u[1] * w[1] + u[2] * w[2], dw = d[0] * w[0] + d[1] * w[1] + d[2] * w[2];
  const den = uu - ud * ud;
  const s = Math.max(0, Math.min(1, den > 1e-6 ? (ud * dw - uw) / den : 0));
  const t = dw + ud * s;
  return [Math.hypot(w[0] + u[0] * s - d[0] * t, w[1] + u[1] * s - d[1] * t, w[2] + u[2] * s - d[2] * t), t];
}

/**
 * Which part a shot met: `at` the joints as drawn (three numbers a bone), `p` where it entered the hit box and `d` its
 * way (unit). The box is wider than the body, so the limbs are told apart by the shot's line. `where`: what the box said.
 * `k`: the figure's size over a person's.
 */
export function partHit(s: Skeleton, at: ArrayLike<number>, p: V3, d: V3, where: 'head' | 'body' | 'legs', k = 1): Part {
  if (where === 'head') return 'head';
  const j = (b: number): V3 => [at[b * 3], at[b * 3 + 1], at[b * 3 + 2]];
  const parts: [Part, number, number, number][] = where === 'legs'
    ? [['legL', s.thigh[0], s.shin[0], 0.09], ['legR', s.thigh[1], s.shin[1], 0.09], ['legL', s.shin[0], s.foot[0], 0.07], ['legR', s.shin[1], s.foot[1], 0.07]]
    : [['chest', s.hips, s.neck, 0.16], ['armL', s.upper[0], s.lower[0], 0.06], ['armR', s.upper[1], s.lower[1], 0.06], ['armL', s.lower[0], s.hand[0], 0.05], ['armR', s.lower[1], s.hand[1], 0.05]];
  let best: Part = parts[0][0];
  let near = Infinity;
  for (const [part, a, b, r] of parts) {
    const [far, along] = passes(p, d, j(a), j(b));
    // Through it: what it meets first counts. Past everything: what it passes nearest.
    const score = far < r * k ? along - 10 : far - r * k;
    if (score < near) [near, best] = [score, part];
  }
  if (best !== 'chest') return best;
  return p[1] < j(s.spine)[1] + (j(s.chest)[1] - j(s.spine)[1]) * 0.6 ? 'belly' : 'chest';
}

/** A person's skeleton standing, 1.75 m tall: enough for a figure whose own bones are turned one by one (net/limp.ts Jolt). */
export const PERSON: { s: Skeleton; at: number[] } = (() => {
  const b: [string, number, number, number, number][] = [
    ['hips', -1, 0, 0.95, 0], ['spine', 0, 0, 1.05, 0], ['chest', 1, 0, 1.25, 0], ['neck', 2, 0, 1.48, 0], ['head', 3, 0, 1.56, 0.02],
    ['upperarml', 2, 0.19, 1.42, 0], ['lowerarml', 5, 0.22, 1.14, 0], ['handl', 6, 0.23, 0.9, 0.05], ['upperarmr', 2, -0.19, 1.42, 0], ['lowerarmr', 8, -0.22, 1.14, 0], ['handr', 9, -0.23, 0.9, 0.05],
    ['upperlegl', 0, 0.1, 0.9, 0], ['lowerlegl', 11, 0.1, 0.5, 0.02], ['footl', 12, 0.1, 0.09, 0], ['upperlegr', 0, -0.1, 0.9, 0], ['lowerlegr', 14, -0.1, 0.5, 0.02], ['footr', 15, -0.1, 0.09, 0],
  ];
  return { s: skeletonOf(b.map((q) => q[0]), b.map((q) => q[1]))!, at: b.flatMap((q) => [q[2], q[3], q[4]]) };
})();
/** The part of a person `p` is on: by its height (m, standing) and how far it is to the side. */
export function partAt(p: V3): Part {
  if (p[1] > 1.5) return 'head';
  if (p[1] < 0.85) return p[0] > 0 ? 'legL' : 'legR';
  if (Math.abs(p[0]) > 0.17) return p[0] > 0 ? 'armL' : 'armR';
  return p[1] < 1.15 ? 'belly' : 'chest';
}

/** One body's joints, pushed by what hits it and brought back by their springs. */
export class Flinch {
  private x = Object.fromEntries(JOINTS.map((j) => [j, [0, 0, 0]])) as unknown as Record<Joint, V3>;
  private v = Object.fromEntries(JOINTS.map((j) => [j, [0, 0, 0]])) as unknown as Record<Joint, V3>;

  /** A joint pushed so that it goes `turn` far from rest, never past what it may in all. */
  private kick(j: Joint, turn: V3, by = 1): void {
    const v = this.v[j];
    for (let i = 0; i < 3; i++) v[i] += turn[i] * by * KICK[j];
    const most = SPRING[j][2] * KICK[j];
    const l = Math.hypot(v[0], v[1], v[2]);
    if (l > most) for (let i = 0; i < 3; i++) v[i] *= most / l;
  }

  /** A shot at `p` going `d` (unit) met `part`, `strength` hard (the pistol 1); `at`: the joints as drawn; `k`: the figure's size over a person's. */
  hit(s: Skeleton, at: ArrayLike<number>, part: Part, p: V3, d: V3, strength: number, k = 1): void {
    const from = (b: number): V3 => [p[0] - at[b * 3], p[1] - at[b * 3 + 1], p[2] - at[b * 3 + 2]];
    const flat = unit([d[0], 0, d[2]]);
    const over = cross([0, 1, 0], flat); // the turn that takes the top along with the shot
    const left = part === 'armL' || part === 'legL';
    /** The trunk turned about its lower end by the shot's lever there; the head and the arms after it. */
    const trunk = (m: number) => {
      const r = from(s.spine);
      const t = cross([r[0] / k, Math.max(0.12, Math.min(0.5, r[1] / k)), r[2] / k], d);
      const H = HIT.trunk;
      const back: V3 = [t[0] * H.back, t[1] * H.twistBack, t[2] * H.back];
      const chest: V3 = [t[0] * H.chest, t[1] * H.twistChest, t[2] * H.chest];
      const all: V3 = [back[0] + chest[0], back[1] + chest[1], back[2] + chest[2]];
      this.kick('back', back, m);
      this.kick('chest', chest, m);
      this.kick('head', all, -H.whip * m);
      this.kick('armL', all, -H.arms * m);
      this.kick('armR', all, -H.arms * m);
      this.kick('hips', flat, H.hips * m);
    };
    if (part === 'head') {
      const H = HIT.head;
      const r = from(s.neck);
      const t = unit(cross([r[0], Math.max(0.1 * k, r[1]), r[2]], d));
      this.kick('head', t, H.snap * strength);
      this.kick('chest', t, H.chest * strength);
      this.kick('back', t, H.back * strength);
      for (const a of ['armL', 'armR'] as const) this.kick(a, t, -H.arms * strength);
    } else if (part === 'chest') trunk(strength);
    else if (part === 'belly') {
      // Folding over it: the shoulders come towards where it came from, the hips go with it.
      const H = HIT.belly;
      this.kick('back', over, -H.fold * strength);
      this.kick('head', over, -H.head * strength);
      this.kick('hips', flat, H.hips * k * strength);
      this.kick('sink', [H.sink * k, 0, 0], strength);
      for (const a of ['armL', 'armR'] as const) this.kick(a, over, H.arms * strength);
    } else if (part === 'armL' || part === 'armR') {
      const t = unit(cross(from(s.upper[left ? 0 : 1]), d));
      trunk(HIT.arm.trunk * strength);
      this.kick(part, t, HIT.arm.fling * strength);
    } else {
      // A leg gives: that knee, the hips down and over to that side, the back bent over it, the arms out.
      const H = HIT.leg;
      const side = left ? 1 : -1;
      this.kick(left ? 'kneeL' : 'kneeR', [H.knee, 0, 0], strength);
      this.kick('sink', [H.sink * k, 0, 0], strength);
      this.kick('back', [H.fold, 0, -side * H.tilt], strength);
      this.kick('head', [-H.fold * 0.7, 0, side * H.tilt * 0.7], strength);
      this.kick('armL', [-H.arms * 0.6, 0, H.arms], strength);
      this.kick('armR', [-H.arms * 0.6, 0, -H.arms], strength);
    }
  }

  /** A blast going `d` (away from it, unit) went by, `strength` hard: all of it at once. */
  blast(d: V3, strength: number, k = 1): void {
    const flat = unit([d[0], 0, d[2]]);
    const over = cross([0, 1, 0], flat);
    this.kick('back', over, 0.2 * strength);
    this.kick('chest', over, 0.16 * strength);
    this.kick('head', over, -0.2 * strength);
    this.kick('hips', flat, 0.05 * k * strength);
    this.kick('sink', [0.04 * k, 0, 0], strength);
    this.kick('armL', [over[0] * -0.6, 0, 0.6], strength);
    this.kick('armR', [over[0] * -0.6, 0, -0.6], strength);
  }

  step(dt: number): void {
    if (!(dt > 0)) return;
    for (const j of JOINTS) {
      const [w, d] = SPRING[j];
      const x = this.x[j], v = this.v[j];
      const a = w * d, wd = w * Math.sqrt(1 - d * d);
      const e = Math.exp(-a * dt), c = Math.cos(wd * dt), n = Math.sin(wd * dt) / wd;
      for (let i = 0; i < 3; i++) {
        const x0 = x[i], v0 = v[i];
        x[i] = e * (x0 * c + (v0 + a * x0) * n);
        v[i] = e * (v0 * c - (a * v0 + w * w * x0) * n);
      }
    }
  }

  /** Back as the clip has it (less than a fifth of a degree, half a millimetre): nothing to draw. */
  get still(): boolean {
    for (const j of JOINTS) {
      const x = this.x[j], v = this.v[j];
      const small = j === 'hips' || j === 'sink' ? 5e-4 : 3e-3;
      for (let i = 0; i < 3; i++) if (Math.abs(x[i]) > small || Math.abs(v[i]) > small * 10) return false;
    }
    return true;
  }

  /** How far a joint is turned now (a vector in the figure's own frame, rad), for a figure posed bone by bone; the hips' push along the ground and how far they are down (m); how far the knee on a side gives (rad). */
  turn(j: 'back' | 'chest' | 'head' | 'armL' | 'armR'): Readonly<V3> {
    return this.x[j];
  }
  get hips(): Readonly<V3> {
    return this.x.hips;
  }
  get sink(): number {
    return Math.max(0, this.x.sink[0]);
  }
  knee(left: boolean): number {
    return Math.max(0, this.x[left ? 'kneeL' : 'kneeR'][0]);
  }
  /** Nothing of it left. */
  clear(): void {
    for (const j of JOINTS) this.x[j].fill(0), this.v[j].fill(0);
  }

  /**
   * Each bone's move from where the clip has it, into `out` (three rows of four numbers a bone): turned about its joint
   * (`at`, as the clip has them), after its parent's.
   */
  moves(s: Skeleton, at: ArrayLike<number>, out: Float32Array): void {
    const X = this.x;
    const n = s.parent.length;
    const turn: (V3 | null)[] = new Array(n).fill(null);
    turn[s.spine] = X.back;
    turn[s.chest] = X.chest;
    turn[s.neck] = [X.head[0] * 0.45, X.head[1] * 0.45, X.head[2] * 0.45];
    turn[s.head] = [X.head[0] * 0.55, X.head[1] * 0.55, X.head[2] * 0.55];
    const sink = Math.max(0, X.sink[0]);
    [0, 1].forEach((i) => {
      const arm = i ? X.armR : X.armL;
      turn[s.upper[i]] = arm;
      turn[s.lower[i]] = [arm[0] * 0.45, arm[1] * 0.45, arm[2] * 0.45];
      // The legs: from hips lower and further on to feet that stay. Each half as long as from joint to joint.
      const j = (b: number, c: number) => at[b * 3 + c];
      const [T, S, F] = [s.thigh[i], s.shin[i], s.foot[i]];
      const long = Math.max(0.1, (Math.hypot(j(T, 0) - j(S, 0), j(T, 1) - j(S, 1), j(T, 2) - j(S, 2)) + Math.hypot(j(S, 0) - j(F, 0), j(S, 1) - j(F, 1), j(S, 2) - j(F, 2))) / 2);
      const a = Math.acos(Math.max(0.2, 1 - sink / (2 * long)));
      const lean: V3 = [X.hips[2] / (2 * long), 0, -X.hips[0] / (2 * long)];
      const knee = Math.max(0, (i ? X.kneeR : X.kneeL)[0]);
      turn[T] = [lean[0] - a, 0, lean[2]];
      turn[S] = [2 * a + knee, 0, 0];
      turn[F] = [-lean[0] - a - knee * 0.4, 0, -lean[2]];
    });
    for (let b = 0; b < n; b++) {
      const o = b * 12;
      const p = s.parent[b];
      if (p < 0) out.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0], o);
      else out.copyWithin(o, p * 12, p * 12 + 12);
      if (b === s.hips) {
        out[o + 3] += X.hips[0];
        out[o + 7] -= sink;
        out[o + 11] += X.hips[2];
      }
      const t = turn[b];
      const l = t ? Math.hypot(t[0], t[1], t[2]) : 0;
      if (!t || l < 1e-5) continue;
      // About the joint: x to j + R (x - j), then the parent's move.
      const [x, y, z] = [t[0] / l, t[1] / l, t[2] / l];
      const c = Math.cos(l), q = Math.sin(l), u = 1 - c;
      const R = [c + x * x * u, x * y * u - z * q, x * z * u + y * q, y * x * u + z * q, c + y * y * u, y * z * u - x * q, z * x * u - y * q, z * y * u + x * q, c + z * z * u];
      const J = [at[b * 3], at[b * 3 + 1], at[b * 3 + 2]];
      const m = [J[0] - R[0] * J[0] - R[1] * J[1] - R[2] * J[2], J[1] - R[3] * J[0] - R[4] * J[1] - R[5] * J[2], J[2] - R[6] * J[0] - R[7] * J[1] - R[8] * J[2]];
      for (let i = 0; i < 3; i++) {
        const r = o + i * 4;
        const a0 = out[r], a1 = out[r + 1], a2 = out[r + 2], a3 = out[r + 3];
        for (let h = 0; h < 3; h++) out[r + h] = a0 * R[h] + a1 * R[3 + h] + a2 * R[6 + h];
        out[r + 3] = a0 * m[0] + a1 * m[1] + a2 * m[2] + a3;
      }
    }
  }
}

/**
 * Where a hit glows for a moment, on the body as it stands at rest (so it moves with it), in one number for the shader:
 * 8 bits each of x and z (-1.2 to 1.2 m) and of the height (0 to 3.2 m).
 */
export function packSpot(x: number, y: number, z: number): number {
  const b = (v: number, lo: number, size: number) => Math.max(0, Math.min(255, Math.round(((v - lo) / size) * 255)));
  return b(x, -1.2, 2.4) + b(y, 0, 3.2) * 256 + b(z, -1.2, 2.4) * 65536;
}
/** The shader's side of packSpot: how much a point `p` of the body at rest is lit by the hit packed in `w`. */
export const SPOT_GLSL = /* glsl */ `
float zHitGlow(vec3 p, float w) {
  vec3 s = vec3(mod(w, 256.0), mod(floor(w / 256.0), 256.0), floor(w / 65536.0)) / 255.0 * vec3(2.4, 3.2, 2.4) - vec3(1.2, 0.0, 1.2);
  vec3 d = p - s;
  return exp(-dot(d, d) * 55.0);
}
`;
