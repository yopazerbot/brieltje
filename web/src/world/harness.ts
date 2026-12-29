import * as THREE from 'three';
import type { Person } from './bodyPose';

/**
 * The parachute's harness and pack on a player's back (world/parachutes.ts), cut to the body and the clothes they wear, as a
 * tailor would: measured off the figure's own mesh while it stands at rest (net/swat.ts's or net/everyday.ts's), a few
 * millimetres off the cloth, and bent with the same bones as the cloth under it. So the pack lies along the spine and goes
 * with its bend, and the straps lie flat round every shoulder, chest and thigh, a sweater's or a combat vest's. One made
 * beforehand for one body stood off the others' backs like a box, a strap hanging loose under the hips (Yoshi, 28 Dec 2026).
 *
 * Our own design, no brand's: a slim container from the neck to the small of the back with the reserve over the main, closing
 * flaps in the player's colour, padded shoulders with the rings the risers hang from, a chest strap, padded leg straps, and
 * the handle at the bottom right. Two shapes of the same points: packed, and with the main one empty (`open`).
 *
 * Space: the figure's own at rest, x to its left, y up, z ahead (world/bodyPose.ts), in metres.
 */

/** A point carried by up to four of the figure's bones. */
export interface Carried {
  at: THREE.Vector3;
  bones: string[];
  shares: number[];
}
/** The harness as drawn: packed, and with the canopy out of it. The same points and faces, in two groups: the gear, and what is in the player's colour. */
export interface Cutout {
  packed: THREE.BufferGeometry;
  open: THREE.BufferGeometry;
}
export interface Fit {
  /** As it is drawn from near by (`fine`: stitches, rounded edges), or from afar and on Low; the other one while this isn't cut yet */
  worn(fine: boolean): Cutout;
  /** Cuts the one or the other, a little at each step. */
  cut(fine: boolean): Work<void>;
  /** On the left and right shoulder: the rings the risers hang from, and where the risers come over from the pack */
  rings: [Carried, Carried];
  tops: [Carried, Carried];
  /** The middle of the main container, where the canopy comes out */
  main: Carried;
}

// sRGB, as they are drawn (vertex colours are the light's own scale).
const CORDURA = '#2c3138', PANEL = '#3a4149', TAPE = '#191c20', WEB = '#33383f', PAD = '#24282d', STITCH = '#5b636c', STEEL = '#b4bac1', RED = '#b8322a';
/** Each group of the geometry's: the gear (its own colours), and what is in the player's colour (white here). */
const GEAR = 0, ACCENT = 1;

const smooth = (a: number, b: number, x: number): number => {
  const u = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return u * u * (3 - 2 * u);
};

/**
 * Work in steps of a millisecond or two: a harness takes some fifty from the figure's measures to the last stitch, and when
 * somebody else is the first of their build to jump out, that must not hold up a picture (world/parachutes.ts sweep).
 */
export type Work<T> = Generator<void, T>;
/** The same all at once: your own, behind the start screen. */
export function whole<T>(work: Work<T>): T {
  let step = work.next();
  while (!step.done) step = work.next();
  return step.value;
}

/** The clothes on the trunk and the thighs, as points close together, each with the mesh's own point next to it; and in rows by their height. */
interface Cloth {
  at: Float32Array;
  of: Uint32Array;
  count: number;
  /** 1 for what the legs wear: the trousers, not a coat's hem or a belt's pouches hanging over them */
  legs: Uint8Array;
  /** The points in the order of their height, and where each row of ROW m begins */
  order: Uint32Array;
  rows: Uint32Array;
  geometry: THREE.BufferGeometry;
}
const ROW = 0.02;

/** Bones whose cloth the harness lies on; an arm's go along at the shoulder only. */
const TRUNK = /^(Body|Hips|Abdomen|Torso|Chest|Shoulder[LR]|UpperLeg[LR])$/;
/** An everyday person's trousers, as their mesh marks them (tools/crowd_maps.py); a soldier's are what goes with the thigh's bone. */
const TROUSERS = 3;

