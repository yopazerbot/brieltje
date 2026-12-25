import * as THREE from 'three';
import { mergeGeometries, mergeVertices, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { meets, STONE, stoneAt, type Flight } from '../../shared/stones.mjs';
import { SCREEN } from '../net/seeThrough';
import { sound } from '../sound';
import { madeOf } from '../weapon';
import { dustOf, type Effects } from './effects';
import { drawn } from './rayShown';
import { PARTICLE } from './sprites';
import { along, THROW_ROWS, type Key, type Striker, type V3 } from './strikes';

/**
 * The zombie that throws cobblestones, as you see it (25 Dec 2026, Yoshi: "I want a zombie that throws rocks"): the road worker
 * in an orange vest (world/horde.ts, world/zombies.ts), with a jute sack of cobbles on its back and one of them in its hand.
 * When and at whom it throws, how the stone flies and what it meets is the game's (shared/stones.mjs, shared/zombies.mjs: the
 * server's together, this page's alone); here is how that looks and sounds.
 *
 * The throw is one move of the whole body, as a thrower does it: the weight goes onto the back leg and it turns its side to
 * you, its other arm pointing at you; the front foot steps out; from the moment that lands the hips come round, then the
 * chest, and the arm last, each as the one before is at its fastest; the stone leaves the hand over the shoulder and the body
 * goes on down over the front leg. Then its hand goes over its shoulder for the next one. The poses are worked out on its own
 * skeleton as a Zombies game begins and lie in the horde's bone picture with its other clips.
 *
 * Every stone and sack is in one instanced draw: a sack and the stone in a hand are skinned by the shader from the same rows of
 * that picture as whoever carries them; a stone in the air, and the pieces of one that broke, go by their own matrix. The
 * game's module loads this one with a dynamic import when a Zombies game is about to begin.
 */

const FPS = 30;
/** s: the stone out of its hand; its hand in the sack for the next one; the whole of it */
export const LEAVES = STONE.wind / 1000;
export const THROW_S = (STONE.wind + STONE.after) / 1000;
export const TAKES = THROW_S - 0.42;

// Keys: the throwing hand (its right) from its shoulder as shares of the arm (out, up, ahead), and where its elbow points.
const HAND: Key<V3>[] = [
  [0.2, [0.3, -0.72, -0.3]], [0.42, [0.56, -0.28, -0.7]], [0.62, [0.66, 0.26, -0.56]], [0.76, [0.5, 0.5, -0.42]], [0.83, [0.38, 0.66, -0.12]], [LEAVES, [0.16, 0.76, 0.56]],
  [0.97, [-0.1, 0.24, 0.93]], [1.08, [-0.42, -0.42, 0.66]], [1.24, [-0.42, -0.74, 0.28]], [1.46, [0.02, -0.5, 0.5]],
  [TAKES - 0.14, [0.22, 0.52, 0.2]], [TAKES, [-0.06, 0.4, -0.4]], [TAKES + 0.06, [-0.04, 0.42, -0.38]], [TAKES + 0.2, [0.3, 0.3, 0.3]],
];
const ELBOW: Key<V3>[] = [
  [0, [0.75, -0.65, -0.4]], [0.4, [0.8, -0.5, -0.7]], [0.68, [1, 0.25, -0.5]], [0.82, [1, 0.3, 0.1]], [LEAVES, [1, 0.1, 0.2]], [1.1, [0.9, -0.3, 0.2]], [1.4, [0.8, -0.6, -0.2]],
  [TAKES - 0.14, [0.7, 0.5, 0.8]], [TAKES, [0.45, 1, 0.45]], [TAKES + 0.12, [0.7, 0.5, 0.8]], [THROW_S, [0.75, -0.65, -0.35]],
];
/** The other one: up at you as it aims, drawn in as the chest comes round, back for balance */
const OTHER: Key<V3>[] = [[0.3, [0.12, -0.02, 0.74]], [0.55, [0.06, 0.2, 0.93]], [0.76, [0.14, 0.16, 0.84]], [LEAVES, [0.42, -0.22, 0.34]], [1.08, [0.5, -0.5, -0.3]], [1.4, [0.35, -0.72, 0.1]], [TAKES, [0.2, -0.8, 0.3]]];
/** Hips, spine, chest: bent ahead, turned to its throwing side, leant to it (degrees) */
const HIPS: Key<V3>[] = [[0, [0, 0, 0]], [0.45, [-3, 36, 3]], [0.68, [-4, 44, 4]], [0.79, [0, 22, 0]], [LEAVES, [8, -12, -3]], [1.1, [17, -30, -5]], [1.35, [10, -16, -2]], [TAKES, [2, 6, 0]], [THROW_S, [0, 0, 0]]];
const SPINE: Key<V3>[] = [[0, [0, 0, 0]], [0.5, [-5, 14, 5]], [0.74, [-9, 20, 7]], [0.84, [-5, 8, 2]], [LEAVES, [6, -8, -4]], [1.1, [20, -18, -7]], [1.38, [12, -10, -3]], [TAKES, [-2, 5, 2]], [THROW_S, [0, 0, 0]]];
const CHEST: Key<V3>[] = [[0, [0, 0, 0]], [0.5, [-6, 18, 6]], [0.77, [-13, 26, 9]], [0.87, [-4, 6, 1]], [0.93, [10, -17, -7]], [1.12, [24, -26, -9]], [1.42, [14, -12, -3]], [TAKES, [-4, 8, 4]], [THROW_S, [0, 0, 0]]];
/** Its eyes on you all through it: how much of the way up it looks, and tipped to its side */
const HEAD: Key<readonly [number, number]>[] = [[0, [0.6, 0]], [0.4, [1, 4]], [LEAVES, [1, -6]], [1.15, [0.75, -8]], [TAKES, [0.8, 6]], [THROW_S, [0.6, 0]]];
/** The hips themselves (to its throwing side, up, ahead: m): back over the back leg, then out over the front one */
const GO: Key<V3>[] = [[0, [0, 0, 0]], [0.45, [0.05, -0.05, -0.13]], [0.64, [0.04, -0.06, -0.12]], [0.79, [0, -0.06, 0.08]], [LEAVES, [-0.03, -0.08, 0.24]], [1.1, [-0.05, -0.12, 0.31]], [1.4, [-0.02, -0.05, 0.16]], [TAKES, [0.01, -0.02, 0]], [THROW_S, [0, 0, 0]]];
/** The front foot (its left): ahead and up (m), and the heel of the other one coming up (degrees) */
const STEP: Key<V3>[] = [[0.42, [0, 0, 0]], [0.58, [0.12, 0.13, 0]], [0.76, [0.36, 0, 5]], [LEAVES, [0.36, 0, 34]], [1.12, [0.36, 0, 50]], [1.34, [0.28, 0, 22]], [1.46, [0.14, 0.05, 4]], [1.6, [0, 0, 0]]];
/** The wrist: bent back (+) as the arm lags behind, snapping over (-) as the stone goes */
const WRIST: Key<readonly [number, number]>[] = [[0, [0, 0]], [0.5, [18, -10]], [0.82, [48, -15]], [LEAVES, [8, 0]], [0.98, [-48, 5]], [1.25, [-25, 0]], [TAKES, [-30, 0]], [THROW_S, [0, 0]]];

/** Puts the bones of `figure` (its right hand throws) `t` s into the throw. */
export function throwPose(figure: Striker, t: number): void {
  const right = along([[0, figure.held[1]], ...HAND, [THROW_S, figure.held[1]]], t);
  const left = along([[0, figure.held[0]], ...OTHER, [THROW_S, figure.held[0]]], t);
  const w = along(WRIST, t);
  figure.put(along(GO, t), [along(HIPS, t), along(SPINE, t), along(CHEST, t)], along(HEAD, t), -1, [left, right], [w[1], w[0]], along(STEP, t), { front: 0, elbows: [null, along(ELBOW, t)] });
}

/** Every pose of it, a frame at a time: `sample` takes the bones as they stand. */
export function bakeThrow(figure: Striker, sample: () => void): void {
  for (let f = 0; f < THROW_ROWS; f++) {
    throwPose(figure, Math.min(THROW_S, f / FPS));
    sample();
  }
}

// ------------------------------------------------------------------------------------------------- the stones and the sack

const rand = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const STONE_HUES = ['#6c6864', '#716a61', '#666563', '#777066'];
const JUTE = '#7d6c4e';
const ROPE = '#54452e';

/** One colour on every corner of `geo`, lighter or darker by `shade` (its position in, a factor out). */
function paintAll(geo: THREE.BufferGeometry, hex: string, shade: (p: THREE.Vector3) => number): THREE.BufferGeometry {
  const pos = geo.attributes.position, c = new THREE.Color(hex), out = new Float32Array(pos.count * 3), p = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    const k = shade(p.fromBufferAttribute(pos, i));
    out.set([c.r * k, c.g * k, c.b * k], i * 3);
  }
  return geo.setAttribute('color', new THREE.BufferAttribute(out, 3));
}

