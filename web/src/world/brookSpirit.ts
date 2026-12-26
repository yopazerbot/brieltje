import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { gpuName, guessFromName } from '../graphics';
import { daylight } from './daylight';
import { BALL_FRAMES, MistPool, WISP_FRAMES } from './spiritMist';
import { Gait, Sway, reachBend, type Foot, type LimbPose } from './spiritLimbs';
import { SpiritRoots } from './spiritRoots';
import { ARMS, LIP_OPEN, LIP_SHUT, bodyMaterial, casterDepth, heartMaterial, leafMaterial, spiritHalf, spiritMaps, spiritUniforms, useMaps, type SpiritMaps } from './spiritSkin';
import { PARTICLE, particleSheet } from './sprites';

/**
 * The brook spirit's look: a floating creature of mist for the woods by the brook (working name, in code only).
 * Our own design, a spirit of the brook valley in November, close to the will-o'-the-wisps of the marsh tales:
 * a boss: a knot of drowned roots about 4 m across with a lantern-like heart inside, wet roots hanging off it and
 * broken branches on its back (world/spiritRoots.ts), a mantle of dark mist behind it that pours down to the ground,
 * and seven thick tendrils of 6 to 8 m: it stands and walks on five of them, the two in front feel about and strike
 * (world/spiritLimbs.ts). Fallen leaves and drops of brook water spiral round it. Its middle is about 3.8 m above the
 * ground, so players look up at it.
 *
 * Only how it is drawn and moves: no rules, no health, no attacks. The rules drive a few inputs:
 * - `group`: where it floats (the middle of the body) and which way it faces (rotation.y; its front is +z).
 * - `open` 0..1: how far the mist and the dark core open over the heart (the heart is what a player aims at).
 * - `shield` 0..1: the ring of leaves and drops closed into a storm round it.
 * - `anger` 0..1: its cold green-white light turns amber; it moves faster.
 * - `tell`: the attack it winds up for, where, and how long until it lands, or null. The blow is timed on it: wound up
 *   and held, down in the last BLOW seconds so it lands as the damage does, a moment there, dragged back. Each of the
 *   three has a shape of its own: a sweep both arms high and hooked, a bolt both folded round the heart, a pool both
 *   pushed into the ground.
 * - `asleep`, `down` (brought down), `under` (in the ground), `roar()`: low over the water with its arms round it;
 *   sprawled; sinking away; reared up with its arms flung wide.
 * - `floor`, `clear`: where its feet may stand. `onThud`: its weight came down somewhere (dust, sound, a shake).
 * - `fade` 0..1: coming apart from the tips inward, its edges glowing, into mist and rising lights.
 * - `ground`: the ground's height under it, for a soft dark patch there (null: none).
 * - `hurt(strength, at?)`: a sharp flinch that ripples out along the tendrils; `at`, where it was hit, flares the
 *   storm there while it shields itself.
 * open, shield and anger ease towards what they are set to (a few tenths of a second), so the rules may set them as
 * 0 or 1; fade is shown as it is set (the rules animate it).
 *
 * How it is drawn (cheapest where it covers the most pixels):
 * - The body rides on springs (hits, blows and footfalls push it), so it rocks, sags and settles; its foot tips stay
 *   where they stand in the world. Its shadow on Medium and up is the far model, drawn into the sun's map only.
 * - The model (tools/brook_spirit.py, public/models/brook-spirit.glb) with its maps (world/spiritSkin.ts): a
 *   sculpt baked onto a game model, near (about 48 000 triangles) and far (about 4 000). The tendrils are modelled
 *   straight; the vertex shader bends each along a curve of a few numbers a frame (an arch, a curl at the tip, two
 *   waves running out from the root, the follow-through of its motion, a reach, a flinch), so they need no bones (as
 *   some big games drive tentacles as effects tied to the creature's state). The core's opening closes in its vertex
 *   shader. Lit as the world is (sun, sky, reflections, fog), wet, glowing where it glows.
 * - The mist (world/spiritMist.ts): soft sprites cut from a flipbook of a real volume of mist rendered in Blender
 *   (tools/brook_spirit_mist.py), lit from six ways by the scene's sun and sky and by the heart, blended between
 *   frames, sorted back to front, one draw: dark dense lobes at the heart of the cloud, lighter torn ones round them,
 *   long wisps hanging between the tendrils that trail behind as it moves, and a veil in front of the heart that
 *   parts when it opens (40 over the body on Medium and up, 16 on Low). The solid parts take a haze of the cloud they
 *   lie in, so they go softly into it. Seen from any side the mist lies behind the
 *   body, hardly any between it and the eye. In its shell on Low (and phones) also a single dark ball with moving bumps.
 * - Open, the lobes in front of the heart roll aside like a curtain, the gap's rim lit by it, and the lantern swells
 *   and burns through its own halo (by day most); on Medium and up soft rays stream out of the gap (sprites in the
 *   glow's draw). The cloud is shaded by where each lobe lies towards the sun: a lit side and a near-black one.
 * - Light: drifting will-o'-the-wisp lights and a halo round the heart in a second, additive draw; the heart, the
 *   nodes under the tendrils and the hollow behind the opening glow (the game's bloom picks them up, Medium and up;
 *   every value stays far under the half floats' 65504). One small point light on Medium and up on a graphics card
 *   (spiritLightFits), none on Low; put in the scene once at the start with prepareSpiritLight, so the creature
 *   appearing never makes three compile the materials again.
 * - The leaves (oak, beech, birch, alder) and drops: two instanced meshes. Shielding, they race round in bands with
 *   the torn mist, the drops drawn out into streaks, over a faint uneven skin that flares where it is hit.
 * - A soft dark patch on the ground under it.
 * Draw calls: 11 on Medium and up (three of them for its shadow and its roots), 8 on Low; one or two more while it
 * shields itself.
 */

export type SpiritLook = 'low' | 'high';

/** One tendril's frame as tools/brook_spirit.py modelled it (glTF axes, m): straight from its root along `dir`. */
interface Arm {
  root: THREE.Vector3;
  dir: THREE.Vector3;
  up: THREE.Vector3;
  side: THREE.Vector3;
  length: number;
  radius: number;
}

interface Parts {
  heart: THREE.BufferGeometry;
  core: THREE.BufferGeometry;
  tendrils: THREE.BufferGeometry;
}

export interface BrookSpiritModel {
  near: Parts;
  far: Parts;
  arms: Arm[];
  /** One curled leaf card and a drawn-out drop, for the ring. */
  leaf: THREE.BufferGeometry;
  drop: THREE.BufferGeometry;
  /** The maps it was loaded with (full size, or half on phones and tablets). */
  maps: SpiritMaps;
  renderer?: THREE.WebGLRenderer;
}

/** Within this distance from the core's middle (m), along the line of sight, no mist sprite is drawn. */
const CORE_CLEAR = 1.9;
/** The ring of leaves and drops: radius (m), and the shell's. */
const RING = 3.6;
const SHELL = 3.3;
/** Beyond this (m) the far model is drawn. */
const FAR = { low: 24, high: 45 };
/** The heart's middle in the body (tools/brook_spirit.py HZ). */
const HEART_Z = 0.18;
/** How much bigger the knot of roots is drawn than modelled, and how far forward in its opening the heart sits (m). */
const BULK = 1.7;
const HEART_OUT = 0.42;
/** The arms it walks on (the two others, in front, strike). */
const LEGS = [2, 3, 6, 4, 5] as const;
/** s before its blow lands that the arms come down. */
const BLOW = 0.16;
/** How far out a sweep's arms come down (m), and how far from its lane's middle each lies. */
const SLAM = { out: 8.4, side: 0.5 };
/** How fast the flipbook plays (frames a second at a sprite's own rate 1). */
const MIST_FPS = 5;

/** The light inside it: cold green-white, and amber when angered (linear). */
const COLD = new THREE.Color('#c9ffe2');
const AMBER = new THREE.Color('#ffa63a');
/** The mist's own darkness: near black at the heart of the cloud, charcoal lobes, blue-grey torn edges (albedo). */
const MIST_CORE = new THREE.Color(0.03, 0.032, 0.036);
const MIST_DENSE = new THREE.Color(0.038, 0.04, 0.044);
const MIST_THIN = new THREE.Color(0.085, 0.09, 0.098);
const MIST_LOW = new THREE.Color('#1d2328');
/** The rays of the open heart through the gap in its mist (Medium and up), and how far they reach (m). */
const RAYS = 9;
const RAY_LEN = 2.6;
/** How much thicker its tendrils are drawn than modelled (near, and at 30 m and beyond): their silhouette carries. */
const THICK = { near: 1.22, far: 1.55 };

/**
 * Whether its point light suits this graphics chip: a graphics card, not an integrated chip, where it costs about
 * 0.6 ms a frame (it lights every lit pixel on the screen). For the constructor's `withLight`.
 */
export function spiritLightFits(renderer: THREE.WebGLRenderer): boolean {
  const q = guessFromName(gpuName(renderer));
  return q === 'high' || q === 'ultra';
}

let lamp: THREE.PointLight | null = null;

/**
 * Its point light, made once and put in the scene with no strength: call at the game's start (where spiritLightFits
 * says it suits the chip). Three compiles every lit material again whenever the scene's number of lights changes; with
 * this light in the scene from the start, making, showing or hiding the creature changes nothing there. The creature
 * then moves it to its heart and lights it each frame, and turns it off when it fades out or is disposed of. Without
 * it, a creature with `withLight` brings a light of its own (and that recompile when it appears).
 */
export function prepareSpiritLight(scene: THREE.Scene): THREE.PointLight {
  if (!lamp) {
    lamp = new THREE.PointLight(COLD, 0, 20, 2);
    lamp.name = 'brook-spirit-light';
    lamp.userData.ignoreRay = true;
  }
  if (lamp.parent !== scene) scene.add(lamp);
  return lamp;
}

/** That light, where it is in the scene (a blast borrows it while the creature is away, world/blastLight.ts). */
export const spiritLamp = (): THREE.PointLight | null => (lamp?.parent ? lamp : null);

let job: Promise<BrookSpiritModel | null> | null = null;

/**
 * The model and its maps, fetched once; null if the model can't be. With `renderer`, the maps come as KTX2 where the
 * browser can transcode them (they stay compressed on the graphics chip), otherwise as WebP.
 */
