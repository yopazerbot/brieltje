import * as THREE from 'three';
import { hang, type P3 } from './leadCurve';

/**
 * The villagers' dogs on their leads: a strap from the walker's hand to the collar, hanging by its own length
 * (world/leadCurve.ts). One draw for all; it turns its flat side to the eye and never gets thinner than a pixel, so it
 * doesn't break up into dots further off.
 */
const N = 12;
const HALF = 0.006; // m, half its width
const PIXEL = 0.0008; // half a pixel per metre away

const _t = new THREE.Vector3();
const _e = new THREE.Vector3();
const _s = new THREE.Vector3();

export class Leads {
  readonly mesh: THREE.Mesh;
  private readonly pos: THREE.BufferAttribute;
  private readonly nor: THREE.BufferAttribute;
  private readonly col: THREE.BufferAttribute;
  private readonly pts: P3[] = [];
  private n = 0;

  constructor(private readonly max: number) {
    const geo = new THREE.BufferGeometry();
    const points = max * (N + 1) * 2;
    this.pos = new THREE.BufferAttribute(new Float32Array(points * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.nor = new THREE.BufferAttribute(new Float32Array(points * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.col = new THREE.BufferAttribute(new Float32Array(points * 3), 3).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.pos);
    geo.setAttribute('color', this.col);
    geo.setAttribute('normal', this.nor);
    const index: number[] = [];
    for (let l = 0; l < max; l++) for (let i = 0; i < N; i++) {
      const a = (l * (N + 1) + i) * 2;
      index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    geo.setIndex(index);
    geo.setDrawRange(0, 0);
    this.mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, side: THREE.DoubleSide }));
    this.mesh.name = 'leads';
    this.mesh.frustumCulled = false;
    this.mesh.userData.ignoreRay = true;
    this.mesh.userData.noAO = true;
    this.mesh.raycast = () => {};
  }

  begin(): void {
    this.n = 0;
  }

  /** One lead of a colour, from the hand to the collar, over ground at height `floor`. */
  add(hand: P3, collar: P3, floor: number, eye: THREE.Vector3, color: THREE.Color): void {
    if (this.n >= this.max) return;
    const p = hang(hand, collar, floor, N, this.pts);
    const first = this.n++ * (N + 1) * 2;
    for (let i = 0; i <= N; i++) {
      const [a, b, q] = [p[Math.max(0, i - 1)], p[Math.min(N, i + 1)], p[i]];
      _t.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
      _e.set(eye.x - q[0], eye.y - q[1], eye.z - q[2]);
      const half = Math.max(HALF, _e.length() * PIXEL);
      _s.crossVectors(_t, _e).normalize();
      _e.crossVectors(_s, _t); // the way its flat side looks
      for (const side of [0, 1]) {
        const w = side ? half : -half;
        this.pos.setXYZ(first + i * 2 + side, q[0] + _s.x * w, q[1] + _s.y * w, q[2] + _s.z * w);
        this.nor.setXYZ(first + i * 2 + side, _e.x, _e.y, _e.z);
        this.col.setXYZ(first + i * 2 + side, color.r, color.g, color.b);
      }
    }
  }

  end(): void {
    this.mesh.geometry.setDrawRange(0, this.n * N * 6);
    this.mesh.visible = this.n > 0;
    if (!this.n) return;
    this.pos.needsUpdate = true;
    this.nor.needsUpdate = true;
    this.col.needsUpdate = true;
  }
}
