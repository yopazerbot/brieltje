import * as THREE from 'three';
import { roundsIn, stopsIn } from '../footMove';
import { keptFile } from '../world/keptFile';
import { asTurn, fromTurn } from './inertia';

/**
 * How real people turn round, set off and stop at a run (Yoshi, 28 Dec 2026: "charachter movement still needs a serious
 * imporvement"). Measured on recordings of three people, for the same change of speed they lean two to four times as far
 * over their feet as our figures did: turning round they brake with a foot far ahead, go down on both legs, their arms
 * out, and push off low the other way. So the whole body plays what a person did, for as long as that lasts.
 *
 * The game keeps its own speeds and ways. Big games lay a recording over those by the way covered ("distance matching"): it
 * is in at the frame where that person had as far to go to where they turned, and goes as fast as it takes to be there with
 * the player. Its feet stand where that person's stood, seen from that same point, so a foot on the ground stays where it is;
 * one in the air goes from where it was drawn to where theirs came down. net/swat.ts lays the pose over the strides' (`w` of
 * it) and bends the legs to these feet.
 *
 * tools/moves.py makes the file: a few recordings, on the man's and the woman's bones, and each of them mirrored. Medium
 * and up fetch it; without it the figures do as before (net/pivot.ts). No page: tested in Node (moves.test.mjs).
 */
export const MOVES_URL = '/models/moves.bin';

export const MOVE = {
  /** The body is in it after this long (s), out of it after this long, and broken off after that: no harder than that asks */
  in: 0.2, out: 0.26, breaks: 0.28,
  /** A recording goes at least and at most this many times as fast as it was made; that changes by at most this much a second */
  rate: [0.6, 2.2], eases: 14,
  /** Past the turn: how fast (1/s) it catches up with the way covered */
  follow: 6,
  /** Broken off: wanting to go more than this off its way (the cosine), going this much (m/s) another way than it goes, or this much faster the old way again */
  off: 0.8, astray: 1.2, again: 0.8,
  /**
   * They turn round: going at least this fast (m/s) and wanting to go squarely back (the cosine). You yourself from a little
   * less on: a jog with the heaviest gun is 1.96, and you brake in the very picture in which you ask for it (a walk is 1.4)
   */
  from: 1.7, yours: 1.5, square: -0.88,
  /** Faster than this (m/s) none of these people ran, and none of it plays: alone, a guest may set a walking speed of nearly three times the usual one, and the pace goes with it */
  most: 4.2,
  /** They set off at a run: going between so and so fast (m/s), and wanting to go faster than a walk; not coming on after this long (s) at less than the first of these, something is in the way */
  sets: [0.05, 0.7], runs: 1.7, stuck: 0.15,
  /** None of it within this far (m) of a flight of stairs: there the strides look for the treads (net/stairs.ts) */
  stairs: 1,
  /**
   * Another player is drawn a moment behind what is known of them: they set off at a run when, this long (s) at most
   * after they stood, they are drawn at less than this and go faster than it a moment on (a walk, 1.4 m/s, never seems to go
   * over 1.6: places come in whole centimetres, times in whole milliseconds); they turn round when they lose this much, no
   * more than this share of it aside, and face this much (rad) another way; and once they go, losing this much they stop
   */
  under: 0.3, seen: 1.65, loses: 0.4, aside: 0.25, faces: 0.25, slows: 0.5,
  /** Facing another way as it begins, they come round this fast (rad/s, on average); a foot on the ground turns with them on its ball, but for this much (rad) */
  turns: 9, twist: 0.7,
  /** A step takes at least this long (s), and for one of a metre this long; the foot flat on the ground as one begins stays there this long, with this much left for its step; the point they turn on comes to where it looks to be by this much a second, and at most this fast (m/s) */
  step: 0.1, metre: 0.21, stays: 0.1, leaves: 0.22, comes: 14, drifts: 2.5,
  /** On its way a foot goes this much higher than straight there: for one of a metre, and at most (m); and half way this far over the ground at least (m) */
  arch: [0.14, 0.06], skims: 0.02,
  /** On the ground as one begins, a foot stays there while that person's stands no further off (m); else it steps, a leg would not get to it */
  reaches: 0.7,
  /** Down in less than this (s), a foot is as good as on the ground as one is over; and broken off, one that stands stays there until no more than this much of the body is in it */
  soon: 0.05, keeps: 0.85,
} as const;

export interface Move {
  name: string;
  kind: 'round' | 'start' | 'stop';
  /** The figure it is made for (0 the man, 1 the woman) */
  body: number;
  /** The first of its frames in the file, and how many there are */
  at: number;
  n: number;
  /** The frame in which they turn (or set off; coming to a stand, have both feet down), and the one from which the strides may take over again */
  still: number;
  out: number;
  /** The foot it turns on: -1 the left, 1 the right */
  foot: number;
  /** How fast they went (m/s) */
  pace: number;
  /** When each foot, the left and the right, is on the ground: its first and its last frame */
  feet: [number, number][][];
}

/** A moment of one: each bone's own turn (x, y, z, w), where the pelvis and both feet are from the point on the ground under the middle of the body's way (m). */
export class Taken {
  readonly q: Float32Array;
  readonly p = new Float32Array(9);