function* clothOf(geometry: THREE.BufferGeometry, names: string[]): Work<Cloth> {
  const place = geometry.getAttribute('restAt') ?? geometry.getAttribute('position');
  const si = geometry.getAttribute('skinIndex'), sw = geometry.getAttribute('skinWeight'), index = geometry.index!, what = geometry.getAttribute('cWhat');
  const trunk = names.map((n) => TRUNK.test(n)), thigh = names.map((n) => n.startsWith('UpperLeg'));
  const all = new Float32Array(place.count * 3), on = new Uint8Array(place.count); // on: 1 the harness lies on it, 2 trousers
  for (let i = 0; i < place.count; i++) {
    if (i % 4096 === 4095) yield;
    let share = 0, leg = 0;
    for (let c = 0; c < 4; c++) {
      const b = si.getComponent(i, c), w = sw.getComponent(i, c);
      if (trunk[b]) share += w;
      if (thigh[b]) leg += w;
    }
    [all[i * 3], all[i * 3 + 1], all[i * 3 + 2]] = [place.getX(i), place.getY(i), place.getZ(i)];
    if (share > 0.5 && all[i * 3 + 1] > 0.55) on[i] = (what ? Math.round(what.getX(i)) === TROUSERS : leg > 0.5) ? 2 : 1;
  }
  const at: number[] = [], of: number[] = [], legs: number[] = [];
  const far = (a: number, b: number) => (all[a * 3] - all[b * 3]) ** 2 + (all[a * 3 + 1] - all[b * 3 + 1]) ** 2 + (all[a * 3 + 2] - all[b * 3 + 2]) ** 2;
  let pause = 3000;
  for (let t = 0; t < index.count; t += 3) {
    if (t % 12288 === 12285 || of.length > pause) {
      pause = of.length + 3000;
      yield;
    }
    const a = index.getX(t), b = index.getX(t + 1), c = index.getX(t + 2);
    if (!on[a] || !on[b] || !on[c]) continue;
    const size = Math.sqrt(Math.max(far(a, b), far(b, c), far(c, a)));
    if (size < 0.006 && t % 9 !== 0) continue; // a finely made button or seam: some of it will do
    const n = Math.max(1, Math.min(12, Math.ceil(size / 0.012)));
    for (let i = 0; i < n; i++) for (let k = 0; k < n - i; k++) {
      const u = (i + 1 / 3) / n, v = (k + 1 / 3) / n, w = 1 - u - v;
      for (let d = 0; d < 3; d++) at.push(all[a * 3 + d] * w + all[b * 3 + d] * u + all[c * 3 + d] * v);
      const nearest = w >= u && w >= v ? a : u >= v ? b : c;
      of.push(nearest);
      legs.push(on[nearest] - 1);
    }
  }
  yield;
  const count = of.length, last = Math.ceil(2 / ROW), rows = new Uint32Array(last + 2), order = new Uint32Array(count);
  const row = (i: number) => Math.max(0, Math.min(last, Math.floor(at[i * 3 + 1] / ROW)));
  for (let i = 0; i < count; i++) rows[row(i) + 1]++;
  for (let k = 0; k <= last; k++) rows[k + 1] += rows[k];
  const next = rows.slice();
  for (let i = 0; i < count; i++) order[next[row(i)]++] = i;
  return { at: new Float32Array(at), of: new Uint32Array(of), count, legs: new Uint8Array(legs), order, rows, geometry };
}

/** The cloth's points from `low` to `high` m up. */
function between(cloth: Cloth, low: number, high: number, each: (x: number, y: number, z: number, i: number) => void): void {
  const { at, order, rows } = cloth, last = rows.length - 2;
  const from = rows[Math.max(0, Math.min(last, Math.floor(low / ROW)))], to = rows[Math.max(0, Math.min(last, Math.floor(high / ROW))) + 1];
  for (let k = from; k < to; k++) {
    const i = order[k], y = at[i * 3 + 1];
    if (y >= low && y <= high) each(at[i * 3], y, at[i * 3 + 2], i);
  }
}

/**
 * A tape measure: the cloth's furthest point out in each direction round an axis, from `low` to `high` m up. `sort` says of a
 * point where along the tape it lies (0..1) and how far out, or false for one that isn't under it. What it misses is filled
 * from beside it, and it is drawn `tight` (0..1) over the hollows as a strap is.
 */
function tape(cloth: Cloth, [low, high]: [number, number], n: number, closed: boolean, tight: number, sort: (x: number, y: number, z: number, to: { at: number; out: number }, i: number) => boolean): (u: number) => number {
  const far = new Float32Array(n).fill(-1), to = { at: 0, out: 0 };
  between(cloth, low, high, (x, y, z, i) => {
    if (!sort(x, y, z, to, i) || to.at < 0 || to.at >= 1) return;
    const k = Math.floor(to.at * n);
    if (to.out > far[k]) far[k] = to.out;
  });
  const near = (i: number) => (closed ? (i + n) % n : Math.max(0, Math.min(n - 1, i)));
  for (let pass = 0; pass < n && far.includes(-1); pass++) {
    const old = far.slice();
    for (let i = 0; i < n; i++) if (old[i] < 0) {
      const a = old[near(i - 1)], b = old[near(i + 1)];
      far[i] = a > 0 && b > 0 ? (a + b) / 2 : Math.max(a, b);
    }
  }
  const soft = far.map((_, i) => Math.max(far[i], (far[near(i - 1)] + 2 * far[i] + far[near(i + 1)]) / 4));
  const taut = soft.slice();
  for (let pass = 0; pass < 60; pass++) for (let i = 0; i < n; i++) taut[i] = Math.max(taut[i], (taut[near(i - 1)] + taut[near(i + 1)]) / 2);
  const out = soft.map((r, i) => r + (taut[i] - r) * tight);
  return (u) => {
    const x = u * n - 0.5, i = Math.floor(x), f = x - i;
    return out[near(i)] * (1 - f) + out[near(i + 1)] * f;
  };
}

/** Collects the harness's faces: corners with their colour, in two groups. */
class Cut {
  readonly fine: boolean;
  at: number[] = [];
  bent: number[] = [];
  colour: number[] = [];
  faces: [number[], number[]] = [[], []];
  /** What each point goes with: the cloth under this place (three numbers in `knots`, and 1 for the trousers only), or the back as a whole (-1: the pack) */
  with: number[] = [];
  knots: number[] = [];
  private knot = -1;
  private c = new THREE.Color();
  constructor(fine: boolean) {
    this.fine = fine;
  }