/** A cobble as they lie in the village's streets: hewn by hand, worn round on top, about 16 by 12 by 13 cm. `cuts`: how fine. */
function cobble(seed: number, cuts: number): THREE.BufferGeometry {
  const r = rand(seed * 77 + 5), size = [0.079, 0.06, 0.067];
  let geo: THREE.BufferGeometry = new THREE.BoxGeometry(2, 2, 2, cuts, cuts, cuts);
  geo.deleteAttribute('uv');
  geo.deleteAttribute('normal');
  geo = mergeVertices(geo, 1e-4);
  const pos = geo.attributes.position, p = new THREE.Vector3();
  // What the hammer took off: a few flat faces, most of them low on it.
  const off = Array.from({ length: 9 }, () => ({ n: new THREE.Vector3(r() * 2 - 1, r() * 1.5 - 1, r() * 2 - 1).normalize(), d: 1.0 + 0.2 * r() }));
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    const n = p.y > 0 ? 3.2 : 4.6; // the top is worn rounder than its sides
    p.multiplyScalar(1 / (Math.abs(p.x) ** n + Math.abs(p.y) ** n + Math.abs(p.z) ** n) ** (1 / n));
    for (const c of off) p.addScaledVector(c.n, -Math.max(0, p.dot(c.n) - c.d));
    pos.setXYZ(i, (p.x + 0.05 * (r() - 0.5)) * size[0], (p.y + 0.04 * (r() - 0.5)) * size[1], (p.z + 0.05 * (r() - 0.5)) * size[2]);
  }
  geo = toCreasedNormals(geo, 0.85);
  return paintAll(geo, STONE_HUES[seed % STONE_HUES.length], (q) => 0.8 + 0.12 * r() + 0.24 * Math.max(-0.4, q.y / size[1])); // earth still on its foot
}

/** The figure it is made for: its points as it stands at rest, in the skinned shape's own space, and where its bones are there. */
export interface Fit {
  points: THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
  chest: THREE.Matrix4;
  hand: THREE.Matrix4;
  /** How high its shoulder's joint is (m) */
  shoulder: number;
  /** The two bones' numbers in the bone picture */
  bones: { chest: number; hand: number };
}

