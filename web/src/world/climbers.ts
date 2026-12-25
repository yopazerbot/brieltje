import * as THREE from 'three';
import data from '../../shared/climbs.json';
import { CLIMB, courseOf, type ClimbSpec, type V3 } from '../../shared/climbs.mjs';
import { gutterCreak, rungKnock, tileScrape } from '../roofs/waySounds';
import { along, bend, CLIMB_ROWS as KEPT, turn, type Limb } from './strikes';

/**
 * The zombies on their way up to the roofs (Yoshi, 25 Dec 2026: "Make sure the zombies also climb up on the roofs"): hand over
 * hand up a ladder or a wall, hanging with their hands over a gutter, and hauling themselves up over it. The horde moves them
 * (shared/zombies.mjs, the server or whoever plays alone); a zombie's place is all that is sent. From that place this module
 * works out which way it is on (shared/climbs.json) and how far, and so what its body does there: nothing new in a message, and
 * the hands stay on the rungs and on the edge however fast it goes.
 *
 * Fetched when a Zombies game begins. The poses are worked out then on each kind's own skeleton (as its strikes are:
 * world/strikes.ts) into rows of the bone picture kept free for them (world/zombies.ts), a kind a frame.
 */

/** What is baked: its name, how many rows, and how long it takes (s; a climb's goes by the height) */
const CLIMB_ROWS = 14, HANG_ROWS = 10, HAUL_ROWS = 17; // KEPT in all
export const HANG_S = 1.3;
/** m the edge lies over the feet as the hands go on it: a haul for each, and in between a mix of two */
export const EDGES = [0.7, 1.3, CLIMB.hang] as const;
export const ROWS = CLIMB_ROWS + HANG_ROWS + HAUL_ROWS * EDGES.length;
if (ROWS > KEPT) throw new Error(`${ROWS} rows of climbing, room for ${KEPT}`);
/** m from the feet's line to the rungs or the edge as the poses have it: one by a wall is drawn that much further out */
export const OUT = 0.3;
/** m between two rungs as the poses have them; a wall without rungs goes by the same steps */
const RUNG = 0.27;

/** A figure held by its hands and feet, in its own space (m: to its left, up, ahead). `lean` ahead, `twist`, `tip` to its left in degrees. */
interface Hold {
  hips: V3;
  lean: number;
  twist: number;
  tip: number;
  /** How far up its face looks (degrees) */
  look: number;
  /** Its left and right hand's wrist, and where the fingers point */
  hands: [V3, V3];
  fingers: V3;
  /** Its ankles, and how far the toes hang (degrees) */
  feet: [V3, V3];
  toes: [number, number];
  /** 0: elbows out and down (hands over it) .. 1: back and out (leaning on them) */
  press: number;
  /** 0 to 1: the hands on their way back to how it holds them as it stands */
  free: number;
}

const RAD = Math.PI / 180;
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
const _p = new THREE.Vector3(), _d = new THREE.Vector3(), _q = new THREE.Quaternion(), _w = new THREE.Quaternion();
const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));
const ease = (k: number): number => (k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k));
const mix = (a: V3, b: V3, k: number): V3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
type Keys = Parameters<typeof along>[0];
const key = (keys: readonly (readonly [number, number])[], t: number): number => along(keys.map(([k, v]) => [k, [v]]) as unknown as Keys, t)[0];

/** One kind's skeleton in the stance its walk has, to hold by its hands and feet. */
export class Climber {
  private get: (n: string) => THREE.Object3D;
  private arms: Limb[];
  private legs: Limb[];
  private level: THREE.Quaternion;
  /** In the stance: its hips, hands and ankles, and how the feet lie */
  private hipsAt: THREE.Vector3;
  private held: THREE.Vector3[];
  private ankles: THREE.Vector3[];
  private feet: THREE.Quaternion[];
  /** How much taller than a grown man it is, and how many rungs over its feet it takes hold */
  readonly size: number;
  private grip: number;
  private rest: { o: THREE.Object3D; p: THREE.Vector3; q: THREE.Quaternion }[];

  /** `bones` standing in the stance, `inverses` the skeleton's, `origin` between its feet. Null when a bone is missing. */
  static of(bones: readonly THREE.Object3D[], inverses: readonly THREE.Matrix4[], origin: THREE.Vector3): Climber | null {
    const named = new Map(bones.map((b) => [b.name.replace(/_\d+$/, '').replace(/[._\s]/g, '').toLowerCase(), b]));
    const all = ['hips', 'spine', 'chest', 'neck', 'head', ...['shoulder', 'upperarm', 'lowerarm', 'hand', 'upperleg', 'lowerleg', 'foot'].flatMap((n) => [`${n}l`, `${n}r`])];
    return all.every((n) => named.get(n)?.parent) ? new Climber((n) => named.get(n)!, bones, inverses[bones.indexOf(named.get('head')!)], origin) : null;
  }

