import { BIN_R, BINS, CHALETS, TABLES, type Goods } from '../../shared/christmasMarket.mjs';
import { TILES } from './firGrow';
import { seeded } from './firShoot';
import { COUNTER, D, EAVE, FLOOR, FRONT, gable, MUSIC_BOX, OPEN_TOP, OVER_BACK, OVER_FRONT, OVER_SIDE, PITCH, RIDGE, SIGN_Z, signFoot, strings, W, type V } from './marketShape';

/**
 * The Christmas market from close by (world/marketFine.ts), built beside the game (marketWorker.ts) on the outlines of
 * world/christmasMarket.ts: every board with its edges rounded and its own piece of wood, every shingle on its own, a
 * garland of real twigs, bulbs on a cable, a lamp over the counter, and the goods as they lie there, in the places the
 * sellers reach for (world/marketPeople.ts). Each point also says what it is made of, where it lies along and across the
 * grain, how much of the sky it sees past the chalet, and what its lamps give it at night: worked out here once with
 * rays, so there is no light added in the game. No three.js in here.
 */

/** What a thing is made of: world/marketFine.ts draws each in its own way. `planks`: wood, sawn into boards by the shader. */
export const KIND = { plain: 0, wood: 1, planks: 2, paint: 3, metal: 4, cloth: 5, fat: 6, waffle: 7, dough: 8, gloss: 9, paper: 10, bulb: 11, wax: 12, iron: 13, drink: 14 } as const;
/** Metres that the grain's numbers reach either way. */
export const GRAIN = 8;

export interface Stalls {
  /** x, y, z a point, from the first chalet's floor */
  position: Float32Array;
  normal: Int16Array;
  /** The root of its colour, and its kind */
  tone: Uint8Array;
  /** Rough, metal, open to the sky (snow lies there), worn */
  made: Uint8Array;
  /** Along the grain, across it (GRAIN m either way), half a board's width (below 0: boards that wide, sawn by the shader), its own number */
  grain: Int16Array;
  /** The sky it sees, the root of half the lamps' light on it, whether it stands inside, free */
  lit: Uint8Array;
  index: Uint32Array;
  /** What throws the sun's shadow (x, y, z, no index) */
  cast: Float32Array;
  /** The garlands' twigs, for world/firFine.ts's material */
  twigs: { position: Float32Array; normal: Float32Array; uv: Float32Array; color: Float32Array; lamp: Float32Array; index: Uint32Array };
}

const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V): V => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const mix = (a: V, b: V, k: number): V => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const less = (a: V, b: V): V => mix(a, b, -1);
const minus = (a: V): V => [-a[0], -a[1], -a[2]];
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const PI = Math.PI;

const TONES = new Map<string, V>();
/** A colour's share of red, green and blue as light. */
function light(hex: string): V {
  let c = TONES.get(hex);
  if (!c) TONES.set(hex, (c = [1, 3, 5].map((i) => {
    const s = parseInt(hex.slice(i, i + 2), 16) / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  }) as V));
  return c;
}

interface Frame { o: V; x: V; y: V; z: V }
type Line = readonly (readonly [number, number])[];

/** Shapes, a point at a time, in the present frame and with the present ink. */
class Maker {
  pos: number[] = [];
  nor: number[] = [];
  tone: number[] = [];
  made: number[] = [];
  grain: number[] = [];
  inside: number[] = [];
  idx: number[] = [];
  private f: Frame = { o: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
  c: V = [1, 1, 1];
  kind = 0;
  rough = 0.8;
  metal = 0;
  open = 0;
  worn = 0;
  half = 0.05;
  id = 0;
  indoors = 0;
  /** What throws the sun's shadow: far fewer triangles, three points each */
  cast: number[] = [];
  readonly rand: () => number;

  constructor(rand: () => number) {
    this.rand = rand;
  }

  get count(): number {
    return this.pos.length / 3;
  }

  /** What the next shapes are made of. */
  ink(hex: string, kind: number, rough: number, { metal = 0, open = 0, worn = 0, k = 1 } = {}): this {
    const [r, g, b] = light(hex);
    this.c = [r * k, g * k, b * k];
    Object.assign(this, { kind, rough, metal, open, worn });
    return this;
  }

  /** Whatever `make` makes stands at `o`, its own axes `x`, `y`, `z`. */
  at(o: V, make: () => void, x: V = [1, 0, 0], y: V = [0, 1, 0], z: V = cross(x, y)): void {
    const was = this.f, turn = (a: V): V => [0, 1, 2].map((i) => was.x[i] * a[0] + was.y[i] * a[1] + was.z[i] * a[2]) as V;
    const p = turn(o);
    this.f = { o: mix(was.o, p, 1), x: turn(x), y: turn(y), z: turn(z) };
    make();
    this.f = was;
  }
  /** The same, turned by `yaw` round the plumb line. */
  turned(o: V, yaw: number, make: () => void): void {
    this.at(o, make, [Math.cos(yaw), 0, -Math.sin(yaw)], [0, 1, 0]);
  }

  point(p: V, n: V, along = 0, across = 0, k = 1): number {
    const { o, x, y, z } = this.f;
    for (let i = 0; i < 3; i++) this.pos.push(o[i] + x[i] * p[0] + y[i] * p[1] + z[i] * p[2]);
    for (let i = 0; i < 3; i++) this.nor.push(x[i] * n[0] + y[i] * n[1] + z[i] * n[2]);
    this.tone.push(this.c[0] * k, this.c[1] * k, this.c[2] * k, this.kind);
    this.made.push(this.rough, this.metal, this.open, this.worn);
    this.grain.push(along, across, this.half, this.id);
    this.inside.push(this.indoors);
    return this.count - 1;
  }

  /** A flat piece that throws a shadow, its corners going round. */
  shade(...ps: V[]): void {
    const { o, x, y, z } = this.f, at = ps.map((p) => mix(mix(mix(o, x, p[0]), y, p[1]), z, p[2]));
    for (let i = 1; i + 1 < at.length; i++) this.cast.push(...at[0], ...at[i], ...at[i + 1]);
  }
  /** The same for something round that stands at `p`: how wide below and above, how high. */
  shadeRound(p: V, r0: number, r1: number, h: number, seg = 7): void {
    const ring = (r: number, y: number) => Array.from({ length: seg }, (_, i): V => [p[0] + Math.cos((i / seg) * PI * 2) * r, p[1] + y, p[2] + Math.sin((i / seg) * PI * 2) * r]), [a, b] = [ring(r0, 0), ring(r1, h)];
    a.forEach((q, i) => this.shade(q, a[(i + 1) % seg], b[(i + 1) % seg], b[i]));
    this.shade(...b);
  }
  /** And for a box, `p` the middle of its foot. */
  shadeBox(p: V, w: number, h: number, d: number): void {
    const ring = (y: number): V[] => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => [p[0] + (u * w) / 2, p[1] + y, p[2] + (v * d) / 2]), [a, b] = [ring(0), ring(h)];
    a.forEach((q, i) => this.shade(q, a[(i + 1) % 4], b[(i + 1) % 4], b[i]));
    this.shade(...b);
  }

