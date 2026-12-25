import * as THREE from 'three';
import type { HeartPlace } from '../../shared/hearts.mjs';
import { mood } from './mood';
import type { Particles, Spawn } from './particles';
import { PARTICLE } from './sprites';

/**
 * The hearts to find (shared/hearts.mjs), as they look: solid, deep red glass, 38 cm across, turning slowly at chest height,
 * with a light inside that beats twice and rests, and a faint glow on the ground under it. Made in code: one shape, every
 * heart and its glow in one drawing, turned and beating in the shader, so a heart costs the page nothing while it hangs there.
 * Through the glass you see the sky and the ground upside down, as through any solid piece of it, red by how much
 * glass the look goes through; on Low only the light inside. Only those within FAR m are drawn. No lamp: at night it lights nothing but
 * itself and its patch of ground.
 */

/** m over the ground a heart's middle hangs, and its width */
export const HANGS = 1.18;
const WIDE = 0.38;
/** m from which it is drawn small, and from which not at all */
const FAR = 95;
const FADE = 20;
/** s a beat and its rest take; s in which a taken one flies to whoever took it */
export const BEAT = 1.5;
const FLY = 0.24;
/** m: the glow's radius on the ground; within NEAR m it lies as the ground there slopes */
const GLOW = 0.85;
const NEAR = 45;

/** Where along its beat (0 to 1) the heart at (x, z) is at `t` s: each its own, the same in the shader (PHASE), for its sound. */
export function beatAt(x: number, z: number, t: number): number {
  const p = phase(x, z) + t / BEAT;
  return p - Math.floor(p);
}
const phase = (x: number, z: number): number => {
  const p = x * 0.137 + z * 0.071;
  return p - Math.floor(p);
};

/** The distance from its middle to a heart's skin in the direction (x, y up, z): Taubin's heart, met once along every line. */
function skin(x: number, y: number, z: number): number {
  const a = x * x + 2.25 * z * z + y * y;
  const b = x * x * y * y * y + (9 / 80) * z * z * y * y * y;
  let [near, far] = [0.3, 1.6];
  for (let i = 0; i < 26; i++) {
    const r = (near + far) / 2;
    const q = a * r * r - 1;
    if (q * q * q - b * r ** 5 < 0) near = r;
    else far = r;
  }
  return near;
}

/** The heart round its own middle, `around` by `down` strips, and the disc of its glow under it (`aGlow` 1), `floor` m below. */
export function heartGeometry(around: number, down: number): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], glow: number[] = [], index: number[] = [];
  const k = WIDE / 2.28;
  const at = (i: number, j: number): THREE.Vector3 => {
    // Closer together at the cleft and at the tip, where it turns most.
    const s = j / down;
    const t = (s - Math.sin(2 * Math.PI * s) * 0.06) * Math.PI;
    const a = (i / around) * Math.PI * 2;
    const x = Math.sin(t) * Math.cos(a), z = Math.sin(t) * Math.sin(a), y = Math.cos(t);
    return new THREE.Vector3(x, y, z).multiplyScalar(skin(x, y, z));
  };
  const out = new THREE.Vector3();
  for (let j = 0; j <= down; j++) {
    for (let i = 0; i <= around; i++) {
      const p = at(i, j);
      // Outwards: how the surface's own rule grows there, over y² (round its middle, y = 0, that would be nothing); in the
      // cleft and at the tip, where it says nothing at all, up and down.
      const { x, y, z } = p;
      const c = Math.cbrt(x * x + (9 / 80) * z * z);
      out.set(6 * x * c * c - 2 * x * y, 6 * y * c * c - 3 * x * x - (27 / 80) * z * z, 13.5 * z * c * c - (9 / 40) * z * y);
      if (out.lengthSq() < 1e-10) out.set(0, j ? -1 : 1, 0);
      out.normalize();
      pos.push(x * k, (y - 0.1) * k, z * k);
      nor.push(out.x, out.y, out.z);
      glow.push(0);
      if (i < around && j < down) {
        const v = j * (around + 1) + i;
        if (j) index.push(v, v + 1, v + around + 1);
        if (j < down - 1) index.push(v + 1, v + around + 2, v + around + 1);
      }
    }
  }
  const first = pos.length / 3;
  for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    pos.push(x * GLOW, 0.03 - HANGS, z * GLOW);
    nor.push(0, 1, 0);
    glow.push(1);
  }
  index.push(first, first + 2, first + 1, first, first + 3, first + 2);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('aGlow', new THREE.Float32BufferAttribute(glow, 1));
  g.setIndex(index);
  return g;
}