export function loadBrookSpirit(url = '/models/brook-spirit.glb', renderer?: THREE.WebGLRenderer): Promise<BrookSpiritModel | null> {
  return (job ??= new GLTFLoader().loadAsync(url).then(
    async (gltf) => {
      gltf.scene.updateMatrixWorld(true);
      const take = (name: string, role: 'heart' | 'core' | 'tendrils' | 'other'): THREE.BufferGeometry => {
        const o = gltf.scene.getObjectByName(name) as THREE.Mesh;
        const g = o.geometry.clone().applyMatrix4(o.matrixWorld);
        // Our own names for the extra numbers on the corners: (t, arm) on the tendrils, (inside, 0) on the core.
        const uv1 = g.getAttribute('uv1');
        if (role === 'tendrils') g.setAttribute('aArm', uv1);
        else if (role === 'core') g.setAttribute('aInside', uv1);
        if (uv1) g.deleteAttribute('uv1');
        if (role !== 'other') g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), role === 'tendrils' ? 11 : 2.2);
        return g;
      };
      const src = gltf.scene.getObjectByName('Tendrils')!;
      const arms = (JSON.parse(String(src.userData.arms)) as { root: number[]; dir: number[]; up: number[]; side: number[]; length: number; radius: number }[]).map((a) => ({
        root: new THREE.Vector3().fromArray(a.root),
        dir: new THREE.Vector3().fromArray(a.dir),
        up: new THREE.Vector3().fromArray(a.up),
        side: new THREE.Vector3().fromArray(a.side),
        length: a.length,
        radius: a.radius,
      }));
      const maps = spiritMaps(spiritHalf, renderer);
      await maps.ready;
      return {
        near: { heart: take('Heart', 'heart'), core: take('Core', 'core'), tendrils: take('Tendrils', 'tendrils') },
        far: { heart: take('HeartFar', 'heart'), core: take('CoreFar', 'core'), tendrils: take('TendrilsFar', 'tendrils') },
        arms,
        leaf: take('Leaf', 'other'),
        drop: take('Drop', 'other'),
        maps,
        renderer,
      };
    },
    () => null,
  ));
}

// ---------------------------------------------------------------------------------------------- the glow's sprites

/** Camera-facing sprites from the effects sheet (the lights round it); slid off the core along their line of sight. */
const SPRITE_VERTEX = /* glsl */ `
attribute vec3 iPos;
attribute vec4 iSize;
attribute vec4 iColor;
uniform vec4 uCore;
varying vec2 vUv;
varying vec4 vColor;
#include <fog_pars_vertex>
void main() {
  vec4 mv = modelViewMatrix * vec4(iPos, 1.0);
  vec4 cc = modelViewMatrix * vec4(uCore.xyz, 1.0);
  float d = -mv.z;
  float dc = -cc.z;
  float k = 1.0;
  if (abs(d - dc) < uCore.w && d > 0.05) {
    float nd = d < dc ? max(dc - uCore.w, 0.06) : dc + uCore.w;
    k = nd / d;
    mv.xyz *= k;
  }
  float cs = cos(iSize.z);
  float sn = sin(iSize.z);
  vec2 c = position.xy * iSize.xy * k;
  mv.xy += vec2(cs * c.x - sn * c.y, sn * c.x + cs * c.y);
  gl_Position = projectionMatrix * mv;
  vec2 cell = vec2(mod(iSize.w, 2.0), 1.0 - floor(iSize.w / 2.0));
  vUv = (position.xy + 0.5 + cell) * 0.5;
  vColor = iColor;
  vec4 mvPosition = mv;
  #include <fog_vertex>
}`;

const SPRITE_FRAGMENT = /* glsl */ `
uniform sampler2D map;
varying vec2 vUv;
varying vec4 vColor;
#include <fog_pars_fragment>
void main() {
  vec4 t = texture2D(map, vUv);
  vec3 col = vColor.rgb * t.rgb;
  float a = vColor.a * t.a;
  #ifdef USE_FOG
    #ifdef FOG_EXP2
      float fogF = 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
    #else
      float fogF = smoothstep(fogNear, fogFar, vFogDepth);
    #endif
    col *= 1.0 - fogF;
  #endif
  gl_FragColor = vec4(col * a, 1.0);
}`;

/**
 * The shell: a storm more than a skin. Streaks of water race round it in bands, the next band the other way,
 * densest round the middle; the skin itself only shows faintly and unevenly, moving; where it is hit it flares.
 */
const SHELL_VERTEX = /* glsl */ `
varying vec3 vN;
varying vec3 vV;
varying vec3 vP;
#include <fog_pars_vertex>
void main() {
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  vN = normalize(normalMatrix * normal);
  vV = normalize(-mvPosition.xyz);
  vP = position;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const SHELL_FRAGMENT = /* glsl */ `
uniform vec3 uLight;
uniform float uShield;
uniform float uTime;
uniform vec4 uHit;
varying vec3 vN;
varying vec3 vV;
varying vec3 vP;
#include <fog_pars_fragment>
void main() {
  vec3 d = normalize(vP);
  float lat = asin(clamp(d.y, -1.0, 1.0));
  float lon = atan(d.z, d.x);
  float f = 1.0 - abs(dot(normalize(vN), vV));
  // Two sheets of thin streaks racing round the opposite ways, one or the other by latitude (no hard band edge),
  // each streak broken along its length; only round the middle.
  float wave = sin(lat * 7.0 + sin(lon * 2.0 + uTime * 0.5));
  float lane = sin(lat * 40.0 + wave * 2.0);
  float east = pow(0.5 + 0.5 * sin(lon * 7.0 + uTime * 2.6 + lat * 5.0), 16.0);
  float west = pow(0.5 + 0.5 * sin(lon * 6.0 - uTime * 2.2 - lat * 4.0 + 1.7), 16.0);
  float streak = mix(east, west, 0.5 + 0.5 * wave) * smoothstep(0.2, 0.9, lane);
  float middle = 1.0 - smoothstep(0.2, 1.1, abs(lat));
  float uneven = 0.5 + 0.5 * sin(d.x * 6.0 + uTime * 1.3) * sin(d.y * 7.0 - uTime * 0.9) * sin(d.z * 5.0 + uTime * 1.1);
  // A hit: a bright spot and a ring running out from it.
  float near = 1.0 - dot(d, uHit.xyz);
  float hit = uHit.w * (exp(-near * 40.0) + 0.5 * exp(-pow((near - (1.5 - uHit.w) * 0.2) * 25.0, 2.0)));
  float a = 0.22 * pow(f, 3.0) * uneven * uneven + streak * middle * (0.35 + 0.4 * f) + hit * 2.5;
  vec3 c = uLight * uShield * a;
  #ifdef USE_FOG
    #ifdef FOG_EXP2
      c *= exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
    #else
      c *= 1.0 - smoothstep(fogNear, fogFar, vFogDepth);
    #endif
  #endif
  gl_FragColor = vec4(c, 1.0);
}`;

/** The soft dark patch on the ground under it, so it sits in the wood: darkest under its middle, no edge. */
const PATCH_VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const PATCH_FRAGMENT = /* glsl */ `
uniform float uDark;
uniform float uTime;
varying vec2 vUv;
void main() {
  vec2 q = vUv * 2.0 - 1.0;
  float r = length(q) * (1.0 + 0.06 * sin(atan(q.y, q.x) * 5.0 + uTime * 0.4));
  float a = uDark * pow(1.0 - smoothstep(0.0, 1.0, r), 1.6);
  gl_FragColor = vec4(0.0, 0.0, 0.0, a);
}`;

/** Low's body: one dark shell with slow moving bumps, see-through at its edge and over the heart when open. */
const VEIL_VERTEX = /* glsl */ `
uniform float uTime;
varying vec3 vN;
varying vec3 vV;
varying vec3 vO;
#include <fog_pars_vertex>
void main() {
  vec3 p = position;
  float bump = sin(p.x * 3.0 + uTime * 0.6) * sin(p.y * 2.6 - uTime * 0.5) * sin(p.z * 2.9 + uTime * 0.4);
  float bump2 = sin(p.x * 5.3 - uTime * 0.9) * sin(p.z * 4.7 + p.y * 3.1 + uTime * 0.7);
  p += normal * (bump * 0.3 + bump2 * 0.12);
  vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
  vN = normalize(normalMatrix * normal);
  vV = normalize(-mvPosition.xyz);
  vO = normal;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const VEIL_FRAGMENT = /* glsl */ `
uniform vec3 uMist;
uniform vec3 uLight;
uniform float uOpen;
uniform float uAlpha;
varying vec3 vN;
varying vec3 vV;
varying vec3 vO;
#include <fog_pars_fragment>
void main() {
  float f = abs(dot(normalize(vN), vV));
  float front = smoothstep(0.55, 0.9, vO.z);
  // Dense to near its edge (a thin shell read as smoke on Low), lit from above, dark beneath.
  float a = uAlpha * smoothstep(0.0, 0.45, f) * (1.0 - uOpen * front);
  vec3 c = uMist * (0.45 + 0.9 * max(vO.y, 0.0)) + uLight * front * (0.04 + 0.12 * uOpen);
  #ifdef USE_FOG
    #ifdef FOG_EXP2
      c = mix(c, fogColor, 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth));
    #else
      c = mix(c, fogColor, smoothstep(fogNear, fogFar, vFogDepth));
    #endif
  #endif
  gl_FragColor = vec4(c, a);
}`;

// ---------------------------------------------------------------------------------------------- the sprites

/** A repeatable random sequence (the same creature every visit). */
function random(seed: number): () => number {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

type Layer = 'dense' | 'wisp' | 'trail' | 'veil' | 'mote' | 'halo';

interface Sprite {
  layer: Layer;
  /** Where on its orbit it starts, and the axis it rolls round (the mist turning over). */
  dir: THREE.Vector3;
  axis: THREE.Vector3;
  speed: number;
  radius: number;
  size: number;
  /** Taller than wide (wisps hanging down) */
  stretch: number;
  alpha: number;
  cell: number;
  rot: number;
  spin: number;
  seed: number;
  /** Its own place in the flipbook's loop and how fast it plays it. */
  frame: number;
  rate: number;
  /** Where it is in the world now: it follows its place at `follow` per second, so the mist trails as it moves. */
  at: THREE.Vector3;
  follow: number;
  placed: boolean;
}

/** The lights round it: additive sprites of the game's effects sheet. */
class GlowPool {
  readonly mesh: THREE.Mesh;
  private geo = new THREE.InstancedBufferGeometry();
  private iPos: THREE.InstancedBufferAttribute;
  private iSize: THREE.InstancedBufferAttribute;
  private iColor: THREE.InstancedBufferAttribute;
  count = 0;

  constructor(capacity: number, map: THREE.Texture, shared: { uCore: { value: THREE.Vector4 } }) {
    const quad = new THREE.PlaneGeometry(1, 1);
    this.geo.index = quad.index;
    this.geo.setAttribute('position', quad.getAttribute('position'));
    const attr = (n: number) => new THREE.InstancedBufferAttribute(new Float32Array(capacity * n), n).setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute('iPos', (this.iPos = attr(3)));
    this.geo.setAttribute('iSize', (this.iSize = attr(4)));
    this.geo.setAttribute('iColor', (this.iColor = attr(4)));
    this.geo.instanceCount = 0;
    const material = new THREE.ShaderMaterial({
      uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), map: { value: map }, uCore: shared.uCore },
      vertexShader: SPRITE_VERTEX,
      fragmentShader: SPRITE_FRAGMENT,
      transparent: true,
      depthWrite: false,
      fog: true,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneFactor,
      blendEquation: THREE.AddEquation,
    });
    this.mesh = new THREE.Mesh(this.geo, material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
    this.mesh.raycast = () => {};
    this.mesh.userData.ignoreRay = true;
  }

  begin(): void {
    this.count = 0;
  }

  put(p: THREE.Vector3, sx: number, sy: number, rot: number, cell: number, c: THREE.Color, a: number): void {
    const i = this.count++;
    this.iPos.setXYZ(i, p.x, p.y, p.z);
    this.iSize.setXYZW(i, sx, sy, rot, cell);
    this.iColor.setXYZW(i, c.r, c.g, c.b, a);
  }

  end(): void {
    for (const a of [this.iPos, this.iSize, this.iColor]) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, this.count * a.itemSize);
      a.needsUpdate = true;
    }
    this.geo.instanceCount = this.count;
  }

  dispose(): void {
    this.geo.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}

