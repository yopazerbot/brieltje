import * as THREE from 'three';
import type { AtPlay, PlayHand } from '../toys/held';
import { HANG, type WayRope } from './rope';

/**
 * How someone goes over a rope, for their figure (net/swat.ts PLAY): foot before foot on it; on a bridge a hand sliding on
 * along each hand rope, on a single rope the arms out and working against the lean; or hanging under it, hand over hand.
 * From the place alone, so others see it without a word more in the messages: how far along, how high, how far aside.
 */

/** m from one foot to the next, the same for the hands on a bridge and under the rope */
const STEP = { single: 0.4, bridge: 0.48, hand: 0.34, hang: 0.3 };
/** The share of a stride a foot (a hand) is on its way */
const AIR = 0.45;

const ease = (k: number): number => (k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k));
const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;

type Curl = [number, number, number, number, number];
const newHand = (): PlayHand & { curl: Curl } => ({ w: 0, at: new THREE.Vector3(), along: new THREE.Vector3(), palm: new THREE.Vector3(), elbow: new THREE.Vector3(), curl: [0, 0, 0, 0, 0] });

const P = { x: 0, y: 0, z: 0 };
const V = new THREE.Vector3();

export class RopeWalker {
  private readonly left = newHand();
  private readonly right = newHand();
  private readonly feet: [[number, number, number], [number, number, number]] = [[0, 0, 0], [0, 0, 0]];
  readonly pose: AtPlay & { lean: [number, number] } = { yaw: 0, hands: [this.left, this.right], lean: [0, 0], twist: 0, feet: this.feet, hang: 0 };
  /** m come along it, and where they were */
  private gone = 0;
  private was = NaN;
  private clock = Math.random() * 10;

