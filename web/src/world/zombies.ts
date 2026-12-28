import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { BIG, HURLER, RUNNER, VARIANTS, type Horde } from '../../shared/zombies.mjs';
import type { ZombieAct, ZombieSample } from '../../shared/wire.mjs';
import { SCREEN, solid, view } from '../net/seeThrough';
import { netClock, Track } from '../net/track';
import { footstep, underFoot, type Surface } from '../footsteps';
import { sound } from '../sound';
import { paintball } from '../paintball';
import { daylight } from './daylight';
import { asFloats } from './drawAhead';
import { type Foot, type Landing, landings, passed } from './footfalls';
import { hitBoxMaterial } from './hitBox';
import { figureSplat, PAINT_SPLAT_GLSL, paintSheet, splatLook } from './paintOn';
import { figureShadowMesh } from './figureShadows';
import type { HordeBase, HordeKind } from './horde';
import { Clothes, type Crew, crewOfKind, type Dressed, figuresOf, type Look, printOf } from './zombieLook';
import type { Climbers, Climbing } from './climbers';
import type { Ended, Stones, StonesPage, Thrown } from './hurler';
import { HEAD_UP, PART_BONES, PARTS, Ragdoll, segmentOf, SEGS, type RagdollWorld } from './ragdoll';
import { Flinch, HIT, packSpot, partHit, skeletonOf, SPOT_GLSL, strengthOf, type Skeleton } from './flinch';
import { CLIMB_ROWS, REACH_S, Striker, strikeOf, STRIKES, SWIPE_S, THROW_ROWS } from './strikes';
import { among, type Said } from './throat';
import { VEST_GLSL } from './vest';
import { makeVoices, say } from './zombieVoice';

/**
 * On Medium and up they are drawn as real-looking people gone grey (world/horde.ts, fetched as a game begins): other
 * shapes and another material on the same instanced meshes, so all of the below holds for them too. So it does for the beach
 * crew (world/beach.ts, world/ward.ts: shared/crews.mjs says in which waves).
 *
 * The Zombies game's zombies on screen (shared/zombies.mjs runs them: the server together, the page
 * alone). Our own Blender models (tools/zombies.py, web/public/models/zombies.glb): four kinds and
 * a big one, each rigged, with their clips (walk, lurch, idle, flinch, fall; the runners'
 * sprint, the hoodie's own; the big one's stomp and pound) baked into the file; how they strike is
 * worked out here as it loads (world/strikes.ts). In the houses the
 * server says which floor one walks on (its tick's `y`); the page's own ground gives the exact height
 * there (a stair's step), and the figure eases up and down the steps.
 *
 * Cheap to draw: thirty zombies are a handful of draws. When the file loads, every clip of every
 * kind is sampled 30 times a second into one half-float picture of bone matrices (60 texels by
 * about 2,150 rows, 1 MB on the graphics card; values a few metres at most, so half floats hold
 * them). Each kind (and its simpler far version, used beyond LOD_FAR m) is one instanced mesh: the
 * vertex shader skins every zombie from that picture at its own frame, blending two frames (or two
 * clips, for a fifth of a second when it changes what it does). So a kind costs one draw however many
 * there are, and nothing per bone on the processor. They stay out of the ambient occlusion pass (its
 * plain material can't pose them: src/main.ts).
 *
 * Shooting them: each has two invisible hit boxes (body and head, the head's following its head
 * bone) like a player's. In paintball the paint sticks to the figure where it hit and moves with it:
 * the hit's spot on the posed body is found on the processor (the same matrices), turned back to the
 * figure's rest pose, and up to eight spots a zombie are painted by its fragment shader.
 *
 * Down: they go limp and fall as a ragdoll (world/ragdoll.ts), pushed a little the way the shot went
 * (a shotgun or a sniper more, a blast outward), against the ground, walls and steps; then they lie
 * still and fade. The fallen ones' bones are rows of their own at the bottom of the bone picture
 * (RAG_SLOTS of them), written as they fall and uploaded alone. At most RAG_AWAKE fall at once (the
 * oldest stops where it is); with no row free one plays its fall clip as before. One that is hit and
 * stays up takes the shot by where it lands (world/flinch.ts), on a row of its own too (JOLT_SLOTS),
 * with a short glow round the spot. In paintball they
 * vanish in a puff of paint. Each kind has a voice of its own, made in code like the game's other sounds
 * (world/zombieVoice.ts): one calls as it comes into the game, moans about where it is, growls as it lashes
 * out, grunts when it is hit; its feet are heard as they land (world/footfalls.ts).
 *
 * On their way up to a roof (world/climbers.ts, fetched when a game begins) they are drawn exactly where the game has them,
 * their hands and feet on the rungs and over the edge.
 *
 * The one that throws cobblestones (world/hurler.ts, fetched then too) is an overall in an orange vest: a mark behind the point
 * of its row for paint tells both materials (VEST).
 */

const URL_GLB = '/models/zombies.glb';
const KINDS = [...VARIANTS, 'big'];
const FPS = 30; // the clips are sampled this often
const LOD_FAR = 24; // m: beyond this, the simpler model
const SETS = 4; // sets of colours a kind has on Medium and up (world/horde.ts HORDE_SETS)
const MAX = 32; // zombies of one kind at once (the game keeps at most 45 up, shared/zombies.mjs crowdMax, over five kinds)
const SPOTS = 8; // paint spots per zombie
const SLOTS = 64; // zombies with paint at once (rows of the paint picture)
const BLEND = 0.18; // s to change from one clip to the next
/** The walking clips: played at the pace their feet keep on the ground (measured from the clip as it loads), so they don't slide. */
const WALKS = new Set(['Walk', 'Lurch', 'Stomp', 'Run']);
const LURCH_FROM = 0.95; // m/s: faster than this a regular zombie lurches (about its lurch's own pace)
const DASH_FROM = 2.3; // m/s: a walker faster than this is in its lunge
const RUN_FROM = 1.6; // m/s: faster than this a runner sprints (its run's own pace is about 3.2)
const VEST_AT = 0.97; // behind the point of aLook.w: one in an orange vest (else its set of colours, 0.125 to 0.875)
const FALL_FADE = 0.9; // s the fallen body takes to fade, from 2 s after the fall
const PUFF_S = 0.22; // s a beaten zombie takes to vanish in paintball
const RAG_SLOTS = 24; // fallen ones with a ragdoll pose of their own at once (rows of the bone picture, two each)
const RAG_AWAKE = [8, 5]; // ragdolls falling at once (desktop, phone or Low); the oldest stops where it is
const RAG_PASSES = [6, 3]; // the solver's passes a step (desktop, phone or Low)
const RAG_LIE = 3; // s a ragdoll lies before it fades (it needs about 1.5 s to come down)
const JOLT_SLOTS = [12, 5]; // hit ones with a pose of their own at once (desktop, phone or Low); any more play the flinch clip alone
const JOLT_FAR = 60; // m: beyond this nobody sees it
const SHOT_S = 0.8; // s someone else's shot is kept for the hurt it may cause
const GLOW_S = 0.13; // s the spot of a hit glows
const STRIKE_S = 1; // s a shot's push is kept for the fall it may cause (the server says so a little later)
/** How hard a shot pushes the one it beats (m/s, near where it hit): a shotgun or a sniper more. */
export const PUSH: Record<string, number> = { pistol: 1.8, rifle: 2.2, shotgun: 3.6, sniper: 4.2, bazooka: 3, turret: 1.6 };
const BIG_PUSH = 1.8; // the big one is heavier: pushed this much less
const OWN_S = 0.45; // s: hurt this soon after a shot of yours, it has taken it already (the server's word comes a moment later)
/** A point of bone `b` moved as `moves` has that bone (three rows of four numbers; null: not at all). */
const moveBy = (moves: Float32Array | null, b: number, p: THREE.Vector3): THREE.Vector3 => {
  if (!moves) return p;
  const o = b * 12;
  return p.set(moves[o] * p.x + moves[o + 1] * p.y + moves[o + 2] * p.z + moves[o + 3], moves[o + 4] * p.x + moves[o + 5] * p.y + moves[o + 6] * p.z + moves[o + 7], moves[o + 8] * p.x + moves[o + 9] * p.y + moves[o + 10] * p.z + moves[o + 11]);
};

type Clip = { row: number; frames: number; loop: boolean; duration: number; stride: number; falls: Landing[] };
interface Rig {
  /** First row of this mesh's clips in the picture, its bones */
  bones: THREE.Bone[];
  clips: Map<string, Clip>;
  /** Per row, per bone: the skinning matrix (12 numbers) and the bone's own place in the figure (16), for paint and the head box */
  skin: Float32Array;
  place: Float32Array;
  head: number;
  chest: number;
  /** Per bone, the ragdoll's part that moves it; the bones its points start on (-1: the file lacks one, no ragdoll) */
  seg: Uint8Array;
  parts: number[];
  /** The bones a hit moves (world/flinch.ts); null when the file lacks one */
  frame: Skeleton | null;
  /** To bake its climbing later (world/climbers.ts): its free rows, and its bones in the stance; null once done */
  later: { row: number; inverses: THREE.Matrix4[]; bind: THREE.Matrix4; shift: THREE.Matrix4; rest: { p: THREE.Vector3; q: THREE.Quaternion }[] } | null;
}

/** A fallen one's ragdoll: its solver, its rows in the bone picture, where it stood and its pose then. */
interface Rag {
  body: Ragdoll;
  slot: number;
  /** Its figure's place as it fell (the instance keeps it), and that turned over */
  inst: THREE.Matrix4;
  inv: THREE.Matrix4;
  /** Per model (near, far): each bone's skinning matrix as it fell (12 numbers a bone) */
  skins: Float32Array[];
  /** Whether its rows still need writing */
  dirty: boolean;
}

/** The last shot of yours that hit one: which way, how hard, where, when (this.clock). */
interface Strike {
  x: number;
  y: number;
  z: number;
  dx: number;
  dy: number;
  dz: number;
  power: number;
  at: number;
  blast: boolean;
}
interface Kind {
  meshes: [THREE.InstancedMesh, THREE.InstancedMesh];
  rigs: [Rig, Rig];
  /** The near mesh's rest positions and triangles, for finding where paint lands */
  rest: THREE.BufferAttribute;
  index: ArrayLike<number>;
  skinIndex: THREE.BufferAttribute;
  skinWeight: THREE.BufferAttribute;
  /** Height of the figure (m), for the hit boxes */
  height: number;
}

interface Spot {
  x: number;
  y: number;
  z: number;
  r: number;
  color: THREE.Color;
  /** The way the body faced there (rest pose), and the splat's cell and turn (world/paintOn.ts splatLook) */
  nx: number;
  ny: number;
  nz: number;
  look: number;
}

export interface ZombieState {
  id: number;
  kind: number;
  x: number;
  z: number;
  yaw: number;
  act: ZombieAct;
  hp: number;
  /** The floor it walks on (the server's tick, or the horde alone); null from a server before it */
  y?: number | null;
  /** One that throws cobblestones: 1; 2 as it throws (shared/wire.mjs) */
  stones?: 0 | 1 | 2;
}

interface Z extends ZombieState {
  /** Multiplayer: where the server had it (x, z, yaw, floor) */
  track: Track<null> | null;
  seen: number;
  y: number;
  /** The floor it walks on as the game has it (NaN: not told), the ground found under it there and where that was looked up */
  floor: number;
  ground: number;
  groundAt: [number, number];
  floorAt: number;
  /** Where it was drawn last frame (its speed comes from how far it went since) */
  lx: number;
  lz: number;
  speed: number;
  /** The most health seen on a big one (its line in the HUD) */
  most?: number;
  /** A walker in its lunge (shared/zombies.mjs lungeSpeed): groaned at once, once a lunge */
  dash?: boolean;
  /** What it plays: clip and time; the clip it changes from and when that began */
  clip: string;
  time: number;
  from: string;
  fromTime: number;
  blend: number;
  actAt: number;
  /** Which strike it does, how many it has done, and when the last one began */
  swipe: string;
  swipes: number;
  swungAt: number;
  phase: number;
  flash: number;
  fade: number;
  downAt: number;
  puffed: boolean;
  slot: number;
  spots: Spot[];
  hits: THREE.Group;
  head: THREE.Mesh;
  body: THREE.Mesh;
  groanIn: number;
  /** It hasn't been heard yet; when it last grunted (this.clock); s to the swish of the swipe it has begun */
  fresh: boolean;
  grunted: number;
  swing: number;
  /** What it walks on (the block's material) */
  mat?: string;
  /** The near model's rows and blend this frame (for the hit boxes and the paint), and which model is drawn */
  rowA: number;
  rowB: number;
  mix: number;
  lod: 0 | 1;
  /** Drawn at least once (its rows are real) */
  drawn: boolean;
  /** Fallen: its ragdoll (null: the fall clip); the last shot that hit it; who beat it (where they were) */
  rag: Rag | null;
  /** Hit and still up: its joints as the shots pushed them, on its row of the bone picture; and the spot of the last hit (packSpot) */
  jolt: Flinch | null;
  joltRow: number;
  spot: number;
  strike: Strike | null;
  killer: { x: number; z: number; w: string } | null;
  /** Where it is on a way up to a roof; and off the ground on one, or falling from it: as high as the game has it */
  climb: Climbing | null;
  aloft: boolean;
  /** One that throws: when its last stone left its hand (this.clock) */
  tossed: number;
}

const hitMaterial = hitBoxMaterial;
/** How much of the day's light the glow of a hit shows (world/daylight.ts): it lit them up white by night. */
const flashLight = { value: 1 };
/** The glow round the spot of a hit (vLook.x, from the vertex: SPOT_GLSL); by night a third of it, enough to see that it went in. */
const GLOW = 'totalEmissiveRadiance += vec3(0.4, 0.35, 0.27) * vLook.x * mix(0.3, 1.0, uFlashLight);';
const bodyBox = new THREE.BoxGeometry(0.55, 1.2, 0.45).translate(0, 0.6, 0);
const headBox = new THREE.SphereGeometry(0.17, 8, 6);

