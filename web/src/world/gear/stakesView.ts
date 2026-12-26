import * as THREE from 'three';
import { LOOT } from '../../../shared/loot.mjs';
import type { Bits } from './bits';
import { clamp, joint, land, seeded, soft, step, type GearBatch, type GearHost, type Look } from './kit';
import { gearSound } from './sounds';

/**
 * The rows of stakes as they look and move, for Medium and up (world/rewards.ts keeps which stand and their barriers):
 * split and hewn poles (tools/gear/wood.py), no two alike in a row, chosen, turned and set by the row's own number, so
 * that everybody sees the same one. Each stands on its own ground, on slopes and stairs too, tied with rope to a crooked
 * rail, two props behind it. In earth the ground is pushed up round each foot; on a hard floor it stands in a split log
 * with wedges.
 *
 * Planted: the poles are hit in one after another, then the rail, the ropes and the props come. While a zombie pushes
 * through, the poles near it bend and shiver, and creak. As the server takes stakes off, the first breaks and hangs
 * askew in its rope, the next lies in front, one hangs by its rope, and the rail sinks; worn through, the row flies in
 * pieces that lie there a while.
 */

/** As world/rewards.ts has them (its barrier is made from these): a stake's lean, its foot behind the row's line, the rail's height and place (m, rad) */
const LEAN = 0.6, FOOT = 0.15, RAIL_Y = 0.42, RAIL_Z = FOOT - Math.tan(LEAN) * RAIL_Y;
const BEHIND = 0.084; // m: the rail's heart behind the poles'
const OVER = 0.10; // m the rail goes on past the last pole: a hand's width
const HALF = 1.06; // m: half a rail as made
const SPLIT = 0.5; // m up a pole where it breaks
const FALL = 0.5; // s a stake takes to go
const LAST = 1.25; // s: planted

type Fate = 'crack' | 'lie' | 'hang';
const FATES: Fate[] = ['crack', 'lie', 'hang', 'lie', 'crack'];

interface Pole {
  part: string;
  broken: 0 | 1;
  u: number;
  /** its foot: behind the line and the ground's height; how far up it the rail crosses */
  back: number;
  y: number;
  tie: number;
  turn: number;
  twist: number;
  lean: number;
  soft: boolean;
  mat: string | undefined;
  /** The order it goes in (0 the first), how it goes, s since (-1: it stands) */
  order: number;
  fate: Fate;
  gone: number;
  way: number;
  /** how far a zombie pushes it now, 0 to 1 */
  bend: number;
  phase: number;
}
interface Row {
  id: number;
  at: THREE.Vector3;
  yaw: number;
  a: number;
  b: number;
  up: number;
  age: number;
  poles: Pole[];
  /** The rail's height at its two ends (world), and its two props: along, the ground, its angle */
  ends: [number, number];
  props: { u: number; angle: number }[];
  open: number;
  loose: 0 | 1;
  said: number;
  creak: number;
  level: number;
  pushed: boolean;
  /** What it looks like now, standing still: another as stakes go (GearBatch.whole) */
  now: object;
}

const M = Array.from({ length: 6 }, () => new THREE.Matrix4());
const v = new THREE.Vector3();
const w = new THREE.Vector3();
const q = new THREE.Quaternion();
const UP = new THREE.Vector3(0, 1, 0);
const look: Look = {};
const near: THREE.Vector3[] = [];

/** The parts of one row at its most (three of its poles broken), for the room it takes as one piece. */
export const ROW = [...Array(5).fill(['mound0', 'lash1_2']).flat(), 'pole2', 'pole2', ...Array(3).fill(['stump1', 'top0']).flat(), 'rail0', 'rail1', 'prop', 'prop', 'rag'] as string[];

export class StakesView {
  private readonly rows = new Map<number, Row>();
  /** Whether what is drawn has to be made anew */
  dirty = false;
  private clock = 0;
  private looked = 0;

  constructor(private batch: GearBatch, private host: GearHost, private bits: Bits) {}

  get size(): number {
    return this.rows.size;
  }

  /** The rows down now ([id, x, y, z, yaw, a, b, standing, owner]). */
  set(list: [number, number, number, number, number, number, number, number, string][]): void {
    const ids = new Set(list.map((r) => r[0]));
    for (const id of this.rows.keys()) {
      if (ids.has(id)) continue;
      this.rows.delete(id);
      this.dirty = true;
    }
    for (const [id, x, y, z, yaw, a, b, up] of list) {
      const row = this.rows.get(id);
      if (row) {
        if (row.up !== up) this.wear(row, up);
        continue;
      }
      this.rows.set(id, this.make(id, x, y, z, yaw, a, b, up));
      this.dirty = true;
    }
  }