  /** A triangle, turned to the side its points' normals look to. */
  tri(a: number, b: number, c: number): void {
    const { pos, nor } = this, p = (i: number): V => [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]];
    const n = cross(less(p(b), p(a)), less(p(c), p(a)));
    let s = 0;
    for (const i of [a, b, c]) for (let k = 0; k < 3; k++) s += n[k] * nor[i * 3 + k];
    if (Math.hypot(...n) < 1e-12) return;
    if (s < 0) this.idx.push(a, c, b);
    else this.idx.push(a, b, c);
  }
  quad(a: number, b: number, c: number, d: number): void {
    this.tri(a, b, c);
    this.tri(a, c, d);
  }

  /**
   * A sawn board: its middle `m`, `long` m along `a`, `wide` across, `thick` m, its face looking to `n` (both unit), its long
   * edges rounded off by `round` m. `back`: seen from behind too; `rows`: pieces along it, for the light; `ends`: its ends seen.
   */
  board(m: V, a: V, n: V, long: number, wide: number, thick: number, { round = 0.004, back = false, rows = 1, ends = false, k = 1 } = {}): void {
    const s = unit(cross(n, a)), [w, t, r] = [wide / 2, thick / 2, Math.min(round, thick / 2.2, wide / 3)];
    this.half = w;
    this.id = this.rand();
    const shift = (this.rand() - 0.5) * 6, over = (this.rand() - 0.5) * 2;
    // Each face: the way it looks, and its two edges (across, out of the board), going round.
    const faces: [V, [number, number], [number, number]][] = [
      [n, [-w + r, t], [w - r, t]],
      [s, [w, t - r], [w, back ? -t + r : -t]],
      ...(back ? [[minus(n), [w - r, -t], [-w + r, -t]] as [V, [number, number], [number, number]]] : []),
      [minus(s), [-w, back ? -t + r : -t], [-w, t - r]],
    ];
    const rings: number[][] = [];
    for (let i = 0; i <= rows; i++) {
      const l = (i / rows - 0.5) * long, q = mix(m, a, l), ring: number[] = [];
      faces.forEach(([face, e0, e1], j) => {
        for (const [u, v] of [e0, e1]) {
          const g = face === n ? u : j === faces.length - 1 ? -w - (t - v) : j === 1 ? w + (t - v) : u + over;
          ring.push(this.point(mix(mix(q, s, u), n, v), face, l + shift, g, k));
        }
      });
      rings.push(ring);
    }
    const e = rings[0].length;
    for (let i = 0; i < rows; i++) for (let j = 0; j < e; j++) {
      if (!back && j === 3) continue; // open behind
      const q = (j + 1) % e;
      this.quad(rings[i][j], rings[i][q], rings[i + 1][q], rings[i + 1][j]);
    }
    if (ends) for (const [ring, face] of [[rings[0], minus(a)], [rings[rows], a]] as const) {
      const at = ring.map((q) => {
        const i = q * 3, { o, x, y, z } = this.f, d: V = [this.pos[i] - o[0], this.pos[i + 1] - o[1], this.pos[i + 2] - o[2]], p: V = [dot(d, x), dot(d, y), dot(d, z)];
        return this.point(p, face, this.grain[q * 4 + 1], dot(less(p, m), n) + 0.3, 0.8 * k);
      });
      for (let j = 1; j + 1 < e; j++) this.tri(at[0], at[j], at[j + 1]);
    }
  }

  /** A flat or bent sheet of `nu` by `nv` pieces: where each point is, its normal, and along and across its grain. */
  sheet(nu: number, nv: number, at: (u: number, v: number) => { p: V; n: V; g?: [number, number]; k?: number }): void {
    const first = this.count;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const { p, n, g = [0, 0], k } = at(i / nu, j / nv);
      this.point(p, n, g[0], g[1], k);
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const a = first + j * (nu + 1) + i;
      this.quad(a, a + 1, a + nu + 2, a + nu + 1);
    }
  }

  /** A sheet whose normals follow from its shape; `both`: seen from both sides. `out`: a point the first side looks away from. */
  skin(nu: number, nv: number, at: (u: number, v: number) => V, out: V, { both = false, g = (u: number, v: number): [number, number] => [u, v], k = (_u: number, _v: number) => 1 } = {}): void {
    const e = 1e-3, slope = (u: number, v: number): V => {
      const [u0, u1, v0, v1] = [Math.max(0, u - e), Math.min(1, u + e), Math.max(0, v - e), Math.min(1, v + e)];
      const n = unit(cross(less(at(u1, v), at(u0, v)), less(at(u, v1), at(u, v0))));
      return dot(n, less(at(u, v), out)) < 0 ? minus(n) : n;
    };
    this.sheet(nu, nv, (u, v) => ({ p: at(u, v), n: slope(u, v), g: g(u, v), k: k(u, v) }));
    if (both) this.sheet(nu, nv, (u, v) => ({ p: at(u, v), n: minus(slope(u, v)), g: g(u, v), k: 0.8 * k(u, v) }));
  }

  /**
   * Turned round the plumb line: `line` its outline (radius, height) from below up, over the top and down inside. `paint`
   * sets the ink from a ring on, up to the next (`soft`: running over into the next); `bend`: a ring's radius and height at
   * an angle. Its grain runs round it (`turn`: in radians instead of metres), or lies `flat` over it from its last point out.
   */
  lathe(line: Line, seg: number, { paint, bend, soft = false, turn = false, flat = false }: { paint?: (i: number, y: number, r: number) => void; bend?: (a: number, r: number, y: number) => [number, number]; soft?: boolean; turn?: boolean; flat?: boolean } = {}): void {
    const ns = line.slice(1).map(([r, y], i) => {
      const [dr, dy] = [r - line[i][0], y - line[i][1]], l = Math.hypot(dr, dy) || 1;
      return [dy / l, -dr / l];
    });
    const at = (t: number, i: number): V => {
      const [r, y] = line[i], [q, h] = bend ? bend(t, r, y) : [r, y];
      return [Math.cos(t) * q, h, Math.sin(t) * q];
    };
    /** At angle `t` of ring `i`, for the strips `of` that meet there. */
    const facing = (t: number, i: number, of: number[]): V => {
      const [x, y] = of.reduce(([u, v], k) => [u + ns[k][0], v + ns[k][1]], [0, 0]), plain = unit([Math.cos(t) * x, y, Math.sin(t) * x]);
      if (!bend || line[i][0] < 1e-6) return plain;
      const round = less(at(t + 0.01, i), at(t - 0.01, i));
      return unit(of.reduce((sum, k) => {
        const n = unit(cross(round, less(at(t, k + 1), at(t, k))));
        return mix(sum, n, dot(n, plain) < 0 ? -1 : 1);
      }, [0, 0, 0] as V));
    };
    const ink = () => ({ c: this.c, kind: this.kind, rough: this.rough, metal: this.metal, open: this.open, worn: this.worn });
    const whole = line.reduce((sum, [r, y], i) => (i ? sum + Math.hypot(r - line[i - 1][0], y - line[i - 1][1]) : 0), 0);
    let was = -1, long = 0;
    line.forEach(([r, y], i) => {
      if (i) long += Math.hypot(r - line[i - 1][0], y - line[i - 1][1]);
      const [a, b] = [Math.max(0, i - 1), Math.min(ns.length - 1, i)], before = ink();
      paint?.(i, y, r);
      const after = ink(), cut = i > 0 && !soft && (before.c !== after.c || before.kind !== after.kind), crease = ns[a][0] * ns[b][0] + ns[a][1] * ns[b][1] < 0.5;
      const first: number[] = [];
      for (const k of crease || cut ? [0, 1] : [0]) {
        if (cut) Object.assign(this, k ? after : before);
        first.push(this.count);
        for (let j = 0; j <= seg; j++) {
          const t = (j / seg) * PI * 2;
          this.point(at(t, i), facing(t, i, crease ? [k ? b : a] : [a, b]), flat ? Math.cos(t) * (whole - long) : turn ? t : t * Math.max(r, 0.02), flat ? Math.sin(t) * (whole - long) : long);
        }
      }
      if (was >= 0) for (let j = 0; j < seg; j++) {
        const [p, q] = [was + j, first[0] + j];
        if (line[i - 1][0] < 1e-6) this.tri(p, q, q + 1);
        else if (r < 1e-6) this.tri(p, p + 1, q);
        else this.quad(p, p + 1, q + 1, q);
      }
      was = first[first.length - 1];
    });
  }

  ball(m: V, r: number, seg: number, rings: number, squash = 1): void {
    this.at(m, () => this.lathe(Array.from({ length: rings + 1 }, (_, i) => [Math.sin((i / rings) * PI) * r, -Math.cos((i / rings) * PI) * r * squash] as const), seg));
  }

  /** A round bar or a cable along `line`. */
  tube(line: V[], r: number, sides: number, closed = false): void {
    const n = line.length, rings: number[] = [];
    let up: V = [0, 1, 0], long = 0;
    for (let i = 0; i < n + (closed ? 1 : 0); i++) {
      const [a, p, b] = [line[closed ? (i + n - 1) % n : Math.max(0, i - 1)], line[i % n], line[closed ? (i + 1) % n : Math.min(n - 1, i + 1)]];
      const d = unit(less(b, a));
      if (Math.abs(dot(d, up)) > 0.96) up = Math.abs(d[1]) > 0.7 ? [1, 0, 0] : [0, 1, 0];
      const s = unit(cross(d, up));
      up = unit(cross(s, d));
      if (i) long += Math.hypot(...less(p, line[i - 1]));
      rings.push(this.count);
      for (let k = 0; k <= sides; k++) {
        const t = (k / sides) * PI * 2, q = unit(mix([s[0] * Math.cos(t), s[1] * Math.cos(t), s[2] * Math.cos(t)], up, Math.sin(t)));
        this.point(mix(p, q, r), q, long, t * r);
      }
    }
    for (let i = 0; i + 1 < rings.length; i++) for (let k = 0; k < sides; k++) this.quad(rings[i] + k, rings[i] + k + 1, rings[i + 1] + k + 1, rings[i + 1] + k);
  }
}

const UP: V = [0, 1, 0], ALONG: V = [1, 0, 0], OUTWARD: V = [0, 0, 1];
/** A curve through a few points, in `n` pieces. */
function curve(pts: V[], n: number): V[] {
  const at = (i: number) => pts[Math.max(0, Math.min(pts.length - 1, i))];
  return Array.from({ length: n + 1 }, (_, k) => {
    const f = (k / n) * (pts.length - 1), i = Math.min(pts.length - 2, Math.floor(f)), t = f - i;
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    return [0, 1, 2].map((j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t ** 3)) as V;
  });
}

const STAIN = '#4b3323', DARK = '#33231a', PALE = '#a67d56', IRON = '#26262a', STEEL = '#c0c3c7', BRASS = '#b5914c', RED = '#93161c', CREAM = '#ece4d2';
const TAN = Math.tan(PITCH), TOP = COUNTER + 0.025, RIDGE_Y = RIDGE + 0.03;
/** How high the roof's boards lie from below, `z` m out of the front wall. */
const roofAt = (z: number) => RIDGE_Y - Math.abs(z + D / 2) * TAN;

/** How high the shelves hang; the last chalet's wreaths have the wall over its only one. */
const SHELVES = (goods: Goods) => (goods === 'decorations' ? [1.25] : [1.3, 1.65]);