  constructor(bones: number) {
    this.q = new Float32Array(bones * 4);
  }
}

const R = Math.SQRT2 / 32767;

export class Moves {
  readonly list: Move[];
  readonly bones: string[];
  readonly rate: number;
  private readonly row: number;
  private readonly d: Int16Array;

  constructor(file: ArrayBuffer) {
    const v = new DataView(file);
    if (v.byteLength < 8 || v.getUint32(0) !== 0x4d4f5645) throw new Error('moves: not that file');
    const n = v.getUint32(4, true);
    const head = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 8, n))) as { rate: number; row: number; bones: string[]; moves: Move[] };
    ({ rate: this.rate, row: this.row, bones: this.bones, moves: this.list } = head);
    this.d = new Int16Array(file, 8 + n);
    if (!this.list.length || this.list.some((m) => this.d.length < (m.at + m.n) * this.row)) throw new Error('moves: cut short');
  }

  /** The turns' numbers end here; then the places, and the way they face, the way covered, and where that was. */
  private get tail(): number {
    return this.bones.length * 3;
  }

  private value(m: Move, f: number, of: number): number {
    const x = Math.max(0, Math.min(m.n - 1, f)), i = Math.min(m.n - 2, Math.floor(x)), w = x - i, o = (m.at + i) * this.row + this.tail + of;
    return (this.d[o] * (1 - w) + this.d[o + this.row] * w) / 4096;
  }
  yaw(m: Move, f: number): number {
    return this.value(m, f, 9);
  }
  way(m: Move, f: number): number {
    return this.value(m, f, 10);
  }
  /** Into `out`: where they are (to the left of the way they go in the end, and along it), from the point where they turn (m). */
  place(m: Move, f: number, out: Float64Array | number[]): void {
    (out[0] = this.value(m, f, 11)), (out[1] = this.value(m, f, 12));
  }
  /** Into `out`: the ankle of foot `i` (0 the left, 1 the right) from that same point: to the left, up, along (m); and into `q` how that foot is turned, in the same axes. */
  foot(m: Move, f: number, i: number, out: Float64Array | number[], q?: THREE.Quaternion): void {
    const x = Math.max(0, Math.min(m.n - 1, f)), k = Math.min(m.n - 2, Math.floor(x)), w = x - k, a = (m.at + k) * this.row + this.tail + 3 + i * 3, b = a + this.row, { d } = this;
    const u = (d[a] * (1 - w) + d[b] * w) / 8192, v = (d[a + 2] * (1 - w) + d[b + 2] * w) / 8192, turn = this.yaw(m, x), s = Math.sin(turn), c = Math.cos(turn);
    out[0] = u * c + v * s + this.value(m, x, 11);
    out[1] = (d[a + 1] * (1 - w) + d[b + 1] * w) / 8192;
    out[2] = v * c - u * s + this.value(m, x, 12);
    if (!q) return;
    this.turn(m, x, this.bones.indexOf(i ? 'FootR' : 'FootL'), _q);
    q.set(0, Math.sin(turn / 2), 0, Math.cos(turn / 2)).multiply(_q);
  }
  /** How bone `j` is turned itself. */
  turn(m: Move, f: number, j: number, out: THREE.Quaternion): void {
    const x = Math.max(0, Math.min(m.n - 1, f)), k = Math.min(m.n - 2, Math.floor(x)), a = (m.at + k) * this.row + j * 3;
    unpack(this.d, a, _a);
    unpack(this.d, a + this.row, _b);
    const w = x - k, s = _a[0] * _b[0] + _a[1] * _b[1] + _a[2] * _b[2] + _a[3] * _b[3] < 0 ? -w : w;
    out.set(_a[0] * (1 - w) + _b[0] * s, _a[1] * (1 - w) + _b[1] * s, _a[2] * (1 - w) + _b[2] * s, _a[3] * (1 - w) + _b[3] * s).normalize();
  }

  /** The frame in which they had come this far (m; under 0: before they turned). The way covered only grows. */
  frame(m: Move, way: number): number {
    let a = 0, b = m.n - 1;
    if (way <= this.way(m, a)) return a;
    if (way >= this.way(m, b)) return b;
    while (b - a > 1) {
      const c = (a + b) >> 1;
      if (this.way(m, c) <= way) a = c;
      else b = c;
    }
    const from = this.way(m, a), to = this.way(m, b);
    return a + (to > from ? (way - from) / (to - from) : 0);
  }

  /** How fast they went in that frame (m/s), and the first frame in which they went this fast. */
  fast(m: Move, f: number): number {
    const x = Math.max(1, Math.min(m.n - 2, f));
    return ((this.way(m, x + 1) - this.way(m, x - 1)) * this.rate) / 2;
  }
  goes(m: Move, speed: number): number {
    for (let f = m.still; f < m.n - 1; f++) if (this.fast(m, f) >= speed) return f;
    return m.still;
  }

  sample(m: Move, f: number, out: Taken): Taken {
    const x = Math.max(0, Math.min(m.n - 1, f)), i = Math.min(m.n - 2, Math.floor(x)), w = x - i;
    const a = (m.at + i) * this.row, b = a + this.row, { d } = this, { q, p } = out, n = this.bones.length;
    for (let j = 0; j < n; j++) {
      unpack(d, a + j * 3, _a);
      unpack(d, b + j * 3, _b);
      const s = _a[0] * _b[0] + _a[1] * _b[1] + _a[2] * _b[2] + _a[3] * _b[3] < 0 ? -w : w;
      let l = 0;
      for (let k = 0; k < 4; k++) (q[j * 4 + k] = _a[k] * (1 - w) + _b[k] * s), (l += q[j * 4 + k] ** 2);
      l = 1 / Math.sqrt(l);
      for (let k = 0; k < 4; k++) q[j * 4 + k] *= l;
    }
    for (let k = 0; k < 9; k++) p[k] = (d[a + n * 3 + k] * (1 - w) + d[b + n * 3 + k] * w) / 8192;
    return out;
  }

  /** The one for this figure that turns on this foot, made at the pace nearest to theirs. */
  pick(kind: Move['kind'], body: number, foot: number, pace: number): Move | null {
    let best: Move | null = null;
    for (const m of this.list) {
      if (m.kind !== kind || m.body !== body || m.foot !== foot) continue;
      if (!best || Math.abs(m.pace - pace) < Math.abs(best.pace - pace)) best = m;
    }
    return best;
  }
}

