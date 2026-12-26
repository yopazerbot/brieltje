import * as THREE from 'three';
import type { SpiritData, SpiritTrunk, SpiritView } from '../../shared/brookSpirit.mjs';
import { actLength, rootLines, runTo } from '../../shared/brookSpirit.mjs';
import type { Fray } from './spiritFray';
import { PARTICLE, particleSheet } from './sprites';
import { waterLevel } from './water';

/**
 * The Brook Spirit's fight drawn in the world (world/spiritFight.ts drives it): its tells, its pools, the lights among
 * the trees, what flies off and what falls down, thin mist over the brook. No rules here: what to draw comes from the
 * spirit's view (shared/brookSpirit.mjs spiritView alone, readSpirit together) and from what the fight says happened.
 *
 * Each attack has a shape and a motion of its own on the ground (world/spiritFray.ts), so it reads without its colour:
 * - The club: a narrow lane of cracking earth out from it. Step aside.
 * - The clod: a round patch, a shadow in it that draws together as the clod comes. Walk out of it.
 * - The roots: lanes that crack open, then roots breaking out along them. Step between them, or behind a trunk.
 * - The wave: the brook's water drawn out over a widening strip, then the wave. Out of it, or behind a trunk.
 * - The charge: a wide lane that ends at the trunk that will stop it.
 * - The rain: its lights come down out of the trees onto a round patch of cold fire.
 * - Coming up elsewhere: the ground heaving where it will be.
 *
 * Cheap on purpose: one instanced draw each for the small lights, the dust and mist, the bits, the roots and the clods;
 * the marks on the ground only while they show. What only the fight needs (the fray) loads with its model.
 */

const MOTE_VERT = /* glsl */ `
attribute vec4 iPos;
attribute vec4 iCol;
varying vec2 vUv;
varying vec4 vCol;
void main() {
  vUv = position.xy * 2.0;
  vCol = iCol;
  vec4 mv = modelViewMatrix * vec4(iPos.xyz, 1.0);
  // Right at the eye a mote would fill the screen: it fades out there.
  vCol.a *= smoothstep(0.5, 2.2, -mv.z);
  mv.xy += position.xy * iPos.w;
  gl_Position = projectionMatrix * mv;
}`;
const MOTE_FRAG = /* glsl */ `
varying vec2 vUv;
varying vec4 vCol;
void main() {
  float r2 = dot(vUv, vUv);
  if (r2 > 1.0) discard;
  float a = 1.0 - r2;
  a *= a;
  gl_FragColor = vec4(vCol.rgb * (vCol.a * a), 1.0);
}`;

/** Soft round glows facing the camera, all in one instanced additive draw. */
export class Motes {
  readonly mesh: THREE.Mesh;
  private readonly geo = new THREE.InstancedBufferGeometry();
  private readonly pos: THREE.InstancedBufferAttribute;
  private readonly col: THREE.InstancedBufferAttribute;
  count = 0;

  constructor(readonly capacity: number) {
    const quad = new THREE.PlaneGeometry(1, 1);
    this.geo.index = quad.index;
    this.geo.setAttribute('position', quad.getAttribute('position'));
    this.pos = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.col = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute('iPos', this.pos);
    this.geo.setAttribute('iCol', this.col);
    this.geo.instanceCount = 0;
    const mat = new THREE.ShaderMaterial({ vertexShader: MOTE_VERT, fragmentShader: MOTE_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    this.mesh = new THREE.Mesh(this.geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 6;
    quiet(this.mesh);
  }

  begin(): void {
    this.count = 0;
  }

  /** One mote at (x, y, z), `size` m across, colour (r, g, b) times `a`. */
  put(x: number, y: number, z: number, size: number, r: number, g: number, b: number, a: number): void {
    if (this.count >= this.capacity || a <= 0.002 || size <= 0) return;
    const i = this.count++ * 4;
    const p = this.pos.array as Float32Array;
    const c = this.col.array as Float32Array;
    p[i] = x;
    p[i + 1] = y;
    p[i + 2] = z;
    p[i + 3] = size;
    c[i] = r;
    c[i + 1] = g;
    c[i + 2] = b;
    c[i + 3] = Math.min(a, 8);
  }

  end(): void {
    this.geo.instanceCount = this.count;
    for (const a of [this.pos, this.col]) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, this.count * 4);
      a.needsUpdate = true;
    }
    this.mesh.visible = this.count > 0;
  }

  dispose(): void {
    this.geo.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}

const PUFF_VERT = /* glsl */ `
attribute vec4 iPos;
attribute vec4 iCol;
attribute vec2 iRot;
varying vec2 vUv;
varying vec4 vCol;
void main() {
  vCol = iCol;
  vec4 mv = modelViewMatrix * vec4(iPos.xyz, 1.0);
  vCol.a *= smoothstep(0.6, 2.6, -mv.z);
  float cs = cos(iRot.x);
  float sn = sin(iRot.x);
  vec2 c = position.xy * iPos.w;
  mv.xy += vec2(cs * c.x - sn * c.y, sn * c.x + cs * c.y);
  gl_Position = projectionMatrix * mv;
  vec2 cell = vec2(mod(iRot.y, 2.0), 1.0 - floor(iRot.y / 2.0));
  vUv = (position.xy + 0.5 + cell) * 0.5;
}`;
const PUFF_FRAG = /* glsl */ `
uniform sampler2D map;
varying vec2 vUv;
varying vec4 vCol;
void main() {
  vec4 t = texture2D(map, vUv);
  gl_FragColor = vec4(vCol.rgb * (0.55 + 0.45 * t.rgb), t.a * vCol.a);
}`;

/** Soft puffs and wisps of mist from the game's own sprite sheet (world/sprites.ts), one instanced draw, blended as mist. */
class Puffs {
  readonly mesh: THREE.Mesh;
  private readonly geo = new THREE.InstancedBufferGeometry();
  private readonly pos: THREE.InstancedBufferAttribute;
  private readonly col: THREE.InstancedBufferAttribute;
  private readonly rot: THREE.InstancedBufferAttribute;
  private n = 0;

  constructor(private readonly capacity: number) {
    const quad = new THREE.PlaneGeometry(1, 1);
    this.geo.index = quad.index;
    this.geo.setAttribute('position', quad.getAttribute('position'));
    this.pos = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.col = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.rot = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 2), 2).setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute('iPos', this.pos);
    this.geo.setAttribute('iCol', this.col);
    this.geo.setAttribute('iRot', this.rot);
    this.geo.instanceCount = 0;
    const mat = new THREE.ShaderMaterial({ vertexShader: PUFF_VERT, fragmentShader: PUFF_FRAG, uniforms: { map: { value: particleSheet() } }, transparent: true, depthWrite: false });
    this.mesh = new THREE.Mesh(this.geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
    quiet(this.mesh);
  }

  begin(): void {
    this.n = 0;
  }

  /** A puff at (x, y, z), `size` m across, turned `rot`, sheet cell `cell`, colour `c` times `glow` (over 1 glows), opacity `a`. */
  put(x: number, y: number, z: number, size: number, rot: number, cell: number, c: [number, number, number], glow: number, a: number): void {
    if (this.n >= this.capacity || a <= 0.004) return;
    const i = this.n++;
    (this.pos.array as Float32Array).set([x, y, z, size], i * 4);
    (this.col.array as Float32Array).set([c[0] * glow, c[1] * glow, c[2] * glow, Math.min(a, 1)], i * 4);
    (this.rot.array as Float32Array).set([rot, cell], i * 2);
  }

  end(): void {
    this.geo.instanceCount = this.n;
    for (const a of [this.pos, this.col, this.rot]) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, this.n * a.itemSize);
      a.needsUpdate = true;
    }
    this.mesh.visible = this.n > 0;
  }

  dispose(): void {
    this.geo.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}