/** The woodwork: what a chalet is without its goods. `shut`: on which sides (-1, 1) a neighbour stands a hand's breadth away. */
function hut(m: Maker, goods: Goods, shut: number[]): void {
  const { rand } = m, hw = W / 2, wide = W + OVER_SIDE * 2;
  const stain = () => ({ worn: 0.75, k: 0.72 + rand() * 0.5 });
  // The beams it stands on.
  m.ink(DARK, KIND.wood, 0.92, { worn: 0.6 });
  for (const [z, n] of [[0.012, 1], [-D - 0.012, -1]]) m.board([0, FLOOR - 0.2, z], ALONG, [0, 0, n], W + 0.07, 0.4, 0.05, { round: 0.008, rows: n > 0 ? 4 : 1, ends: true });
  for (const s of [-1, 1]) m.board([s * (hw + 0.012), FLOOR - 0.2, -D / 2], OUTWARD, [s, 0, 0], D + 0.02, 0.4, 0.05, { round: 0.008, rows: shut.includes(s) ? 1 : 3 });
  // Its walls, board by board; dark behind their joints.
  const wall = (a: V, b: V, n: V, y0: number, top: (t: number) => number, rows: number) => {
    if (!rows) {
      m.ink(STAIN, KIND.planks, 0.84, { worn: 0.5 });
      (m.half = -0.064), (m.id = rand());
      return m.sheet(4, 2, (u, v) => {
        const p = mix(a, less(b, a), u);
        return { p: [p[0], y0 + v * (top(u) - y0), p[2]], n, g: [v * (top(u) - y0), u * Math.hypot(...less(b, a))] };
      });
    }
    const long = Math.hypot(b[0] - a[0], b[2] - a[2]), way = unit([b[0] - a[0], 0, b[2] - a[2]]), cuts = [0];
    while (cuts[cuts.length - 1] < long - 0.19) cuts.push(cuts[cuts.length - 1] + 0.105 + rand() * 0.045);
    cuts.push(long);
    for (let i = 0; i + 1 < cuts.length; i++) {
      const c = (cuts[i] + cuts[i + 1]) / 2, h = top(c / long) - y0;
      m.ink(STAIN, KIND.wood, 0.84, stain());
      m.board(mix(mix(a, way, c), n, -0.013 + (rand() - 0.5) * 0.004).map((v, k) => (k === 1 ? y0 + h / 2 : v)) as V, UP, n, h, cuts[i + 1] - cuts[i] - 0.003, 0.026, { rows });
    }
    m.ink('#0d0907', KIND.plain, 1);
    m.sheet(1, 1, (u, v) => ({ p: mix(mix(a, way, u * long), n, -0.021).map((q, k) => (k === 1 ? y0 + v * (Math.min(top(0), top(1)) - y0) : q)) as V, n }));
  };
  wall([hw, 0, -D], [-hw, 0, -D], [0, 0, -1], FLOOR, () => EAVE, 1);
  for (const s of [-1, 1]) wall([s * hw, 0, -0.03], [s * hw, 0, -D], [s, 0, 0], FLOOR, (t) => roofAt(-0.03 - t * (D - 0.03)) - 0.02, shut.includes(s) ? 0 : 3);
  wall([-hw + 0.1, 0, 0], [hw - 0.1, 0, 0], OUTWARD, FLOOR, () => COUNTER - 0.03, 2);
  // Rails over the front's boards, posts, braces, and the beam the eave rests on.
  m.ink(DARK, KIND.wood, 0.86, { worn: 0.9 });
  m.board([0, 0.175, 0.008], ALONG, OUTWARD, W - 0.2, 0.1, 0.02, { rows: 4 });
  m.board([0, 0.925, 0.008], ALONG, OUTWARD, W - 0.2, 0.085, 0.02, { rows: 4 });
  for (const s of [-1, 1]) {
    m.board([s * (hw - 0.05), (FLOOR + EAVE) / 2, -0.05], UP, OUTWARD, EAVE - FLOOR, 0.1, 0.105, { round: 0.009, back: true, rows: 3 });
    m.board([s * (hw - 0.05), 1.94, 0.15], unit([0, 0.32, 0.33]), unit([0, -0.33, 0.32]), 0.47, 0.055, 0.055, { round: 0.006, back: true, rows: 2 });
  }
  m.board([0, roofAt(0.335) - 0.045, 0.335], ALONG, OUTWARD, W + 0.14, 0.085, 0.06, { round: 0.006, back: true, rows: 4, ends: true });
  // The counter: three planks, oiled, worn pale where everybody leans; and what bears it.
  for (const [i, z] of [-0.198, -0.03, 0.138].entries()) {
    m.ink('#7a5638', KIND.wood, 0.5, { worn: i === 2 ? 1 : 0.45, k: 0.9 + rand() * 0.2 });
    m.board([0, COUNTER, z], ALONG, UP, W + 0.12, 0.166, 0.05, { round: 0.006, back: i === 2, rows: 10, ends: true });
  }
  m.ink(DARK, KIND.wood, 0.86, { worn: 0.6 });
  for (const x of [-0.82, 0, 0.82]) m.board([x, 0.905, 0.085], unit([0, 0.14, 0.15]), unit([0, -0.15, 0.14]), 0.19, 0.035, 0.035, { back: true });
  // Over the opening: two boards.
  for (const y of [OPEN_TOP + 0.085, OPEN_TOP + 0.255]) {
    m.ink(DARK, KIND.wood, 0.84, { worn: 0.8, k: 1 + rand() * 0.25 });
    m.board([0, y, -0.02], ALONG, OUTWARD, W, 0.167, 0.036, { back: true, rows: 4 });
  }

  // The roof: boards seen from below, rafters, shingles, and the boards round its edge.
  for (const s of [1, -1]) {
    const reach = D / 2 + (s > 0 ? OVER_FRONT : OVER_BACK), long = reach / Math.cos(PITCH);
    const down: V = [0, -Math.sin(PITCH), s * Math.cos(PITCH)], up: V = [0, Math.cos(PITCH), s * Math.sin(PITCH)], ridge: V = [0, RIDGE_Y, -D / 2];
    const on = (x: number, l: number, lift: number): V => mix(mix([x, ridge[1], ridge[2]], down, l), up, lift);
    m.ink('#7d5b3e', KIND.planks, 0.85, { k: 0.85 });
    (m.half = -0.068), (m.id = rand());
    m.sheet(5, 4, (u, v) => ({ p: on((u - 0.5) * wide, v * long, 0), n: minus(up), g: [(u - 0.5) * wide, v * long] }));
    m.ink('#0d0a08', KIND.plain, 1).sheet(1, 1, (u, v) => ({ p: on((u - 0.5) * wide, v * long, 0.03), n: up, g: [0, 0] })); // dark between the shingles
    m.ink('#6b4c33', KIND.wood, 0.85);
    for (const x of [-1.17, -0.4, 0.4, 1.17]) m.board(on(x, long / 2, -0.035), down, minus(up), long - 0.05, 0.05, 0.07, { rows: 2 });
    // Shingles: split wood, each its own width and grey, its foot a finger's breadth proud of the ones it covers.
    const show = s > 0 ? 0.145 : 0.17, rows = Math.ceil((long - 0.06) / show);
    for (let k = 0; k < rows; k++) {
      const foot = Math.min(long + 0.018, 0.09 + (k + 1) * ((long + 0.018 - 0.09) / rows));
      for (let x = -wide / 2 - 0.004 - rand() * 0.05; x < wide / 2; ) {
        const w = (s > 0 ? 0.085 : 0.16) + rand() * 0.08, [x0, x1] = [Math.max(-wide / 2 - 0.004, x), Math.min(wide / 2 + 0.004, x + w - 0.003)];
        x += w;
        if (x1 - x0 < 0.02) continue;
        const grey = rand(), l1 = foot + (rand() - 0.5) * 0.012, l0 = l1 - show - 0.07, h = 0.059 + rand() * 0.003, tip = (rand() - 0.5) * 0.004;
        m.ink(grey < 0.55 ? '#4d4038' : grey < 0.85 ? '#594b40' : '#3b302a', KIND.wood, 0.93, { open: 1, worn: 0.4, k: 0.75 + rand() * 0.45 });
        (m.half = (x1 - x0) / 2), (m.id = rand());
        const c = (x0 + x1) / 2, n = unit(mix(up, down, 0.06)), g = rand() * 4;
        const [a, b, e, f] = ([[x0, l0, 0.047], [x1, l0, 0.047], [x1, l1, h + tip], [x0, l1, h - tip]] as const).map(([px, l, lift]) => m.point(on(px, l, lift), n, l - l1 + g, px - c));
        m.quad(a, b, e, f);
        if (s < 0) continue; // behind, their feet are too thin to see
        const under = [[x1, h + tip], [x0, h - tip], [x0, 0.047], [x1, 0.047]].map(([px, lift]) => m.point(on(px, l1, lift), down, g, px - c, 0.6));
        m.quad(under[0], under[1], under[2], under[3]);
      }
    }
    m.ink(DARK, KIND.wood, 0.88, { open: 1, worn: 0.6 });
    m.board(on(0, 0.058, 0.075), ALONG, up, wide + 0.02, 0.135, 0.02, { rows: 1, ends: true });
    for (const e of [-1, 1]) m.board(on(e * (wide / 2 + 0.017), long / 2, -0.012), down, [e, 0, 0], long + 0.03, 0.16, 0.026, { back: true, rows: 2, ends: true });
    m.board(on(0, long + 0.014, -0.018), ALONG, [0, 0, s], wide + 0.03, 0.13, 0.026, { back: true, rows: s > 0 ? 6 : 1 });
  }

  // The sign's frame, on two props.
  const foot = signFoot();
  m.ink(DARK, KIND.wood, 0.8, { open: 1, worn: 0.9 });
  m.board([0, foot + 0.15, SIGN_Z - 0.03], ALONG, OUTWARD, W - 0.12, 0.3, 0.03, { back: true, rows: 1 });
  for (const s of [-1, 1]) {
    m.board([0, foot + 0.15 + s * 0.143, SIGN_Z - 0.008], ALONG, OUTWARD, W - 0.1, 0.04, 0.05, { round: 0.006, back: true, ends: true });
    m.board([s * (W / 2 - 0.075), foot + 0.15, SIGN_Z - 0.008], UP, OUTWARD, 0.25, 0.05, 0.05, { round: 0.006, back: true });
    m.board([s * 0.7, foot + 0.16, SIGN_Z - 0.16], unit([0, 0.1, 0.24]), unit([0, 0.24, -0.1]), 0.28, 0.04, 0.03, { back: true });
  }
  if (goods === 'decorations') {
    m.ink('#8a6a34', KIND.paint, 0.5, { worn: 0.6 });
    m.board([0, 0.66, 0.006], ALONG, OUTWARD, 0.84, 0.22, 0.022, { round: 0.005 });
  }

  // Inside: pale boards on the walls, the floor, two shelves, a table at the back.
  m.indoors = 1;
  m.ink(PALE, KIND.planks, 0.72);
  (m.half = -0.062), (m.id = rand());
  const [zb, zf] = [-D + 0.042, -0.035];
  m.sheet(8, 9, (u, v) => ({ p: [(u - 0.5) * (W - 0.08), FLOOR + v * (EAVE - FLOOR), zb], n: OUTWARD, g: [(u - 0.5) * W, v * (EAVE - FLOOR)] }));
  for (const s of [-1, 1]) {
    m.id = rand();
    m.sheet(7, 9, (u, v) => {
      const z = zb + u * (zf - zb), y = FLOOR + v * (roofAt(z) - FLOOR);
      return { p: [s * (hw - 0.042), y, z], n: [-s, 0, 0], g: [z, y - FLOOR] };
    });
  }
  m.ink('#6d5038', KIND.planks, 0.8);
  (m.half = -0.07), (m.id = rand());
  m.sheet(6, 5, (u, v) => ({ p: [(u - 0.5) * (W - 0.08), FLOOR + 0.008, zb + v * (zf - zb)], n: UP, g: [(u - 0.5) * W, v * D] }));
  m.ink('#8a6543', KIND.wood, 0.66, { worn: 0.5 });
  for (const y of SHELVES(goods)) {
    m.board([0, y, -D + 0.17], ALONG, UP, W - 0.1, 0.26, 0.028, { back: true, rows: 5 });
    for (const x of [-0.93, 0, 0.93]) m.board([x, y - 0.075, -D + 0.12], unit([0, 0.13, 0.15]), unit([0, -0.15, 0.13]), 0.19, 0.025, 0.022, { back: true });
  }
  for (const [i, z] of [-0.165, 0, 0.165].entries()) m.board([0, 0.83, -D + 0.33 + z], ALONG, UP, W - 0.18, 0.163, 0.036, { rows: 3, back: i === 2 });
  m.ink('#8a6543', KIND.planks, 0.7);
  (m.half = -0.073), (m.id = rand());
  m.sheet(6, 2, (u, v) => ({ p: [(u - 0.5) * (W - 0.18), FLOOR + v * (0.81 - FLOOR), -D + 0.565], n: OUTWARD, g: [v * 0.7, (u - 0.5) * W] }));
  m.indoors = 0;
}

/** What of a chalet throws the sun's shadow: its walls, its roof, its counter and its sign as flat pieces. */
function shadows(m: Maker): void {
  const [x, b] = [W / 2 - 0.013, -D + 0.013], low = FLOOR - 0.4;
  m.shade([-x, low, b], [x, low, b], [x, EAVE, b], [-x, EAVE, b]);
  for (const s of [-x, x]) m.shade([s, low, -0.013], [s, low, b], [s, EAVE, b], [s, RIDGE, -D / 2], [s, EAVE, -0.013]);
  m.shade([-x, low, -0.013], [x, low, -0.013], [x, COUNTER, -0.013], [-x, COUNTER, -0.013]);
  m.shade([-x, OPEN_TOP, -0.02], [x, OPEN_TOP, -0.02], [x, EAVE, -0.02], [-x, EAVE, -0.02]);
  m.shade([-x - 0.06, COUNTER, -0.27], [x + 0.06, COUNTER, -0.27], [x + 0.06, COUNTER, 0.21], [-x - 0.06, COUNTER, 0.21]);
  for (const s of [-1, 1]) m.shadeBox([s * (W / 2 - 0.05), COUNTER, -0.05], 0.09, OPEN_TOP - COUNTER, 0.09);
  const edge = W / 2 + OVER_SIDE, lift = 0.03;
  for (const [s, over] of [[1, OVER_FRONT], [-1, OVER_BACK]]) {
    const z = -D / 2 + s * (D / 2 + over), y = roofAt(z) + lift;
    m.shade([-edge, RIDGE_Y + lift, -D / 2], [edge, RIDGE_Y + lift, -D / 2], [edge, y, z], [-edge, y, z]);
  }
  const foot = signFoot();
  m.shade([-W / 2 + 0.06, foot, SIGN_Z - 0.03], [W / 2 - 0.06, foot, SIGN_Z - 0.03], [W / 2 - 0.06, foot + 0.3, SIGN_Z - 0.03], [-W / 2 + 0.06, foot + 0.3, SIGN_Z - 0.03]);
}

/** The lamp over the counter, the string of bulbs on its cable, and what hangs in the garland. */
function lamps(m: Maker, shut: number[]): void {
  m.indoors = 1;
  m.ink('#17181a', KIND.plain, 0.6);
  m.tube([[0, roofAt(-0.8), -0.8], [0, 2.3, -0.8]], 0.004, 4);
  m.at([0, 2.2, -0.8], () => {
    m.ink('#1d3b2c', KIND.gloss, 0.24);
    m.lathe([[0.012, 0.115], [0.026, 0.1], [0.036, 0.075], [0.05, 0.062], [0.1, 0.034], [0.137, 0.0], [0.14, -0.004]].reverse() as unknown as Line, 20);
    m.ink('#efe9dc', KIND.bulb, 0.4, { k: 0.35 });
    m.lathe([[0.02, 0.066], [0.05, 0.055], [0.1, 0.028], [0.138, -0.004]], 20);
    m.ink('#fff0d2', KIND.bulb, 0.2);
    m.ball([0, 0.018, 0], 0.03, 10, 6);
  });
  m.indoors = 0;
  strings().forEach((all, s) => {
    const front = s === 2, hang = 0.05, line = !front && shut.includes(s * 2 - 1) ? all.slice(0, 4) : all; // between two chalets only its first few are ever seen
    m.ink('#0f1512', KIND.plain, 0.7);
    m.tube(line.map(([x, y, z]) => [x, y + hang, z] as V), 0.0032, 3);
    for (const p of line) m.at(p, () => {
      m.ink('#14171a', KIND.plain, 0.5);
      m.lathe(front ? [[0.0125, 0.017], [0.0135, 0.046], [0.005, 0.055]] : [[0.0125, 0.017], [0.012, 0.052]], front ? 6 : 4);
      m.ink('#ffe2b0', KIND.bulb, 0.12);
      m.lathe(front ? [[0, -0.0275], [0.0128, -0.0225], [0.0198, -0.0085], [0.0172, 0.007], [0.0105, 0.018]] : [[0, -0.027], [0.0185, -0.01], [0.0105, 0.018]], front ? 9 : 6);
    });
  });
  // Bows, cones and berries.
  const { a, b, sag } = FRONT;
  const on = (t: number): V => [a[0] + (b[0] - a[0]) * t, a[1] - sag * 4 * t * (1 - t), a[2]];
  for (const t of [0.012, 0.5, 0.988]) bow(m, mix(on(t), [0, 0.012, 0.062], 1), 1);
  for (const t of [0.19, 0.35, 0.69, 0.85]) {
    const p = on(t), turn = m.rand() * 6;
    if (t < 0.3 || t > 0.8) {
      const y = unit([0.3 * Math.cos(turn), -1, 0.4]);
      m.at(mix(p, [0, -0.05, 0.045], 1), () => fircone(m), unit(cross(y, OUTWARD)), y);
    }
    for (let i = 0; i < 2; i++) {
      m.ink('#a5131a', KIND.gloss, 0.2);
      m.ball(mix(p, [(i % 2 ? -0.045 : 0.03) + m.rand() * 0.02, 0.02 + m.rand() * 0.03, 0.055 + m.rand() * 0.015], 1), 0.0085, 6, 3);
    }
  }
}