/** The body's own outside at (x, y): the furthest point back (or ahead) near there. */
function skinAt(pts: Fit['points'], x: number, y: number, ahead: boolean): number {
  let best = ahead ? -Infinity : Infinity;
  for (let r = 0.035; r < 0.3 && !Number.isFinite(best); r += 0.03) {
    for (let i = 0; i < pts.count; i++) {
      if (Math.abs(pts.getX(i) - x) > r || Math.abs(pts.getY(i) - y) > r) continue;
      const z = pts.getZ(i);
      best = ahead ? Math.max(best, z) : Math.min(best, z);
    }
  }
  return Number.isFinite(best) ? best : 0;
}

/** The jute sack on its back: cobbles press through its sides and stick out of its mouth; a rope over each shoulder carries it. */
function sackOf(fit: Fit): THREE.BufferGeometry {
  const r = rand(11), parts: THREE.BufferGeometry[] = [];
  const LONG = 0.47, mouth = fit.shoulder + 0.05, foot = mouth - LONG;
  const back = Math.min(...[0.1, 0.2, 0.3].map((d) => skinAt(fit.points, 0, mouth - d, false))) + 0.012;
  // From the foot up: how high (a share), how wide and how deep (half, m). It sags: widest low down, drawn in under its mouth.
  const RINGS = [[0, 0.09, 0.05], [0.05, 0.15, 0.09], [0.13, 0.182, 0.118], [0.23, 0.194, 0.13], [0.34, 0.192, 0.128], [0.45, 0.184, 0.12], [0.56, 0.172, 0.112], [0.67, 0.156, 0.1], [0.78, 0.136, 0.088], [0.87, 0.12, 0.078], [0.93, 0.124, 0.08], [1, 0.142, 0.094]];
  const ROUND = 20;
  const lumps = Array.from({ length: 15 }, (_, i) => ({ a: (i * 2.39996) % (2 * Math.PI), h: 0.1 + 0.62 * ((i * 0.618) % 1), s: 0.022 + 0.016 * r(), w: 0.36 + 0.14 * r() }));
  const pos: number[] = [], shade: number[] = [], idx: number[] = [];
  RINGS.forEach(([h, w, d], ring) => {
    for (let j = 0; j < ROUND; j++) {
      const a = (j / ROUND) * 2 * Math.PI;
      let out = 0;
      for (const l of lumps) {
        const da = Math.atan2(Math.sin(a - l.a), Math.cos(a - l.a)) / l.w, dh = (h - l.h) / 0.115;
        out += l.s * Math.exp(-((da * da + dh * dh) ** 2)); // flat on top, as the side of a block is
      }
      const fold = 0.0065 * Math.sin(a * 9 + 2 * h) * Math.max(0, h - 0.45) * 2 + 0.004 * (r() - 0.5);
      const x = Math.cos(a) * (w + out + fold), z = Math.sin(a) * (d + out + fold); // -z: away from its back
      pos.push(x + 0.012 * Math.sin(h * 5), foot + h * LONG - (z < 0 ? 0.02 * (1 - h) : 0), back - d * 0.55 + (z > 0 ? z * 0.55 : z));
      shade.push(0.66 + 9 * out + 14 * Math.min(0, fold) - (ring === 9 ? 0.16 : 0) - 0.16 * Math.max(0, 1 - h * 5));
    }
  });
  for (let k = 0; k < RINGS.length - 1; k++) for (let j = 0; j < ROUND; j++) {
    const a = k * ROUND + j, b = k * ROUND + ((j + 1) % ROUND), c = a + ROUND, d = b + ROUND;
    idx.push(a, c, b, b, c, d);
  }
  // Its foot, and the dark under its mouth.
  for (const [ring, y, up, dark] of [[0, foot - 0.02, false, 0.5], [9, foot + 0.86 * LONG, true, 0.1]] as const) {
    const mid = pos.length / 3;
    pos.push(0, y, back - RINGS[ring][2] * 0.55);
    shade.push(dark);
    for (let j = 0; j < ROUND; j++) {
      const a = ring * ROUND + j, b = ring * ROUND + ((j + 1) % ROUND);
      idx.push(...(up ? [mid, b, a] : [mid, a, b]));
    }
  }
  const bag = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)).setIndex(idx);
  const c = new THREE.Color(JUTE);
  bag.setAttribute('color', new THREE.Float32BufferAttribute(shade.flatMap((k) => [c.r * k, c.g * k, c.b * k]), 3));
  bag.computeVertexNormals();
  parts.push(bag.toNonIndexed());
  // Four of them stick out of its mouth.
  for (const [i, x, y, z, turn] of [[2, 0.07, 1.02, -0.05, 0.5], [3, -0.065, 1.0, -0.075, -0.8], [5, 0.0, 1.05, -0.1, 1.9], [4, -0.01, 0.98, -0.02, 2.6]] as const) {
    parts.push(cobble(i, 3).applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0.6 * turn, turn, 0.5)).setPosition(x, foot + y * LONG, back + z)));
  }
  // The rope: from its neck over each shoulder, down in front, round under the arm and back to its foot.
  for (const side of [1, -1]) {
    const top = (x: number): number => {
      let high = -Infinity;
      for (let i = 0; i < fit.points.count; i++) {
        const y = fit.points.getY(i);
        if (y < fit.shoulder + 0.1 && Math.abs(fit.points.getX(i) - x) < 0.025 && Math.abs(fit.points.getZ(i)) < 0.06) high = Math.max(high, y);
      }
      return Number.isFinite(high) ? high : fit.shoulder;
    };
    const over = top(side * 0.115), line = [new THREE.Vector3(side * 0.05, mouth - 0.05, back - 0.02), new THREE.Vector3(side * 0.1, over + 0.004, -0.05), new THREE.Vector3(side * 0.118, over + 0.013, 0.005)];
    for (const [down, x] of [[0.07, 0.125], [0.16, 0.135], [0.25, 0.146]]) line.push(new THREE.Vector3(side * x, over - down, skinAt(fit.points, side * x, over - down, true) + 0.008));
    line.push(new THREE.Vector3(side * 0.182, over - 0.33, 0.02), new THREE.Vector3(side * 0.15, foot + 0.09, back - 0.03));
    const rope = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(line, false, 'centripetal'), 40, 0.0115, 5, false).toNonIndexed();
    rope.deleteAttribute('uv');
    parts.push(paintAll(rope, ROPE, (q) => 0.75 + 0.35 * (Math.sin((q.x + q.y * 1.3 + q.z) * 260) > 0 ? 1 : 0.2)));
  }
  return mergeGeometries(parts);
}

