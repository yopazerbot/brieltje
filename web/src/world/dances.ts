/**
 * Real people's movement for whoever dances in the Sparrenhof's party hall (tools/dances.py writes the file): dancing,
 * clapping along, getting up from a chair at table and sitting down on it. One file for every figure: a moment of it says
 * how far each bone is turned from someone standing straight with the arms down, and where the hips and the feet are.
 * `fit` lays that on a figure's own bones: the feet come where the dancer's came, at this one's size, with the soles on the
 * floor, the hips as high as bends the knees as much, and hands that meet each other or the head meet them here too.
 *
 * All in the figure's own frame: x to its left, y up, z ahead. Turns are x, y, z, w.
 */
export const DANCES_URL = '/models/dances.bin';

export interface DanceClip {
  name: string;
  /** Goes by the band's beats (`per` frames each), by claps, or by the clock (`rate` frames a second) */
  kind: 'beat' | 'clap' | 'time';
  at: number;
  n: number;
  /** The dancer's own leg, half their hips' width, and how far they reach from the middle of their place (m) */
  leg: number;
  wide: number;
  reach: number;
}

/** The bones of the file, then the legs' (worked out from the feet). */
export const BODY = [
  'Hips', 'Spine', 'Chest', 'Neck', 'Head', 'ClavicleL', 'ClavicleR', 'UpperArmL', 'UpperArmR', 'LowerArmL', 'LowerArmR', 'HandL', 'HandR',
  'FootL', 'FootR', 'ToeL', 'ToeR', 'UpperLegL', 'UpperLegR', 'LowerLegL', 'LowerLegR',
] as const;
/** The same bones by the names they have in your own figure and the other players' (player.glb). */
export const PLAYER: Record<(typeof BODY)[number], string> = {
  Hips: 'Body', Spine: 'Abdomen', Chest: 'Chest', Neck: 'Neck', Head: 'Head', ClavicleL: 'ShoulderL', ClavicleR: 'ShoulderR', UpperArmL: 'UpperArmL', UpperArmR: 'UpperArmR',
  LowerArmL: 'LowerArmL', LowerArmR: 'LowerArmR', HandL: 'WristL', HandR: 'WristR', FootL: 'FootL', FootR: 'FootR', ToeL: 'ToeL', ToeR: 'ToeR',
  UpperLegL: 'UpperLegL', UpperLegR: 'UpperLegR', LowerLegL: 'LowerLegL', LowerLegR: 'LowerLegR',
};
const TURNS = 17;
/** What `blend` keeps from one picture to the next */
export const KEPT = TURNS * 8;
const [HIPS, CHEST, HEAD, CLAV, UPPER, LOWER, HAND, FOOT, TOE, THIGH, SHIN] = [0, 2, 4, 5, 7, 9, 11, 13, 15, 17, 19];
const PARENT = [-1, 0, 1, 2, 3, 2, 2, 5, 6, 7, 8, 9, 10, 19, 20, 13, 14, 0, 0, 17, 18];
/** Each after the one it hangs from */
const ORDER = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 17, 18, 19, 20, 13, 14, 15, 16];
/** Left for right and right for left */
const OTHER = BODY.map((n) => BODY.indexOf((n.endsWith('L') ? `${n.slice(0, -1)}R` : n.endsWith('R') ? `${n.slice(0, -1)}L` : n) as (typeof BODY)[number]));

type F = Float32Array;

/** A moment of a clip. */
export class Moment {
  readonly turns = new Float32Array(TURNS * 4);
  /** The hips; the ankles (left, right; their y how high the sole is off the floor); which way the knees look; how far each leg is stretched */
  readonly hips = new Float32Array(3);
  readonly ankles = new Float32Array(6);
  readonly knees = new Float32Array(6);
  readonly long = new Float32Array(2);
  /** From the left hand to the right one; from the head to each */
  readonly gap = new Float32Array(3);
  readonly face = new Float32Array(6);
  leg = 1;
  wide = 0.1;

  copy(m: Moment): this {
    for (const k of ['turns', 'hips', 'ankles', 'knees', 'long', 'gap', 'face'] as const) this[k].set(m[k]);
    this.leg = m.leg;
    this.wide = m.wide;
    return this;
  }
}

