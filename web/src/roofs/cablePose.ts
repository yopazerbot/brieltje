import * as THREE from 'three';
import type { AtPlay, PlayHand } from '../toys/held';
import type { WayCable } from './cable';

/**
 * How someone slides down a cable, for their figure (net/swat.ts PLAY): both hands round the trolley's bar, the legs
 * behind them while it gathers speed and out in front as it slows, one knee up on the way, both feet ready at the end.
 * From how far along it they are alone.
 */

const ease = (k: number): number => (k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k));
const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;

type Curl = [number, number, number, number, number];
const newHand = (): PlayHand & { curl: Curl } => ({ w: 1, at: new THREE.Vector3(), along: new THREE.Vector3(), palm: new THREE.Vector3(), elbow: new THREE.Vector3(), curl: [1.25, 1.25, 1.25, 1.25, 1.1] });
/** m from the feet to the bar */
const BAR = 2.02;

export class CableRider {
  private readonly hands = [newHand(), newHand()] as const;
  private readonly feet: [[number, number, number], [number, number, number]] = [[0, 0, 0], [0, 0, 0]];
  private readonly pose: AtPlay & { lean: [number, number] } = { yaw: 0, hands: [this.hands[0], this.hands[1]], lean: [0, 0], twist: 0, feet: this.feet, hang: 1 };
  private was = NaN;
  /** m/s along it, and how far the legs are ahead (m) */
  v = 0;
  private legs = 0;
  private clock = Math.random() * 10;

  /** Someone `d` m along the cable `c`, their feet at (x, y, z). */
  step(dt: number, c: WayCable, d: number, x: number, y: number, z: number): AtPlay {
    this.clock += dt;
    const h = Math.max(dt, 1e-3);
    const v = Number.isNaN(this.was) ? 0 : (d - this.was) / h;
    this.was = d;
    const go = this.v + (v - this.v) * (1 - Math.exp(-dt * 9));
    const pull = (go - this.v) / h;
    this.v = go;
    this.legs += (Math.max(-0.42, Math.min(0.42, -pull * 0.13)) - this.legs) * (1 - Math.exp(-dt * 4));
    const [wx, wz] = c.rope.way;
    const [rx, rz] = c.rope.right;
    const land = ease((d - (c.spec.end - 3)) / 2.4);
    const p = this.pose;
    p.yaw = Math.atan2(-wx, -wz);
    for (const [i, s] of [[0, -1], [1, 1]] as const) {
      const hand = this.hands[i];
      hand.at.set(x + rx * s * 0.13, y + BAR, z + rz * s * 0.13);
      hand.along.set(rx * s * 0.08 + wx * 0.12, 1, rz * s * 0.08 + wz * 0.12);
      hand.palm.set(wx, 0.1, wz);
      hand.elbow.set(x + rx * s * 0.46 + wx * 0.12, y + BAR - 0.42, z + rz * s * 0.46 + wz * 0.12);
      const swing = this.legs + 0.05 * Math.sin(this.clock * 2.3 + i * 1.9) + lerp(i ? 0.16 : -0.06, 0.22, land);
      const foot = this.feet[i];
      foot[0] = x + wx * swing + rx * s * 0.1;
      foot[1] = z + wz * swing + rz * s * 0.1;
      foot[2] = lerp(i ? 0.3 : 0.09, 0.05, land) + 0.05 * Math.abs(this.legs);
    }
    p.lean[0] = -wx * (this.legs * 0.5 + 0.06 * land);
    p.lean[1] = -wz * (this.legs * 0.5 + 0.06 * land);
    return p;
  }
}