  /** The points from here on go with the cloth at `p`, all alike: a strap bends along its length, not across. */
  tie(p: THREE.Vector3 | null, legs = false): void {
    this.knot = p ? this.knots.push(p.x, p.y, p.z, legs ? 1 : 0) / 4 - 1 : -1;
  }

  /** A point: where it is packed, and with the main container empty. */
  point(p: THREE.Vector3, colour: string | null, shade = 1, empty: THREE.Vector3 = p): number {
    this.at.push(p.x, p.y, p.z);
    this.bent.push(empty.x, empty.y, empty.z);
    if (colour) this.c.set(colour);
    else this.c.setRGB(1, 1, 1);
    this.colour.push(this.c.r * shade, this.c.g * shade, this.c.b * shade, 1); // four, as the parachute's own: one shader for both
    return this.with.push(this.knot) - 1;
  }

  quad(a: number, b: number, c: number, d: number, group = GEAR): void {
    this.faces[group].push(a, b, c, a, c, d);
  }

  /** Rows of points joined up: `rows[i][k]`, the outside on the side from which they run anticlockwise. */
  sheet(rows: number[][], group = GEAR, flip = false): void {
    for (let i = 0; i + 1 < rows.length; i++) for (let k = 0; k + 1 < rows[i].length; k++) {
      if (flip) this.quad(rows[i][k], rows[i + 1][k], rows[i + 1][k + 1], rows[i][k + 1], group);
      else this.quad(rows[i][k], rows[i][k + 1], rows[i + 1][k + 1], rows[i + 1][k], group);
    }
  }
}

interface Station {
  at: THREE.Vector3;
  /** Out of the cloth */
  out: THREE.Vector3;
}
const _t = new THREE.Vector3(), _b = new THREE.Vector3(), _p = new THREE.Vector3();

/**
 * A strap along `path` (points on the cloth, and which way is out there): `width(u)` wide and `thick(u)` high over it, its edges
 * going down into the cloth. A lighter row of stitches runs along each edge.
 */
function strap(cut: Cut, path: Station[], width: (u: number) => number, thick: (u: number) => number, colour: string | null, closed = false, group = GEAR, edge = STITCH, legs = false): void {
  if (!cut.fine) path = path.filter((_, i) => i % 2 === 0 || (!closed && i === path.length - 1));
  const n = path.length, rows: number[][] = [];
  const last = closed ? n : n - 1;
  for (let i = 0; i <= last; i++) {
    const s = path[i % n], u = i / last;
    const a = path[closed ? (i + n - 1) % n : Math.max(0, i - 1)].at, b = path[closed ? (i + 1) % n : Math.min(n - 1, i + 1)].at;
    _t.copy(b).sub(a).normalize();
    _b.crossVectors(_t, s.out).normalize();
    const w = width(u) / 2, h = thick(u);
    cut.tie(s.at, legs);
    const at = (side: number, up: number) => _p.copy(s.at).addScaledVector(_b, side * w).addScaledVector(s.out, up);
    if (!cut.fine) rows.push([cut.point(at(-1.02, -0.006), colour, 0.45), cut.point(at(-0.93, h), colour), cut.point(at(0.93, h), colour), cut.point(at(1.02, -0.006), colour, 0.45)]);
    else rows.push([
      cut.point(at(-1.02, -0.006), colour, 0.45), cut.point(at(-1, h * 0.75), colour, 0.8),
      cut.point(at(-0.93, h), colour), cut.point(at(-0.8, h * 1.04), edge && group === GEAR ? edge : colour, 0.9), cut.point(at(-0.68, h * 1.06), colour),
      cut.point(at(0.68, h * 1.06), colour), cut.point(at(0.8, h * 1.04), edge && group === GEAR ? edge : colour, 0.9), cut.point(at(0.93, h), colour),
      cut.point(at(1, h * 0.75), colour, 0.8), cut.point(at(1.02, -0.006), colour, 0.45),
    ]);
  }
  cut.sheet(rows, group);
  if (!closed) for (const [row, flip] of [[rows[0], false], [rows[last], true]] as const) {
    // The ends, turned under.
    for (let k = 1; k + 2 < row.length; k++) flip ? cut.faces[group].push(row[0], row[k + 1], row[k]) : cut.faces[group].push(row[0], row[k], row[k + 1]);
  }
}

/** Which way is out of the cloth along a path: square to it, on the side away from `from`. */
function outOf(points: THREE.Vector3[], from: (i: number) => THREE.Vector3, closed = false): Station[] {
  const n = points.length;
  return points.map((at, i) => {
    const a = points[closed ? (i + n - 1) % n : Math.max(0, i - 1)], b = points[closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
    _t.copy(b).sub(a).normalize();
    const out = at.clone().sub(from(i));
    out.addScaledVector(_t, -out.dot(_t)).normalize();
    return { at, out };
  });
}

/** A flat ring standing on the cloth. */
function ring(cut: Cut, c: THREE.Vector3, out: THREE.Vector3, up: THREE.Vector3, r: number, thick: number, colour: string, squash = 1): void {
  const n = cut.fine ? 14 : 8, m = cut.fine ? 5 : 3, rows: number[][] = [];
  const side = new THREE.Vector3().crossVectors(up, out).normalize();
  cut.tie(c);
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2, d = side.clone().multiplyScalar(Math.cos(a)).addScaledVector(up, Math.sin(a) * squash), row: number[] = [];
    for (let k = 0; k <= m; k++) {
      const b = (k / m) * Math.PI * 2;
      row.push(cut.point(_p.copy(c).addScaledVector(d, r + thick * Math.cos(b)).addScaledVector(out, thick * Math.sin(b)), colour, 0.75 + 0.35 * Math.sin(b)));
    }
    rows.push(row);
  }
  cut.sheet(rows, GEAR, true);
}