/**
 * From `a` to `b`, `w` of the way, into `out` (may be either): from one dance into the next with the feet still on the floor.
 * `last` (`KEPT` long, all 0 as it begins): both as they were a picture ago, kept here. They go on meanwhile, and an arm
 * stays on the way round it set out on: where the two ways come to be equally long, the shorter one would throw it to its
 * other side.
 */
export function blend(a: Moment, b: Moment, w: number, out: Moment, last?: F): Moment {
  for (let j = 0; j < TURNS * 4; j += 4) {
    nlerp(a.turns, j, b.turns, j, w, out.turns, j, last ? same(last, j, a.turns, j, null) * same(last, TURNS * 4 + j, b.turns, j, a.turns) : 0);
  }
  const s = a.leg / b.leg; // both at the size of the first one
  for (const k of ['hips', 'ankles', 'gap', 'face'] as const) for (let i = 0; i < out[k].length; i++) out[k][i] = a[k][i] + (b[k][i] * s - a[k][i]) * w;
  for (const k of ['knees', 'long'] as const) for (let i = 0; i < out[k].length; i++) out[k][i] = a[k][i] + (b[k][i] - a[k][i]) * w;
  out.wide = a.wide + (b.wide * s - a.wide) * w;
  out.leg = a.leg;
  return out;
}

/** Whether turn `j` of `t` is written as it was kept at `o` of `last` (1), or with its other sign (-1), and kept so; the first time as `first` has it. */
function same(last: F, o: number, t: F, j: number, first: F | null): number {
  const [x, y, z, w] = [t[j], t[j + 1], t[j + 2], t[j + 3]];
  let dot = last[o] * x + last[o + 1] * y + last[o + 2] * z + last[o + 3] * w;
  if (!dot && first) dot = first[j] * x + first[j + 1] * y + first[j + 2] * z + first[j + 3] * w;
  const s = dot < 0 ? -1 : 1;
  (last[o] = x * s), (last[o + 1] = y * s), (last[o + 2] = z * s), (last[o + 3] = w * s);
  return s;
}

/** `m` with the arms and the hands of `hands` (somebody who claps) on its own body, `w` of the way. */
export function withHands(m: Moment, hands: Moment, w: number): Moment {
  const t = m.turns, h = hands.turns;
  // From their chest to this one.
  for (let i = 0; i < 3; i++) _q[i] = -h[CHEST * 4 + i];
  _q[3] = h[CHEST * 4 + 3];
  mul(t, CHEST * 4, _q, 0, _q, 4);
  for (const b of [UPPER, UPPER + 1, LOWER, LOWER + 1, HAND, HAND + 1]) {
    mul(_q, 4, h, b * 4, _q, 8);
    nlerp(t, b * 4, _q, 8, w, t, b * 4);
  }
  for (const b of [CLAV, CLAV + 1]) nlerp(t, b * 4, h, b * 4, w, t, b * 4); // (these go by the chest already)
  turn(_q, 4, hands.gap[0], hands.gap[1], hands.gap[2], _v, 0);
  for (let i = 0; i < 3; i++) m.gap[i] += ((_v[i] * m.leg) / hands.leg - m.gap[i]) * w;
  for (let i = 0; i < 6; i++) m.face[i] += ((i % 3 === 1 ? -0.6 : 0) - m.face[i]) * w; // away from the head
  return m;
}

/** A figure posed: each bone's turn from rest, and where its joint is. In BODY's order. */
export class Body {
  readonly turn = new Float32Array(BODY.length * 4);
  readonly at = new Float32Array(BODY.length * 3);
}

let loading: Promise<Dances> | null = null;

export class Dances {
  readonly per: number;
  readonly rate: number;
  readonly clap: number;
  readonly bar: number;
  readonly clips = new Map<string, DanceClip>();
  private readonly stride: number;
  private readonly data: DataView;