/** m: how far along the hand from its wrist, and out of its palm, a stone's middle lies in it */
const GRIP = { along: 0.086, palm: 0.07 };

/** Stone and sack in one shape: `aPart` 0 the stone (where the hand holds it), 1 the sack. */
function loadOf(fit: Fit): { geo: THREE.BufferGeometry; held: THREE.Vector3 } {
  const fingers = new THREE.Vector3().setFromMatrixColumn(fit.hand, 1).normalize();
  const palm = new THREE.Vector3().setFromMatrixColumn(fit.hand, 0).normalize().negate(); // its fingers curl that way
  const held = new THREE.Vector3().setFromMatrixPosition(fit.hand).addScaledVector(fingers, GRIP.along).addScaledVector(palm, GRIP.palm);
  const stone = cobble(1, 5), sack = sackOf(fit);
  // Its long side lies across the hand, its flat foot in the palm.
  const turn = new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(palm, fingers), palm, fingers);
  stone.applyMatrix4(turn.setPosition(held));
  const n = stone.attributes.position.count, m = sack.attributes.position.count;
  const geo = mergeGeometries([stone, sack]);
  geo.setAttribute('aPart', new THREE.BufferAttribute(Float32Array.from({ length: n + m }, (_, i) => (i < n ? 0 : 1)), 1));
  return { geo, held };
}

/** What each instance shows (aLook.z): both parts, only the sack (its stone is thrown), or a stone on its own (by its matrix alone). */
const BOTH = 0, SACK = 1, LOOSE = 2;

/** `fine`: with the small relief of stone and jute as well (not on Low). */
function loadMaterial(bones: THREE.Texture, at: Fit['bones'], held: THREE.Vector3, fine: boolean): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.93, metalness: 0 });
  if (fine) m.defines = { ...m.defines, L_FINE: '' };
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uBones: { value: bones }, uAt: { value: new THREE.Vector2(at.hand, at.chest) }, uHeld: { value: held } });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
attribute vec4 aAnim;
attribute vec4 aLook;
attribute float aPart;
uniform highp sampler2D uBones;
uniform vec2 uAt;
uniform vec3 uHeld;
varying vec3 vRest;
varying float vPart;
varying float vDrawn;
mat4 lBone(float bone, float row) {
  ivec2 at = ivec2(int(bone) * 3, int(row));
  vec4 a = texelFetch(uBones, at, 0);
  vec4 b = texelFetch(uBones, at + ivec2(1, 0), 0);
  vec4 c = texelFetch(uBones, at + ivec2(2, 0), 0);
  return mat4(a.x, b.x, c.x, 0.0, a.y, b.y, c.y, 0.0, a.z, b.z, c.z, 0.0, a.w, b.w, c.w, 1.0);
}`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
bool lLoose = aLook.z > 1.5;
float lBoneAt = aPart < 0.5 ? uAt.x : uAt.y;
mat4 lSkin = lLoose ? mat4(1.0) : lBone(lBoneAt, aAnim.x) * (1.0 - aAnim.z) + lBone(lBoneAt, aAnim.y) * aAnim.z;
objectNormal = normalize(mat3(lSkin) * objectNormal);
vRest = position;
vPart = aPart;
vDrawn = aLook.y;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
transformed = (lSkin * vec4(transformed - (lLoose ? uHeld : vec3(0.0)), 1.0)).xyz;
if (lLoose ? aPart > 0.5 : (aPart < 0.5 && aLook.z > 0.5)) transformed = vec3(0.0); // not this part of it`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vRest;
varying float vPart;
varying float vDrawn;
float lDot(vec3 p) { return fract(sin(dot(floor(p), vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
float lSoft(vec3 p) {
  vec3 f = fract(p), u = f * f * (3.0 - 2.0 * f), i = floor(p) + 0.5;
  vec2 o = vec2(0.0, 1.0);
  return mix(mix(mix(lDot(i), lDot(i + o.yxx), u.x), mix(lDot(i + o.xyx), lDot(i + o.yyx), u.x), u.y), mix(mix(lDot(i + o.xxy), lDot(i + o.yxy), u.x), mix(lDot(i + o.xyy), lDot(i + o.yyy), u.x), u.y), u.z);
}`)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>${SCREEN('vDrawn')}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{
  // The grain of the stone, the weave of the jute: gone where they are smaller than a pixel.
  float px = length(fwidth(vRest));
  if (vPart < 0.5) {
    float k = 1.0 - smoothstep(0.002, 0.006, px);
    diffuseColor.rgb *= 1.0 + k * (0.3 * lDot(vRest * 330.0) - 0.15);
    #ifdef L_FINE
      diffuseColor.rgb *= 0.78 + 0.44 * lSoft(vRest * 42.0);
    #endif
  } else {
    float k = 1.0 - smoothstep(0.0012, 0.0036, px);
    vec2 w = vec2(vRest.x + vRest.z, vRest.y) * 520.0;
    diffuseColor.rgb *= 1.0 + k * (0.24 * sin(w.x) * sin(w.y) + 0.18 * lDot(vec3(vRest.xz * 60.0, vRest.y * 9.0)) - 0.09);
    #ifdef L_FINE
      diffuseColor.rgb *= 0.86 + 0.28 * lSoft(vRest * vec3(13.0, 9.0, 13.0) + 5.0); // where it lay on wet ground
    #endif
  }
}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
#ifdef L_FINE
{
  vec3 at = vRest * (vPart < 0.5 ? 75.0 : 30.0);
  normal = normalize(normal + (vPart < 0.5 ? 0.55 : 0.6) * (vec3(lSoft(at), lSoft(at + 17.3), lSoft(at + 41.7)) - 0.5));
}
#endif`);
  };
  m.customProgramCacheKey = () => 'zombie-load' + fine;
  return m;
}

// ------------------------------------------------------------------------------------------------- the sounds

function noise(ctx: AudioContext, s: number, shape: (u: number, i: number) => number): AudioBuffer {
  const buf = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * s), ctx.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * shape(i / d.length, i);
  return buf;
}
function through(ctx: AudioContext, buf: AudioBuffer, type: BiquadFilterType, from: number, to: number, q: number, loud: number, dest: AudioNode, wait = 0): void {
  const t = ctx.currentTime + wait, n = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  n.buffer = buf;
  f.type = type;
  f.Q.value = q;
  f.frequency.setValueAtTime(from, t);
  f.frequency.exponentialRampToValueAtTime(to, t + buf.duration);
  g.gain.value = loud;
  n.connect(f).connect(g).connect(dest);
  n.start(t);
}