/** Takes the figure's measures once, and cuts the harness by them. */
function* tailor(geometry: THREE.BufferGeometry, person: Person): Work<Fit> {
  const names = person.skeleton.bones.map((b) => b.name);
  const cloth = yield* clothOf(geometry, names);
  yield;
  const sh = person.restOf('UpperArmL'), neck = person.restOf('Neck'), hips = person.restOf('Hips'), leg = person.restOf('UpperLegL');

  // ---- The back: how far it comes out at each place, across and up.
  const TOP = neck.y - 0.045, LOW = hips.y + 0.015, W = 0.15;
  const NX = 15, NY = 30, bottom = LOW - 0.05, tall = TOP + 0.06 - bottom;
  const back = new Float32Array(NX * NY).fill(1);
  between(cloth, bottom, bottom + tall, (x, y, z) => {
    const kx = Math.floor((x / W / 2 + 0.5) * NX), ky = Math.min(NY - 1, Math.floor(((y - bottom) / tall) * NY));
    if (kx >= 0 && kx < NX && z <= 0.03 && z < back[ky * NX + kx]) back[ky * NX + kx] = z;
  });
  for (let ky = 0; ky < NY; ky++) for (let kx = 0; kx < NX; kx++) if (back[ky * NX + kx] === 1) {
    let best = -0.08, d = 1e9;
    for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
      const e = (i - kx) ** 2 + (j - ky) ** 2;
      if (back[j * NX + i] < 1 && e < d) (d = e), (best = back[j * NX + i]);
    }
    back[ky * NX + kx] = best;
  }
  yield;
  /** The pack's side on the back: soft over the shoulder blades and the hollow of the back, never inside the cloth. */
  const board = back.slice();
  for (let pass = 0; pass < 14; pass++) {
    const old = board.slice();
    for (let ky = 0; ky < NY; ky++) for (let kx = 0; kx < NX; kx++) {
      const g = (i: number, j: number) => old[Math.max(0, Math.min(NY - 1, j)) * NX + Math.max(0, Math.min(NX - 1, i))];
      const mean = (g(kx - 1, ky) + g(kx + 1, ky) + g(kx, ky - 1) + g(kx, ky + 1) + 2 * g(kx, ky)) / 6;
      board[ky * NX + kx] = Math.min(mean, back[ky * NX + kx]);
    }
  }
  const lay = (field: Float32Array, x: number, y: number): number => {
    const fx = Math.max(0, Math.min(NX - 1.001, (x / W / 2 + 0.5) * NX - 0.5)), fy = Math.max(0, Math.min(NY - 1.001, ((y - bottom) / tall) * NY - 0.5));
    const i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j;
    const g = (a: number, b: number) => field[Math.min(NY - 1, b) * NX + Math.min(NX - 1, a)];
    return (g(i, j) * (1 - u) + g(i + 1, j) * u) * (1 - v) + (g(i, j + 1) * (1 - u) + g(i + 1, j + 1) * u) * v;
  };

  // ---- The pack: across (u -1 .. 1, his left at 1) and down (v 0 .. 1).
  const HALF = (v: number) => (0.098 + 0.026 * smooth(0, 0.24, v) - 0.008 * Math.exp(-(((v - 0.44) / 0.05) ** 2)) - 0.016 * smooth(0.86, 1, v)) * (sh.x / 0.186) ** 0.35;
  const tray = (v: number, full: number) => {
    const reserve = 0.056 * smooth(-0.1, 0.14, v) * (1 - smooth(0.4, 0.5, v));
    const main = 0.07 * full * smooth(0.4, 0.56, v) * (1 - 0.45 * smooth(0.8, 1.04, v));
    return 0.014 + reserve + main;
  };
  /** A point of the pack: `lift` m over its cloth. */
  const pack = (u: number, v: number, lift: number, full: number, out: THREE.Vector3): THREE.Vector3 => {
    const x = u * HALF(v), y = TOP + (LOW - TOP) * v;
    const round = Math.max(0, 1 - Math.abs(u) ** 4.2) ** (1 / 2.4);
    const h = tray(v, full) * round;
    // Out of the back: mostly behind, and a little up or down with its slope.
    const e = 0.02, sy = (lay(board, x, y + e) - lay(board, x, y - e)) / (2 * e), n = Math.hypot(1, sy);
    const d = h + lift;
    return out.set(x, y + (sy / n) * d, lay(board, x, y) - d / n);
  };

  // ---- The straps' ways over the body, the left one's and the right one's.
  const at0 = new THREE.Vector3(0, sh.y - 0.2, 0);
  const lane = sh.x * 0.635; // between the neck and the shoulder's joint
  const wide = sh.x / 0.186;
  /** How far aside it runs, by where along it is (degrees round from straight ahead, over the top). */
  const aside = (a: number) => lane + 0.018 * smooth(-10, -62, a) + 0.008 * smooth(40, -10, a) - 0.018 * smooth(95, 150, a);
  const low = (y: number) => aside((Math.atan2(y - at0.y, 0.12) * 180) / Math.PI);
  const FROM = -20, TO = 170, HEM = leg.y - 0.03, UP = at0.y + 0.09;
  const y0 = hips.y + 0.035, y1 = sh.y - 0.15; // the strap round the side to the pack, and the one over the chest
  const PAD_FROM = 34, PAD_TO = 126;
  const padded = (a: number) => 0.0055 + 0.0085 * Math.max(0, Math.sin(Math.PI * smooth(28, 74, a) * 0.5)) * (1 - 0.6 * smooth(96, 124, a));
  yield;
  const sides: { s: number; waist: Station[]; main: Station[]; pad: Station[]; stripe: Station[]; rings: Station[]; top: THREE.Vector3; handle: Station[]; thigh: Station[][] }[] = [];
  for (const s of [1, -1]) {
    const over = tape(cloth, [at0.y - 0.12, sh.y + 0.2], 62, false, 0.25, (x, y, z, to) => {
      const a = (Math.atan2(y - at0.y, z - at0.z) * 180) / Math.PI, deg = a < -90 ? a + 360 : a;
      to.at = (deg - FROM) / (TO - FROM);
      to.out = Math.hypot(y - at0.y, z - at0.z);
      return Math.abs(x * s - aside(deg)) < 0.022;
    });
    const spot = (a: number, off: number) => {
      const r = over((a - FROM) / (TO - FROM)) + off, k = (a * Math.PI) / 180;
      return new THREE.Vector3(s * aside(a), at0.y + r * Math.sin(k), at0.z + r * Math.cos(k));
    };
    const run = (from: number, to: number, n: number, off: (a: number) => number) => outOf(Array.from({ length: n }, (_, i) => {
      const a = from + ((to - from) * i) / (n - 1);
      return spot(a, off(a));
    }), () => new THREE.Vector3(s * lane * 0.8, at0.y, at0.z));
    yield;
    // Up the front from the leg strap on, then round over the shoulder.
    const chest = tape(cloth, [HEM - 0.03, UP], 24, false, 0.3, (x, y, z, to) => {
      to.at = (y - HEM + 0.03) / (UP + 0.03 - HEM);
      to.out = z + 1;
      return z > 0 && Math.abs(x * s - low(y)) < 0.022;
    });
    const front = Array.from({ length: 14 }, (_, i) => {
      const y = HEM + ((at0.y - 0.02 - HEM) * i) / 13;
      return new THREE.Vector3(s * low(y), y, chest((y - HEM + 0.03) / (UP + 0.03 - HEM)) - 1 + 0.001);
    });
    const main = [...front, ...Array.from({ length: 13 }, (_, i) => spot(4 + (i * 58) / 12, 0.001))];
    yield;
    // Round the thigh, higher at the hip than between the legs.
    const c = new THREE.Vector3(s * leg.x, leg.y - 0.062, leg.z - 0.005);
    const ex = new THREE.Vector3(s * 0.84, 0.54, 0).normalize(), ez = new THREE.Vector3(-s * 0.03, 0.16, 1).normalize(), en = new THREE.Vector3().crossVectors(ez, ex).normalize();
    const HANGS = 36, hangs = new Float32Array(HANGS).fill(9);
    const loop = tape(cloth, [c.y - 0.2, c.y + 0.2], 34, true, 0.35, (x, y, z, to, i) => {
      const off = Math.abs(_p.set(x, y, z).sub(c).dot(en));
      if (x * s < 0.004 || off > 0.034) return false;
      const a = _p.dot(ex), b = _p.dot(ez);
      to.at = (Math.atan2(b, a) / Math.PI / 2 + 1) % 1;
      to.out = Math.hypot(a, b);
      if (cloth.legs[i]) return off < 0.02;
      const k = Math.floor(to.at * HANGS);
      hangs[k] = Math.min(hangs[k], to.out); // a coat's hem, a pouch: the strap goes under it
      return false;
    });
    const thigh = (off: number) => outOf(Array.from({ length: 30 }, (_, i) => {
      const a = (i / 30) * Math.PI * 2, on = loop(i / 30), r = Math.max(on - 0.006, Math.min(on, hangs[Math.floor((i / 30) * HANGS)] - 0.016)) + off;
      return c.clone().addScaledVector(ex, Math.cos(a) * r).addScaledVector(ez, Math.sin(a) * r);
    }), () => c, true);
    yield;
    // Round the side from the front strap to the bottom of the pack.
    const side = tape(cloth, [y0 - 0.02, y0 + 0.02], 40, false, 0.5, (x, _y, z, to) => {
      to.at = Math.atan2(x * s, z) / Math.PI;
      to.out = Math.hypot(x, z);
      return x * s > -0.02;
    });
    const axis = new THREE.Vector3(0, y0, 0);
    const waist = outOf(Array.from({ length: 16 }, (_, i) => {
      const u = 0.24 + (0.62 * i) / 15, a = u * Math.PI, r = side(u) + 0.001;
      return new THREE.Vector3(s * Math.sin(a) * r, y0 + 0.015 * smooth(0.3, 0.86, u), Math.cos(a) * r);
    }), () => axis);
    sides.push({
      s, waist, main: outOf(main, (i) => new THREE.Vector3(s * lane * 0.8, Math.min(at0.y, main[i].y), at0.z)),
      pad: run(PAD_FROM, PAD_TO, 20, () => 0.002), stripe: run(58, PAD_TO, 14, (a) => 0.003 + padded(a) * 1.06), rings: run(33, 50, 3, () => 0.011), top: spot(96, 0.02),
      handle: outOf(front.slice(9, 12).map((p) => p.clone().setZ(p.z + 0.006)), (i) => new THREE.Vector3(s * lane * 0.8, front[9 + i].y, 0)), thigh: [thigh(0.001), thigh(0.0085)],
    });
    yield;
  }
  const bust = tape(cloth, [y1 - 0.016, y1 + 0.016], 24, false, 1, (x, _y, z, to) => {
    to.at = x / 0.3 + 0.5;
    to.out = z + 1;
    return z > 0;
  });
  const chest = outOf(Array.from({ length: 13 }, (_, i) => {
    const x = (lane + 0.012) * (i / 6 - 1);
    return new THREE.Vector3(x, y1, bust(x / 0.3 + 0.5) - 1 + 0.006);
  }), (i) => new THREE.Vector3((lane + 0.012) * (i / 6 - 1) * 0.6, y1, 0));
  yield;
  const carry = yield* carriers(cloth, names, { top: TOP, low: LOW });

  const cutout = function* (fine: boolean): Work<Cutout> {
  const cut = new Cut(fine);
  const P = new THREE.Vector3(), Q = new THREE.Vector3();
  const US = fine ? [-1, -0.985, -0.94, -0.86, -0.74, -0.55, -0.3, 0, 0.3, 0.55, 0.74, 0.86, 0.94, 0.985, 1] : [-1, -0.94, -0.74, 0, 0.74, 0.94, 1];
  const down = fine ? 24 : 9, VS = Array.from({ length: down + 1 }, (_, i) => i / down);
  const rows: number[][] = [];
  for (const v of VS) {
    rows.push([-1, ...US, 1].map((u, k) => {
      const skirt = k === 0 || k === US.length + 1;
      if (skirt) {
        const x = u * HALF(v) * 1.01, y = TOP + (LOW - TOP) * v;
        P.set(x, y, lay(back, x, y) + 0.012);
        return cut.point(P, TAPE, 0.4);
      }
      // Dark where it meets the back and in the seam between the two containers.
      const shade = (0.5 + 0.5 * smooth(1, 0.8, Math.abs(u))) * (1 - 0.4 * Math.exp(-(((v - 0.45) / 0.022) ** 2)));
      const tapeAt = Math.abs(Math.abs(u) - 0.94) < 0.03;
      return cut.point(pack(u, v, 0, 1, P), tapeAt ? TAPE : CORDURA, shade, pack(u, v, 0, 0.12, Q));
    }));
  }
  cut.sheet(rows);
  yield;
  // The ends, rounded off onto the back.
  for (const [row, v, flip] of [[rows[0], 0, true], [rows[rows.length - 1], 1, false]] as const) {
    const under = row.map((_, k) => {
      const u = [-1, ...US, 1][k], x = u * HALF(v) * 0.94, y = TOP + (LOW - TOP) * v + (v ? -0.008 : 0.008);
      return cut.point(P.set(x, y, lay(back, x, y) + 0.012), TAPE, 0.4);
    });
    cut.sheet([row, under], GEAR, flip);
  }
  // The pad on the body's side: two cushions, a channel between them. On a back nobody sees it. On the ground with its straps
  // up you looked right through the pack without it.
  const IN = fine ? [-1, -0.88, -0.5, -0.12, 0, 0.12, 0.5, 0.88, 1] : [-1, 0, 1];
  cut.sheet(VS.filter((_, i) => i % (fine ? 2 : 3) === 0).map((v) => IN.map((u) => {
    const x = u * HALF(v) * 1.01, y = TOP + (LOW - TOP) * v, soft = !fine || (Math.abs(u) > 0.1 && Math.abs(u) < 0.9);
    return cut.point(P.set(x, y, lay(back, x, y) + 0.012), soft ? CORDURA : TAPE, soft ? 0.85 + 0.3 * Math.sin(v * Math.PI) : 0.6);
  })), GEAR, true);
  /** A flap on the pack: a panel a few millimetres over it, from u0 to u1 across and v0 to v1 down, its corners cut by `corner`. */
  const flap = (u0: number, u1: number, v0: number, v1: number, lift: number, colour: string | null, taper = 0, shut = true): void => {
    const group = colour ? GEAR : ACCENT, nu = fine ? 8 : 2, nv = fine ? 8 : 5, all: number[][] = [];
    for (let j = -1; j <= nv + 1; j++) {
      const row: number[] = [], jj = Math.max(0, Math.min(nv, j)) / nv;
      for (let i = -1; i <= nu + 1; i++) {
        const ii = Math.max(0, Math.min(nu, i)) / nu, rim = i < 0 || j < 0 || i > nu || j > nv;
        const mid = (u0 + u1) / 2, k = 1 - taper * jj, u = mid + (u0 + (u1 - u0) * ii - mid) * k, v = v0 + (v1 - v0) * jj;
        const edge = Math.min(ii, 1 - ii, jj, 1 - jj) < 0.001;
        const h = rim ? -0.003 : lift * (edge ? 0.8 : 1);
        // Open, the main container's flaps lie back a little.
        const loose = shut ? 0 : 0.012 * Math.sin(jj * Math.PI) + 0.01 * jj;
        row.push(cut.point(pack(u, v, h, 1, P), colour, rim ? 0.35 : edge ? 0.72 : 1, pack(u, v, h + (rim ? 0 : loose), 0.12, Q)));
      }
      all.push(row);
    }
    cut.sheet(all, group);
  };
  yield;
  // The reserve: its top flap in the player's colour, the pin's cover on it, the side panels.
  if (fine) flap(-0.9, 0.9, 0.05, 0.395, 0.0045, PANEL);
  flap(-0.56, 0.56, 0.03, 0.385, 0.009, null, 0.34);
  if (fine) flap(-0.23, 0.23, 0.17, 0.405, 0.0135, CORDURA, 0.2);
  yield;
  // The main one: two flaps from the sides, one over them, a stripe in the player's colour down each side.
  if (fine) flap(-0.9, 0.9, 0.51, 0.95, 0.0045, PANEL, 0, false);
  flap(-0.86, -0.64, 0.525, 0.94, 0.0085, null, 0, false);
  flap(0.64, 0.86, 0.525, 0.94, 0.0085, null, 0, false);
  if (fine) flap(-0.4, 0.4, 0.5, 0.76, 0.0115, CORDURA, 0.45, false);

  for (const { s, main, pad, stripe, rings, handle, thigh, waist } of sides) {
    yield;
    // The main strap, and the pad over the shoulder on top of it.
    strap(cut, main, () => 0.044 * wide, () => 0.0045, WEB);
    strap(cut, pad, (u) => (0.048 + 0.018 * smooth(0, 0.4, u)) * wide, (u) => padded(PAD_FROM + (PAD_TO - PAD_FROM) * u), PAD, false, GEAR, TAPE);
    if (fine) strap(cut, stripe, () => 0.02 * wide, () => 0.002, null, false, ACCENT);
    // The rings at the front of the shoulder.
    const [r0, r1, r2] = rings, up = r2.at.clone().sub(r0.at).normalize();
    ring(cut, r0.at, r0.out, up, 0.021, 0.0042, STEEL, 0.8);
    if (fine) ring(cut, r1.at, r1.out, up, 0.0135, 0.003, STEEL, 0.8);
    if (fine) ring(cut, r2.at.clone().addScaledVector(up, -0.006), r2.out, up, 0.0085, 0.0022, STEEL, 0.8);
    // The handles on the chest: the reserve's ring on the left, the red pillow on the right.
    const [h0, h1, h2] = handle;
    if (s > 0) ring(cut, h1.at.clone().addScaledVector(h1.out, 0.006), h1.out, h2.at.clone().sub(h0.at).normalize(), 0.023, 0.0045, STEEL, 1.15);
    else strap(cut, handle, () => 0.036, () => 0.016, RED, false, GEAR, '');
    // Round the thigh, padded; and round the side to the pack.
    strap(cut, thigh[0], () => 0.062 * wide, () => 0.008, PAD, true, GEAR, '', true);
    if (fine) strap(cut, thigh[1], () => 0.034 * wide, () => 0.0035, WEB, true, GEAR, STITCH, true);
    strap(cut, waist, () => 0.036 * wide, () => 0.004, WEB);
  }
  // The chest strap, taut from one side to the other, and its buckle.
  strap(cut, chest, () => 0.026, () => 0.0035, WEB);
  if (fine) strap(cut, chest.slice(5, 8), () => 0.034, () => 0.0075, STEEL, false, GEAR, '');
  // The handle at the bottom of the pack on the right.
  const grip = pack(-0.86, 0.9, 0.012, 1, new THREE.Vector3());
  strap(cut, outOf([0, 1, 2, 3].map((k) => new THREE.Vector3(grip.x - 0.012 + 0.003 * Math.sin(k), grip.y + 0.034 - 0.02 * k, grip.z)), () => new THREE.Vector3(0, grip.y, 0)), () => 0.022, () => 0.016, RED, false, GEAR, '');
  yield;
  return yield* sew(cut, carry);
  };

  const made: [Cutout | null, Cutout | null] = [null, null];
  const main = pack(0, 0.72, 0, 1, new THREE.Vector3());
  const carried = (at: THREE.Vector3, [b, w]: Weights): Carried => ({ at, bones: b.map((k) => names[k]), shares: w });
  const on = (at: THREE.Vector3) => carried(at, carry.cloth(at.x, at.y, at.z));
  return {
    worn: (fine) => made[fine ? 1 : 0] ?? made[fine ? 0 : 1] ?? (made[fine ? 1 : 0] = whole(cutout(fine))),
    *cut(fine) {
      const k = fine ? 1 : 0;
      if (made[k]) return;
      const done = yield* cutout(fine);
      made[k] ??= done;
    },
    rings: sides.map(({ rings: [, r] }) => on(r.at.clone().addScaledVector(r.out, 0.004))) as [Carried, Carried],
    tops: sides.map(({ top }) => on(top)) as [Carried, Carried],
    main: carried(main, carry.back(main.y)),
  };
}