/** A bow of red ribbon, `k` times as large as on the garland, facing out. */
function bow(m: Maker, o: V, k: number): void {
  m.ink(RED, KIND.cloth, 0.62);
  m.at(o, () => {
    for (const s of [-1, 1]) {
      // A loop, and a tail that hangs.
      m.skin(7, 1, (u, v) => {
        const t = u * PI * 2, w = (v - 0.5) * (0.034 + 0.012 * Math.sin(u * PI)) * k;
        return [s * (0.004 + 0.052 * Math.sin(t / 2) ** 1.3) * k, (0.018 * Math.sin(t / 2) + 0.018 * Math.sin(t)) * k + w * 0.35, w * -0.75 + (0.012 + 0.012 * Math.cos(t)) * k];
      }, [s * 0.03 * k, 0.012 * k, 0.01 * k], { both: true, g: (u, v) => [u * 0.12, v * 0.035] });
      m.skin(3, 1, (u, v) => [s * (0.006 + 0.036 * u + 0.006 * Math.sin(u * 5)) * k + (v - 0.5) * 0.03 * k, (-0.004 - 0.12 * u + (u > 0.95 ? s * (v - 0.5) * 0.03 : 0)) * k, (0.01 + 0.01 * Math.sin(u * 7 + s)) * k], [0, -0.05, -1], { both: true, g: (u, v) => [u * 0.12, v * 0.03] });
    }
    m.ball([0, 0.004 * k, 0.014 * k], 0.012 * k, 6, 3);
  });
}

/** A fir cone, its tip along the frame's own y. */
function fircone(m: Maker): void {
  m.lathe([[0.004, 0], [0.016, 0.006], [0.0125, 0.012], [0.0215, 0.017], [0.0165, 0.025], [0.022, 0.03], [0.015, 0.039], [0.0165, 0.045], [0, 0.061]], 7, {
    soft: true,
    paint: (i) => m.ink(i % 2 ? '#8a6545' : '#4a3222', KIND.plain, 0.8),
    bend: (a, r, y) => [r * (1 + 0.16 * Math.cos(a * 4.5 + y * 260)), y],
  });
}

/** An enamel mug, its foot at the origin. */
function mug(m: Maker, seg: number): void {
  const [r, h] = [0.0415, 0.088];
  m.lathe([[r * 0.86, 0], [r * 0.97, 0.007], [r, h * 0.86], [r * 1.03, h - 0.001], [r * 1.0, h + 0.0016], [r * 0.945, h - 0.003], [r * 0.93, 0.012], [0, 0.005]], seg, {
    paint: (i) => m.ink(i > 1 && i < 5 ? '#27406b' : CREAM, KIND.gloss, 0.22),
  });
  m.ink('#27406b', KIND.gloss, 0.22);
  const x = r * 0.97;
  m.tube(curve([[x, h * 0.86, 0], [x + 0.021, h * 0.85, 0], [x + 0.027, h * 0.5, 0], [x + 0.013, h * 0.2, 0], [x - 0.001, h * 0.17, 0]], 6), 0.0055, 5);
}

/** A round tin with a lid. */
function tin(m: Maker, hex: string, r: number, h: number): void {
  m.lathe([[r, 0.001], [r, h * 0.3], [r, h * 0.7], [r, h - 0.02], [r, h - 0.002], [0, h]], 9, {
    paint: (i) => (i === 1 ? m.ink(CREAM, KIND.gloss, 0.34) : i > 2 ? m.ink(BRASS, KIND.metal, 0.32, { metal: 0.8 }) : m.ink(hex, KIND.gloss, 0.34)),
  });
}

/** Which way the waffle iron's lid stands, from its hinge on. */
const LID: V = [Math.cos(1.82), Math.sin(1.82), 0];
const DOUGH = ['#a4632a', '#b87432', '#8f5222'] as const;
/** A smoutebol, `sugar`: how white it is on top. */
function smoutebol(m: Maker, at: V, r: number, sugar: number, seg = 8, rings = 5): void {
  const [a, b] = [m.rand() * 6, m.rand() * 6];
  m.ink(DOUGH[Math.floor(m.rand() * 3)], KIND.dough, 0.62, { worn: sugar, k: 0.85 + m.rand() * 0.35 });
  m.half = r;
  m.id = m.rand();
  m.at(at, () => m.lathe(Array.from({ length: rings + 1 }, (_, i) => [Math.sin((i / rings) * PI) * r, -Math.cos((i / rings) * PI) * r * 0.94] as const), seg, {
    bend: (t, q, y) => { const k = 1 + 0.08 * Math.sin(t * 2 + a) * Math.sin((y / r) * 2 + b) + 0.05 * Math.sin(t * 3 + b); return [q * k, y * k]; },
    flat: true,
  }));
}

const BAUBLES = ['#a3121a', '#c79a3e', '#c9ccd1', '#1b5f36', '#234a9c', '#7a1218'];
function bauble(m: Maker, at: V, r: number, hex: string, seg: number, rings: number, thread = 0): void {
  m.ink(hex, KIND.gloss, 0.1, { metal: 0.55 });
  // One that lies in a tray: what shows of it.
  const from = thread ? 0 : 0.36;
  m.at(at, () => m.lathe(Array.from({ length: rings + 1 }, (_, i) => from + (1 - from) * (i / rings)).map((k) => [Math.sin(k * PI) * r, -Math.cos(k * PI) * r] as const), seg));
  m.ink(BRASS, KIND.metal, 0.3, { metal: 0.9 });
  m.at([at[0], at[1] + r * 0.95, at[2]], () => m.lathe([[r * 0.2, 0], [r * 0.19, r * 0.2], [0, r * 0.21]], 5));
  if (thread) m.tube([[at[0], at[1] + r, at[2]], [at[0], at[1] + r + thread, at[2]]], 0.0012, 3);
}

/** The music box that is heard at the last one (world/marketSounds.ts), open: a brass drum, the steel comb it plucks, a crank. */
function musicBox(m: Maker): void {
  const [w, d, h] = [0.16, 0.11, 0.046], wood = () => m.ink('#5b2618', KIND.wood, 0.34, { worn: 0.2 });
  m.shadeBox([0, 0, 0], w, h, d);
  wood().board([0, h / 2 - 0.005, 0], ALONG, UP, w, d, h - 0.01, { round: 0.002, back: false, ends: true });
  for (const s of [-1, 1]) {
    m.board([0, h - 0.004, s * (d / 2 - 0.005)], ALONG, UP, w, 0.01, 0.014, { round: 0.002, ends: true });
    m.board([s * (w / 2 - 0.005), h - 0.004, 0], OUTWARD, UP, d - 0.02, 0.01, 0.014, { round: 0.002 });
  }
  // Its lid, turned up on the seller's side, a paler wood let into it.
  m.at([0, h + 0.003, -d / 2 + 0.002], () => {
    m.board([0, d / 2, -0.004], ALONG, OUTWARD, w, d, 0.008, { round: 0.002, back: true, ends: true });
    m.ink('#c39a63', KIND.wood, 0.4).board([0, d / 2, 0.0005], ALONG, OUTWARD, w - 0.05, d - 0.04, 0.002, { round: 0.0005 });
  }, ALONG, unit([0, 1, -0.26]));
  m.ink('#8f7440', KIND.metal, 0.42, { metal: 0.8 }).board([0, h - 0.009, 0], ALONG, UP, w - 0.024, d - 0.024, 0.002, { round: 0.0005 });
  m.ink(BRASS, KIND.metal, 0.26, { metal: 0.9 });
  m.tube([[-0.047, h + 0.004, -0.016], [0.047, h + 0.004, -0.016]], 0.0125, 14);
  for (const s of [-1, 1]) m.at([s * 0.047, h + 0.004, -0.016], () => m.lathe([[0.0125, -0.003], [0.0165, -0.003], [0.0165, 0.001], [0, 0.002]], 14), [0, 1, 0], [s, 0, 0]);
  m.ink(STEEL, KIND.metal, 0.24, { metal: 0.9 });
  m.board([0, h + 0.001, 0.026], ALONG, UP, 0.088, 0.014, 0.004, { round: 0.0008, ends: true });
  for (let i = 0; i < 16; i++) m.board([-0.0405 + i * 0.0054, h + 0.002, 0.0095], OUTWARD, UP, 0.023 - i * 0.0002, 0.0036, 0.0016, { round: 0.0004 });
  m.tube([[w / 2 - 0.002, h - 0.018, 0], [w / 2 + 0.014, h - 0.018, 0], [w / 2 + 0.016, h + 0.006, 0.008], [w / 2 + 0.03, h + 0.006, 0.008]], 0.0022, 5);
  m.ink('#231a16', KIND.gloss, 0.3).ball([w / 2 + 0.034, h + 0.006, 0.008], 0.0075, 7, 5);
}

