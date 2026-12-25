import * as THREE from 'three';
import { groundNoise } from './groundNoise';
import { HOT, hots, stands, WISP, wisps } from './marketStands';
import { paleGrey } from './smoke';
import { windAt } from './wind';

/**
 * Thin steam over what is hot at the Christmas market: the pot of chocolate, the iron, the pan of fat, and every full mug,
 * in your hand, a guest's or another player's (world/marketStands.ts `hots` has them, each frame anew); and breath in the
 * cold (`wisps`). Whoever walks with a mug leaves it behind them. A few wisps at a time from each, soft-edged and torn by a
 * little noise, all in one draw; they light nothing and cost pixels, so Medium and up only (world/christmas.ts brings this
 * in by a dynamic import).
 */
const N = 176;
/** s a wisp lasts, and how many come off a full mug in a second (the pot: half as many again). */
const LIFE = 1.7, RATE = 4.2;

const vertexShader = /* glsl */ `
  attribute vec4 aAt; // where, and how big (m)
  attribute vec4 aLook; // how thick, its own number, the lamps' light on it, how old (0 to 1)
  varying vec2 vUv;
  varying vec4 vLook;
  void main() {
    vec4 mv = modelViewMatrix * vec4(aAt.xyz, 1.0);
    float turn = (aLook.y - 0.5) * 1.6 + aLook.w * (aLook.y - 0.4);
    vec2 q = position.xy * vec2(0.72, 1.25);
    mv.xy += mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * q * aAt.w;
    vUv = position.xy;
    vLook = aLook;
    gl_Position = projectionMatrix * mv;
  }`;
const fragmentShader = /* glsl */ `
  uniform sampler2D uNoise;
  uniform vec3 uColor;
  varying vec2 vUv;
  varying vec4 vLook;
  void main() {
    float r = dot(vUv, vUv);
    if (r >= 1.0) discard;
    float broad = texture2D(uNoise, vUv * vec2(0.11, 0.07) + vec2(vLook.y, vLook.y * 3.7 - vLook.w * 0.12)).r;
    float fine = texture2D(uNoise, vUv * vec2(0.3, 0.16) + vec2(vLook.y * 5.1 + broad * 0.14, vLook.w * 0.16)).r;
    float a = (1.0 - r) * (1.0 - r) * smoothstep(0.36, 0.86, broad * 0.6 + fine * 0.5) * vLook.x;
    if (a < 0.003) discard;
    gl_FragColor = vec4(uColor + vec3(1.0, 0.72, 0.42) * vLook.z, a);
  }`;

/** What gives it off: where it was last (it moves), and when its next wisp is due (0 to 1). */
interface Source { x: number; y: number; z: number; due: number; seen: number }