/** Up to four bones and their shares. */
type Weights = [number[], number[]];

interface Carry {
  cloth(x: number, y: number, z: number, legs?: boolean): Weights;
  back(y: number): Weights;
}

/** Which bones carry something worn: by the cloth right under it (the trousers only, for a leg's), or as the back goes at its height. */
function* carriers(cloth: Cloth, names: string[], ends: { top: number; low: number }): Work<Carry> {
  const { geometry } = cloth;
  const si = geometry.getAttribute('skinIndex'), sw = geometry.getAttribute('skinWeight');
  const trunk = names.map((n) => TRUNK.test(n)), chest = names.indexOf('Chest');
  const total = new Float32Array(names.length);
  /** What an arm has of a point goes to the chest. */
  const add = (i: number, by: number) => {
    const v = cloth.of[i];
    for (let c = 0; c < 4; c++) {
      const b = si.getComponent(v, c);
      total[trunk[b] ? b : chest] += sw.getComponent(v, c) * by;
    }
  };
  const four = (): Weights => {
    const best: number[] = [];
    for (let b = 0; b < total.length; b++) if (total[b] > 0) best.push(b);
    if (!best.length) return [[chest, chest, chest, chest], [1, 0, 0, 0]];
    best.sort((a, b) => total[b] - total[a]).splice(4);
    const sum = best.reduce((a, b) => a + total[b], 0), shares = best.map((b) => total[b] / sum);
    while (best.length < 4) best.push(best[0]), shares.push(0);
    return [best, shares];
  };
  // The pack goes with the middle of the back at its height, so it bends but doesn't wring.
  const N = 24, spine: Weights[] = [];
  for (let k = 0; k < N; k++) {
    const at = ends.low + ((ends.top - ends.low) * k) / (N - 1);
    total.fill(0);
    between(cloth, at - 0.05, at + 0.05, (x, y, z, i) => {
      if (Math.abs(x) < 0.07 && z < -0.02) add(i, 1 - Math.abs(y - at) / 0.05);
    });
    spine.push(four());
    if (k % 6 === 5) yield;
  }
  return {
    cloth(px, py, pz, legs = false) {
      for (let r = 0.03; r < 0.13; r += 0.03) {
        total.fill(0);
        let found = 0;
        between(cloth, py - r, py + r, (x, y, z, i) => {
          const d = (x - px) ** 2 + (y - py) ** 2 + (z - pz) ** 2;
          if (d < r * r && (!legs || cloth.legs[i])) add(i, 1 / (d + 2e-4)), found++;
        });
        if (found > 5) break;
      }
      return four();
    },
    back: (y) => spine[Math.max(0, Math.min(N - 1, Math.round(((y - ends.low) / (ends.top - ends.low)) * (N - 1))))],
  };
}

