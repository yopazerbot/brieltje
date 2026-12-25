import * as THREE from 'three';
import type { Part } from './bandSynth';
import type { AtPlay, PlayHand } from './held';

/**
 * How someone sits at the drums (toys/drums.ts): on the stool, a stick in each hand, held over what they look at or
 * struck last. A blow comes down in a thirtieth of a second and springs back; the hand nearest takes it, or the other one
 * when that has just struck, so quick blows go left, right, left. Given on the kit's own plan (x to the player's right, y
 * over the stage, z towards them) as where the hands are, for the figure (net/swat.ts PLAY).
 */

/** What a stick can land on. */
export type Struck = 'snare' | 'hat' | 'tom' | 'tom2' | 'floor' | 'crash' | 'ride';
type Spot = readonly [number, number, number];
export interface KitPart {
  /** The middle of what is struck, the way it faces, how far it reaches from there (m) */
  mid: Spot;
  up: Spot;
  r: number;
  /** A cymbal: its rim hangs this much under its middle (m) */
  rim: number;
  /** Where a stick lands */
  tip: Spot;
}
/** Where the one on the stool is: the hips, on the plan; and the feet */
export const STOOL = [0.02, 0.5] as const;
const FEET = [[-0.13, 0.13], [0.1, 0.1]] as const;
/** The café's own kit (tools/sparrenhof_things.py drums), measured; `at`: how far from its middle a stick lands, as a part of its reach, towards the player */
const part = (x: number, y: number, z: number, up: Spot, r: number, rim: number, at: number): KitPart => {
  // Towards the player, along its own face.
  const to = new THREE.Vector3(STOOL[0] - x, 0, STOOL[1] - z).normalize();
  const n = new THREE.Vector3(...up).normalize();
  to.addScaledVector(n, -to.dot(n)).normalize();
  const tip = new THREE.Vector3(x, y, z).addScaledVector(to, at * r).addScaledVector(n, -rim * at + 0.004);
  return { mid: [x, y, z], up: [n.x, n.y, n.z], r, rim, tip: [tip.x, tip.y, tip.z] };
};
export const KIT_AT: Record<Struck, KitPart> = {
  snare: part(-0.36, 0.652, 0.108, [0, 0.996, -0.087], 0.183, 0, 0.18),
  hat: part(-0.62, 0.862, -0.02, [0, 1, 0], 0.175, 0.03, 0.62),
  tom: part(-0.15, 0.762, -0.071, [0, 0.94, 0.342], 0.133, 0, 0.15),
  tom2: part(0.17, 0.77, -0.064, [0, 0.94, 0.342], 0.153, 0, 0.15),
  floor: part(0.45, 0.562, 0.17, [0, 1, 0], 0.203, 0, 0.2),
  crash: part(-0.46, 1.13, -0.36, [-0.083, 0.97, 0.227], 0.2, 0.03, 0.86),
  ride: part(0.56, 1.02, -0.3, [0.121, 0.97, 0.21], 0.255, 0.03, 0.66),
};
export const STRUCK = Object.keys(KIT_AT) as Struck[];
/** What a part of the kit is struck on; null: a foot does it */
export const struckOf = (p: Part): Struck | null => (p === 'open' ? 'hat' : p === 'bass' || p === 'pedal' ? null : p);

/** A stick: m from where it is held to its tip, and to its other end */
export const STICK = [0.275, 0.125] as const;
/** s a blow takes to come down, and so much more for each m to get there; m it hangs over what is next, and springs back at most */
const DOWN = 0.034;
const REACH = 0.05;
const HANG = 0.085;
const SPRING = 0.2;
/** s for a hand to go over to what is looked at */
const OVER = 0.17;
/** Where each elbow is on the plan (x, z), the way it points (x to its own side, y, z): behind, and down once the hand is across the body, from where on (x); and the middle of what each hand takes by itself */
const ELBOW = [[-0.28, 0.64], [0.3, 0.64]] as const;
const POINTS: Spot = [0.44, 0.84, 1.1];
const ACROSS: Spot = [0.6, 0.2, 0.5];
const PAST = [0.24, 0.2] as const;
/** How far a stick points inwards from the hand that has it (rad); from the hollow of the hand to its thumb and first finger: along it, to its palm, to its inner side (m) */
const INWARD = 0.46;
const PINCH = [0.049, 0.026, 0.052] as const;
const HOME = [-0.34, 0.24] as const;
/** The stick's slope as it lands (rad, its tip down): on something low, and less so for each m higher */
const SLOPE = { low: 0.44, at: 0.62, less: 1.1, least: -0.14 };
/** m the hips go down to the stool; how far the body leans ahead (rad); how much of a blow's rise the hand makes good */
const SIT = 0.36;
const LEAN = 0.1;
const LIFT = 0.42;