  constructor(file: ArrayBuffer) {
    const v = new DataView(file);
    if (v.byteLength < 8 || v.getUint32(0) !== 0x44414e53) throw new Error('dances: not that file');
    const n = v.getUint32(4, true);
    const head = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 8, n))) as { per: number; bar: number; rate: number; clap: number; stride: number; clips: DanceClip[] };
    ({ per: this.per, bar: this.bar, rate: this.rate, clap: this.clap, stride: this.stride } = head);
    for (const c of head.clips) this.clips.set(c.name, c);
    this.data = new DataView(file, 8 + n);
  }

  /** The file, fetched once for everybody. */
  static load(): Promise<Dances> {
    return (loading ??= fetch(DANCES_URL).then(async (r) => {
      if (!r.ok) throw new Error(`dances: ${r.status}`);
      return new Dances(await r.arrayBuffer());
    }).catch((e) => {
      loading = null; // no net just now: again the next time
      throw e;
    }));
  }

  clip(name: string): DanceClip {
    const c = this.clips.get(name);
    if (!c) throw new Error(`dances: no ${name}`);
    return c;
  }

  /** `f` frames into a clip, going round it, or with `once` staying in its first or last pose; `flip`: left for right. */
  sample(c: DanceClip, f: number, out: Moment, flip = false, once = false): Moment {
    let i: number, k: number, w: number;
    if (once) {
      const x = Math.max(0, Math.min(c.n - 1.0001, f));
      (i = Math.floor(x)), (k = i + 1), (w = x - i);
    } else {
      const x = ((f % c.n) + c.n) % c.n;
      (i = Math.floor(x) % c.n), (k = (i + 1) % c.n), (w = x - Math.floor(x));
    }
    const d = this.data, a = (c.at + i) * this.stride, b = (c.at + k) * this.stride;
    for (let j = 0; j < TURNS; j++) {
      unpack(d.getUint32(a + j * 4, true), _q, 0);
      unpack(d.getUint32(b + j * 4, true), _q, 4);
      nlerp(_q, 0, _q, 4, w, out.turns, (flip ? OTHER[j] : j) * 4);
    }
    let o = TURNS * 4;
    const m = (at: number) => (d.getInt16(a + at, true) * (1 - w) + d.getInt16(b + at, true) * w) / 10000;
    for (let j = 0; j < 3; j++) out.hips[j] = m(o + j * 2);
    o += 6;
    for (let j = 0; j < 6; j++) out.ankles[j] = m(o + j * 2);
    o += 12;
    for (let j = 0; j < 6; j++) out.knees[j] = (d.getInt8(a + o + j) * (1 - w) + d.getInt8(b + o + j) * w) / 127;
    o += 6;
    for (let j = 0; j < 2; j++) out.long[j] = (d.getUint8(a + o + j) * (1 - w) + d.getUint8(b + o + j) * w) / 255;
    o += 2;
    for (let j = 0; j < 3; j++) out.gap[j] = m(o + j * 2);
    o += 6;
    for (let j = 0; j < 6; j++) out.face[j] = m(o + j * 2);
    out.leg = c.leg;
    out.wide = c.wide;
    if (flip) {
      const t = out.turns;
      for (let j = 0; j < TURNS; j++) (t[j * 4 + 1] = -t[j * 4 + 1]), (t[j * 4 + 2] = -t[j * 4 + 2]);
      out.hips[0] = -out.hips[0];
      for (const v of [out.ankles, out.knees, out.face]) {
        for (let j = 0; j < 3; j++) [v[j], v[j + 3]] = [v[j + 3], v[j]];
        (v[0] = -v[0]), (v[3] = -v[3]);
      }
      (out.gap[1] = -out.gap[1]), (out.gap[2] = -out.gap[2]);
      [out.long[0], out.long[1]] = [out.long[1], out.long[0]];
    }
    return out;
  }
}

/** A figure's own bones: where its joints are at rest, and what follows from that. */
export class Rig {
  /** The hip, the knee and the ankle apart (m), and half the hips' width */
  readonly leg: number;
  readonly hip: number;
  /** From how a limb lies at rest to straight down, or a foot to straight ahead */
  readonly lead = new Float32Array(TURNS * 4);
  /** Four points under each foot, from its ankle: the heel and either side of the ball (they turn with the foot), and the tip from the ball (with the toes) */
  readonly soles: F;
  private readonly thigh: number;
  private readonly shin: number;
  /** How much higher its hips go than a dancer's, by clip (`stands`) */
  private readonly high = new Map<string, number>();