const PARS = /* glsl */ `
uniform float uTime;
attribute float aGlow;
attribute vec2 aSlope;
varying float vGlow;
varying vec2 vDisc;
varying float vBeat;
varying vec3 vIn;
float heartPhase;
float heartTurn;
/* Two beats, the second softer, and a rest */
float heartBeat(float t) {
  float a = t - 0.1, b = t - 0.31;
  return exp(-a * a * 700.0) + 0.65 * exp(-b * b * 500.0);
}
`;

function glass(low: boolean, uniforms: { uTime: { value: number }; uInner: { value: number }; uAfar: { value: number }; uGround: { value: number } }): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: low ? '#5a0309' : '#260104', roughness: low ? 0.25 : 0.05, metalness: 0, envMapIntensity: 0.75, transparent: true, premultipliedAlpha: true });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n${PARS}`)
      .replace('#include <beginnormal_vertex>', /* glsl */ `
        heartPhase = fract(instanceMatrix[3].x * 0.137 + instanceMatrix[3].z * 0.071);
        heartTurn = uTime * 0.85 + heartPhase * 6.2832;
        vGlow = aGlow;
        vDisc = position.xz / ${GLOW.toFixed(3)};
        vBeat = heartBeat(fract(heartPhase + uTime / ${BEAT.toFixed(2)}));
        mat2 heartWay = mat2(cos(heartTurn), -sin(heartTurn), sin(heartTurn), cos(heartTurn));
        vec3 objectNormal = normal;
        if (aGlow < 0.5) objectNormal.xz = heartWay * objectNormal.xz;`)
      .replace('#include <begin_vertex>', /* glsl */ `
        vec3 transformed = position;
        if (aGlow < 0.5) {
          transformed.xz = heartWay * transformed.xz;
          transformed *= 1.0 + 0.07 * vBeat;
          vIn = mat3(instanceMatrix) * transformed;
          transformed.y += 0.035 * sin(uTime * 1.1 + heartPhase * 6.2832);
        } else {
          vIn = vec3(1.0);
          transformed.y += dot(aSlope, transformed.xz);
          transformed *= step(aSlope.x, 9.0); /* on its way to someone: no glow */
        }`)
      /* The glow reaches over a kerb as well: as if it lay a hand nearer to your eye. */
      .replace('#include <project_vertex>', /* glsl */ `
        #include <project_vertex>
        if (aGlow > 0.5) {
          vec4 nearer = projectionMatrix * vec4(mvPosition.xyz - normalize(mvPosition.xyz) * 0.2, 1.0);
          gl_Position.z = nearer.z / nearer.w * gl_Position.w;
        }`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uInner;\nuniform float uAfar;\nuniform float uGround;\nvarying float vGlow;\nvarying vec2 vDisc;\nvarying float vBeat;\nvarying vec3 vIn;')
      .replace('#include <emissivemap_fragment>', /* glsl */ `
        #include <emissivemap_fragment>
        if (vGlow < 0.5) {
          /* The look, bent by the glass: how near the middle it passes, and how much glass it goes through. */
          vec3 bent = (vec4(refract(-normalize(vViewPosition), normal, 0.667), 0.0) * viewMatrix).xyz;
          float deep = max(-dot(vIn, bent), 0.004);
          float past = max(dot(vIn, vIn) - deep * deep, 0.0);
          ${low ? '' : `#ifdef ENVMAP_TYPE_CUBE_UV
            vec3 back = -normalize(vIn + bent * 2.0 * deep);
            vec3 on = refract(bent, back, 1.5);
            if (dot(on, on) < 0.5) on = reflect(bent, back);
            totalEmissiveRadiance += textureCubeUV(envMap, envMapRotation * on, 0.12).rgb * envMapIntensity * exp(-vec3(3.2, 34.0, 40.0) * 2.0 * deep) * 0.85;
          #endif`}
          /* The light inside: small and warm, in a wider red that fills the glass. From afar it is a spark of a few pixels: brighter, or nobody finds it at night. */
          totalEmissiveRadiance += (uInner + uAfar * smoothstep(14.0, 55.0, length(vViewPosition))) * (0.24 + 0.66 * vBeat) * (exp(-past * 520.0) * vec3(1.35, 0.2, 0.075) + exp(-past * 75.0) * vec3(0.55, 0.01, 0.012));
        }`)
      .replace('#include <opaque_fragment>', /* glsl */ `
        #include <opaque_fragment>
        if (vGlow > 0.5) { /* its light on the ground: added to what is there */
          float r = 1.0 - dot(vDisc, vDisc);
          if (r < 0.12) discard;
          gl_FragColor = vec4(uGround * (0.45 + 0.75 * vBeat) * r * r * r * vec3(1.0, 0.07, 0.05), 0.0);
        }`)
      .replace('#include <premultiplied_alpha_fragment>', '');
  };
  m.customProgramCacheKey = () => (low ? 'heart low' : 'heart');
  return m;
}

/** A heart on its way to whoever took it. */
interface Flying {
  from: THREE.Vector3;
  to: () => THREE.Vector3 | null;
  t: number;
}

export class HeartsLook {
  readonly mesh: THREE.InstancedMesh;
  private uniforms = { uTime: { value: 0 }, uInner: { value: 1 }, uAfar: { value: 0 }, uGround: { value: 0.06 } };
  /** The hearts that hang now (`slope`: how the ground under it rises to +x and +z, once you were near), and those just taken */
  private hang: { x: number; y: number; z: number; at: number; slope?: [number, number] }[] = [];
  private slopes: THREE.InstancedBufferAttribute;
  private flying: Flying[] = [];
  private spawn: Spawn = {
    x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 1, size0: 0.1, size1: 0.1,
    c0: new THREE.Color(), c1: new THREE.Color(), alpha: 1, cell: PARTICLE.glow, drag: 0, gravity: 0, spin: 0, stretch: 0,
  };

  /** `ground`: how high it is at (x, z), near the height y */
  constructor(private places: readonly HeartPlace[], private particles: Particles, private low: boolean, private ground: (x: number, z: number, y: number) => number) {
    const shape = low ? heartGeometry(16, 10) : heartGeometry(32, 22);
    this.slopes = new THREE.InstancedBufferAttribute(new Float32Array(80), 2);
    shape.setAttribute('aSlope', this.slopes);
    this.mesh = new THREE.InstancedMesh(shape, glass(low, this.uniforms), 40);
    this.mesh.name = 'hearts';
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = this.mesh.receiveShadow = false;
    this.mesh.userData.ignoreRay = true;
    this.mesh.raycast = () => {};
  }

  /** The places with a heart now; `now` ms: one that has just come grows. */
  set(up: Iterable<number>, now: number, grow = false): void {
    const was = new Map(this.hang.map((h) => [`${h.x},${h.z}`, h]));
    this.hang = [...up].map((i) => {
      const p = this.places[i];
      return was.get(`${p.x},${p.z}`) ?? { x: p.x, y: p.y + HANGS, z: p.z, at: grow ? now : -Infinity };
    });
  }

  /** How the ground under a heart slopes, by what is a step to either side of it (a kerb or a wall there says nothing). */
  private lie(h: { x: number; y: number; z: number }): [number, number] {
    const at = (dx: number, dz: number) => this.ground(h.x + dx, h.z + dz, h.y - HANGS);
    const rise = (a: number, b: number) => (Math.abs(a - b) < 0.3 ? (a - b) / 1.2 : 0);
    return [rise(at(0.6, 0), at(-0.6, 0)), rise(at(0, 0.6), at(0, -0.6))];
  }

  /** The heart of place `i` was taken: it flies to `to` (their chest) and is gone in a few glints. */
  taken(i: number, to: () => THREE.Vector3 | null): void {
    const p = this.places[i];
    if (this.flying.length < 6) this.flying.push({ from: new THREE.Vector3(p.x, p.y + HANGS, p.z), to, t: 0 });
  }

  /** A frame, seen from `eye`; `on` false: none are shown (exploring, a game of two sides). */
  update(dt: number, now: number, eye: THREE.Vector3, on: boolean): void {
    const m = this.mesh;
    m.visible = on && (this.hang.length > 0 || this.flying.length > 0);
    if (!on) {
      this.flying.length = 0;
      return;
    }
    this.uniforms.uTime.value = now / 1000;
    // By day the light inside has the sun to beat; at night the same would be a lamp.
    this.uniforms.uInner.value = 1.5 - 1.05 * mood.night;
    this.uniforms.uAfar.value = 0.5 + 1.1 * mood.night;
    this.uniforms.uGround.value = 0.055 + 0.02 * mood.night;
    let n = 0;
    for (const h of this.hang) {
      const d = Math.hypot(h.x - eye.x, h.z - eye.z);
      if (d > FAR || n >= m.instanceMatrix.count) continue;
      const s = Math.min(1, (FAR - d) / FADE) * Math.min(1, (now - h.at) / 600);
      if (d < NEAR) h.slope ??= this.lie(h);
      this.slopes.setXY(n, h.slope?.[0] ?? 0, h.slope?.[1] ?? 0);
      m.setMatrixAt(n++, M.makeScale(s, s, s).setPosition(h.x, h.y, h.z));
    }
    for (const f of [...this.flying]) {
      f.t += dt / FLY;
      const to = f.to();
      if (f.t >= 1 || !to) {
        this.flying.splice(this.flying.indexOf(f), 1);
        this.glints(to ?? f.from);
        continue;
      }
      if (n >= m.instanceMatrix.count) continue;
      const s = 1 - 0.75 * f.t * f.t;
      this.slopes.setX(n, 10); // no glow under it any more
      m.setMatrixAt(n++, M.makeScale(s, s, s).setPosition(P.copy(f.from).lerp(to, f.t * f.t)));
    }
    m.count = n;
    if (n) m.instanceMatrix.needsUpdate = this.slopes.needsUpdate = true;
  }

  /** What is left of it: a few warm glints, out and up. */
  private glints(at: THREE.Vector3): void {
    const p = this.spawn;
    const n = this.low ? 6 : 12;
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2 + Math.random() * 0.5, sp = 0.5 + Math.random() * 0.9;
      Object.assign(p, {
        x: at.x + Math.cos(a) * 0.1, y: at.y + (Math.random() - 0.5) * 0.2, z: at.z + Math.sin(a) * 0.1, vx: Math.cos(a) * sp, vy: 0.4 + Math.random() * 1.1, vz: Math.sin(a) * sp,
        life: 0.45 + Math.random() * 0.25, size0: 0.055, size1: 0.012, alpha: 0.9, cell: PARTICLE.glow, drag: 2, gravity: 1.2, spin: 0, stretch: 0,
      });
      const k1 = 1.3 - 0.6 * mood.night;
      p.c0.setRGB(2.1 * k1, 0.42 * k1, 0.26 * k1);
      p.c1.setRGB(1.1 * k1, 0.09 * k1, 0.07 * k1);
      this.particles.spawn(p, true);
    }
  }
}
const M = new THREE.Matrix4();
const P = new THREE.Vector3();