/** How many of each, Medium and up / Low. The dense, wisp, trail and veil sprites are the mist (40 at most, 16 on Low). */
const COUNTS = {
  high: { dense: 18, wisp: 12, trail: 6, veil: 4, mote: 14, leaves: 160, drops: 70 },
  low: { dense: 7, wisp: 5, trail: 2, veil: 2, mote: 6, leaves: 50, drops: 24 },
};

// ---------------------------------------------------------------------------------------------- the creature

/** One tendril's bend this frame: the shader's uBendA, uBendB and uArmX. */
interface Bend {
  a0: number;
  a1: number;
  curl: number;
  wa: number;
  b0: number;
  b1: number;
  wb: number;
  phase: number;
  stretch: number;
  thick: number;
  /** A flinch's ripple: where along the arm its kink is (0 root .. 1 tip) and how strong. */
  rippleAt: number;
  ripple: number;
  /** Follow-through: springs (value, speed) for the sideways lag of turning and the drag of moving. */
  lag: number;
  lagV: number;
  dragU: number;
  dragUV: number;
  dragS: number;
  dragSV: number;
}

/**
 * Each tendril's arch at rest (radians): its turn up at the root (negative is up), how far it bends down along its
 * length, and its tip's curl under. The two front ones rise highest and reach forward, as if about to strike; the
 * others differ a little each, so the outline is uneven.
 */
const ARCH: [number, number, number][] = [
  [-0.95, 1.3, 1.9],
  [-0.9, 1.25, 2.0],
  [-0.7, 1.9, 2.0],
  [-0.5, 2.1, 1.8],
  [-0.45, 2.2, 2.2],
  [-0.65, 1.8, 1.9],
  [-0.55, 2.0, 1.7],
];

/** s a roar lasts, and s after a blow until its arms are back. */
const ROAR = 1.35;
const BACK = 1.15;

const Z_AXIS = new THREE.Vector3(0, 0, 1);
const LEAF_KINDS = 4;

const ease = (cur: number, target: number, rate: number, dt: number) => cur + (target - cur) * (1 - Math.exp(-rate * dt));
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (x: number, a: number, b: number) => THREE.MathUtils.smoothstep(x, a, b);

/** An attack being wound up for: `left` s of its `len` to go until it lands at `at` (the world). */
export interface SpiritTell {
  kind: 'sweep' | 'bolt' | 'pool';
  at: THREE.Vector3;
  left: number;
  len: number;
}
export type SpiritThud = 'step' | 'slam' | 'dig' | 'fall';

/** A leaf thrown up off the ground (world space), until the ring takes it back. */
interface Flung {
  p: THREE.Vector3;
  v: THREE.Vector3;
  t: number;
}

export class BrookSpirit {
  /** Where it floats: the middle of its body. rotation.y turns it; its front is +z. */
  readonly group = new THREE.Group();
  /** 0..1, see the file's comment. */
  open = 0;
  shield = 0;
  anger = 0;
  fade = 0;
  /** The height of the ground under it in the world, for the soft dark patch there; null for none. */
  ground: number | null = null;

  /** The attack it is winding up for, or null: the arms' whole blow is timed on it (world/spiritFight.ts). */
  tell: SpiritTell | null = null;
  /** Asleep: down over the water, its arms drawn round it. */
  asleep = false;
  /** 0..1: brought down (its shell shot off it, or at its end). */
  down = 0;
  /** 0..1: gone into the ground (sinking away, coming up elsewhere). */
  under = 0;
  /** The ground's height in the world at (x, z), for its feet; without it they stand at `ground`. */
  floor: ((x: number, z: number) => number) | null = null;
  /** Moves a foot's spot out of what stands there (the trees' trunks). */
  clear: ((p: THREE.Vector3) => void) | null = null;
  /** Its weight on the ground: a foot planted, its arms coming down, dug in, or the whole of it fallen. */
  onThud: (kind: SpiritThud, at: THREE.Vector3) => void = () => {};

  /** What is shown now (eased towards the inputs). */
  private shown = { open: 0, shield: 0, anger: 0, reach: 0, sleep: 0, down: 0 };
  /** The attack last wound up for: its kind and spot, how far it is wound up, how far down the blow is, s since it landed (-1: not). */
  private blow = { kind: 'sweep' as SpiritTell['kind'], at: new THREE.Vector3(), left: 0, on: false, landed: false, down: 0, since: -1 };
  private rear = 0;
  private roarT = -1;
  private fallen = false;
  private gait = new Gait(LEGS);
  private sway = new Sway();
  private hurtT = 0;
  private hitT = 0;
  private time = 0;
  private phase = 0;
  private pulse = 0;
  /** The heart's double beat this frame (1 at rest, up to about 1.35 on the beat) */
  private beat = 1;
  /** How far the eye is from it (m), this frame */
  private camDist = 0;
  private look: SpiritLook;
  private far = false;
  private maps: SpiritMaps;

  private body = new THREE.Group();
  private heart: THREE.Mesh;
  private core: THREE.Mesh;
  private tendrils: THREE.Mesh;
  private casters: THREE.Mesh[] = [];
  private roots: SpiritRoots;
  private mist: MistPool;
  private glow: GlowPool;
  private veil: THREE.Mesh;
  private shell: THREE.Mesh;
  private patch: THREE.Mesh;
  private leaves: THREE.InstancedMesh;
  private drops: THREE.InstancedMesh;
  private light: THREE.PointLight | null = null;
  private sprites: Sprite[] = [];
  private order: number[] = [];
  private depth: number[] = [];
  private ring: { u: number; r: number; h: number; tilt: number; spin: THREE.Vector3; size: number; lat: number; lift: number }[] = [];

  private lightColor = new THREE.Color();
  private uniforms = spiritUniforms();
  private shared = {
    uCore: { value: new THREE.Vector4(0, 0, 0, CORE_CLEAR) },
    uHeart: { value: new THREE.Vector3(0, 0, HEART_Z) },
    uInner: { value: new THREE.Color() },
    uHole: { value: new THREE.Vector2() },
    uTime: { value: 0 },
  };
  private heartU = { uHeart: { value: 1 } };
  private shellU = {
    ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
    uLight: this.uniforms.uLight,
    uShield: { value: 0 },
    uTime: this.shared.uTime,
    uHit: { value: new THREE.Vector4(0, 0, 1, 0) },
  };
  private patchU = { uDark: { value: 0 }, uTime: this.shared.uTime };
  private veilU = {
    ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
    uLight: this.uniforms.uLight,
    uMist: { value: new THREE.Color() },
    uOpen: { value: 0 },
    uAlpha: { value: 0.9 },
    uTime: this.shared.uTime,
  };