  /** `rest`: BODY's joints at rest, x y z each; `tall`: its height (m); `tips`: where its hands go on to, when known. */
  constructor(readonly rest: F, tall: number, tips?: F) {
    const p = (b: number, i: number) => rest[b * 3 + i];
    const far = (a: number, b: number) => Math.hypot(p(a, 0) - p(b, 0), p(a, 1) - p(b, 1), p(a, 2) - p(b, 2));
    this.thigh = far(THIGH, SHIN);
    this.shin = far(SHIN, FOOT);
    this.leg = this.thigh + this.shin;
    this.hip = Math.abs(p(THIGH, 0) - p(THIGH + 1, 0)) / 2;
    for (let b = 0; b < TURNS; b++) this.lead[b * 4 + 3] = 1;
    const g = tall / 1.79;
    this.soles = new Float32Array(24);
    for (let s = 0; s < 2; s++) {
      for (const [b, to] of [[UPPER, LOWER], [LOWER, HAND]]) {
        const [x, y, z] = [0, 1, 2].map((i) => p(to + s, i) - p(b + s, i));
        arc(x, y, z, 0, -1, 0, this.lead, (b + s) * 4);
      }
      if (tips) arc(tips[s * 3] - p(HAND + s, 0), tips[s * 3 + 1] - p(HAND + s, 1), tips[s * 3 + 2] - p(HAND + s, 2), 0, -1, 0, this.lead, (HAND + s) * 4);
      else this.lead.copyWithin((HAND + s) * 4, (LOWER + s) * 4, (LOWER + s) * 4 + 4);
      const [ax, ay, az] = [0, 1, 2].map((i) => p(FOOT + s, i));
      const [bx, by, bz] = [0, 1, 2].map((i) => p(TOE + s, i));
      const out = -Math.atan2(bx - ax, bz - az) / 2; // the toes' own turn out, taken out
      for (const b of [FOOT, TOE]) (this.lead[(b + s) * 4 + 1] = Math.sin(out)), (this.lead[(b + s) * 4 + 3] = Math.cos(out));
      this.soles.set([0, -ay, -0.055 * g, bx - ax - 0.035 * g, -ay, bz - az, bx - ax + 0.035 * g, -ay, bz - az, 0, -by, 0.065 * g], s * 12);
    }
  }

  /** How far the lowest point of a foot turned as `t` has it is under its ankle. */
  private sole(t: F, s: number): number {
    const o = this.soles, i = s * 12, f = (FOOT + s) * 4, k = (TOE + s) * 4, r = this.rest;
    let low = 0;
    for (let j = 0; j < 9; j += 3) low = Math.min(low, up(t, f, o[i + j], o[i + j + 1], o[i + j + 2]));
    const a = (FOOT + s) * 3, b = (TOE + s) * 3;
    return Math.min(low, up(t, f, r[b] - r[a], r[b + 1] - r[a + 1], r[b + 2] - r[a + 2]) + up(t, k, o[i + 9], o[i + 10], o[i + 11]));
  }

  /** Where the ankles go for this moment, the feet turned as in `t`. */
  private feet(m: Moment, t: F, out: F): void {
    const s = this.leg / m.leg;
    for (let k = 0; k < 2; k++) {
      out[k * 3] = m.ankles[k * 3] * s + (k ? -1 : 1) * (this.hip - m.wide * s);
      out[k * 3 + 1] = m.ankles[k * 3 + 1] * s - this.sole(t, k);
      out[k * 3 + 2] = m.ankles[k * 3 + 2] * s;
    }
  }

