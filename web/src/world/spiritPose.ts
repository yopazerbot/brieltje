import * as THREE from 'three';
import { Gait, Spring, Sway, type Foot } from './spiritLimbs';

/**
 * How the Brook Spirit's body stands, walks and strikes (world/brookSpirit.ts draws it): every frame each bone gets a
 * place and a turn, in the body's own space (m, as modelled: the ground at 0, its front at +z, its lantern 2.46 m up).
 *
 * - The stem (hips, spine, chest, head) is a chain on springs: it takes its weight off a foot before that foot lifts,
 *   dips when it comes down, and swings on after a hit.
 * - It walks on its club, its hand and its two feet. What stands stays where it stands in the world; arms and legs are
 *   two stiff pieces each, bent at the elbow or the knee so they reach.
 * - A strike takes an arm off the ground along a few set points, timed on the moment the damage lands.
 * Numbers only: no drawing, no rules.
 */

export const HAND_L = 0; // the club
export const FOOT_R = 1;
export const HAND_R = 2; // the hand with fingers
export const FOOT_L = 3;

export type StrikeKind = 'slam' | 'throw' | 'roots' | 'wave' | 'charge' | 'rain';

export interface Strike {
  kind: StrikeKind;
  /** Where it lands (the body's own space) */
  at: THREE.Vector3;
  /** s until it lands (below 0: since it landed), and how long the whole of it was wound up for */
  left: number;
  len: number;
}

/** What it does, each 0..1 and eased by whoever sets it. */
export interface Mood {
  /** 1 one more old pollard on the bank: upright, one arm a root at its foot, the other a low bough. It gets up in stages (SLEEP) */
  asleep: number;
  /** Its bark plates open */
  open: number;
  anger: number;
  /** Brought to its knees */
  down: number;
  /** Rearing up, shaking */
  roar: number;
  /** Running with its head down */
  charge: number;
  /** An arm hanging limp */
  limpL: number;
  limpR: number;
}

/** Where the world is under it. */
export interface Footing {
  /** From the body's space to the world and back (its place and its turn only) */
  toWorld(p: THREE.Vector3): THREE.Vector3;
  toBody(p: THREE.Vector3): THREE.Vector3;
  /** Puts a point of the world on the ground, clear of the trunks */
  stand(p: THREE.Vector3): THREE.Vector3;
  yaw: number;
  velocity: THREE.Vector3;
}

interface Limb {
  /** Bones: the upper piece, the lower, the hand or foot, what goes on with it */
  bones: [number, number, number, number];
  parent: number;
  /** As modelled: where it hangs, its elbow or knee, its wrist or ankle, where it stands on the ground */
  root: THREE.Vector3;
  joint: THREE.Vector3;
  end: THREE.Vector3;
  sole: THREE.Vector3;
  a: number;
  b: number;
  /** Which way the elbow or knee points */
  pole: THREE.Vector3;
}

const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
/** The plates' hinges run along the leaning front of the stem. */
const HINGE = new THREE.Vector3(0, 2.1, 0.75).normalize();
const clamp = THREE.MathUtils.clamp;
const mix = THREE.MathUtils.lerp;
export const smooth = (x: number, a: number, b: number): number => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/** Points an arm passes: when (0..1 of the wind-up; past 1: 1 + seconds since it landed), where, how far off the ground's hold. */
type Key = [t: number, x: number, y: number, z: number, k: number];
const track = (keys: Key[], t: number, out: THREE.Vector3): number => {
  let i = 0;
  while (i < keys.length - 2 && t > keys[i + 1][0]) i++;
  const a = keys[i];
  const b = keys[i + 1];
  const k = smooth(t, a[0], b[0]);
  out.set(mix(a[1], b[1], k), mix(a[2], b[2], k), mix(a[3], b[3], k));
  return mix(a[4], b[4], k);
};