/** Never in a shot's way, never a ray's work: the fight's hit boxes are its own (world/spiritFight.ts). */
function quiet(o: THREE.Object3D): void {
  o.userData.ignoreRay = true;
  o.raycast = () => {};
}

/** A small tiling noise of soft blobs (value noise, two octaves; 8-bit, linear filtered: fine on every chip). */
function noiseTexture(): THREE.DataTexture {
  const n = 64;
  const data = new Uint8Array(n * n);
  const octave = (cells: number, seed: number, x: number, y: number) => {
    const g = (i: number, j: number) => hash(((i + cells) % cells) * 131.7 + ((j + cells) % cells) * 17.3 + seed);
    const fx = (x / n) * cells;
    const fy = (y / n) * cells;
    const i = Math.floor(fx);
    const j = Math.floor(fy);
    const sx = (fx - i) * (fx - i) * (3 - 2 * (fx - i));
    const sy = (fy - j) * (fy - j) * (3 - 2 * (fy - j));
    const a = g(i, j) + (g(i + 1, j) - g(i, j)) * sx;
    const b = g(i, j + 1) + (g(i + 1, j + 1) - g(i, j + 1)) * sx;
    return a + (b - a) * sy;
  };
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) data[y * n + x] = Math.round((octave(8, 1.3, x, y) * 0.65 + octave(16, 7.1, x, y) * 0.35) * 255);
  const tex = new THREE.DataTexture(data, n, n, THREE.RedFormat, THREE.UnsignedByteType);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/** A number from 0 to 1, the same for the same `n`. */