  /** How far the hips are lifted over a clip's own, at this figure's size: the straighter leg bends as the dancer's did, most of the time. */
  stands(d: Dances, c: DanceClip): number {
    const had = this.high.get(c.name);
    if (had !== undefined) return had;
    const s = this.leg / c.leg, r = this.rest, need: number[] = [];
    let most = Infinity;
    const step = Math.max(1, Math.floor(c.n / 60));
    for (let f = 0; f < c.n; f += step) {
      const m = d.sample(c, f, _m), t = _b.turn;
      for (const b of [HIPS, FOOT, FOOT + 1, TOE, TOE + 1]) mul(m.turns, b * 4, this.lead, b * 4, t, b * 4);
      this.feet(m, t, _feet);
      const own = [Infinity, Infinity];
      for (let k = 0; k < 2; k++) {
        const j = (THIGH + k) * 3;
        turn(t, 0, r[j] - r[0], r[j + 1] - r[1], r[j + 2] - r[2], _v, 0);
        const [x, y, z] = [r[0] + m.hips[0] * s + _v[0], r[1] + m.hips[1] * s + _v[1], r[2] + m.hips[2] * s + _v[2]];
        const flat = (_feet[k * 3] - x) ** 2 + (_feet[k * 3 + 2] - z) ** 2;
        [Math.min(0.992, m.long[k]), 0.994].forEach((l, i) => {
          own[i] = Math.min(own[i], _feet[k * 3 + 1] + Math.sqrt(Math.max(0, (l * this.leg) ** 2 - flat)) - y);
        });
      }
      need.push(own[0]);
      most = Math.min(most, own[1]);
    }
    need.sort((a, b) => a - b);
    const high = Math.min(need[need.length >> 1], most);
    this.high.set(c.name, high);
    return high;
  }

  /** This figure in that moment of a clip. `high`: how far its hips are lifted over it (`stands`). */
  fit(m: Moment, high: number, out: Body): Body {
    const { turn: t, at } = out, r = this.rest, s = this.leg / m.leg;
    for (let b = 0; b < TURNS; b++) if (b !== CLAV && b !== CLAV + 1) mul(m.turns, b * 4, this.lead, b * 4, t, b * 4);
    for (let k = 0; k < 2; k++) mul(t, CHEST * 4, m.turns, (CLAV + k) * 4, t, (CLAV + k) * 4);
    at[0] = r[0] + m.hips[0] * s;
    at[1] = r[1] + m.hips[1] * s + high;
    at[2] = r[2] + m.hips[2] * s;
    this.feet(m, t, _feet);
    for (let k = 0; k < 2; k++) this.stride(t, at, k, _feet[k * 3], _feet[k * 3 + 1], _feet[k * 3 + 2], m.knees[k * 3], m.knees[k * 3 + 1], m.knees[k * 3 + 2]);
    this.joints(out);
    // Hands that meet: each other as near as they did, or as near the head.
    const g = m.gap, near = soft((0.44 - Math.hypot(g[0], g[1], g[2])) / 0.2);
    for (let k = 0; k < 2; k++) {
      const h = (HAND + k) * 3, f = k * 3;
      const face = soft((0.42 - Math.hypot(m.face[f], m.face[f + 1], m.face[f + 2])) / 0.16);
      for (let i = 0; i < 3; i++) _hand[f + i] = at[h + i] + (at[HEAD * 3 + i] + m.face[f + i] * s - at[h + i]) * face;
    }
    for (let i = 0; i < 3; i++) {
      const e = ((g[i] * s - (_hand[3 + i] - _hand[i])) * near) / 2;
      (_hand[i] -= e), (_hand[3 + i] += e);
    }
    for (let k = 0; k < 2; k++) this.arm(out, k, _hand[k * 3], _hand[k * 3 + 1], _hand[k * 3 + 2]);
    return out;
  }

  /** The joints' places from the hips' and the turns. */
  joints({ turn: t, at }: Body): void {
    const r = this.rest;
    for (const b of ORDER) {
      const p = PARENT[b], i = b * 3, j = p * 3;
      turn(t, p * 4, r[i] - r[j], r[i + 1] - r[j + 1], r[i + 2] - r[j + 2], _v, 0);
      (at[i] = at[j] + _v[0]), (at[i + 1] = at[j + 1] + _v[1]), (at[i + 2] = at[j + 2] + _v[2]);
    }
  }