/** What stands on the counter, the shelves and the table at the back. */
function wares(m: Maker, kind: Goods): void {
  const { rand } = m;
  m.indoors = 1;
  /** Boards of a crate: `w` by `h` by `d`, its foot's middle at `o`. */
  const crate = (o: V, w: number, h: number, d: number, hex = '#8d6844') => m.at(o, () => {
    m.ink(hex, KIND.wood, 0.85, { worn: 0.7 });
    const n = Math.max(2, Math.round(h / 0.09));
    for (let i = 0; i < n; i++) {
      const y = ((i + 0.5) / n) * h;
      for (const s of [-1, 1]) {
        m.board([0, y, s * (d / 2 - 0.006)], ALONG, [0, 0, s], w, h / n - 0.014, 0.011, { back: s < 0, k: 0.85 + rand() * 0.3 });
        m.board([s * (w / 2 - 0.006), y, 0], OUTWARD, [s, 0, 0], d - 0.022, h / n - 0.014, 0.011, { back: true, k: 0.85 + rand() * 0.3 });
      }
    }
    m.board([0, 0.01, 0], ALONG, UP, w - 0.03, d - 0.03, 0.01, { k: 0.6 });
  });
  const shelf = (y: number) => y + 0.014;
  if (kind === 'choco') {
    // The hotplate and the copper pot, hammered, with brass handles; its lid beside it.
    m.ink(IRON, KIND.metal, 0.5, { metal: 0.6 });
    m.at([-0.38, TOP, -0.05], () => {
      m.lathe([[0.128, 0], [0.136, 0.005], [0.134, 0.022], [0.12, 0.03], [0, 0.03]], 24);
      m.ink('#c48460', KIND.metal, 0.3, { metal: 0.95, worn: 1 });
      m.at([0, 0.03, 0], () => {
        m.lathe([[0, 0], [0.147, 0], [0.16, 0.01], [0.167, 0.03], [0.168, 0.166], [0.1725, 0.172], [0.1775, 0.178], [0.176, 0.184], [0.17, 0.186], [0.1635, 0.178], [0.1595, 0.1]], 34);
        m.ink('#3d1f12', KIND.drink, 0.16);
        m.lathe([[0.1605, 0.115], [0.153, 0.1155], [0, 0.115]], 28, { turn: true, paint: (i) => m.ink(i ? '#3d1f12' : '#8a5a38', KIND.drink, i ? 0.14 : 0.55) });
        m.ink(BRASS, KIND.metal, 0.3, { metal: 0.9 });
        for (const s of [-1, 1]) {
          m.tube(curve([[s * 0.166, 0.145, -0.042], [s * 0.196, 0.15, -0.036], [s * 0.205, 0.151, 0], [s * 0.196, 0.15, 0.036], [s * 0.166, 0.145, 0.042]], 10), 0.0062, 6);
          for (const z of [-0.042, 0.042]) m.at([s * 0.168, 0.145, z], () => m.lathe([[0.014, 0], [0.013, 0.003], [0, 0.005]], 8), [0, 1, 0], [s, 0, 0]);
        }
      });
    });
    m.at([0.72, TOP, -0.02], () => {
      m.ink('#c48460', KIND.metal, 0.3, { metal: 0.95, worn: 1 });
      m.lathe([[0.17, 0], [0.177, 0.002], [0.177, 0.007], [0.168, 0.011], [0.09, 0.02], [0, 0.024]], 30, { flat: true });
      m.ink(BRASS, KIND.metal, 0.3, { metal: 0.9 });
      m.tube(curve([[-0.032, 0.022, 0], [-0.028, 0.046, 0], [0, 0.054, 0], [0.028, 0.046, 0], [0.032, 0.022, 0]], 8), 0.0052, 6);
    });
    for (let i = 0; i < 8; i++) m.turned([0.05 + (i % 4) * 0.11, TOP, -0.12 + Math.floor(i / 4) * 0.12], rand() * 6, () => mug(m, 12));
    m.shadeRound([-0.38, TOP, -0.05], 0.15, 0.176, 0.216, 9);
    for (let i = 0; i < 8; i++) m.shadeRound([0.05 + (i % 4) * 0.11, TOP, -0.12 + Math.floor(i / 4) * 0.12], 0.04, 0.042, 0.088, 6);
    m.shadeRound([-0.85, TOP, -0.08], 0.07, 0.05, 0.188);
    m.shadeRound([-0.72, TOP, -0.19], 0.049, 0.045, 0.102);
    // An enamel jug of milk and a jar of wooden spoons at the end of the counter.
    m.turned([-0.85, TOP, -0.08], 2.4, () => {
      m.lathe([[0, 0], [0.062, 0], [0.069, 0.006], [0.072, 0.07], [0.06, 0.13], [0.047, 0.165], [0.05, 0.186], [0.053, 0.19], [0.048, 0.188], [0.044, 0.14], [0, 0.138]], 18, {
        paint: (i) => m.ink(i < 2 || i === 6 || i === 7 ? '#27406b' : i > 8 ? '#f4f1ea' : CREAM, KIND.gloss, 0.2),
        bend: (a, r, y) => [r + (y > 0.16 ? 0.026 * Math.max(0, Math.cos(a)) ** 6 : 0), y],
      });
      m.ink('#27406b', KIND.gloss, 0.22);
      m.tube(curve([[-0.048, 0.17, 0], [-0.088, 0.168, 0], [-0.1, 0.11, 0], [-0.07, 0.05, 0]], 8), 0.0065, 6);
    });
    m.at([-0.72, TOP, -0.19], () => {
      m.ink('#a4552f', KIND.gloss, 0.4);
      m.lathe([[0, 0], [0.042, 0], [0.049, 0.01], [0.049, 0.085], [0.045, 0.098], [0.048, 0.104], [0.043, 0.102], [0.041, 0.05], [0, 0.05]], 16, { paint: (i) => m.ink(i > 2 ? '#d9cbb0' : '#a4552f', KIND.gloss, 0.36) });
      m.ink('#b98d5e', KIND.wood, 0.7);
      for (const [dx, dz, l] of [[0.3, 0.1, 0.2], [-0.22, 0.28, 0.18], [0.05, -0.32, 0.21]] as const) {
        const d = unit([dx, 1, dz]);
        m.tube([[dx * 0.05, 0.05, dz * 0.05], mix([dx * 0.05, 0.05, dz * 0.05], d, l)], 0.0045, 5);
        m.at(mix([dx * 0.05, 0.05, dz * 0.05], d, l + 0.018), () => m.ball([0, 0, 0], 0.02, 8, 5, 0.35), d, unit(cross([0.2, 0, 1], d)));
      }
    });
    // Mugs on hooks under the upper shelf, tins of cocoa on both.
    for (let i = 0; i < 5; i++) {
      const x = -0.8 + i * 0.4;
      m.ink(BRASS, KIND.metal, 0.35, { metal: 0.9 });
      m.tube(curve([[x, 1.636, -D + 0.27], [x, 1.614, -D + 0.27], [x, 1.606, -D + 0.28], [x, 1.612, -D + 0.292]], 5), 0.0018, 3);
      m.at([x, 1.609, -D + 0.283], () => m.at([-0.066, -0.044, 0], () => mug(m, 8)), [0.1, -0.995, 0.05], unit([0.98, 0.1, 0.12 * (i % 2 ? 1 : -1)]));
    }
    for (const y of [1.3, 1.65]) for (let i = 0; i < 6; i++) m.turned([-0.8 + i * 0.3 + (rand() - 0.5) * 0.03, shelf(y), -D + 0.15], rand() * 6, () => tin(m, i % 2 ? '#8f1d1d' : '#1f4a37', 0.054, 0.135 + (i % 3) * 0.012));
    // A milk churn and a crate of bottles behind.
    m.at([0.55, 0.85, -D + 0.33], () => {
      m.ink(STEEL, KIND.metal, 0.36, { metal: 0.92 });
      m.lathe([[0.125, 0], [0.14, 0.008], [0.14, 0.25], [0.136, 0.275], [0.095, 0.335], [0.082, 0.35], [0.082, 0.375], [0.095, 0.385], [0.1, 0.4], [0.094, 0.412], [0.04, 0.42], [0, 0.421]], 26);
      m.tube(curve([[-0.03, 0.42, 0], [-0.028, 0.445, 0], [0.028, 0.445, 0], [0.03, 0.42, 0]], 7), 0.006, 5);
      for (const s of [-1, 1]) m.tube(curve([[s * 0.108, 0.315, -0.03], [s * 0.155, 0.33, -0.026], [s * 0.155, 0.33, 0.026], [s * 0.108, 0.315, 0.03]], 8), 0.0065, 5);
    });
    crate([-0.4, 0.85, -D + 0.33], 0.44, 0.17, 0.27);
    for (let i = 0; i < 8; i++) m.at([-0.55 + (i % 4) * 0.1, 0.865, -D + 0.27 + Math.floor(i / 4) * 0.11], () => m.lathe([[0.034, 0], [0.036, 0.13], [0.02, 0.175], [0.0155, 0.2], [0.018, 0.206], [0.018, 0.216], [0, 0.217]], 8, { paint: (i) => m.ink(i > 2 ? '#9c2a2a' : '#f3f0e8', KIND.gloss, 0.16) }));
  } else if (kind === 'waffles') {
    // The iron on a steel tray, open like a book: a waffle that is done in the one half of its plate, batter in the other.
    m.at([-0.42, TOP, -0.05], () => {
      m.ink(STEEL, KIND.metal, 0.35, { metal: 0.9 });
      m.board([0, 0.012, 0], ALONG, UP, 0.345, 0.285, 0.016, { round: 0.004, back: false, ends: true });
      m.ink('#2a2b2e', KIND.metal, 0.44, { metal: 0.35 });
      m.board([0, 0.043, 0], ALONG, UP, 0.32, 0.26, 0.048, { round: 0.008, ends: true });
      /** A cast plate with its grid. */
      const plate = (y: number, n: V) => m.ink('#1b1b1d', KIND.iron, 0.46).sheet(1, 1, (u, v) => ({ p: [(u - 0.5) * 0.282, y, (v - 0.5) * 0.222], n, g: [(u - 0.5) * 0.282, (v - 0.5) * 0.222] }));
      plate(0.0675, UP);
      m.ink('#a5161c', KIND.gloss, 0.3);
      m.at([0.12, 0.04, 0.131], () => m.lathe([[0.013, 0], [0.012, 0.008], [0, 0.009]], 9), ALONG, OUTWARD);
      // The lid, from its hinge on the left up, its grip on top.
      m.at([-0.164, 0.074, 0], () => m.at([0.164, 0, 0], () => {
        m.ink('#2a2b2e', KIND.metal, 0.44, { metal: 0.35 }).board([0, 0.021, 0], ALONG, UP, 0.32, 0.26, 0.04, { round: 0.008, back: true, ends: true });
        plate(-0.0002, minus(UP));
        m.ink('#5b3a22', KIND.wood, 0.5).tube([[0.2, 0.024, -0.05], [0.2, 0.024, 0.05]], 0.011, 8);
        m.ink(STEEL, KIND.metal, 0.35, { metal: 0.9 });
        for (const s of [-1, 1]) m.tube([[0.158, 0.024, s * 0.045], [0.2, 0.024, s * 0.045]], 0.005, 5);
      }), LID, [-LID[1], LID[0], 0]);
      m.tube([[-0.166, 0.07, -0.1], [-0.166, 0.07, 0.1]], 0.007, 6);
      m.ink('#e3c07c', KIND.dough, 0.4);
      (m.half = 0.05), (m.id = 0.4);
      m.sheet(6, 5, (u, v) => {
        const [x, z] = [(u - 0.5) * 2, (v - 0.5) * 2], out = Math.max(Math.abs(x), Math.abs(z));
        return { p: [0.066 + x * 0.058, 0.0682 + 0.0045 * (1 - out ** 6), z * 0.052], n: unit([x * 0.4 * out ** 4, 1, z * 0.4 * out ** 4]), g: [x * 0.058, z * 0.052] };
      });
    });
    /** A waffle lying down: a rounded cake, its holes drawn by the shader. */
    const waffle = (at: V, yaw: number, sugar: number) => m.turned(at, yaw, () => {
      m.ink('#b97a34', KIND.waffle, 0.7, { worn: sugar, k: 0.85 + rand() * 0.3 });
      (m.half = 0.048), (m.id = rand());
      const [x, z, h, e] = [0.057, 0.047, 0.021, 0.006];
      const ring = (r: number, y: number, n: V[]) => ([[-1, -1], [0, -1.04], [1, -1], [1.03, 0], [1, 1], [0, 1.04], [-1, 1], [-1.03, 0]] as const).map(([u, v], i) => m.point([u * (x - r), y, v * (z - r)], n[i], u * (x - r), v * (z - r)));
      const outer = [[-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0]].map(([u, v]) => unit([u, 0.1, v]));
      const a = ring(0, 0.002, outer), b = ring(0, h - e, outer), c = ring(e, h, Array.from({ length: 8 }, () => UP)), mid = m.point([0, h + 0.0006, 0], UP, 0, 0);
      for (let i = 0; i < 8; i++) {
        const q = (i + 1) % 8;
        m.quad(a[i], a[q], b[q], b[i]);
        m.quad(b[i], b[q], c[q], c[i]);
        m.tri(c[i], c[q], mid);
      }
    });
    waffle([-0.486, TOP + 0.066, -0.05], 0, 0);
    for (let s = 0; s < 3; s++) {
      const x = -0.02 + s * 0.3, n = [5, 4, 6][s];
      m.ink('#dad5c9', KIND.gloss, 0.14);
      m.at([x, TOP, -0.04], () => m.lathe([[0.075, 0], [0.085, 0.002], [0.141, 0.0165], [0.139, 0.0185], [0.135, 0.0175], [0.13, 0.0163], [0.088, 0.0065], [0, 0.0058]], 28, { paint: (i) => m.ink(i === 4 ? '#27406b' : '#dad5c9', KIND.gloss, 0.14) }));
      for (let k = 0; k < n; k++) {
        const two = k < n - 1;
        for (const d of two ? [-0.03, 0.03] : [0]) waffle([x + d * 0.9 + (rand() - 0.5) * 0.012, TOP + 0.006 + k * 0.0205, -0.04 + (rand() - 0.5) * 0.02 + (k % 2) * d * 0.2], (rand() - 0.5) * 0.5 + (k % 2 ? 1.57 : 0), k === n - 1 ? 0.9 : 0.35);
      }
    }
    m.shadeBox([-0.42, TOP, -0.05], 0.32, 0.068, 0.26);
    const [lx, ly] = [-0.594 - 0.02 * LID[1], TOP + 0.074];
    m.shade([lx, ly, -0.175], [lx, ly, 0.075], [lx + 0.31 * LID[0], ly + 0.31 * LID[1], 0.075], [lx + 0.31 * LID[0], ly + 0.31 * LID[1], -0.175]);
    for (let i = 0; i < 3; i++) m.shadeBox([-0.02 + i * 0.3, TOP, -0.04], 0.15, 0.018 + [5, 4, 6][i] * 0.0205, 0.11);
    m.shadeRound([0.86, TOP, 0.05], 0.036, 0.034, 0.138);
    m.shadeRound([-0.8, TOP, -0.14], 0.062, 0.05, 0.15);
    // Sugar in its shaker, a jar of sugar pearls.
    m.at([0.86, TOP, 0.05], () => m.lathe([[0, 0], [0.033, 0], [0.036, 0.004], [0.036, 0.1], [0.034, 0.106], [0.0365, 0.107], [0.0365, 0.12], [0.03, 0.134], [0.012, 0.141], [0, 0.1415]], 18, { paint: (i) => (i > 4 ? m.ink(STEEL, KIND.metal, 0.3, { metal: 0.92 }) : m.ink('#f6f3ec', KIND.gloss, 0.16)) }));
    m.at([-0.8, TOP, -0.14], () => m.lathe([[0, 0], [0.056, 0], [0.062, 0.006], [0.062, 0.11], [0.05, 0.125], [0.054, 0.127], [0.054, 0.142], [0.02, 0.15], [0.012, 0.156], [0.016, 0.17], [0, 0.176]], 20, { paint: (i) => (i > 4 ? m.ink('#8d6844', KIND.wood, 0.6) : m.ink(i > 2 ? '#d8dcda' : '#f3efe6', KIND.gloss, 0.14)) }));
    // Boxes of waffles with a ribbon on the shelves; flour and a bowl of batter behind.
    for (const y of [1.3, 1.65]) for (let i = 0; i < 5; i++) m.turned([-0.75 + i * 0.37, shelf(y), -D + 0.17], (rand() - 0.5) * 0.12, () => {
      const [w, h, d] = [0.25, 0.085, 0.14];
      m.ink(i % 2 ? '#d9c8a2' : '#97231f', KIND.paper, 0.75);
      m.board([0, h / 2, 0], ALONG, UP, w, d, h, { round: 0.002, ends: true });
      m.ink(i % 2 ? '#97231f' : '#d9c8a2', KIND.cloth, 0.5);
      m.board([0.03, h / 2, 0], OUTWARD, UP, d + 0.003, 0.022, h + 0.003, { round: 0.001, ends: true });
      if (i % 2 === 0) m.at([0.03, h, 0.01], () => bow(m, [0, 0, 0], 0.62), ALONG, unit([0, 0.5, -1]));
    });
    m.at([0.52, 0.85, -D + 0.33], () => {
      m.ink('#d8c9a8', KIND.cloth, 0.95);
      m.lathe([[0.001, 0], [0.13, 0.0], [0.155, 0.04], [0.15, 0.2], [0.12, 0.27], [0.075, 0.305], [0.095, 0.34], [0.1, 0.35], [0.07, 0.33], [0, 0.3]], 22, { bend: (a, r, y) => [r * (1 + 0.05 * Math.sin(a * 5 + y * 9) + (y > 0.26 ? 0.1 * Math.sin(a * 9) : 0)), y] });
    });
    m.at([-0.1, 0.85, -D + 0.33], () => {
      m.ink(STEEL, KIND.metal, 0.3, { metal: 0.92 });
      m.lathe([[0, 0], [0.08, 0], [0.15, 0.06], [0.17, 0.12], [0.176, 0.123], [0.168, 0.12], [0.16, 0.1]], 26);
      m.ink('#ead9a8', KIND.drink, 0.3);
      m.lathe([[0.161, 0.1], [0, 0.101]], 20);
    });
    crate([-0.65, 0.85, -D + 0.33], 0.36, 0.2, 0.27);
  } else if (kind === 'smoutebollen') {
    // The fryer: a steel trough, its rim folded over, a basket's handle, a dial; hot fat and what floats in it.
    m.at([-0.4, TOP, -0.06], () => {
      m.ink(STEEL, KIND.metal, 0.3, { metal: 0.92 });
      const [w, h, d] = [0.46, 0.15, 0.34];
      for (const s of [-1, 1]) {
        m.board([0, h / 2, s * (d / 2 - 0.012)], ALONG, [0, 0, s], w, h, 0.024, { round: 0.006, back: true, rows: 2, ends: true });
        m.board([s * (w / 2 - 0.012), h / 2, 0], OUTWARD, [s, 0, 0], d - 0.03, h, 0.024, { round: 0.006, back: true });
      }
      m.ink('#8a5a1e', KIND.fat, 0.06);
      (m.half = 1), (m.id = 0.3);
      m.sheet(6, 4, (u, v) => ({ p: [(u - 0.5) * 0.415, 0.139, (v - 0.5) * 0.295], n: UP, g: [(u - 0.5) * 0.415, (v - 0.5) * 0.295] }));
      m.ink(IRON, KIND.gloss, 0.35);
      m.at([0.15, 0.06, 0.171], () => m.lathe([[0.02, 0], [0.018, 0.014], [0, 0.015]], 12), ALONG, OUTWARD);
      m.ink(STEEL, KIND.metal, 0.3, { metal: 0.92 });
      for (const s of [-1, 1]) m.tube(curve([[s * 0.235, 0.115, -0.06], [s * 0.262, 0.118, -0.055], [s * 0.262, 0.118, 0.055], [s * 0.235, 0.115, 0.06]], 7), 0.0055, 5);
    });
    for (let i = 0; i < 9; i++) {
      const p: V = [-0.54 + (i % 5) * 0.07 + rand() * 0.02, TOP + 0.143, -0.13 + Math.floor(i / 5) * 0.12 + rand() * 0.03];
      smoutebol(m, p, 0.0215, 0, 9);
      // The fat seethes round it.
      m.ink('#8a5a1e', KIND.fat, 0.12);
      m.sheet(10, 1, (u, v) => {
        const [dx, dz] = [Math.cos(u * PI * 2), Math.sin(u * PI * 2)].map((q) => q * (0.019 + 0.02 * v));
        m.worn = 1 - v;
        return { p: [p[0] + dx, TOP + 0.1402 - 0.0007 * v, p[2] + dz], n: UP, g: [p[0] + dx + 0.4, p[2] + dz + 0.06] };
      });
      m.worn = 0;
    }
    // A steel bowl heaped with them, dusted white.
    m.at([0.2, TOP, -0.04], () => {
      m.ink(STEEL, KIND.metal, 0.22, { metal: 0.92 });
      m.lathe([[0, 0], [0.12, 0], [0.17, 0.03], [0.21, 0.07], [0.228, 0.108], [0.235, 0.111], [0.233, 0.115], [0.222, 0.112], [0.2, 0.07]], 28);
      m.ink('#8a5426', KIND.dough, 0.7, { worn: 0.45 }).lathe([[0.2, 0.072], [0.13, 0.112], [0.06, 0.137], [0, 0.143]], 12, { flat: true });
      // Heaped as seeds lie in a sunflower: no hole anywhere.
      for (let k = 0; k < 33; k++) {
        const a = k * 2.39996 + rand() * 0.2, r = 0.188 * Math.sqrt((k + 0.4) / 33);
        smoutebol(m, [Math.cos(a) * r, 0.086 + 0.08 * (1 - (r / 0.188) ** 2) + rand() * 0.01, Math.sin(a) * r], 0.0285, 0.55 + rand() * 0.45, 7, 4);
      }
    });
    m.shadeBox([-0.4, TOP, -0.06], 0.45, 0.147, 0.33);
    m.shadeRound([0.2, TOP, -0.04], 0.12, 0.23, 0.112, 9);
    m.shadeRound([0.2, TOP + 0.112, -0.04], 0.17, 0.08, 0.05);
    m.shadeBox([0.72, TOP + 0.118, 0], 0.31, 0.09, 0.09);
    // Paper cones in a rack with holes, more of them stacked behind.
    const cone = (o: V, h: number, r: number) => m.at(o, () => m.ink('#f0eadd', KIND.paper, 0.85, { worn: 1 }).lathe([[0.002, 0], [r, h], [r * 0.97, h - 0.001], [0.002, 0.008]], 10, {
      turn: true,
      bend: (a, q, y) => [q, y + (y > h * 0.9 ? 0.012 * Math.max(0, Math.cos(a)) : 0)],
    }));
    m.ink('#6d4a2f', KIND.wood, 0.7, { worn: 0.6 });
    m.board([0.72, TOP + 0.125, 0], ALONG, UP, 0.32, 0.12, 0.016, { back: true, ends: true });
    for (const s of [-1, 1]) m.board([0.72 + s * 0.14, TOP + 0.06, 0], UP, [s, 0, 0], 0.115, 0.1, 0.016, { back: true });
    for (let i = 0; i < 4; i++) for (let k = 0; k < 2; k++) cone([0.61 + i * 0.073, TOP + 0.045 + k * 0.016, 0], 0.175, 0.036);
    for (const y of [1.3, 1.65]) for (let i = 0; i < 6; i++) {
      const at: V = [-0.8 + i * 0.3, shelf(y), -D + 0.17];
      if ((i + (y > 1.5 ? 1 : 0)) % 2) for (let k = 0; k < 3; k++) m.at([at[0], at[1] + 0.165 + k * 0.016, at[2]], () => cone([0, 0, 0], 0.165, 0.052), ALONG, minus(UP));
      else m.turned(at, rand() * 6, () => tin(m, i % 4 ? '#c7b98f' : '#27406b', 0.062, 0.13));
    }
    m.at([0.45, 0.85, -D + 0.33], () => {
      m.ink('#e6ddc6', KIND.cloth, 0.95);
      m.lathe([[0.001, 0], [0.12, 0], [0.145, 0.04], [0.14, 0.17], [0.11, 0.23], [0.07, 0.26], [0.09, 0.29], [0.06, 0.28], [0, 0.26]], 20, { bend: (a, r, y) => [r * (1 + 0.05 * Math.sin(a * 5 + y * 9) + (y > 0.22 ? 0.1 * Math.sin(a * 9) : 0)), y] });
    });
    crate([-0.5, 0.85, -D + 0.33], 0.44, 0.22, 0.28);
  } else {
    // Trays of baubles on straw, candles of all sizes.
    for (const [t, tx] of [-0.62, -0.18].entries()) {
      m.ink('#5c3f2a', KIND.wood, 0.75, { worn: 0.8 });
      m.board([tx, TOP + 0.006, -0.05], ALONG, UP, 0.4, 0.3, 0.01, {});
      m.shadeBox([tx, TOP, -0.05], 0.4, 0.062, 0.3);
      for (const s of [-1, 1]) {
        m.board([tx, TOP + 0.026, -0.05 + s * 0.146], ALONG, [0, 0, s], 0.41, 0.05, 0.012, { back: true, ends: true });
        m.board([tx + s * 0.199, TOP + 0.026, -0.05], OUTWARD, [s, 0, 0], 0.28, 0.05, 0.012, { back: true });
      }
      for (let i = 0; i < 12; i++) bauble(m, [tx - 0.15 + (i % 4) * 0.1, TOP + 0.047 + rand() * 0.006, -0.15 + Math.floor(i / 4) * 0.1], 0.0365, BAUBLES[(i + t * 3) % 6], i > 7 ? 14 : 10, 4);
    }
    const candle = (at: V, r: number, h: number, hex: string) => m.at(at, () => {
      m.ink(hex, KIND.wax, 0.42).lathe([[r, 0], [r, h - 0.003], [r * 0.93, h], [r * 0.7, h - 0.003], [0, h - 0.005]], at[2] > -0.5 ? 14 : 8);
      m.ink('#2a2019', KIND.plain, 0.9);
      m.tube([[0, h - 0.006, 0], [0.001, h + 0.009, 0.001]], 0.0011, 3);
    });
    const wax = ['#a5161c', '#efe6cf', '#e5d6b4'];
    for (let i = 0; i < 9; i++) {
      const p: V = [0.3 + (i % 5) * 0.12, TOP, -0.12 + Math.floor(i / 5) * 0.14], r = 0.024 + rand() * 0.018, h = 0.08 + rand() * 0.18;
      candle(p, r, h, wax[i % 3]);
      m.shadeRound(p, r, r, h, 6);
    }
    for (let i = 0; i < 8; i++) candle([-0.85 + i * 0.24, shelf(1.25), -D + 0.2], 0.03, 0.12 + (i % 3) * 0.05, wax[i % 2 ? 1 : 0]);
    for (let i = 0; i < 5; i++) {
      const drop = 0.12 + (i % 2) * 0.08;
      m.shadeRound([-0.8 + i * 0.4, OPEN_TOP - drop - 0.078, 0.02], 0.03, 0.03, 0.076, 6);
      bauble(m, [-0.8 + i * 0.4, OPEN_TOP - drop - 0.04, 0.02], 0.045, BAUBLES[i % 6], 12, 8, drop - 0.005);
    }
    // Stars of thin wood between them, and on the wreaths (their twigs: `growStalls`) a bow.
    for (const [x, y] of [[-0.6, 1.93], [0.2, 1.9], [0.62, 1.94]] as const) {
      m.ink('#c79b63', KIND.wood, 0.7);
      (m.half = 0.06), (m.id = rand());
      const star = (z: number, n: V) => {
        const c = m.point([x, y, z], n), ring = Array.from({ length: 10 }, (_, i) => m.point([x + Math.sin((i / 10) * PI * 2) * (i % 2 ? 0.026 : 0.058), y + Math.cos((i / 10) * PI * 2) * (i % 2 ? 0.026 : 0.058), z], n, Math.sin(i), Math.cos(i) * 0.05));
        for (let i = 0; i < 10; i++) m.tri(c, ring[i], ring[(i + 1) % 10]);
      };
      star(0.0225, OUTWARD), star(0.0175, minus(OUTWARD));
      m.ink(BRASS, KIND.plain, 0.6);
      m.tube([[x, y + 0.055, 0.02], [x, OPEN_TOP, 0.02]], 0.001, 3);
    }
    for (const x of [-0.5, 0.5]) bow(m, [x, 1.61, -D + 0.15], 1.5);
    m.turned([MUSIC_BOX[0], TOP, MUSIC_BOX[1]], 0.16, () => musicBox(m));
    m.turned([0.3, 0.85, -D + 0.33], 0.1, () => {
      m.ink('#7a1d22', KIND.paper, 0.6);
      m.board([0, 0.14, 0], ALONG, UP, 0.42, 0.32, 0.28, { round: 0.002, ends: true });
      m.ink(BRASS, KIND.cloth, 0.4);
      m.board([0, 0.14, 0], ALONG, UP, 0.424, 0.035, 0.284, { round: 0.001, ends: true });
      m.at([0, 0.285, 0], () => bow(m, [0, 0, 0], 1.3), ALONG, unit([0, 0.4, -1]));
    });
    crate([-0.55, 0.85, -D + 0.33], 0.4, 0.2, 0.28);
  }
  m.indoors = 0;
}