  private make(id: number, x: number, y: number, z: number, yaw: number, a: number, b: number, up: number): Row {
    const { host } = this;
    const random = seeded(id);
    const [ux, uz, bx, bz] = [Math.cos(yaw), -Math.sin(yaw), Math.sin(yaw), Math.cos(yaw)]; // along the row, and behind it
    const floor = (u: number, back: number) => host.floor(x + ux * u + bx * back, z + uz * u + bz * back, y + 0.4);
    const n = Math.round((b - a) / LOOT.stakeGap) + 1;
    const order = Array.from({ length: n }, (_, i) => i);
    for (let i = n - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    // Six poles, five of them here: which, mixed by the row's number.
    const parts = [0, 1, 2, 3, 4, 5];
    for (let i = 5; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [parts[i], parts[j]] = [parts[j], parts[i]];
    }
    const [l, r] = [a - OVER, b + OVER];
    const ends: [number, number] = [floor(l, RAIL_Z).y + RAIL_Y, floor(r, RAIL_Z).y + RAIL_Y];
    const rail = (u: number) => ends[0] + ((ends[1] - ends[0]) * (u - l)) / (r - l);
    const poles = Array.from({ length: n }, (_, i): Pole => {
      const u = a + i * LOOT.stakeGap + (random() - 0.5) * 0.06;
      let back = FOOT, at = floor(u, back), tie = 0;
      for (let k = 0; k < 2; k++) {
        tie = clamp((rail(u) - at.y) / Math.cos(LEAN), 0.26, 0.8);
        back = RAIL_Z + Math.sin(LEAN) * tie;
        at = floor(u, back);
      }
      tie = clamp((rail(u) - at.y) / Math.cos(LEAN), 0.26, 0.8);
      const place = order.indexOf(i);
      return {
        part: `pole${parts[i % 6]}`, broken: random() < 0.5 ? 0 : 1, u, back, y: at.y, tie, turn: random() * 6.283, twist: (random() - 0.5) * 0.12, lean: (random() - 0.5) * 0.07, soft: soft(at.mat), mat: at.mat,
        order: n - 1 - place, fate: FATES[(n - 1 - place) % FATES.length], gone: place >= up ? 9 : -1, way: random() < 0.5 ? -1 : 1, bend: 0, phase: random() * 6.283,
      };
    });
    const props = [-0.55, 0.55].map((k) => {
      const u = ((a + b) / 2) + k * ((b - a) / (2 * LOOT.stakeHalf));
      const drop = rail(u) - floor(u, RAIL_Z + 0.45).y;
      return { u, angle: Math.acos(clamp((drop + 0.05) / 0.72, 0.35, 0.95)) };
    });
    return { id, at: new THREE.Vector3(x, y, z), yaw, a, b, up, age: 0, poles, ends, props, open: host.roofed(x, y + 1.2, z) ? 0 : 1, loose: random() < 0.5 ? 0 : 1, said: 0, creak: 0, level: 0, pushed: false, now: {} };
  }

  /** The server took stakes off it. */
  private wear(row: Row, up: number): void {
    row.up = up;
    row.now = {};
    this.dirty = true;
    const n = row.poles.length;
    for (const p of row.poles) {
      if (p.gone >= 0 || p.order >= n - up) continue;
      p.gone = 0;
      gearSound.crack(this.point(row, p.u, p.y + 0.5, RAIL_Z, w), p.fate === 'lie' ? 0.6 : 1);
      this.host.splinters(w);
      for (let i = 0; i < 3; i++) this.chip(w, row.open);
    }
  }

  private chip(at: THREE.Vector3, open: number): void {
    v.set((Math.random() - 0.5) * 2.6, 1.2 + Math.random() * 1.8, (Math.random() - 0.5) * 2.6);
    this.bits.add('wood', Math.random() < 0.5 ? 'chip0' : 'chip1', at, v, q.random(), 0.012, 9, 0.8 + Math.random() * 0.5, 0, open);
  }

  /** A point of the row: `u` along it, height `y` (world), `back` behind its line. */
  private point(row: Row, u: number, y: number, back: number, out: THREE.Vector3): THREE.Vector3 {
    const [c, s] = [Math.cos(row.yaw), Math.sin(row.yaw)];
    return out.set(row.at.x + c * u + s * back, y, row.at.z - s * u + c * back);
  }

  /** Row `id` was worn through: it flies in pieces. */
  burst(id: number): void {
    const row = this.rows.get(id);
    if (!row) return;
    this.rows.delete(id);
    this.dirty = true;
    gearSound.crack(this.point(row, 0, row.at.y + 0.4, 0, w), 1);
    const [fx, fz] = [-Math.sin(row.yaw), -Math.cos(row.yaw)];
    const fly = (part: string, u: number, h: number, lies: number, hard: number) => {
      const k = Math.random() < 0.65 ? 1 : -0.6; // most of it forward, the way the crowd went... and some back
      v.set(-fx * k * hard + (Math.random() - 0.5) * 1.6, 1.4 + Math.random() * 1.9, -fz * k * hard + (Math.random() - 0.5) * 1.6);
      q.setFromEuler(turn.set((Math.random() - 0.5) * 1.6, Math.random() * 6.283, (Math.random() - 0.5) * 1.6));
      this.bits.add('wood', part, this.point(row, u, row.at.y + h, 0, w), v, q, lies, 9, 1, 0, row.open);
    };
    for (const p of row.poles) {
      const h = p.y - row.at.y;
      fly(p.broken ? 'piece0' : 'piece1', p.u, h + 0.35, 0.04, 1.2);
      if (p.gone < 0 || p.fate === 'crack') fly(p.broken ? 'top1' : 'top0', p.u, h + 0.7, 0.04, 1.6);
      for (let i = 0; i < 3; i++) this.chip(this.point(row, p.u, p.y + 0.4, 0, w), row.open);
      if (p.soft) this.bits.add('wood', p.order % 2 ? 'mound1' : 'mound0', this.point(row, p.u, p.y, p.back, w), null, q.setFromAxisAngle(UP, p.turn), 0, 9, 1, 0, row.open);
      else fly('block', p.u, h + 0.05, 0.0, 0.5);
    }
    for (const k of [-0.5, 0.5]) fly('piece1', k * (row.b - row.a), 0.45, 0.04, 0.9);
  }

  clear(): void {
    if (this.rows.size) this.dirty = true;
    this.rows.clear();
  }

  update(dt: number, eye: THREE.Vector3): void {
    this.clock += dt;
    this.looked -= dt;
    const levels = this.looked <= 0;
    if (levels) this.looked = 0.2;
    for (const row of this.rows.values()) {
      row.age += dt;
      const far = eye.distanceTo(row.at);
      if (levels) {
        const l = far > 140 ? 3 : this.batch.level(row.at.x, row.at.y, row.at.z);
        if (l !== row.level) this.dirty = true;
        row.level = l;
      }
      if (row.age - dt < LAST) this.plant(row);
      for (const p of row.poles) {
        if (p.gone < 0 || p.gone > FALL * 1.7) continue;
        p.gone += dt;
        this.dirty = true;
      }
      if (far < 45) this.push(row, dt, far);
    }
  }

  /** Zombies in it: the poles near them give and shiver. */
  private push(row: Row, dt: number, far: number): void {
    const n = this.host.walkers(row.at, 1.7, near);
    const [c, s] = [Math.cos(row.yaw), Math.sin(row.yaw)];
    let most = 0;
    for (const p of row.poles) {
      let to = 0;
      for (let i = 0; i < n; i++) {
        const [dx, dz] = [near[i].x - row.at.x, near[i].z - row.at.z];
        const u = c * dx - s * dz, back = s * dx + c * dz;
        if (Math.abs(back) > 0.75) continue;
        to = Math.max(to, Math.exp(-(((u - p.u) / 0.38) ** 2)) * (1 - (Math.abs(back) / 0.75) ** 3));
      }
      p.bend += (to - p.bend) * (1 - Math.exp(-dt * (to > p.bend ? 14 : 5)));
      if (p.gone < 0) most = Math.max(most, p.bend);
    }
    const was = row.pushed;
    row.pushed = most > 0.02;
    if ((row.pushed || was) && row.level < 2) this.dirty = true; // further off it doesn't show
    row.creak -= dt;
    if (most > 0.35 && row.creak <= 0 && far < 24) {
      row.creak = 0.5 + Math.random() * 0.8;
      gearSound.creak(row.at, 0.5 + 0.5 * most);
    }
  }

  /** s after the row was set down that pole `i` is hit in */
  private readonly hit = (i: number): number => 0.06 + 0.13 * i;

  private plant(row: Row): void {
    this.dirty = true;
    const once = (bit: number, when: number, run: () => void) => {
      if (row.age < when || row.said & (1 << bit)) return;
      row.said |= 1 << bit;
      run();
    };
    row.poles.forEach((p, i) => once(i, this.hit(i) + 0.12, () => {
      this.point(row, p.u, p.y, p.back, w);
      gearSound.knock(w, 0, p.soft);
      this.host.dust(w, p.mat, p.soft ? 0.05 : 0);
    }));
    once(20, 0.80, () => gearSound.knock(this.point(row, 0, row.ends[0], RAIL_Z, w), 0, true, 0.5));
    once(21, 0.86, () => gearSound.rope(row.at));
    once(22, 1.05, () => gearSound.rope(row.at));
    once(23, 1.16, () => gearSound.knock(row.at, 0, row.poles[0].soft, 0.4));
  }

  draw(): void {
    for (const row of this.rows.values()) {
      if (row.level > 2) continue;
      // One that stands still, further off, is drawn as one piece.
      if (row.level > 0 && row.age > LAST && (!row.pushed || row.level > 1) && !row.poles.some((p) => p.gone >= 0 && p.gone <= FALL * 1.7)) {
        look.open = row.open;
        look.paint = look.glow = 0;
        look.hue = 1 - row.up / row.poles.length;
        this.batch.whole(row.now, joint(M[5], ID, row.at.x, row.at.y, row.at.z, 0, row.yaw), row.level, look, () => this.row(row));
      } else this.row(row);
    }
    if (this.batch.more) this.dirty = true;
  }

  private row(row: Row): void {
    const { batch } = this;
    const { level, age } = row;
    const root = joint(M[0], ID, row.at.x, 0, row.at.z, 0, row.yaw);
    const n = row.poles.length;
    const worn = clamp((n - row.up) / n);
    look.open = row.open;
    look.paint = look.glow = 0;
    look.hue = worn; // the wood shows scratches and raw places as it wears
    const [l, r] = [row.a - OVER, row.b + OVER];
    const slope = Math.atan2(row.ends[1] - row.ends[0], r - l);
    const ropeAt = (i: number) => step(0.82 + 0.05 * i, 0.92 + 0.05 * i, age);
    let bend = 0;
    let rag = level < 2 && worn >= 0.4;
    row.poles.forEach((p, i) => {
      const t0 = this.hit(i);
      if (age < t0) return;
      const give = level < 2 ? p.bend : 0;
      bend = Math.max(bend, p.gone < 0 ? give : 0);
      const drop = 1 - land(t0, t0 + 0.12, age, 0);
      const f = p.gone < 0 ? 0 : land(0, FALL, p.gone, p.fate === 'lie' ? 0.06 : 0.12);
      const shiver = give * (0.022 * Math.sin(this.clock * 27 + p.phase) + 0.012 * Math.sin(this.clock * 17 + 2 * p.phase));
      let lean = LEAN + p.lean + 0.11 * give + shiver + 0.10 * worn * (p.order % 2 ? 1 : -0.4);
      let twist = p.twist + 0.4 * shiver;
      let y = p.y;
      const lies = p.gone >= 0 && p.fate === 'lie';
      if (lies) {
        lean += (Math.PI / 2 - 0.05 - lean) * f;
        twist += p.way * 0.55 * f;
        y += 0.05 * f;
      } else if (p.gone >= 0) lean += (p.fate === 'hang' ? 0.42 : 0.16) * f;
      const pole = joint(M[1], root, p.u, y, p.back, -lean, twist);
      // Hit in along its own length.
      if (drop > 0) joint(pole, pole, 0, 0.55 * drop, 0);
      const own = joint(M[2], pole, 0, 0, 0, 0, p.turn);
      if (p.gone < 0 || lies) batch.put(p.part, own, level, look);
      else {
        batch.put(p.broken ? 'stump1' : 'stump0', own, level, look);
        const over = p.fate === 'hang' ? 2.5 : 0.62;
        joint(M[2], pole, 0, p.fate === 'hang' ? p.tie : SPLIT, p.fate === 'hang' ? 0.03 : 0, 0.15 * f, 0, p.way * over * f);
        batch.put(p.broken ? 'top1' : 'top0', joint(M[2], M[2], 0, 0, 0, 0, p.turn), level, look);
      }
      if (rag && p.gone < 0) {
        rag = false;
        v.set(0, batch.box(p.part).max.y - 0.05, 0).applyMatrix4(own);
        batch.put('rag', joint(M[2], ID, v.x, v.y, v.z, 0, p.turn, 0.07 * Math.sin(this.clock * 2 + p.phase)), level, look);
      }
      if (level < 2 || !p.soft) {
        joint(M[2], root, p.u, p.y, p.back, 0, p.soft ? p.turn : 0, 0, p.soft ? 0.72 + 0.28 * step(t0 + 0.1, t0 + 0.2, age) : 1);
        batch.put(p.soft ? (i % 2 ? 'mound1' : 'mound0') : 'block', M[2], level, look);
      }
      // The rope round it and the rail: thrown round loose, pulled tight; cut where its pole fell out.
      const rope = ropeAt(i);
      if (rope > 0 && level < 2 && !lies) {
        joint(M[2], pole, 0, p.tie, 0, 0, Math.PI + (i % 2 ? 0.1 : -0.12), 0, 1.45 - 0.45 * rope);
        batch.put(i % 2 ? 'lash1' : 'lash0', M[2], level ? 2 : 0, look);
      }
    });
    const down = land(0.66, 0.80, age, 0.08);
    if (down <= 0) return;
    const half = (r - l) / 2;
    const sag = 0.15 * worn * worn + 0.02 * bend;
    const mid = (row.ends[0] + row.ends[1]) / 2 + 0.4 * (1 - down) - sag;
    const frame = joint(M[1], root, (l + r) / 2, mid, RAIL_Z, -LEAN);
    joint(frame, frame, 0, 0, BEHIND);
    for (const k of [0, 1] as const) {
      // One end of a rail that has nearly had it lies on the ground.
      const loose = worn > 0.7 && k === row.loose ? -Math.asin(clamp((RAIL_Y - 0.12) / half, 0, 0.8)) : 0;
      const tilt = (k ? -slope : slope) + Math.asin(clamp(sag / half, -0.5, 0.5)) + loose;
      joint(M[2], frame, 0, 0, 0, 0, k ? Math.PI : 0);
      joint(M[2], M[2], 0, 0, 0, 0, 0, tilt);
      const e = M[2].elements;
      for (let i = 0; i < 3; i++) e[i] *= half / HALF;
      batch.put(k ? 'rail1' : 'rail0', M[2], level, look);
    }
    if (level > 1) return;
    row.props.forEach((p, i) => {
      const come = step(1.0 + 0.07 * i, 1.14 + 0.07 * i, age);
      if (come <= 0 || (worn > 0.55 && i === row.loose)) return;
      const y = row.ends[0] + ((row.ends[1] - row.ends[0]) * (p.u - l)) / (r - l) - sag * 0.7;
      joint(M[2], root, p.u, y + 0.03, RAIL_Z + BEHIND * 0.8 + 0.3 * (1 - come), -p.angle * come, 0.1 * (i ? 1 : -1));
      batch.put('prop', M[2], level, look);
    });
  }

  /** Dev build: the first row's planting and wear. */
  peek(): Record<string, number> | null {
    const r = this.rows.values().next().value;
    return r ? { age: r.age, up: r.up, bend: Math.max(...r.poles.map((p) => p.bend)) } : null;
  }
}
const ID = new THREE.Matrix4();
const turn = new THREE.Euler(0, 0, 0, 'YXZ');

/** The bundle as it lies in the street: four poles tied with rope, one end up on a split log. `root`: its middle on the ground. */
const BUNDLE: [number, number, number][] = [[0, 0.040, 0.040], [3, 0.040, -0.046], [2, -0.040, 0.0], [5, -0.034, 0.080]];
export function bundle(batch: GearBatch, root: THREE.Matrix4, level: number, l: Look): void {
  const b = joint(M[3], root, 0, 0.155, 0, 0, 0, -Math.PI / 2 + 0.16);
  joint(b, b, 0, -0.5, 0);
  for (const [k, x, y] of BUNDLE) batch.put(`pole${k}`, joint(M[4], b, x, 0, -y, 0, k * 1.1), level, l);
  for (const at of [0.12, 0.66]) batch.put('tie', joint(M[4], b, 0, at, -0.02), level, l);
  batch.put('block', joint(M[4], root, 0.30, 0, 0, 0, Math.PI / 2, 0, 0.85), level, l);
}