  /** All of it `yaw` further to its left, with what was at (x, z) at its middle now. */
  place(b: Body, yaw: number, x: number, z: number): Body {
    const [s, c] = [Math.sin(yaw / 2), Math.cos(yaw / 2)];
    (_q[0] = 0), (_q[1] = s), (_q[2] = 0), (_q[3] = c);
    for (let k = 0; k < BODY.length; k++) {
      mul(_q, 0, b.turn, k * 4, b.turn, k * 4);
      turn(_q, 0, b.at[k * 3] - x, b.at[k * 3 + 1], b.at[k * 3 + 2] - z, b.at, k * 3);
    }
    return b;
  }

  /** One leg to its foot: the ankle at (x, y, z), the knee towards `k`. */
  private stride(t: F, at: F, side: number, x: number, y: number, z: number, kx: number, ky: number, kz: number): void {
    const r = this.rest, u = (THIGH + side) * 3, l = (SHIN + side) * 3, f = (FOOT + side) * 3;
    turn(t, 0, r[u] - r[0], r[u + 1] - r[1], r[u + 2] - r[2], _v, 0);
    const [hx, hy, hz] = [at[0] + _v[0], at[1] + _v[1], at[2] + _v[2]];
    let [dx, dy, dz] = [x - hx, y - hy, z - hz];
    const long = Math.hypot(dx, dy, dz) || 1e-6;
    (dx /= long), (dy /= long), (dz /= long);
    const d = Math.min(long, this.leg * 0.9995);
    const dot = kx * dx + ky * dy + kz * dz;
    let [px, py, pz] = [kx - dx * dot, ky - dy * dot, kz - dz * dot];
    const pl = Math.hypot(px, py, pz) || 1e-6;
    (px /= pl), (py /= pl), (pz /= pl);
    const a = this.thigh, b = this.shin, cos = Math.max(-1, Math.min(1, (a * a + d * d - b * b) / (2 * a * d))), sin = Math.sqrt(1 - cos * cos);
    const [ux, uy, uz] = [dx * cos + px * sin, dy * cos + py * sin, dz * cos + pz * sin];
    lay(r[l] - r[u], r[l + 1] - r[u + 1], r[l + 2] - r[u + 2], ux, uy, uz, kx, ky, kz, t, (THIGH + side) * 4);
    lay(r[f] - r[l], r[f + 1] - r[l + 1], r[f + 2] - r[l + 2], dx * d - ux * a, dy * d - uy * a, dz * d - uz * a, kx, ky, kz, t, (SHIN + side) * 4);
  }

  /** An arm's hand to (x, y, z) in the figure's own frame, the elbow staying on its side; the hand's own turn stays. `side`: 0 left, 1 right. */
  arm(b: Body, side: number, x: number, y: number, z: number): void {
    const { turn: t, at } = b, u = (UPPER + side) * 3, l = (LOWER + side) * 3, h = (HAND + side) * 3;
    if (Math.abs(x - at[h]) + Math.abs(y - at[h + 1]) + Math.abs(z - at[h + 2]) < 0.002) return;
    const [ax, ay, az] = [at[l] - at[u], at[l + 1] - at[u + 1], at[l + 2] - at[u + 2]];
    const [bx, by, bz] = [at[h] - at[l], at[h + 1] - at[l + 1], at[h + 2] - at[l + 2]];
    const la = Math.hypot(ax, ay, az), lb = Math.hypot(bx, by, bz);
    let [dx, dy, dz] = [x - at[u], y - at[u + 1], z - at[u + 2]];
    const long = Math.hypot(dx, dy, dz) || 1e-6;
    (dx /= long), (dy /= long), (dz /= long);
    const d = Math.max(Math.abs(la - lb) + 0.001, Math.min(long, (la + lb) * 0.998));
    // The elbow's side of the line from the shoulder to the hand as they had it, turned along with that line.
    let [qx, qy, qz] = [ax + bx, ay + by, az + bz];
    const ql = Math.hypot(qx, qy, qz) || 1e-6;
    (qx /= ql), (qy /= ql), (qz /= ql);
    const dot = ax * qx + ay * qy + az * qz;
    arc(qx, qy, qz, dx, dy, dz, _q, 0);
    turn(_q, 0, ax - qx * dot, ay - qy * dot, az - qz * dot, _v, 0);
    const pl = Math.hypot(_v[0], _v[1], _v[2]) || 1e-6, [px, py, pz] = [_v[0] / pl, _v[1] / pl, _v[2] / pl];
    const cos = Math.max(-1, Math.min(1, (la * la + d * d - lb * lb) / (2 * la * d))), sin = Math.sqrt(1 - cos * cos);
    const [ex, ey, ez] = [(dx * cos + px * sin) * la, (dy * cos + py * sin) * la, (dz * cos + pz * sin) * la];
    arc(ax, ay, az, ex, ey, ez, _q, 0);
    mul(_q, 0, t, (UPPER + side) * 4, t, (UPPER + side) * 4);
    arc(bx, by, bz, dx * d - ex, dy * d - ey, dz * d - ez, _q, 0);
    mul(_q, 0, t, (LOWER + side) * 4, t, (LOWER + side) * 4);
    (at[l] = at[u] + ex), (at[l + 1] = at[u + 1] + ey), (at[l + 2] = at[u + 2] + ez);
    (at[h] = at[u] + dx * d), (at[h + 1] = at[u + 1] + dy * d), (at[h + 2] = at[u + 2] + dz * d);
  }
}

