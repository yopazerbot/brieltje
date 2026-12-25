import type { RopeSpec } from '../../shared/roofways.mjs';

/**
 * A rope between two roofs: how it hangs, bends under whoever is on it and swings; and the balance of someone who walks on
 * it. Pure, no drawing (roofs/ropeLook.ts) and no player (roofs/ways.ts), so node tests cover it.
 *
 * Its shape: straight from end to end, the sag of its own weight (the less the more it is pulled tight), and under each
 * person a corner, as a rope has under a weight much heavier than itself. Sideways it swings as a pendulum as long as it
 * hangs deep. Someone else's height and place come from the server: the rope is bent so that it runs under their feet.
 *
 * The balance is an upside-down pendulum: the further you lean the faster you go over, and the rope under you is never
 * quite still. Left and right push you back. Whoever stops halfway finds it harder and harder, so nobody lives on a rope.
 */

/** m/s over a bridge and a single rope, in a hurry, and hand over hand */
export const PACE = { bridge: 1.7, bridgeFast: 2.5, single: 0.9, singleFast: 1.3, hang: 0.65 };
/** m from the rope to the feet of someone hanging from it by their hands */
export const HANG = 2.02;
/** m of floor at either end that belong to it */
export const DECK = 0.45;
/** The balance: how fast you go over (1/s2), how much the air and your arms slow it (1/s), what the keys push (rad/s2), where you lose it (rad), what the rope does to you (rad/s2), and after how many s in one place it grows */
export const BALANCE = { over: 0.85, slow: 1.25, push: 1.9, lost: 0.6, shake: 0.34, patience: 9 };

const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));
/** 1 halfway, 0 at the ends */
const bump = (t: number): number => 4 * t * (1 - t);
/** The corner a weight at `u` makes: 1 there, 0 at the ends */
const corner = (t: number, u: number): number => (t < u ? t / Math.max(1e-3, u) : (1 - t) / Math.max(1e-3, 1 - u));

export interface Point {
  x: number;
  y: number;
  z: number;
}

/** Somebody on it: where (0 to 1), how much of their weight is on it (0 to 1), how far it gives there, and how far they are aside of its swing (m) */
export interface Load {
  u: number;
  w: number;
  dip: number;
  lat: number;
}

export class WayRope {
  readonly spec: RopeSpec;
  /** m on the plan */
  readonly length: number;
  /** The way from a to b, and to the right of it (x, z) */
  readonly way: readonly [number, number];
  readonly right: readonly [number, number];
  readonly loads: Load[] = [];
  /** How far it is swung aside halfway (m, + to the right of its way), and how fast */
  swing = 0;
  private swung = 0;
  /** It quivers up and down after a step or when somebody lets go (m) */
  bob = 0;
  private bobbed = 0;

  constructor(spec: RopeSpec) {
    this.spec = spec;
    const [dx, dz] = [spec.b[0] - spec.a[0], spec.b[2] - spec.a[2]];
    this.length = Math.hypot(dx, dz);
    this.way = [dx / this.length, dz / this.length];
    this.right = [-this.way[1], this.way[0]];
  }

  /** Straight from end to end (m). */
  chord(t: number): number {
    return this.spec.a[1] + (this.spec.b[1] - this.spec.a[1]) * t;
  }

  /** How far one person makes it give at `u`; with others on it already half as much (it is tighter). */
  give(u: number, others = 0): number {
    return (this.spec.dip * bump(u)) / (1 + Math.min(1, others));
  }

  /** Its own sag at t: less with weight on it. */
  private slack(t: number): number {
    let weight = 0;
    for (const l of this.loads) weight += l.w;
    return this.spec.sag * bump(t) * (1 - 0.45 * Math.min(1, weight));
  }

  /** Its height at t, bent as it is. `share`: a hand rope takes only part of the weight. */
  y(t: number, share = 1): number {
    const k = clamp(t, 0, 1);
    let y = this.chord(k) - this.slack(k) + this.bob * bump(k);
    for (const l of this.loads) y -= l.dip * share * corner(k, l.u);
    return y;
  }

  /** How far it is aside at t (m to the right of its way). */
  aside(t: number): number {
    const k = clamp(t, 0, 1);
    let x = this.swing * bump(k) ** 0.6;
    for (const l of this.loads) x += l.lat * corner(k, l.u);
    return x;
  }

  /** The height someone's feet have on it at t with nobody else there. */
  under(t: number): number {
    const k = clamp(t, 0, 1);
    return this.chord(k) - this.spec.sag * bump(k) * 0.55 - this.give(k);
  }

  /** A point of it (its ends too), into `out`. */
  point(t: number, out: Point): Point {
    const m = clamp(t, 0, 1) * this.length;
    const x = this.aside(t);
    out.x = this.spec.a[0] + this.way[0] * m + this.right[0] * x;
    out.y = this.y(t);
    out.z = this.spec.a[2] + this.way[1] * m + this.right[1] * x;
    return out;
  }

