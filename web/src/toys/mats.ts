import * as THREE from 'three';
import { noGlare } from '../world/noGlare';
import { MAT, sagAt } from './spring';

/**
 * The trampolines' mats (their frames: world/gardenProps.ts): all in one draw call, each hanging down under whoever is on
 * it (toys/spring.ts `sagAt`, the same shape in the shader) and quivering for a moment after they are gone. The mesh holds
 * only those near enough to be drawn (`rows`), the others cost nothing.
 */

const RINGS = 9;
const SIDES = 48;
/** A let-go mat's quiver: how fast (rad/s), how fast it dies out (1/s). */
const QUIVER = { w: 30, die: 7 };

interface Sag {
  /** Where the feet are from the middle (m, the mat's own axes) and how deep */
  px: number;
  pz: number;
  depth: number;
  /** Someone is on it this frame */
  held: boolean;
  /** Let go: since when (s) and from how deep */
  t: number;
  from: number;
}

/** A disc of rings, its middle at the origin, flat. */
function disc(): THREE.BufferGeometry {
  const pos: number[] = [0, 0, 0];
  const index: number[] = [];
  for (let i = 1; i <= RINGS; i++) {
    const r = (MAT.r * i) / RINGS;
    for (let k = 0; k < SIDES; k++) {
      const a = (k / SIDES) * Math.PI * 2;
      pos.push(Math.cos(a) * r, 0, Math.sin(a) * r);
      const b = 1 + (i - 1) * SIDES + k;
      const c = 1 + (i - 1) * SIDES + ((k + 1) % SIDES);
      if (i === 1) index.push(0, c, b);
      else index.push(b - SIDES, c - SIDES, b, c - SIDES, c, b);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setIndex(index);
  return g;
}

const HANG = /* glsl */ `
attribute vec3 aSag;
varying vec2 vMat;
float hang(vec2 q) {
  if (aSag.z == 0.0 || dot(q, q) >= ${(MAT.r * MAT.r).toFixed(4)}) return 0.0;
  vec2 d = q - aSag.xy;
  float l = max(length(d), 1e-4);
  float b = dot(aSag.xy, d / l);
  float rim = -b + sqrt(max(0.0, b * b - dot(aSag.xy, aSag.xy) + ${(MAT.r * MAT.r).toFixed(4)}));
  float t = min(1.0, l / max(1e-4, rim));
  return aSag.z * (1.0 - t) * (1.0 + 0.35 * t) * (1.0 - 0.12 * exp(-t * t / 0.01));
}
`;

const _m = new THREE.Matrix4();

export class Mats {
  readonly mesh: THREE.InstancedMesh;
  private sag: Sag[];
  private attr: THREE.InstancedBufferAttribute;
  private yaw: number[];
  private shown: boolean[];
  /** The mats drawn, in the mesh's order */
  private rows: number[] = [];

  constructor(private at: { x: number; y: number; z: number; yaw: number }[]) {
    const g = disc();
    this.attr = new THREE.InstancedBufferAttribute(new Float32Array(at.length * 3), 3).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aSag', this.attr);
    // Woven black plastic: dull, a fine weave close by.
    const m = new THREE.MeshStandardMaterial({ color: '#1b1c1f', roughness: 0.82, side: THREE.DoubleSide });
    m.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader
        .replace('#include <common>', `#include <common>\n${HANG}`)
        .replace('#include <beginnormal_vertex>', `
          float h0 = hang(position.xz);
          vec3 objectNormal = normalize(vec3(hang(position.xz + vec2(0.03, 0.0)) - h0, 0.03, hang(position.xz + vec2(0.0, 0.03)) - h0));
          vMat = position.xz;`)
        .replace('#include <begin_vertex>', 'vec3 transformed = position - vec3(0.0, h0, 0.0);');
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vMat;')
        .replace('#include <color_fragment>', `#include <color_fragment>
          vec2 w = vMat * 260.0;
          float fine = clamp(1.0 - fwidth(w.x) * 0.5, 0.0, 1.0);
          diffuseColor.rgb *= 1.0 + fine * 0.35 * sin(w.x) * sin(w.y);
          float r = length(vMat);
          diffuseColor.rgb += 0.02 * smoothstep(0.012, 0.004, abs(r - 0.42)); // the ring sewn on its middle`);
    };
    m.customProgramCacheKey = () => 'toy-mat';
    noGlare(m);
    this.mesh = new THREE.InstancedMesh(g, m, at.length);
    this.mesh.name = 'trampolineMats';
    this.mesh.userData.material = 'cloth'; // a shot leaves no mark on it (world/effects.ts)
    this.mesh.receiveShadow = this.mesh.castShadow = true;
    this.yaw = at.map((p) => p.yaw);
    this.shown = at.map(() => false);
    this.sag = at.map(() => ({ px: 0, pz: 0, depth: 0, held: false, t: 9, from: 0 }));
    this.lay();
  }

  /** Someone's feet are on mat `i`, (dx, dz) m from its middle in the world's directions, `depth` m deep; the deepest counts. */
  press(i: number, dx: number, dz: number, depth: number): void {
    const s = this.sag[i];
    if (s.held && s.depth >= depth) return;
    const [c, n] = [Math.cos(this.yaw[i]), Math.sin(this.yaw[i])];
    Object.assign(s, { px: c * dx - n * dz, pz: n * dx + c * dz, depth, held: true });
  }

  /** Something small hits mat `i`, (dx, dz) m from its middle in the world's directions, with nobody on it. */
  quiver(i: number, dx: number, dz: number): void {
    const s = this.sag[i];
    if (s.held || s.t < 0.1) return;
    const [c, n] = [Math.cos(this.yaw[i]), Math.sin(this.yaw[i])];
    Object.assign(s, { px: (c * dx - n * dz) * 0.95, pz: (n * dx + c * dz) * 0.95, t: 0, from: 0.07 });
  }

  /** The ones shown, in the mesh. */
  private lay(): void {
    this.rows = this.at.flatMap((_, i) => (this.shown[i] ? [i] : []));
    this.mesh.count = this.rows.length;
    this.mesh.visible = this.rows.length > 0;
    if (!this.rows.length) return;
    this.rows.forEach((i, row) => {
      const p = this.at[i];
      this.mesh.setMatrixAt(row, _m.makeRotationY(p.yaw).setPosition(p.x, p.y + MAT.top, p.z));
    });
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.computeBoundingSphere();
  }

  /** After everyone's `press` of this frame. `seen`: is this one drawn (near enough, and there on this preset)? */
  update(dt: number, seen: (i: number, at: { x: number; z: number }) => boolean): void {
    let changed = false;
    this.at.forEach((p, i) => {
      const shown = seen(i, p);
      if (shown !== this.shown[i]) changed = true;
      this.shown[i] = shown;
    });
    if (changed) this.lay();
    for (const s of this.sag) {
      if (s.held) Object.assign(s, { t: 0, from: Math.max(0.05, Math.min(0.14, s.depth + 0.05)) });
      else if (s.t < 1) {
        s.t += dt;
        s.depth = s.t < 1 ? -s.from * Math.exp(-QUIVER.die * s.t) * Math.sin(QUIVER.w * s.t) : 0;
      } else continue;
      s.held = false;
      changed = true;
    }
    if (!changed || !this.rows.length) return;
    this.rows.forEach((i, row) => this.attr.setXYZ(row, this.sag[i].px, this.sag[i].pz, this.sag[i].depth));
    this.attr.needsUpdate = true;
  }

  /** How far mat `i` hangs down at (dx, dz) from its middle (for the tests in the page). */
  hang(i: number, dx: number, dz: number): number {
    const s = this.sag[i];
    const [c, n] = [Math.cos(this.yaw[i]), Math.sin(this.yaw[i])];
    return sagAt(c * dx - n * dz, n * dx + c * dz, s.px, s.pz, s.depth);
  }
}