/** The two geometries, their points on the bones that carry them. */
function* sew(cut: Cut, carry: Carry): Work<Cutout> {
  const n = cut.with.length, bones = new Float32Array(n * 4), shares = new Float32Array(n * 4);
  const { knots } = cut, tied: Weights[] = [];
  for (let k = 0; k < knots.length; k += 4) {
    tied.push(carry.cloth(knots[k], knots[k + 1], knots[k + 2], knots[k + 3] > 0));
    if (k % 48 === 44) yield;
  }
  for (let i = 0; i < n; i++) {
    const [b, w] = cut.with[i] < 0 ? carry.back(cut.at[i * 3 + 1]) : tied[cut.with[i]];
    for (let c = 0; c < 4; c++) (bones[i * 4 + c] = b[c]), (shares[i * 4 + c] = w[c]);
  }
  const skinIndex = new THREE.BufferAttribute(bones, 4), skinWeight = new THREE.BufferAttribute(shares, 4), color = new THREE.BufferAttribute(new Float32Array(cut.colour), 4);
  const index = new THREE.BufferAttribute(new Uint16Array([...cut.faces[0], ...cut.faces[1]]), 1);
  const made = (points: number[]) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(points), 3));
    g.setAttribute('color', color);
    g.setAttribute('skinIndex', skinIndex);
    g.setAttribute('skinWeight', skinWeight);
    g.setIndex(index);
    g.addGroup(0, cut.faces[0].length, GEAR);
    g.addGroup(cut.faces[0].length, cut.faces[1].length, ACCENT);
    g.computeVertexNormals();
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 1.9); // any pose, as the figure's
    return g;
  };
  yield;
  const packed = made(cut.at);
  yield;
  return { packed, open: made(cut.bent) };
}

const fits = new Map<string, { work: Work<Fit>; fit: Fit | null }>();
/** The harness for a figure drawn as `mesh`, measured the first time somebody of that build in that kind of clothes wears one: in steps. */
export function* fitting(mesh: THREE.Mesh, person: Person): Work<Fit> {
  const { x, y } = person.restOf('UpperArmL'), who = `${mesh.name} ${x.toFixed(3)} ${y.toFixed(3)}`;
  let f = fits.get(who);
  if (!f) fits.set(who, (f = { work: tailor(mesh.geometry, person), fit: null }));
  while (!f.fit) {
    let step: IteratorResult<void, Fit>;
    try {
      step = f.work.next(); // whoever asks takes it a step further: two of the same build share the work
    } catch (e) {
      fits.delete(who); // (work that failed has no next step: whoever asked after that would have waited here for good)
      throw e;
    }
    if (step.done) f.fit = step.value;
    else yield;
  }
  return f.fit;
}
/** The same at once. */
export const fitted = (mesh: THREE.Mesh, person: Person): Fit => whole(fitting(mesh, person));