  /** A point of a bridge's hand rope: `side` -1 left, 1 right of its way. */
  hand(t: number, side: number, out: Point): Point {
    const k = clamp(t, 0, 1);
    const m = k * this.length;
    const apart = (this.spec.apart ?? 0.5) * (0.86 + 0.14 * (2 * k - 1) ** 2);
    const x = this.aside(t) * 0.8 + side * apart;
    out.x = this.spec.a[0] + this.way[0] * m + this.right[0] * x;
    out.y = this.y(t, 0.7) + (this.spec.hand ?? 1.05);
    out.z = this.spec.a[2] + this.way[1] * m + this.right[1] * x;
    return out;
  }

  /** (m along it from a, m to the right of its straight line) of a place. */
  local(x: number, z: number): [number, number] {
    const [dx, dz] = [x - this.spec.a[0], z - this.spec.a[2]];
    return [dx * this.way[0] + dz * this.way[1], dx * this.right[0] + dz * this.right[1]];
  }

  /** The height of the floor or the rope `d` m along it from a: before 0 and past its length the staging's. */
  floor(d: number): number {
    const [from, to] = this.spec.decks;
    if (d < 0) return this.y(0) + (from - this.y(0)) * clamp(-d / 0.2, 0, 1);
    if (d > this.length) return this.y(1) + (to - this.y(1)) * clamp((d - this.length) / 0.2, 0, 1);
    return this.y(d / this.length);
  }

  /** A frame: it swings towards `lean` (m aside, halfway) and the wind, and quivers out. True while it still moves. */
  sway(dt: number, lean: number): boolean {
    const deep = this.spec.sag + this.spec.dip * 0.6 + 0.25;
    const w = Math.sqrt(9.81 / deep);
    for (let left = Math.min(dt, 0.1); left > 1e-6; left -= 1 / 120) {
      const h = Math.min(left, 1 / 120);
      this.swung += (-w * w * (this.swing - lean) - 2 * 0.13 * w * this.swung) * h;
      this.swing = clamp(this.swing + this.swung * h, -0.75, 0.75);
      this.bobbed += (-110 * this.bob - 3.4 * this.bobbed) * h;
      this.bob = clamp(this.bob + this.bobbed * h, -0.25, 0.25);
    }
    return Math.abs(this.swing) + Math.abs(this.swung) + Math.abs(this.bob) + Math.abs(this.bobbed) * 0.1 > 0.004;
  }

  /** A step on it, or somebody letting go of it (`up`): m/s. `side` pushes it aside. */
  kick(up: number, side = 0): void {
    this.bobbed += up;
    this.swung += side;
  }

  /** Someone else on it, their feet (or hands) at `at` over the plan and `y`: bends so that it runs there. One pass a frame is enough. */
  fit(l: Load, y: number, aside: number, k: number): void {
    const dip = l.dip + (this.y(l.u) - y);
    l.dip += (clamp(dip, 0, 1.6) - l.dip) * k;
    l.lat += (clamp(l.lat + aside - this.aside(l.u), -0.9, 0.9) - l.lat) * k;
  }
}

/** The balance of someone on a single rope. */
export class Balance {
  /** How far you lean (rad, + to your right), and how fast */
  a = 0;
  v = 0;
  /** s in about the same place */
  still = 0;
  private from = NaN;
  private t: number;

  constructor(seed = Math.random() * 100) {
    this.t = seed;
  }

  /** A frame at `d` m along a rope, `push` the keys (-1 left to 1 right), `u` how far along (0 to 1). True once it is lost. */
  step(dt: number, d: number, u: number, push: number): boolean {
    const B = BALANCE;
    if (Number.isNaN(this.from) || Math.abs(d - this.from) > 1.2) [this.from, this.still] = [d, 0];
    else this.still += dt;
    const worse = 1 + Math.max(0, this.still - B.patience) * 0.35;
    for (let left = Math.min(dt, 0.1); left > 1e-6; left -= 1 / 120) {
      const h = Math.min(left, 1 / 120);
      this.t += h;
      const { t } = this;
      const rope = (Math.sin(t * 1.45) + 0.8 * Math.sin(t * 2.6 + 1.3) + 0.45 * Math.sin(t * 4.2 + 4)) * B.shake * worse * (0.35 + 0.65 * bump(clamp(u, 0, 1)));
      this.v += (B.over * worse * Math.sin(this.a) - B.slow * this.v + B.push * clamp(push, -1, 1) + rope) * h;
      this.a += this.v * h;
    }
    return Math.abs(this.a) > B.lost;
  }

  /** Something hit you (a zombie's stone): it is lost, to the side you leaned to. */
  knocked(): void {
    this.a = (this.a < 0 ? -1 : 1) * (BALANCE.lost + 0.01);
  }

  /** Back on your feet on it. */
  again(): void {
    [this.a, this.v] = [0, 0];
  }
}