const _a = new Float32Array(4), _b = new Float32Array(4), _q = new THREE.Quaternion();
/** A turn in 48 bits: the three smallest of its four numbers, 15 bits each, and which one is left out. */
function unpack(d: Int16Array, o: number, out: Float32Array): void {
  const x = d[o] & 0xffff, y = d[o + 1] & 0xffff, z = d[o + 2] & 0xffff, big = (x >> 15) | ((y >> 15) << 1);
  let left = 1, k = 0;
  for (let i = 0; i < 4; i++) {
    if (i === big) continue;
    const v = ((k === 0 ? x : k === 1 ? y : z) & 0x7fff) * R - Math.SQRT1_2;
    (out[i] = v), (left -= v * v), k++;
  }
  out[big] = Math.sqrt(Math.max(0, left));
}

export interface Goes {
  /** Where the figure is and how fast it goes, in the world (m, m/s) */
  x: number;
  z: number;
  vx: number;
  vz: number;
  /** On its feet and free to */
  free: boolean;
  /** Where it wants to (m/s, in the world), when the page knows; and another's, how fast it goes a moment on */
  wish?: { x: number; z: number } | null;
  next?: { x: number; z: number } | null;
}

/** Whether they want to go back the way they came, at a run. */
export function turnsBack(vx: number, vz: number, wish: { x: number; z: number } | null | undefined): boolean {
  if (!wish) return false;
  const v = Math.hypot(vx, vz), w = Math.hypot(wish.x, wish.z);
  return v > MOVE.yours && w > 0.6 && Math.max(v, w) < MOVE.most && (vx * wish.x + vz * wish.z) / v / w < MOVE.square;
}

/** Whether they set off at a run, from standing. */
export function setsOff(vx: number, vz: number, wish: { x: number; z: number } | null | undefined): boolean {
  if (!wish) return false;
  const v = Math.hypot(vx, vz), w = Math.hypot(wish.x, wish.z);
  return v > MOVE.sets[0] && v < MOVE.sets[1] && w > MOVE.runs && w < MOVE.most && (vx * wish.x + vz * wish.z) / v / w > 0.9;
}

/** The same of another player, `next` known of them a moment ahead. */
export function seesOff(vx: number, vz: number, next: { x: number; z: number }): boolean {
  const v = Math.hypot(vx, vz), w = Math.hypot(next.x, next.z);
  return v > MOVE.sets[0] && v < MOVE.seen && w > MOVE.seen && (vx * next.x + vz * next.z) / v / w > 0.9;
}

/**
 * And whether they turn round at a run, facing `yaw` now: to the left (1), to the right (-1), or not (0). `speed`: how fast they go,
 * evened out (as it shows that they turn they brake already: with the heaviest gun they were at a walk by then).
 */
export function seesBack(vx: number, vz: number, yaw: number, next: { x: number; z: number; yaw: number }, speed = 0): number {
  const v = Math.hypot(vx, vz);
  if (Math.max(v, speed) < MOVE.from) return 0;
  const loses = v - (vx * next.x + vz * next.z) / v, aside = Math.abs(vx * next.z - vz * next.x) / v, turns = Math.atan2(Math.sin(next.yaw - yaw), Math.cos(next.yaw - yaw));
  // (Facing about takes them off the way they go. Who has just turned round and stops is coming round to it yet.)
  const about = vx * (Math.sin(next.yaw) - Math.sin(yaw)) + vz * (Math.cos(next.yaw) - Math.cos(yaw)) > 0;
  return about && loses > MOVE.loses && aside < MOVE.aside * Math.max(loses, 1) && Math.abs(turns) > MOVE.faces ? Math.sign(turns) : 0;
}

/** A turn (rad about the world's axes) the way round that is nearest to `to`: half round to the left is as good as half round to the right. */
function nearest(v: THREE.Vector3, to: THREE.Vector3): void {
  const l = v.length();
  if (l < 1e-6) return;
  _other.copy(v).multiplyScalar(1 - (2 * Math.PI) / l);
  if (_other.distanceToSquared(to) < v.distanceToSquared(to)) v.copy(_other);
}