const m1 = new THREE.Matrix4();
const m2 = new THREE.Matrix4();
const v1 = new THREE.Vector3();
const v2 = new THREE.Vector3();
const v3 = new THREE.Vector3();
const e1 = new THREE.Euler();
const q1 = new THREE.Quaternion();
const q2 = new THREE.Quaternion();
/** The turn that brings (dir, side) as modelled to (dir, side) now. */
function turn(d0: THREE.Vector3, p0: THREE.Vector3, d1: THREE.Vector3, p1: THREE.Vector3, out: THREE.Quaternion): THREE.Quaternion {
  const basis = (m: THREE.Matrix4, d: THREE.Vector3, p: THREE.Vector3) => {
    v1.copy(d).normalize();
    v2.crossVectors(v1, p).normalize();
    v3.crossVectors(v2, v1);
    return m.makeBasis(v1, v2, v3);
  };
  basis(m1, d0, p0);
  basis(m2, d1, p1);
  return out.setFromRotationMatrix(m2.multiply(m1.transpose()));
}

/**
 * How it stands asleep, and which share of getting up each part takes (from 1 asleep to 0 up): first the bough comes
 * loose and turns out to be an arm, then the stem leans out of the ground, then the club and the feet tear free.
 */
export const SLEEP = {
  bough: [0.42, 0.86], stem: [0.12, 0.66], club: [0.04, 0.46], eyes: [0.5, 0.72],
  pitch: -0.40, down: 0.78, back: 0.18, head: 0.42,
  /** From its shoulder: the bough's end, and which way its crook points; the buried club */
  hand: [1.55, 2.55, -0.45], crook: [0.7, -0.9, 0.15], root: [-0.10, -3.18, 0.10],
  /** Its feet as roots: how far out and down */
  feet: [1.28, 0.02],
};
const part = (asleep: number, k: number[]): number => smooth(asleep, k[0], k[1]);

export class SpiritPose {
  /** Each bone's place and turn now, in the body's own space. */
  readonly at: THREE.Vector3[];
  readonly turn: THREE.Quaternion[];
  /** Bones not there any more (a plate that broke off): 0, else 1. */
  readonly there: number[];
  readonly gait = new Gait([HAND_L, FOOT_R, HAND_R, FOOT_L], { time: 0.62, far: 0.85, torn: 2.6, lift: 0.5, restless: 7, wait: 0.24 });
  readonly sway = new Sway();
  /** Where it looks (the body's own space), or null: straight ahead. */
  watch: THREE.Vector3 | null = null;
  strike: Strike | null = null;
  /** How far down in the ground it is, m */
  sunk = 0;
  onStep: (limb: number, at: THREE.Vector3) => void = () => {};

  private readonly pivot: THREE.Vector3[];
  private readonly id: Record<string, number> = {};
  private readonly limbs: Limb[];
  private yaw = [0, 0, 0, 0];
  private headYaw = new Spring(30, 9);
  private headPitch = new Spring(34, 9);
  private headRoll = new Spring(26, 6);
  private limp = [new Spring(18, 2.2), new Spring(18, 2.2)];
  private time = 0;
  private breath = 0;
  private wrist = new THREE.Vector3();
  private aim = new THREE.Vector3();
  private tmp = new THREE.Vector3();
  private tmp2 = new THREE.Vector3();
  private elbow = new THREE.Vector3();
  private pole = new THREE.Vector3();
  private handQ = new THREE.Quaternion();
  private standQ = new THREE.Quaternion();

