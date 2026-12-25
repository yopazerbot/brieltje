import * as THREE from 'three';
import type { AtPlay, PlayHand } from './held';

/**
 * Two hands at the keyboard on the Sparrenhof's stage (toys/keys.ts), and where its keys are. The left hand has the keys
 * below the middle C, the right hand the others. A hand goes to the key with the finger that is nearest, that finger goes
 * down and the others lift; with more than one key at once it spreads over them.
 */

/** On the keyboard's own plan (x to the right of whoever plays, z towards them, m): five octaves from C to C, as the café has them (tools/sparrenhof_things.py keyboard) */
export const LOW = 36;
export const HIGH = 96;
export const WIDE = 0.96 / 36;
/** How high the white and the black keys lie, how far back they go, where the black ones and the white ones end */
export const TOP = 0.872;
export const BLACK = 0.8815;
export const BACK = 0.02;
export const SHORT = 0.095;
export const FRONT = 0.145;
/** m a key goes down at its front */
export const DEEP = 0.0085;
/** The first key of the right hand */
export const RIGHT = 58;

const STEPS = [0, 0.5, 1, 1.5, 2, 3, 3.5, 4, 4.5, 5, 5.5, 6];
const WHITES = [0, 2, 4, 5, 7, 9, 11];
export const isBlack = (n: number): boolean => STEPS[n % 12] % 1 !== 0;
/** The middle of key `n` along the keyboard. */
export const keyAt = (n: number): number => (7 * Math.floor(n / 12) + STEPS[n % 12] - 38.5) * WIDE;
/** The white key at `x`. */
export function whiteAt(x: number): number {
  const w = Math.max(0, Math.min(35, Math.floor(x / WIDE + 18)));
  return LOW + 12 * Math.floor(w / 7) + WHITES[w % 7];
}
/** The black key beside white key `n`: to its right, or else to its left. */
export const blackBy = (n: number): number => (n < HIGH - 1 && isBlack(n + 1) ? n + 1 : n - 1);

/** Where one stands (x, z), and one's feet. */
export const STAND = [-0.03, 0.56] as const;
const FEET = [[-0.19, 0.6], [0.12, 0.53]] as const;

/** A way to hold a hand: the fingers from the thumb on, how far it is rolled to its little finger (rad), and from the hollow of the hand to the tips that count: along it, to its palm, to its inner side (m, measured on the figure) */
interface Hold {
  curl: readonly [number, number, number, number, number];
  roll: number;
  tip: readonly [number, number, number];
}
/** One finger down, the others lifted */
const PRESS: readonly Hold[] = [
  { curl: [0.9, 1.05, -0.5, -0.5, -0.5], roll: -0.08, tip: [0.014, 0.039, 0.056] },
  { curl: [0, 1.4, -0.6, -0.6, -0.6], roll: 0, tip: [0.046, 0.039, 0.039] },
  { curl: [0, 1.05, 0.5, -0.7, -0.7], roll: 0, tip: [0.052, 0.038, 0.018] },
  { curl: [0, 1, -0.7, 0.1, -0.5], roll: 0.16, tip: [0.044, 0.03, -0.008] },
  { curl: [0, 1, -0.7, -0.9, 0.1], roll: 0.24, tip: [0.015, 0.027, -0.021] },
];
/** All of them over the keys */
const OVER: Hold['curl'] = [0.2, 1.2, 0.1, 0.1, 0.1];
const OVER_TIP = [[0.024, 0.028, 0.069], [0.064, 0.032, 0.041], [0.067, 0.036, 0.018], [0.044, 0.03, -0.008], [0.015, 0.027, -0.021]] as const;
/** Several at once: the thumb, the middle and the little finger; the middle between the outer two */
const SPREAD: Hold = { curl: [0.45, 1, 0, -0.7, 0], roll: 0.05, tip: [0.03, 0.031, 0.022] };
/** Where a tip lands on a white and on a black key; how high it waits, and lifts between two notes */
const ON = [0.127, 0.079] as const;
const WAITS = 0.01;
/** The elbows (x to their own side, z), and the way they point: down and behind */
const ELBOW = [0.3, 0.55] as const;
const POINTS = [0.44, 0.6, 1.1] as const;
const LEAN = 0.07;

interface Side {
  hand: PlayHand;
  /** The keys it has down, the last one last; the finger, and the key it is at */
  down: number[];
  finger: number;
  key: number;
  /** The hollow of the hand on the plan, its roll; set once */
  at: THREE.Vector3;
  roll: number;
  curl: [number, number, number, number, number];
  /** s since it last went down */
  since: number;
}

export class Pianist {
  private readonly sides: [Side, Side] = [0, 1].map((j) => ({
    hand: { w: 0, at: new THREE.Vector3(), along: new THREE.Vector3(), palm: new THREE.Vector3(), elbow: new THREE.Vector3(), curl: [...OVER] },
    down: [], finger: 2, key: j ? 67 : 52, at: new THREE.Vector3(NaN, 0, 0), roll: 0, curl: [...OVER], since: 9,
  })) as unknown as [Side, Side];
  readonly pose: AtPlay = { yaw: 0, hands: [this.sides[0].hand, this.sides[1].hand], lean: [0, 0], twist: 0, feet: null, level: 0.5 };
  /** At the keys with both hands (0 to 1), eased */
  at = 0;
  /** A nod with every note (0 to 1) */
  nod = 0;
  private aside = 0;
  private readonly feet: [[number, number], [number, number]] = [[0, 0], [0, 0]];