/** On its way to 0 or 1, as soon as `a` a second squared lets it be, and at rest there; going the other way yet, it turns about as hard as `turns`. */
function glide(s: { w: number; v: number }, to: number, a: number, dt: number, turns: number): void {
  for (let left = dt; left > 1e-9; ) {
    const h = Math.min(left, 0.004), off = to - s.w, by = (s.v * off < 0 ? turns : a) * h, way = Math.sign(off);
    left -= h;
    // (The fastest from which it can still come to rest there.)
    const most = Math.min(Math.abs(off) / h, Math.sqrt((a * h) ** 2 / 4 + 2 * a * Math.abs(off)) - (a * h) / 2);
    s.v += Math.max(-by, Math.min(by, way * most - s.v));
    s.w = Math.max(0, Math.min(1, s.w + s.v * h));
    if (Math.abs(to - s.w) < 1e-6) (s.w = to), (s.v = 0);
  }
}

/** One foot of it: on the ground, or on its way from where it was drawn to where that person's came down. */
export class Foot {
  /** On the ground; and this picture it came down */
  down = false;
  lands = false;
  /** The ankle in the world, its height over the ground; and how the foot is turned */
  readonly at = new THREE.Vector3();
  readonly q = new THREE.Quaternion();
  /** How much of its toes is that person's (0..1) */
  toes = 0;
  /** How much higher it goes, half way there (m) */
  arch = 0;
  /** The ball of the foot from its ankle, in its own axes (m) */
  readonly ball = new THREE.Vector3();
  /** A picture ago */
  readonly at0 = new THREE.Vector3();
  readonly q0 = new THREE.Quaternion();
  /** How high its ankle and its ball are, standing (m) */
  low: readonly [number, number] = [0, 0];
  /** On the ground: where its ball is, up to which frame it lies as it was drawn (0: as theirs does), and the last one it is there */
  readonly on = new THREE.Vector3();
  holds = 0;
  to = 0;
  /** Drawn beside theirs, its ball (m) and its turn (rad about the world's axes), and how fast that went (in the whole of it): gone from one frame to another, in so long at least (s); how far it is (0..1) */
  readonly was = [new THREE.Vector3(), new THREE.Vector3()] as const;
  readonly went = [new THREE.Vector3(), new THREE.Vector3()] as const;
  from = 0;
  till = 0;
  least = 0;
  u = 0;
}

/** How a foot is drawn as one begins, and was a picture before: its ankle (its height over the ground) and its turn; how high its ankle and its ball are standing (m); whether it is on the ground, and flat on it. */
export interface Drawn {
  at: THREE.Vector3;
  q: THREE.Quaternion;
  at0: THREE.Vector3;
  q0: THREE.Quaternion;
  ball: THREE.Vector3;
  low: readonly [number, number];
  stands: boolean;
  flat: boolean;
}

const _p = [0, 0], _f = [0, 0, 0];
const _ball = new THREE.Vector3(), _turn = new THREE.Quaternion(), _off = new THREE.Vector3(), _other = new THREE.Vector3();

/** What one figure plays of them, and how far it is in it. */
export class Mover {
  m: Move | null = null;
  /** The frame it is in, and how fast it goes (frames a second) */
  f = 0;
  rate = 30;
  /** How much of the body is in it (0..1), and how fast that changes */
  w = 0;
  v = 0;
  /** The one before, when another began before it was out */
  last: { m: Move; f: number; w: number; v: number } | null = null;
  /** The way they go in the end, as a camera's yaw */
  to = 0;
  /** The left foot and the right one */
  readonly feet = [new Foot(), new Foot()] as const;
  readonly file: Moves;
  private x = 0;
  private z = 0;
  /** The point in the world where they turn, as it looks now, and how fast that moves; and all of it a picture ago */
  private ax = 0;
  private az = 0;
  private avx = 0;
  private avz = 0;
  private f0 = 0;
  private ax0 = 0;
  private az0 = 0;
  private h = 1 / 60;
  private turned = false;
  private low = 0;
  private slow = 0; // the slowest they went the old way yet (m/s)
  private t = 0; // how long it is under way (s)
  private off = 0; // how far from that person's way they faced as it began (rad), how fast that went (in the whole of it), and over how long it goes (s)
  private offs = 0;
  private over = 1;
  private leaves = 0; // over how long it goes out (s); 0: it comes in, or lasts
  /** How much of the body was in it as that began */
  broke = 1;

  constructor(file: Moves) {
    this.file = file;
  }