  constructor(bones: { name: string; at: THREE.Vector3 }[]) {
    this.pivot = bones.map((b) => b.at);
    bones.forEach((b, i) => (this.id[b.name] = i));
    this.at = bones.map((b) => b.at.clone());
    this.turn = bones.map(() => new THREE.Quaternion());
    this.there = bones.map(() => 1);
    const limb = (u: string, l: string, h: string, g: string, parent: string, sole: [number, number, number], pole: [number, number, number]): Limb => {
      const p = (n: string) => this.pivot[this.id[n]];
      return {
        bones: [this.id[u], this.id[l], this.id[h], this.id[g] ?? -1], parent: this.id[parent], root: p(u), joint: p(l), end: p(h), sole: new THREE.Vector3(...sole),
        a: p(u).distanceTo(p(l)), b: p(l).distanceTo(p(h)), pole: new THREE.Vector3(...pole).normalize(),
      };
    };
    this.limbs = [
      limb('upperL', 'foreL', 'handL', '', 'chest', [-2.14, 0, 1.56], [-1, 0.25, -0.5]),
      limb('thighR', 'shinR', 'footR', '', 'hips', [0.92, 0, -0.66], [0.5, 0, 1]),
      limb('upperR', 'foreR', 'handR', 'gripR', 'chest', [2.10, 0, 2.05], [1, 0.25, -0.5]),
      limb('thighL', 'shinL', 'footL', '', 'hips', [-0.95, 0, -0.45], [-0.5, 0, 1]),
    ];
  }

  /** Where a hand is now (the body's own space): for what it holds or hits. */
  hand(right: boolean, out: THREE.Vector3): THREE.Vector3 {
    const l = this.limbs[right ? HAND_R : HAND_L];
    const b = l.bones[2];
    return out.copy(l.sole).sub(l.end).applyQuaternion(this.turn[b]).add(this.at[b]);
  }

  /** A child bone from its parent: carried along, then turned about its own pivot. */
  private hang(child: number, parent: number, q: THREE.Quaternion): void {
    this.at[child].copy(this.pivot[child]).sub(this.pivot[parent]).applyQuaternion(this.turn[parent]).add(this.at[parent]);
    this.turn[child].copy(this.turn[parent]).multiply(q);
  }

  private euler(x: number, y: number, z: number): THREE.Quaternion {
    return q1.setFromEuler(e1.set(x, y, z, 'YXZ'));
  }