  /**
   * Someone `d` m along `rope`, their feet at (x, y, z), going over it one way or the other (`dir`), leaning by `lean`
   * (rad, + to the rope's right). `hang`: how far they are down from standing on it (0) to hanging under it (1).
   * `eyes`: seen from their own eyes, the arms out a little further ahead, or you wouldn't see them at all.
   */
  step(dt: number, rope: WayRope, d: number, x: number, y: number, z: number, dir: 1 | -1, lean: number, hang: number, eyes = false): AtPlay {
    this.clock += dt;
    if (!Number.isNaN(this.was)) this.gone += Math.min(0.3, Math.abs(d - this.was));
    this.was = d;
    const { way, right, length, spec } = rope;
    const [wx, wz] = [way[0] * dir, way[1] * dir];
    const [rx, rz] = [right[0] * dir, right[1] * dir]; // to their own right
    const own = lean * dir;
    const p = this.pose;
    p.yaw = Math.atan2(-wx, -wz);
    p.hang = hang;
    const bridge = spec.kind === 'bridge';
    const stride = hang > 0.5 ? STEP.hang : bridge ? STEP.bridge : STEP.single;
    // The feet: one before the other on the rope, the one on its way past the other round the outside.
    for (const [i, s] of [[0, -1], [1, 1]] as const) {
      const c = this.gone / (2 * stride) + (i ? 0.5 : 0);
      const f = c - Math.floor(c);
      const m = f < AIR ? ease(f / AIR) : 1;
      const arc = f < AIR ? Math.sin((Math.PI * f) / AIR) : 0;
      const ahead = stride * (2 * (m - f) - (1 - AIR));
      const t = (d + ahead * dir) / length;
      const foot = this.feet[i];
      if (t > 0 && t < 1) rope.point(t, P);
      else {
        P.x = x + wx * ahead;
        P.y = rope.floor(d + ahead * dir);
        P.z = z + wz * ahead;
      }
      const out = s * (0.02 + 0.09 * arc);
      // Under it the legs hang, one a little before the other, and swing after the body.
      const h = ease(hang * 1.6);
      const swing = 0.07 * Math.sin(this.clock * 2.1 + i * 2.4) + (i ? 0.08 : -0.05);
      foot[0] = lerp(P.x + rx * out, x + wx * swing + rx * s * 0.09, h);
      foot[1] = lerp(P.z + rz * out, z + wz * swing + rz * s * 0.09, h);
      foot[2] = lerp(P.y - y + 0.05 * arc, (i ? 0.1 : 0.02) + 0.03 * Math.sin(this.clock * 2.1 + i * 2), h);
    }
    // The hands.
    const hurry = Math.min(1, Math.abs(own) / 0.6) ** 2;
    const tilt = -1.35 * own + 0.1 * Math.sin(this.clock * 1.7) + hurry * 0.5 * Math.sin(this.clock * 11);
    for (const [hand, s] of [[this.left, -1], [this.right, 1]] as const) {
      hand.w = 1;
      if (bridge) {
        const c = this.gone / (2 * STEP.hand) + (s < 0 ? 0.25 : 0.75);
        const f = c - Math.floor(c);
        const m = f < AIR ? ease(f / AIR) : 1;
        const arc = f < AIR ? Math.sin((Math.PI * f) / AIR) : 0;
        rope.hand((d + ((eyes ? 0.38 : 0.24) + STEP.hand * (2 * (m - f) - (1 - AIR))) * dir) / length, s * dir, P);
        hand.at.set(P.x - rx * s * 0.02 * arc, P.y + 0.012 + 0.035 * arc, P.z - rz * s * 0.02 * arc);
        hand.along.set(wx * 0.6 + rx * s * 0.75, -0.12, wz * 0.6 + rz * s * 0.75);
        hand.palm.set(-rx * s * 0.25, -1, -rz * s * 0.25);
        hand.elbow.set(x + rx * s * 0.75 - wx * 0.35, y + 0.95, z + rz * s * 0.75 - wz * 0.35);
        hand.curl.fill(1.25 - 0.75 * arc);
        continue;
      }
      // Out to the side at the shoulders' height, the one they lean away from higher.
      const up = Math.sin(s * tilt);
      const wide = (eyes ? 0.6 : 0.7) * Math.cos(tilt);
      const front = eyes ? 0.42 : 0.05;
      hand.at.set(x + rx * (s * wide + own * 0.35) + wx * front, y + 1.4 + 0.52 * up, z + rz * (s * wide + own * 0.35) + wz * front);
      hand.along.set(rx * s + wx * 0.12, up * 0.8 + 0.12, rz * s + wz * 0.12);
      hand.palm.set(rx * s * up * 0.5, -1, rz * s * up * 0.5);
      hand.elbow.set(x + rx * s * 0.6 - wx * 0.4, y + 0.9 + 0.3 * up, z + rz * s * 0.6 - wz * 0.4);
      hand.curl.fill(-0.25);
      if (hang <= 0) continue;
      // Down off it: both hands to the rope over them, hand over hand along it.
      const c = this.gone / (2 * STEP.hang) + (s < 0 ? 0 : 0.5);
      const f = c - Math.floor(c);
      const m = f < AIR ? ease(f / AIR) : 1;
      const arc = f < AIR && hang > 0.9 ? Math.sin((Math.PI * f) / AIR) : 0;
      rope.point((d + ((eyes ? 0.36 : 0.04) + STEP.hang * (2 * (m - f) - (1 - AIR))) * dir) / length, P);
      const k = ease(hang * 2.2);
      hand.at.lerp(V.set(P.x + rx * s * 0.015, P.y + 0.05 * arc, P.z + rz * s * 0.015), k);
      hand.along.lerp(V.set(rx * s * 0.12 + wx * 0.15, 1, rz * s * 0.12 + wz * 0.15), k);
      hand.palm.lerp(V.set(-rx * s, 0.1, -rz * s), k);
      hand.elbow.lerp(V.set(x + rx * s * 0.5 + wx * 0.25, y + HANG - 0.55, z + rz * s * 0.5 + wz * 0.25), k);
      hand.curl.fill(lerp(-0.25, 1.2 - 0.7 * arc, k));
    }
    const over = own * (1 - hang) * 0.8;
    p.lean[0] = rx * over + wx * (bridge ? 0.07 : 0.02) * (1 - hang);
    p.lean[1] = rz * over + wz * (bridge ? 0.07 : 0.02) * (1 - hang);
    return p;
  }
}