  press(n: number, hard: number): void {
    const j = n < RIGHT ? 0 : 1;
    const s = this.sides[j];
    s.down = s.down.filter((k) => k !== n);
    s.down.push(n);
    this.nod = Math.min(1, this.nod + 0.4 * hard);
    if (s.down.length === 1) {
      // The nearest finger, not twice the same one on another key; the short ones not on a black key.
      const inner = j ? -1 : 1;
      const mid = Number.isNaN(s.at.x) ? keyAt(s.key) : s.at.x;
      let least = Infinity;
      let best = 2;
      PRESS.forEach((p, f) => {
        const far = Math.abs(keyAt(n) - mid - inner * p.tip[2]);
        const cost = far + (f === s.finger && n !== s.key && s.since < 0.5 ? 0.02 : 0) + (isBlack(n) && (f === 0 || f === 4) ? 0.03 : 0) + (f === 0 ? 0.006 : 0);
        if (cost < least) [least, best] = [cost, f];
      });
      s.finger = best;
    }
    s.key = n;
    s.since = 0;
  }

  release(n: number): void {
    for (const s of this.sides) s.down = s.down.filter((k) => k !== n);
  }

  /** A hand goes over key `n`, without playing it. */
  over(n: number): void {
    const s = this.sides[n < RIGHT ? 0 : 1];
    if (s.down.length || s.key === n) return;
    s.key = n;
    s.finger = 1;
  }

  /** Every key up; both hands back to the middle. */
  clear(): void {
    this.sides.forEach((s, j) => {
      s.down = [];
      s.key = j ? 67 : 52;
      s.finger = 2;
    });
  }

  /** One frame: `place`: the keyboard's plan in the world; `face`: the yaw of someone who plays; `there`: at the keys. */
  step(dt: number, place: THREE.Matrix4, face: number, there: boolean): AtPlay {
    const k = (rate: number) => 1 - Math.exp(-dt * rate);
    this.at += ((there ? 1 : 0) - this.at) * k(there ? 8 : 12);
    this.nod *= Math.exp(-dt * 5);
    const q = _q.setFromRotationMatrix(place);
    this.sides.forEach((s, j) => {
      s.since += dt;
      const out = j ? 1 : -1;
      const many = s.down.length > 1;
      const hold = many ? SPREAD : PRESS[s.finger];
      const pressed = s.down.length > 0;
      const n = pressed ? s.down[s.down.length - 1] : s.key;
      const x = many ? (keyAt(Math.min(...s.down)) + keyAt(Math.max(...s.down))) / 2 : keyAt(n);
      const black = !many && isBlack(n);
      _tip.set(x, (black ? BLACK : TOP) + (pressed ? -DEEP * 0.85 : WAITS), ON[black ? 1 : 0]);
      // The hand goes with its forearm, not all the way, a little down.
      const turn = 0.6 * Math.atan2(x - out * ELBOW[0], ELBOW[1] - _tip.z);
      const slope = 0.15;
      _a.set(Math.sin(turn) * Math.cos(slope), -Math.sin(slope), -Math.cos(turn) * Math.cos(slope));
      _in.set(-out * Math.cos(turn), 0, -out * Math.sin(turn));
      _p.crossVectors(_a, _in).multiplyScalar(out).normalize();
      if (_p.y > 0) _p.negate();
      s.roll += ((pressed ? hold.roll : 0) - s.roll) * k(20);
      const [c, r] = [Math.cos(s.roll), Math.sin(s.roll)];
      _palm.copy(_p).multiplyScalar(c).addScaledVector(_in, r);
      _in.multiplyScalar(c).addScaledVector(_p, -r);
      const [t0, t1, t2] = pressed ? hold.tip : OVER_TIP[s.finger];
      _goal.copy(_tip).addScaledVector(_a, -t0).addScaledVector(_palm, -t1).addScaledVector(_in, -t2);
      if (Number.isNaN(s.at.x)) s.at.copy(_goal);
      // Down at once, and there in time; over the keys in between when it goes far.
      const far = Math.abs(_goal.x - s.at.x);
      s.at.lerp(_goal, k(pressed && s.since < 0.2 ? 48 : 15));
      const h = s.hand;
      h.at.copy(s.at);
      h.at.y += Math.min(0.03, far * 0.25);
      const want = pressed ? hold.curl : OVER;
      for (let f = 0; f < 5; f++) s.curl[f] += (want[f] - s.curl[f]) * k(pressed ? 45 : 18);
      h.curl = s.curl;
      h.along.copy(_a);
      h.palm.copy(_palm);
      h.elbow.set(out * POINTS[0], POINTS[1], POINTS[2]);
      for (const v of [h.at, h.elbow]) v.applyMatrix4(place);
      for (const v of [h.along, h.palm]) v.applyQuaternion(q);
      h.w = this.at;
    });
    const p = this.pose;
    p.yaw = face;
    const mid = (this.sides[0].at.x + this.sides[1].at.x) / 2 - STAND[0];
    this.aside += (Math.max(-0.35, Math.min(0.35, mid)) - this.aside) * k(4);
    const [c, s] = [Math.cos(face), Math.sin(face)];
    const [lx, lz] = [this.aside * 0.35 * this.at, -(LEAN + 0.03 * this.nod) * this.at];
    p.lean = [lx * c + lz * s, -lx * s + lz * c];
    p.twist = -this.aside * 0.3 * this.at;
    FEET.forEach(([x, z], i) => {
      _tip.set(x, 0, z).applyMatrix4(place);
      this.feet[i][0] = _tip.x;
      this.feet[i][1] = _tip.z;
    });
    p.feet = this.at > 0.15 ? this.feet : null;
    return p;
  }
}

const _tip = new THREE.Vector3();
const _goal = new THREE.Vector3();
const _a = new THREE.Vector3();
const _in = new THREE.Vector3();
const _p = new THREE.Vector3();
const _palm = new THREE.Vector3();
const _q = new THREE.Quaternion();