  update(dt: number, mood: Mood, ground: Footing): void {
    this.time += dt;
    const t = this.time;
    const m = mood;
    const id = this.id;
    this.sleeps = m.asleep;
    const up = part(m.asleep, SLEEP.stem); // 1: the stem still stands as a tree
    const live = 1 - Math.max(up, 0.8 * m.down);
    const walks = m.asleep < 0.5 && this.sunk < 0.6;

    // ---- Its feet and hands on the ground.
    if (walks) {
      this.gait.step(dt * (1 + 1.1 * m.charge), (limb, out) => ground.stand(ground.toWorld(out.copy(this.limbs[limb].sole))), ground.velocity, m.down < 0.3, (f) => this.planted(f));
    } else this.gait.reset();
    const feet = this.gait.feet;

    // ---- Its weight: over what stands, off what lifts or is about to.
    let wx = 0;
    let wz = 0;
    let wy = 0;
    if (walks) {
      for (const f of feet) {
        const l = this.limbs[f.arm];
        const p = ground.toBody(this.tmp.copy(f.at));
        wx += (p.x - l.sole.x) * 0.16;
        wz += (p.z - l.sole.z) * 0.16;
        wy += Math.min(p.y, 0.4) * 0.25;
        const off = f.wait > 0 ? smooth(1 - f.wait / 0.24, 0, 1) : f.t < 1 ? 1 - smooth(f.t, 0.55, 1) : 0;
        wx -= Math.sign(l.sole.x) * 0.17 * off;
        wz -= Math.sign(l.sole.z) * 0.13 * off;
      }
    }
    const s = this.strike;
    const w = s ? (s.left > 0 ? 1 - s.left / Math.max(s.len, 0.01) : 1 - s.left) : 0; // 0..1 wound up, past 1: 1 + s since it landed
    const body = { x: 0, y: 0, z: 0, pitch: 0, roll: 0, yaw: 0, head: 0 };
    if (s) this.lean(s, w, body);

    // ---- The stem.
    this.breath += dt * (1.2 + 1.6 * m.anger + 1.2 * m.charge);
    const breath = Math.sin(this.breath) * live;
    const tall = 0.32 * m.open * live + 0.35 * m.roar;
    const sw = this.sway;
    const off = this.at[id.hips].copy(this.pivot[id.hips]);
    off.x += sw.x.step(clamp(wx, -0.6, 0.6) + body.x + 0.05 * Math.sin(t * 0.43) * live, dt);
    off.y += sw.y.step(clamp(wy, -0.5, 0.5) + body.y + 0.03 * breath + 0.12 * m.roar - 0.62 * m.down - SLEEP.down * up - 0.22 * m.charge, dt) - this.sunk;
    off.z += sw.z.step(clamp(wz, -0.6, 0.6) + body.z - 0.25 * m.roar + 0.1 * m.down + SLEEP.back * up, dt);
    const pitch = sw.pitch.step(body.pitch - 0.5 * tall + 0.40 * m.down + SLEEP.pitch * up + 0.26 * m.charge + 0.02 * breath, dt);
    const roll = sw.roll.step(body.roll - clamp(wx, -0.5, 0.5) * 0.35 + 0.02 * Math.sin(t * 0.61) * live + 0.12 * m.down, dt);
    const shake = m.roar * Math.sin(t * 34) * 0.018;
    this.turn[id.hips].copy(this.euler(pitch * 0.35, body.yaw * 0.25, roll * 0.5));
    if (walks) off.y -= this.lifts(id.hips, ground);
    this.hang(id.spine, id.hips, this.euler(pitch * 0.35 + 0.012 * breath, body.yaw * 0.35, roll * 0.3));
    this.hang(id.chest, id.spine, this.euler(pitch * 0.45 - 0.02 * breath, body.yaw * 0.4 + shake, roll * 0.3));

    // ---- The head: it looks at who hurts it or comes nearest; its tilt is its face.
    let ly = 0.10 * Math.sin(t * 0.37) * live;
    let lp = 0;
    if (this.watch && live > 0.2) {
      const p = this.tmp.copy(this.watch).sub(this.at[id.head]).applyQuaternion(q2.copy(this.turn[id.chest]).invert());
      ly = clamp(Math.atan2(p.x, p.z), -1.15, 1.15);
      lp = clamp(-Math.atan2(p.y, Math.hypot(p.x, p.z)) - 0.30, -0.35, 0.5);
    }
    const hy = this.headYaw.step(ly * live, dt);
    const hp = this.headPitch.step(lp * live + body.head - 0.30 * m.roar + SLEEP.head * up + 0.45 * m.down + 0.30 * m.charge, dt);
    const hr = this.headRoll.step((0.16 * Math.sin(t * 0.29) * (1 - m.anger) - 0.10 * hy) * live + 0.2 * m.down, dt);
    this.hang(id.head, id.chest, this.euler(hp, hy * 0.85 + shake * 2, hr));

    // ---- The bark plates: shut they close the split; open they stand out like shutters, never still.
    for (let i = 0; i < 6; i++) {
      const b = id[`plate${i}`];
      const side = i % 2 ? 1 : -1;
      const row = i >> 1;
      const o = smooth(m.open * 1.3 - 0.1 * row - (i % 2 ? 0.08 : 0), 0, 1) * (1.55 + 0.18 * Math.sin(i * 2.3)) + 0.05 * m.anger * Math.sin(t * 9 + i * 2) * (1 - m.open) + 0.05 * m.open * Math.sin(t * 2.1 + i) + 0.25 * m.roar;
      this.hang(b, row === 0 ? id.chest : id.spine, q1.setFromAxisAngle(HINGE, side * o));
    }

    // ---- Arms and legs.
    this.limbs.forEach((l, i) => this.reach(l, i, dt, m, w, ground));
    // The roots it drags behind it.
    for (const [n, d] of [['dragL', -1], ['dragR', 1]] as const) {
      this.hang(id[n], id.hips, this.euler(-pitch * 0.35 + 0.05 * Math.sin(t * 1.1 + d), 0.10 * Math.sin(t * 0.7 + d * 2) + clamp(ground.velocity.length() * 0.05, 0, 0.2) * d, -roll * 0.5));
    }
  }