  private constructor(get: (n: string) => THREE.Object3D, bones: readonly THREE.Object3D[], head: THREE.Matrix4, private origin: THREE.Vector3) {
    this.get = get;
    const at = (o: THREE.Object3D) => o.getWorldPosition(new THREE.Vector3());
    const own = (o: THREE.Object3D) => at(o).sub(origin);
    const limb = (a: string, b: string, end: string): Limb => ({ a: get(a), b: get(b), end: get(end), la: at(get(a)).distanceTo(at(get(b))), lb: at(get(b)).distanceTo(at(get(end))) });
    this.arms = ['l', 'r'].map((s) => limb('upperarm' + s, 'lowerarm' + s, 'hand' + s));
    this.legs = ['l', 'r'].map((s) => limb('upperleg' + s, 'lowerleg' + s, 'foot' + s));
    this.level = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().extractRotation(head));
    this.hipsAt = own(get('hips'));
    this.held = this.arms.map((l) => own(l.end));
    this.ankles = this.legs.map((l) => own(l.end));
    this.feet = this.legs.map((l) => l.end.getWorldQuaternion(new THREE.Quaternion()));
    this.size = this.hipsAt.y / 0.9;
    this.grip = Math.floor((own(this.arms[0].a).y + 0.95 * (this.arms[0].la + this.arms[0].lb)) / RUNG + 0.2);
    this.rest = bones.map((o) => ({ o, p: o.position.clone(), q: o.quaternion.clone() }));
  }

  /** Going up hand over hand, `p` (0 to 1) through a round of two rungs: a hand and the other side's foot by turns. */
  climb(p: number): void {
    const r = RUNG, up = 2 * r * p;
    /** One limb: on its rung, `from` m over the feet as the round begins, for half of it; then quickly on to the one after the next. */
    const limb = (from: number, late: number, back: number, first: boolean): [number, number] => {
      const q = first ? p : (p + 0.5) % 1; // this limb's own round: on its rung to 0.5, then going
      const k = ease((q - 0.5 - late) / 0.32);
      const rung = from + (first ? 0 : p < 0.5 ? -r : r) + 2 * r * k; // its rung, over where the feet were as the round began
      return [rung - up, -back * Math.sin(Math.PI * clamp((q - 0.5 - late) / 0.32, 0, 1))];
    };
    const [lh, lhz] = limb(this.grip * r, 0, 0.09, true), [rh, rhz] = limb(this.grip * r, 0, 0.09, false);
    const [rf, rfz] = limb(r, 0.1, 0.1, true), [lf, lfz] = limb(r, 0.1, 0.1, false);
    const sway = Math.cos(2 * Math.PI * (p - 0.25)); // over the right foot in the first half
    this.put({
      hips: [-0.045 * sway, 0.84 - 0.015 * Math.cos(4 * Math.PI * p), -0.03], lean: 9, twist: 7 * sway, tip: 4 * sway, look: 34,
      hands: [[0.17, lh - 0.05, OUT - 0.05 + lhz], [-0.17, rh - 0.05, OUT - 0.05 + rhz]], fingers: [0, 0.8, 0.6],
      feet: [[0.11, lf + 0.085, OUT - 0.14 + lfz], [-0.11, rf + 0.085, OUT - 0.14 + rfz]], toes: [-8, -8], press: 0, free: 0,
    });
  }

  /** Hanging by its hands from an edge, `t` (0 to 1) through its round: its feet scrape the wall by turns, looking for a hold. */
  hang(t: number): void {
    const f = 2 * Math.PI * t, s = Math.sin(f);
    const kick = (v: number): number => Math.max(0, v) ** 1.5;
    this.put({
      hips: [0.03 * s, 1.05 + 0.02 * Math.cos(2 * f), -0.03], lean: 2, twist: 8 * s, tip: 5 * s, look: 48,
      hands: [[0.23, CLIMB.hang, OUT + 0.01], [-0.22, CLIMB.hang, OUT + 0.02]], fingers: [0, -0.1, 1],
      feet: [[0.11, 0.3 + 0.36 * kick(s), 0.03 + 0.14 * kick(s)], [-0.11, 0.3 + 0.36 * kick(-s), 0.03 + 0.14 * kick(-s)]], toes: [30, 30], press: 0, free: 0,
    });
  }

  /**
   * Up over an edge `edge` m over its feet, `k` (0 to 1) of the way: a pull, the chest over it, leaning on its hands, one foot
   * on it, the other after it, and up. Its feet's place goes as shared/climbs.mjs has it (onCourse 'haul').
   */
  haul(edge: number, k: number): void {
    const h = ease((k - 0.42) / 0.58), v = ease(k / 0.72);
    /** Where the edge is from its feet's place: this much under its feet, and this much behind */
    const up = edge * (1 - v), out = OUT - 0.8 * h;
    const onto = (x: number, y: number, z: number): V3 => [x, y + up, z + out];
    const s = this.size;
    const high = clamp((edge / s - 0.7) / (CLIMB.hang - 0.7), 0, 1), low1 = 1 - high; // 1: it hangs; 0: it leans on it
    // On the ground (or hanging) as it begins, and how a foot comes up from there.
    const low = (side: number): V3 => {
      const stay = onto(0.11 * side, 0.09 - edge, -OUT + 0.02), hung: V3 = [0.11 * side, 0.3, 0.05];
      return mix(stay, hung, high);
    };
    const step = (side: number, keys: readonly (readonly [number, V3])[]): V3 => {
      const first = keys[0][0];
      const on = along(keys.map(([t, p]) => [t, onto(p[0] * side, p[1], p[2])]) as unknown as Keys, k) as unknown as V3;
      const w = 0.14 + 0.14 * high;
      return mix(low(side), on, ease((k - first + w) / w));
    };
    const lead = step(1, [[0.35, [0.24, -0.32, -0.16]], [0.5, [0.22, 0.2, 0.0]], [0.63, [0.13, 0.09, 0.3]]]);
    const after = step(-1, [[0.65, [0.16, -0.22, -0.18]], [0.79, [0.15, 0.22, 0.14]], [0.95, [0.11, 0.09, 0.62]]]);
    this.put({
      // Its feet's place goes up before its hips do: from a low edge it crouches over its hands, from a high one it hangs from them.
      hips: [0.02 * Math.sin(Math.PI * k), 0.9 + key([[0, 0.15 * high - 0.12 * low1], [0.25, 0.12 * high - 0.27 * low1], [0.45, -0.04 * high - 0.32 * low1], [0.66, -0.3], [0.8, -0.25], [1, 0]], k), key([[0, -0.05 - 0.12 * (1 - high)], [0.3, 0], [0.5, -0.02], [0.7, 0.02], [1, this.hipsAt.z / s]], k)],
      lean: key([[0, 40 - 38 * high], [0.2, 46 - 40 * high], [0.42, 56 - 22 * high], [0.55, 60], [0.68, 56], [0.85, 28], [1, 0]], k),
      twist: key([[0, 0], [0.5, -8], [0.75, 7], [1, 0]], k), tip: key([[0, 0], [0.45, -7], [0.7, 4], [1, 0]], k), look: key([[0, 8 + 40 * high], [0.4, 18 + 14 * high], [0.6, 14], [1, 6]], k),
      hands: [1, -1].map((side) => onto(0.25 * side, 0.03, key([[0, 0.03], [0.45, 0.05], [0.72, 0.12]], k))) as [V3, V3], fingers: [0, -0.12, 1],
      feet: [lead, after], toes: [key([[0, 25 * high], [0.42, 40], [0.6, 0]], k), key([[0, 25 * high], [0.6, 45], [0.8, 30], [0.93, 0]], k)],
      press: ease((k - 0.3) / 0.2), free: ease((k - 0.66) / 0.3),
    });
  }

  private put(h: Hold): void {
    const s = this.size, o = this.origin;
    for (const r of this.rest) {
      r.o.position.copy(r.p);
      r.o.quaternion.copy(r.q);
    }
    const hips = this.get('hips'), into = (v: V3): THREE.Vector3 => new THREE.Vector3(v[0], v[1], v[2]).add(o);
    hips.position.copy(hips.parent!.worldToLocal(into([h.hips[0] * s, h.hips[1] * s, h.hips[2] * s])));
    hips.updateMatrixWorld(true);
    // The trunk: what it leans, twists and tips over its hips, spine and chest.
    const tilt = (k: number): THREE.Quaternion => new THREE.Quaternion().setFromAxisAngle(Y, h.twist * k * RAD).multiply(_q.setFromAxisAngle(X, h.lean * k * RAD)).multiply(_q.setFromAxisAngle(Z, -h.tip * k * RAD));
    turn(hips, tilt(0.42));
    turn(this.get('spine'), tilt(0.28));
    turn(this.get('chest'), tilt(0.3));
    // The face as far up as it looks and a neck bends.
    const head = this.get('head'), neck = this.get('neck');
    const now = Math.asin(clamp(_d.copy(Z).applyQuaternion(head.getWorldQuaternion(_w).multiply(this.level)).y, -1, 1));
    const lift = clamp(h.look * RAD - now, -0.7, 1.25);
    turn(neck, new THREE.Quaternion().setFromAxisAngle(X, -lift * 0.45));
    turn(head, new THREE.Quaternion().setFromAxisAngle(X, -lift * 0.55));
    const holds = this.arms.map((l, i) => {
      const to = into(h.hands[i]).lerp(this.held[i].clone().add(o), h.free);
      // The shoulder goes up with a hand over the head.
      l.a.getWorldPosition(_p);
      turn(this.get(i ? 'shoulderr' : 'shoulderl'), new THREE.Quaternion().setFromAxisAngle(Z, (i ? -1 : 1) * 24 * RAD * clamp((to.y - _p.y) / (0.5 * s), -0.3, 1)));
      return to;
    });
    // Its hands hold: what an arm is short of, the body goes along (none of them is as long in the arm as another).
    for (let n = 0; n < 3 && h.free < 1; n++) {
      const go = new THREE.Vector3();
      this.arms.forEach((l, i) => {
        const way = holds[i].clone().sub(l.a.getWorldPosition(_p)), far = way.length();
        go.addScaledVector(way, Math.max(0, far - (l.la + l.lb) * 0.985) / far);
      });
      if (go.lengthSq() < 1e-6) break;
      hips.position.copy(hips.parent!.worldToLocal(hips.getWorldPosition(_p).addScaledVector(go, 0.75 * (1 - h.free)).clone()));
      hips.updateMatrixWorld(true);
    }
    this.arms.forEach((l, i) => {
      const side = i ? -1 : 1, to = holds[i];
      bend(l, to, new THREE.Vector3(side * (0.85 - 0.35 * h.press), -0.6 * (1 - h.press), -0.15 - 0.85 * h.press));
      // The hand along the way its fingers point, as far as it is on something.
      if (h.free < 1) {
        const from = _d.copy(Y).applyQuaternion(l.end.getWorldQuaternion(_w)).clone();
        const go = new THREE.Quaternion().setFromUnitVectors(from, new THREE.Vector3(...h.fingers).normalize());
        turn(l.end, new THREE.Quaternion().slerp(go, 1 - h.free));
      }
    });
    this.legs.forEach((l, i) => {
      bend(l, into(h.feet[i]), new THREE.Vector3(i ? -0.34 : 0.34, 0.1, 1));
      l.end.quaternion.copy(l.b.getWorldQuaternion(_w).invert().multiply(new THREE.Quaternion().copy(this.feet[i]).premultiply(_q.setFromAxisAngle(X, h.toes[i] * RAD))));
      l.end.updateMatrixWorld(true);
    });
  }

  /** The rows baked for it: `each` after every pose, in the order of `clipsAt`. */
  bake(each: () => void): void {
    for (let f = 0; f < CLIMB_ROWS; f++) this.climb(f / CLIMB_ROWS), each();
    for (let f = 0; f < HANG_ROWS; f++) this.hang(f / HANG_ROWS), each();
    for (const e of EDGES) for (let f = 0; f < HAUL_ROWS; f++) this.haul(e, f / (HAUL_ROWS - 1)), each();
  }

  /** (For a check) Where its ankles are as it stands. */
  get stand(): THREE.Vector3[] {
    return this.ankles;
  }
}

