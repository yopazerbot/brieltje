import * as THREE from 'three';
import { woodLight } from './daylight';
import type { Effects } from './effects';
import { mood } from './mood';
import { PARTICLE } from './sprites';
import { windAt } from './wind';

/**
 * What a car's tyres throw up, as in the big driving games: smoke from a tyre that slides on dry paving, dust behind the
 * wheels on gravel, tracks and dry earth, clods from a wheel that slides on grass or soil, a mist of water behind the
 * wheels on a wet road, powder in the snow. For every car near the eye (world/car.ts: yours and the other players';
 * world/traffic.ts), worked out by each page from how the car moves, so nothing goes over the network. The shared
 * particle pools (world/particles.ts) draw it: no draw call of its own. Off on Low (`amount`).
 */

/** One wheel this frame: where it touches, how hard its tyre slides (0 to 1), and the ground under it (none: grass). */
export interface WheelTouch {
  x: number;
  y: number;
  z: number;
  slip: number;
  mat: string | undefined;
}

/** m from the eye: nothing thrown up further off; at full amount up to half of it. */
const FAR = 70;
const LOOSE = /gravel|dirt|grit|track|sand|soil|field|earth|mud/i;
/** Earth under trees in winter: never dry. A thin dark haze low behind the wheels, wide and faint, no balls of dust; in the rain crumbs of it and no dust, in snow powder. */
const DAMP = /damp|mud|forest|leaves/i;
const GREEN = /grass|lawn|meadow|garden|hedge|leaves|moss|forest|wood_floor/i;
const c = (s: string) => new THREE.Color(s);
const DUSTS: [RegExp, THREE.Color][] = [[/gravel|grit/i, c('#c9bda6')], [/sand/i, c('#cdb98f')], [/damp|forest|leaves/i, c('#6a5642')], [/dark|mud/i, c('#7d644c')], [/./, c('#ab9672')]];
const SMOKE = [c('#d9dadb'), c('#b9babb')];
const SPRAY = [c('#c3cbd1'), c('#b4bdc4')];
const POWDER = [c('#f2f5f8'), c('#e2e8ee')];
const CLOD = [c('#4c4128'), c('#3b3520')];

export class WheelFx {
  /** 0 on Low, 1 from Medium up (main.ts) */
  static amount = 1;
  /** Puffs owed per car and wheel, so a slow frame doesn't throw fewer. */
  private owed = new WeakMap<object, Float32Array>();
  private p = new THREE.Vector3();
  private v = new THREE.Vector3();
  private col = new THREE.Color();

  constructor(private effects: () => Effects | null, private eye: THREE.Vector3) {}

  /**
   * One frame of `car` (its key), moving at (vx, vz) m/s, with its four wheels (front left, front right, rear left, rear
   * right), or a bike's two (front, rear). `size`: how much of what a car throws up, in number and in size.
   */
  roll(car: object, dt: number, vx: number, vz: number, wheels: readonly WheelTouch[], size = 1): void {
    const fx = this.effects();
    if (!fx || !(WheelFx.amount > 0) || !(dt > 0) || wheels.length < 2) return;
    const far = Math.hypot(wheels[0].x - this.eye.x, wheels[0].y - this.eye.y, wheels[0].z - this.eye.z);
    if (far > FAR) return;
    const speed = Math.hypot(vx, vz);
    let owed = this.owed.get(car);
    if (!owed) this.owed.set(car, (owed = new Float32Array(4)));
    const much = size * WheelFx.amount * Math.min(1, 2 - (2 * far) / FAR) * Math.min(dt, 0.05);
    const dry = 1 - Math.min(1, mood.wet * 1.6);
    for (let i = 0; i < wheels.length; i++) {
      const w = wheels[i];
      const rear = i >= wheels.length / 2;
      const loose = w.mat !== undefined && LOOSE.test(w.mat);
      const green = w.mat === undefined || (!loose && GREEN.test(w.mat));
      const fast = Math.min(1, Math.max(0, (speed - 3) / 14));
      const slip = Math.max(0, (w.slip - 0.2) / 0.8);
      let kind: 'smoke' | 'dust' | 'spray' | 'powder' | 'clod';
      let rate: number; // puffs a second
      const damp = loose && DAMP.test(w.mat!);
      if (damp && mood.snow <= 0.4 && dry < 0.6) [kind, rate] = ['clod', (rear ? 7 : 2) * fast + 10 * slip];
      else if (mood.snow > 0.4) [kind, rate] = ['powder', (rear ? 14 : 5) * fast + 22 * slip];
      else if (loose || green) {
        // Dry earth: dust the faster the more, a slide throws clods; wet earth and grass only the clods.
        [kind, rate] = ['dust', (loose ? (rear ? 20 : 7) * fast + 26 * slip : 5 * slip) * dry * (damp ? 0.6 : 1)];
        if (slip > 0.05 && speed > 1.5 && Math.random() < slip * 26 * much) this.puff(fx, 'clod', w, vx, vz, slip, size);
      } else if (dry < 0.6 && fast > 0) [kind, rate] = ['spray', (rear ? 34 : 14) * fast * (1 - dry)];
      else [kind, rate] = ['smoke', slip > 0 ? (10 + 26 * slip) * dry * (size < 1 ? 0.1 : 1) : 0]; // (a bike's thin tyre: a whiff)
      owed[i] = Math.min(4, owed[i] + rate * much);
      for (; owed[i] >= 1; owed[i]--) this.puff(fx, kind, w, vx, vz, kind === 'smoke' ? slip : Math.max(fast, slip), size);
    }
  }