/** A standing table under a stretched cover, a lantern on it. */
function table(m: Maker, red: boolean): void {
  const hex = red ? '#8c1b20' : '#e8e3d8';
  for (const [y, r0, r1, h] of [[0, 0.24, 0.1, 0.35], [0.35, 0.1, 0.08, 0.19], [0.54, 0.08, 0.1, 0.24], [0.78, 0.1, 0.175, 0.14], [0.92, 0.175, 0.39, 0.16]] as const) m.shadeRound([0, y, 0], r0, r1, h, 10);
  m.shadeBox([0, 1.1, 0], 0.11, 0.2, 0.11);
  m.ink(hex, KIND.cloth, 0.85);
  m.half = 1;
  m.lathe([[0.31, 0], [0.285, 0.05], [0.215, 0.16], [0.14, 0.33], [0.1, 0.54], [0.118, 0.78], [0.2, 0.92], [0.33, 1.035], [0.412, 1.08], [0.42, 1.092], [0.412, 1.1], [0, 1.1]], 28, {
    // Drawn out to four feet below, in long folds up to its waist.
    bend: (a, r, y) => {
      const low = 1 - smooth(0, 0.5, y), waist = smooth(0.2, 0.55, y) * (1 - smooth(0.75, 1.02, y));
      return [r * (1 + low * 0.13 * (Math.abs(Math.cos(a * 2)) ** 0.7 - 0.6) + waist * 0.05 * Math.sin(a * 12 + 1.3 * Math.sin(a * 3))), y + (y < 0.02 ? 0.03 * (1 - Math.abs(Math.cos(a * 2)) ** 0.5) : 0)];
    },
  });
  m.turned([0, 1.1, 0], 0.4, () => {
    m.ink('#19191b', KIND.metal, 0.5, { metal: 0.5 });
    m.board([0, 0.01, 0], ALONG, UP, 0.124, 0.124, 0.018, { round: 0.003, back: true, ends: true });
    m.board([0, 0.17, 0], ALONG, UP, 0.124, 0.124, 0.014, { round: 0.003, back: true, ends: true });
    for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) m.board([u * 0.053, 0.09, v * 0.053], UP, [0, 0, v], 0.15, 0.01, 0.01, { round: 0.002, back: true });
    m.open = 1;
    for (let k = 0; k < 4; k++) m.turned([0, 0.177, 0], (k * PI) / 2, () => m.sheet(1, 1, (u, v) => ({ p: [(u - 0.5) * 2 * (0.066 - 0.048 * v), 0.046 * v, 0.066 - 0.048 * v], n: unit([0, 0.048, 0.046]) })));
    m.at([0, 0.222, 0], () => m.lathe([[0.02, 0], [0.02, 0.01], [0, 0.014]], 8));
    m.open = 0;
    m.tube(curve([[-0.03, 0.225, 0], [-0.026, 0.262, 0], [0, 0.275, 0], [0.026, 0.262, 0], [0.03, 0.225, 0]], 9), 0.0028, 4);
    m.ink('#efe6cf', KIND.wax, 0.45);
    m.at([0, 0.019, 0], () => m.lathe([[0.024, 0], [0.025, 0.05], [0.022, 0.053], [0, 0.05]], 12));
  });
}