export function hash(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

const PATCH_VERT = /* glsl */ `
varying vec2 vUv;
varying vec3 vC;
void main() {
  vUv = uv * 2.0 - 1.0;
  vC = instanceColor;
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
}`;
const PATCH_FRAG = /* glsl */ `
varying vec2 vUv;
varying vec3 vC;
void main() {
  float r = dot(vUv * vec2(1.0, 0.7), vUv * vec2(1.0, 0.7));
  float a = max(0.0, 1.0 - r);
  gl_FragColor = vec4(vC * a * a, 1.0);
}`;

/** The lights' colour: the spirit's cold green-white (world/brookSpirit.ts COLD), as a light (linear). */
const LIT = new THREE.Color('#c9ffe2');

/** m: the rod a light hangs on (world/spiritFray.ts nest has it too) */
const TOP = 1.3;
const UP = new THREE.Vector3(0, 1, 0);

/** m: how high a lit light's beam rises (over the grove's crowns) */
const BEAM = 24;
/**
 * A lit light's beam: a soft upright shaft from the light up through the crowns, always turned to the eye round its
 * own upright axis, a slow pulse of light running up it. One instanced additive draw for all eight.
 */
const BEAM_VERT = /* glsl */ `
uniform float uHigh;
uniform float uWide;
varying vec2 vUv;
varying vec3 vC;
varying float vSeed;
void main() {
  vec3 base = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  vec3 toEye = cameraPosition - base;
  vec3 side = normalize(vec3(toEye.z, 0.0, -toEye.x) + vec3(1e-4, 0.0, 0.0));
  float h = position.y;
  float w = mix(0.28, 1.1, h) * uWide;
  vec3 p = base + side * position.x * w + vec3(0.0, h * uHigh, 0.0);
  vUv = vec2(position.x * 2.0, h);
  vC = instanceColor;
  vSeed = fract(base.x * 0.37 + base.z * 0.11);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;
const BEAM_FRAG = /* glsl */ `
uniform float uTime;
uniform float uHigh;
varying vec2 vUv;
varying vec3 vC;
varying float vSeed;
void main() {
  float x = vUv.x;
  float across = pow(max(0.0, 1.0 - x * x), 3.0) * 0.55 + exp(-x * x * 30.0) * 0.6;
  float h = vUv.y;
  float up = smoothstep(0.0, 0.03, h) * pow(max(1.0 - h, 0.0), 1.3);
  // A slow pulse running up it, each light's at its own moment.
  float f = fract(uTime * 0.35 + vSeed);
  float pulse = exp(-pow((h - f * 1.1) * uHigh / 2.2, 2.0));
  gl_FragColor = vec4(vC * across * up * (0.55 + 1.3 * pulse), 1.0);
}`;

/**
 * The lights among the trees: balls of willow twigs hanging on a rod from a dead bough, 1 m from their trunk, a will-o'-the-wisp in each.
 * Out: a dark ball of twigs, as any old nest. Lit: glowing through the gaps and the bloom, gently swinging, with a soft
 * patch of light on their trunk (a glow on a quad, not a real light). Four instanced draws for all eight.
 */
class Lanterns {
  readonly group = new THREE.Group();
  private readonly orbs: THREE.InstancedMesh;
  /** The twigs and the rod they hang on (weave) */
  private readonly nests: THREE.InstancedMesh;
  private readonly patches: THREE.InstancedMesh;
  /** Each lit light's beam up through the crowns: findable from anywhere in the grove, by day too */
  private readonly beams: THREE.InstancedMesh;
  private readonly beamU = { uTime: { value: 0 }, uHigh: { value: BEAM }, uWide: { value: 1 } };
  /** Where each hangs now (swinging), for the halo and the hit box */
  readonly at: THREE.Vector3[];
  /** Which way its trunk is: the bough it hangs on comes from there */
  private readonly toTree: THREE.Quaternion[];
  /** 0 out to 1 lit, eased */
  private glow: number[];
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private v = new THREE.Vector3();
  private c = new THREE.Color();
  private sc = new THREE.Vector3();

  constructor(private readonly spots: { x: number; y: number; z: number }[], private readonly trees: [number, number, number][]) {
    const n = spots.length;
    this.at = spots.map((s) => new THREE.Vector3(s.x, s.y, s.z));
    this.glow = spots.map(() => 0);
    this.toTree = spots.map((s, i) => new THREE.Quaternion().setFromAxisAngle(UP, Math.atan2(trees[i][0] - s.x, trees[i][1] - s.z)));
    this.orbs = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.115, 1), new THREE.MeshBasicMaterial(), n);
    this.nests = new THREE.InstancedMesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ color: '#4a3a28', roughness: 0.82 }), n);
    this.patches = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.7, 1.7), new THREE.ShaderMaterial({ vertexShader: PATCH_VERT, fragmentShader: PATCH_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }), n);
    this.beams = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(1, 1, 1, 6).translate(0, 0.5, 0),
      new THREE.ShaderMaterial({ uniforms: this.beamU, vertexShader: BEAM_VERT, fragmentShader: BEAM_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }),
      n,
    );
    this.beams.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.beams.renderOrder = 5;
    for (const o of [this.orbs, this.nests, this.patches, this.beams]) {
      o.frustumCulled = false;
      quiet(o);
    }
    this.orbs.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.patches.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
    // The patches lie on the trunks' sides facing their lights.
    spots.forEach((s, i) => {
      const [tx, tz] = this.trees[i];
      const dx = s.x - tx;
      const dz = s.z - tz;
      const d = Math.hypot(dx, dz) || 1;
      this.q.setFromAxisAngle(this.v.set(0, 1, 0), Math.atan2(dx, dz));
      this.m.compose(this.v.set(tx + (dx / d) * 0.37, s.y - 0.2, tz + (dz / d) * 0.37), this.q, new THREE.Vector3(1, 1, 1));
      this.patches.setMatrixAt(i, this.m);
    });
    this.group.add(this.nests, this.orbs, this.patches, this.beams);
  }

  /** The twigs, made with what only the fight needs (its middle at 0, the rod up to TOP). */
  weave(nest: THREE.BufferGeometry): void {
    this.nests.geometry.dispose();
    this.nests.geometry = nest;
  }

  /** Each frame: `mask` bit i lit; `time` s; `low`: the Low preset or a phone (a thinner beam, no patch on the trunk). */
  update(dt: number, mask: number, time: number, day: number, low = false): void {
    this.beamU.uWide.value = low ? 0.6 : 1;
    const one = new THREE.Vector3(1, 1, 1);
    this.spots.forEach((s, i) => {
      const lit = (mask >> i) & 1;
      this.glow[i] += (lit - this.glow[i]) * (1 - Math.exp(-dt * (lit ? 4 : 9)));
      const g = this.glow[i];
      // A gentle swing about the thread's top, livelier when lit.
      const sw = 0.03 + 0.07 * g;
      const ax = Math.sin(time * 1.3 + i * 1.9) * sw;
      const az = Math.sin(time * 0.9 + i * 2.7) * sw;
      const top = TOP;
      const x = s.x + Math.sin(ax) * top;
      const z = s.z + Math.sin(az) * top;
      const y = s.y + top - Math.cos(ax) * Math.cos(az) * top;
      this.at[i].set(x, y, z);
      this.q.setFromUnitVectors(UP, this.v.set(s.x - x, s.y + top - y, s.z - z).normalize()).multiply(this.toTree[i]);
      this.m.compose(this.v.set(x, y, z), this.q, one);
      this.nests.setMatrixAt(i, this.m);
      this.q.identity();
      // Lit, the light swells till it fills its twigs (its hit box is larger still: shared/brookSpirit.json light.r).
      this.m.compose(this.v.set(x, y, z), this.q, this.sc.setScalar(1 + 0.3 * g));
      this.orbs.setMatrixAt(i, this.m);
      this.m.compose(this.v.set(x, y + 0.1, z), this.q, one);
      this.beams.setMatrixAt(i, this.m);
      // Out: nothing in it. Lit: bright through the bloom, breathing a little.
      const pulse = 1 + 0.15 * Math.sin(time * 2.4 + i);
      const b = g * (3.2 + 4.5 * day) * pulse;
      this.c.setRGB(0.002 + LIT.r * b, 0.002 + LIT.g * b, 0.002 + LIT.b * b);
      this.orbs.setColorAt(i, this.c);
      const p = g * (0.22 + 0.25 * (1 - day)) * pulse;
      this.c.setRGB(LIT.r * p, LIT.g * p, LIT.b * p);
      this.patches.setColorAt(i, this.c);
      // The beam: stronger by day (additive light washes out in the sun), soft at night (the bloom does the rest).
      const bb = g * (0.18 + 0.6 * day);
      this.c.setRGB(LIT.r * bb, LIT.g * bb, LIT.b * bb);
      this.beams.setColorAt(i, this.c);
    });
    this.beamU.uTime.value = time;
    this.beams.instanceMatrix.needsUpdate = true;
    this.beams.instanceColor!.needsUpdate = true;
    this.orbs.instanceMatrix.needsUpdate = true;
    this.nests.instanceMatrix.needsUpdate = true;
    this.orbs.instanceColor!.needsUpdate = true;
    this.patches.instanceColor!.needsUpdate = true;
    this.beams.visible = this.glow.some((g) => g > 0.01);
    this.patches.visible = this.beams.visible && !low;
  }

  glowOf(i: number): number {
    return this.glow[i] ?? 0;
  }

  dispose(): void {
    for (const o of [this.orbs, this.nests, this.patches, this.beams]) {
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
      o.dispose();
    }
  }
}

/** A burst of motes from a point: a light shot out, the shell bursting, a hit's glint, a bolt landing. */
interface Burst {
  x: number;
  y: number;
  z: number;
  t0: number;
  /** s it lasts */
  dur: number;
  n: number;
  /** m/s outward */
  speed: number;
  size: number;
  color: [number, number, number];
  /** 1: out in all directions; 0: flat, along the ground; -1: drifting upwards */
  shape: number;
  seed: number;
}

/** A mark that stays a moment once what it warned of has landed. */
interface After {
  kind: 'lane' | 'water' | 'disc';
  x: number;
  z: number;
  ux: number;
  uz: number;
  len: number;
  half: (u: number) => number;
  t0: number;
  dur: number;
}

/** Where a clod will land: from its tell's start until it does. */
interface Fall {
  x: number;
  z: number;
  t0: number;
  t1: number;
}

/** What it does now and where (world/spiritFight.ts fills it in). */
export interface FxPose {
  /** Where its light hangs, and which way it faces */
  heart: THREE.Vector3;
  fx: number;
  fz: number;
  /** What it holds while it throws: where, and how much of it is torn loose (0: nothing) */
  hold: THREE.Vector3;
  held: number;
  /** Its light's colour now (linear): cold, and amber as it gets angry */
  tint: THREE.Color;
}

type XZ = { x: number; z: number };

/** Dust off the wood's floor (linear), and s it hangs. */
const EARTH: [number, number, number] = [0.2, 0.15, 0.105];
const SNOW: [number, number, number] = [0.8, 0.84, 0.9];
const SPRAY: [number, number, number] = [0.34, 0.36, 0.36];
const MIST: [number, number, number] = [0.62, 0.68, 0.7];
const DUST_S = 1.6;
const GREEN: [number, number, number] = [0.45, 1.0, 0.62];
const COLD: [number, number, number] = [LIT.r, LIT.g, LIT.b];
/** The same, now: what flies out of it has its light's colour of the moment. */
const HUE: [number, number, number] = [LIT.r, LIT.g, LIT.b];
const flat = (half: number) => () => half;

/** Everything above, for one spirit. Times in s on the caller's clock. */
export class SpiritFx {
  readonly group = new THREE.Group();
  readonly lanterns: Lanterns;
  /** The ground marks, bits, roots, clods and the wave: made with its model (prepare) */
  fray: Fray | null = null;
  private readonly motes: Motes;
  private readonly puffs: Puffs;
  private readonly noise = noiseTexture();
  private bursts: Burst[] = [];
  private falls: Fall[] = [];
  private afters: After[] = [];
  private dusts: { x: number; y: number; z: number; t0: number; k: number; c: [number, number, number]; seed: number }[] = [];
  private brook: { x: number; y: number; z: number }[] = [];
  private seed = 1;
  private lastHeave = 0;
  low = false;
  /** The launcher lying at its foot (alone and together): motes rising from its ring */
  drop: { x: number; y: number; z: number } | null = null;
  /** A clod came down, roots broke out, the wave runs by: its sound and its shake (world/spiritFight.ts) */
  onLand: (at: THREE.Vector3) => void = () => {};

  constructor(private readonly d: SpiritData, lights: { x: number; y: number; z: number }[], private readonly ground: (x: number, z: number) => number, private readonly trunks: SpiritTrunk[]) {
    this.motes = new Motes(700);
    this.puffs = new Puffs(220);
    this.lanterns = new Lanterns(lights, d.lights.map((l) => l.tree));
    this.group.add(this.puffs.mesh, this.lanterns.group, this.motes.mesh);
  }

  /** What only the fight needs, made once its model is there (and again when Low goes on or off). */
  prepare(make: typeof Fray, low: boolean): void {
    if (this.fray) {
      this.group.remove(this.fray.group);
      this.fray.dispose();
    }
    const f = (this.fray = new make(this.noise, this.ground, low, this.d.attacks.roots.speed, this.d.attacks.wave.speed));
    this.group.add(f.group);
    this.lanterns.weave(make.nest(low));
    f.clods.onLand = (at) => this.landed(at);
    f.clods.onTrail = (at) => Math.random() < 0.35 && f.bits.fling('earth', 1, at.x, at.y, at.z, 0.35, 1, 0, -1, 0, 0.7, 0.7);
    f.roots.onOut = (x, y, z, big) => {
      f.bits.fling('earth', low ? 2 : 5, x, y + 0.1, z, 0.25, 3.6 * big, 0, 1, 0, 0.45);
      if (Math.random() < 0.5) f.bits.fling('leaf', low ? 1 : 3, x, y + 0.1, z, 0.4, 2.6, 0, 1, 0, 0.6);
      if (Math.random() < 0.4) this.dust({ x, y, z }, 0.35, this.now);
    };
    f.wave.onFront = (x, y, z, high) => {
      // Spray off its lip, drops more than mist, and what it carries along.
      f.bits.fling('drop', low ? 1 : 4, x, y + high * 0.9, z, 0.3, 3.4, 0, 1, 0, 0.75, 0.6 + 0.7 * Math.random());
      if (Math.random() < 0.12) f.bits.fling('leaf', 1, x, y + high * 0.8, z, 0.3, 2.5, 0, 1, 0, 0.7);
      if (Math.random() < 0.3) {
        this.dusts.push({ x, y: y + high * 0.5, z, t0: this.now, k: 0.16 + 0.12 * high, c: SPRAY, seed: this.seed++ });
        if (this.dusts.length > 26) this.dusts.shift();
      }
    };
    // Where the brook runs through its grove: thin mist hangs there and nowhere else.
    this.brook = [];
    const g = this.d.grove;
    for (let i = 0; i < 400 && this.brook.length < 14; i++) {
      const a = i * 2.399963;
      const r = Math.sqrt((i + 0.5) / 400) * (g.r + 4);
      const [x, z] = [g.x + Math.cos(a) * r, g.z + Math.sin(a) * r];
      const y = waterLevel(x, z);
      if (y !== null && this.brook.every((b) => Math.hypot(b.x - x, b.z - z) > 3)) this.brook.push({ x, y, z });
    }
  }
  private now = 0;

  // ---- What happened.

  private stay(kind: After['kind'], x: number, z: number, ux: number, uz: number, len: number, half: (u: number) => number, dur: number, time: number): void {
    this.afters.push({ kind, x, z, ux, uz, len, half, t0: time, dur });
    if (this.afters.length > 6) this.afters.shift();
  }

  /** The club came down along the lane from `from` to `to`. */
  slam(from: XZ, to: XZ, time: number): void {
    const [ux, uz, len] = line(from, to);
    this.stay('lane', from.x, from.z, ux, uz, len, flat(this.d.attacks.slam.half), 2.4, time);
    const f = this.fray;
    for (let u = 2.2; u < len; u += 1.5) {
      const [x, z] = [from.x + ux * u, from.z + uz * u];
      const y = this.ground(x, z);
      f?.bits.fling('earth', this.low ? 2 : 7, x, y + 0.1, z, 0.6, 5.2 * (1 - 0.06 * u), ux * 0.5, 1, uz * 0.5, 0.35, 1.2);
      f?.bits.fling('leaf', this.low ? 1 : 4, x, y + 0.1, z, 0.8, 3.6, 0, 1, 0, 0.6);
      this.dust({ x, y, z }, 0.9 - 0.05 * u, time);
    }
  }

  /** A clod left its hand at `from` and comes down at `to` after `ms`. */
  thrown(from: THREE.Vector3, to: { x: number; y: number; z: number }, ms: number, time: number): void {
    const t1 = time + Math.max(0.1, ms / 1000);
    this.fray?.clods.fly(from, to, time, t1);
    const fall = this.falls.find((r) => Math.hypot(r.x - to.x, r.z - to.z) < 0.3 && r.t1 > time - 0.2);
    if (fall) fall.t1 = t1;
    else this.falls.push({ x: to.x, z: to.z, t0: time, t1 });
  }

  private landed(at: THREE.Vector3): void {
    const y = this.ground(at.x, at.z);
    const R = this.d.attacks.throw.radius;
    const f = this.fray!;
    this.stay('disc', at.x, at.z, 1, 0, R, flat(R), 2.6, this.now);
    f.bits.fling('earth', this.low ? 12 : 46, at.x, y + 0.2, at.z, 0.7, 7, 0, 1, 0, 0.55, 1.5);
    f.bits.fling('leaf', this.low ? 4 : 16, at.x, y + 0.2, at.z, 1.3, 4.5, 0, 1, 0, 0.7);
    f.bits.fling('twig', this.low ? 2 : 7, at.x, y + 0.3, at.z, 0.6, 5.5, 0, 1, 0, 0.6);
    for (let i = 0; i < 3; i++) this.dust({ x: at.x + (Math.random() - 0.5) * 1.8, y, z: at.z + (Math.random() - 0.5) * 1.8 }, 1.15, this.now);
    this.onLand(at);
  }

  /** Roots break out along each line from `from`. */
  roots(from: XZ, to: [number, number][], time: number): void {
    for (const [x, z] of to) {
      const [ux, uz, len] = line(from, { x, z });
      this.fray?.roots.run(from.x, from.z, ux, uz, len, time);
      this.stay('lane', from.x, from.z, ux, uz, len, flat(this.d.attacks.roots.half), 2.6, time);
    }
  }

  /** The wave runs out of the brook. */
  wave(from: XZ, to: XZ, time: number): void {
    const [ux, uz, len] = line(from, to);
    this.fray?.wave.start(from.x, from.z, ux, uz, len, this.wide, time);
    this.stay('water', from.x, from.z, ux, uz, len, this.wide, 7, time);
  }
  private wide = (u: number): number => {
    const a = this.d.attacks.wave;
    return Math.min(a.half, a.half * 0.4 + a.grow * u);
  };

  /** It ran into the trunk at (x, z), coming along (ux, uz): bark off it, twigs and leaves (snow) down out of its crown. */
  crash(x: number, z: number, ux: number, uz: number, snow: number, time: number): void {
    const y = this.ground(x, z);
    const b = this.fray?.bits;
    const few = this.low ? 0.3 : 1;
    b?.fling('bark', 26 * few, x - ux * 0.5, y + 2.2, z - uz * 0.5, 0.7, 5, -ux, 0.5, -uz, 0.6, 1.5);
    b?.fling('pale', 16 * few, x - ux * 0.5, y + 2.2, z - uz * 0.5, 0.5, 6, -ux, 0.6, -uz, 0.6, 1.5);
    b?.fling('leaf', 30 * few, x, y + 7.5, z, 3.2, 1.2, 0, -0.4, 0, 0.8, 1.3);
    b?.fling('twig', 20 * few, x, y + 7, z, 2.6, 1.6, 0, -0.6, 0, 0.6, 1.6);
    for (let i = 0; i < (snow > 0.05 ? 8 : 3); i++) {
      const [px, pz] = [x + (Math.random() - 0.5) * 3.4, z + (Math.random() - 0.5) * 3.4];
      if (snow > 0.05) this.dusts.push({ x: px, y: y + 1 + Math.random() * 4.5, z: pz, t0: time + Math.random() * 0.8, k: 1.2, c: SNOW, seed: this.seed++ });
      else this.dust({ x: px, y, z: pz }, 1.1, time);
    }
  }

  /** A shot into its bark at `at`, from (dx, dz): chips back the way it came (`k` 1; an arm that gives way much more). */
  chips(at: THREE.Vector3, dx: number, dz: number, k: number, time: number): void {
    const b = this.fray?.bits;
    const few = this.low ? 0.5 : 1;
    b?.fling('bark', Math.max(1, 3 * k * few), at.x, at.y, at.z, 0.1 * k, 3.4, dx, 0.5, dz, 0.5, 0.75 + 0.12 * k);
    b?.fling('pale', Math.max(1, 2 * k * few), at.x, at.y, at.z, 0.08 * k, 4.2, dx, 0.6, dz, 0.5, 0.65 + 0.12 * k);
    this.dusts.push({ x: at.x, y: at.y - 0.15, z: at.z, t0: time, k: 0.16 + 0.07 * k, c: EARTH, seed: this.seed++ });
    if (this.dusts.length > 26) this.dusts.shift();
  }

  burst(at: { x: number; y: number; z: number }, kind: 'light' | 'shell' | 'glint' | 'cap' | 'apart', time: number): void {
    const B: Record<typeof kind, Omit<Burst, 'x' | 'y' | 'z' | 't0' | 'seed'>> = {
      light: { dur: 0.9, n: 30, speed: 3.2, size: 0.2, color: HUE, shape: 1 },
      shell: { dur: 1.4, n: 60, speed: 5, size: 0.22, color: HUE, shape: 1 },
      glint: { dur: 0.3, n: 7, speed: 2.5, size: 0.12, color: HUE, shape: 1 },
      cap: { dur: 0.8, n: 16, speed: 2, size: 0.16, color: HUE, shape: 0 },
      apart: { dur: 4.6, n: 120, speed: 1.5, size: 0.24, color: HUE, shape: -1 },
    };
    const b = B[kind];
    this.bursts.push({ ...b, n: this.low ? Math.ceil(b.n * 0.55) : b.n, x: at.x, y: at.y, z: at.z, t0: time, seed: this.seed++ });
    if (this.bursts.length > 24) this.bursts.shift();
  }

  /** Earth and leaf dust thrown up where its weight comes down (`k` 0..1). */
  dust(at: { x: number; y: number; z: number }, k: number, time: number): void {
    this.dusts.push({ x: at.x, y: at.y, z: at.z, t0: time, k, c: EARTH, seed: this.seed++ });
    if (this.dusts.length > 26) this.dusts.shift();
  }

  /** Nothing in flight or bursting (a reset, a new runner). */
  clear(): void {
    this.bursts = [];
    this.falls = [];
    this.dusts = [];
    this.afters = [];
    this.fray?.clear();
  }

  // ---- Each frame.

  /**
   * `v`: the spirit's view (null: none to draw), `now` its clock in ms, `time` the same in s; `near`: you are close
   * enough to see the grove; `day` 0 night to 1 sun.
   */
  update(dt: number, v: SpiritView | null, now: number, time: number, pose: FxPose, near: boolean, day: number, eye: THREE.Vector3): void {
    this.now = time;
    const m = this.motes;
    m.begin();
    this.puffs.begin();
    const k = 0.8 + 0.9 * day; // additive light washes out in the sun: brighter by day
    const few = this.low ? 0.5 : 1;
    const d = this.d;
    const awake = !!v && (v.mode === 'fight' || v.mode === 'mend');
    this.lanterns.update(dt, v ? v.lights : 0, time, day, this.low);
    const drop = this.drop;
    if (drop && near) {
      // The launcher's ring: a slow column of motes over it, seen from across the grove.
      for (let i = 0; i < 14; i++) {
        const f = (time * 0.45 + hash(i * 3.9)) % 1;
        const a = hash(i * 7.3) * Math.PI * 2 + time * 0.6;
        m.put(drop.x + Math.cos(a) * 0.62, drop.y + 0.1 + f * 2.2, drop.z + Math.sin(a) * 0.62, 0.12, COLD[0], COLD[1], COLD[2], 1.2 * Math.sin(f * Math.PI) * k);
      }
      m.put(drop.x, drop.y + 0.15, drop.z, 1.4, COLD[0], COLD[1], COLD[2], 0.3 * k);
    }
    HUE.splice(0, 3, pose.tint.r, pose.tint.g, pose.tint.b);
    const f = this.fray;
    f?.bits.update(dt, eye);
    if (!v || !near) {
      f?.hide();
      m.end();
      this.puffs.end();
      return;
    }
    const left = Math.max(0, (v.ms - (now - v.at)) / 1000);
    const len = actLength(d, v) || 1;
    const p = Math.min(1, Math.max(0, (len - left) / len));
    const act = awake ? v.act : '';
    if (f) {
      f.marks.begin(time, 0.7 + 1.1 * day);
      f.marks.tint.splice(0, 3, HUE[0], HUE[1], HUE[2]);
      this.tells(v, act, p, len, left, time, k, few);
      if (act === 'throw') {
        f.clods.held.copy(pose.hold);
        f.clods.holding = pose.held;
      } else f.clods.holding = 0;
      f.update(time);
      f.marks.end();
    }
    this.mist(time, awake ? 1 : 0.4, day, few);

    // Its light where it can be hit: small lights drift out of the split and up. They show the way in without a ring.
    const mending = v.mode === 'mend' && act !== 'sink' && act !== 'under' && act !== 'rise';
    const open = v.lights === 0 && ((v.mode === 'fight' && (act === 'open' || act === 'stun')) || mending);
    if (open) {
      const h = pose.heart;
      for (let i = 0; i < (mending ? 7 : 15) * few; i++) {
        const q = (time * (0.22 + 0.14 * hash(i * 4.7)) + hash(i * 3.1)) % 1;
        const side = (hash(i * 6.7) - 0.5) * (0.35 + 1.3 * q) + 0.14 * Math.sin(time * 2.3 + i * 2);
        const out = 0.35 + 1.7 * q * (0.5 + 0.5 * hash(i * 9.1));
        const up = (hash(i * 2.3) - 0.45) * 0.9 + 1.5 * q * q + 0.1 * Math.sin(time * 3.1 + i);
        const blink = 0.6 + 0.4 * Math.sin(time * 5 + i * 1.7);
        m.put(h.x + pose.fx * out + pose.fz * side, h.y + up, h.z + pose.fz * out - pose.fx * side, 0.09 + 0.05 * day, HUE[0], HUE[1], HUE[2], 1.7 * Math.sin(q * Math.PI) * blink * k);
      }
      m.put(h.x + pose.fx * 0.5, h.y, h.z + pose.fz * 0.5, 1.7, HUE[0], HUE[1], HUE[2], 0.22 * k);
    }
    // Mending: drops of the brook drawn up into it.
    if (mending) {
      const h = pose.heart;
      const gy = this.ground(v.x, v.z);
      for (let i = 0; i < 14 * few; i++) {
        const q = (time * 0.5 + hash(i * 7.7)) % 1;
        const a = hash(i * 2.9) * Math.PI * 2 + q;
        const r = 1.5 * (1 - q) + 0.2;
        m.put(v.x + Math.cos(a) * r, gy + q * (h.y - gy), v.z + Math.sin(a) * r, 0.1, 0.5, 0.75, 1.0, 0.9 * Math.sin(q * Math.PI) * k);
      }
    }
    // The lights' halos: findable from across the grove.
    this.lanterns.at.forEach((at, i) => {
      const g = this.lanterns.glowOf(i);
      if (g < 0.01) return;
      const pulse = 1 + 0.12 * Math.sin(time * 2.4 + i);
      m.put(at.x, at.y, at.z, (1.3 + 0.5 * day) * pulse, HUE[0], HUE[1], HUE[2], g * (0.55 + 0.4 * (1 - day)) * k);
      for (let j = 0; j < 3; j++) {
        const a = time * 1.1 + j * 2.1 + i;
        m.put(at.x + Math.cos(a) * 0.4, at.y + Math.sin(a * 1.7) * 0.3, at.z + Math.sin(a) * 0.4, 0.12, HUE[0], HUE[1], HUE[2], g * 1.3 * k);
      }
    });
    this.drawBursts(time, k);
    this.drawDust(time, day);
    m.end();
    this.puffs.end();
  }

  /** What it winds up for, drawn where it will land; and what has landed, fading. */
  private tells(v: SpiritView, act: string, p: number, len: number, left: number, time: number, k: number, few: number): void {
    const a = this.d.attacks;
    const marks = this.fray!.marks;
    const [ux, uz] = line({ x: v.x, z: v.z }, { x: v.tx, z: v.tz });
    if (act === 'slam') marks.lane('lane', v.x, v.z, ux, uz, a.slam.length, flat(a.slam.half), p);
    else if (act === 'roots') {
      for (const l of rootLines(this.d, v.phase, v.x, v.z, ux, uz, this.trunks)) marks.lane('lane', v.x, v.z, l.ux, l.uz, l.len, flat(a.roots.half), p);
    } else if (act === 'charge') marks.lane('lane', v.x, v.z, ux, uz, runTo(v.x, v.z, ux, uz, a.charge.length, a.charge.body, this.trunks).len + 1, flat(a.charge.half), p);
    else if (act === 'run') {
      if (this.running === null) this.running = { x: v.x, z: v.z, to: Math.hypot(v.tx - v.x, v.tz - v.z) + 1 };
      const r = this.running;
      marks.lane('lane', r.x, r.z, ux, uz, r.to, flat(a.charge.half), 1);
    } else if (act === 'wave') marks.lane('water', v.x, v.z, ux, uz, a.wave.length, this.wide, 0.75 * p, 0.85);
    else if (act === 'throw') {
      const fall = this.falls.find((r) => Math.hypot(r.x - v.tx, r.z - v.tz) < 0.3 && r.t1 > time - 0.2);
      if (!fall) this.falls.push({ x: v.tx, z: v.tz, t0: time - (len - left), t1: time + left + Math.hypot(v.tx - v.x, v.tz - v.z) / a.throw.speed + a.throw.extra });
    } else if (act === 'rain') {
      marks.disc('fire', v.tx, v.tz, a.pools.radius, p, 0.25 + 0.5 * p, GREEN);
      this.rain(v, p, time, k);
    } else if (act === 'rise' || act === 'sink') {
      marks.disc('disc', v.x, v.z, 1.9, act === 'rise' ? p : 1 - p);
      if (time > this.lastHeave + 0.09 || time < this.lastHeave) {
        this.lastHeave = time;
        const [x, z] = [v.x + (Math.random() - 0.5) * 2.2, v.z + (Math.random() - 0.5) * 2.2];
        const y = this.ground(x, z);
        const w = act === 'rise' ? 0.3 + 0.7 * p : 1 - 0.7 * p;
        this.fray!.bits.fling('earth', Math.ceil(5 * few * w), x, y + 0.1, z, 0.4, 4.2 * w, 0, 1, 0, 0.45, 1.1);
        this.fray!.bits.fling('leaf', Math.ceil(2 * few * w), x, y + 0.1, z, 0.6, 3 * w, 0, 1, 0, 0.6);
        this.dust({ x, y, z }, 0.7 * w, time);
      }
    }
    if (act !== 'run' && this.running) {
      const r = this.running;
      this.stay('lane', r.x, r.z, ...line({ x: r.x, z: r.z }, { x: v.x, z: v.z }).slice(0, 2) as [number, number], r.to, flat(a.charge.half), 1.6, time);
      this.running = null;
    }
    this.falls = this.falls.filter((r) => time < r.t1 + 0.05);
    for (const r of this.falls) marks.disc('disc', r.x, r.z, a.throw.radius, Math.min(1, Math.max(0, (time - r.t0) / Math.max(0.1, r.t1 - r.t0))));
    for (const pool of v.pools) this.pool(pool.x, pool.z, pool.ms / 1000 - Math.max(0, time - v.at / 1000), time, k, few);
    this.afters = this.afters.filter((q) => time - q.t0 < q.dur && time >= q.t0 - 0.1);
    for (const q of this.afters) {
      const alpha = (1 - (time - q.t0) / q.dur) ** 0.7;
      if (q.kind === 'disc') marks.disc('disc', q.x, q.z, q.len, 0.6, alpha);
      else marks.lane(q.kind, q.x, q.z, q.ux, q.uz, q.len, q.half, 1, alpha);
    }
  }
  /** The lane it runs along now: from where, how far */
  private running: { x: number; z: number; to: number } | null = null;

  /** Its lights leave the trees and come down where the fire will lie. */
  private rain(v: SpiritView, p: number, time: number, k: number): void {
    const y = this.ground(v.tx, v.tz);
    const R = this.d.attacks.pools.radius;
    this.lanterns.at.forEach((at, i) => {
      const q = Math.min(1, Math.max(0, (p - 0.12 - 0.05 * i) / (0.86 - 0.05 * i)));
      if (q <= 0) return;
      const a = i * 2.4;
      const r = R * 0.7 * Math.sqrt(hash(i * 3.3));
      const [tx, tz] = [v.tx + Math.cos(a) * r, v.tz + Math.sin(a) * r];
      for (let j = 0; j < 5; j++) {
        const s = Math.max(0, q - j * 0.022);
        const e = s * s * (3 - 2 * s);
        const swirl = 0.7 * Math.sin(s * Math.PI) * Math.sin(time * 3 + i);
        m2(this.motes, at.x + (tx - at.x) * e + swirl, at.y + (y + 0.3 - at.y) * s + Math.sin(s * Math.PI) * 2.6, at.z + (tz - at.z) * e + swirl, j ? 0.2 - 0.03 * j : 0.42, j ? GREEN : COLD, (j ? 1.1 - 0.2 * j : 2.4) * k);
      }
    });
  }

  /** Cold fire lying on the ground, small flames going up from it. */
  private pool(x: number, z: number, left: number, time: number, k: number, few: number): void {
    if (left <= 0) return;
    const a = this.d.attacks.pools;
    const on = Math.min(1, (a.last - left) / 0.4 + 0.3) * Math.min(1, left / 0.6);
    const y = this.ground(x, z);
    this.fray!.marks.disc('fire', x, z, a.radius, 1, on, GREEN);
    for (let i = 0; i < 26 * few; i++) {
      const b = hash(i * 4.9 + x) * Math.PI * 2;
      const r = Math.sqrt(hash(i * 2.1 + z)) * a.radius * 0.95;
      const f = (time * (0.5 + 0.4 * hash(i)) + hash(i * 8.3)) % 1;
      const sway = 0.12 * Math.sin(time * 4 + i * 2);
      m2(this.motes, x + Math.cos(b) * r + sway, y + 0.08 + f * 1.25, z + Math.sin(b) * r - sway, 0.26 * (1 - 0.7 * f), GREEN, 1.0 * (1 - f) * on * k);
    }
  }

  /** Thin, torn mist over the brook: it leaves the water nowhere. */
  private mist(time: number, k: number, day: number, few: number): void {
    const lit = 0.14 + 0.75 * day;
    this.brook.forEach((b, i) => {
      if (few < 1 && i % 2) return;
      const s = hash(i * 5.1);
      const f = (time * (0.025 + 0.02 * s) + s) % 1;
      const drift = (f - 0.5) * 3.4;
      const a = s * 6.28;
      this.puffs.put(b.x + Math.cos(a) * drift, b.y + 0.22 + 0.35 * f, b.z + Math.sin(a) * drift, 1.5 + 1.5 * f, a + time * 0.03, PARTICLE.wisp, MIST, lit, 0.20 * Math.sin(f * Math.PI) * k);
    });
  }

  private drawDust(time: number, day: number): void {
    this.dusts = this.dusts.filter((d) => time - d.t0 < DUST_S);
    const lit = 0.12 + 0.88 * day;
    for (const d of this.dusts) {
      if (time < d.t0) continue;
      const f = (time - d.t0) / DUST_S;
      const n = Math.ceil((this.low ? 3 : 7) * (0.3 + 0.7 * d.k));
      const out = 1 - (1 - f) ** 3; // out fast, then hanging
      for (let i = 0; i < n; i++) {
        const a = hash(d.seed * 3.7 + i * 2.1) * Math.PI * 2;
        const r = (0.3 + 1.5 * hash(i * 5.3 + d.seed)) * d.k * out;
        const y = d.y + 0.15 + (0.25 + 0.9 * hash(i * 7.9 + d.seed)) * d.k * out;
        this.puffs.put(d.x + Math.cos(a) * r, y, d.z + Math.sin(a) * r, (0.5 + 1.3 * out) * (0.25 + 0.8 * d.k), a + f, PARTICLE.puff, d.c, lit, 0.42 * (1 - f) ** 1.5 * (0.5 + 0.5 * d.k));
      }
    }
  }

  private drawBursts(time: number, k: number): void {
    this.bursts = this.bursts.filter((b) => time - b.t0 < b.dur);
    for (const b of this.bursts) {
      const t = time - b.t0;
      const f = t / b.dur;
      for (let i = 0; i < b.n; i++) {
        const a = hash(b.seed * 13.1 + i * 1.3) * Math.PI * 2;
        const e = b.shape === 0 ? 0.15 * hash(i * 2.2 + b.seed) : b.shape < 0 ? 0.3 + 0.7 * hash(i * 2.2 + b.seed) : hash(i * 2.2 + b.seed) * 2 - 1;
        const sp = b.speed * (0.5 + 0.5 * hash(i * 4.9 + b.seed));
        // Going up they leave one by one, turning round the stem.
        const late = b.shape < 0 ? hash(i * 6.1 + b.seed) * 1.8 : 0;
        const age = t - late;
        if (age < 0) continue;
        const r = b.shape < 0 ? 0.5 + 0.25 * age : sp * t * (1 - 0.35 * f);
        const h = Math.sqrt(Math.max(0, 1 - e * e));
        const turn = b.shape < 0 ? a + age * 1.6 : a;
        const x = b.x + Math.cos(turn) * (b.shape < 0 ? r : h * r);
        const z = b.z + Math.sin(turn) * (b.shape < 0 ? r : h * r);
        const y = b.y + (b.shape < 0 ? sp * age * (1 + 0.5 * age) - 1.2 * hash(i * 8.8) : e * r);
        m2(this.motes, x, y, z, b.size * (1 - 0.4 * f), b.color, 1.6 * (1 - f) * k);
      }
      if (t < 0.15 && b.shape >= 0) m2(this.motes, b.x, b.y, b.z, b.size * 8, b.color, 2.5 * (1 - t / 0.15) * k);
    }
  }

  dispose(): void {
    this.motes.dispose();
    this.puffs.dispose();
    this.fray?.dispose();
    this.lanterns.dispose();
    this.noise.dispose();
  }
}

/** The direction and the length from one spot to another. */
function line(a: XZ, b: XZ): [number, number, number] {
  const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
  return [(b.x - a.x) / l, (b.z - a.z) / l, l];
}

function m2(m: Motes, x: number, y: number, z: number, size: number, c: [number, number, number], a: number): void {
  m.put(x, y, z, size, c[0], c[1], c[2], a);
}