/** Where each of them is, from the first row on: [name, first row, rows, over and over]. */
export const CLIPS: readonly (readonly [string, number, number, boolean])[] = [
  ['Climb', 0, CLIMB_ROWS, true], ['Hang', CLIMB_ROWS, HANG_ROWS, true],
  ...EDGES.map((_, i) => [`Haul${i}`, CLIMB_ROWS + HANG_ROWS + i * HAUL_ROWS, HAUL_ROWS, false] as const),
];

/** Where a zombie is on a way, kept from frame to frame. */
export interface Climbing {
  /** What it plays there ('' on a bridge: it walks), how far through it (0 to 1), a second clip to mix it with and how much */
  clip: string;
  at: number;
  other: string;
  share: number;
  /** m further out from the wall it is drawn */
  back: number;
  /** The way, what it was last heard doing there, and at which rung */
  way: number;
  phase: string;
  step: number;
}

interface Way {
  spec: ClimbSpec;
  /** The way into the wall, the feet's line on it, how high the edge is over its top, what its rungs are */
  yaw: number;
  first: V3;
  last: V3;
  edge: number;
  back: number;
  low: number;
  rung: number;
}

const CELL = 2;
/** How far k is through a rise that eases (3k² - 2k³) from how much of it is done */
const uneased = (v: number): number => 0.5 - Math.sin(Math.asin(clamp(1 - 2 * v, -1, 1)) / 3);