  /** Under way: the feet go by it. */
  get on(): boolean {
    return !!this.m && !this.leaves;
  }
  /** How much of the body is in it, and in what is left of the one before (0..1). */
  get share(): number {
    return 1 - (1 - (this.m ? this.w : 0)) * (1 - (this.last?.w ?? 0));
  }
  /** It is over, or was, before its own end. */
  broken = false;
  /** How much of the toes of foot `i` is that person's. */
  toes(i: number): number {
    return this.feet[i].toes * (this.leaves ? Math.min(1, this.w / this.broke) : 1);
  }
  /** Foot `i` is on the ground, or as good as. */
  stands(i: number): boolean {
    const t = this.feet[i];
    return t.down || Math.max((t.till - this.f) / Math.max(1, this.rate), (1 - t.u) * t.least) < MOVE.soon;
  }
  /** The way the legs face, as a camera's yaw: as that person did, once they have come round to it. */
  get yaw(): number {
    if (!this.m) return this.to;
    const u = Math.min(1, this.t / this.over), a = u * u * u, b = a * u, c = b * u;
    return this.to + this.file.yaw(this.m, this.f) + this.off * (1 - 10 * a + 15 * b - 6 * c) + this.offs * (u - 6 * a + 8 * b - 3 * c);
  }
  /** How much is left of how they faced as it began (1..0). */
  private get left(): number {
    const u = Math.min(1, this.t / this.over);
    return 1 - u * u * (3 - 2 * u);
  }

  /** They turn round, or set off, to go along (x, z), a direction in the world; `yaw`: the way their legs face, and `spin` how fast that turns (rad/s); `feet`: how the left and the right one are drawn (`dt` s after the picture before). */
  begin(m: Move, x: number, z: number, g: Goes, yaw: number, spin: number, feet: readonly [Drawn, Drawn], dt: number): void {
    if (this.m && this.w > 0.02) this.last = { m: this.m, f: this.f, w: this.w, v: Math.min(0, this.v) };
    this.m = m;
    (this.x = x), (this.z = z);
    this.to = Math.atan2(-x, -z);
    this.low = g.x * x + g.z * z;
    this.turned = m.kind === 'start';
    this.t = this.leaves = this.w = this.v = 0;
    this.slow = -(g.vx * x + g.vz * z);
    const left = roundsIn(this.turned ? 0 : this.slow);
    this.f = this.f0 = this.turned ? this.file.goes(m, -this.slow) : this.file.frame(m, -left.far);
    if (this.turned) this.low -= this.file.way(m, this.f); // (as far on as that person was, that fast)
    const as = this.turned ? -this.slow / Math.max(0.1, this.file.fast(m, this.f)) : (m.still - this.f) / this.file.rate / Math.max(0.02, left.secs); // (as many times as fast as that person: step)
    this.rate = Math.max(MOVE.rate[0], Math.min(MOVE.rate[1], as)) * this.file.rate;
    this.off = yaw - this.to - this.file.yaw(m, this.f);
    this.off -= 2 * Math.PI * Math.round(this.off / (2 * Math.PI));
    this.over = Math.max(MOVE.in, Math.abs(this.off) / MOVE.turns);
    this.offs = (spin - (this.file.yaw(m, this.f + 1) - this.file.yaw(m, this.f)) * this.rate) * this.over;
    this.aim(g, left.far);
    (this.ax = this.ax0 = _p[0]), (this.az = this.az0 = _p[1]), (this.avx = this.avz = 0);
    this.h = Math.max(1e-3, dt);
    for (let i = 0; i < 2; i++) this.stand(i, feet[i]);
  }

  /** Into _p: where the point they turn on is now: ahead until they are there; from then on as far behind as it was behind that person. */
  private aim(g: Goes, far: number): void {
    const { x, z } = this;
    if (!this.turned) return void ((_p[0] = g.x - x * far), (_p[1] = g.z - z * far));
    this.file.place(this.m!, this.f, _p);
    const [a, b] = _p;
    (_p[0] = g.x - a * z - b * x), (_p[1] = g.z + a * x - b * z);
  }

  step(dt: number, g: Goes): void {
    const { m, last } = this;
    if (last) {
      last.f = Math.min(last.m.n - 1, last.f + this.file.rate * dt);
      glide(last, 0, 4 / MOVE.breaks ** 2, dt, 4 / MOVE.in ** 2);
      if (last.w <= 0) this.last = null;
    }
    if (!m) return;
    this.t += dt;
    const along = g.vx * this.x + g.vz * this.z, aside = Math.abs(g.vz * this.x - g.vx * this.z), at = g.x * this.x + g.z * this.z;
    this.low = Math.min(this.low, at);
    const gone = at - this.low;
    if (along >= 0 || gone > 0.01) this.turned = true;
    this.slow = Math.min(this.slow, -along);
    if (!this.leaves) {
      const wants = g.wish ? Math.hypot(g.wish.x, g.wish.z) : 0;
      const other = !!g.wish && (wants < 0.2 || (g.wish.x * this.x + g.wish.z * this.z) / wants < MOVE.off);
      const slows = !!g.next && this.turned && g.next.x * this.x + g.next.z * this.z < along - MOVE.slows;
      this.broken = !g.free || other || slows || (m.kind === 'start' && this.t > MOVE.stuck && along < MOVE.sets[0]) || -along > this.slow + MOVE.again || (aside > MOVE.astray && (this.turned || aside > -along));
      if (this.broken) this.leaves = MOVE.breaks;
      else if (this.f >= m.out) this.leaves = MOVE.out;
      this.broke = Math.max(0.05, this.w);
    }
    // As fast as it takes to turn when they do; from there on as they get on.
    const per = this.file.rate, left = roundsIn(Math.max(0, -along)), rate = this.rate;
    const as = m.kind === 'start' ? Math.max(0, along) / Math.max(0.1, this.file.fast(m, this.f)) : 1; // (as many times as fast as that person)
    const want = this.turned ? per * as + MOVE.follow * (this.file.frame(m, gone) - this.f) : left.secs > 0.03 ? (m.still - this.f) / left.secs : rate;
    this.rate += Math.max(-MOVE.eases * per * dt, Math.min(MOVE.eases * per * dt, Math.max(MOVE.rate[0] * per, Math.min(MOVE.rate[1] * per, want)) - rate));
    (this.f0 = this.f), (this.ax0 = this.ax), (this.az0 = this.az);
    this.f = Math.min(m.n - 1, this.f + this.rate * dt);
    glide(this, this.leaves ? 0 : 1, 4 / (this.leaves || MOVE.in) ** 2, dt, 4 / MOVE.in ** 2);
    if (this.leaves && this.w <= 0) this.m = null;
    if (!this.on || dt <= 0) return;
    this.aim(g, left.far);
    const dx = _p[0] - this.ax, dz = _p[1] - this.az, k = Math.min(1 - Math.exp(-MOVE.comes * dt), (MOVE.drifts * dt) / Math.max(1e-9, Math.hypot(dx, dz)));
    (this.ax += dx * k), (this.az += dz * k);
    for (let i = 0; i < 2; i++) this.goes(i, rate, dt);
    (this.avx = (dx * k) / dt), (this.avz = (dz * k) / dt), (this.h = dt);
  }

