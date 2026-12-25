import * as THREE from 'three';
import type { Rider } from '../toys/held';
import { puff, ring, type At } from '../toys/tones';
import type { World } from '../world/collision';

/**
 * Walking on the old roofs round the square: a tile now and then clinks under your foot, and once in a while one that was
 * loose anyway slips out, slides down to the gutter and breaks in the street. Your own steps only; nobody is ever hit.
 */

/** m from one step to the next; the slope (degrees) from which they lie loose; how often one clinks and one slips; s between two that slip */
const STEP = 0.66;
const LOOSE = { from: 20, clink: 0.42, slip: 0.075, apart: 7 };
const SHARDS = 3;
/** m/s2 down a slope less this share of its hold on it; s a broken one lies in the street */
const HOLD = 0.42;
const LIES = 9;
/** The colour of the roofs that aren't anthracite: middle (x, z), how far round, and it (linear) */
const TONES = [
  { x: 506.5, z: -767, r: 11, c: new THREE.Color('#6d3733') },
  { x: 555.6, z: -752.3, r: 10, c: new THREE.Color('#5d4640') },
] as const;
const GREY = new THREE.Color('#33363b');

/** Baked clay on clay: short and bright, a dull bit of the batten under it. */
function clink(at: At, loud: number): void {
  const f = 1500 + Math.random() * 900;
  ring(at, f, f * 0.96, 0.05 * loud, 0.07);
  ring(at, f * 1.83, f * 1.8, 0.03 * loud, 0.045);
  puff(at, 620, 1.4, 0.16 * loud, 0.003, 0.06);
}

interface Shard {
  p: THREE.Vector3;
  v: THREE.Vector3;
  /** Turning about itself (rad, rad/s), and s it still has: sliding or flying (Infinity), lying broken, gone (0) */
  a: number;
  w: number;
  left: number;
  flies: boolean;
  tilt: THREE.Quaternion;
}

const M = new THREE.Matrix4();
const N = new THREE.Vector3();
const Q = new THREE.Quaternion();
const ONE = new THREE.Vector3(1, 1, 1);
const NONE = new THREE.Vector3(0, 0, 0);
const UP = new THREE.Vector3(0, 1, 0);

export class LooseTiles {
  /** Null on Low: only heard */
  readonly mesh: THREE.InstancedMesh | null;
  private readonly shards: Shard[] = [];
  private gone = 0;
  private wait = LOOSE.apart * 0.5;
  private next = 0;

  constructor(private readonly world: World, low: boolean) {
    this.mesh = low ? null : new THREE.InstancedMesh(new THREE.BoxGeometry(0.21, 0.016, 0.17), new THREE.MeshStandardMaterial({ roughness: 0.9 }), SHARDS);
    if (!this.mesh) return;
    this.mesh.name = 'loose tiles';
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.userData.ignoreRay = true;
    this.mesh.raycast = () => {};
    for (let i = 0; i < SHARDS; i++) {
      this.shards.push({ p: new THREE.Vector3(), v: new THREE.Vector3(), a: 0, w: 0, left: 0, flies: false, tilt: new THREE.Quaternion() });
      this.mesh.setMatrixAt(i, M.compose(NONE, Q, NONE));
      this.mesh.setColorAt(i, GREY);
    }
  }

  /** A frame of yours on your own feet. */
  tread(p: Rider, dt: number): void {
    this.wait -= dt;
    const pace = Math.hypot(p.vx, p.vz);
    if (pace < 0.4 || Math.abs(p.feet - p.floor) > 0.08) return;
    this.gone += pace * dt;
    if (this.gone < STEP) return;
    this.gone = 0;
    const on = this.world.groundAt(p.x, p.z, p.feet + 0.2, 0.4);
    if (!on.drawn) return;
    const down = this.slope(p.x, p.z, p.feet);
    if (!down || down.deg < LOOSE.from) return;
    const at = { x: p.x, y: p.feet, z: p.z };
    if (Math.random() < LOOSE.clink) clink(at, 0.4 + 0.6 * Math.random());
    if (this.wait > 0 || Math.random() > LOOSE.slip) return;
    this.wait = LOOSE.apart;
    clink(at, 1);
    puff(at, 1500, 1.1, 0.2, 0.04, 0.55, 0.03, 850);
    this.slip(p, down);
  }