/** The ways the zombies climb, all places together, and who is where on them. */
export class Climbers {
  private ways: Way[] = [];
  private cells = new Map<number, number[]>();

  constructor(places: Record<string, readonly ClimbSpec[]> = data.places as unknown as Record<string, readonly ClimbSpec[]>) {
    for (const specs of Object.values(places)) for (const spec of specs) {
      if (spec.kind === 'rope') continue;
      const course = courseOf(spec, true);
      const at = this.ways.length, points: V3[] = [spec.a, spec.b, ...(spec.line ?? [])];
      const haul = course.legs.find((l) => l.phase === 'haul');
      const last = (haul?.p ?? spec.b) as V3, first = (spec.line?.[0] ?? [last[0], spec.a[1], last[2]]) as V3;
      const e = spec.e ?? spec.b;
      const out = spec.line ? OUT : CLIMB.out;
      this.ways.push({ spec, yaw: haul?.yaw ?? 0, first, last, edge: e[1] - last[1], back: OUT - out, low: spec.first ?? 0, rung: spec.rung ?? RUNG });
      const seen = new Set<number>();
      for (let i = 0; i + 1 < points.length || i === 0; i++) {
        const p = points[i], q = points[i + 1] ?? p, n = Math.ceil(Math.hypot(q[0] - p[0], q[2] - p[2]));
        for (let k = 0; k <= n; k++) for (const [dx, dz] of [[-0.6, -0.6], [0.6, -0.6], [-0.6, 0.6], [0.6, 0.6]]) seen.add(this.cell(p[0] + ((q[0] - p[0]) * k) / (n || 1) + dx, p[2] + ((q[2] - p[2]) * k) / (n || 1) + dz));
      }
      for (const c of seen) this.cells.set(c, [...(this.cells.get(c) ?? []), at]);
    }
  }