  /** The ball of that person's foot `i` in frame `f`, seen from the point (x, z) in the world, and how it is turned: into _ball and _turn. */
  private own(i: number, f: number, x: number, z: number): void {
    this.file.foot(this.m!, f, i, _f, _turn);
    const a = (this.to + Math.PI) / 2;
    _turn.premultiply(_q.set(0, Math.sin(a), 0, Math.cos(a)));
    _ball.copy(this.feet[i].ball).applyQuaternion(_turn);
    (_ball.x += x + _f[0] * this.z + _f[2] * this.x), (_ball.y += _f[1]), (_ball.z += z - _f[0] * this.x + _f[2] * this.z);
  }

  /** How foot `i` was drawn a picture ago beside that person's, and how fast that went (a second). */
  private beside(i: number, rate: number): void {
    const t = this.feet[i], { h } = this;
    for (const [out, f, x, z, at, q] of [[t.was, this.f0, this.ax0, this.az0, t.at, t.q], [t.went, this.f0 - rate * h, this.ax0 - this.avx * h, this.az0 - this.avz * h, t.at0, t.q0]] as const) {
      this.own(i, f, x, z);
      out[0].copy(t.ball).applyQuaternion(q).add(at).sub(_ball);
      asTurn(_turn.invert().premultiply(q), out[1]);
    }
    // It comes round the way its leg does.
    nearest(t.was[1], _off.set(0, this.yaw - this.to - this.file.yaw(this.m!, this.f), 0));
    nearest(t.went[1], t.was[1]);
    for (let k = 0; k < 2; k++) t.went[k].sub(t.was[k]).divideScalar(-h);
  }

  /** What a foot is drawn beside theirs goes from now to that frame, in `least` s at least (they may get faster on the way: a foot thrown there went on past it). */
  private fades(t: Foot, till: number, rate: number, least: number = MOVE.step): void {
    (t.from = this.f0), (t.till = till), (t.least = least), (t.u = 0);
    for (const by of t.went) by.multiplyScalar((till - this.f0) / rate);
  }

  /** The step of foot `i` begins: down again where theirs is, when theirs is, or as soon after as a leg can. */
  private lifts(i: number, rate: number): void {
    const t = this.feet[i];
    this.beside(i, rate);
    const least = Math.max(MOVE.step, MOVE.metre * Math.sqrt(t.was[0].length())), soon = this.f0 + least * rate, run = this.m!.feet[i].find(([, last]) => last > soon + 4);
    this.fades(t, Math.max(soon, run ? run[0] : this.m!.n + 3), rate, least);
    this.own(i, t.till, this.ax0, this.az0); // (over the ground from here to there, and not along it)
    const { x, z } = _ball;
    _ball.copy(t.ball).applyQuaternion(t.q).add(t.at);
    t.arch = Math.min(MOVE.arch[1], MOVE.arch[0] * Math.hypot(x - _ball.x, z - _ball.z));
    t.down = false;
    t.holds = 0;
  }

  private stand(i: number, d: Drawn): void {
    const t = this.feet[i], { f, rate } = this;
    t.at.copy(d.at), t.q.copy(d.q), t.at0.copy(d.at0), t.q0.copy(d.q0), t.ball.copy(d.ball);
    (t.low = d.low), (t.lands = false), (t.toes = 0); // (not as bent as in the move before)
    const run = this.m!.feet[i].find(([, last]) => last > f + 2);
    if (d.stands) {
      t.on.copy(t.ball).applyQuaternion(t.q).add(t.at);
      if (run && run[0] < f + 4) this.own(i, Math.max(f, run[0]), this.ax, this.az);
      if (run && run[0] < f + 4 && Math.hypot(t.on.x - _ball.x, t.on.z - _ball.z) < MOVE.reaches) {
        // Theirs is on the ground too, or as good as: it stays where it is.
        (t.down = true), (t.to = run[1]), (t.holds = run[0] > f ? run[0] : 0);
        if (!t.holds) this.beside(i, rate), this.fades(t, f + MOVE.step * rate, rate);
        return;
      }
      const waits = d.flat ? Math.min(MOVE.stays * rate, (run ? run[0] : Infinity) - f - MOVE.leaves * rate) : 0;
      if (waits > 1) return void ((t.down = true), (t.to = t.holds = f + waits));
    }
    this.lifts(i, rate);
  }

