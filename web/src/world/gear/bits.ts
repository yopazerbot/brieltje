import * as THREE from 'three';
import type { GearBatch, GearHost, GearSet } from './kit';

/** Pieces that come off the gear: a stake that broke, splinters, a claymore's legs. They fly, bounce, lie a while and sink away. */
interface Bit {
  set: GearSet;
  part: string;
  at: THREE.Vector3;
  v: THREE.Vector3;
  q: THREE.Quaternion;
  axis: THREE.Vector3;
  spin: number;
  floor: number;
  /** m over the ground its middle lies at */
  lies: number;
  size: number;
  paint: number;
  open: number;
  left: number;
  still: boolean;
}
const MOST = 170;
const GONE = 1.1; // s it sinks at the end
const m = new THREE.Matrix4();
const q = new THREE.Quaternion();
const s = new THREE.Vector3();
const p = new THREE.Vector3();
const look = { paint: 0, open: 1 };

export class Bits {
  private list: Bit[] = [];

  constructor(private host: GearHost) {}

  /** Throw `part` from `at` at speed `v` (none: it lies there), its middle `lies` m over the ground once it does. */
  add(set: GearSet, part: string, at: THREE.Vector3, v: THREE.Vector3 | null, turn: THREE.Quaternion, lies: number, life: number, size = 1, paint = 0, open = 1): void {
    if (this.list.length >= MOST) this.list.shift();
    this.list.push({
      set, part, at: at.clone(), v: v ? v.clone() : new THREE.Vector3(), q: turn.clone(), axis: new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize(),
      spin: v ? 5 + Math.random() * 11 : 0, floor: at.y, lies, size, paint, open, left: life * (0.8 + 0.4 * Math.random()), still: !v,
    });
  }

  clear(): void {
    this.list.length = 0;
  }

  /** Whether any of `set` still flies or sinks: its drawing is made anew then. */
  moving(set: GearSet): boolean {
    return this.list.some((b) => b.set === set && (!b.still || b.left < GONE));
  }

  update(dt: number): void {
    if (!this.list.length) return;
    this.list = this.list.filter((b) => (b.left -= dt) > 0);
    for (const b of this.list) {
      if (b.still) continue;
      b.v.y -= 9.8 * dt;
      b.at.addScaledVector(b.v, dt);
      b.q.premultiply(q.setFromAxisAngle(b.axis, b.spin * dt));
      if (b.v.y > 0) continue;
      b.floor = this.host.floor(b.at.x, b.at.z, b.at.y + 0.2).y;
      if (b.at.y > b.floor + b.lies) continue;
      b.at.y = b.floor + b.lies;
      if (Math.abs(b.v.y) < 0.9) {
        // It comes to lie: along the ground.
        b.still = true;
        flat(b.q);
        continue;
      }
      b.v.set(b.v.x * 0.45, -b.v.y * 0.3, b.v.z * 0.45);
      b.spin *= 0.45;
    }
  }

  draw(set: GearSet, batch: GearBatch): void {
    for (const b of this.list) {
      if (b.set !== set) continue;
      const sink = Math.max(0, 1 - b.left / GONE);
      look.paint = b.paint;
      look.open = b.open;
      m.compose(p.copy(b.at).setY(b.at.y - sink * (b.lies * 2 + 0.06)), b.q, s.setScalar(b.size));
      batch.put(b.part, m, Math.max(1, batch.level(b.at.x, b.at.y, b.at.z)), look);
    }
  }
}

const along = new THREE.Vector3();
const level = new THREE.Vector3();
/** Turn `t` so that the part's own length (y) lies level. */
function flat(t: THREE.Quaternion): void {
  along.set(0, 1, 0).applyQuaternion(t);
  level.set(along.x, 0, along.z);
  if (level.lengthSq() < 1e-4) level.set(1, 0, 0);
  t.premultiply(q.setFromUnitVectors(along, level.normalize()));
}