  /** m its hips are too high for the legs it stands on: however tall it makes itself, its feet stay on the ground. */
  private lifts(hips: number, ground: Footing): number {
    let most = 0;
    for (const f of this.gait.feet) {
      const l = this.limbs[f.arm];
      if (l.parent !== hips || f.t < 1) continue;
      const root = this.elbow.copy(l.root).sub(this.pivot[hips]).applyQuaternion(this.turn[hips]).add(this.at[hips]);
      const ankle = ground.toBody(this.tmp.copy(f.at)).add(this.tmp2.copy(l.end).sub(l.sole));
      const long = (l.a + l.b) * 0.99;
      const aside = Math.min(long * 0.9, Math.hypot(root.x - ankle.x, root.z - ankle.z));
      most = Math.max(most, root.y - ankle.y - Math.sqrt(long * long - aside * aside));
    }
    return most;
  }

  private planted(f: Foot): void {
    this.yaw[f.arm] = NaN; // stands as it came down
    const hand = f.arm === HAND_L || f.arm === HAND_R;
    this.sway.y.speed -= hand ? 0.55 : 0.4;
    this.sway.pitch.speed += hand ? 0.12 : -0.05;
    this.onStep(f.arm, f.at);
  }

  /** What the whole body does for a strike. */
  private lean(s: Strike, w: number, b: { x: number; y: number; z: number; pitch: number; roll: number; yaw: number; head: number }): void {
    const up = smooth(w, 0.05, 0.6) * (1 - smooth(w, 0.93, 1));
    const hit = smooth(w, 0.95, 1.02) * (1 - smooth(w, 1.45, 2.2));
    switch (s.kind) {
      case 'slam':
        b.y = 0.30 * up - 0.55 * hit;
        b.z = -0.55 * up + 1.15 * hit;
        b.pitch = -0.30 * up + 0.48 * hit;
        b.roll = 0.16 * up - 0.10 * hit;
        b.yaw = -0.55 * up + 0.30 * hit;
        b.head = -0.1 * up;
        break;
      case 'throw': {
        const dig = smooth(w, 0, 0.18) * (1 - smooth(w, 0.42, 0.6));
        const back = smooth(w, 0.42, 0.72) * (1 - smooth(w, 0.93, 1));
        b.y = -0.45 * dig + 0.22 * back - 0.15 * hit;
        b.z = 0.2 * dig - 0.5 * back + 0.6 * hit;
        b.pitch = 0.25 * dig - 0.24 * back + 0.22 * hit;
        b.roll = -0.18 * dig + 0.12 * back;
        b.yaw = -0.2 * dig + 0.75 * back - 0.55 * hit;
        break;
      }
      case 'roots':
        b.y = 0.10 * up - 0.75 * hit; // (tall by leaning back: its feet stay down)
        b.z = -0.5 * up + 0.45 * hit;
        b.pitch = -0.36 * up + 0.42 * hit;
        b.head = 0.2 * hit;
        break;
      case 'wave': {
        const d = Math.sign(s.at.x) || 1;
        b.x = 0.35 * d * up - 0.3 * d * hit;
        b.y = 0.2 * up - 0.45 * hit;
        b.pitch = -0.12 * up + 0.3 * hit;
        b.roll = -0.2 * d * up + 0.15 * d * hit;
        b.yaw = 0.7 * d * up - 0.5 * d * hit;
        break;
      }
      case 'charge': {
        const low = smooth(w, 0, 0.35) * (1 - smooth(w, 1.0, 1.4));
        b.y = -0.42 * low;
        b.z = -0.45 * low;
        b.pitch = 0.3 * low;
        b.head = 0.15 * low;
        break;
      }
      case 'rain':
        b.y = 0.25 * up;
        b.pitch = -0.42 * up + 0.12 * hit;
        b.head = -0.45 * up;
        break;
    }
  }

