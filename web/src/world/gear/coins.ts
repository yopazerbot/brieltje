import * as THREE from 'three';
import { mood } from '../mood';
import { clamp, type GearBatch, type GearHost, type Look } from './kit';
import { gearSound } from './sounds';
import { OWN } from './drops';

/**
 * Coins you see: a few hop out of a zombie you beat, bounce, lie a moment and come to your hand; a few go from your hand
 * onto the stall's table as you buy. Only a picture of what the counter says (ui/stall.ts), which the server keeps.
 */
interface Coin { p: THREE.Vector3; v: THREE.Vector3; spin: THREE.Vector3; turn: THREE.Quaternion; age: number; wait: number; floor: number; from: THREE.Vector3; to: THREE.Vector3 | null; rang: boolean; open: number }

const MOST = 24;
/** m from which a zombie's coins aren't drawn */
const SEEN = 35;
/** Its size against a real one, to be seen; s it lies there; s it flies */
const SIZE = 1.5;
const LIES = 0.85;
const FLIES = 0.34;
const UP = new THREE.Vector3(0, 1, 0);
const v = new THREE.Vector3(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(), m = new THREE.Matrix4();
const look: Look = { hue: OWN };

export class Coins {
  private list: Coin[] = [];

  constructor(private host: GearHost) {}

  clear(): void {
    this.list.length = 0;
  }

  /** `n` coins hop out at `at` (a beaten zombie's feet), seen from `eye`. */
  drop(at: THREE.Vector3, n: number, eye: THREE.Vector3): void {
    if (at.distanceTo(eye) > SEEN) return;
    const open = this.host.roofed(at.x, at.y + 1, at.z) ? 0 : 1;
    for (let i = 0; i < n && this.list.length < MOST; i++) {
      const a = Math.random() * 6.283, out = 0.5 + Math.random() * 0.8;
      const p = new THREE.Vector3(at.x, at.y + 0.85, at.z);
      const vel = new THREE.Vector3(Math.cos(a) * out, 2.1 + Math.random() * 1.1, Math.sin(a) * out);
      const floor = this.host.floor(p.x + vel.x * 0.75, p.z + vel.z * 0.75, at.y + 0.3).y;
      this.list.push({ p, v: vel, spin: new THREE.Vector3(9 + Math.random() * 9, Math.random() * 6, Math.random() * 6), turn: new THREE.Quaternion().random(), age: 0, wait: LIES + i * 0.07, floor, from: p.clone(), to: null, rang: false, open });
    }
  }

  /** `n` coins from your hand onto the table at `to`. */
  pay(to: THREE.Vector3, n: number, eye: THREE.Vector3): void {
    for (let i = 0; i < n && this.list.length < MOST; i++) {
      const from = v.copy(to).sub(eye).multiplyScalar(0.3).add(eye).setY(eye.y - 0.42).clone();
      const at = new THREE.Vector3(to.x + (Math.random() - 0.5) * 0.12, to.y + 0.004, to.z + (Math.random() - 0.5) * 0.1);
      this.list.push({ p: from.clone(), v: new THREE.Vector3(), spin: new THREE.Vector3(), turn: q.setFromAxisAngle(UP, Math.random() * 6.283).clone(), age: -i * 0.09, wait: 0, floor: at.y, from, to: at, rang: false, open: 0 });
    }
  }

  update(dt: number, eye: THREE.Vector3, gear: GearBatch): void {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const c = this.list[i];
      c.age += dt;
      if (c.age < 0) continue;
      let size = SIZE;
      if (c.to) {
        // Onto the table: an arc, a tick, it lies a while and is gone.
        const u = clamp(c.age / 0.26, 0, 1);
        c.p.lerpVectors(c.from, c.to, u);
        c.p.y += 0.14 * Math.sin(Math.PI * u);
        if (u >= 1 && !c.rang) (c.rang = true), gearSound.coin(c.to, 0.8);
        size = 1.1 * (1 - clamp((c.age - 1.5) / 0.3, 0, 1));
        if (size <= 0) { this.list.splice(i, 1); continue; }
      } else if (c.age < c.wait) {
        if (c.v.lengthSq() > 0) {
          c.v.y -= 9.8 * dt;
          c.p.addScaledVector(c.v, dt);
          c.turn.multiply(q.setFromEuler(e.set(c.spin.x * dt, c.spin.y * dt, c.spin.z * dt)));
          if (c.p.y < c.floor + 0.012 && c.v.y < 0) {
            c.p.y = c.floor + 0.012;
            if (!c.rang) (c.rang = true), gearSound.coin(c.p, 0.5);
            if (c.v.y > -1) {
              c.v.set(0, 0, 0);
              c.turn.setFromAxisAngle(UP, c.spin.y);
            } else c.v.set(c.v.x * 0.5, -c.v.y * 0.34, c.v.z * 0.5);
          }
        }
        c.from.copy(c.p);
      } else {
        // To your hand: below at the middle of what you see.
        const u = clamp((c.age - c.wait) / FLIES, 0, 1);
        if (u >= 1) {
          if (c.p.distanceTo(eye) < 3) gearSound.coin(c.p, 0.35, 1.25);
          this.list.splice(i, 1);
          continue;
        }
        c.p.lerpVectors(c.from, v.copy(eye).setY(eye.y - 0.5), u * u);
        c.p.y += 0.3 * Math.sin(Math.PI * u);
        c.turn.multiply(q.setFromEuler(e.set(14 * dt, 0, 0)));
        size *= 1 - 0.55 * u;
      }
      look.glow = 0.4 + 0.35 * mood.night; // gold that always catches some light
      look.open = 0;
      m.compose(c.p, c.turn, s.setScalar(size));
      gear.put('coin', m, 0, look);
    }
  }
}