/** Stone over stone, as it takes one out of its sack: a rough rub in a few catches, heard well past where it throws from. */
export function rub(at: THREE.Vector3, loud = 1): void {
  const ctx = sound.context(), dest = sound.at(at.x, at.y + 1.3, at.z, 7, true, 'walls');
  if (!ctx || !dest) return;
  let grip = 0, to = 0;
  through(ctx, noise(ctx, 0.34, (u, i) => {
    if (i % 1100 === 0) to = Math.random() < 0.3 ? 0.1 : 0.4 + 0.6 * Math.random();
    grip += (to - grip) * 0.006;
    return grip * Math.min(1, u * 12) * Math.min(1, (1 - u) * 5);
  }), 'bandpass', 900, 1500, 0.9, 0.34 * loud, dest);
  // It knocks on the others as it comes free.
  for (const k of [0.05, 0.3]) knock(ctx, dest, 1250 + 500 * Math.random(), 0.1 * loud, k);
}
/** One stone on another: a short dry tock. */
function knock(ctx: AudioContext, dest: AudioNode, f0: number, loud: number, wait: number): void {
  const t = ctx.currentTime + wait;
  for (const [m, k, len] of [[1, 1, 0.05], [2.31, 0.5, 0.03], [0.37, 0.8, 0.06]]) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.setValueAtTime(f0 * m, t);
    o.frequency.exponentialRampToValueAtTime(f0 * m * 0.8, t + len);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(loud * k, t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g).connect(dest);
    o.start(t);
    o.stop(t + len + 0.02);
  }
}
/** A whole one falls on the ground, `hard` 0 to 1. */
function falls(at: THREE.Vector3, hard: number): void {
  const ctx = sound.context(), dest = sound.at(at.x, at.y, at.z, 3, true, 'walls');
  if (ctx && dest) knock(ctx, dest, 520 + 120 * Math.random(), 0.3 * hard, 0);
}
/** The arm and the stone through the air as it lets go. */
function heave(at: THREE.Vector3): void {
  const ctx = sound.context(), dest = sound.at(at.x, at.y + 1.6, at.z, 5, true, 'walls');
  if (ctx && dest) through(ctx, noise(ctx, 0.3, (u) => Math.sin(Math.PI * u) ** 2), 'bandpass', 380, 1500, 1.3, 0.34, dest);
}
/** One going close by your head. */
function passes(at: THREE.Vector3): void {
  const ctx = sound.context(), dest = sound.at(at.x, at.y, at.z, 1.6);
  if (ctx && dest) through(ctx, noise(ctx, 0.26, (u) => Math.sin(Math.PI * u) ** 2), 'bandpass', 900, 320, 1.6, 0.4, dest);
}
/** It breaks: a crack, the weight of it on what it hits (`soft`: earth, a body), and its pieces after. */
function cracks(at: THREE.Vector3, soft: boolean, small: boolean): void {
  const ctx = sound.context(), dest = sound.at(at.x, at.y, at.z, 5, true, 'walls');
  if (!ctx || !dest) return;
  const t = ctx.currentTime;
  through(ctx, noise(ctx, soft ? 0.05 : 0.09, (u) => (1 - u) ** 3), 'highpass', soft ? 500 : 1500, soft ? 300 : 900, 0.7, soft ? 0.25 : 0.5, dest);
  if (!soft || small) knock(ctx, dest, 1500 + 500 * Math.random(), small ? 0.34 : 0.28, 0);
  if (!small) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.setValueAtTime(soft ? 110 : 150, t);
    o.frequency.exponentialRampToValueAtTime(46, t + 0.16);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(soft ? 0.65 : 0.5, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
    o.connect(g).connect(dest);
    o.start(t);
    o.stop(t + 0.26);
  }
  for (let i = 0; i < 4; i++) knock(ctx, dest, 1700 + 1500 * Math.random(), 0.05 + 0.05 * Math.random(), 0.12 + 0.13 * i + 0.1 * Math.random());
}

// ------------------------------------------------------------------------------------------------- in the air

/** What stands where a stone ends, as this page draws it */
export interface Struck { point: THREE.Vector3; normal: THREE.Vector3; material: string; on: THREE.Object3D }
export interface Thrown extends Flight { n: number; by: number; end: number }
/** How a stone ended: on what stands there, on a player or a zombie, or shot */
export type Ended = 'world' | 'player' | 'zombie' | 'shot';

