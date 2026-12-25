import * as THREE from 'three';
import type { AtPlay, PlayHand } from '../toys/held';
import type { Ledge } from './ledge';

/**
 * How someone pulls themselves up over an edge, for their figure (net/swat.ts PLAY): both hands on it, the toes pushing
 * against the wall, a knee up on it and the weight over the hands. From how far up and over they are alone, so others see
 * it from the place in the messages.
 */

const ease = (k: number): number => (k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k));
const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;

type Curl = [number, number, number, number, number];
const newHand = (): PlayHand & { curl: Curl } => ({ w: 0, at: new THREE.Vector3(), along: new THREE.Vector3(), palm: new THREE.Vector3(0, -1, 0), elbow: new THREE.Vector3(), curl: [0, 0, 0, 0, 0] });

export class LedgeClimber {
  /** How far they are bent over the edge (0 to 1): their eyes are that much further on */
  bent = 0;
  private readonly hands = [newHand(), newHand()] as const;
  private readonly feet: [[number, number, number], [number, number, number]] = [[0, 0, 0], [0, 0, 0]];
  private readonly pose: AtPlay & { lean: [number, number] } = { yaw: 0, hands: [this.hands[0], this.hands[1]], lean: [0, 0], twist: 0, feet: this.feet, hang: 0 };

  /** Their feet at (x, y, z), `up` and `over` as roofs/ledge.ts has them, `grip` how far their hands have got to the edge (0 to 1). */
  step(l: Ledge, up: number, over: number, along: number, x: number, y: number, z: number, grip: number): AtPlay {
    const [ix, iz] = l.spec.in;
    const [rx, rz] = [-iz, ix]; // to their right
    const [ex, ez] = l.edge(along);
    const top = l.top;
    const p = this.pose;
    p.yaw = l.yaw;
    const push = ease((up - 0.45) / 0.5);
    for (const [i, s] of [[0, -1], [1, 1]] as const) {
      const h = this.hands[i];
      h.w = grip * (1 - ease((over - 0.4) / 0.4));
      h.at.set(ex + ix * 0.05 + rx * s * 0.25, top + 0.035, ez + iz * 0.05 + rz * s * 0.25);
      h.along.set(ix - rx * s * 0.25, lerp(0.35, -0.1, push), iz - rz * s * 0.25);
      h.palm.set(ix * 0.15, -1, iz * 0.15);
      h.elbow.set(x + rx * s * 0.5 - ix * lerp(-0.05, 0.3, push), lerp(y + 1.15, top + 0.5, push), z + rz * s * 0.5 - iz * lerp(-0.05, 0.3, push));
      h.curl.fill(lerp(0.75, 0.1, push));
      // The feet: under them, then the toes on the wall by turns, one knee up on the edge, and under them again.
      const wall = ease(up / 0.16) * (1 - ease((over - (i ? 0 : 0.15)) / 0.5));
      const knee = i ? ease((up - 0.74) / 0.24) * (1 - ease((over - 0.6) / 0.4)) : ease((over - 0.35) / 0.3) * (1 - ease((over - 0.75) / 0.25));
      const f = this.feet[i];
      const under = [x + rx * s * 0.1, z + rz * s * 0.1, 0] as const;
      const onWall = [ex - ix * 0.1 + rx * s * 0.12, ez - iz * 0.1 + rz * s * 0.12, 0.16 + 0.15 * Math.sin(up * Math.PI * 3 + (i ? 0 : Math.PI))] as const;
      const onEdge = [ex + ix * 0.16 + rx * s * 0.14, ez + iz * 0.16 + rz * s * 0.14, Math.max(0, top + 0.03 - y)] as const;
      for (const k of [0, 1, 2] as const) f[k] = lerp(lerp(under[k], onWall[k], wall), onEdge[k], knee);
    }
    const bent = 0.1 * up + 0.5 * Math.sin(Math.PI * Math.min(1, over * 1.05));
    this.bent = Math.min(1, bent / 0.5);
    p.lean[0] = ix * bent;
    p.lean[1] = iz * bent;
    p.hang = grip * (1 - ease(up / 0.4)) * 0.8;
    return p;
  }
}