  private puff(fx: Effects, kind: 'smoke' | 'dust' | 'spray' | 'powder' | 'clod', w: WheelTouch, vx: number, vz: number, k: number, size: number): void {
    const r = () => Math.random() - 0.5;
    const wind = windAt(w.x, w.z);
    const p = this.p.set(w.x + r() * 0.25, w.y + 0.1, w.z + r() * 0.25);
    const spin = r() * 1.6;
    if (kind === 'smoke') {
      // It hangs where the tyre burnt it, and swells.
      const v = this.v.set(vx * 0.12 + wind.x * 0.5 + r() * 0.7, 0.35 + Math.random() * 0.5, vz * 0.12 + wind.z * 0.5 + r() * 0.7);
      fx.drift(p, v, SMOKE[0], SMOKE[1], { life: 1.1 + Math.random() * 1.3, size0: 0.35 * size, size1: (1.5 + 1.3 * k) * size, alpha: 0.1 + 0.2 * k, cell: PARTICLE.puff, ground: w.y, drag: 1.4, gravity: -0.35, spin });
    } else if (kind === 'dust') {
      const damp = DAMP.test(w.mat ?? '');
      const col = DUSTS.find(([re]) => re.test(w.mat ?? ''))?.[1] ?? DUSTS[DUSTS.length - 1][1];
      const v = this.v.set(vx * 0.25 + wind.x * 0.4 + r() * 0.8, 0.4 + Math.random() * 0.7, vz * 0.25 + wind.z * 0.4 + r() * 0.8);
      if (damp) {
        // Behind the wheel, not over it, and as dim as the ground among the trees when the sun is low.
        this.col.copy(col).multiplyScalar(woodLight());
        p.set(p.x - vx * (0.05 + 0.05 * Math.random()), p.y, p.z - vz * (0.05 + 0.05 * Math.random()));
        v.y *= 0.5;
        fx.drift(p, v, this.col, this.col, { life: 1.1 + Math.random() * 1.1, size0: 0.55 * size, size1: (2 + 1.4 * k) * size, alpha: 0.07 + 0.06 * k, cell: PARTICLE.puff, ground: w.y, drag: 1.5, gravity: -0.05, spin: spin * 0.5 });
        return;
      }
      fx.drift(p, v, col, col, { life: 1 + Math.random() * 1.4, size0: 0.3 * size, size1: (1.3 + 1.5 * k) * size, alpha: 0.12 + 0.14 * k, cell: PARTICLE.puff, ground: w.y, drag: 1.7, gravity: -0.08, spin });
    } else if (kind === 'clod') {
      const v = this.v.set(vx * -0.15 + r() * 2.2, 1.6 + Math.random() * 2, vz * -0.15 + r() * 2.2);
      fx.drift(p, v, CLOD[0], CLOD[1], { life: 0.6 + Math.random() * 0.3, size0: 0.05 + Math.random() * 0.05, size1: 0.05, alpha: 1, cell: PARTICLE.chip, drag: 0.3, gravity: 9.8, spin: r() * 14 });
    } else {
      // Water and powder: thrown up by the tread, carried along behind the car.
      const [c0, c1] = kind === 'spray' ? SPRAY : POWDER;
      const v = this.v.set(vx * 0.45 + r() * 1, 0.7 + 1.1 * k * Math.random(), vz * 0.45 + r() * 1);
      fx.drift(p, v, c0, c1, { life: 0.45 + Math.random() * 0.55, size0: 0.22 * size, size1: (0.8 + 0.9 * k) * size, alpha: (kind === 'spray' ? 0.1 : 0.2) + 0.1 * k, cell: PARTICLE.puff, ground: w.y, drag: 2.2, gravity: 1.6, spin });
    }
  }
}