/** What a stone needs of the page (main.ts, through world/zombies.ts). */
export interface StonesPage {
  scene: THREE.Scene;
  effects: Pick<Effects, 'drift'>;
  /** You, while others decide what hits you (together): your own page shows it break on you at once; null alone, or when nothing can hit you */
  me: () => { x: number; feet: number; z: number; tall: number } | null;
  /** One broke at `at`: what else there is to that (a bin that rocks, a shake of the view) */
  onEnd: (at: THREE.Vector3, how: Ended, struck: Struck | null) => void;
}

const ray = new THREE.Raycaster();
ray.camera = new THREE.PerspectiveCamera(); // sprites are only tested with one
/** The first thing drawn within `far` m from `from` that a stone can break on. */
function standsAt(scene: THREE.Scene, from: THREE.Vector3, way: THREE.Vector3, far: number): Struck | null {
  ray.set(from, way);
  ray.far = far;
  for (const h of ray.intersectObjects(scene.children, true)) {
    const u = h.object.userData;
    if (!h.face || u.ignoreRay || u.player !== undefined || u.zombie !== undefined || !drawn(h.object)) continue;
    const material = madeOf(h);
    if (material === 'curtain') continue;
    const normal = h.face.normal.clone().transformDirection(h.object.matrixWorld);
    return { point: h.point.clone(), normal: normal.dot(way) > 0 ? normal.negate() : normal, material, on: h.object };
  }
  return null;
}

interface Flying extends Thrown {
  t: number;
  /** From where the game has it leave the hand to where that hand is drawn (m), going to nothing in the first moments */
  off: THREE.Vector3;
  turn: THREE.Vector3;
  spin: number;
  crumb: number;
  /** Closest to your eyes so far; gone by with a sound already */
  near: number;
  heard: boolean;
  /** Broken here already, by your shot or on you, before the server says so: s till it is back if that never comes (0: it flies) */
  gone: number;
  /** What it will break on, looked up on its way (undefined: not yet) */
  struck: Struck | null | undefined;
}
interface Piece { p: THREE.Vector3; v: THREE.Vector3; turn: THREE.Vector3; angle: number; spin: number; size: number; left: number; floor: number; knocks: number }

const MOST = 64; // instances: sacks and stones of the few who throw, the stones in the air, the pieces of the broken ones
const PIECES = 7;
const JOIN = 0.22; // s
const SEEN = 1.25; // drawn this much bigger in the air: it is small and quick, and you have to see it to step aside
const WAITS = 0.45; // s
const UP = new THREE.Vector3(0, 1, 0);
const GREY = new THREE.Color('#8f8a83'), PALE = new THREE.Color('#b9b3a9');
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _v = new THREE.Vector3(), _w = new THREE.Vector3(), _u = new THREE.Vector3();
const _c = new THREE.Color(), _d = new THREE.Color();
const AT = { x: 0, y: 0, z: 0 };

export class Stones {
  readonly mesh: THREE.InstancedMesh;
  /** Where the stone lies in the hand at rest, in the hand's bone's own space */
  readonly grip: THREE.Vector3;
  private anim: THREE.InstancedBufferAttribute;
  private look: THREE.InstancedBufferAttribute;
  private list = new Map<number, Flying>();
  private pieces: Piece[] = [];
  private n = 0;
  private readonly eye = new THREE.Vector3(); // where yours were in the last picture

  /** `page`: null for a picture of the figure alone. `fine`: not on Low. */
  constructor(bones: THREE.Texture, private fit: Fit, private page: StonesPage | null, fine = false) {
    const { geo, held } = loadOf(fit);
    this.grip = held.clone().applyMatrix4(fit.hand.clone().invert());
    this.anim = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.look = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aAnim', this.anim);
    geo.setAttribute('aLook', this.look);
    this.mesh = new THREE.InstancedMesh(geo, loadMaterial(bones, fit.bones, held, fine), MOST);
    this.mesh.name = 'zombie-stones';
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.visible = false;
    this.mesh.receiveShadow = true;
    this.mesh.userData.ignoreRay = true;
    this.mesh.userData.noAO = true;
    this.mesh.raycast = () => {};
  }

  /** Its sack against the back of another shape of the same figure (`points`, at rest). */
  refit(points: Fit['points']): void {
    const was = this.mesh.geometry, { geo } = loadOf({ ...this.fit, points });
    geo.setAttribute('aAnim', this.anim);
    geo.setAttribute('aLook', this.look);
    this.mesh.geometry = geo;
    was.dispose();
  }

  /** A frame begins: nobody carries anything yet. */
  begin(): void {
    this.n = 0;
  }

  private put(m: THREE.Matrix4, a: number, b: number, mix: number, drawn: number, what: number): void {
    if (this.n >= MOST) return;
    this.mesh.setMatrixAt(this.n, m);
    this.anim.setXYZW(this.n, a, b, mix, 0);
    this.look.setXYZW(this.n++, 0, drawn, what, 0);
  }

  /** Whoever stands at `m` in the rows `a`, `b` of the bone picture has the sack on its back, and with `stone` one in its hand. */
  carry(m: THREE.Matrix4, a: number, b: number, mix: number, drawn: number, stone: boolean): void {
    this.put(m, a, b, mix, drawn, stone ? BOTH : SACK);
  }

  /** A stone leaves a hand drawn at `hand` (null: whoever threw it isn't here). */
  throw(s: Thrown, hand: THREE.Vector3 | null): void {
    if (this.list.size >= 12) return;
    const off = hand ? hand.clone().sub(_v.set(s.x, s.y, s.z)) : new THREE.Vector3();
    if (off.lengthSq() > 1.5) off.set(0, 0, 0);
    this.list.set(s.n, {
      ...s, t: 0, off, crumb: 0, near: Infinity, heard: false, gone: 0, struck: undefined,
      turn: new THREE.Vector3(s.vz, 0, -s.vx).normalize().setY(0.25 * (Math.random() - 0.5)).normalize(), spin: 5 + 4 * Math.random(), // it rolls over the way it goes, a little askew
    });
    heave(hand ?? _v.set(s.x, s.y, s.z));
  }