const newHand = (): PlayHand => ({ w: 0, at: new THREE.Vector3(), along: new THREE.Vector3(), palm: new THREE.Vector3(), elbow: new THREE.Vector3(), curl: [0.62, 0.9, 1.15, 1.3, 1.35] });

interface Arm {
  hand: PlayHand;
  /** What it is over, where the tip comes from and how far on its way it is (0 to 1), in how many seconds */
  on: Struck;
  from: THREE.Vector3;
  gone: number;
  time: number;
  /** m over it; s since the blow, how hard; -1: none lately */
  up: number;
  top: number;
  since: number;
  hard: number;
  tip: THREE.Vector3;
  way: THREE.Quaternion;
}

export class Drummer {
  readonly arms: [Arm, Arm] = [0, 1].map((j) => ({
    hand: newHand(), on: j ? 'floor' : 'snare', from: new THREE.Vector3(), gone: 1, time: OVER, up: HANG, top: HANG, since: 9, hard: 0, tip: new THREE.Vector3(...KIT_AT[j ? 'floor' : 'snare'].tip), way: new THREE.Quaternion(),
  })) as [Arm, Arm];
  readonly pose: AtPlay = { yaw: 0, hands: [this.arms[0].hand, this.arms[1].hand], lean: [0, 0], twist: 0, feet: null, drop: 0, level: 0.6 };
  /** On the stool with both sticks (0 to 1), eased; and how far down on it */
  at = 0;
  private sat = 0;
  /** A nod with every strong blow (0 to 1) */
  nod = 0;
  private aside = 0;
  /** What the hands wait over */
  private next: Struck = 'snare';
  private readonly feet: [[number, number], [number, number]] = [[0, 0], [0, 0]];

  /** The hand that takes a blow on `p`: the nearer one, unless it has just struck. */
  private takes(p: Struck): 0 | 1 {
    const x = KIT_AT[p].tip[0];
    const cost = ([0, 1] as const).map((j) => {
      const a = this.arms[j], other = this.arms[1 - j];
      const busy = Math.max(0, 1 - Math.max(0, a.since - 0.1) / 0.14) * 1.2;
      // No arms crossed low over the drums.
      const past = Math.max(0, j ? KIT_AT[other.on].tip[0] - x : x - KIT_AT[other.on].tip[0]) * (other.since < 0.5 ? 1.2 : 0.3);
      return Math.abs(x - HOME[j]) + busy + past;
    });
    return cost[1] < cost[0] ? 1 : 0;
  }

  private goes(a: Arm, p: Struck, time: number): void {
    a.from.copy(a.tip);
    a.on = p;
    a.gone = 0;
    a.time = time;
  }

  /** A blow on `what`, `hard` (0 to 1). */
  hit(what: Part, hard: number): void {
    const p = struckOf(what);
    if (hard > 0.6) this.nod = Math.min(1, this.nod + 0.6 * hard);
    if (!p) return;
    const a = this.arms[this.takes(p)];
    _v.set(...KIT_AT[p].tip);
    this.goes(a, p, DOWN + REACH * Math.max(0, _v.distanceTo(a.tip) - a.up));
    a.top = Math.max(0.03, a.up);
    a.since = 0;
    a.hard = hard;
    this.next = p;
  }

  /** What they look at: a hand goes over there. */
  looks(p: Struck): void {
    if (p === this.next) return;
    this.next = p;
    const a = this.arms[this.takes(p)];
    if (a.on !== p && a.since > 0.16) this.goes(a, p, OVER);
  }

