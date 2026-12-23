import * as THREE from 'three';

/**
 * The brook spirit's beard and crown (world/brookSpirit.ts, Medium and up): wet roots hanging off the underside of its
 * body, and broken branches standing out of its back and shoulders, so its outline is a drowned willow's stump and not
 * a ball. One mesh, one draw, made in code; bent in the vertex shader. The roots hang plumb however it tilts and swing
 * behind its motion (`uHang`: which way is down for them now, in the body's space, on a spring).
 */

const ROOTS = 40;
const TWIGS = 17;
const SIDES = 5;
const RINGS = 8;

const VERTEX = /* glsl */ `
attribute vec4 aAt;   // where it grows out of the body, how long
attribute vec4 aOut;  // which way it grows, how thick
attribute vec2 aKind; // 1 hangs, 0 stands; its own number
uniform vec3 uHang;
uniform float uRootTime;
uniform float uGone;
vec3 rootAt(float t) {
  float L = aAt.w;
  float n = aKind.y;
  vec3 wander = vec3(sin(t * 5.0 + n), sin(t * 4.0 + n * 2.3), sin(t * 6.0 + n * 3.1));
  vec3 hang = aOut.xyz * L * 0.22 * (1.0 - exp(-5.0 * t)) + mix(aOut.xyz, uHang, smoothstep(0.0, 0.25, t)) * L * t
    + wander * L * 0.07 * t + uHang.zxy * sin(uRootTime * 1.7 + n * 5.0 - t * 3.0) * L * 0.05 * t;
  vec3 stand = aOut.xyz * L * t + (wander - vec3(sin(n), sin(n * 2.3), sin(n * 3.1))) * L * 0.11;
  return aAt.xyz + mix(stand, hang, aKind.x);
}`;

const BEND = /* glsl */ `
float rt = position.z * (1.0 - uGone);
vec3 rp = rootAt(rt);
vec3 rd = normalize(rootAt(rt + 0.04) - rp);
vec3 rb = normalize(cross(rd, vec3(0.31, 0.2, 0.93)));
vec3 rc = cross(rd, rb);
vec3 objectNormal = rb * position.x + rc * position.y;
// Knotted, thin at the end; a broken branch ends blunt.
float rw = aOut.w * (1.0 - position.z * mix(0.55, 0.9, aKind.x)) * (1.0 + 0.22 * sin(position.z * 21.0 + aKind.y * 4.0)) * (1.0 - uGone);
vec3 rootBent = rp + objectNormal * rw;`;

export class SpiritRoots {
  readonly mesh: THREE.Mesh;
  private readonly u = { uHang: { value: new THREE.Vector3(0, -1, 0) }, uRootTime: { value: 0 }, uGone: { value: 0 } };
  private readonly speed = new THREE.Vector3();
  private readonly want = new THREE.Vector3();
  private readonly depth: THREE.MeshDepthMaterial;

  /** `bulk`: the body's size over its model's; `rnd`: a repeatable random, the same creature every visit. */
  constructor(bulk: number, rnd: () => number) {
    const pos: number[] = [];
    const at: number[] = [];
    const out: number[] = [];
    const kind: number[] = [];
    const index: number[] = [];
    const v = new THREE.Vector3();
    const n = new THREE.Vector3();
    for (let i = 0; i < ROOTS + TWIGS; i++) {
      const hangs = i < ROOTS;
      // Off the opening in front, where the heart shows: roots below and at the sides, branches on the back.
      do {
        const a = rnd() * Math.PI * 2;
        const y = hangs ? -0.95 + 0.85 * rnd() : 0.25 + 0.7 * rnd();
        const r = Math.sqrt(1 - y * y);
        n.set(Math.sin(a) * r, y, Math.cos(a) * r);
      } while (n.z > (hangs ? 0.55 : 0.1));
      v.set(n.x * 1.12, n.y * 0.92, n.z).multiplyScalar(bulk * 0.93);
      if (!hangs) n.set(n.x + (rnd() - 0.5) * 0.5, n.y * 0.7 + 0.25, n.z - 0.2).normalize();
      const len = hangs ? 0.6 + 1.5 * rnd() ** 1.6 : 0.6 + 1.1 * rnd();
      const thick = hangs ? 0.035 + 0.05 * rnd() : 0.05 + 0.06 * rnd();
      const seed = rnd() * 6.28;
      const base = pos.length / 3;
      for (let r = 0; r <= RINGS; r++) {
        for (let s = 0; s < SIDES; s++) {
          const a = (s / SIDES) * Math.PI * 2;
          pos.push(Math.cos(a), Math.sin(a), r / RINGS);
          at.push(v.x, v.y, v.z, len);
          out.push(n.x, n.y, n.z, thick);
          kind.push(hangs ? 1 : 0, seed);
        }
      }
      for (let r = 0; r < RINGS; r++) {
        for (let s = 0; s < SIDES; s++) {
          const p = base + r * SIDES + s;
          const q = base + r * SIDES + ((s + 1) % SIDES);
          index.push(p, q, p + SIDES, q, q + SIDES, p + SIDES);
        }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(pos, 3)); // worked out in the shader; three wants one
    geo.setAttribute('aAt', new THREE.Float32BufferAttribute(at, 4));
    geo.setAttribute('aOut', new THREE.Float32BufferAttribute(out, 4));
    geo.setAttribute('aKind', new THREE.Float32BufferAttribute(kind, 2));
    geo.setIndex(index);
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 5);
    const bend = (s: THREE.WebGLProgramParametersWithUniforms, where: string, code: string) => {
      Object.assign(s.uniforms, this.u);
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${VERTEX}`).replace(where, code);
    };
    // Wet wood: dark, a little shine.
    const mat = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.085, 0.066, 0.05), roughness: 0.55, metalness: 0, envMapIntensity: 0.6, side: THREE.DoubleSide });
    mat.onBeforeCompile = (s) => {
      bend(s, '#include <beginnormal_vertex>', BEND);
      s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', 'vec3 transformed = rootBent;');
    };
    mat.customProgramCacheKey = () => 'brook-roots';
    this.depth = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
    this.depth.onBeforeCompile = (s) => bend(s, '#include <begin_vertex>', `${BEND}\nvec3 transformed = rootBent;`);
    this.depth.customProgramCacheKey = () => 'brook-roots-shadow';
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.customDepthMaterial = this.depth;
    this.mesh.castShadow = true;
  }

  /** `down`: the world's down in the body's space, with the pull of its motion; `fade` 0..1: drawn back in. */
  update(dt: number, time: number, down: THREE.Vector3, fade: number): void {
    const hang = this.u.uHang.value;
    for (let left = Math.min(dt, 0.1); left > 1e-6; left -= 1 / 90) {
      const h = Math.min(left, 1 / 90);
      this.want.copy(down).sub(hang).multiplyScalar(30).addScaledVector(this.speed, -3.4);
      this.speed.addScaledVector(this.want, h);
      hang.addScaledVector(this.speed, h);
    }
    this.u.uRootTime.value = time;
    this.u.uGone.value = Math.min(0.98, fade * 1.2);
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.depth.dispose();
  }
}