// ---- Turns and vectors in flat arrays: nothing is made anew per frame.

const _q = new Float32Array(12);
const _v = new Float32Array(3);
const _feet = new Float32Array(6);
const _hand = new Float32Array(6);
const _m = new Moment();
const _b = new Body();
const HALF = Math.SQRT2 / 1023;

export const soft = (x: number): number => {
  const k = Math.max(0, Math.min(1, x));
  return k * k * (3 - 2 * k);
};

/** A turn out of 32 bits (tools/dances.py packed: w, x, y, z without the largest). */
function unpack(v: number, out: F, o: number): void {
  const big = v >>> 30, a = ((v >>> 20) & 1023) * HALF - Math.SQRT1_2, b = ((v >>> 10) & 1023) * HALF - Math.SQRT1_2, c = (v & 1023) * HALF - Math.SQRT1_2;
  const d = Math.sqrt(Math.max(0, 1 - a * a - b * b - c * c));
  if (big === 0) (out[o + 3] = d), (out[o] = a), (out[o + 1] = b), (out[o + 2] = c);
  else if (big === 1) (out[o + 3] = a), (out[o] = d), (out[o + 1] = b), (out[o + 2] = c);
  else if (big === 2) (out[o + 3] = a), (out[o] = b), (out[o + 1] = d), (out[o + 2] = c);
  else (out[o + 3] = a), (out[o] = b), (out[o + 1] = c), (out[o + 2] = d);
}

/** `a` after `b`. */
export function mul(a: F, i: number, b: F, j: number, out: F, o: number): void {
  const [x, y, z, w, p, q, r, s] = [a[i], a[i + 1], a[i + 2], a[i + 3], b[j], b[j + 1], b[j + 2], b[j + 3]];
  out[o] = w * p + x * s + y * r - z * q;
  out[o + 1] = w * q + y * s + z * p - x * r;
  out[o + 2] = w * r + z * s + x * q - y * p;
  out[o + 3] = w * s - x * p - y * q - z * r;
}

/** From one turn to another, the shorter way round; `way`: not 0, then as they are (+) or the other way (-). */
export function nlerp(a: F, i: number, b: F, j: number, w: number, out: F, o: number, way = 0): void {
  const k = (way || a[i] * b[j] + a[i + 1] * b[j + 1] + a[i + 2] * b[j + 2] + a[i + 3] * b[j + 3]) < 0 ? -w : w, l = 1 - w;
  const [x, y, z, s] = [a[i] * l + b[j] * k, a[i + 1] * l + b[j + 1] * k, a[i + 2] * l + b[j + 2] * k, a[i + 3] * l + b[j + 3] * k];
  const n = Math.sqrt(x * x + y * y + z * z + s * s) || 1;
  (out[o] = x / n), (out[o + 1] = y / n), (out[o + 2] = z / n), (out[o + 3] = s / n);
}