  /** Where a strike takes this hand, and how much of it (0: it stands on the ground). */
  private swing(i: number, w: number, out: THREE.Vector3): number {
    const s = this.strike;
    if (!s) return 0;
    const at = s.at;
    const left = i === HAND_L;
    const side = left ? -1 : 1;
    const land = 1 - Math.min(0.5, 0.17 / Math.max(s.len, 0.2)); // the blow itself takes 0.17 s
    switch (s.kind) {
      case 'slam': {
        if (!left) return 0;
        const reach = Math.min(Math.hypot(at.x, at.z), 5.2);
        const a = Math.atan2(at.x, at.z);
        const hx = Math.sin(a) * reach;
        const hz = Math.cos(a) * reach;
        return track([[0, -2.2, 0.8, 1.4, 0], [0.22, -2.9, 2.2, 0.4, 1], [0.6, -1.7, 5.9, -0.9, 1], [land, -1.5, 6.1, -1.2, 1], [1, hx, 0.62, hz, 1], [1.55, hx, 0.55, hz, 1], [2.3, -2.0, 1.6, 1.8, 0]], w, out);
      }
      case 'throw': {
        if (left) return 0;
        const jerk = w > 0.2 && w < 0.4 ? 0.10 * Math.sin(w * 90) : 0;
        const k = track([[0, 2.2, 0.7, 1.5, 0], [0.18, 2.5, 0.30, 1.2, 1], [0.38, 2.5, 0.55, 1.1, 1], [0.7, 2.2, 5.2, -1.3, 1], [land, 2.1, 5.4, -1.6, 1], [1, 1.0, 4.9, 2.5, 1], [1.3, -0.3, 2.2, 3.0, 1], [2.0, 1.9, 1.2, 1.9, 0]], w, out);
        out.y += jerk;
        return k;
      }
      case 'roots':
        return track([[0, 2.2 * side, 0.8, 1.4, 0], [0.55, 2.3 * side, 5.7, 0.2, 1], [land, 2.1 * side, 6.0, 0, 1], [1, 0.95 * side, 0.30, 2.9, 1], [1.9, 0.95 * side, 0.22, 2.9, 1], [2.7, 2.1 * side, 1.0, 1.7, 0]], w, out);
      case 'wave': {
        const d = Math.sign(at.x) || 1;
        const near = side === d;
        const k = track([[0, 2.2 * side, 0.8, 1.4, 0], [0.55, d * (near ? 3.6 : 1.2), near ? 4.4 : 4.9, -0.3, 1], [land, d * (near ? 3.8 : 1.4), near ? 4.5 : 5.0, -0.7, 1], [1, d * (near ? 2.9 : 1.2), 0.35, near ? 1.9 : 2.9, 1], [1.45, -d * (near ? -0.8 : 1.6), 0.8, 3.0, 1], [2.2, 2.1 * side, 1.1, 1.6, 0]], w, out);
        return k;
      }
      case 'charge': {
        if (left) return 0;
        // It paws the ground, three times.
        const beat = w * 3;
        const f = beat % 1;
        if (w >= 1) return 0;
        out.set(2.1, 0.75 + 0.5 * Math.sin(Math.PI * smooth(f, 0, 0.45)) * (f < 0.45 ? 1 : 0), f < 0.45 ? mix(0.7, 2.6, smooth(f, 0, 0.45)) : mix(2.6, 0.7, smooth(f, 0.5, 1)));
        return smooth(w, 0, 0.1) * (1 - smooth(w, 0.92, 1));
      }
      case 'rain':
        return track([[0, 2.2 * side, 0.8, 1.4, 0], [0.5, 3.0 * side, 4.6, 0.9, 1], [0.95, 2.7 * side, 5.2, 0.8, 1], [1.05, 2.9 * side, 3.6, 1.6, 1], [1.8, 2.1 * side, 1.2, 1.6, 0]], w, out);
    }
  }