/** The skinning added to the standard material (and the shadow's), reading the bone picture at each zombie's frames. */
const SKIN_PARS = /* glsl */ `
#ifndef USE_SKINNING
attribute vec4 skinIndex;
attribute vec4 skinWeight;
#endif
attribute vec4 aAnim;
attribute vec4 aLook;
uniform highp sampler2D uBones;
varying vec3 vRest;
varying vec4 vLook;
mat4 zBone(float bone, float row) {
  ivec2 at = ivec2(int(bone) * 3, int(row));
  vec4 a = texelFetch(uBones, at, 0);
  vec4 b = texelFetch(uBones, at + ivec2(1, 0), 0);
  vec4 c = texelFetch(uBones, at + ivec2(2, 0), 0);
  return mat4(a.x, b.x, c.x, 0.0, a.y, b.y, c.y, 0.0, a.z, b.z, c.z, 0.0, a.w, b.w, c.w, 1.0);
}
mat4 zSkinAt(float row) {
  return zBone(skinIndex.x, row) * skinWeight.x + zBone(skinIndex.y, row) * skinWeight.y
    + zBone(skinIndex.z, row) * skinWeight.z + zBone(skinIndex.w, row) * skinWeight.w;
}
${SPOT_GLSL}`;
const SKIN_MATRIX = /* glsl */ `
mat4 zSkin = zSkinAt(aAnim.x) * (1.0 - aAnim.z) + zSkinAt(aAnim.y) * aAnim.z;
`;

/** The one that throws cobblestones wears an orange vest (world/vest.ts); by night its bands shine a little. */
const VEST = /* glsl */ `
float zShine = 0.0, zPx = length(fwidth(vRest));
if (fract(vLook.w) > ${((0.875 + VEST_AT) / 2).toFixed(3)}) {
  vec4 vest = zVest(vRest, vRestN, zPx, zShine);
  diffuseColor.rgb = mix(diffuseColor.rgb, vest.rgb, vest.a);
}
`;
const VEST_SHINE = 'totalEmissiveRadiance += zShine * diffuseColor.rgb * 0.3 * (1.0 - uFlashLight);';

const PAINT = /* glsl */ `
// Paintball: its paint spots, splats of the paint sheet laid on the body as it stood (so they move with it), as on the players (world/paintOn.ts).
float px = length(fwidth(vRest));
if (vLook.z > 0.5) {
  vec3 pn = normalize(vRestN);
  for (int i = 0; i < ${SPOTS}; i++) {
    if (float(i) >= vLook.z) break;
    vec4 s = texelFetch(uPaint, ivec2(i * 3, int(vLook.w)), 0);
    vec4 c = texelFetch(uPaint, ivec2(i * 3 + 1, int(vLook.w)), 0);
    vec4 o = texelFetch(uPaint, ivec2(i * 3 + 2, int(vLook.w)), 0);
    vec2 a = paintSplat(vRest, pn, px, s, o);
    diffuseColor.rgb = mix(diffuseColor.rgb, c.rgb * a.y, a.x);
  }
}
`;

function skinnedStandard(base: THREE.Material, bones: THREE.Texture, paint: THREE.Texture): THREE.MeshStandardMaterial {
  const src = base as THREE.MeshStandardMaterial;
  const m = new THREE.MeshStandardMaterial({ color: src.color ?? new THREE.Color('#ffffff'), map: src.map ?? null, vertexColors: !!src.vertexColors, roughness: src.roughness ?? 0.85, metalness: 0 });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uBones = { value: bones };
    shader.uniforms.uPaint = { value: paint };
    shader.uniforms.uPaintMap = { value: paintSheet() };
    shader.uniforms.uFlashLight = flashLight;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${SKIN_PARS}\nvarying vec3 vRestN;`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\nvRestN = objectNormal;\n${SKIN_MATRIX}\nobjectNormal = normalize(mat3(zSkin) * objectNormal);\nvRest = position;\nvLook = aLook;\nvLook.x *= zHitGlow(position, aAnim.w);`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed = (zSkin * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
uniform highp sampler2D uPaint;
uniform float uFlashLight;
varying vec3 vRest;
varying vec3 vRestN;
varying vec4 vLook;
${VEST_GLSL}
${PAINT_SPLAT_GLSL}`)
      // Fading out (fallen), or standing between the camera and you: a screen, so no sorting is needed.
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>${SCREEN('vLook.y')}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
${VEST}
${PAINT}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${GLOW}\n${VEST_SHINE}`);
  };
  m.customProgramCacheKey = () => 'zombie-skin';
  return m;
}