export class Steam {
  readonly mesh: THREE.Mesh;
  private at = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4).setUsage(THREE.DynamicDrawUsage);
  private look = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4).setUsage(THREE.DynamicDrawUsage);
  private geometry = new THREE.InstancedBufferGeometry();
  private color = { value: new THREE.Color() };
  /** Each wisp: place, speed (3 each), age (s, 1e9 when it is gone), size, how thick, its own number */
  private p = new Float32Array(N * 3);
  private v = new Float32Array(N * 3);
  private age = new Float32Array(N).fill(1e9);
  private size = new Float32Array(N);
  private much = new Float32Array(N);
  private own = new Float32Array(N);
  private next = 0;
  private frame = 0;
  private from = new Map<number, Source>();

  constructor() {
    const g = this.geometry;
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute('aAt', this.at);
    g.setAttribute('aLook', this.look);
    g.instanceCount = 0;
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { uNoise: { value: groundNoise() }, uColor: this.color }, vertexShader, fragmentShader, transparent: true, depthWrite: false }));
    this.mesh.frustumCulled = false; // its wisps are where the instances say
    this.mesh.renderOrder = 4;
    this.mesh.userData.ignoreRay = true;
    this.mesh.userData.noAO = true;
    this.mesh.raycast = () => {};
    this.mesh.name = 'steam';
    // Kept from here, so that small numbers go to the chip.
    this.mesh.position.set(stands.lamps.value[0], stands.lamps.value[1], (stands.lamps.value[2] + stands.lamps.value[3]) / 2);
  }

  /** One more, at (x, y, z), off at (vx, vy, vz) m/s. */
  private wisp(x: number, y: number, z: number, vx: number, vy: number, vz: number, much: number, wide: number): void {
    const j = this.next, o = this.mesh.position;
    this.next = (j + 1) % N;
    this.p.set([x - o.x, y - o.y, z - o.z], j * 3);
    this.v.set([vx, vy, vz], j * 3);
    this.age[j] = 0;
    this.size[j] = 0.026 + wide * 0.42;
    this.much[j] = much * (0.7 + 0.3 * Math.random());
    this.own[j] = Math.random();
  }

  /** Each frame, once whoever holds something hot has said so (`hotAt`), and whoever breathes out (`wispAt`). */
  update(dt: number, on: boolean): void {
    this.frame++;
    const step = Math.min(dt, 0.1), o = this.mesh.position;
    for (let i = 0; on && i < hots.n; i++) {
      const k = i * HOT, id = hots.at[k + 5], [x, y, z] = [hots.at[k], hots.at[k + 1], hots.at[k + 2]], much = hots.at[k + 3], wide = hots.at[k + 4];
      let s = this.from.get(id);
      if (!s || s.seen < this.frame - 2 || Math.hypot(x - s.x, y - s.y, z - s.z) > 1) this.from.set(id, (s = { x, y, z, due: Math.random(), seen: 0 }));
      s.due += step * RATE * (wide > 0.1 ? 1.5 : 1);
      for (; s.due >= 1; s.due--) {
        const a = Math.random() * 6.283, r = Math.sqrt(Math.random()) * wide * 0.7;
        // It rises, and goes a little along with a hand that moves.
        const go = 0.3 / Math.max(step, 1e-3);
        this.wisp(x + Math.cos(a) * r, y, z + Math.sin(a) * r, (x - s.x) * go, 0.13 + 0.09 * Math.random() + wide * 0.35, (z - s.z) * go, much, wide);
      }
      (s.x = x), (s.y = y), (s.z = z), (s.seen = this.frame);
    }
    for (let i = 0; on && i < wisps.n; i++) this.wisp(...(wisps.at.subarray(i * WISP, (i + 1) * WISP) as unknown as Parameters<Steam['wisp']>));
    hots.n = wisps.n = 0;
    if (this.from.size > 40) for (const [id, s] of this.from) if (s.seen < this.frame - 2) this.from.delete(id);
    // The wisps themselves, the living ones one after the other.
    const w = windAt(o.x, o.z), [lx, ly, z0, z1] = stands.lamps.value, at = this.at.array, look = this.look.array;
    let n = 0;
    for (let j = 0; j < N; j++) {
      const age = (this.age[j] += step), f = age / LIFE;
      if (f >= 1) continue;
      const q = j * 3, calm = Math.exp(-step * 1.6), drift = step * (0.25 + f);
      this.v[q] += w.x * 0.05 * drift + (Math.sin(this.own[j] * 40 + age * 3.1) * 0.11 - this.v[q]) * (1 - calm);
      this.v[q + 2] += w.z * 0.05 * drift + (Math.cos(this.own[j] * 70 + age * 2.7) * 0.11 - this.v[q + 2]) * (1 - calm);
      this.v[q + 1] *= Math.exp(-step * 0.5);
      for (let c = 0; c < 3; c++) this.p[q + c] += this.v[q + c] * step;
      const x = this.p[q], y = this.p[q + 1], z = this.p[q + 2], wz = z + o.z;
      const d = (x + o.x - lx) ** 2 + (y + o.y - ly) ** 2 + (wz - Math.min(z1, Math.max(z0, wz))) ** 2, k = n * 4;
      (at[k] = x), (at[k + 1] = y), (at[k + 2] = z), (at[k + 3] = this.size[j] * (0.7 + 2.3 * f));
      (look[k] = this.much[j] * 0.55 * Math.min(1, f * 7) * (1 - f) ** 1.3), (look[k + 1] = this.own[j]), (look[k + 2] = (0.42 * stands.glow) / (0.5 + d)), (look[k + 3] = f);
      n++;
    }
    this.geometry.instanceCount = n;
    this.mesh.visible = n > 0;
    if (!n) return;
    this.at.needsUpdate = this.look.needsUpdate = true;
    paleGrey(this.color.value).multiplyScalar(0.9);
  }
}