  /** On no way. */
  none(): Climbing {
    return { clip: '', at: 0, other: '', share: 0, back: 0, way: -1, phase: '', step: 0 };
  }

  private cell(x: number, z: number): number {
    return Math.floor(x / CELL) * 100003 + Math.floor(z / CELL);
  }

  /**
   * Whether one with its feet at (x, y, z), looking `yaw`, is on a way, and into `c` what it does there. `now` s (its feet scrape by
   * it), `ear` m from whoever hears it.
   */
  on(x: number, y: number, z: number, yaw: number, now: number, c: Climbing, ear: number): boolean {
    const near = this.cells.get(this.cell(x, z));
    c.clip = c.other = '';
    c.share = c.back = 0;
    // The way it is on already first: two of them may lie close together (and it may turn out to be on the other one).
    for (let n = c.way >= 0 ? -1 : 0; n < (near?.length ?? 0); n++) {
      const i = n < 0 ? c.way : near![n], w = this.ways[i];
      if (!(w.spec.kind === 'bridge' ? this.bridge(w, x, y, z) : this.wall(w, x, y, z, yaw, now, c, i === c.way || (c.phase === 'haul' && c.at < 0.9)))) continue;
      this.hear(w, i, y, c, ear);
      return true;
    }
    c.way = -1;
    c.phase = '';
    return false;
  }

  private bridge(w: Way, x: number, y: number, z: number): boolean {
    const line = w.spec.line!;
    for (let i = 0; i + 1 < line.length; i++) {
      const [p, q] = [line[i], line[i + 1]], dx = q[0] - p[0], dz = q[2] - p[2];
      const t = ((x - p[0]) * dx + (z - p[2]) * dz) / (dx * dx + dz * dz);
      if (t > -0.02 && t < 1.02 && Math.hypot(p[0] + dx * t - x, p[2] + dz * t - z) < 0.4 && Math.abs(p[1] + (q[1] - p[1]) * t - y) < 0.5) return true;
    }
    return false;
  }