  /**
   * `withLight`: its point light on Medium and up. It lights every lit pixel on the screen a little (measured about
   * 0.6 ms a frame on this PC's integrated chip, nothing to see on the graphics card); turning it on or off later
   * changes the scene's number of lights, which makes three.js compile every material again, so it is chosen here.
   */
  constructor(private model: BrookSpiritModel, look: SpiritLook = 'high', private withLight = true) {
    this.look = look;
    this.maps = model.maps;
    model.arms.forEach((a, i) => {
      this.uniforms.uFrame.value[i * 4].set(a.root.x, a.root.y, a.root.z, a.length);
      this.uniforms.uFrame.value[i * 4 + 1].set(a.dir.x, a.dir.y, a.dir.z, a.radius);
      this.uniforms.uFrame.value[i * 4 + 2].set(a.up.x, a.up.y, a.up.z, 0);
      this.uniforms.uFrame.value[i * 4 + 3].set(a.side.x, a.side.y, a.side.z, 0);
    });
    this.group.add(this.body);

    // The heart: a lantern with light of its own. The core and the tendrils: lit as the world is, with their maps.
    this.heart = new THREE.Mesh(model.near.heart, heartMaterial(this.uniforms, this.heartU, this.maps.body));
    this.core = new THREE.Mesh(model.near.core, bodyMaterial('core', this.uniforms, this.maps.body));
    this.tendrils = new THREE.Mesh(model.near.tendrils, bodyMaterial('tendrils', this.uniforms, this.maps.tendril));
    // Darker than their maps: their pale undersides, curled up, read as rows of white teeth by day.
    (this.tendrils.material as THREE.MeshStandardMaterial).color.setRGB(0.66, 0.6, 0.5);
    this.core.scale.setScalar(BULK);
    this.heart.position.z = HEART_OUT;
    this.body.add(this.heart, this.core, this.tendrils);
    this.roots = new SpiritRoots(BULK, random(41));
    this.body.add(this.roots.mesh);
    // Its shadow on the wood's floor (Medium and up): the light far model, drawn into the sun's map only.
    const unseen = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
    this.casters = (['core', 'tendrils'] as const).map((part) => {
      const m = new THREE.Mesh(model.far[part], unseen);
      m.customDepthMaterial = casterDepth(part, this.uniforms);
      m.castShadow = true;
      if (part === 'core') m.scale.setScalar(BULK * 0.94);
      this.body.add(m);
      return m;
    });

    // Low's body of mist: a dark shell (drawn before the sprites).
    this.veil = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1, 3).scale(2.0, 1.45, 1.8),
      new THREE.ShaderMaterial({ uniforms: this.veilU, vertexShader: VEIL_VERTEX, fragmentShader: VEIL_FRAGMENT, transparent: true, depthWrite: false, fog: true }),
    );
    this.veil.renderOrder = 1;
    this.body.add(this.veil);

    this.mist = new MistPool(48, this.maps.mist, this.shared);
    this.glow = new GlowPool(16 + RAYS + 8, particleSheet(), this.shared);
    this.group.add(this.mist.mesh, this.glow.mesh);

    // The ring: leaves (oak, beech, birch, alder) and drops of water.
    const rnd = random(23);
    const leafGeo = model.leaf.clone();
    const kinds = new Float32Array(COUNTS.high.leaves);
    for (let i = 0; i < kinds.length; i++) kinds[i] = Math.floor(rnd() * LEAF_KINDS);
    leafGeo.setAttribute('aLeaf', new THREE.InstancedBufferAttribute(kinds, 1));
    this.leaves = new THREE.InstancedMesh(leafGeo, leafMaterial(this.maps.body), COUNTS.high.leaves);
    const shade = new THREE.Color();
    for (let i = 0; i < COUNTS.high.leaves; i++) this.leaves.setColorAt(i, shade.setScalar(0.75 + rnd() * 0.45));
    // Drops: a bead drawn out behind, longer still in the storm.
    this.drops = new THREE.InstancedMesh(model.drop, new THREE.MeshStandardMaterial({ color: '#6f8d9c', roughness: 0.06, metalness: 0.0, emissive: '#000000' }), COUNTS.high.drops);
    for (let i = 0; i < COUNTS.high.leaves + COUNTS.high.drops; i++) {
      // In the shell: a latitude mostly near the middle (the storm's densest band), the next band racing the other way.
      const v = rnd() * 2 - 1;
      this.ring.push({
        u: rnd(), r: RING * (0.94 + rnd() * 0.12), h: rnd(), tilt: (rnd() - 0.5) * 0.18, spin: new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize(),
        size: 0.8 + rnd() * 0.5, lat: Math.sign(v) * Math.abs(v) ** 1.8 * 1.25, lift: 0.94 + rnd() * 0.12,
      });
    }
    for (const m of [this.leaves, this.drops]) m.frustumCulled = false;
    this.group.add(this.leaves, this.drops);
    this.shell = new THREE.Mesh(
      new THREE.IcosahedronGeometry(SHELL, 3),
      new THREE.ShaderMaterial({
        uniforms: this.shellU, vertexShader: SHELL_VERTEX, fragmentShader: SHELL_FRAGMENT, transparent: true, depthWrite: false, fog: true,
        blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation,
      }),
    );
    this.shell.renderOrder = 4;
    this.group.add(this.shell);
    this.patch = new THREE.Mesh(
      new THREE.PlaneGeometry(9, 9).rotateX(-Math.PI / 2),
      new THREE.ShaderMaterial({ uniforms: this.patchU, vertexShader: PATCH_VERTEX, fragmentShader: PATCH_FRAGMENT, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    );
    this.patch.renderOrder = 1;
    this.group.add(this.patch);
    for (const m of [this.heart, this.core, this.tendrils, this.roots.mesh, ...this.casters, this.veil, this.shell, this.patch, this.leaves, this.drops]) m.raycast = () => {};
    this.group.traverse((o) => (o.userData.ignoreRay = true));

    this.makeSprites();
    this.setLook(look);
  }

  private makeSprites(): void {
    const rnd = random(7);
    const v = () => new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize();
    const add = (layer: Layer, n: number, f: (i: number) => Partial<Sprite>) => {
      for (let i = 0; i < n; i++) {
        // Each rolls round its own axis, all near the body's side-to-side axis: the mass turns over, slowly.
        const axis = new THREE.Vector3(1, (rnd() - 0.5) * 0.8, (rnd() - 0.5) * 0.8).normalize();
        if (rnd() < 0.3) axis.negate();
        this.sprites.push({
          layer, dir: v(), axis, speed: 0.12 + rnd() * 0.16, radius: 0.5, size: 1, stretch: 1, alpha: 0.5, cell: PARTICLE.puff,
          rot: rnd() * Math.PI * 2, spin: (rnd() - 0.5) * 0.25, seed: rnd() * 100, frame: rnd() * BALL_FRAMES, rate: 0.6 + rnd() * 0.5,
          at: new THREE.Vector3(), follow: 9, placed: false,
          ...f(i),
        });
      }
    };
    const n = COUNTS.high;
    // Lobes from the dense middle outwards (the first ones darkest), so whatever the low settings keep is the middle.
    // Inner layers turn slowly, outer ones faster, so the cloud has depth and never reads as one flat card.
    // A storm cloud come down among the trees: one dense mass about 5 m across, its lobes 4 to 5.5 m frames.
    add('dense', n.dense, (i) => ({ radius: 0.55 + (i / n.dense) * 1.55, size: 4.0 + rnd() * 1.5, alpha: 0.92 + rnd() * 0.08, follow: 10 - (i / n.dense) * 5, rate: 0.45 + rnd() * 0.3 }));
    add('wisp', n.wisp, () => ({ radius: 2.3 + rnd() * 0.8, size: 2.6 + rnd() * 1.6, stretch: 1 + rnd() * 0.5, alpha: 0.5 + rnd() * 0.25, follow: 2 + rnd() * 1.5, speed: 0.1 + rnd() * 0.12, rate: 0.8 + rnd() * 0.6 }));
    // Long wisps hanging down between the tendrils, trailing furthest when it moves.
    add('trail', n.trail, (i) => {
      const a = ((i + 0.5) / n.trail) * Math.PI * 2 + 0.4;
      return { dir: new THREE.Vector3(Math.sin(a), 0, Math.cos(a)), radius: 1.5, size: 1.3 + rnd() * 0.6, stretch: 1.3 + rnd() * 0.4, alpha: 0.55 + rnd() * 0.2, follow: 1.4 + rnd() * 0.6, speed: 0.06 + rnd() * 0.05, rot: (rnd() - 0.5) * 0.3, spin: 0, frame: rnd() * WISP_FRAMES, rate: 0.5 + rnd() * 0.4 };
    });
    add('veil', n.veil, (i) => ({ dir: new THREE.Vector3(i % 2 ? 1 : -1, (i < 2 ? 1 : -1) * 0.5, 0), radius: 0.3, size: 1.9 + rnd() * 0.4, alpha: 0.9, follow: 12 }));
    add('mote', n.mote, () => ({ radius: 1.0 + rnd() * 1.6, size: 0.14 + rnd() * 0.14, alpha: 1, cell: PARTICLE.glow, follow: 5, speed: 0.25 + rnd() * 0.3 }));
    add('halo', 1, () => ({ radius: 0, size: 1.2, alpha: 1, cell: PARTICLE.glow, follow: 30 }));
  }

  /** Medium and up ('high') or Low and phones ('low'): the mist's sprites and maps, the shell, the light. */
  setLook(look: SpiritLook): void {
    this.look = look;
    for (const m of [...this.casters, this.roots.mesh]) m.visible = look === 'high';
    const n = COUNTS[look];
    this.leaves.count = n.leaves;
    this.drops.count = n.drops;
    if (look === 'high' && this.withLight && !this.light) {
      if (lamp) this.light = lamp; // the one put in the scene at the start (prepareSpiritLight): no recompile
      else {
        this.light = new THREE.PointLight(COLD, 0, 20, 2);
        this.light.position.set(0, 0, 0.5);
        this.body.add(this.light);
      }
    } else if (look === 'low' && this.light) {
      this.lightOff();
    }
    // Low and phones: the half-size maps (fetched the first time, put on once they are in); no blend between frames.
    const maps = spiritMaps(look === 'low' || spiritHalf, this.model.renderer);
    if (maps === this.maps) this.useMaps(maps, look);
    else void maps.ready.then(() => this.look === look && this.useMaps(maps, look));
    this.mist.setMaps(this.maps.mist, look === 'high');
    // Low and phones (no bloom, no smoothing of edges): the wet sheen and the relief softer, so its edges never sparkle.
    for (const m of [this.tendrils.material, this.core.material] as THREE.MeshStandardMaterial[]) {
      m.envMapIntensity = look === 'low' ? 0.2 : 0.55;
      m.normalScale.setScalar(look === 'low' ? 0.55 : 1);
    }
    this.far = !this.far; // re-pick the model at the next update
  }

  /** Its light out: the shared one stays in the scene with no strength; one of its own goes. */
  private lightOff(): void {
    if (!this.light) return;
    if (this.light === lamp) lamp.intensity = 0;
    else {
      this.body.remove(this.light);
      this.light.dispose();
    }
    this.light = null;
  }

  private useMaps(maps: SpiritMaps, look: SpiritLook): void {
    this.maps = maps;
    useMaps(this.core.material as THREE.MeshStandardMaterial, maps.body);
    useMaps(this.tendrils.material as THREE.MeshStandardMaterial, maps.tendril);
    (this.heart.material as THREE.ShaderMaterial).uniforms.map.value = maps.body.color;
    const leaf = this.leaves.material as THREE.MeshStandardMaterial;
    leaf.map = maps.body.color;
    leaf.normalMap = maps.body.normal;
    this.mist.setMaps(maps.mist, look === 'high');
  }

  /**
   * A short flinch: the body jerks back, the tendrils curl in with a ripple running out along them, the heart flares.
   * `at`, a point in the world where it was hit: while it shields itself, the shell flares there.
   */
  hurt(strength = 1, at?: THREE.Vector3): void {
    this.hurtT = Math.min(1.5, this.hurtT + strength);
    for (const b of this.bends) {
      b.rippleAt = -0.1;
      b.ripple = Math.min(1.2, b.ripple + 0.7 * strength);
    }
    const d = at ? this.group.worldToLocal(this.tmp.copy(at)).normalize() : this.tmp.set(0.3 * Math.sin(this.time * 7), 0, 1);
    // Knocked back from where it was hit; a burst of hits doesn't add up without end.
    const give = (2.6 * strength) / (1 + Math.abs(this.sway.z.speed) + Math.abs(this.sway.x.speed));
    this.sway.push(-d.x * give, 0.35 * give, -Math.max(0.35, d.z) * give);
    if (at) {
      this.shellU.uHit.value.set(d.x, d.y, d.z, 0);
      this.hitT = Math.min(1.5, strength);
    }
  }

  /** It rears up on its legs, arms flung wide, and shakes itself: waking, and back up after a fall. */
  roar(): void {
    this.roarT = 0;
  }

  /** Leaves off the ground at `at` (the world) thrown up; its ring draws them back in. */
  fling(at: THREE.Vector3, n: number, speed: number): void {
    const count = COUNTS[this.look].leaves;
    for (let i = 0; i < Math.min(n, count >> 1); i++) {
      const k = (this.nextLeaf = (this.nextLeaf + 1) % count);
      const a = Math.random() * Math.PI * 2;
      const out = speed * (0.25 + 0.75 * Math.random());
      this.flung.set(k, {
        p: new THREE.Vector3(at.x + Math.cos(a) * 0.4, at.y + 0.1, at.z + Math.sin(a) * 0.4),
        v: new THREE.Vector3(Math.cos(a) * out, speed * (0.5 + 0.7 * Math.random()), Math.sin(a) * out),
        t: 0,
      });
    }
  }
  private flung = new Map<number, Flung>();
  private nextLeaf = 0;

  /** The heart's middle in the world. */
  heartWorld(out: THREE.Vector3): THREE.Vector3 {
    return this.heart.localToWorld(out.set(0, 0, HEART_Z));
  }

  /** How far the heart shows now, 0..1 (eased): for the rules' hit test later. */
  get heartShown(): number {
    return this.shown.open * (1 - this.shown.shield) * (1 - this.fade);
  }

  /** A tendril's tip in the world (the shader's curve, worked out here too), e.g. for where a reach lands. */
  tip(arm: number, out: THREE.Vector3): THREE.Vector3 {
    const a = this.model.arms[arm];
    const b = this.bends[arm];
    const p = a.root.clone();
    const d = new THREE.Vector3();
    for (let k = 0; k < 10; k++) {
      const s = (k + 0.5) / 10;
      const al = b.a0 + b.a1 * s + b.curl * smooth(s, 0.55, 1) + b.wa * s * (Math.sin(5 * s - this.phase + b.phase) + 0.45 * Math.sin(2.3 * s - 0.55 * this.phase + 2.1 * b.phase))
        + b.ripple * Math.exp(-(((s - b.rippleAt) / 0.13) ** 2));
      const be = b.b0 + b.b1 * s + b.wb * s * Math.sin(4 * s - 0.8 * this.phase + 1.7 * b.phase);
      d.copy(a.dir).multiplyScalar(Math.cos(al) * Math.cos(be)).addScaledVector(a.up, -Math.sin(al)).addScaledVector(a.side, Math.cos(al) * Math.sin(be));
      p.addScaledVector(d, (a.length * b.stretch) / 10);
    }
    return this.body.localToWorld(out.copy(p));
  }

  private bends: Bend[] = Array.from({ length: ARMS }, (_, i) => ({
    a0: 0, a1: 0, curl: 0, wa: 0, b0: 0, b1: 0, wb: 0, phase: i * 1.37, stretch: 1, thick: 1,
    rippleAt: 2, ripple: 0, lag: 0, lagV: 0, dragU: 0, dragUV: 0, dragS: 0, dragSV: 0,
  }));
  private lastPos = new THREE.Vector3();
  private lastYaw = NaN;
  private yawRate = 0;
  private velocity = new THREE.Vector3();
  private tmp = new THREE.Vector3();
  private tmp2 = new THREE.Vector3();
  private drag = new THREE.Vector3();
  private flight = new THREE.Vector3();
  private col = new THREE.Color();
  private inv = new THREE.Matrix4();
  private groupInv = new THREE.Matrix4();
  private mat = new THREE.Matrix4();
  private quat = new THREE.Quaternion();
  private scl = new THREE.Vector3();

  private thud(kind: SpiritThud, at: THREE.Vector3): void {
    const p = this.stand(at.clone());
    this.onThud(kind, p);
    if (kind === 'slam') this.fling(p, 34, 5.5);
    else if (kind === 'fall') this.fling(p, 50, 5);
    else if (kind === 'dig') this.fling(p, 14, 3.5);
    else this.fling(p, 5, 2.4);
  }

  /** `p` put on the ground, clear of the trunks. */
  private stand(p: THREE.Vector3): THREE.Vector3 {
    this.clear?.(p);
    p.y = this.floor ? this.floor(p.x, p.z) : (this.ground ?? this.group.position.y - 3.8);
    return p;
  }

  /**
   * An attack's timeline: wound up over the first part of its tell and held, the blow down in the last BLOW seconds so
   * it lands when the damage does, then a moment on the ground and dragged back. A tell broken off (it was brought
   * down) lands nothing.
   */
  private timeBlow(dt: number): void {
    const b = this.blow;
    const tell = this.tell;
    if (tell) {
      if (!b.on) b.landed = false;
      b.on = true;
      b.kind = tell.kind;
      b.at.copy(tell.at);
      b.left = tell.left;
      b.since = -1;
      this.rear = Math.max(ease(this.rear, 0, 4, dt), smooth(tell.len - tell.left, 0, Math.min(0.7, tell.len * 0.4)));
      b.down = clamp01(1 - tell.left / BLOW) ** 2;
      if (b.down > 0.97) this.landBlow();
      return;
    }
    if (b.on) {
      b.on = false;
      if (b.left < 0.3) this.landBlow();
      else b.down = 0;
    }
    if (b.since >= 0) {
      b.since += dt;
      if (b.since > BACK) {
        b.since = -1;
        b.down = 0;
      }
    }
    this.rear = ease(this.rear, 0, 5, dt);
  }

  private landBlow(): void {
    const b = this.blow;
    if (b.landed) return;
    b.landed = true;
    b.down = 1;
    b.since = 0;
    const from = this.tmp.setFromMatrixPosition(this.group.matrixWorld);
    if (b.kind === 'sweep') {
      this.sway.push(0, -1.6, 1.8);
      const way = this.tmp2.copy(b.at).sub(from).setY(0).normalize();
      // Along the whole of where the arms lie, hardest at the far end.
      for (const out of [4.4, 6.4, SLAM.out]) this.thud(out === SLAM.out ? 'slam' : 'dig', new THREE.Vector3().copy(from).addScaledVector(way, out));
      for (const i of [0, 1]) Object.assign(this.bends[i], { rippleAt: 0, ripple: -0.35 });
    } else if (b.kind === 'bolt') this.sway.push(0, 0.6, -3.2);
    else {
      this.sway.push(0, 2.2, 0);
      for (const i of [0, 1]) Object.assign(this.bends[i], { rippleAt: 0, ripple: 0.4 });
    }
  }

  /** Each frame, before drawing. `camera`: for the far model, the mist's order and the heart's kernel. */
  update(dt: number, camera: THREE.Camera): void {
    dt = Math.min(dt, 0.1);
    const s = this.shown;
    s.open = ease(s.open, clamp01(this.open), 5, dt);
    s.shield = ease(s.shield, clamp01(this.shield), 3, dt);
    s.anger = ease(s.anger, clamp01(this.anger), 1.5, dt);
    s.sleep = ease(s.sleep, this.asleep ? 1 : 0, this.asleep ? 0.9 : 2.6, dt);
    s.down = ease(s.down, clamp01(this.down), this.down > s.down ? 6 : 2.4, dt);
    if (s.down > 0.8 && !this.fallen) {
      this.fallen = true;
      this.sway.push(0, -1.2, 0);
      this.thud('fall', this.tmp.setFromMatrixPosition(this.group.matrixWorld));
    } else if (s.down < 0.3) this.fallen = false;
    this.timeBlow(dt);
    this.roarT = this.roarT < 0 || this.roarT > ROAR ? -1 : this.roarT + dt;
    const roar = this.roarT < 0 ? 0 : smooth(this.roarT, 0, 0.28) * (1 - smooth(this.roarT, ROAR - 0.5, ROAR));
    const fade = clamp01(this.fade);
    this.hurtT = Math.max(0, this.hurtT - dt * 2.5);
    const hurt = Math.sin(Math.min(1, this.hurtT) * Math.PI * 0.5);
    this.time += dt;
    this.phase += dt * (1.5 + 1.6 * s.anger) * (1 - 0.6 * fade);
    this.pulse += dt * (2.5 + 4 * s.anger + 3 * s.reach + 6 * this.rear + 5 * hurt);
    this.shared.uTime.value = this.time;

    this.group.updateMatrixWorld();
    const pos = this.tmp.setFromMatrixPosition(this.group.matrixWorld);
    const above = this.ground === null ? Infinity : pos.y - this.ground;
    if (dt > 0) this.velocity.lerp(this.tmp2.copy(pos).sub(this.lastPos).divideScalar(dt).clampLength(0, 12), 1 - Math.exp(-4 * dt));
    this.lastPos.copy(pos);
    // How fast it turns (rad/s), for the follow-through of its tendrils and its bank.
    const fwd = this.tmp2.set(0, 0, 1).transformDirection(this.group.matrixWorld);
    const yaw = Math.atan2(fwd.x, fwd.z);
    if (dt > 0 && !Number.isNaN(this.lastYaw)) {
      let dy = yaw - this.lastYaw;
      dy -= Math.round(dy / (2 * Math.PI)) * 2 * Math.PI;
      this.yawRate = ease(this.yawRate, THREE.MathUtils.clamp(dy / dt, -4, 4), 6, dt);
    }
    this.lastYaw = yaw;

    // The light: cold green-white, amber when angered; a flare when hurt; brighter while it rears to strike.
    this.lightColor.copy(COLD).lerp(AMBER, s.anger);
    this.uniforms.uLight.value.copy(this.lightColor);
    const day = daylight();
    const night = 1 - day;
    const gone = 1 - smooth(fade, 0.6, 1);
    const heartOn = (0.25 + 0.75 * s.open) * gone;
    const flicker = 1 + 0.08 * Math.sin(this.time * 7.3) * Math.sin(this.time * 3.1);
    // A slow double beat, like a heart's.
    const beatT = (this.time * (0.75 + 0.5 * s.anger)) % 1;
    const beat = 1 + 0.35 * Math.exp(-(((beatT - 0.05) / 0.05) ** 2)) + 0.22 * Math.exp(-(((beatT - 0.24) / 0.06) ** 2));
    this.beat = beat;
    // Open by day the lantern burns through its own halo (the eye's exposure is low in the sun, and the bloom faint).
    this.heartU.uHeart.value = (1.4 + 4.2 * s.open + 7 * day * s.open + 5 * hurt + 3 * roar) * (1 - 0.4 * night) * (1 - 0.6 * s.sleep) * flicker * beat * gone;
    // The nodes bright enough to show by day too (the eye's exposure is low in the sun), a little softer at night.
    this.uniforms.uGlow.value = (1.1 + 1.4 * s.anger + 1.2 * s.reach + 3 * this.rear + 2 * roar + 1.2 * hurt) * (4.6 - 3.5 * night) * (0.85 + 0.15 * beat);
    this.uniforms.uInner.value = (0.25 + 1.4 * s.open + 1.2 * hurt + 1.2 * roar + 0.6 * this.rear) * (1 - 0.6 * s.sleep) * flicker * beat;
    this.uniforms.uSeep.value = (0.35 + 0.65 * s.anger + 0.8 * this.rear + 1.5 * roar + 1.5 * hurt) * (1 - 0.7 * s.sleep) * beat * (3.2 - 2.3 * night) * gone;
    // The sky's rim on the wet skin: faint by day (it read as white wire), more at night; fainter still on Low.
    this.uniforms.uRim.value = (0.1 + 0.35 * night) * (this.look === 'low' ? 0.5 : 1);
    this.uniforms.uFade.value = fade;
    this.uniforms.uPulse.value = this.pulse;
    this.uniforms.uPhase.value = this.phase;
    this.uniforms.uHurt.value = hurt;
    this.uniforms.uLip.value = THREE.MathUtils.lerp(LIP_SHUT, LIP_OPEN, s.open);
    // The heart lighting its cloud from inside, strongest round the opening; by day stronger (the eye's exposure).
    this.shared.uInner.value.copy(this.lightColor).multiplyScalar((0.5 + 0.75 * s.open + 1.5 * hurt + 0.4 * this.rear) * heartOn * flicker * beat * (1.1 - 0.4 * night));
    if (this.light) {
      this.light.color.copy(this.lightColor);
      this.light.intensity = (1.5 + 12 * s.open + 10 * hurt) * heartOn * beat * (this.group.parent && fade < 1 ? 1 : 0);
      // The shared light is in the scene, not in the creature: it follows the heart (half a metre in front of it).
      if (this.light === lamp) this.body.localToWorld(lamp.position.set(0, 0, 0.5));
    }

    // The body: a slow bob and breath; leaning into its motion and banking into its turns; a flinch backwards.
    this.inv.copy(this.group.matrixWorld).invert();
    const vLocal = this.drag.copy(this.velocity).transformDirection(this.inv).multiplyScalar(this.velocity.length());
    const breath = 1 + 0.025 * Math.sin(this.time * 1.3);
    // Its weight, on springs: up and back as it winds up, down into the blow, shifting from foot to foot, low asleep.
    const b = this.blow;
    const sweep = b.kind === 'sweep' ? 1 : 0;
    const dig = b.kind === 'pool' ? this.rear : 0;
    const up = this.rear * (1 - b.down) * (1 - dig);
    const low = Math.max(s.down * 1.35, s.sleep * 1.75);
    const live = 1 - 0.75 * Math.max(s.sleep, s.down);
    const w = this.sway;
    const t = this.time;
    this.body.position.set(
      w.x.step(0.22 * Math.sin(t * 0.5) * live, dt),
      w.y.step(0.16 * Math.sin(t * 0.8) * live + 0.65 * up + 0.8 * roar - 0.95 * dig - 0.75 * sweep * b.down - low, dt) - 3 * this.under,
      w.z.step(-0.8 * up + 0.9 * sweep * b.down - 0.4 * roar, dt),
    );
    this.body.rotation.set(
      w.pitch.step(0.05 * Math.sin(t * 0.55) - 0.3 * up + 0.28 * sweep * b.down + 0.16 * dig - 0.34 * roar + 0.14 * s.down + THREE.MathUtils.clamp(vLocal.z * 0.06, -0.2, 0.2), dt) + 0.03 * roar * Math.sin(t * 41),
      0.1 * Math.sin(t * 0.37) * live + 0.05 * roar * Math.sin(t * 33),
      w.roll.step(0.05 * Math.sin(t * 0.5) * live + 0.2 * s.down - THREE.MathUtils.clamp(vLocal.x * 0.05 + this.yawRate * 0.14, -0.28, 0.28), dt),
    );
    this.body.scale.set(breath * (1 + 0.05 * hurt), breath * (1 - 0.06 * hurt), breath);
    this.group.updateMatrixWorld(true);
    // Open, the lantern swells (it is the one thing to aim at), beating.
    this.heart.scale.setScalar((0.9 + 0.3 * s.open + 0.15 * hurt) * (1 - 0.5 * smooth(fade, 0.5, 1)) * (0.97 + 0.03 * beat + 0.04 * s.open * (beat - 1)));

    // Near or far model.
    const camPos = camera.getWorldPosition(this.tmp2);
    const dist = camPos.distanceTo(pos);
    this.camDist = dist;
    const far = dist > FAR[this.look];
    if (far !== this.far) {
      this.far = far;
      const p = far ? this.model.far : this.model.near;
      this.heart.geometry = p.heart;
      this.core.geometry = p.core;
      this.tendrils.geometry = p.tendrils;
    }

    // The cloud's haze on the solid parts, and the heart's kernel (its middle in the camera's space).
    const mid = this.body.localToWorld(this.tmp.set(0, 0, 0));
    this.uniforms.uMist.value.set(mid.x, mid.y, mid.z, 0.07 * (1 - fade) * (1 - 0.5 * s.shield));
    this.uniforms.uMistR.value.set(2.4, 1.65, 2.4).multiplyScalar(breath * (1 + 0.8 * fade));
    const front = this.tmp.set(0, 0, 1).transformDirection(this.group.matrixWorld);
    this.uniforms.uMistFront.value.set(front.x, front.y, front.z, s.open);
    this.uniforms.uMistTint.value.copy(MIST_CORE);
    camera.updateWorldMatrix(true, false);
    this.uniforms.uHeartView.value.copy(this.heartWorld(this.tmp)).applyMatrix4(camera.matrixWorldInverse);
    this.uniforms.uHeartK.value = this.heart.scale.x * this.body.scale.x;
    this.shared.uHeart.value.set(0, 0, HEART_Z + HEART_OUT).applyMatrix4(this.body.matrix);

    if (this.roots.mesh.visible) {
      // Down, and back against the way it moves and turns, in its own space.
      const pull = this.flight.copy(this.velocity).multiplyScalar(-0.14).add(this.tmp2.set(0, -1, 0));
      this.roots.update(dt, this.time, pull.transformDirection(this.mat.copy(this.body.matrixWorld).invert()), Math.max(smooth(fade, 0.1, 0.7), 0.7 * s.shield));
    }
    this.bendTendrils(s, fade, hurt, roar, dt);
    this.drawMist(dt, camera, s, fade, hurt, night);
    this.drawRing(s, fade, dt);
    this.shellU.uShield.value = s.shield * (1 - fade) * (0.8 - 0.4 * night); // at night the eyes' exposure and the glow do the rest
    this.hitT = Math.max(0, this.hitT - dt * 2);
    this.shellU.uHit.value.w = this.hitT;
    this.shell.visible = s.shield > 0.01 && fade < 1;
    this.shell.scale.setScalar(1 + 0.25 * (1 - s.shield));
    // The dark patch on the ground: fainter the higher it floats, gone as it comes apart.
    this.patch.visible = above < 12;
    if (this.patch.visible) {
      this.patch.position.set(0, -above + 0.02, 0);
      this.patch.scale.setScalar(0.8 + above * 0.08);
      this.patchU.uDark.value = (0.55 - 0.025 * above) * (1 - fade) * (0.5 + 0.5 * day);
    }
    this.veil.visible = this.look === 'low' && s.shield > 0.02;
    this.veilU.uOpen.value = s.open;
    this.veilU.uAlpha.value = 0.96 * (1 - fade) * s.shield;
    this.veilU.uMist.value.copy(MIST_LOW).multiplyScalar(0.35 + 0.65 * day + 0.6 * night * 0.3);
    this.group.visible = fade < 1;
  }

  /** Where a foot wants to stand: out from the body along its own arm, on the ground, clear of the trunks. */
  private homeOf = (arm: number, out: THREE.Vector3): void => {
    const s = this.shown;
    const a = this.model.arms[arm];
    // The two at its sides a little forward, so it stands on all sides of its weight.
    const turn = Math.atan2(a.dir.x, a.dir.z) + (arm === 2 ? 0.4 : arm === 3 ? -0.4 : 0) + this.group.rotation.y;
    const far = a.length * (0.6 + 0.16 * s.down - 0.2 * s.sleep);
    const at = this.group.position;
    this.stand(out.set(at.x + Math.sin(turn) * far, 0, at.z + Math.cos(turn) * far));
    out.y += 0.08;
  };

  private planted = (f: Foot): void => {
    this.sway.y.speed -= 0.35;
    this.thud('step', f.at);
  };

  private pose: LimbPose = { a0: 0, a1: 0, b0: 0, stretch: 1 };
  private spot = new THREE.Vector3();
  private slam = new THREE.Vector3();

  /** Blend tendril `b` towards a pose, `k` of the way. */
  private towards(b: Bend, k: number, a0: number, a1: number, curl: number, b0: number, stretch: number, wave = 0.03): void {
    if (k <= 0) return;
    const mix = THREE.MathUtils.lerp;
    b.a0 = mix(b.a0, a0, k);
    b.a1 = mix(b.a1, a1, k);
    b.curl = mix(b.curl, curl, k);
    b.b0 = mix(b.b0, b0, k);
    b.b1 = mix(b.b1, 0, k);
    b.stretch = mix(b.stretch, stretch, k);
    b.wa = mix(b.wa, wave, k);
    b.wb = mix(b.wb, 0, k);
  }

  /** Tendril `i`'s tip towards a point in the world, `k` of the way. */
  private tipTo(i: number, at: THREE.Vector3, curl: number, least: number, k: number): void {
    if (k <= 0) return;
    const p = reachBend(this.model.arms[i], this.body.worldToLocal(this.tmp2.copy(at)), curl, least, this.pose);
    this.towards(this.bends[i], k, p.a0, p.a1, curl, p.b0, p.stretch, 0);
  }

  /**
   * Each tendril's numbers for the shader. The five at its sides and back stand on the ground and walk (spiritLimbs.ts);
   * the two in front feel about in the air, and do the fighting: a sweep raised overhead and brought down along its lane,
   * a bolt gathered round the heart and thrown, a pool pushed into the ground. All wrap round it in its shell.
   */
  private bendTendrils(s: BrookSpirit['shown'], fade: number, hurt: number, roar: number, dt: number): void {
    // Its own motion, in its own frame: the tendrils trail behind it, on springs (they overshoot, then settle).
    const speed = this.velocity.length();
    const drag = this.drag.copy(this.velocity).applyQuaternion(this.quat.setFromRotationMatrix(this.inv)).multiplyScalar(speed > 1e-3 ? -Math.min(1, speed / 5) / speed : 0);
    const waveA = (0.16 + 0.1 * s.anger) * (1 - 0.6 * s.shield);
    // Thicker the further off it is seen, so the tendrils' outline still carries at 25 m.
    const thickK = THREE.MathUtils.lerp(THICK.near, THICK.far, smooth(this.camDist, 12, 30));
    const stands = (1 - s.shield) * (1 - smooth(this.under, 0.1, 0.6));
    if (stands > 0.01) this.gait.step(dt, this.homeOf, this.velocity, s.sleep < 0.3 && s.down < 0.3 && fade === 0, this.planted);
    else this.gait.reset();
    const blow = this.blow;
    const yaw = this.group.rotation.y;
    const t = this.time;
    this.model.arms.forEach((a, i) => {
      const b = this.bends[i];
      const front = i < 2;
      const [rise, fall, curl] = ARCH[i];
      // Springs: each arm its own stiffness, the long ones slower, so they settle one after another.
      const k = 16 + 5 * Math.sin(i * 2.1) - (front ? 4 : 0);
      const c = 4.2;
      const spring = (v: number, vel: number, target: number): [number, number] => {
        const acc = k * (target - v) - c * vel;
        vel += acc * dt;
        return [v + vel * dt, vel];
      };
      const pu = a.up.x * drag.x + a.up.y * drag.y + a.up.z * drag.z;
      const ps = a.side.x * drag.x + a.side.y * drag.y + a.side.z * drag.z;
      [b.dragU, b.dragUV] = spring(b.dragU, b.dragUV, pu);
      [b.dragS, b.dragSV] = spring(b.dragS, b.dragSV, ps);
      // Turning: a turn carries every tip towards its arm's -side; the arms lag behind it, most at their tips.
      [b.lag, b.lagV] = spring(b.lag, b.lagV, THREE.MathUtils.clamp(this.yawRate * 0.35, -0.8, 0.8));
      // At rest: up in an arch, then down, the tip hooked under; the two in front feel about, each in its own time.
      const feel = front ? 1 : 0.4;
      b.a0 = rise - b.dragU * 0.5 + feel * 0.2 * Math.sin(t * 0.61 + i * 1.9);
      b.b0 = b.dragS * 0.5 + 0.3 * b.lag + feel * 0.3 * Math.sin(t * 0.43 + i * 2.6);
      b.a1 = fall + feel * 0.3 * Math.sin(t * 0.53 + i * 4.1);
      b.curl = curl + feel * 0.8 * Math.sin(t * 0.79 + i * 2.2);
      b.wa = waveA;
      b.b1 = b.lag + feel * 0.25 * Math.sin(t * 0.7 + i * 3.3);
      b.wb = 0.14 + 0.1 * s.anger;
      b.stretch = 1;
      b.thick = 1;
      // Which way is out from its middle, sideways, for this arm.
      const outward = i === 0 ? 1 : -1;
      if (!front) {
        const foot = this.gait.feet[LEGS.indexOf(i as (typeof LEGS)[number])];
        this.tipTo(i, foot.at, -0.7, 0.5, stands);
      } else {
        // Flung wide and high, shaking.
        this.towards(b, roar, -1.25, 0.35, 0.7 + 0.5 * Math.sin(t * 23 + i), outward * 0.45, 1.08, 0.12);
        // Asleep: folded in front of it, the tips in the water; brought down: slack along the ground, twitching.
        const lie = Math.max(s.sleep, s.down) * stands;
        if (lie > 0.01) {
          const ahead = s.down > s.sleep ? 4.6 : 2.5;
          const wide = (s.down > s.sleep ? 3.9 : 1.7) * -outward;
          this.stand(this.spot.set(this.group.position.x + Math.sin(yaw) * ahead + Math.cos(yaw) * wide, 0, this.group.position.z + Math.cos(yaw) * ahead - Math.sin(yaw) * wide));
          this.spot.y += 0.12 + 0.35 * s.down * Math.max(0, Math.sin(t * 5.3 + i * 2) * Math.sin(t * 1.7 + i));
          this.tipTo(i, this.spot, s.down > s.sleep ? -0.4 : 0.9, 0.5, lie);
        }
        this.strikeArm(i, b, outward, stands);
      }
      // Shielding: every arm drawn up and over the body, wrapped close round it inside the storm.
      if (s.shield > 0) this.towards(b, s.shield, -1.15, 1.9, 0.7, 0, 0.5);
      // A hit: a kink runs out along each arm and the free ones snatch back; coming apart: they droop and go still.
      const free = front ? 1 : 1 - stands;
      b.curl += 0.9 * hurt * free;
      b.a0 -= 0.25 * hurt * free;
      b.rippleAt += dt * (2.2 + 0.2 * i);
      b.ripple *= Math.exp(-dt * 2.2);
      if (b.rippleAt > 1.3) b.ripple = 0;
      b.a1 += 0.6 * fade * (1 - s.down);
      b.wa *= 1 - 0.5 * fade;
      b.thick = thickK / Math.sqrt(b.stretch);
      this.uniforms.uBendA.value[i].set(b.a0, b.a1, b.curl, b.wa);
      this.uniforms.uBendB.value[i].set(b.b0, b.b1, b.wb, b.phase);
      // (A standing one hardly kinks: its foot stays where it is.)
      this.uniforms.uArmX.value[i].set(b.stretch, b.thick, b.rippleAt, b.ripple * (i % 2 ? 1 : 0.85) * (front ? 1 : 1 - 0.85 * stands));
    });
    s.reach = blow.on || blow.since >= 0 ? Math.max(this.rear, blow.down) : ease(s.reach, 0, 4, dt);
  }

  /** A front arm in an attack: wound up, down, a moment there, then dragged back in. */
  private strikeArm(i: number, b: Bend, outward: number, stands: number): void {
    const blow = this.blow;
    const since = blow.since;
    const back = since < 0 ? 0 : smooth(since, 0.35, BACK);
    const wound = this.rear * (1 - blow.down) * stands;
    const hit = blow.down * (1 - back) * stands;
    const from = this.group.position;
    const dx = blow.at.x - from.x;
    const dz = blow.at.z - from.z;
    const len = Math.hypot(dx, dz) || 1;
    // One arm a moment behind the other, and a tremble while it is held.
    const tremble = 0.035 * Math.sin(this.time * 47 + i * 2) * wound;
    if (blow.kind === 'sweep') {
      this.towards(b, wound, -1.05 + (i ? 0.1 : 0) + tremble, -0.35, 2.3, outward * 0.55 + tremble, 1);
      if (hit > 0) {
        const out = SLAM.out - 3.4 * smooth(Math.max(0, since), 0.2, BACK);
        const side = SLAM.side * -outward;
        this.slam.set(from.x + (dx / len) * out + (dz / len) * side, 0, from.z + (dz / len) * out - (dx / len) * side);
        this.slam.y = (this.floor ? this.floor(this.slam.x, this.slam.z) : (this.ground ?? 0)) + 0.16;
        this.tipTo(i, this.slam, -0.5, 0.55, hit);
      }
    } else if (blow.kind === 'bolt') {
      this.towards(b, wound, -0.5 + tremble, 1.7, 2.6, outward * -0.5, 0.86);
      this.towards(b, hit, -0.85, 0.15, -0.3, outward * 0.4, 1.12);
    } else {
      // Pushed into the ground in front of it from early on, heaving; out of it as the pool comes up.
      const side = 2.0 * -outward;
      this.slam.set(from.x + (dx / len) * 3.4 + (dz / len) * side, 0, from.z + (dz / len) * 3.4 - (dx / len) * side);
      this.slam.y = (this.floor ? this.floor(this.slam.x, this.slam.z) : (this.ground ?? 0)) - 0.35 + 0.12 * Math.sin(this.time * 6 + i * 3);
      this.tipTo(i, this.slam, 0.2, 0.6, wound);
      this.towards(b, hit, -1.0, 0.5, 0.4, outward * 0.3, 1.05);
    }
  }

  /** The mist and the lights: placed, trailed, lit, sorted far to near, written into the two sprite draws. */
  private drawMist(dt: number, camera: THREE.Camera, s: BrookSpirit['shown'], fade: number, hurt: number, night: number): void {
    const look = this.look;
    const n = COUNTS[look];
    const day = 1 - night;
    const keep: Record<Layer, number> = { dense: n.dense, wisp: n.wisp, trail: n.trail, veil: n.veil, mote: n.mote, halo: 1 };
    const seen: Record<Layer, number> = { dense: 0, wisp: 0, trail: 0, veil: 0, mote: 0, halo: 0 };
    const groupInv = this.groupInv.copy(this.group.matrixWorld).invert();
    const view = camera.matrixWorldInverse;
    const p = new THREE.Vector3();
    const camLocal = this.group.worldToLocal(camera.getWorldPosition(new THREE.Vector3()));
    const facing = clamp01(camLocal.clone().normalize().z * 1.4 + 0.2); // the halo shows from in front
    const eyeWay = camLocal.clone().sub(this.body.position).normalize();
    this.shared.uHole.value.set(s.open * (1 - fade), 1.2);
    this.mist.begin();
    this.glow.begin();
    this.order.length = 0;
    const active: Sprite[] = [];
    for (const sp of this.sprites) {
      if (seen[sp.layer]++ >= keep[sp.layer]) continue;
      active.push(sp);
    }
    const spread = 1 + 2.4 * fade * fade + 0.25 * hurt + 0.1 * this.rear;
    const sunLocal = this.sunWay(this.sunDir).transformDirection(groupInv);
    for (const sp of active) {
      const t = this.time;
      if (sp.layer === 'halo') p.set(0, 0, 0.9);
      else if (sp.layer === 'veil') {
        // In front of the heart; parts to either side as it opens, a curtain drawn back.
        const side = Math.sign(sp.dir.x);
        p.set(side * (0.3 + 1.8 * s.open), sp.dir.y * (0.6 + 0.4 * s.open), 0.95 - 0.3 * s.open);
      } else if (sp.layer === 'trail') {
        // Hanging under the body between the tendrils, turning slowly round, swaying.
        // It pours off the body and down to the ground, spreading as it falls.
        const h = (t * 0.11 + (sp.seed % 1)) % 1;
        p.copy(sp.dir).applyAxisAngle(this.scl.set(0, 1, 0), t * sp.speed).multiplyScalar(0.9 + 1.7 * h);
        p.y = -0.5 - 2.9 * h * h;
      } else {
        p.copy(sp.dir).applyAxisAngle(sp.axis, t * sp.speed + sp.seed);
        const r = sp.radius * (1 + 0.12 * Math.sin(t * 0.7 + sp.seed));
        p.multiplyScalar(r).multiply(this.scl.set(1.25, sp.layer === 'wisp' ? 0.85 : 0.72, 1.1));
        if (sp.layer === 'wisp') p.y -= 0.2; // its torn edge hangs a little low, among the tendrils
        // A mantle, more of it on its back than in front.
        if (sp.layer !== 'mote') p.z -= 0.45 * (1 - s.shield);
        if (sp.layer === 'dense') p.y += 0.3;
        if (sp.layer === 'mote') p.y += 0.35 * Math.sin(t * 1.3 + sp.seed);
        // Open: the lobes in front of the heart roll aside to either side of it (they trail into place, so the
        // mist is seen parting), leaving a gap round it.
        if (s.open > 0.001 && sp.layer !== 'mote') {
          const part = s.open * smooth(p.z / Math.max(0.3, p.length()), -0.1, 0.6);
          p.x += (p.x >= 0 ? 1 : -1) * part * (1.3 - 0.4 * Math.min(1, Math.abs(p.x)));
          p.z -= part * 0.35;
        }
      }
      // Shielding: the torn edges and the trails are caught up in the storm, racing round just inside the shell.
      if (s.shield > 0.001 && (sp.layer === 'wisp' || sp.layer === 'trail')) {
        const lat = Math.sin(sp.seed * 3.7) * 0.6;
        const lon = sp.seed + (sp.seed % 2 < 1 ? 1 : -1) * t * 1.1;
        this.scl.set(Math.cos(lat) * Math.cos(lon), Math.sin(lat), Math.cos(lat) * Math.sin(lon)).multiplyScalar(SHELL * 0.92);
        p.lerp(this.scl, s.shield);
      }
      p.multiplyScalar(sp.layer === 'halo' ? 1 : spread);
      if (sp.layer === 'mote') p.y += fade * (1.5 + (sp.seed % 1) * 2.5);
      if (sp.layer !== 'halo') p.y += fade * 0.6;
      // Into the world, trailing behind where it should be.
      p.applyMatrix4(this.body.matrix).applyMatrix4(this.group.matrixWorld);
      if (!sp.placed) {
        sp.at.copy(p);
        sp.placed = true;
      } else sp.at.lerp(p, 1 - Math.exp(-sp.follow * dt));
      sp.rot += sp.spin * dt;
    }
    // Sorted far to near (the mist blends; order matters there).
    const depths = this.depth;
    depths.length = active.length;
    active.forEach((sp, i) => {
      depths[i] = this.tmp.copy(sp.at).applyMatrix4(view).z;
      this.order.push(i);
    });
    this.order.sort((a, b) => depths[a] - depths[b]);
    this.shared.uCore.value.set(0, 0, 0, CORE_CLEAR * (1 + 0.6 * fade));
    const play = (1 + 0.6 * s.anger + 0.8 * fade) * MIST_FPS;
    for (const k of this.order) {
      const sp = active[k];
      const local = this.tmp.copy(sp.at).applyMatrix4(groupInv);
      const fadeA = 1 - fade;
      if (sp.layer === 'halo') {
        // A light in it even closed (through the lips), much brighter and larger open, by day most (the sun washes
        // additive light out) and from afar (up close it would fill the view), swelling on its beat.
        const a = (0.3 + 0.7 * s.open) * Math.max(facing, 0.35) * (1 - fade) * (1 - 0.7 * s.shield);
        this.col.copy(this.lightColor).multiplyScalar(0.7 + 0.3 * night + hurt + (0.3 + 1.1 * smooth(this.camDist, 7, 20)) * day * s.open);
        const hs = sp.size * (0.6 + (0.6 + 0.6 * day) * s.open) * (1 + 0.12 * s.open * (this.beat - 1));
        this.glow.put(local, hs, hs, 0, sp.cell, this.col, a);
      } else if (sp.layer === 'mote') {
        const tw = 0.6 + 0.4 * Math.sin(this.time * (2 + (sp.seed % 3)) + sp.seed);
        this.col.copy(this.lightColor).multiplyScalar((1.6 + 2 * night) * tw);
        const grow = 1 + 1.5 * fade;
        this.glow.put(local, sp.size * grow, sp.size * grow, 0, sp.cell, this.col, (1 - smooth(fade, 0.7, 1)) * (0.5 + 0.5 * s.anger + 0.3 * night));
      } else {
        const dense = sp.layer === 'dense' || sp.layer === 'veil' || sp.layer === 'trail';
        // The heart of the cloud near black, the lobes round it charcoal, the torn edges and trails blue-grey.
        this.col.copy(sp.layer === 'dense' && sp.radius < 1.6 ? MIST_CORE : dense ? MIST_DENSE : MIST_THIN);
        if (fade > 0) this.col.lerp(MIST_THIN, fade);
        // The whole cloud lit from the sun's side and in shadow on the other (each sprite only lights itself): its
        // lobes towards the sun lighter, those away from it near black, as a storm cloud's.
        const rel = this.tmp2.copy(local).sub(this.body.position);
        const toSun = rel.dot(sunLocal) / Math.max(0.4, rel.length());
        // And its middle darker than its rim: dense and near black inside.
        this.col.multiplyScalar((0.3 + 1.0 * smooth(toSun, -0.2, 0.9) * (0.4 + 0.6 * day)) * (0.5 + 0.5 * smooth(rel.length(), 0.9, 2.3)));
        let a = sp.alpha * fadeA;
        const size = sp.size * (1 + 0.6 * fade);
        // Open, the mist clears from in front of the heart (towards its front, and wherever a lobe lies over it as
        // seen from the eye), so the heart shows as the one bright point in the dark.
        // (Over the heart itself a soft hole is cut in every lobe in front of it, per pixel: spiritMist.ts uHole.)
        let clear = 0;
        if (s.open > 0.01) {
          const ahead = local.z / Math.max(0.3, local.length());
          clear = s.open * smooth(ahead, 0.2, 0.7) * 0.6;
        }
        // The curtain's two halves stay, drawn back to the sides of the gap (lit at their edge by the heart).
        if (sp.layer === 'veil') a *= 1 - 0.45 * s.open;
        a *= 1 - clear;
        // Hardly any of it between the eye and the body: from every side the knot of roots stands out against it.
        const near = this.tmp2.copy(local).sub(this.body.position);
        if (sp.layer !== 'trail') a *= 1 - 0.93 * smooth(near.dot(eyeWay) / Math.max(0.3, near.length()), -0.3, 0.35) * (1 - 0.6 * s.shield) * (1 - fade);
        else a *= Math.sin(Math.PI * ((this.time * 0.11 + (sp.seed % 1)) % 1)) * 1.3;
        const wisp = sp.layer === 'trail';
        const frame = (sp.frame + this.time * play * sp.rate) % (wisp ? WISP_FRAMES : BALL_FRAMES);
        const inner = sp.layer === 'veil' ? 1.4 : sp.layer === 'dense' ? 1 : wisp ? 0.35 : 0.6;
        // The middle of the cloud thicker than one frame of mist: it reads as one dark body, not loose puffs; its
        // lobes with a billow's firm edge, the torn ones and the trails softer.
        const thick = sp.layer === 'dense' ? 5.5 - (sp.radius - 0.55) * 1.6 : sp.layer === 'veil' ? 3 : 1.4;
        const firm = (sp.layer === 'dense' ? 0.5 : sp.layer === 'veil' ? 0.6 : wisp ? 0.15 : 0.35) * (1 - fade);
        this.mist.put(local, size, size * sp.stretch * (wisp ? 2 : 1), sp.rot, wisp ? 1 : 0, frame, this.col, a, inner, thick * (1 - 0.6 * fade) * (1 - 0.7 * clear), firm);
      }
    }
    this.drawRays(camera, s, fade, hurt, day, facing);
    this.mist.end();
    this.glow.end();
  }

  /**
   * The open heart's light through the gap in its mist: soft streaks raying out from it towards the eye, turning slowly
   * and swelling on its beat, as light through a break in a cloud (Medium and up; a few sprites in the glow's draw).
   */
  private drawRays(camera: THREE.Camera, s: BrookSpirit['shown'], fade: number, hurt: number, day: number, facing: number): void {
    if (this.look !== 'high') return;
    const k = s.open * (1 - s.shield) * (1 - fade) * smooth(facing, 0.2, 0.8) * (0.45 + 0.55 * smooth(this.camDist, 7, 18));
    if (k < 0.01) return;
    const right = this.rayRight.set(1, 0, 0).transformDirection(camera.matrixWorld).transformDirection(this.groupInv);
    const up = this.rayUp.set(0, 1, 0).transformDirection(camera.matrixWorld).transformDirection(this.groupInv);
    const h = this.shared.uHeart.value;
    const t = this.time;
    const swell = 0.85 + 0.45 * (this.beat - 1);
    this.col.copy(this.lightColor).multiplyScalar(0.45 + 1.0 * day + hurt);
    for (let i = 0; i < RAYS; i++) {
      const r = Math.sin(i * 12.9898 + 4.1) * 43758.5453;
      const rnd = r - Math.floor(r);
      const ang = (i / RAYS) * Math.PI * 2 + 0.4 * rnd + 0.05 * t + 0.1 * Math.sin(t * 0.7 + i * 2.3);
      const len = RAY_LEN * (0.6 + 0.6 * rnd) * swell * (0.5 + 0.5 * s.open);
      const off = 0.4 + len * 0.5;
      const p = this.tmp.copy(h).addScaledVector(right, Math.cos(ang) * off).addScaledVector(up, Math.sin(ang) * off);
      const flicker = 0.7 + 0.3 * Math.sin(t * 1.9 + i * 1.7);
      this.glow.put(p, 0.3 + 0.2 * rnd, len, ang - Math.PI / 2, PARTICLE.glow, this.col, 0.4 * k * flicker);
    }
  }

  private rayRight = new THREE.Vector3();
  private rayUp = new THREE.Vector3();
  private sunDir = new THREE.Vector3();
  private sun: THREE.DirectionalLight | null | undefined;

  /** The way to the scene's sun (or moon) in the world: its first directional light, found once; straight up without. */
  private sunWay(out: THREE.Vector3): THREE.Vector3 {
    if (this.sun === undefined && this.group.parent) {
      let root: THREE.Object3D = this.group;
      while (root.parent) root = root.parent;
      this.sun = null;
      root.traverse((o) => {
        if (!this.sun && (o as THREE.DirectionalLight).isDirectionalLight) this.sun = o as THREE.DirectionalLight;
      });
    }
    const sun = this.sun;
    if (!sun) return out.set(0, 1, 0);
    out.setFromMatrixPosition(sun.matrixWorld).sub(this.tmp2.setFromMatrixPosition(sun.target.matrixWorld));
    return out.lengthSq() > 1e-8 ? out.normalize() : out.set(0, 1, 0);
  }

  /**
   * The leaves and drops: a slow tilted spiral round it; when it shields itself, a storm racing round it in bands
   * (the next band the other way), densest round the middle, the drops drawn out into streaks.
   */
  private drawRing(s: BrookSpirit['shown'], fade: number, dt: number): void {
    const n = COUNTS[this.look];
    const t = this.time;
    const shield = s.shield;
    const total = n.leaves + n.drops;
    const tangent = this.flight;
    for (let i = 0; i < total; i++) {
      const leaf = i < n.leaves;
      const r = this.ring[leaf ? i : COUNTS.high.leaves + (i - n.leaves)];
      // The ring: round it at its own radius, slowly rising through a band and fading in and out at its ends.
      const h = (r.h + t * 0.03) % 1;
      const ang = r.u * Math.PI * 2 + t * (leaf ? 0.32 : 0.45) + h * 2.2;
      const ringP = this.tmp.set(Math.cos(ang) * r.r, -0.6 + h * 1.2 + r.tilt, Math.sin(ang) * r.r);
      ringP.applyAxisAngle(this.scl.set(1, 0, 0.3).normalize(), 0.3);
      tangent.set(-Math.sin(ang), 0, Math.cos(ang)).multiplyScalar(1 - shield);
      // The storm: its band by latitude; each band races round at its own speed, the next one the other way.
      const band = Math.round(r.lat * 3.2);
      const way = band % 2 === 0 ? 1 : -1;
      const lon = r.u * Math.PI * 2 + way * t * (1.3 + 0.4 * Math.cos(band * 1.7)) * (leaf ? 1 : 1.25);
      const cl = Math.cos(r.lat);
      const shellP = this.tmp2.set(cl * Math.cos(lon), Math.sin(r.lat), cl * Math.sin(lon)).multiplyScalar(SHELL * r.lift);
      tangent.x += -Math.sin(lon) * way * shield;
      tangent.z += Math.cos(lon) * way * shield;
      tangent.normalize();
      ringP.lerp(shellP, shield);
      ringP.multiplyScalar(1 + 1.5 * fade);
      ringP.y -= fade * 1.5; // what it held falls when it comes apart
      const edge = Math.sin(Math.PI * h);
      const off = leaf ? this.flung.get(i) : undefined;
      let loose = 0;
      if (off) {
        // Thrown up off the ground: it falls slowly, lies a moment, then the ring draws it back.
        off.t += dt;
        off.v.multiplyScalar(Math.exp(-1.6 * dt));
        off.v.y -= 5.5 * dt;
        off.p.addScaledVector(off.v, dt);
        const y = (this.ground ?? -Infinity) + 0.05;
        if (off.p.y < y) {
          off.p.y = y;
          off.v.set(0, 0, 0);
        }
        loose = 1 - smooth(off.t, 2.2, 3.4);
        if (loose <= 0) this.flung.delete(i);
        else ringP.lerp(this.tmp2.copy(off.p).applyMatrix4(this.groupInv), loose);
      }
      // In the slow ring only one drop in three shows (the rest join the storm), so they glint rather than speckle.
      const few = leaf || i % 3 === 0 ? 1 : shield;
      const size = r.size * few * Math.max(loose, shield + (1 - shield) * Math.min(1, edge * 3)) * (1 - smooth(fade, 0.5, 1));
      if (leaf) {
        // Tumbling slowly in the ring, fast in the storm.
        this.quat.setFromAxisAngle(r.spin, t * (0.8 + 4 * shield) + r.u * 20 + (off ? 5 * Math.min(off.t, 1.4) : 0));
        this.mat.compose(ringP, this.quat, this.scl.setScalar(size * (1.4 + 0.5 * shield)));
      } else {
        // A drop drawn out along its flight: a round bead in the ring (its tail squashed away), a streak in the storm.
        this.quat.setFromUnitVectors(Z_AXIS, tangent);
        this.mat.compose(ringP, this.quat, this.scl.set(size * 0.8, size * 0.8, size * (0.3 + 5.5 * shield)));
      }
      if (leaf) this.leaves.setMatrixAt(i, this.mat);
      else this.drops.setMatrixAt(i - n.leaves, this.mat);
    }
    this.leaves.instanceMatrix.needsUpdate = true;
    this.drops.instanceMatrix.needsUpdate = true;
    // The drops catch its light.
    (this.drops.material as THREE.MeshStandardMaterial).emissive.copy(this.lightColor).multiplyScalar(0.18 + 0.3 * shield);
  }

  dispose(): void {
    this.mist.dispose();
    this.glow.dispose();
    for (const m of [this.heart, this.core, this.tendrils, this.veil, this.shell, this.patch, this.leaves, this.drops]) (m.material as THREE.Material).dispose();
    this.veil.geometry.dispose();
    this.patch.geometry.dispose();
    this.shell.geometry.dispose();
    this.leaves.geometry.dispose();
    for (const m of this.casters) (m.customDepthMaterial as THREE.Material).dispose();
    if (this.casters[0]) (this.casters[0].material as THREE.Material).dispose();
    this.roots.dispose();
    this.lightOff();
    this.group.removeFromParent();
  }
}