  /** Stone `n` ended before what stands there: on a player, on another zombie, or shot. Gives where it was thrown from. */
  stop(n: number, how: Ended, at: { x: number; y: number; z: number } | null): { x: number; z: number } | null {
    const s = this.list.get(n);
    if (!s) return null;
    this.list.delete(n);
    if (s.gone > 0) return s; // seen here already
    const here = this.where(s, s.t, new THREE.Vector3());
    // Shot by somebody else: where this page has it by now, not where the server had it as their shot went off.
    this.breaks(s, at && (how !== 'shot' || here.distanceToSquared(_v.set(at.x, at.y, at.z)) > 9) ? new THREE.Vector3(at.x, at.y, at.z) : here, how, null);
    return s;
  }

  /** Your shot met stone `n`: it breaks at once. It is back in a moment if nobody says that it did (`stop`). */
  hit(n: number): void {
    const s = this.list.get(n);
    if (!s || s.gone > 0) return;
    this.breaks(s, this.where(s, s.t, new THREE.Vector3()), 'shot', null);
    s.gone = WAITS;
  }

  /** The stone falls out of the hand of one that was beaten (at `at`, over the floor at `floor`). */
  drop(at: THREE.Vector3 | null, floor: number): void {
    if (!at || this.pieces.length > MOST - 24) return;
    this.pieces.push({ p: at.clone(), v: new THREE.Vector3(Math.random() - 0.5, 0.2, Math.random() - 0.5), turn: new THREE.Vector3(Math.random() - 0.5, 0.2, Math.random() - 0.5).normalize(), angle: 0, spin: 3, size: 1, left: 4, floor: floor + 0.07, knocks: 2 });
  }

  /** Everything in the air goes (the game ended). */
  clear(): void {
    this.list.clear();
    this.pieces.length = 0;
  }

  get flying(): number {
    return this.list.size;
  }

  /** Which stone a ray meets before `max` m, and where; or null. */
  at(line: THREE.Ray, max: number, out: THREE.Vector3): number | null {
    let best: number | null = null;
    for (const s of this.list.values()) {
      if (s.gone > 0) continue;
      this.where(s, s.t, _v);
      const along = _w.copy(_v).sub(line.origin).dot(line.direction);
      if (along < 0.2 || along > max || line.distanceSqToPoint(_v) > STONE.shot * STONE.shot) continue;
      best = s.n;
      max = along;
      out.copy(line.direction).multiplyScalar(along).add(line.origin);
    }
    return best;
  }

  private where(s: Flying, t: number, out: THREE.Vector3): THREE.Vector3 {
    stoneAt(s, t, AT);
    out.set(AT.x, AT.y, AT.z);
    if (t < JOIN) out.addScaledVector(s.off, (1 - t / JOIN) ** 2);
    return out;
  }
  private wayOf(s: Flying, t: number, out: THREE.Vector3): THREE.Vector3 {
    return out.set(s.vx, s.vy - STONE.g * t, s.vz);
  }

  /** The stones in the air and the pieces of the broken ones, `dt` s on; `eye`: the camera. Call it last, after the ones carried. */
  fly(dt: number, eye: THREE.Vector3): void {
    this.eye.copy(eye);
    const me = this.list.size ? this.page?.me() : null;
    for (const s of this.list.values()) {
      const was = s.t;
      s.t += dt;
      s.gone = Math.max(0, s.gone - dt);
      this.where(s, Math.min(s.t, s.end), _v);
      // What it will break on in this page, looked up once on its way (a ray through the world takes a few ms).
      if (s.struck === undefined && s.t > Math.min(0.3, s.end * 0.5)) {
        const t = Math.max(0, s.end - 0.06);
        s.struck = this.page ? standsAt(this.page.scene, this.where(s, t, new THREE.Vector3()), this.wayOf(s, t, new THREE.Vector3()).normalize(), 2.2) : null;
      }
      if (me && !(s.gone > 0) && meets(s, was, Math.min(s.t, s.end), me.x, me.feet, me.z, me.tall) >= 0) {
        this.breaks(s, _v.clone(), 'player', null);
        s.gone = WAITS;
      }
      if (s.t >= s.end) {
        this.list.delete(s.n);
        if (!(s.gone > 0)) this.breaks(s, s.struck?.point.clone() ?? _v.clone(), 'world', s.struck ?? null);
        continue;
      }
      if (s.gone > 0) continue;
      const d = _v.distanceTo(eye);
      if (d > s.near && s.near < 2.6 && !s.heard) {
        s.heard = true;
        passes(_v);
      }
      s.near = Math.min(s.near, d);
      if ((s.crumb -= dt) <= 0) this.crumbs(s, _v);
      _m.compose(_v, _q.setFromAxisAngle(s.turn, s.t * s.spin), _s.setScalar(1 + (SEEN - 1) * Math.min(1, s.t / JOIN)));
      this.put(_m, 0, 0, 0, 1, LOOSE);
    }
    for (let i = this.pieces.length - 1; i >= 0; i--) {
      const p = this.pieces[i];
      p.left -= dt;
      if (p.left <= 0) {
        this.pieces.splice(i, 1);
        continue;
      }
      p.v.y -= STONE.g * dt;
      p.p.addScaledVector(p.v, dt);
      if (p.p.y < p.floor && p.v.y < 0) {
        p.p.y = p.floor;
        if (p.knocks-- > 0 && p.v.y < -0.8) falls(p.p, Math.min(1, -p.v.y / 4));
        p.v.set(p.v.x * 0.55, -p.v.y * 0.28, p.v.z * 0.55);
        p.spin *= 0.5;
        if (p.v.y < 0.35) p.v.y = 0;
      }
      p.angle += p.spin * dt;
      _m.compose(p.p, _q.setFromAxisAngle(p.turn, p.angle), _s.setScalar(p.size * Math.min(1, p.left * 4)));
      this.put(_m, 0, 0, 0, 1, LOOSE);
    }
    this.mesh.count = this.n;
    this.mesh.visible = this.n > 0;
    if (!this.n) return;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.anim.needsUpdate = this.look.needsUpdate = true;
  }