/** A bin of slats round a drum. */
function bin(m: Maker): void {
  m.shadeRound([0, 0, 0], BIN_R - 0.012, BIN_R - 0.012, 0.84, 12);
  m.ink('#141414', KIND.plain, 0.9);
  m.lathe([[BIN_R - 0.045, 0.03], [BIN_R - 0.04, 0.8]], 18);
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * PI * 2, n: V = [Math.sin(a), 0, Math.cos(a)];
    m.ink('#5a4431', KIND.wood, 0.86, { worn: 0.9, k: 0.75 + m.rand() * 0.45 });
    m.board([n[0] * (BIN_R - 0.02), 0.44, n[2] * (BIN_R - 0.02)], UP, n, 0.735, 0.072, 0.022);
  }
  m.ink('#2b2c2e', KIND.metal, 0.45, { metal: 0.7 });
  for (const h of [0.16, 0.7]) m.lathe([[BIN_R - 0.005, h - 0.013], [BIN_R - 0.005, h + 0.013]], 22);
  m.ink('#33393a', KIND.metal, 0.4, { metal: 0.6, open: 1 });
  m.lathe([[BIN_R - 0.03, 0.795], [BIN_R + 0.004, 0.795], [BIN_R + 0.006, 0.815], [BIN_R - 0.004, 0.828], [0.19, 0.862], [0.115, 0.874], [0.1, 0.84]], 22);
  // What is seen down its hole.
  m.ink('#0c0c0d', KIND.plain, 0.95).lathe([[0.1, 0.84], [0.17, 0.62], [0, 0.56]], 14);
}

/** What stands in the light's way in one chalet: flat pieces square to an axis, and its two roofs; and a neighbour's wall where there is one (`shut`). */
type Pane = { axis: 0 | 1 | 2; at: number; lo: [number, number]; hi: [number, number]; gabled?: boolean };
function panes(shut: number[], goods: Goods): Pane[] {
  const hw = W / 2, out: Pane[] = [
    { axis: 2, at: -D + 0.03, lo: [-hw, 0], hi: [hw, EAVE] },
    { axis: 2, at: -0.02, lo: [-hw, 0], hi: [hw, COUNTER] },
    { axis: 2, at: -0.02, lo: [-hw, OPEN_TOP], hi: [hw, EAVE] },
    { axis: 1, at: COUNTER, lo: [-hw - 0.06, -0.28], hi: [hw + 0.06, 0.22] },
    { axis: 1, at: FLOOR, lo: [-hw, -D], hi: [hw, 0] },
    ...SHELVES(goods).map((at): Pane => ({ axis: 1, at, lo: [-hw, -D + 0.04], hi: [hw, -D + 0.3] })),
    { axis: 1, at: 0.83, lo: [-hw, -D + 0.04], hi: [hw, -D + 0.58] },
    { axis: 2, at: -D + 0.55, lo: [-hw, 0], hi: [hw, 0.83] },
  ];
  for (const s of [-1, 1]) {
    out.push({ axis: 0, at: s * (hw - 0.025), lo: [0, -D], hi: [9, 0], gabled: true });
    if (shut.includes(s)) out.push({ axis: 0, at: s * (hw + 0.2), lo: [0, -D], hi: [9, 0], gabled: true });
  }
  return out;
}
function blocked(all: Pane[], p: V, d: V, far: number): boolean {
  for (const w of all) {
    const v = d[w.axis];
    if (Math.abs(v) < 1e-6) continue;
    const t = (w.at - p[w.axis]) / v;
    if (t < 1e-3 || t > far) continue;
    // x and y on a wall square to z, x and z on a floor, y and z on a side.
    const [i, j] = w.axis === 2 ? [0, 1] : w.axis === 1 ? [0, 2] : [1, 2];
    const [a, b] = [p[i] + d[i] * t, p[j] + d[j] * t];
    if (a > w.lo[0] && a < (w.gabled ? roofAt(b) : w.hi[0]) && b > w.lo[1] && b < w.hi[1]) return true;
  }
  for (const s of [1, -1]) {
    // The roof on this side: y = RIDGE_Y - s (z + D / 2) TAN.
    const v = d[1] + s * TAN * d[2];
    if (Math.abs(v) < 1e-6) continue;
    const t = (RIDGE_Y - s * (p[2] + D / 2) * TAN - p[1]) / v;
    if (t < 1e-3 || t > far) continue;
    const z = (p[2] + d[2] * t + D / 2) * s;
    if (z > 0 && z < D / 2 + (s > 0 ? OVER_FRONT : OVER_BACK) && Math.abs(p[0] + d[0] * t) < W / 2 + OVER_SIDE) return true;
  }
  return false;
}
/** Even directions all round. */
const ROUND: V[] = Array.from({ length: 96 }, (_, i) => {
  const y = 1 - (2 * i + 1) / 96, r = Math.sqrt(1 - y * y), a = i * 2.39996;
  return [Math.cos(a) * r, y, Math.sin(a) * r];
});
/** A chalet's lamps: where, how strong, and how near they stop growing (m²). */
const LAMPS: { p: V; k: number; soft: number }[] = [
  { p: [0, 2.17, -0.8], k: 1.05, soft: 0.45 },
  ...[-1.05, -0.63, -0.21, 0.21, 0.63, 1.05].map((x) => ({ p: [x, 1.95, 0.49] as V, k: 0.16, soft: 0.08 })),
  ...[-1, 1].flatMap((s) => [0.15, 0.5, 0.85].map((t) => ({ p: [s * 1.33, 2.02 + 0.95 * t, 0.42 - 1.35 * t] as V, k: 0.08, soft: 0.06 }))),
];