function skinnedDepth(bones: THREE.Texture): THREE.MeshDepthMaterial {
  const m = new THREE.MeshDepthMaterial();
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uBones = { value: bones };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${SKIN_PARS}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${SKIN_MATRIX}\ntransformed = (zSkin * vec4(transformed, 1.0)).xyz;\nvRest = position;\nvLook = aLook;`);
  };
  m.customProgramCacheKey = () => 'zombie-depth';
  return m;
}

/**
 * How the zombies sound by how close they are: groans more often and louder the nearer they come (on
 * top of the panner's own fall-off), from where they stand. Quiet past FAR_SOUND, and nothing past
 * HEAR, but for the call of one that has just come into the game (CALL): you know where they come from
 * before you see them. Runners puff as they sprint, the big one groans low and thumps; close by, their
 * feet are heard as they land. Never a scream: it is a family game. At most VOICES sounds at once, TALK of
 * them voices (but the growl before a swipe always), softer the more there are, and GROANS groans a second.
 */
const HEAR = 40; // m
const CALL = 50; // m: a new one's call is heard this far (they come in at 15 to 44 m)
const CALL_GAP = 0.7; // s between two calls: a wave comes in as a few voices, not as a choir
const FAR_SOUND = 30; // m: from here on the slowest and quietest
const VOICES = 7;
const TALK = 4;
const GROANS = 3;
const STEPS_NEAR = 11; // m: feet heard this close
const PRINTS_NEAR = 36; // m: and their prints in the snow seen
const TOE = 0.17; // m from the ankle to the ball of the foot
const GRUNT_GAP = 0.7; // s: one hit again sooner stays quiet
const SWING = 0.32; // s into a swipe its arm comes round (it lands at 0.45: world/strikes.ts, shared/zombies.mjs impact)
const AT_YOU = 1.4; // s after a swipe began it stays bent at you when it stands (world/strikes.ts reach)
const ONCE = new Set<string>(['Attack', 'Pound', 'Flinch', 'Fall', 'Throw', ...STRIKES]); // played once, from when it began to do it
const POUND = 0.78; // s into the big one's pound its fists are on the ground (bigImpact)

/** Of a zombie between the camera and you this much is drawn (net/seeThrough.ts): you see it, and yourself. */
const AT_BACK = 0.4;

/** 0 far off .. 1 right next to you. */
const nearness = (d: number) => Math.max(0, Math.min(1, 1 - (d - 2) / (FAR_SOUND - 2)));

/** Seconds to a zombie's next groan at distance `d`: about every 9 s far off, every 2 s close by (runners more often, the big one less). */
export function groanGap(d: number, kind: number): number {
  const n = nearness(d);
  const [far, near] = kind === BIG ? [10, 3] : kind === RUNNER ? [7, 1.4] : [9, 2.1];
  return (far + (near - far) * n) * (0.75 + Math.random() * 0.5);
}

/** A soft groan, made in code: a low buzz through a vowel-like filter, sliding down. `near` (0..1) makes it a little louder; the big one lower, a runner shorter and higher. */
function groan(at: THREE.Vector3, kind: number, near: number): number {
  const big = kind === BIG;
  const run = kind === RUNNER;
  const ctx = sound.context();
  const dest = sound.at(at.x, at.y + 1.5, at.z, big ? 5 : 3, true, 'walls');
  if (!ctx || !dest) return 0;
  const t = ctx.currentTime;
  const len = run ? 0.4 + Math.random() * 0.2 : 0.7 + Math.random() * 0.5;
  const f0 = (big ? 62 : run ? 120 : 95) * (0.9 + Math.random() * 0.25);
  const o = ctx.createOscillator();
  o.type = 'sawtooth';
  o.frequency.setValueAtTime(f0, t);
  o.frequency.linearRampToValueAtTime(f0 * 1.12, t + len * 0.35); // "uuu-uh"
  o.frequency.exponentialRampToValueAtTime(f0 * 0.75, t + len);
  const wob = ctx.createOscillator();
  wob.frequency.value = 5 + Math.random() * 2;
  const wobGain = ctx.createGain();
  wobGain.gain.value = f0 * 0.04;
  wob.connect(wobGain).connect(o.frequency);
  const f = ctx.createBiquadFilter();
  f.type = 'bandpass';
  f.Q.value = 3;
  f.frequency.setValueAtTime(big ? 420 : 560, t);
  f.frequency.linearRampToValueAtTime(big ? 330 : 430, t + len);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime((big ? 0.32 : 0.2) * (0.6 + 0.6 * near), t + 0.12);
  g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  o.connect(f).connect(g).connect(dest);
  o.start(t);
  wob.start(t);
  o.stop(t + len + 0.05);
  wob.stop(t + len + 0.05);
  return len;
}

/** A runner's puff: two quick breaths of soft noise, "hff-hff", from where it runs. */
function huff(at: THREE.Vector3, near: number): number {
  const ctx = sound.context();
  const dest = sound.at(at.x, at.y + 1.5, at.z, 3, true, 'walls');
  if (!ctx || !dest) return 0;
  const t = ctx.currentTime;
  const buf = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 0.12), ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * Math.sin((Math.PI * i) / data.length) ** 2;
  for (const k of [0, 0.19]) {
    const n = ctx.createBufferSource();
    n.buffer = buf;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 1.2;
    f.frequency.value = 900 + Math.random() * 300;
    const g = ctx.createGain();
    g.gain.value = 0.12 * (0.6 + 0.6 * near);
    n.connect(f).connect(g).connect(dest);
    n.start(t + k);
  }
  return 0.35;
}

/** The thump under the big one's step. */
function thud(at: THREE.Vector3): void {
  const ctx = sound.context();
  const dest = sound.at(at.x, at.y + 0.1, at.z, 2, true, 'walls');
  if (!ctx || !dest) return;
  const t = ctx.currentTime;
  const o = ctx.createOscillator();
  o.frequency.setValueAtTime(70, t);
  o.frequency.exponentialRampToValueAtTime(38, t + 0.18);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.4, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
  o.connect(g).connect(dest);
  o.start(t);
  o.stop(t + 0.25);
}

/** The pitch (Hz) and loudness of a sole dragged over each ground. */
const SCRAPE: Record<Surface, readonly [number, number]> = {
  stone: [1500, 0.16], tile: [2300, 0.12], gravel: [1100, 0.24], wood: [900, 0.14], carpet: [420, 0.1], metal: [2600, 0.12], grass: [620, 0.14], water: [700, 0.2], swim: [500, 0.1], snow: [1300, 0.13],
};

/** A foot dragged over `on` for `len` s: a rough rub that catches a few times on the way. */
function scrape(at: THREE.Vector3, on: Surface, len: number): number {
  const ctx = sound.context();
  const dest = sound.at(at.x, at.y + 0.1, at.z, 1.5, true, 'walls');
  if (!ctx || !dest) return 0;
  const t = ctx.currentTime;
  const buf = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * len), ctx.sampleRate);
  const data = buf.getChannelData(0);
  let grip = 0.6, to = 0.6;
  for (let i = 0; i < data.length; i++) {
    if (i % 900 === 0) to = 0.25 + 0.75 * Math.random();
    grip += (to - grip) * 0.004;
    data[i] = (Math.random() * 2 - 1) * grip * Math.min(1, i / (0.05 * ctx.sampleRate)) * Math.min(1, (data.length - i) / (0.08 * ctx.sampleRate));
  }
  const n = ctx.createBufferSource();
  n.buffer = buf;
  const f = ctx.createBiquadFilter();
  f.type = 'bandpass';
  f.Q.value = 0.8;
  f.frequency.value = SCRAPE[on][0] * (0.9 + Math.random() * 0.2);
  const g = ctx.createGain();
  g.gain.value = SCRAPE[on][1];
  n.connect(f).connect(g).connect(dest);
  n.start(t);
  return len;
}

/** A swipe's swish (noise through a sweeping filter), or the big one's pound (a low thump). */
function swish(at: THREE.Vector3, big: boolean): void {
  const ctx = sound.context();
  const dest = sound.at(at.x, at.y + 1, at.z, 3);
  if (!ctx || !dest) return;
  const t = ctx.currentTime;
  if (big) {
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(80, t);
    o.frequency.exponentialRampToValueAtTime(34, t + 0.4);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.8, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
    o.connect(g).connect(dest);
    o.start(t);
    o.stop(t + 0.55);
    return;
  }
  const buf = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 0.25), ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * Math.sin((Math.PI * i) / data.length);
  const n = ctx.createBufferSource();
  n.buffer = buf;
  const f = ctx.createBiquadFilter();
  f.type = 'bandpass';
  f.Q.value = 1.5;
  f.frequency.setValueAtTime(600, t);
  f.frequency.exponentialRampToValueAtTime(2400, t + 0.22);
  const g = ctx.createGain();
  g.gain.value = 0.22;
  n.connect(f).connect(g).connect(dest);
  n.start(t);
}

/** A soft thump where one falls. */
function flump(at: THREE.Vector3): void {
  const ctx = sound.context();
  const dest = sound.at(at.x, at.y, at.z, 3);
  if (!ctx || !dest) return;
  const t = ctx.currentTime;
  const o = ctx.createOscillator();
  o.frequency.setValueAtTime(120, t);
  o.frequency.exponentialRampToValueAtTime(45, t + 0.25);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.35, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
  o.connect(g).connect(dest);
  o.start(t);
  o.stop(t + 0.32);
}

/**
 * A soft shadow on the ground under each zombie, lying away from the sun (world/figureShadows.ts), all in one
 * instanced draw; its height in the y scale. The zombies cast no real-time shadow: skinned again in the sun's shadow
 * pass, thirty of them cost about 1.7 ms on Low.
 */
function shadowPatches(n: number): THREE.InstancedMesh {
  return figureShadowMesh(n, 0.34);
}

const _m = new THREE.Matrix4();
const _n = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _s = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
/** A row of the bone picture that is written later */
const NOTHING = new Float32Array(0);
/** Bone `b` as it stands now: its place in its figure's own space (into _n), and its skinning as a row of the picture has it: the three rows of four. */
function skinOf(b: THREE.Object3D, shift: THREE.Matrix4, inverse: THREE.Matrix4, bind: THREE.Matrix4): number[] {
  _n.copy(shift).multiply(b.matrixWorld);
  const e = _m.copy(_n).multiply(inverse).multiply(bind).elements; // column-major
  return [e[0], e[4], e[8], e[12], e[1], e[5], e[9], e[13], e[2], e[6], e[10], e[14]];
}

export class Zombies {
  readonly group = new THREE.Group();
  /** A foot of one near by lands at (x, y, z), pointing along `yaw` (a camera's), `size` times a grown man's, on `mat`: its print in the snow (main.ts) */
  onTread: ((x: number, y: number, z: number, yaw: number, size: number, left: boolean, mat: string | undefined) => void) | null = null;
  /** The hit boxes, a group of their own (raycast by the weapon) */
  readonly hits = new THREE.Group();
  /** Resolves when the models are in (false if they couldn't be loaded) */
  readonly ready: Promise<boolean>;
  private kinds: Kind[] = [];
  private zs = new Map<number, Z>();
  private boneTex: THREE.DataTexture | null = null;
  private paintTex: THREE.DataTexture;
  private paintData = new Uint16Array(SPOTS * 3 * 4 * SLOTS);
  private freeSlots = Array.from({ length: SLOTS }, (_, i) => SLOTS - 1 - i);
  private pose = [0, 0, 0, 0];
  private patches = shadowPatches(MAX * 2);
  private clock = 0;
  private groans = 0; // groans started in the last second, at most GROANS
  private groanClock = 0;
  /** When each sound playing now ends (this.clock): at most VOICES at once */
  private voices: number[] = [];
  /** Sounds asked for since the page began, by kind and how near (for the checks in the dev build; counted with no sound too) */
  readonly heard = { call: 0, groanNear: 0, groanFar: 0, huff: 0, growl: 0, hit: 0, sigh: 0, step: 0, scrape: 0, skipped: 0 };
  /** When the last new one called; a game is about to begin (bringHorde): its voices are made */
  private calledAt = -9;
  private soon = false;
  /** A zombie fell (in paintball: vanished) here: for the puff */
  onVanish: (at: THREE.Vector3) => void = () => {};
  /** Someone else's shot met one: where, and which way it went (the dust it knocks out: world/effects.ts zombieHit) */
  onStruck: (at: THREE.Vector3, way: THREE.Vector3) => void = () => {};
  /** The bone picture's numbers (half floats), a row's length in them, and the first ragdoll row */
  private boneData = new Uint16Array(0);
  private rowFloats = 0;
  private ragRow = 0;
  /** The first of the hit ones' rows (JOLT_SLOTS), the free ones, and room for a figure's joints, skinning and moves */
  private joltRow = 0;
  private freeJolts = Array.from({ length: JOLT_SLOTS[0] }, (_, i) => JOLT_SLOTS[0] - 1 - i);
  private joints = new Float32Array(0);
  private skinNow = new Float32Array(0);
  private moves = new Float32Array(0);
  private boneUp = false;
  private freeRags = Array.from({ length: RAG_SLOTS }, (_, i) => RAG_SLOTS - 1 - i);
  /** Phone or Low: fewer ragdolls falling at once, fewer passes */
  private lite = 0;
  private frames = new Float32Array(SEGS * 16);
  private segK = new Float32Array(SEGS * 16);

  /**
   * `world`: the blocks a fallen one lands on and against (world/collision.ts); `cheap`: whether to
   * spare the processor (a phone, or Low): fewer ragdolls falling at once, fewer passes; `drawn`: draws what came in during the
   * game once where nobody sees it (world/drawAhead.ts).
   */
  constructor(private floorAt: (x: number, z: number, y: number) => { y: number; mat?: string }, private world?: RagdollWorld, private cheap: () => boolean = () => false, private renderer?: THREE.WebGLRenderer, private compile?: (root: THREE.Object3D) => Promise<unknown>, private drawn?: (root: THREE.Object3D) => Promise<unknown>) {
    this.group.name = 'zombies';
    this.group.add(this.patches);
    this.hits.name = 'zombie-hits';
    this.paintTex = new THREE.DataTexture(this.paintData, SPOTS * 3, SLOTS, THREE.RGBAFormat, THREE.HalfFloatType);
    this.paintTex.minFilter = this.paintTex.magFilter = THREE.NearestFilter;
    this.paintTex.generateMipmaps = false;
    this.paintTex.needsUpdate = true;
    this.ready = new GLTFLoader().loadAsync(URL_GLB).then(
      (gltf) => {
        this.build(gltf);
        return true;
      },
      (e) => {
        console.warn('zombies: models not loaded', e);
        return false;
      },
    );
  }

  /** Every kind's meshes, its clips sampled into the bone picture, and an instanced mesh per kind and distance. */
  private build(gltf: { scene: THREE.Group; animations: THREE.AnimationClip[] }): void {
    const scene = gltf.scene;
    scene.updateMatrixWorld(true);
    const mixer = new THREE.AnimationMixer(scene);
    const rows: Float32Array[] = [];
    let row = 0;
    let width = 0;
    const pending: { kind: number; meshes: THREE.SkinnedMesh[]; rigs: Rig[]; height: number }[] = [];
    // Every bone's rest pose, put back before each clip is sampled (a bone a clip doesn't move keeps its rest).
    const rest: { o: THREE.Object3D; p: THREE.Vector3; q: THREE.Quaternion; s: THREE.Vector3 }[] = [];
    scene.traverse((o) => {
      if ((o as THREE.Bone).isBone) rest.push({ o, p: o.position.clone(), q: o.quaternion.clone(), s: o.scale.clone() });
    });
    const toRest = () => rest.forEach((r) => {
      r.o.position.copy(r.p);
      r.o.quaternion.copy(r.q);
      r.o.scale.copy(r.s);
    });
    KINDS.forEach((name, k) => {
      // The kind's top node (its armature and both models under it).
      const root = scene.children.find((o) => o.name === `zombie_${name}`) ?? scene.getObjectByName(`zombie_${name}`);
      const skinned: THREE.SkinnedMesh[] = [];
      root?.traverse((o) => {
        if ((o as THREE.SkinnedMesh).isSkinnedMesh) skinned.push(o as THREE.SkinnedMesh);
      });
      const near = skinned.find((m) => !/lod/i.test(m.name)) ?? skinned[0];
      const far = skinned.find((m) => /lod/i.test(m.name)) ?? near;
      if (!near) throw new Error(`zombies.glb: no zombie_${name}`);
      // Its clips: '<kind>_Walk' (or 'Armature|<kind>_Walk' and the like), by the name after the kind.
      const clips = new Map<string, THREE.AnimationClip>();
      for (const c of gltf.animations) {
        const m = new RegExp(`(?:^|[|_])${name}[_|](\\w+)$`).exec(c.name);
        if (m) clips.set(m[1], c);
      }
      // The figure's feet to the origin (it may stand anywhere in the file), from its rest pose.
      const box = new THREE.Box3();
      const pos = near.geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) box.expandByPoint(_v.fromBufferAttribute(pos, i).applyMatrix4(near.bindMatrix));
      const shift = new THREE.Matrix4().makeTranslation(-(box.min.x + box.max.x) / 2, -box.min.y, -(box.min.z + box.max.z) / 2);
      const rig = (mesh: THREE.SkinnedMesh): Rig => {
        const bones = mesh.skeleton.bones;
        width = Math.max(width, bones.length * 3);
        const r: Rig = { bones, clips: new Map(), skin: new Float32Array(0), place: new Float32Array(0), head: -1, chest: -1, seg: new Uint8Array(bones.length), parts: [], frame: skeletonOf(bones.map((b) => b.name), bones.map((b) => bones.indexOf(b.parent as THREE.Bone))), later: null };
        // By the bone's own name: the loader drops its dot and numbers repeated names ('Head_2', 'FootL_3').
        const named = (re: RegExp) => bones.findIndex((b) => re.test(b.name.replace(/_\d+$/, '')));
        r.head = named(/^head$/i);
        r.chest = named(/^chest$/i);
        // The ragdoll's parts and points on this skeleton.
        bones.forEach((b, i) => (r.seg[i] = segmentOf(b.name)));
        r.parts = PART_BONES.map((n) => bones.findIndex((b) => b.name.replace(/_\d+$/, '').replace(/[._\s]/g, '').toLowerCase() === n));
        const skin: number[] = [];
        const place: number[] = [];
        // Its strikes and the stance between them, on its own skeleton from the walk's stance the swipe in the file begins in (world/strikes.ts).
        const swipe = clips.get('Attack');
        let striker: Striker | null = null;
        if (swipe) {
          toRest();
          const stance = mixer.clipAction(swipe).reset().play();
          mixer.setTime(0);
          scene.updateMatrixWorld(true);
          striker = Striker.of(bones, mesh.skeleton.boneInverses);
          if (striker) r.later = { row: 0, inverses: mesh.skeleton.boneInverses, bind: mesh.bindMatrix, shift, rest: bones.map((b) => ({ p: b.position.clone(), q: b.quaternion.clone() })) };
          stance.stop();
        }
        /** The bones as they stand now: a row of the picture. */
        const sample = (each?: (i: number) => void): void => {
          const line = new Float32Array(bones.length * 12);
          bones.forEach((b, i) => {
            const rowsOf = skinOf(b, shift, mesh.skeleton.boneInverses[i], mesh.bindMatrix);
            place.push(..._n.elements);
            skin.push(...rowsOf);
            line.set(rowsOf, i * 12);
            each?.(i);
          });
          rows.push(line);
          row++;
        };
        if (striker) {
          const own = (name: string, frames: number, duration: number, loop: boolean, pose: (t: number) => void) => {
            r.clips.set(name, { row, frames, loop, duration, stride: 0, falls: [] });
            for (let f = 0; f < frames; f++) {
              pose(loop ? (f * duration) / frames : Math.min(duration, f / FPS));
              sample();
            }
          };
          for (const what of STRIKES) own(what, Math.ceil(SWIPE_S * FPS) + 1, SWIPE_S, false, (t) => striker.strike(what, t));
          own('Reach', Math.round(REACH_S * FPS / 2), REACH_S, true, (t) => striker.reach(t));
        }
        for (const [clipName, clip] of clips) {
          if (striker && clipName === 'Attack') continue; // it strikes its own way
          const loop = !ONCE.has(clipName);
          const frames = loop ? Math.max(2, Math.round(clip.duration * FPS)) : Math.max(2, Math.ceil(clip.duration * FPS) + 1);
          const entry: Clip = { row, frames, loop, duration: clip.duration, stride: 0, falls: [] };
          r.clips.set(clipName, entry);
          const foot = named(/^foot\.?l$/i), other = named(/^foot\.?r$/i);
          const feet: Foot[] = []; // the left foot each frame
          const right: Foot[] = [];
          toRest();
          const action = mixer.clipAction(clip);
          // A clip that plays once holds its last frame (repeating, its end would be its start again).
          if (!loop) {
            action.setLoop(THREE.LoopOnce, 1);
            action.clampWhenFinished = true;
          }
          action.reset().play();
          for (let f = 0; f < frames; f++) {
            const t = loop ? (f * clip.duration) / frames : Math.min(clip.duration, f / FPS);
            mixer.setTime(t);
            scene.updateMatrixWorld(true);
            sample((i) => {
              if (i !== foot && i !== other) return;
              const f = _n.elements, toe = TOE / Math.hypot(f[4], f[5], f[6]); // the bone runs from the ankle to the ball of the foot
              (i === foot ? feet : right).push({ ankle: f[13], toe: f[13] + f[5] * toe, along: f[14], across: f[12] });
            });
          }
          action.stop();
          // A walk in place: while a foot is planted (at its lowest) it goes back at the pace the figure
          // walks; that pace over the loop's length is how far the loop carries it.
          if (WALKS.has(clipName) && feet.length > 2) {
            entry.falls = [...landings(feet), ...landings(right)];
            const low = Math.min(...feet.map((f) => f.ankle)) + 0.012;
            let back = 0;
            let steps = 0;
            for (let f = 0; f < feet.length; f++) {
              const [a, b] = [feet[f], feet[(f + 1) % feet.length]];
              if (a.ankle > low || b.ankle > low) continue;
              back += a.along - b.along;
              steps++;
            }
            if (steps > 0 && back > 0) entry.stride = (back / steps) * frames;
            // The file says it (tools/zombies.py): exact, where a limp's feet are hardly ever flat.
            const way = Number(clip.userData?.way);
            if (way > 0) entry.stride = way;
          }
        }
        if (r.later) {
          r.later.row = row;
          for (let i = 0; i < CLIMB_ROWS + (k === HURLER ? THROW_ROWS : 0); i++) rows.push(NOTHING), row++;
        }
        r.skin = new Float32Array(skin);
        r.place = new Float32Array(place);
        return r;
      };
      const r0 = rig(near);
      const same = far === near || (far.skeleton.bones.length === near.skeleton.bones.length && far.skeleton.bones.every((b, i) => b === near.skeleton.bones[i]) && far.bindMatrix.equals(near.bindMatrix));
      const r1 = same ? r0 : rig(far);
      pending.push({ kind: k, meshes: [near, far], rigs: [r0, r1], height: box.max.y - box.min.y });
    });
    // One picture for all of them: a row per frame, three texels per bone (the matrix's three rows of
    // four numbers, in RGBA), as half floats. `width` is in texels: the most bones of any kind, times 3.
    // Below the clips, two rows for each ragdoll (its near and far model), written as it falls, and one for each hit one.
    const rowFloats = width * 4;
    const tall = row + RAG_SLOTS * 2 + JOLT_SLOTS[0];
    const out = new Uint16Array(rowFloats * tall);
    rows.forEach((line, y) => {
      for (let i = 0; i < line.length; i++) out[y * rowFloats + i] = THREE.DataUtils.toHalfFloat(line[i]);
    });
    this.boneData = out;
    this.rowFloats = rowFloats;
    this.ragRow = row;
    this.joltRow = row + RAG_SLOTS * 2;
    this.joints = new Float32Array(width);
    this.skinNow = new Float32Array(rowFloats);
    this.moves = new Float32Array(rowFloats);
    this.boneTex = new THREE.DataTexture(out, width, tall, THREE.RGBAFormat, THREE.HalfFloatType);
    this.boneTex.minFilter = this.boneTex.magFilter = THREE.NearestFilter;
    this.boneTex.generateMipmaps = false;
    this.boneTex.needsUpdate = true;
    // Once it is up, only a ragdoll's rows are sent again (before that, a range would send only those).
    this.boneTex.onUpdate = () => (this.boneUp = true);
    for (const p of pending) {
      const meshes = p.meshes.map((src, lod) => {
        const geo = new THREE.BufferGeometry();
        for (const a of ['position', 'normal', 'color', 'uv', 'skinIndex', 'skinWeight']) if (src.geometry.attributes[a]) geo.setAttribute(a, src.geometry.attributes[a]);
        geo.setIndex(src.geometry.index);
        geo.setAttribute('aAnim', new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage));
        geo.setAttribute('aLook', new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage));
        // Its bounds hold any pose (lying down too): the rest pose's ball, made bigger.
        geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, p.height * 0.5, 0), p.height * 1.15);
        const mesh = new THREE.InstancedMesh(geo, skinnedStandard(src.material as THREE.Material, this.boneTex!, this.paintTex), MAX);
        mesh.customDepthMaterial = skinnedDepth(this.boneTex!);
        mesh.count = 0;
        mesh.castShadow = false; // a patch on the ground instead (shadowPatches)
        mesh.receiveShadow = true;
        mesh.userData.ignoreRay = true;
        mesh.userData.noAO = true;
        mesh.raycast = () => {};
        mesh.name = `zombies-${KINDS[p.kind]}-${lod}`;
        this.group.add(mesh);
        return mesh;
      }) as unknown as [THREE.InstancedMesh, THREE.InstancedMesh];
      const near = p.meshes[0].geometry;
      this.kinds[p.kind] = {
        meshes, rigs: p.rigs as [Rig, Rig], rest: near.attributes.position as THREE.BufferAttribute, index: near.index?.array ?? Array.from({ length: near.attributes.position.count }, (_, i) => i),
        skinIndex: near.attributes.skinIndex as THREE.BufferAttribute, skinWeight: near.attributes.skinWeight as THREE.BufferAttribute, height: p.height,
      };
    }
  }

  /** On Medium and up: real-looking zombies (world/horde.ts), fetched when a game's first zombie comes, worn from when their shaders are built. */
  private horde: HordeKind[] | null = null;
  private hordeJob: Promise<void> | null = null;
  private hordeBase: HordeBase | null = null;
  private look = 'plain'; // the usual ones, and the crews over them (wear)
  private nearM = LOD_FAR;
  /** Per kind, its plain shapes, material and rest pose, for when the preset goes down to Low. */
  private plain: { shapes: THREE.BufferGeometry[]; materials: THREE.Material[] }[] = [];

  /** How they climb up to the roofs (world/climbers.ts), fetched as a game begins: its poses go into the rows kept for them, a skeleton at a time. */
  private climbers: Climbers | null = null;
  private climbJob: Promise<void> | null = null;
  private bringClimbers(): void {
    this.climbJob ??= Promise.all([import('./climbers'), import('./hurler').catch(() => null), this.ready]).then(async ([m, h, ok]) => {
      if (!ok || !this.boneTex) return;
      const k = this.kinds[HURLER], [thrower] = k.rigs, own = thrower.later;
      for (const r of new Set(this.kinds.flatMap((q) => q.rigs))) {
        this.bakeLater(m, k.rigs.includes(r) ? h : null, r);
        await new Promise((next) => setTimeout(next, 0));
      }
      this.climbers = new m.Climbers();
      if (h && own && thrower.clips.has('Throw')) await this.bringStones(h, k, own);
    }).catch((e) => console.warn('zombies: their climbing not loaded', e));
  }

  /** The cobblestones of the ones who throw, and the sack on their backs (world/hurler.ts); its shader ready before the first one comes. */
  private stones: Stones | null = null;
  private loadAt = { hand: 0, takes: 0, leaves: 0 };
  private hears: { rub(at: THREE.Vector3, loud?: number): void } | null = null;
  private async bringStones(h: typeof import('./hurler'), k: Kind, { inverses, bind }: NonNullable<Rig['later']>): Promise<void> {
    const r = k.rigs[0], hand = r.bones.findIndex((b) => /^hand[._ ]?r$/i.test(b.name.replace(/_\d+$/, '')));
    const arm = r.bones.findIndex((b) => /^upperarm[._ ]?r$/i.test(b.name.replace(/_\d+$/, '')));
    const at = (b: number) => inverses[b].clone().multiply(bind).invert(); // where a bone is at rest, in its shape's own space
    if (hand < 0 || arm < 0 || r.chest < 0) return;
    const look = this.look;
    const stones = new h.Stones(this.boneTex!, { points: k.rest, chest: at(r.chest), hand: at(hand), shoulder: at(arm).elements[13], bones: { chest: r.chest, hand } }, this.stonesTo, !this.cheap());
    this.group.add(stones.mesh);
    if (this.compile) {
      const stand = new THREE.Group(), one = new THREE.InstancedMesh(stones.mesh.geometry, stones.mesh.material, 1);
      one.receiveShadow = true;
      one.frustumCulled = false;
      stand.add(one);
      await this.compile(stand);
    }
    this.loadAt = { hand, takes: h.TAKES, leaves: h.LEAVES };
    this.hears = h;
    this.stones = stones;
    if (look !== this.look) stones.refit(k.rest);
  }

  /** What a stone needs of the page: what it can break on, its dust, and what else comes of it (main.ts) */
  stonesTo: StonesPage | null = null;

  /** Stone `s.n` leaves the hand of the one who throws it (the server's 'zstone', or the horde alone). */
  threw(s: Thrown): void {
    const z = this.zs.get(s.by), hand = z && !z.downAt ? this.inHand(z) : null;
    if (z) z.tossed = this.clock;
    this.stones?.throw(s, hand);
  }
  /** Stone `n` ended before what stands in its way: on a player, on another zombie, or shot. Gives where it was thrown from. */
  stoneEnds(n: number, how: Ended, at: { x: number; y: number; z: number } | null): { x: number; z: number } | null {
    return this.stones?.stop(n, how, at) ?? null;
  }
  /** The stone a ray meets before `max` m (its number, and where), or null. */
  stoneOn(ray: THREE.Ray, max: number, out: THREE.Vector3): number | null {
    return this.stones?.at(ray, max, out) ?? null;
  }
  /** Your shot broke stone `n`: it does so at once; it is back if the server doesn't say so too (stoneEnds). */
  shootStone(n: number): void {
    this.stones?.hit(n);
  }

  /** Where the stone in its hand is drawn now. */
  private inHand(z: Z): THREE.Vector3 | null {
    const rig = this.kinds[z.kind]?.rigs[0], g = this.stones?.grip;
    if (!rig || !g || !z.drawn) return null;
    const p = rig.place, o = ((z.rowA - this.firstRow(rig)) * rig.bones.length + this.loadAt.hand) * 16;
    if (o < 0 || o + 15 >= p.length) return null;
    const at = new THREE.Vector3(p[o] * g.x + p[o + 4] * g.y + p[o + 8] * g.z + p[o + 12], p[o + 1] * g.x + p[o + 5] * g.y + p[o + 9] * g.z + p[o + 13], p[o + 2] * g.x + p[o + 6] * g.y + p[o + 10] * g.z + p[o + 14]);
    return at.applyAxisAngle(UP, z.yaw).add(_v.set(z.x, z.y, z.z));
  }
  /** Whether it has a stone in its hand: not from when one left it till it has the next one out of its sack. */
  private holds(z: Z): boolean {
    return !z.downAt && this.clock - z.tossed > (z.clip === 'Throw' ? this.loadAt.takes - this.loadAt.leaves : 1);
  }

  /** Bakes what is worked out on `r`'s own skeleton as a game begins, from its stance, into the rows kept for it: its climbing, and with `h` its throw. */
  private bakeLater({ Climber, CLIPS, ROWS }: typeof import('./climbers'), h: typeof import('./hurler') | null, r: Rig): void {
    if (!r.later || !this.boneTex || ROWS > CLIMB_ROWS) return;
    const { row, inverses, bind, shift, rest } = r.later;
    const n = r.bones.length;
    r.bones.forEach((b, i) => {
      b.position.copy(rest[i].p);
      b.quaternion.copy(rest[i].q);
    });
    let top: THREE.Object3D = r.bones[0];
    while (top.parent) top = top.parent;
    top.updateMatrixWorld(true);
    const figure = Climber.of(r.bones, inverses, new THREE.Vector3().setFromMatrixPosition(shift).negate());
    const thrower = h && Striker.of(r.bones, inverses);
    if (!figure) return;
    // Its rows follow those of its other clips: so do its numbers.
    const more = thrower ? CLIMB_ROWS + THROW_ROWS : ROWS;
    const skin = new Float32Array(r.skin.length + more * n * 12), place = new Float32Array(r.place.length + more * n * 16);
    skin.set(r.skin);
    place.set(r.place);
    let [s, p, y] = [r.skin.length, r.place.length, row];
    const sample = (): void => {
      r.bones.forEach((b, i) => {
        const line = skinOf(b, shift, inverses[i], bind);
        place.set(_n.elements, p);
        skin.set(line, s);
        for (let c = 0; c < 12; c++) this.boneData[y * this.rowFloats + i * 12 + c] = THREE.DataUtils.toHalfFloat(line[c]);
        p += 16;
        s += 12;
      });
      y++;
    };
    figure.bake(sample);
    if (h && thrower) {
      const skip = CLIMB_ROWS - ROWS;
      [s, p, y] = [s + skip * n * 12, p + skip * n * 16, row + CLIMB_ROWS];
      h.bakeThrow(thrower, sample);
      r.clips.set('Throw', { row: row + CLIMB_ROWS, frames: THROW_ROWS, loop: false, duration: h.THROW_S, stride: 0, falls: [] });
    }
    r.skin = skin;
    r.place = place;
    r.later = null;
    for (const [name, first, frames, loop] of CLIPS) r.clips.set(name, { row: row + first, frames, loop, duration: frames / FPS, stride: 0, falls: [] });
    // A range is one row at most (three.js sends each as a line of the picture).
    if (this.boneUp) for (let q = row; q < row + more; q++) this.boneTex.addUpdateRange(q * this.rowFloats, n * 12);
    this.boneTex.needsUpdate = true;
  }

  /** The crews' figures (world/beach.ts, world/ward.ts, on Low beachLow.ts and wardLow.ts): fetched during the wave before theirs. */
  private crew: Partial<Record<Look, (HordeKind | null)[] | 'coming' | 'missing'>> = {};
  /** One of each of a crew's materials, until it was drawn ahead (wear). */
  private stands: Partial<Record<Look, THREE.Group | null>> = {};
  private clothes = new Clothes();
  private game: Dressed | null = null;
  private blood = { value: 0 }; // for all the night shift's materials
  private print = { value: 0 }; // for the beach crew's

  /** Whose wave it is and whose the next one is, as the server says it (alone: this page's own game), or null: no game of Zombies. */
  dress(game: Dressed | null): void {
    // Each wave tries once more what could not be fetched.
    if (game?.wave !== this.game?.wave) for (const look of Object.keys(this.crew) as Look[]) if (this.crew[look] === 'missing') delete this.crew[look];
    this.game = game;
    this.wear();
  }
  /** The crews they are dressed as now (none: the usual ones), for the line a wave begins with. */
  get worn(): readonly Crew[] {
    return this.clothes.worn;
  }

  /** Whether what the night shift is stained with is blood: only where the game has it and this player sees it (world/blood.ts). */
  bloody(on: boolean): void {
    this.blood.value = on ? 1 : 0;
  }

  private bringCrew(look: Look, renderer: THREE.WebGLRenderer): void {
    if (this.crew[look]) return;
    if (this.cheap()) this.letGo(); // a phone holds one crew at a time
    this.crew[look] = 'coming';
    this.bringReal(); // what a crew's shapes and shaders are made with
    const usual = this.hordeJob;
    this.ready.then(async (ok) => {
      if (!ok || !this.boneTex) return;
      const base = () => Promise.resolve(usual).then(() => this.horde && this.hordeBase);
      const low = () => [KINDS.map((name, k) => ({ name, bones: this.kinds[k].rigs[0].bones.map((b) => b.name) })), (this.plain[0]?.materials[0] ?? this.kinds[0].meshes[0].material) as THREE.MeshStandardMaterial] as const;
      const got = look === 'beach' ? await (await import('./beach')).loadBeach(base(), renderer, this.print)
        : look === 'ward' ? await (await import('./ward')).loadWard(base(), renderer, this.blood)
          : look === 'beachLow' ? await (await import('./beachLow')).loadBeachLow(...low()) : await (await import('./wardLow')).loadWardLow(...low(), this.blood);
      if (!got) return;
      this.stands[look] = await this.fit(got);
      this.crew[look] = got;
    }).catch((e) => console.warn(`zombies: ${look} not loaded`, e)).finally(() => {
      if (this.crew[look] === 'coming') this.crew[look] = 'missing'; // the usual ones stay
    });
  }

  /** Lets go of every crew nobody has on. */
  private letGo(): void {
    for (const look of Object.keys(this.crew) as Look[]) {
      const kinds = this.crew[look];
      if (!Array.isArray(kinds) || this.clothes.worn.some((c) => figuresOf(c, !!this.lite) === look)) continue;
      for (const h of kinds) for (const geo of h?.shapes ?? []) {
        for (const own of ['aAnim', 'aLook']) geo.deleteAttribute(own); // the usual ones' too: they stay (fit)
        geo.dispose();
      }
      delete this.crew[look];
      delete this.stands[look];
    }
  }

  /** Fetches them ahead (a Zombies game is about to begin). Low and phones never do. */
  bringHorde(): void {
    this.soon = true;
    this.bringClimbers();
    this.bringReal();
  }

  private bringReal(): void {
    if (this.hordeJob || this.cheap() || !this.renderer) return;
    const renderer = this.renderer;
    this.hordeJob = this.ready.then(async (ok) => {
      if (!ok || !this.boneTex) return;
      try {
        const { HORDE_NEAR_M, loadHorde } = await import('./horde');
        const got = await loadHorde(this.hordeBase = {
          kinds: KINDS.map((name, k) => ({ name, bones: this.kinds[k].rigs[0].bones.map((b) => b.name) })),
          uniforms: { uBones: { value: this.boneTex }, uPaint: { value: this.paintTex }, uPaintMap: { value: paintSheet() }, uFlashLight: flashLight },
          skinPars: SKIN_PARS, skinMatrix: SKIN_MATRIX, glow: `${GLOW}\n${VEST_SHINE}`, paintPars: `uniform highp sampler2D uPaint;\n${VEST_GLSL}\n${PAINT_SPLAT_GLSL}`, paint: PAINT, vest: VEST,
        }, renderer);
        if (!got) return;
        await this.fit(got);
        this.nearHorde = HORDE_NEAR_M;
        this.horde = got;
      } catch (e) {
        console.warn('zombies: the real-looking ones not loaded', e);
      }
    });
  }
  private nearHorde = LOD_FAR;

  /** Makes shapes that came in ready for the instanced meshes, and builds their shaders. */
  private async fit(got: (HordeKind | null)[]): Promise<THREE.Group | null> {
    if (!this.plain.length) this.plain = this.kinds.map((k) => ({ shapes: k.meshes.map((m) => m.geometry), materials: k.meshes.map((m) => m.material as THREE.Material) }));
    got.forEach((h, k) => h?.shapes.forEach((geo, lod) => {
      const was = this.plain[k].shapes[lod];
      asFloats(geo); // they come in during the game: no new version of their shader as the first one shows
      geo.setAttribute('aAnim', was.attributes.aAnim);
      geo.setAttribute('aLook', was.attributes.aLook);
      geo.boundingSphere = was.boundingSphere;
    }));
    if (!this.compile) return null;
    const stand = new THREE.Group(), made = new Set<string>();
    for (const h of got) {
      if (!h || made.has(h.material.customProgramCacheKey())) continue;
      made.add(h.material.customProgramCacheKey());
      const one = new THREE.InstancedMesh(h.shapes[1], h.material, 1);
      one.receiveShadow = true;
      one.frustumCulled = false;
      stand.add(one);
    }
    await this.compile(stand);
    return stand;
  }

  /** Puts on what they should look like now (world/zombieLook.ts), and has the next crew fetched. */
  private wear(): void {
    if (this.look === 'plain' && !this.horde && !this.game && !this.clothes.worn.length) return;
    const low = !!this.lite;
    const made = (c: Crew) => { const got = this.crew[figuresOf(c, low)]; return Array.isArray(got) ? got : null; };
    const wants = this.clothes.step(this.game, (c) => !!made(c), this.zs.size > 0);
    this.print.value = printOf(this.clothes.for);
    if (this.renderer) for (const c of this.cheap() ? wants.slice(0, 1) : wants) this.bringCrew(figuresOf(c, this.cheap()), this.renderer);
    const usual = !low && this.horde ? 'real' : 'plain', worn = this.clothes.worn, look = [usual, ...worn].join();
    if (look === this.look) return;
    this.look = look;
    const real = !low && (usual === 'real' || worn.length > 0);
    this.nearM = real ? this.nearHorde : LOD_FAR;
    this.kinds.forEach((k, i) => {
      const crew = crewOfKind(worn, i);
      const to = (crew && made(crew)?.[i]) || (usual === 'real' ? this.horde![i] : null);
      k.meshes.forEach((m, lod) => {
        m.geometry = to ? to.shapes[lod] : this.plain[i].shapes[lod];
        m.material = to ? to.material : this.plain[i].materials[lod];
      });
      // Where a shot's paint lands is looked up on the shape that is seen.
      const near = k.meshes[0].geometry;
      k.rest = near.attributes.position as THREE.BufferAttribute;
      k.index = near.index?.array ?? k.index;
      k.skinIndex = near.attributes.skinIndex as THREE.BufferAttribute;
      k.skinWeight = near.attributes.skinWeight as THREE.BufferAttribute;
    });
    this.stones?.refit(this.kinds[HURLER].rest);
    // The driver finishes a shader and takes its pictures in the first draw, up to a second in which the picture stands still:
    // now, in the break with nobody in sight, not as they come round the corner.
    for (const c of worn) {
      const own = figuresOf(c, low), stand = this.stands[own];
      delete this.stands[own];
      if (stand) void this.drawn?.(stand);
    }
  }

  /** The pictures the shaders read (the bone matrices, the paint), to upload before a wave comes. */
  textures(): THREE.Texture[] {
    return this.boneTex ? [this.boneTex, this.paintTex] : [];
  }

  /** How many are shown, for the diagnostics. */
  get count(): number {
    return this.zs.size;
  }

  private make(s: ZombieState): Z {
    const big = s.kind === BIG;
    const hits = new THREE.Group();
    const body = new THREE.Mesh(bodyBox, hitMaterial);
    const head = new THREE.Mesh(headBox, hitMaterial);
    body.userData = { zombie: s.id, part: 'body' };
    head.userData = { zombie: s.id, part: 'head' };
    // The body's box from the feet to the shoulders (its figure's height), the big one's broader.
    const h = this.kinds[s.kind]?.height ?? (big ? 2.6 : 1.7);
    body.scale.set(big ? 1.9 : 1, (h * 0.84) / 1.2, big ? 1.9 : 1);
    head.scale.setScalar(big ? 1.4 : 1);
    // Hidden (and so not hit) until placed where it stands (placeHits): a ray tests a mesh's own flag, not its group's.
    body.visible = head.visible = false;
    hits.add(body, head);
    this.hits.add(hits);
    return {
      ...s, act: s.act === 'attack' ? 'walk' : s.act, // first seen in the middle of a strike or a throw: it still does it (set)
      track: null, seen: performance.now(), y: s.y ?? 0, floor: s.y ?? NaN, ground: 0, groundAt: [NaN, NaN], floorAt: NaN, lx: s.x, lz: s.z, speed: 0, clip: 'Idle', time: Math.random() * 2, from: '', fromTime: 0, blend: 1,
      actAt: this.clock, swipe: 'Attack', swipes: 0, swungAt: -9, phase: Math.random(), flash: 0, fade: 0, downAt: s.act === 'down' ? this.clock - 5 : 0, puffed: false, slot: -1, spots: [], hits, head, body,
      groanIn: 0.3 + Math.random() * 1.5, fresh: true, grunted: -9, swing: Infinity, rowA: 0, rowB: 0, mix: 0, lod: 0, drawn: false, rag: null, jolt: null, joltRow: -1, spot: 0, strike: null, killer: null, climb: null, aloft: false, tossed: -9,
    };
  }

  /** What one does now (from the server's tick, or the horde alone); a change starts its clip. */
  private set(z: Z, s: ZombieState): void {
    if (s.act !== z.act) {
      z.actAt = this.clock;
      if (s.act === 'hurt' && !(z.strike && this.clock - z.strike.at < OWN_S)) this.joltAlone(z); // someone else's hit
      if (s.act === 'attack') {
        const clips = this.kinds[z.kind]?.rigs[0].clips, throws = z.stones === 2 && !!clips?.has('Throw');
        z.swing = throws ? this.loadAt.takes : z.kind === BIG ? POUND : SWING;
        z.swipe = throws ? 'Throw' : clips?.has('Grab') ? strikeOf(z.id, z.swipes++) : 'Attack';
        z.swungAt = this.clock;
        this.speak(z, 'near', throws ? 0.42 : 0.3, 'growl', throws ? 7 : undefined);
        if (throws) this.hears?.rub(_v.set(z.x, z.y, z.z)); // you hear where it comes from: the arm goes back for 0.9 s
      }
      if (s.act === 'down' && !z.downAt) this.fall(z);
    }
    z.act = s.act;
    z.hp = s.hp;
  }

  private fall(z: Z): void {
    if (z.stones && this.holds(z)) this.stones?.drop(this.inHand(z), z.y);
    z.downAt = this.clock;
    flump(_v.set(z.x, z.y, z.z));
    if (paintball.on) this.onVanish(_v.set(z.x, z.y + 1, z.z).clone());
    else this.limp(z);
    this.unjolt(z);
    if (!paintball.on && this.clock - z.grunted > 0.25) this.speak(z, 'sigh', 0.2, 'sigh'); // the shot that beat it had its grunt
  }

  /** The same for those of them that are voices (TALK) */
  private talking: number[] = [];

  /** Room for one more sound. */
  private quiet(): boolean {
    this.voices = this.voices.filter((end) => end > this.clock);
    return this.voices.length < VOICES;
  }

  /** Room for one more voice. */
  private mayTalk(): boolean {
    this.talking = this.talking.filter((end) => end > this.clock);
    return this.quiet() && this.talking.length < TALK;
  }

  /** It says `what`, `loud` (its gain) and heard at full volume to `ref` m; false where its voice isn't there (a phone, the first seconds of a game) or there is no room. */
  private speak(z: Z, what: Said, loud: number, as: keyof Zombies['heard'], ref = z.kind === BIG ? 5 : 3): boolean {
    if (as === 'growl' ? !this.quiet() : !this.mayTalk()) return false;
    const len = say(z.kind, what, _v.set(z.x, z.y + (z.kind === BIG ? 2.1 : 1.5), z.z), loud * among(this.talking.length + 1) * (z.kind === BIG ? 1.3 : 1), ref);
    if (len === null) return false;
    this.heard[as]++;
    this.voices.push(this.clock + len);
    this.talking.push(this.clock + len);
    return true;
  }

  /** Hit: a grunt, not each time in a burst. */
  private grunt(z: Z): void {
    if (this.clock - z.grunted < GRUNT_GAP) return;
    if (this.speak(z, 'hit', 0.24, 'hit')) z.grunted = this.clock;
  }

  /** The zombies in a tick taken at the server's time `st` (multiplayer). One left out of it stood still. */
  receive(list: ZombieSample[], st: number): void {
    const seen = new Set<number>();
    const now = performance.now();
    for (const s of list) {
      seen.add(s.id);
      let z = this.zs.get(s.id);
      if (!z) {
        z = this.make(s);
        this.zs.set(s.id, z);
      }
      if (!z.track) {
        z.track = new Track<null>([false, false, true, false], 4, [0, 1]);
        Object.assign(z, { x: s.x, z: s.z, yaw: s.yaw });
      }
      z.seen = now;
      z.stones = s.stones;
      this.set(z, s);
      // Its floor goes along (a server from before it sends none: then its own ground is looked up near where it was).
      if (typeof s.y === 'number') z.floor = s.y;
      z.track.push(st, [s.x, s.z, s.yaw, Number.isFinite(z.floor) ? z.floor : 0], null);
    }
    for (const z of this.zs.values()) if (z.track && !seen.has(z.id)) z.track.hold(st);
  }

  /** Alone: the horde's zombies as they are (shared/zombies.mjs runs here). */
  follow(horde: Horde): void {
    for (const q of horde.zombies.values()) {
      let z = this.zs.get(q.id);
      if (!z) {
        z = this.make(q);
        this.zs.set(q.id, z);
      }
      z.track = null;
      Object.assign(z, { x: q.x, z: q.z, yaw: q.yaw, floor: q.y });
      z.seen = performance.now();
      z.stones = q.hurler ? (q.aim ? 2 : 1) : 0;
      this.set(z, q);
    }
    for (const id of [...this.zs.keys()]) if (!horde.zombies.has(id)) this.remove(id);
  }

  /**
   * Zombie `id` was beaten (a 'zdown' from the server, or here alone): it falls, or vanishes in paint.
   * `by`: where the one who beat it stood and with what (it falls away from them, unless a shot of
   * yours just hit it: then the way that went).
   */
  beaten(id: number, by?: { x: number; z: number; w: string } | null): void {
    const z = this.zs.get(id);
    if (z && !z.downAt) {
      z.killer = by ?? null;
      z.act = 'down';
      z.actAt = this.clock;
      this.fall(z);
    }
  }

  /** A shot of yours hit `id` at `point`, going `dir`, with weapon `w`, in the `part` its hit box says: it takes it there, and it is kept for the fall it may cause. */
  struck(id: number, point: THREE.Vector3, dir: THREE.Vector3, w: string, part: 'head' | 'body' | 'legs' = 'body'): void {
    const z = this.zs.get(id);
    if (!z || z.downAt) return;
    const l = Math.hypot(dir.x, dir.y, dir.z) || 1;
    z.strike = { x: point.x, y: point.y, z: point.z, dx: dir.x / l, dy: dir.y / l, dz: dir.z / l, power: PUSH[w] ?? 1.8, at: this.clock, blast: false };
    z.flash = 1;
    this.jolt(z, _w.copy(point), z.strike.dx, z.strike.dy, z.strike.dz, strengthOf(z.strike.power), part);
    this.grunt(z);
  }

  /** The joints of a model (three numbers a bone) and each bone's skinning (12), as its clips have them: rows `a` and `b`, `mix` between. */
  private posed(rig: Rig, a: number, b: number, mix: number): void {
    const n = rig.bones.length;
    const first = this.firstRow(rig);
    const ra = (a - first) * n, rb = (b - first) * n;
    for (let i = 0; i < n; i++) {
      for (let c = 0; c < 3; c++) this.joints[i * 3 + c] = rig.place[(ra + i) * 16 + 12 + c] * (1 - mix) + rig.place[(rb + i) * 16 + 12 + c] * mix;
      for (let c = 0; c < 12; c++) this.skinNow[i * 12 + c] = rig.skin[(ra + i) * 12 + c] * (1 - mix) + rig.skin[(rb + i) * 12 + c] * mix;
    }
  }

  /** A hit at `at` (the world) going (dx, dy, dz): the joints there pushed (world/flinch.ts), its spot kept for the glow. */
  private jolt(z: Z, at: THREE.Vector3, dx: number, dy: number, dz: number, strength: number, part: 'head' | 'body' | 'legs' | 'blast'): void {
    const k = this.kinds[z.kind];
    const rig = k?.rigs[0];
    if (!k || !rig?.frame || !z.drawn || z.downAt) return;
    if (!z.jolt) {
      if (this.freeJolts.length <= JOLT_SLOTS[0] - JOLT_SLOTS[this.lite]) return;
      z.joltRow = this.freeJolts.pop()!;
      z.jolt = new Flinch();
    }
    // Into the figure's own frame.
    const c = Math.cos(z.yaw), s = Math.sin(z.yaw);
    const own = (x: number, y: number, w: number): [number, number, number] => [x * c - w * s, y, x * s + w * c];
    const p = own(at.x - z.x, at.y - z.y, at.z - z.z);
    const d = own(dx, dy, dz);
    const size = k.height / 1.75;
    const hard = strength * (z.kind === BIG ? HIT.big : 1);
    if (part === 'blast') return z.jolt.blast(d, hard, size);
    this.posed(rig, z.rowA, z.rowB, z.mix);
    const met = partHit(rig.frame, this.joints, p, d, part, size);
    z.jolt.hit(rig.frame, this.joints, met, p, d, hard, size);
    // The spot on the body at rest: back through the skinning of the bone it met, from where the shot comes nearest to that bone's middle.
    const f = rig.frame;
    const bone = { head: f.head, chest: f.chest, belly: f.spine, armL: f.upper[0], armR: f.upper[1], legL: f.shin[0], legR: f.shin[1] }[met];
    const j = bone * 3, m = bone * 12, S = this.skinNow;
    const t = Math.max(0, (this.joints[j] - p[0]) * d[0] + (this.joints[j + 1] - p[1]) * d[1] + (this.joints[j + 2] - p[2]) * d[2] - 0.1 * size);
    const q = [p[0] + d[0] * t - S[m + 3], p[1] + d[1] * t - S[m + 7], p[2] + d[2] * t - S[m + 11]];
    z.spot = packSpot(S[m] * q[0] + S[m + 4] * q[1] + S[m + 8] * q[2], S[m + 1] * q[0] + S[m + 5] * q[1] + S[m + 9] * q[2], S[m + 2] * q[0] + S[m + 6] * q[1] + S[m + 10] * q[2]);
  }

  /** Someone else's shot went from `a` to `b` (their tracer, playing together): the zombie it hurts takes it along that line. */
  passed(a: THREE.Vector3, b: THREE.Vector3, w: string): void {
    this.shots.push({ a: a.clone(), b: b.clone(), w, at: this.clock });
    if (this.shots.length > 16) this.shots.shift();
  }
  private shots: { a: THREE.Vector3; b: THREE.Vector3; w: string; at: number }[] = [];

  /** Someone else's hit: along the last shot of theirs that went by it, else from the front and a little off the middle. */
  private joltAlone(z: Z): void {
    this.grunt(z);
    const h = this.kinds[z.kind]?.height ?? 1.75;
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const s = this.shots[i];
      if (this.clock - s.at > SHOT_S) break;
      const d = _s.subVectors(s.b, s.a);
      const l = d.length();
      if (l < 0.5) continue;
      d.divideScalar(l);
      // Where the line comes nearest to it, seen from above, on the way or just past its end.
      const t = (z.x - s.a.x) * d.x + (z.z - s.a.z) * d.z;
      const flat = Math.hypot(d.x, d.z);
      if (flat < 0.2 || t < 0 || t / (flat * flat) > l + 1) continue;
      _w.copy(s.a).addScaledVector(d, t / (flat * flat));
      const up = (_w.y - z.y) / h;
      if (Math.hypot(_w.x - z.x, _w.z - z.z) > 0.55 * (h / 1.75) || up < -0.1 || up > 1.15) continue;
      const [dx, dy, dz] = [d.x, d.y, d.z];
      _w.addScaledVector(d, -0.2);
      if (z.drawn) this.onStruck(_w, d);
      return this.jolt(z, _w, dx, dy, dz, strengthOf(PUSH[s.w] ?? 1.8), up > 0.86 ? 'head' : up < 0.4 ? 'legs' : 'body');
    }
    const side = (Math.random() - 0.5) * 0.24;
    const fx = Math.sin(z.yaw), fz = Math.cos(z.yaw);
    _w.set(z.x + fx * 0.2 + fz * side, z.y + h * 0.77, z.z + fz * 0.2 - fx * side);
    if (z.drawn) this.onStruck(_w, _s.set(-fx, 0, -fz));
    this.jolt(z, _w, -fx, 0, -fz, 0.9, 'body');
  }

  private unjolt(z: Z): void {
    if (z.joltRow >= 0) this.freeJolts.push(z.joltRow);
    z.joltRow = -1;
    z.jolt = null;
  }

  /** The hit one's pose into its row: each bone's move by the hits, over its skinning as the clips have it. */
  private writeJolt(z: Z, rig: Rig, a: number, b: number, mix: number): number {
    this.posed(rig, a, b, mix);
    z.jolt!.moves(rig.frame!, this.joints, this.moves);
    const row = this.joltRow + z.joltRow;
    const base = row * this.rowFloats;
    const n = rig.bones.length;
    this.overMoves(n);
    for (let i = 0; i < n * 12; i++) this.boneData[base + i] = THREE.DataUtils.toHalfFloat(this.skinNow[i]);
    if (this.boneTex) {
      if (this.boneUp) this.boneTex.addUpdateRange(base, n * 12);
      this.boneTex.needsUpdate = true;
    }
    return row;
  }

  /** `moves` over `skinNow`, for `n` bones (three rows of four each). */
  private overMoves(n: number): void {
    const M = this.moves, S = this.skinNow;
    for (let o = 0; o < n * 12; o += 12) {
      for (let c = 0; c < 4; c++) {
        const s0 = S[o + c], s1 = S[o + 4 + c], s2 = S[o + 8 + c], one = c === 3 ? 1 : 0;
        S[o + c] = M[o] * s0 + M[o + 1] * s1 + M[o + 2] * s2 + M[o + 3] * one;
        S[o + 4 + c] = M[o + 4] * s0 + M[o + 5] * s1 + M[o + 6] * s2 + M[o + 7] * one;
        S[o + 8 + c] = M[o + 8] * s0 + M[o + 9] * s1 + M[o + 10] * s2 + M[o + 11] * one;
      }
    }
  }

  /**
   * A blast at `at` (any player's grenade, rocket or claymore: everyone sees it): those it beats are
   * thrown a little outward and up, and so are the ones that just fell near it.
   */
  blast(at: THREE.Vector3, radius: number, w: string): void {
    const power = w === 'bazooka' ? 4.5 : 3.5;
    for (const z of this.zs.values()) {
      const dx = z.x - at.x, dz = z.z - at.z;
      const d = Math.hypot(dx, dz);
      if (d > radius * 1.2 || Math.abs(z.y + 1 - at.y) > radius) continue;
      const k = power * (1 - Math.min(1, d / (radius * 1.2)) * 0.6);
      const [ox, oz] = d > 0.05 ? [dx / d, dz / d] : [Math.sin(z.yaw), Math.cos(z.yaw)];
      if (z.rag) {
        // Just fell (the server's word came first): thrown now.
        if (z.rag.body.age < 0.4) this.throwRag(z, ox * k, k * 0.55, oz * k, null);
      } else if (!z.downAt) {
        z.strike = { x: at.x, y: at.y, z: at.z, dx: ox, dy: 0.55, dz: oz, power: k, at: this.clock, blast: true };
        this.jolt(z, _w.copy(at), ox, 0, oz, k / 2.4, 'blast');
      }
    }
  }


  /** Gone for good (the server took them away, or the game ended). */
  gone(ids: number[]): void {
    for (const id of ids) this.remove(id);
  }

  clear(): void {
    for (const id of [...this.zs.keys()]) this.remove(id);
    this.stones?.clear();
  }

  /** Gone out of this page's sight (into a home it may not see into, the server's tick says): gone at once; back as new. */
  outOfSight(ids: number[]): void {
    for (const id of ids) this.remove(id);
  }

  private remove(id: number): void {
    const z = this.zs.get(id);
    if (!z) return;
    z.hits.removeFromParent();
    this.unpaint(z);
    this.unrag(z);
    this.unjolt(z);
    this.zs.delete(id);
  }

  private unrag(z: Z): void {
    if (z.rag) this.freeRags.push(z.rag.slot);
    z.rag = null;
  }

  /**
   * Beaten: it goes limp where it stands, in the pose it was drawn in last (so there is no jump),
   * with its clip's own movement and its walk, and pushed the way the shot went (or a blast, or away
   * from whoever beat it). Without a free row, or a model the ragdoll can't hold, its fall clip plays.
   */
  private limp(z: Z): void {
    const k = this.kinds[z.kind];
    const rig = k?.rigs[0];
    if (!k || !rig || !this.world || !z.drawn || rig.parts.some((b) => b < 0) || !this.freeRags.length) return;
    const slot = this.freeRags.pop()!;
    const inst = new THREE.Matrix4().compose(_v.set(z.x, z.y, z.z), _q.setFromAxisAngle(UP, z.yaw), _s.set(1, 1, 1));
    // Each model's skinning as drawn (the two rows blended as the shader blends them); the far model's only if it has its own.
    const skins: Float32Array[] = [];
    k.rigs.forEach((r, lod) => {
      if (lod === 1 && r === k.rigs[0]) return;
      const [ra, rb, mix] = lod === 0 ? [z.rowA, z.rowB, z.mix] : this.pick(z, r);
      const n = r.bones.length;
      this.posed(r, ra, rb, mix);
      if (z.jolt && r.frame) z.jolt.moves(r.frame, this.joints, this.moves), this.overMoves(n); // as the hits before this one had it
      skins.push(this.skinNow.slice(0, n * 12));
    });
    const hit = z.jolt && rig.frame ? this.moves : null;
    if (hit) this.posed(rig, z.rowA, z.rowB, z.mix), z.jolt!.moves(rig.frame!, this.joints, hit);
    // The points on their bones, in the world, and how fast the clip moves them (one frame on).
    const first = this.firstRow(rig);
    const n = rig.bones.length;
    const at = (row: number, b: number, out: THREE.Vector3, up: number) => {
      const o = ((row - first) * n + b) * 16;
      const p = rig.place;
      return moveBy(hit, b, out.set(p[o + 12] + p[o + 4] * up, p[o + 13] + p[o + 5] * up, p[o + 14] + p[o + 6] * up));
    };
    const pts = new Float64Array(PARTS * 3);
    const vel = new Float64Array(PARTS * 3);
    const turn = new THREE.Quaternion().setFromAxisAngle(UP, z.yaw);
    const fx = Math.sin(z.yaw), fz = Math.cos(z.yaw);
    const walk = Math.min(z.speed, 3);
    const pa = new THREE.Vector3(), pb = new THREE.Vector3(), pt = new THREE.Vector3();
    rig.parts.forEach((b, i) => {
      const up = i === 3 ? HEAD_UP * k.height : 0;
      at(z.rowA, b, pa, up);
      at(z.rowB, b, pb, up);
      pt.copy(pa).lerp(pb, z.mix).applyMatrix4(inst);
      pts.set([pt.x, pt.y, pt.z], i * 3);
      const v = pb.sub(pa).multiplyScalar(z.rowA === z.rowB ? 0 : FPS).applyQuaternion(turn);
      if (v.length() > 3) v.setLength(3);
      vel.set([v.x + fx * walk, v.y, v.z + fz * walk], i * 3);
    });
    const body = new Ragdoll(pts, { fwd: [fx, fz], scale: k.height / 1.75, vel });
    z.rag = { body, slot, inst, inv: inst.clone().invert(), skins, dirty: true };
    // The push: a shot of yours just now, or a blast, else away from whoever beat it, else backwards.
    const s = z.strike && this.clock - z.strike.at < STRIKE_S ? z.strike : null;
    if (s && !s.blast) {
      // Near where it hit, but not lower than the hips (a shot in the legs still topples the body).
      const hips = z.y + k.height * 0.55;
      this.throwRag(z, s.dx * s.power, Math.max(0, s.dy) * s.power + 0.3, s.dz * s.power, _w.set(s.x, Math.max(s.y, hips), s.z));
    } else if (s) this.throwRag(z, s.dx * s.power, s.dy * s.power, s.dz * s.power, null);
    else {
      const from = z.killer;
      let [dx, dz] = from ? [z.x - from.x, z.z - from.z] : [-fx, -fz];
      const l = Math.hypot(dx, dz) || 1;
      [dx, dz] = [dx / l, dz / l];
      const power = from ? PUSH[from.w] ?? 1.8 : 1.4;
      const side = (Math.random() - 0.5) * 0.6; // not all alike
      this.throwRag(z, dx * power - dz * side, 0.3, dz * power + dx * side, _w.set(z.x, z.y + k.height * 0.7, z.z));
    }
    // The knees give: a little forward, so it doesn't stand balanced on stiff legs.
    body.push(fx * 0.7, 0, fz * 0.7, _w.set(z.x, z.y + k.height * 0.28, z.z), (0.25 * k.height) / 1.75, 0);
    // At most so many falling at once: the oldest stops where it is.
    const awake = [...this.zs.values()].filter((o) => o.rag?.body.awake).sort((a, b) => a.downAt - b.downAt);
    for (let i = 0; i < awake.length - RAG_AWAKE[this.lite]; i++) awake[i].rag!.body.awake = false;
  }

  /** A push on a ragdoll (m/s), the big one's less: near `at`, or on the whole body. */
  private throwRag(z: Z, vx: number, vy: number, vz: number, at: THREE.Vector3 | null): void {
    if (!z.rag) return;
    const k = z.kind === BIG ? 1 / BIG_PUSH : 1;
    const reach = (this.kinds[z.kind]?.height ?? 1.75) * 0.3;
    z.rag.body.push(vx * k, vy * k, vz * k, at, reach);
  }

  /**
   * A ragdoll's pose into its rows of the bone picture: each part's move since the fall (in the
   * world) taken into the figure's own frame, on each bone's skinning as it fell.
   */
  private writeRag(z: Z): void {
    const rag = z.rag;
    const k = this.kinds[z.kind];
    if (!rag || !k) return;
    rag.body.frames(this.frames);
    const seg = this.segK;
    for (let s = 0; s < SEGS; s++) {
      _m.fromArray(this.frames, s * 16);
      _n.multiplyMatrices(rag.inv, _m).multiply(rag.inst);
      _n.toArray(seg, s * 16);
    }
    const h = THREE.DataUtils.toHalfFloat;
    rag.skins.forEach((skin, lod) => {
      const r = k.rigs[lod];
      const row = this.ragRow + rag.slot * 2 + lod;
      const base = row * this.rowFloats;
      for (let b = 0; b < r.bones.length; b++) {
        const e = r.seg[b] * 16; // the part's matrix, column-major
        const o = b * 12; // the bone's skinning as it fell: three rows of four
        for (let i = 0; i < 3; i++) {
          const k0 = seg[e + i], k1 = seg[e + 4 + i], k2 = seg[e + 8 + i], k3 = seg[e + 12 + i];
          for (let j = 0; j < 4; j++) {
            const v = k0 * skin[o + j] + k1 * skin[o + 4 + j] + k2 * skin[o + 8 + j] + (j === 3 ? k3 : 0);
            this.boneData[base + b * 12 + i * 4 + j] = h(v);
          }
        }
      }
      if (this.boneUp) this.boneTex?.addUpdateRange(base, r.bones.length * 12);
    });
    if (this.boneTex) this.boneTex.needsUpdate = true;
    rag.dirty = false;
  }

  private unpaint(z: Z): void {
    if (z.slot >= 0) this.freeSlots.push(z.slot);
    z.slot = -1;
    z.spots = [];
  }

  /** Those up within `radius` of a point (a blast, alone). */
  near(p: THREE.Vector3, radius: number): number[] {
    return [...this.zs.values()].filter((z) => !z.downAt && Math.hypot(z.x - p.x, z.z - p.z) < radius + (z.kind === BIG ? 0.8 : 0.35)).map((z) => z.id);
  }

  /** The big ones up: the health left and the most seen (whole as it comes out). */
  bigs(): { hp: number; max: number }[] {
    const out: { hp: number; max: number }[] = [];
    for (const z of this.zs.values()) {
      if (z.kind !== BIG || z.downAt) continue;
      z.most = Math.max(z.most ?? 0, z.hp);
      out.push({ hp: z.hp, max: z.most });
    }
    return out;
  }

  /** Those up, for the minimap. */
  blips(): { x: number; y: number; z: number; big: boolean }[] {
    return [...this.zs.values()].filter((z) => !z.downAt).map((z) => ({ x: z.x, y: z.y, z: z.z, big: z.kind === BIG }));
  }

  /** The nearest one up to (x, z) (where a swipe came from), or null. */
  nearest(x: number, z: number): { x: number; z: number } | null {
    let best: Z | null = null;
    let d = Infinity;
    for (const q of this.zs.values()) {
      const e = Math.hypot(q.x - x, q.z - z);
      if (!q.downAt && e < d) [best, d] = [q, e];
    }
    return best ? { x: best.x, z: best.z } : null;
  }

  /** Each one as drawn now (for the checks in the dev build). */
  states(): { id: number; kind: number; x: number; y: number; z: number; act: ZombieAct; hp: number; clip: string; lod: number; down: boolean; rag: { awake: boolean; age: number; pelvis: number[]; lowest: number } | null }[] {
    return [...this.zs.values()].map((z) => ({
      id: z.id, kind: z.kind, x: z.x, y: z.y, z: z.z, act: z.act, hp: z.hp, clip: z.clip, lod: z.lod, down: !!z.downAt,
      rag: z.rag ? { awake: z.rag.body.awake, age: z.rag.body.age, pelvis: Array.from(z.rag.body.p.slice(0, 3)), lowest: z.rag.body.lowest() } : null,
    }));
  }

  /** The feet of those up within `r` m of `at`, into `out` (what they push through: world/gear/stakesView.ts); how many. */
  walkers(at: THREE.Vector3, r: number, out: THREE.Vector3[]): number {
    let n = 0;
    for (const z of this.zs.values()) {
      if (z.downAt || Math.abs(z.x - at.x) > r || Math.abs(z.z - at.z) > r || Math.abs(z.y - at.y) > 2) continue;
      (out[n] ??= new THREE.Vector3()).set(z.x, z.y, z.z);
      n++;
    }
    return n;
  }

  /** Everyone up within `r` m of `at`, each the same object from frame to frame: where they tread (world/treaders.ts). */
  treading(at: { x: number; z: number }, r: number, by: (who: object, x: number, y: number, z: number) => void): void {
    for (const z of this.zs.values()) if (!z.downAt && Math.abs(z.x - at.x) < r && Math.abs(z.z - at.z) < r) by(z, z.x, z.y, z.z);
  }

  /** Each one up as drawn now, its feet at y: what they walk into (world/looseMovers.ts). */
  eachUp(fn: (id: number, x: number, y: number, z: number, big: boolean) => void): void {
    for (const z of this.zs.values()) if (!z.downAt) fn(z.id, z.x, z.y, z.z, z.kind === BIG);
  }

  /** Where a shot at zombie `id` lands: its chest as drawn now (a turret's aim), or null when it isn't up here. */
  chest(id: number): THREE.Vector3 | null {
    const z = this.zs.get(id);
    return z && !z.downAt ? new THREE.Vector3(z.x, z.y + (z.kind === BIG ? 1.6 : 1.1), z.z) : null;
  }

  /** Whether `id` is a big one (for the kill feed's name). */
  isBig(id: number): boolean {
    return this.zs.get(id)?.kind === BIG;
  }

  /**
   * Paintball: a paintball hit zombie `id` along `ray`: its paint sticks where the ray meets the posed
   * body (the nearest point of it, if the ray only grazed the hit box), as a spot on the rest pose.
   */
  paint(id: number, ray: THREE.Ray, color: THREE.Color, size: number): void {
    const z = this.zs.get(id);
    const k = z && this.kinds[z.kind];
    if (!z || !k || z.downAt) return;
    const rig = k.rigs[0];
    const n = k.rest.count;
    // The posed body at this frame, in the world.
    const world = new THREE.Matrix4().compose(_v.set(z.x, z.y, z.z), _q.setFromAxisAngle(UP, z.yaw), _s.set(1, 1, 1));
    const posed = new Float32Array(n * 3);
    const bones = rig.bones.length;
    const first = this.firstRow(rig);
    const ra = z.rowA - first;
    const rb = z.rowB - first;
    for (let i = 0; i < n; i++) {
      _w.fromBufferAttribute(k.rest, i);
      let x = 0, y = 0, zz = 0;
      for (let c = 0; c < 4; c++) {
        const w = k.skinWeight.getComponent(i, c);
        if (w <= 0) continue;
        const b = k.skinIndex.getComponent(i, c);
        for (const [r, f] of [[ra, 1 - z.mix], [rb, z.mix]] as const) {
          if (f <= 0) continue;
          const o = (r * bones + b) * 12;
          const s = rig.skin;
          x += w * f * (s[o] * _w.x + s[o + 1] * _w.y + s[o + 2] * _w.z + s[o + 3]);
          y += w * f * (s[o + 4] * _w.x + s[o + 5] * _w.y + s[o + 6] * _w.z + s[o + 7]);
          zz += w * f * (s[o + 8] * _w.x + s[o + 9] * _w.y + s[o + 10] * _w.z + s[o + 11]);
        }
      }
      _v.set(x, y, zz).applyMatrix4(world);
      posed[i * 3] = _v.x;
      posed[i * 3 + 1] = _v.y;
      posed[i * 3 + 2] = _v.z;
    }
    // The first triangle along the ray; else the vertex nearest to it.
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), hit = new THREE.Vector3();
    let best = Infinity;
    let at: [number, number, number, number, number] | null = null; // triangle's corners and the hit's barycentric u, v
    const tri = new THREE.Triangle();
    const bary = new THREE.Vector3();
    const normal = new THREE.Vector3();
    let flip = false;
    // Of a shape that two looks share only what this one shows (world/beachShape.ts): the first two sets of colours are the first
    // look's, and who throws cobblestones has the second (VEST_AT).
    const idx = (k.meshes[0].geometry.userData.looks as Uint32Array[] | undefined)?.[z.stones ? 1 : Math.floor(((z.id % SETS) / SETS) * 2)] ?? k.index;
    for (let t = 0; t < idx.length; t += 3) {
      a.fromArray(posed, idx[t] * 3);
      b.fromArray(posed, idx[t + 1] * 3);
      c.fromArray(posed, idx[t + 2] * 3);
      if (!ray.intersectTriangle(a, b, c, false, hit)) continue;
      const d = hit.distanceToSquared(ray.origin);
      if (d >= best) continue;
      best = d;
      tri.set(a, b, c).getBarycoord(hit, bary);
      at = [idx[t], idx[t + 1], idx[t + 2], bary.y, bary.z];
      // Which way round the triangle is wound as posed, seen from the shot: its rest normal turned the same way faces out.
      flip = tri.getNormal(normal).dot(ray.direction) > 0;
    }
    const rest = new THREE.Vector3();
    if (at) {
      const [i0, i1, i2, u, v] = at;
      rest.fromBufferAttribute(k.rest, i0).multiplyScalar(1 - u - v)
        .addScaledVector(_w.fromBufferAttribute(k.rest, i1), u)
        .addScaledVector(_w.fromBufferAttribute(k.rest, i2), v);
      tri.set(a.fromBufferAttribute(k.rest, i0), b.fromBufferAttribute(k.rest, i1), c.fromBufferAttribute(k.rest, i2)).getNormal(normal);
      if (flip) normal.negate();
    } else {
      let near = 0;
      let nd = Infinity;
      for (let t = 0; t < idx.length; t++) {
        const d = ray.distanceSqToPoint(a.fromArray(posed, idx[t] * 3));
        if (d < nd) [nd, near] = [d, idx[t]];
      }
      rest.fromBufferAttribute(k.rest, near);
      normal.set(rest.x, 0, rest.z).normalize(); // out from the middle of the body
    }
    if (z.slot < 0) {
      const slot = this.freeSlots.pop();
      if (slot === undefined) return;
      z.slot = slot;
    }
    // As big as on a player (world/paintOn.ts), a little bigger on the big one.
    const r = figureSplat(Math.min(0.32, size * 0.62)) * (z.kind === BIG ? 1.3 : 1);
    z.spots.push({ x: rest.x, y: rest.y, z: rest.z, r, color: color.clone(), nx: normal.x, ny: normal.y, nz: normal.z, look: splatLook() });
    if (z.spots.length > SPOTS) z.spots.shift();
    this.writeSpots(z);
  }

  private firstRow(rig: Rig): number {
    let first = Infinity;
    for (const c of rig.clips.values()) first = Math.min(first, c.row);
    return first === Infinity ? 0 : first;
  }

  private writeSpots(z: Z): void {
    const h = THREE.DataUtils.toHalfFloat;
    const base = z.slot * SPOTS * 3 * 4;
    z.spots.forEach((s, i) => {
      const o = base + i * 12;
      const c = s.color; // already linear (THREE.Color), as the shader takes it
      this.paintData.set([h(s.x), h(s.y), h(s.z), h(s.r), h(c.r), h(c.g), h(c.b), h(1), h(s.nx), h(s.ny), h(s.nz), h(s.look)], o);
    });
    this.paintTex.needsUpdate = true;
  }

  /** One zombie's voice this frame (see HEAR): its call when it is new, a groan or puff when its time comes, the swish of its swipe. */
  private voice(z: Z, eye: THREE.Vector3, dt: number): void {
    const d = Math.hypot(z.x - eye.x, z.y + 1 - eye.y, z.z - eye.z);
    const near = nearness(d);
    // A walker that comes at you suddenly is heard as it does.
    const dash = z.kind !== BIG && z.kind !== RUNNER && z.speed > DASH_FROM;
    if (dash && !z.dash && d < 8) z.groanIn = 0;
    z.dash = dash;
    if ((z.groanIn -= dt) <= 0) {
      z.groanIn = groanGap(d, z.kind);
      const call = z.fresh && d > 10 && this.clock - this.calledAt > CALL_GAP;
      z.fresh = false;
      if (d < (call ? CALL : HEAR) && this.groans < GROANS && this.mayTalk()) {
        this.groans++;
        const sprinting = z.kind === RUNNER && z.speed > RUN_FROM;
        const as = call ? 'call' : sprinting ? 'huff' : d < 10 ? 'groanNear' : 'groanFar';
        if (call) this.calledAt = this.clock;
        const what = dash || (d < 8 && Math.random() < 0.6) ? 'near' : call || Math.random() < 0.5 ? 'long' : 'moan';
        if (as === 'huff' || !this.speak(z, what, call ? 0.4 : 0.11 + 0.12 * near, as, call ? 9 : undefined)) {
          this.heard[as]++;
          this.voices.push(this.clock + (sprinting ? huff(_v.set(z.x, z.y, z.z), near) : groan(_v.set(z.x, z.y, z.z), z.kind, near)));
        }
      } else if (d < HEAR) this.heard.skipped++;
    }
    // Its arm through the air as it comes round, the big one's fists as they land: not as it starts, and not when it was stopped.
    if (z.act === 'attack' && (z.swing -= dt) <= 0) {
      z.swing = Infinity;
      if (z.swipe === 'Throw') this.hears?.rub(_v.set(z.x, z.y, z.z), 0.6); // the next one out of its sack
      else swish(_v.set(z.x, z.y, z.z), z.kind === BIG);
    }
  }

  /** Its feet close by, as its clip puts them down: a step on what it walks on, and before it the scrape of one it drags. */
  private feet(z: Z, c: Clip, was: number, eye: THREE.Vector3): void {
    const away = Math.hypot(z.x - eye.x, z.y - eye.y, z.z - eye.z), prints = this.onTread && !z.aloft && away < PRINTS_NEAR;
    if (!c.falls.length || z.speed < 0.2 || (away > STEPS_NEAR && !prints)) return;
    const from = was / c.duration, to = z.time / c.duration;
    if (prints) {
      const [s, k, size] = [Math.sin(z.yaw), Math.cos(z.yaw), (this.kinds[z.kind]?.height ?? 1.75) / 1.75];
      for (const f of c.falls) {
        const ahead = f.ahead + 0.09 * size; // the shoe's middle, from the ankle
        if (passed(from, to, f.at)) this.onTread!(z.x + s * ahead + k * f.aside, z.y, z.z + k * ahead - s * f.aside, z.yaw + Math.PI, size, f.aside > 0, z.mat);
      }
      if (away > STEPS_NEAR) return;
    }
    const on = underFoot(z.mat, z.x, z.y, z.z);
    for (const f of c.falls) {
      if (f.scrape && passed(from, to, (f.at - f.scrape + 1) % 1) && this.quiet()) {
        this.heard.scrape++;
        this.voices.push(this.clock + scrape(_v.set(z.x, z.y, z.z), on, Math.min(0.9, (f.scrape * c.stride) / z.speed)));
      }
      if (!passed(from, to, f.at) || !this.quiet()) continue;
      this.heard.step++;
      footstep(on, z.kind === BIG ? 1 : z.speed > RUN_FROM ? 0.8 : 0.45, _v.set(z.x, z.y, z.z));
      if (z.kind === BIG) thud(_v);
      this.voices.push(this.clock + 0.12);
    }
  }

  /** Which clip a zombie plays for what it does and how fast it goes. */
  private clipFor(z: Z): string {
    const big = z.kind === BIG;
    if (z.downAt) return 'Fall';
    if (z.aloft && z.climb?.clip) return z.climb.clip;
    if (z.act === 'attack') return big ? 'Pound' : z.swipe;
    if (z.act === 'hurt') return 'Flinch';
    if (z.speed > 0.15) {
      if (big) return 'Stomp';
      // A runner sprints (the hoodie's own run, when the file has it).
      if (z.kind === RUNNER && z.speed > RUN_FROM && this.kinds[z.kind]?.rigs[0].clips.has('Run')) return 'Run';
      return z.speed > LURCH_FROM ? 'Lurch' : 'Walk';
    }
    return this.clock - z.swungAt < AT_YOU && z.swipe !== 'Attack' && z.swipe !== 'Throw' && !big ? 'Reach' : 'Idle';
  }

  /** The row of `clip` at time `t` (s; loops wrap), and the next row with how far between them. */
  private rows(rig: Rig, clip: string, t: number): [number, number, number] {
    const c = rig.clips.get(clip) ?? rig.clips.get('Idle') ?? rig.clips.values().next().value;
    if (!c) return [0, 0, 0];
    const f = c.loop ? (((t / c.duration) % 1) + 1) % 1 * c.frames : Math.min(c.frames - 1, Math.max(0, t * FPS));
    const i = Math.floor(f);
    const next = c.loop ? (i + 1) % c.frames : Math.min(c.frames - 1, i + 1);
    return [c.row + (i % c.frames), c.row + next, f - i];
  }

  /**
   * Every frame: each zombie where its states put it, its clip on, and the instanced meshes filled
   * (near ones with the full model, far ones with the simpler one). `eye`: the camera.
   */
  update(dt: number, eye: THREE.Vector3): void {
    flashLight.value = daylight();
    this.clock += dt;
    this.lite = this.cheap() ? 1 : 0;
    this.groanClock += dt;
    if (this.groanClock > 1) {
      this.groanClock = 0;
      this.groans = 0;
    }
    if (!this.boneTex) return;
    if (this.zs.size) this.bringHorde();
    if (this.soon) makeVoices();
    this.wear();
    const counts = this.kinds.map(() => [0, 0]);
    let patches = 0;
    this.stones?.begin();
    const now = performance.now();
    for (const z of [...this.zs.values()]) {
      // A zombie the server stopped sending (a lost 'zgone'): gone after a few seconds.
      if (z.track && now - z.seen > 4000) {
        this.remove(z.id);
        continue;
      }
      const k = this.kinds[z.kind];
      if (!k) continue;
      if (z.track?.at(netClock.time, this.pose)) {
        [z.x, z.z, z.yaw] = this.pose;
        if (Number.isFinite(z.floor)) z.floor = this.pose[3];
      }
      // How fast it goes, from where it was drawn last frame (the server's ticks, or the horde alone, moved it since).
      const jump = Math.hypot(z.x - z.lx, z.z - z.lz);
      const moved = jump > 3 ? 0 : jump / Math.max(dt, 1e-3);
      z.lx = z.x;
      z.lz = z.z;
      z.speed += (Math.min(moved, 4) - z.speed) * (1 - Math.exp(-dt * 8));
      // Its feet: the highest ground at most a step over the floor it walks on (so the ground floor
      // under the first, a stair's step on the stairs), looked up again every 12 cm or a change of
      // floor; it eases up and down to it, and goes there at once when new or far off (a spawn).
      const hint = Number.isFinite(z.floor) ? z.floor : z.y;
      if (Math.hypot(z.x - z.groundAt[0], z.z - z.groundAt[1]) > 0.12 || Number.isNaN(z.groundAt[0]) || Math.abs(hint - z.floorAt) > 0.15) {
        const floor = this.floorAt(z.x, z.z, hint + (Number.isFinite(z.floor) ? 0.45 : 0.6));
        z.ground = floor.y;
        z.mat = floor.mat;
        z.groundAt = [z.x, z.z];
        z.floorAt = hint;
      }
      // On a way up to a roof, down from one, or fallen off it: as high as the game has it.
      if (this.climbers && !z.downAt && Number.isFinite(z.floor)) {
        z.climb ??= this.climbers.none();
        if (this.climbers.on(z.x, z.floor, z.z, z.yaw, this.clock, z.climb, Math.hypot(z.x - eye.x, z.floor - eye.y, z.z - eye.z))) z.aloft = true;
        else if (z.aloft && z.floor - z.ground < 0.25) z.aloft = false;
      }
      if (z.aloft && !z.downAt) z.y = z.floor;
      else z.y = Math.abs(z.ground - z.y) > 1.5 ? z.ground : z.y + (z.ground - z.y) * (1 - Math.exp(-dt * 14));
      // The clip: a change blends in over BLEND; walking ones step with the ground covered.
      const want = this.clipFor(z);
      if (want !== z.clip) {
        // Changed again while the last change still shows: on from the pose that shows most, not from a clip that hardly
        // did (after a hit: flinch, a frame of standing, then the walk; the flinch was gone in one frame).
        const [was, at] = [z.clip, z.time];
        z.clip = want;
        z.time = ONCE.has(want) ? this.clock - (want === 'Fall' ? z.downAt : z.actAt) : want === 'Reach' ? 0 : z.time;
        if (want === z.from && z.blend < 1) Object.assign(z, { from: was, fromTime: at, blend: 1 - z.blend });
        else if (!z.from || z.blend >= 0.5) Object.assign(z, { from: was, fromTime: at, blend: 0 });
      }
      const rig = k.rigs[0];
      const c = rig.clips.get(z.clip);
      const stride = c?.stride ?? 0;
      if (stride && c) {
        const was = z.time;
        z.time += (z.speed * dt / stride) * c.duration;
        this.feet(z, c, was, eye);
      }
      else if (c && z.climb?.clip === z.clip) z.time = z.climb.at * (c.loop ? c.duration : (c.frames - 1) / FPS); // by how far up it is
      else if (c && !c.loop) z.time = this.clock - (z.clip === 'Fall' ? z.downAt : z.actAt);
      else z.time += dt;
      z.blend = Math.min(1, z.blend + dt / BLEND);
      z.flash = Math.max(0, z.flash - dt / GLOW_S);
      if (z.jolt) {
        z.jolt.step(dt);
        if (z.jolt.still) this.unjolt(z);
      }
      // Fading: a fallen one after two seconds (a ragdoll after RAG_LIE); in paintball at once, in a puff.
      const since = z.downAt ? this.clock - z.downAt : -1;
      const lie = z.rag ? RAG_LIE : 2;
      z.fade = since < 0 ? 1 : paintball.on ? Math.max(0, 1 - since / PUFF_S) : Math.max(0, 1 - Math.max(0, since - lie) / FALL_FADE);
      // Its sounds: groans (a runner's puffs) the more often the nearer, its feet close by.
      if (!z.downAt) this.voice(z, eye, dt);
      if (z.fade <= 0) {
        z.body.visible = z.head.visible = false;
        this.unrag(z);
        continue;
      }
      // A ragdoll falls on (on its rows of the bone picture); it is drawn where its pelvis is.
      const rag = z.rag;
      if (rag && this.world && (rag.body.awake || rag.dirty)) {
        if (rag.body.awake) rag.body.step(dt, this.world, RAG_PASSES[this.lite], this.lite ? 2 : 4);
        this.writeRag(z);
        if (rag.body.awake) rag.dirty = true; // and once more when it has gone to sleep
      }
      const [cx, cy, cz] = rag ? [rag.body.p[0], rag.body.p[1], rag.body.p[2]] : [z.x, z.y, z.z];
      const far = Math.hypot(cx - eye.x, cy - eye.y, cz - eye.z);
      z.lod = far > this.nearM ? 1 : 0;
      [z.rowA, z.rowB, z.mix] = this.pick(z, k.rigs[0]);
      z.drawn = true;
      let [dA, dB, dMix] = z.lod === 0 || k.rigs[1] === k.rigs[0] ? [z.rowA, z.rowB, z.mix] : this.pick(z, k.rigs[1]);
      if (rag) dA = dB = this.ragRow + rag.slot * 2 + (z.lod === 1 && rag.skins.length > 1 ? 1 : 0);
      if (rag) dMix = 0;
      else if (z.jolt && far < JOLT_FAR && k.rigs[z.lod].frame) {
        // Hit just now: its joints as the shot pushed them.
        dA = dB = this.writeJolt(z, k.rigs[z.lod], dA, dB, dMix);
        dMix = 0;
      }
      // Into its kind's instanced mesh.
      const mesh = k.meshes[z.lod];
      const i = counts[z.kind][z.lod]++;
      if (i >= MAX) continue;
      const out = z.aloft && z.climb && !rag ? z.climb.back : 0; // against a wall it hangs a little further out than the game has it
      if (rag) _m.copy(rag.inst);
      else _m.compose(_v.set(z.x - Math.sin(z.yaw) * out, z.y, z.z - Math.cos(z.yaw) * out), _q.setFromAxisAngle(UP, z.yaw), _s.set(1, 1, 1));
      mesh.setMatrixAt(i, _m);
      const anim = mesh.geometry.attributes.aAnim as THREE.InstancedBufferAttribute;
      anim.setXYZW(i, dA, dB, dMix, z.spot);
      const look = mesh.geometry.attributes.aLook as THREE.InstancedBufferAttribute;
      const drawn = far < 6 && !z.downAt ? Math.min(z.fade, Math.max(AT_BACK, solid(eye, view.you, z))) : z.fade;
      look.setXYZW(i, z.flash, drawn, z.slot >= 0 ? z.spots.length : 0, Math.max(0, z.slot) + (z.stones ? VEST_AT : ((z.id % SETS) + 0.5) / SETS)); // behind the point: its set of colours
      if (z.stones) this.stones?.carry(_m, dA, dB, dMix, drawn, this.holds(z));
      // The hit boxes: the body upright where it stands, the head on its head bone (near model's rig at this frame).
      z.body.visible = z.head.visible = !z.downAt; // a fallen one takes no more shots
      if (!z.downAt) this.placeHits(z, k, _m);
      // Its patch on the ground, near enough to see; wider for the big one, fading with it.
      const under = z.aloft && !rag ? Math.min(z.y, z.ground) : z.y; // on a ladder: on the ground under it, till it is well up
      if (far < 140 && patches < MAX * 2 && z.y - under < 2.2) {
        const r = (z.kind === BIG ? 1.9 : 0.95) * (z.downAt ? 1.25 : 1) * Math.min(1, z.fade * 1.4);
        const tall = z.downAt ? 0.3 : z.kind === BIG ? 2.6 : 1.8; // the shadow's length (world/figureShadows.ts)
        // Under a ragdoll: where its body is, as low as its lowest part (on a step: the step).
        if (rag) _n.makeScale(r, tall, r).setPosition(cx, Math.min(cy, rag.body.lowest()) + 0.03, cz);
        else _n.makeScale(r, tall, r).setPosition(z.x, under + 0.03, z.z);
        this.patches.setMatrixAt(patches++, _n);
      }
    }
    this.stones?.fly(dt, eye);
    this.patches.count = Math.min(MAX * 2, patches);
    this.patches.instanceMatrix.needsUpdate = true;
    this.kinds.forEach((k, kind) => {
      k.meshes.forEach((mesh, lod) => {
        mesh.count = Math.min(MAX, counts[kind][lod]);
        mesh.visible = mesh.count > 0;
        if (!mesh.count) return;
        mesh.instanceMatrix.needsUpdate = true;
        (mesh.geometry.attributes.aAnim as THREE.InstancedBufferAttribute).needsUpdate = true;
        (mesh.geometry.attributes.aLook as THREE.InstancedBufferAttribute).needsUpdate = true;
        mesh.computeBoundingSphere();
      });
    });
  }

  /** The two rows and their blend for a model's rig: two frames of the clip, or (changing clips) the old clip's and the new one's. */
  private pick(z: Z, rig: Rig): [number, number, number] {
    const [a0, a1, af] = this.rows(rig, z.clip, z.time);
    // Over an edge lower than one of the poses has it and higher than another: something of both.
    if ((z.blend >= 1 || !z.from) && z.aloft && z.climb?.clip === z.clip && z.climb.share > 0) return [a0, this.rows(rig, z.climb.other, z.time)[0], z.climb.share];
    if (z.blend >= 1 || !z.from) return [a0, a1, af];
    return [this.rows(rig, z.from, z.fromTime)[0], a0, z.blend];
  }

  /** The head box on the head bone at this frame; the body box under the chest. */
  private placeHits(z: Z, k: Kind, world: THREE.Matrix4): void {
    const rig = k.rigs[0];
    const first = this.firstRow(rig);
    const bones = rig.bones.length;
    let hit: Float32Array | null = null;
    if (z.jolt && rig.frame) this.posed(rig, z.rowA, z.rowB, z.mix), z.jolt.moves(rig.frame, this.joints, (hit = this.moves));
    const bone = (b: number, out: THREE.Vector3, lift: number) => {
      if (b < 0) return out.set(0, k.height * (lift > 0 ? 0.9 : 0.55), 0).applyMatrix4(world);
      const o = (z.rowA - first) * bones * 16 + b * 16;
      const p = rig.place;
      if (o < 0 || o + 15 >= p.length) return out.set(0, k.height * 0.9, 0).applyMatrix4(world);
      // The bone's point, a little along it (a head's middle is above its root).
      return moveBy(hit, b, out.set(p[o + 12] + p[o + 4] * lift, p[o + 13] + p[o + 5] * lift, p[o + 14] + p[o + 6] * lift)).applyMatrix4(world);
    };
    bone(rig.head, z.head.position, z.kind === BIG ? 0.2 : 0.12);
    bone(rig.chest, _w, 0);
    z.body.position.set(_w.x, z.y, _w.z);
    z.body.rotation.y = z.yaw;
    z.head.updateMatrixWorld();
    z.body.updateMatrixWorld();
  }
}