  /**
   * One frame: `place`: the kit's plan in the world; `face`: the yaw of someone who sits there; `there`: on the stool, so
   * the sticks may go up; `sticks`: theirs.
   */
  step(dt: number, place: THREE.Matrix4, face: number, there: boolean, sticks: readonly [THREE.Object3D, THREE.Object3D] | null): AtPlay {
    const k = (rate: number) => 1 - Math.exp(-dt * rate);
    this.at += ((there ? 1 : 0) - this.at) * k(there ? 7 : 12);
    this.sat += ((there ? 1 : 0) - this.sat) * k(there ? 8 : 9);
    this.nod *= Math.exp(-dt * 6);
    const q = _q.setFromRotationMatrix(place);
    this.arms.forEach((a, j) => {
      const at = KIT_AT[a.on];
      a.gone = Math.min(1, a.gone + dt / a.time);
      a.since += dt;
      // How high over it: down with the blow, back up by itself, then to where it waits.
      if (a.since < a.time) a.up = a.top * (1 - (a.since / a.time) ** 2);
      else {
        const t = a.since - a.time;
        const back = HANG * 0.5 + SPRING * a.hard;
        const to = a.hard && t < 0.13 ? back : HANG + (this.next === a.on ? 0.03 : 0);
        if (t < dt) a.up = 0;
        a.up += (to - a.up) * k(a.hard && t < 0.13 ? 17 : 7);
      }
      const g = a.gone * a.gone * (3 - 2 * a.gone);
      _n.set(...at.up);
      a.tip.set(...at.tip);
      if (a.gone < 1) {
        // Over whatever is between, in an arc.
        const far = a.from.distanceTo(a.tip);
        a.tip.lerpVectors(a.from, _v.copy(a.tip).addScaledVector(_n, a.up), g).addScaledVector(_y, Math.min(0.09, far * 0.22) * Math.sin(Math.PI * g) * (a.since < a.time ? 0.4 : 1));
      } else a.tip.addScaledVector(_n, a.up);
      this.hold(a, j as 0 | 1, at);
      const h = a.hand;
      for (const v of [h.at, h.elbow]) v.applyMatrix4(place);
      for (const v of [h.along, h.palm]) v.applyQuaternion(q);
      h.w = this.at;
      const stick = sticks?.[j];
      h.prop = this.at > 0.02 ? stick ?? null : null;
      if (stick && this.at > 0.02) {
        // From where the fingers have it to where its tip must be.
        _v.copy(a.tip).applyMatrix4(place).sub(stick.position);
        if (_v.lengthSq() > 0.01) a.way.setFromUnitVectors(_z, _v.normalize());
        stick.quaternion.copy(a.way);
      }
    });
    const p = this.pose;
    p.yaw = face;
    const mid = (this.arms[0].tip.x + this.arms[1].tip.x) / 2 - (HOME[0] + HOME[1]) / 2;
    this.aside += (Math.max(-0.4, Math.min(0.4, mid)) - this.aside) * k(6);
    const [c, s] = [Math.cos(face), Math.sin(face)];
    const [lx, lz] = [this.aside * 0.18 * this.at, -(LEAN + 0.05 * this.nod) * this.sat];
    p.lean = [lx * c + lz * s, -lx * s + lz * c];
    p.twist = -this.aside * 0.55 * this.at;
    p.drop = SIT * this.sat;
    FEET.forEach(([x, z], i) => {
      _v.set(x, 0, z).applyMatrix4(place);
      this.feet[i][0] = _v.x;
      this.feet[i][1] = _v.z;
    });
    p.feet = this.sat > 0.15 ? this.feet : null;
    return p;
  }

  /** The hand behind a stick whose tip is where it is: on the plan. */
  private hold(a: Arm, j: 0 | 1, at: KitPart): void {
    const h = a.hand, out = j ? 1 : -1;
    // The slope a stick lands with there.
    const elbow = ELBOW[j];
    const slope = Math.max(SLOPE.least, SLOPE.low - Math.max(0, at.tip[1] - SLOPE.at) * SLOPE.less);
    const land = _v.copy(a.tip);
    const lift = a.up;
    land.y -= lift;
    const flat = STICK[0] * Math.cos(slope);
    // The forearm from the elbow to the fingers, the stick from there, turned in from it: the triangle that ends at the tip.
    const far = Math.max(flat * 1.2, Math.hypot(land.x - elbow[0], land.z - elbow[1]));
    const arm = Math.sqrt(far * far - (flat * Math.sin(INWARD)) ** 2) - flat * Math.cos(INWARD);
    const turn = Math.asin((flat * Math.sin(INWARD)) / far) * out + Math.atan2(land.x - elbow[0], elbow[1] - land.z);
    const ahead = _n.set(Math.sin(turn), 0, -Math.cos(turn));
    // Where the fingers are: a little higher as the tip goes up, the rest is the wrist's.
    const pinch = _p.set(elbow[0] + ahead.x * arm, land.y, elbow[1] + ahead.z * arm);
    pinch.y += STICK[0] * Math.sin(slope) + lift * LIFT;
    const way = _w.copy(a.tip).sub(pinch).normalize();
    // The back of the hand goes with the stick, not all the way.
    const up = Math.asin(Math.max(-1, Math.min(1, way.y)));
    const by = 0.62 * up + 0.05;
    h.along.copy(ahead).multiplyScalar(Math.cos(by));
    h.along.y = Math.sin(by);
    // The palm down, and in a little.
    _s.crossVectors(h.along, _y).normalize();
    h.palm.copy(_y).multiplyScalar(-0.92).addScaledVector(_s, -out * 0.38).normalize();
    _s.crossVectors(h.along, h.palm).normalize();
    h.at.copy(pinch).addScaledVector(h.along, -PINCH[0]).addScaledVector(h.palm, -PINCH[1]).addScaledVector(_s, -out * PINCH[2]);
    const past = Math.max(0, Math.min(1, (PAST[0] - pinch.x * out) / PAST[1]));
    h.elbow.set(...POINTS).lerp(_s.set(...ACROSS), past);
    h.elbow.x *= out;
  }
}

const _v = new THREE.Vector3();
const _n = new THREE.Vector3();
const _p = new THREE.Vector3();
const _w = new THREE.Vector3();
const _s = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _y = new THREE.Vector3(0, 1, 0);
const _z = new THREE.Vector3(0, 0, 1);