/** The sky each point from `from` on sees, and what the lamps give it. */
function lightUp(m: Maker, from: number, all: Pane[], lit: number[]): void {
  for (let i = from; i < m.count; i++) {
    const n: V = [m.nor[i * 3], m.nor[i * 3 + 1], m.nor[i * 3 + 2]], p = mix([m.pos[i * 3], m.pos[i * 3 + 1], m.pos[i * 3 + 2]], n, 0.012);
    const roof = m.made[i * 4 + 2] > 0.5;
    let sky = 1, lamp = 0;
    if (!roof) {
      let seen = 0, whole = 0;
      for (const d of ROUND) {
        const w = dot(n, d);
        if (w <= 0) continue;
        whole += w;
        if (!blocked(all, p, d, 6)) seen += w;
      }
      sky = seen / whole;
    }
    for (const l of LAMPS) {
      const d = less(l.p, p), d2 = dot(d, d), c = dot(n, d) / Math.sqrt(d2);
      if (c > 0 && !blocked(all, p, d, 0.97)) lamp += (l.k * c) / (l.soft + d2);
    }
    // What the walls throw back: a fifth of what comes in, more where little of the sky is seen.
    if (m.inside[i]) lamp += 0.16 + 0.05 * n[1];
    // Outside, under the counter, only what the paving gives back.
    else if (p[2] > -0.05 && p[1] < COUNTER) lamp += 0.12 * Math.max(0, 0.6 * n[2] - 0.4 * n[1]) * (1.3 - 0.5 * p[1]);
    lit.push(sky, lamp, m.inside[i], 0);
  }
}

/** A garland's twigs along a line, and round a wreath. */
class Twigs {
  pos: number[] = [];
  nor: number[] = [];
  uv: number[] = [];
  col: number[] = [];
  lamp: number[] = [];
  idx: number[] = [];
  private rand: () => number;

  constructor(rand: () => number) {
    this.rand = rand;
  }

  /** A twig from `at` along `d`, `long` m, its face to `up`: the end of a picture, so its needles keep their size. */
  twig(at: V, d: V, up: V, long: number, bushy: boolean, shade: number, core: V, rows: number): void {
    const { rand } = this, t = bushy ? TILES.slim : TILES.twig, share = Math.min(1, long / t.long), wide = t.wide;
    const side = unit(cross(d, up)), face = cross(side, d), first = this.pos.length / 3, flip = rand() < 0.5 ? 1 : -1, bend = (rand() - 0.35) * 0.02;
    const [r, g, b] = [0.93 + rand() * 0.12, 0.95 + rand() * 0.1, 0.9 + rand() * 0.12];
    for (let i = 0; i <= rows; i++) for (let j = -1; j <= 1; j++) {
      const f = i / rows, p = mix(mix(mix(at, d, long * f), side, j * wide * 0.5 * (bushy ? 0.72 : 1)), face, -bend * f * f - 0.01 * Math.abs(j));
      this.pos.push(...p);
      this.nor.push(...unit(mix(mix(less(p, core), face, 0.05), UP, 0.03)));
      this.uv.push(t.u + t.w * (0.5 + 0.5 * j * flip * (bushy ? 0.72 : 1)), t.v + t.h * (1 - share + share * f));
      const l = shade * (0.42 + 0.58 * f);
      this.col.push(r * l * (1 + 0.05 * f), g * l, b * l);
      this.lamp.push(0);
    }
    for (let i = 0; i < rows; i++) for (const j of [0, 1]) {
      const a = first + i * 3 + j;
      this.idx.push(a, a + 1, a + 4, a, a + 4, a + 3);
    }
  }

  /** Bound along `at(t)`: `n` twigs, all lying the same way, out of the line on every side. */
  rope(at: (t: number) => V, n: number, rows: number, open: (out: V) => boolean = () => true, big = 1): void {
    const { rand } = this;
    for (let i = 0; i < n; i++) {
      const t = (i + rand()) / n, p = at(t), along = unit(less(at(Math.min(1, t + 0.01)), at(Math.max(0, t - 0.01))));
      const ref: V = Math.abs(along[1]) > 0.9 ? ALONG : UP, x = unit(cross(along, ref)), y = cross(x, along), a = i * 2.39996 + rand() * 0.8;
      const out = mix([x[0] * Math.cos(a), x[1] * Math.cos(a), x[2] * Math.cos(a)], y, Math.sin(a));
      if (!open(out)) continue;
      const lean = 0.5 + rand() * 0.55, d = unit(mix([along[0] * Math.cos(lean), along[1] * Math.cos(lean), along[2] * Math.cos(lean)], out, Math.sin(lean)));
      this.twig(mix(p, out, 0.004), d, unit(mix(out, cross(along, out), (rand() - 0.5) * 1.6)), (0.105 + rand() * 0.055) * big, rand() < 0.55, 0.95 + rand() * 0.2, p, rows);
    }
  }
}

/** All of it. `floors`: how high the ground's highest corner lies under each chalet; `tables`, `bins`: the ground there; all from the same height as `from` (x, y, z), which everything is counted from. */
export interface Ground { from: V; floors: number[]; tables: number[]; bins: number[] }
export function growStalls({ from, floors, tables, bins }: Ground): Stalls {
  const m = new Maker(seeded(1712)), lit: number[] = [], twigs = new Twigs(seeded(2512));
  const bulbs: V[] = [];
  /** Set down in the world: turned to `face`, at (x, y, z). */
  const place = (pos: number[], nor: number[], a: number, at: V, face: number) => { // `nor` may be empty
    const [c, s] = [Math.cos(face), Math.sin(face)];
    for (let i = a * 3; i < pos.length; i += 3) {
      const [x, z] = [pos[i], pos[i + 2]];
      (pos[i] = at[0] + x * c + z * s), (pos[i + 1] += at[1]), (pos[i + 2] = at[2] - x * s + z * c);
      if (!nor.length) continue;
      const [nx, nz] = [nor[i], nor[i + 2]];
      (nor[i] = nx * c + nz * s), (nor[i + 2] = -nx * s + nz * c);
    }
  };
  CHALETS.forEach((spot, i) => {
    const a = m.count, ca = m.cast.length / 3, ta = twigs.pos.length / 3, at: V = [spot.x - from[0], floors[i] - from[1], spot.z - from[2]];
    const shut = [-1, 1].filter((s) => CHALETS[i + s]); // to its left (-1) the one before it, to its right the next
    hut(m, spot.goods, shut);
    shadows(m);
    lamps(m, shut);
    wares(m, spot.goods);
    lightUp(m, a, panes(shut, spot.goods), lit);
    place(m.pos, m.nor, a, at, spot.face);
    place(m.cast, [], ca, at, spot.face);
    const line = ({ a: p, b: q, sag }: { a: V; b: V; sag: number }) => (t: number): V => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t - sag * 4 * t * (1 - t), p[2] + (q[2] - p[2]) * t];
    twigs.rope(line(FRONT), 146, 2);
    for (const s of [-1, 1]) twigs.rope(line(gable(s)), shut.includes(s) ? 30 : 84, 1);
    if (spot.goods === 'decorations') for (const x of [-0.5, 0.5]) twigs.rope((t) => [x + 0.155 * Math.sin(t * PI * 2), 1.76 + 0.155 * Math.cos(t * PI * 2), -D + 0.09], 60, 1, (out) => out[2] > -0.35, 0.72);
    // The bulbs' light on the needles round them, the lamp's on the wreaths.
    const near = strings().flat();
    for (let v = ta; v < twigs.pos.length / 3; v++) {
      const p: V = [twigs.pos[v * 3], twigs.pos[v * 3 + 1], twigs.pos[v * 3 + 2]];
      let sum = p[2] < -D + 0.3 ? 0.26 : 0;
      for (const b of near) {
        const d = less(b, p), d2 = dot(d, d);
        if (d2 < 0.8) sum += (0.0058 / (d2 + 0.005)) * (1 - d2 / 0.8) ** 2;
      }
      twigs.lamp[v] = Math.min(1, sum);
    }
    place(twigs.pos, twigs.nor, ta, at, spot.face);
    for (const b of near) bulbs.push(b);
  });
  // The tables and the bins, out in the open: the lantern's flame on its own table, the row of lamps from afar.
  const free = (a: number, at: V, flame: boolean) => {
    for (let i = a; i < m.count; i++) {
      const p: V = [m.pos[i * 3], m.pos[i * 3 + 1], m.pos[i * 3 + 2]], n: V = [m.nor[i * 3], m.nor[i * 3 + 1], m.nor[i * 3 + 2]];
      let lamp = 0;
      if (flame) {
        const d = less([0, 1.2, 0], p), d2 = dot(d, d);
        lamp += (0.016 * Math.max(0, dot(n, d) / Math.sqrt(d2))) / (d2 + 0.006);
      }
      const far = CHALETS[0].x + 0.4 - from[0] - (at[0] + p[0]), d2 = far * far + (1.95 - p[1]) ** 2;
      lamp += (0.7 * Math.max(0, (n[0] * far + n[1] * (1.95 - p[1])) / Math.sqrt(d2))) / (0.5 + d2);
      lit.push(Math.min(1, 0.45 + 0.55 * smooth(0, 0.5, p[1] + 0.4 * Math.max(0, n[1]))) * (flame && n[1] < -0.2 ? 0.6 : 1), lamp, 0, 0);
    }
  };
  TABLES.forEach((t, i) => {
    const a = m.count, ca = m.cast.length / 3, at: V = [t.x - from[0], tables[i] - from[1], t.z - from[2]];
    table(m, i === 1);
    free(a, at, true);
    place(m.pos, m.nor, a, at, 0);
    place(m.cast, [], ca, at, 0);
  });
  BINS.forEach((b, i) => {
    const a = m.count, ca = m.cast.length / 3, at: V = [b.x - from[0], bins[i] - from[1], b.z - from[2]];
    bin(m);
    free(a, at, false);
    place(m.pos, m.nor, a, at, 0);
    place(m.cast, [], ca, at, 0);
  });
  const byte = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255))), short = (v: number) => Math.max(-32767, Math.min(32767, Math.round(v * 32767)));
  return {
    position: new Float32Array(m.pos),
    normal: Int16Array.from({ length: m.count * 4 }, (_, i) => (i % 4 === 3 ? 0 : short(m.nor[Math.floor(i / 4) * 3 + (i % 4)]))),
    tone: Uint8Array.from(m.tone, (v, i) => (i % 4 === 3 ? v : byte(Math.sqrt(v)))),
    made: Uint8Array.from(m.made, byte),
    grain: Int16Array.from(m.grain, (v, i) => short(i % 4 < 2 ? v / GRAIN : v)),
    lit: Uint8Array.from(lit, (v, i) => byte(i % 4 === 1 ? Math.sqrt(v / 2) : v)),
    index: new Uint32Array(m.idx),
    cast: new Float32Array(m.cast),
    twigs: { position: new Float32Array(twigs.pos), normal: new Float32Array(twigs.nor), uv: new Float32Array(twigs.uv), color: new Float32Array(twigs.col), lamp: new Float32Array(twigs.lamp), index: new Uint32Array(twigs.idx) },
  };
}