  private goes(i: number, rate: number, dt: number): void {
    const t = this.feet[i], { f } = this;
    t.lands = false;
    if (t.down && f > t.to) this.lifts(i, rate);
    else if (t.down && t.holds && f >= t.holds) (t.holds = 0), this.beside(i, rate), this.fades(t, this.f0 + MOVE.step * rate, rate);
    t.at0.copy(t.at), t.q0.copy(t.q);
    if (t.down && t.holds) return;
    this.own(i, f, this.ax, this.az);
    const u = (t.u = Math.min(1, t.u + Math.min((f - this.f0) / Math.max(1e-6, t.till - t.from), dt / t.least))), a = u * u * u, b = a * u, c = b * u;
    const stays = 1 - 10 * a + 15 * b - 6 * c, goes = u - 6 * a + 8 * b - 3 * c;
    t.toes = 1 - stays;
    _off.copy(t.was[0]).multiplyScalar(stays).addScaledVector(t.went[0], goes);
    const over = t.down ? 0 : 16 * (u * (1 - u)) ** 2, heel = Math.min(t.low[0], _f[1]) + MOVE.skims * over, sole = Math.min(t.low[1], _ball.y) + MOVE.skims * over;
    if (t.down) (_ball.x = t.on.x), (_ball.z = t.on.z), (_ball.y += _off.y);
    else _ball.add(_off), (_ball.y += t.arch * over);
    _off.copy(t.was[1]).multiplyScalar(stays).addScaledVector(t.went[1], goes);
    if (t.down) {
      // On the ground it keeps its heading, as far as a leg twists.
      const y = t.was[1].y, stays = Math.min(1, MOVE.twist / Math.max(1e-6, Math.abs(y)));
      _off.y = y * (stays + (1 - stays) * this.left);
    }
    t.q.copy(_turn).premultiply(fromTurn(_off, _q));
    t.at.copy(t.ball).applyQuaternion(t.q).negate();
    _ball.y = Math.max(_ball.y, sole, heel - t.at.y); // (never into the ground, and on its way over it: coming down as one began, a foot went on down as it was going)
    t.at.add(_ball);
    if (t.down || u < 1) return;
    const run = this.m!.feet[i].find(([first, last]) => first <= f + 1 && last > f + 1);
    if (!run) return this.lifts(i, rate);
    (t.down = t.lands = true), (t.to = run[1]);
    t.on.copy(_ball);
    for (let k = 0; k < 2; k++) t.was[k].set(0, 0, 0), t.went[k].set(0, 0, 0);
  }

  stop(): void {
    this.m = this.last = null;
    this.w = this.v = this.leaves = 0;
  }
}

export const SETTLE = {
  /** Coming to a stand from this fast at least (m/s), going no more than this off the way the legs face (rad) */
  from: 1.7, aside: 0.7,
  /**
   * Another player does when they go this much slower (m/s) a moment on, slower than this (aiming: than that) and straight on
   * (the cosine; once they brake, that will do): a sprint that turns into a jog does not, nor a bend, and nobody aims at a run
   */
  loses: 0.3, under: 2.2, aims: 1.5, along: [0.985, 0.95],
  /** (Facing this much (rad) another way by then they may be turning round: only when they lose this much.) */
  faces: 0.1, sure: 0.6,
  /**
   * And still does until they are known to go this much faster again (m/s), or no slower for so long (s) at more than this
   * (m/s: slower than that hardly anybody goes on); the place they come to a stand at is followed at this pace (1/s)
   */
  gains: 0.2, waits: 0.14, creeps: 0.3, finds: 14,
  /** In it after this long (s), out of it after this long, and off again within that */
  in: 0.16, out: 0.34, breaks: 0.2,
  /** At least and at most this many times as fast as it was made; that changes by at most this much a second */
  rate: [0.6, 1.7], eases: 10,
  /** The hips come after where they stand by this much at the most (m) */
  behind: 0.16,
  /**
   * The first foot is down in so long, and so much longer for a metre it goes (s); the other leaves the ground once that is
   * this far on its way (0..1), goes this high (m) and is beside it as they stand, in no less than this (s)
   */
  first: [0.06, 0.15], lifts: 0.35, high: 0.09, second: 0.2,
} as const;

/**
 * Another player coming to a stand from a run. It shows as they brake, in what is known of them a moment ahead of where they
 * are drawn: waiting until they stand, their figure ran up to the place with its strides and stopped there like a post.
 */
export class Brakes {
  /** Where they will stand (m, the world), while they brake */
  at: { x: number; z: number } | null = null;
  /** The slowest they are known to go since (m/s), and for how long (s) */
  private least = 0;
  private since = 0;