  /** Grit that comes off it on its way, and a breath of dust: you can follow it against a wall. */
  private crumbs(s: Flying, at: THREE.Vector3): void {
    s.crumb = 0.035 + 0.04 * Math.random();
    const way = this.wayOf(s, s.t, _w);
    this.page?.effects.drift(at, _u.copy(way).multiplyScalar(0.12), PALE, PALE, { life: 0.35, size0: 0.07, size1: 0.24, alpha: 0.2, cell: PARTICLE.wisp, drag: 2, gravity: 0, spin: 1, ground: undefined });
    if (Math.random() < 0.5) this.page?.effects.drift(at, _u.copy(way).multiplyScalar(0.55), GREY, GREY, { life: 0.5, size0: 0.012, size1: 0.01, alpha: 1, cell: PARTICLE.chip, drag: 0.6, gravity: 9.8, spin: 12, ground: undefined });
  }

  /** It breaks at `at`: its pieces fly on, off what it hit, in the dust of both. */
  private breaks(s: Flying, at: THREE.Vector3, how: Ended, struck: Struck | null): void {
    const way = this.wayOf(s, Math.min(s.t, s.end), new THREE.Vector3()), speed = way.length();
    const n = struck?.normal ?? (how === 'world' ? UP : way.clone().multiplyScalar(-1 / Math.max(speed, 0.1)));
    const off = way.clone().addScaledVector(n, -1.5 * Math.min(0, way.dot(n))); // turned back off it
    const floor = how === 'world' && n.y > 0.5 ? at.y + 0.02 : at.y - 1.1, shot = how === 'shot';
    for (let i = 0; i < PIECES && this.pieces.length < MOST - 24; i++) {
      const size = i < 2 ? 0.5 + 0.12 * Math.random() : 0.18 + 0.2 * Math.random();
      this.pieces.push({
        p: at.clone().addScaledVector(n, 0.05), size, floor: floor + size * 0.04, knocks: 0, left: 1.1 + 0.7 * Math.random(), angle: 6 * Math.random(), spin: 8 + 14 * Math.random(),
        v: off.clone().multiplyScalar(shot ? 0.45 : 0.16 + 0.2 * Math.random()).add(_v.set(Math.random() - 0.5, 0.35 + 0.75 * Math.random(), Math.random() - 0.5).multiplyScalar(shot ? 3.4 : 2.6)),
        turn: new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize(),
      });
    }
    const on = dustOf(struck?.material ?? 'gravel');
    if (this.page) {
      const { effects } = this.page;
      _c.set(on.colour).lerp(PALE, how === 'world' ? 0.35 : 1);
      // Torn wisps of dust: a few large ones that hang a moment, small ones shot out of them; all go on a little the way the stone
      // went. (Round puffs were pale discs, like lamps.) One that hits you: its cloud hangs an arm further on, to be seen at all.
      const close = at.distanceTo(this.eye) < 1.3;
      const from = close ? _w.copy(off).setLength(1).add(at) : at;
      for (let i = 0; i < 11; i++) {
        const heart = i < 3;
        _u.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
        _v.copy(from).addScaledVector(_u, heart ? 0.14 : 0.06);
        _u.multiplyScalar(heart ? 0.35 : 0.9 + 2.4 * Math.random()).addScaledVector(n, heart ? 0.4 : 0.3 + 0.9 * Math.random()).addScaledVector(off, shot ? 0.18 : 0.05);
        _d.copy(_c).multiplyScalar(0.85 + 0.3 * Math.random());
        effects.drift(_v, _u, _d, _c, heart
          ? { life: 0.9 + 0.6 * Math.random(), size0: 0.2, size1: 0.75 + 0.5 * Math.random(), alpha: 0.42, cell: PARTICLE.wisp, drag: 2.6, gravity: -0.04, spin: Math.random() - 0.5, ground: undefined }
          : { life: 0.35 + 0.5 * Math.random(), size0: 0.08, size1: 0.26 + 0.4 * Math.random(), alpha: close ? 0.25 : 0.5, cell: PARTICLE.wisp, drag: 4.2, gravity: 0.3, spin: 3 * Math.random() - 1.5, ground: undefined });
      }
      if (on.earth) _c.set('#4a3d28');
      for (let i = 0; i < 14; i++) {
        _u.set(Math.random() - 0.5, Math.random() - 0.3, Math.random() - 0.5).multiplyScalar(4.2).addScaledVector(n, 1 + 1.6 * Math.random());
        effects.drift(at, _u, i % 3 ? GREY : _c, i % 3 ? GREY : _c, { life: 0.5 + 0.4 * Math.random(), size0: 0.014 + 0.014 * Math.random(), size1: 0.012, alpha: 1, cell: PARTICLE.chip, drag: 0.5, gravity: 9.8, spin: 30 * Math.random() - 15, ground: undefined });
      }
    }
    cracks(at, how === 'player' || how === 'zombie' || on.earth, shot);
    this.page?.onEnd(at, how, struck);
  }
}