/** (x, y, z) turned by `q`. */
export function turn(q: F, i: number, x: number, y: number, z: number, out: F, o: number): void {
  const [a, b, c, w] = [q[i], q[i + 1], q[i + 2], q[i + 3]];
  const [tx, ty, tz] = [2 * (b * z - c * y), 2 * (c * x - a * z), 2 * (a * y - b * x)];
  out[o] = x + w * tx + b * tz - c * ty;
  out[o + 1] = y + w * ty + c * tx - a * tz;
  out[o + 2] = z + w * tz + a * ty - b * tx;
}

/** Only how high (x, y, z) comes, turned by `q`. */
function up(q: F, i: number, x: number, y: number, z: number): number {
  const [a, b, c, w] = [q[i], q[i + 1], q[i + 2], q[i + 3]];
  return y + w * 2 * (c * x - a * z) + c * 2 * (b * z - c * y) - a * 2 * (a * y - b * x);
}

/** The shortest turn that takes direction (x, y, z) to (p, q, r). */
function arc(x: number, y: number, z: number, p: number, q: number, r: number, out: F, o: number): void {
  const n = Math.hypot(x, y, z) * Math.hypot(p, q, r) || 1;
  let [a, b, c, w] = [y * r - z * q, z * p - x * r, x * q - y * p, n + x * p + y * q + z * r];
  if (w < 1e-6 * n) [a, b, c, w] = Math.abs(x) > Math.abs(z) ? [-y, x, 0, 0] : [0, -z, y, 0]; // right round
  const l = Math.hypot(a, b, c, w) || 1;
  (out[o] = a / l), (out[o + 1] = b / l), (out[o + 2] = c / l), (out[o + 3] = w / l);
}

const _x = new Float32Array(9), _y = new Float32Array(9);
/** Columns: a direction, `k` made square to it, and what is square to both. */
function basis(x: number, y: number, z: number, kx: number, ky: number, kz: number, out: F): F {
  const l = Math.hypot(x, y, z) || 1e-6;
  (x /= l), (y /= l), (z /= l);
  const d = kx * x + ky * y + kz * z;
  (kx -= x * d), (ky -= y * d), (kz -= z * d);
  const n = Math.hypot(kx, ky, kz) || 1e-6;
  (kx /= n), (ky /= n), (kz /= n);
  out[0] = x, out[1] = y, out[2] = z, out[3] = kx, out[4] = ky, out[5] = kz;
  out[6] = y * kz - z * ky, out[7] = z * kx - x * kz, out[8] = x * ky - y * kx;
  return out;
}

/** The turn that takes a leg's bone, (x, y, z) at rest with its knee ahead, along (p, q, r) with its knee towards `k`. */
function lay(x: number, y: number, z: number, p: number, q: number, r: number, kx: number, ky: number, kz: number, out: F, o: number): void {
  const a = basis(x, y, z, 0, 0, 1, _x), b = basis(p, q, r, kx, ky, kz, _y);
  const m = (i: number, j: number) => b[i] * a[j] + b[3 + i] * a[3 + j] + b[6 + i] * a[6 + j];
  matrixTurn(m(0, 0), m(0, 1), m(0, 2), m(1, 0), m(1, 1), m(1, 2), m(2, 0), m(2, 1), m(2, 2), out, o);
}

/** A turn from the rows of its matrix. */
export function matrixTurn(a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, out: F, o: number): void {
  const t = a + e + i;
  let x: number, y: number, z: number, w: number;
  if (t > 0) (w = 1 + t), (x = h - f), (y = c - g), (z = d - b);
  else if (a > e && a > i) (x = 1 + a - e - i), (w = h - f), (y = b + d), (z = c + g);
  else if (e > i) (y = 1 + e - a - i), (w = c - g), (x = b + d), (z = f + h);
  else (z = 1 + i - a - e), (w = d - b), (x = c + g), (y = f + h);
  const n = Math.hypot(x, y, z, w) || 1;
  (out[o] = x / n), (out[o + 1] = y / n), (out[o + 2] = z / n), (out[o + 3] = w / n);
}