  /** The way down the roof at a place (a unit, x and z) and how steep it is there, or null off a roof. */
  private slope(x: number, z: number, y: number): { x: number; z: number; deg: number } | null {
    const e = 0.22;
    const h = [[e, 0], [-e, 0], [0, e], [0, -e]].map(([dx, dz]) => this.world.groundAt(x + dx, z + dz, y + 0.4, 0.8));
    if (h.some((g) => !g.drawn)) return null;
    const [gx, gz] = [(h[0].y - h[1].y) / (2 * e), (h[2].y - h[3].y) / (2 * e)];
    const steep = Math.hypot(gx, gz);
    return steep < 1e-3 ? null : { x: -gx / steep, z: -gz / steep, deg: (Math.atan(steep) * 180) / Math.PI };
  }

  private slip(p: Rider, down: { x: number; z: number; deg: number }): void {
    if (!this.mesh) return;
    const i = this.next++ % SHARDS;
    const s = this.shards[i];
    const side = Math.random() < 0.5 ? -1 : 1;
    s.p.set(p.x + down.x * 0.3 - down.z * 0.12 * side, p.feet + 0.02, p.z + down.z * 0.3 + down.x * 0.12 * side);
    s.v.set(down.x * 0.7, 0, down.z * 0.7);
    [s.a, s.w, s.left, s.flies] = [Math.random() * 6, side * 0.8, Infinity, false];
    const tone = TONES.find((t) => Math.hypot(p.x - t.x, p.z - t.z) < t.r)?.c ?? GREY;
    this.mesh.setColorAt(i, tone);
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  update(dt: number): void {
    if (!this.mesh) return;
    const h = Math.min(dt, 0.05);
    let moved = false;
    this.shards.forEach((s, i) => {
      if (s.left <= 0) return;
      moved = true;
      if (s.left < Infinity) s.left -= dt; // lying in the street
      else {
        const g = this.world.groundAt(s.p.x, s.p.z, s.p.y + 0.15, 0.5);
        const down = s.flies ? null : g.drawn && s.p.y - g.y < 0.12 ? this.slope(s.p.x, s.p.z, s.p.y) : null;
        if (down) {
          const r = (down.deg * Math.PI) / 180;
          const more = 9.81 * Math.max(0, Math.sin(r) - HOLD * Math.cos(r)) * Math.cos(r);
          s.v.x += (down.x * (Math.hypot(s.v.x, s.v.z) + more * h) - s.v.x) * Math.min(1, h * 9);
          s.v.z += (down.z * (Math.hypot(s.v.x, s.v.z) + more * h) - s.v.z) * Math.min(1, h * 9);
          s.v.x += down.x * more * h;
          s.v.z += down.z * more * h;
          s.p.x += s.v.x * h;
          s.p.z += s.v.z * h;
          s.p.y = this.world.groundAt(s.p.x, s.p.z, s.p.y + 0.15, 0.5).y + 0.012;
          s.tilt.setFromUnitVectors(UP, N.set(down.x * Math.tan(r), 1, down.z * Math.tan(r)).normalize());
        } else {
          if (!s.flies) {
            s.flies = true;
            s.w *= 7;
            clink(s.p, 0.9);
          }
          s.v.y -= 9.81 * h;
          s.p.addScaledVector(s.v, h);
          const floor = this.world.groundAt(s.p.x, s.p.z, s.p.y + 0.3, 0.3).y;
          if (s.p.y <= floor + 0.02) {
            if (s.v.y < -2) {
              clink(s.p, 1.6);
              for (const late of [0.07, 0.13, 0.24]) ring(s.p, 2100 + Math.random() * 1200, 2000, 0.03, 0.05, late);
            }
            s.p.y = floor + 0.012;
            s.left = LIES;
            s.tilt.identity();
          }
        }
        s.a += s.w * h;
        if (s.p.y < -20) s.left = 0;
      }
      Q.setFromAxisAngle(UP, s.a).premultiply(s.tilt);
      if (s.flies && s.left === Infinity) Q.multiply(new THREE.Quaternion(Math.sin(s.a * 0.7) * 0.5, 0, 0, 1).normalize());
      this.mesh!.setMatrixAt(i, M.compose(s.p, Q, s.left <= 0 ? NONE : ONE));
    });
    if (moved) this.mesh.instanceMatrix.needsUpdate = true;
  }
}