  /** `goes`: where they are drawn and how fast that goes (a late state makes it jump); `speed`: the same, evened out; `turns`: how much further round they face a moment on (rad). */
  step(dt: number, goes: { x: number; z: number; vx: number; vz: number }, next: { x: number; z: number; far: number }, aims: boolean, speed: number, turns = 0): void {
    const v = Math.hypot(goes.vx, goes.vz), w = Math.hypot(next.x, next.z), was = this.at, even = Math.min(v, speed); // (getting up to their pace, a picture can seem faster than they get)
    this.since += dt;
    const brakes = was ? w < this.least + SETTLE.gains && (this.since < SETTLE.waits || w < SETTLE.creeps) : even > SETTLE.from && w < (aims ? SETTLE.aims : SETTLE.under) && even - w > (Math.abs(turns) > SETTLE.faces ? SETTLE.sure : SETTLE.loses);
    if (!brakes || (w > 0.3 && goes.vx * next.x + goes.vz * next.z < SETTLE.along[was ? 1 : 0] * v * w)) return void (this.at = null);
    if (!was || w < this.least - 0.05) (this.least = w), (this.since = 0);
    const [x, z] = w > 0.3 ? [next.x, next.z] : [goes.vx, goes.vz], far = (next.far + stopsIn(w, true)) / Math.max(1e-3, Math.hypot(x, z)), to = { x: goes.x + x * far, z: goes.z + z * far };
    const k = 1 - Math.exp(-SETTLE.finds * dt);
    this.at = was ? { x: was.x + (to.x - was.x) * k, z: was.z + (to.z - was.z) * k } : to;
  }
}

/**
 * Coming to a stand from a run, the hips, the back and the arms as a person's; the feet go by net/swat.ts (HALT), to where
 * they will stand. Braking, a person sits back into bent knees with a foot out ahead, and once both are down the hips come up
 * over them, for another half second. It is in at the frame where that person had as far to go, has both feet down as the
 * player stands, and plays on from there as fast as it was made: until then the hips are as far behind the player as that
 * person's still had to go.
 */
export class Settle {
  m: Move | null = null;
  f = 0;
  /** How much of the body is in it (0..1), and how fast that changes */
  w = 0;
  v = 0;
  /** How far behind where the player is the hips are, on the way they went (m) */
  lag = 0;
  /** How long until they stand (s) */
  secs = 0;
  readonly file: Moves;
  private rate = 30;
  private leaves = 0;

  constructor(file: Moves) {
    this.file = file;
  }

  /** They will stand `left` m on, going `speed` m/s. */
  begin(m: Move, left: number, speed: number): void {
    this.m = m;
    this.f = this.file.frame(m, -left);
    this.lag = this.leaves = this.w = this.v = 0;
    this.rate = this.wants(left, speed);
  }

  private wants(left: number, speed: number): number {
    const per = this.file.rate;
    this.secs = left < 0.01 || speed < 0.15 ? 0 : (2.3 * left) / speed; // (a braking body goes on for a little over twice as long as at that speed)
    return this.secs ? Math.max(SETTLE.rate[0], Math.min(SETTLE.rate[1], (this.m!.still - this.f) / per / Math.max(0.03, this.secs))) * per : per;
  }

  /** `stands`: they still come to a stand, or stand. */
  step(dt: number, left: number, speed: number, stands: boolean): void {
    const { m } = this;
    if (!m) return;
    if (!stands) this.leaves ||= SETTLE.breaks;
    else this.leaves = this.f < m.out ? 0 : this.leaves || SETTLE.out;
    const most = SETTLE.eases * this.file.rate * dt;
    this.rate += Math.max(-most, Math.min(most, this.wants(left, speed) - this.rate));
    this.f = Math.min(m.n - 1, this.f + this.rate * dt);
    if (stands) this.lag += Math.max(-2 * dt, Math.min(2 * dt, Math.max(-0.04, Math.min(SETTLE.behind, -this.file.way(m, this.f) - left)) - this.lag));
    glide(this, this.leaves ? 0 : 1, 4 / (this.leaves || SETTLE.in) ** 2, dt, 4 / SETTLE.in ** 2);
    if (this.leaves && this.w <= 0) this.stop();
  }

  stop(): void {
    this.m = null;
    this.w = this.v = this.lag = this.leaves = 0;
  }
}

let file: Moves | null = null;
/** The file, once it is in. */
export const moves = (): Moves | null => file;
let wanted = (): boolean => true;
const kept = keptFile(async () => {
  if (!wanted()) throw new Error('moves: not on Low');
  const r = await fetch(MOVES_URL);
  if (!r.ok) throw new Error(`moves: ${r.status}`);
  return (file = new Moves(await r.arrayBuffer()));
});
/**
 * Fetched the first time it is asked for, and tried again every while when that fails: until then the figures do without.
 * `want`: asked before every try (Low plays none, and is not to fetch them either).
 */
export const loadMoves = (want: () => boolean): Promise<Moves> => ((wanted = want), kept.when());
/** The same from bytes at hand (tests). */
export const giveMoves = (b: ArrayBuffer | null): void => void (file = b ? new Moves(b) : null);