  private reach(l: Limb, i: number, dt: number, m: Mood, w: number, ground: Footing): void {
    const [bu, bl, bh, bg] = l.bones;
    this.at[bu].copy(l.root).sub(this.pivot[l.parent]).applyQuaternion(this.turn[l.parent]).add(this.at[l.parent]);
    const root = this.at[bu];
    const arm = i === HAND_L || i === HAND_R;
    const side = l.root.x < 0 ? -1 : 1;

    // As it stands: the wrist over where the hand or foot is.
    const f = this.gait.feet.find((x) => x.arm === i)!;
    const standing = m.asleep < 0.5 && this.sunk < 0.6;
    const sole = standing ? ground.toBody(this.tmp.copy(f.at)) : this.tmp.copy(l.sole).setY(-this.sunk);
    if (standing) {
      if (Number.isNaN(this.yaw[i]) || f.t < 1) this.yaw[i] = ground.yaw;
      const turnBy = clamp(Math.atan2(Math.sin(this.yaw[i] - ground.yaw), Math.cos(this.yaw[i] - ground.yaw)), -0.7, 0.7);
      const tip = f.t < 1 ? Math.sin(Math.PI * f.t) * (arm ? 0.55 : 0.35) : 0;
      this.standQ.setFromEuler(e1.set(tip, turnBy, 0, 'YXZ'));
    } else this.standQ.identity();
    const wrist = this.wrist.copy(l.end).sub(l.sole).applyQuaternion(this.standQ).add(sole);
    if (standing) {
      // Further off than it reaches (it turns quicker than it steps): it drags over the ground, and doesn't hang above it.
      const down = root.y - wrist.y;
      const far = (l.a + l.b) * 0.99;
      if (down < far * 0.97) {
        const most = Math.sqrt(far * far - down * down);
        const off = Math.hypot(wrist.x - root.x, wrist.z - root.z);
        if (off > most) {
          wrist.x = root.x + ((wrist.x - root.x) * most) / off;
          wrist.z = root.z + ((wrist.z - root.z) * most) / off;
        }
      }
    }
    this.pole.copy(l.pole);
    let follow = 0; // how much the hand goes with the forearm

    if (arm) {
      // Asleep: the club straight down along the stem, its root ball in the ground; the hand up and out, a low bough.
      const sleeps = part(m.asleep, side < 0 ? SLEEP.club : SLEEP.bough);
      if (sleeps > 0) {
        const o = side < 0 ? SLEEP.root : SLEEP.hand;
        this.aim.set(root.x + o[0], root.y + o[1], root.z + o[2]);
        wrist.lerp(this.aim, sleeps);
        if (side < 0) this.pole.lerp(this.tmp2.set(-0.5, 0, 1), sleeps).normalize();
        else {
          this.pole.lerp(this.tmp2.set(SLEEP.crook[0], SLEEP.crook[1], SLEEP.crook[2]), sleeps).normalize();
          follow = sleeps;
        }
      }
      // Brought down: it lies on its forearms.
      if (m.down > 0) {
        this.aim.set(side * 1.75, 0.55, 2.35);
        wrist.lerp(this.aim, m.down);
        follow = Math.max(follow, 0.6 * m.down);
      }
      if (m.roar > 0) {
        this.aim.set(side * 3.3, 4.6 + 0.12 * Math.sin(this.time * 27 + i), 0.6);
        wrist.lerp(this.aim, m.roar);
        follow = Math.max(follow, m.roar);
      }
      const k = this.swing(i, w, this.aim);
      if (k > 0) {
        wrist.lerp(this.aim, k);
        follow = Math.max(follow, k);
        this.pole.lerp(this.tmp2.set(side, -0.35, -0.7), k).normalize();
      }
      // Limp: it hangs from the shoulder and swings with the body.
      const limp = i === HAND_L ? m.limpL : m.limpR;
      const sp = this.limp[i === HAND_L ? 0 : 1];
      const sw = sp.step(-this.sway.z.speed * 0.25 - this.sway.pitch.v * 0.8, dt);
      if (limp > 0) {
        this.aim.copy(root).add(this.tmp2.set(side * 0.55, -(l.a + l.b) * 0.965, 0.25 + sw));
        this.aim.y = Math.max(this.aim.y, l.end.y * 0.75);
        wrist.lerp(this.aim, limp);
        follow = Math.max(follow, limp);
      }
    } else {
      const roots = part(m.asleep, SLEEP.club);
      if (roots > 0) wrist.lerp(this.aim.set(side * SLEEP.feet[0], SLEEP.feet[1] - this.sunk, l.end.z), roots);
    }

    // Two stiff pieces between the shoulder and the wrist.
    const d = this.tmp.copy(wrist).sub(root);
    const long = l.a + l.b;
    const dist = clamp(d.length(), Math.abs(l.a - l.b) + 0.05, long * 0.995);
    d.normalize();
    wrist.copy(root).addScaledVector(d, dist);
    const along = (l.a * l.a - l.b * l.b + dist * dist) / (2 * dist);
    const out = Math.sqrt(Math.max(0, l.a * l.a - along * along));
    const pole = this.pole.addScaledVector(d, -this.pole.dot(d)).normalize();
    this.elbow.copy(root).addScaledVector(d, along).addScaledVector(pole, out);

    const upper0 = this.aim.copy(l.joint).sub(l.root);
    const lower0 = this.tmp2.copy(l.end).sub(l.joint);
    const pole0 = l.pole;
    turn(upper0, pole0, this.sub(this.elbow, root), pole, this.turn[bu]);
    this.at[bl].copy(this.elbow);
    turn(lower0, pole0, this.sub(wrist, this.elbow), pole, this.turn[bl]);
    this.at[bh].copy(wrist);
    this.handQ.copy(this.standQ);
    if (follow > 0) this.handQ.slerp(this.turn[bl], follow);
    if (!arm && m.asleep > 0) this.handQ.slerp(q2.setFromAxisAngle(Y, side * 0.9), part(m.asleep, SLEEP.club));
    this.turn[bh].copy(this.handQ);
    if (bg >= 0) this.hang(bg, bh, this.grip(w));
  }

  private sleeps = 0;
  private d = new THREE.Vector3();
  private sub(a: THREE.Vector3, b: THREE.Vector3): THREE.Vector3 {
    return this.d.copy(a).sub(b);
  }

  /** The fingers: spread on the ground, clenched round what it tears loose. */
  private grip(w: number): THREE.Quaternion {
    const s = this.strike;
    let k = 0;
    if (s?.kind === 'throw') k = smooth(w, 0.16, 0.36) * (1 - smooth(w, 0.97, 1.02));
    if (s?.kind === 'rain') k = -0.35 * smooth(w, 0.3, 0.8) * (1 - smooth(w, 1.2, 1.8));
    if (s?.kind === 'roots') k = -0.5 * smooth(w, 0.9, 1) * (1 - smooth(w, 1.8, 2.4));
    k += 0.7 * part(this.sleeps, SLEEP.bough) * (1 - Math.min(1, Math.abs(k))); // (asleep: a knot at a branch's end, no hand)
    return q1.setFromAxisAngle(X, 0.95 * k);
  }
}