  /** `on`: it was on this one already. Someone who only walks in from the edge up there is not on a way. */
  private wall(w: Way, x: number, y: number, z: number, yaw: number, now: number, f: Climbing, on: boolean): boolean {
    if (Math.cos(yaw - w.yaw) < 0.8) return false; // it faces the wall the whole way
    const { first, last } = w, b = w.spec.b;
    // Over the edge: from the line's top onto the roof.
    const dx = b[0] - last[0], dz = b[2] - last[2], l2 = dx * dx + dz * dz || 1;
    const over = ((x - last[0]) * dx + (z - last[2]) * dz) / l2, off = Math.hypot(last[0] + dx * over - x, last[2] + dz * over - z);
    const rise = (y - last[1]) / (b[1] - last[1] || 1);
    if (off < 0.16 && over > -0.05 && over < 0.985 && rise > 0.012 && rise < 1.06 && (on || rise < 0.9 || over < 0.45)) {
      const k = rise < 0.985 ? 0.72 * uneased(rise) : 0.42 + 0.58 * uneased(clamp(over, 0, 1));
      const n = EDGES.length - 1, j = w.edge >= EDGES[n] ? n : w.edge <= EDGES[0] ? 0 : EDGES.findIndex((_, m) => m < n && w.edge < EDGES[m + 1]);
      f.clip = `Haul${j}`;
      f.at = clamp(k, 0, 1);
      f.back = w.back * (1 - clamp(over, 0, 1));
      const share = j < n ? clamp((w.edge - EDGES[j]) / (EDGES[j + 1] - EDGES[j]), 0, 1) : 0;
      if (share > 0.03) [f.other, f.share] = [`Haul${j + 1}`, share];
      return true;
    }
    // On the line under it.
    const ux = last[0] - first[0], uy = last[1] - first[1], uz = last[2] - first[2], u2 = ux * ux + uy * uy + uz * uz;
    const t = u2 > 1e-6 ? clamp(((x - first[0]) * ux + (y - first[1]) * uy + (z - first[2]) * uz) / u2, 0, 1) : 1;
    if (Math.hypot(first[0] + ux * t - x, first[1] + uy * t - y, first[2] + uz * t - z) > (u2 > 1e-6 ? 0.12 : 0.07)) return false;
    f.back = w.back;
    if (last[1] - y < 0.03 && !w.spec.line) {
      // Hands over the edge: the feet scrape, or (a low one) it stands with its hands on it.
      if (w.edge > EDGES[1] + 0.4) f.clip = 'Hang', f.at = ((now / HANG_S) % 1 + 1) % 1;
      else f.clip = `Haul${w.edge < (EDGES[0] + EDGES[1]) / 2 ? 0 : 1}`, f.at = 0.03 + 0.02 * Math.sin(now * 5);
      return true;
    }
    if (y - first[1] < 0.04) return false; // at its foot still
    f.clip = 'Climb';
    f.at = (((y - first[1] - w.low) / (2 * w.rung)) % 1 + 1) % 1;
    return true;
  }

  /** What one hears of it: hands and shoes on the rungs, the gutter giving under the hands, tiles as it comes over. */
  private hear(w: Way, way: number, y: number, c: Climbing, ear: number): void {
    const phase = !c.clip ? 'bridge' : c.clip === 'Climb' ? 'climb' : c.clip === 'Hang' || c.at < 0.06 ? 'hang' : 'haul';
    const step = phase === 'climb' ? Math.floor((y - w.first[1] - w.low) / w.rung) : 0;
    const [ex, ey, ez] = w.spec.e ?? w.spec.b, at = { x: ex, y: ey, z: ez };
    if (c.way !== way || c.phase !== phase) {
      // The warning: whoever is up there hears the gutter give before anyone stands on the roof.
      if (phase === 'hang' && ear < 30) gutterCreak(at, w.edge > CLIMB.low ? 1 : 0.6);
      if (phase === 'haul' && ear < 26) tileScrape(at, 0.8);
    } else if (phase === 'climb' && step !== c.step && ear < 16) rungKnock({ x: w.first[0], y: y + 1, z: w.first[2] }, 0.55, w.spec.line ? w.spec.made ?? 'wood' : 'wall');
    c.way = way;
    c.phase = phase;
    c.step = step;
  }
}
