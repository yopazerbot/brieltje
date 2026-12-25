import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { gunModel } from '../weapon';
import { muzzleFlash } from '../world/effects';
import { Jolt, limping, type Blow } from './limp';
import type { RealOfficers } from './officerReal';
import { FIGURE_GLOW, figureRenderer, figuresPlain, rotateWorld, type Body, type Pose } from './swat';
import { evenAt, evenSteps, type Even, type Feet } from '../world/villagerSteps';

/**
 * The village police's officer (server/police.mjs, world/police.ts): a patrol officer built in Blender by tools/police.py
 * (web/public/models/police.glb): a navy jacket under a fluorescent yellow-green vest with silver bands and POLICE on its
 * back and small on its chest, a duty belt, a radio, a plain badge, navy trousers, boots, a peaked cap
 * with a chequered band; a moustache on one in three.
 *
 * Loaded only when the police are first needed (net/avatars.ts loadOfficers, a dynamic import): a phone that never
 * meets an officer downloads none of it. One skinned mesh near (about 6,250 triangles) and one far (1,500), one draw
 * each, coloured from a palette by the slot in their UVs (as the villagers are): no texture at all. At most six of them.
 * On Medium and up the near one gives way to a person in uniform (net/officerReal.ts) on the same bones.
 *
 * Moving: recordings of people made with the model. Walk, Jog and Run at one phase of the stride, blended by speed, so
 * the feet keep to the ground; standing, one stand after another (Idle, Look, Look2). A gun drawn: the upper body of Aim
 * (on you) or Low (at the ready) over the legs of the walk, the run or the shooter's stance. A gesture from the server
 * (Pose.gesture): Spot (seen you: a hand to the radio, the other arm pointing, once) or Cuff (the arrest). Down: physics
 * takes over from the pose they are in (net/limp.ts); on Low they fall backwards.
 */

const URL_GLB = '/models/police.glb';
const UPPER = /_(Spine|Chest|Neck|Head|ClavicleL|ClavicleR|UpperArmL|UpperArmR|LowerArmL|LowerArmR|HandL|HandR)\./;
const GAITS = ['Walk', 'Jog', 'Run'] as const;
const STANDS = ['Idle', 'Look', 'Idle', 'Look2'] as const;
const REAL_NEAR = 11; // m: all of their triangles up to here
const REAL_FAR = 45; // m: the plain far figure beyond
/** This skeleton's names for the ones physics moves (net/limp.ts). */
const named = (n: string): string => {
  const own = ({ Body: 'Hips', Hips: '', Abdomen: 'Spine', Torso: '', ShoulderL: 'ClavicleL', ShoulderR: 'ClavicleR', WristL: 'HandL', WristR: 'HandR' } as Record<string, string>)[n] ?? n;
  return own && `police_${own}`;
};
/** The palette's slots (tools/police.py, as the villagers' tools/villagers.py) */
const SLOT = { skin: 0, hair: 1, jacket: 2, trousers: 3, boots: 4, hivis: 5, reflect: 6, stripe: 7, letters: 8, check: 9, black: 10, metal: 11, leather: 13, lips: 14, sole: 15 };
const BEARD = 8;
const SKINS = ['#e3b696', '#d29e7b', '#c08463', '#a46c4c', '#ebc5a8', '#87553a'];
const HAIRS = ['#2b2018', '#3d2a1c', '#5a4030', '#1d1a18', '#7a6a5a'];

interface Template {
  scene: THREE.Group;
  clips: Map<string, THREE.AnimationClip>;
  dist: Record<string, number>;
  /** Each gait spread over the ground its planted foot covers, so that foot stands still (world/villagerSteps.ts) */
  even: Record<string, Even | null>;
}
let template: Template | null = null;

function evened(scene: THREE.Group, clips: Map<string, THREE.AnimationClip>, dist: Record<string, number>): Record<string, Even | null> {
  const out: Record<string, Even | null> = {};
  const joints = ['FootL', 'ToeL', 'FootR', 'ToeR'].map((n) => scene.getObjectByName(`police_${n}`));
  const mixer = new THREE.AnimationMixer(scene);
  const at = new THREE.Vector3();
  for (const g of GAITS) {
    const c = clips.get(g);
    if (!c || !dist[g] || joints.some((j) => !j)) continue;
    const frames = Math.round(c.duration * 30);
    const feet: Feet = { up: new Float32Array(frames * 4), ahead: new Float32Array(frames * 4) };
    const a = mixer.clipAction(c).play();
    for (let f = 0; f < frames; f++) {
      mixer.setTime((f / frames) * c.duration);
      scene.updateMatrixWorld(true);
      joints.forEach((j, p) => {
        at.setFromMatrixPosition(j!.matrixWorld);
        feet.up[f * 4 + p] = at.y;
        feet.ahead[f * 4 + p] = at.z;
      });
    }
    a.stop(); // and the figure as it was
    out[g] = evenSteps(feet, frames, dist[g]);
  }
  mixer.uncacheRoot(scene);
  return out;
}

/** Starts loading the model (once); resolves false if it can't be loaded (the placeholder figure stays then). */
export const officerReady: Promise<boolean> = new GLTFLoader().loadAsync(URL_GLB).then(
  (gltf) => {
    const clips = new Map<string, THREE.AnimationClip>();
    for (const c of gltf.animations) clips.set(c.name.replace(/^police_/, ''), c);
    // The upper body of the two ways to hold a gun, and the legs of the others.
    for (const n of [...GAITS, 'Aim']) {
      const c = clips.get(n);
      if (c) clips.set(`${n}Legs`, filtered(c, (t) => !UPPER.test(t), `${n}Legs`));
    }
    for (const n of ['Aim', 'Low']) {
      const c = clips.get(n);
      if (c) clips.set(`${n}Upper`, filtered(c, (t) => UPPER.test(t), `${n}Upper`));
    }
    let dist: Record<string, number> = {};
    gltf.scene.traverse((o) => {
      if (typeof o.userData.clips === 'string') dist = JSON.parse(o.userData.clips) as Record<string, number>;
      if ((o as THREE.SkinnedMesh).isSkinnedMesh) {
        const g = (o as THREE.SkinnedMesh).geometry;
        g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 1.3); // any pose
      }
    });
    template = { scene: gltf.scene, clips, dist, even: evened(gltf.scene, clips, dist) };
    return true;
  },
  (e) => {
    console.warn('police: model not loaded', e);
    return false;
  },
);

function filtered(c: THREE.AnimationClip, keep: (track: string) => boolean, name: string): THREE.AnimationClip {
  return new THREE.AnimationClip(name, c.duration, c.tracks.filter((t) => keep(t.name)).map((t) => t.clone()));
}

let real: RealOfficers | null = null;
let realJob: Promise<void> | null = null;
let compile: ((root: THREE.Object3D) => Promise<unknown>) | undefined;
/** Main.ts's way to have a shader made in the background (net/avatars.ts officerShaders). */
export function officersCompile(by: { compile?: (root: THREE.Object3D) => Promise<unknown> }): void {
  compile = by.compile;
  bringReal();
}
/** Fetches the people in uniform, once, on Medium and up. */
function bringReal(): void {
  const renderer = figureRenderer();
  if (realJob || figuresPlain() || !renderer || !template) return;
  const { scene } = template;
  realJob = import('./officerReal').then(async ({ loadRealOfficers }) => {
    const model = SkeletonUtils.clone(scene) as THREE.Group;
    let mesh: THREE.SkinnedMesh | undefined;
    model.traverse((o) => {
      if ((o as THREE.SkinnedMesh).isSkinnedMesh && !o.name.endsWith('_far')) mesh = o as THREE.SkinnedMesh;
    });
    const got = await loadRealOfficers(renderer, mesh!.skeleton.bones.map((b) => b.name));
    if (!got) return;
    model.traverse((o) => ((o as THREE.SkinnedMesh).isSkinnedMesh && o !== mesh ? (o.visible = false) : 0));
    mesh!.geometry = got.shapes(1)[1];
    mesh!.material = got.material(1);
    mesh!.castShadow = mesh!.receiveShadow = true;
    mesh!.frustumCulled = false;
    await compile?.(model);
    mesh!.skeleton.dispose();
    real = got;
  }).catch((e) => console.warn('police: the real-looking ones not loaded', e));
}

/** A number from a name, the same on every page: who wears a moustache, and their colouring. */
function seed(name: string): number {
  let h = 2166136261;
  for (let i = 0; i < name.length; i++) h = Math.imul(h ^ name.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** The material: the colour of each face's slot times its shade (from the UVs), the moustache shown or not, the bands' glow at night. */
function officerMaterial(name: string): THREE.MeshStandardMaterial {
  const s = seed(name);
  const cols = new Array<THREE.Color>(16).fill(new THREE.Color('#808080')).map((c) => c.clone());
  const set = (slot: number, hex: string) => cols[slot].set(hex);
  set(SLOT.skin, SKINS[s % SKINS.length]);
  set(SLOT.hair, HAIRS[(s >>> 4) % HAIRS.length]);
  set(SLOT.jacket, '#1b2640');
  set(SLOT.trousers, '#172034');
  set(SLOT.boots, '#111214');
  set(SLOT.hivis, '#c4ef2c');
  set(SLOT.reflect, '#c8ccd2');
  set(SLOT.stripe, '#9cb2d0');
  set(SLOT.letters, '#141c30');
  set(SLOT.check, '#e8ebef');
  set(SLOT.black, '#141414');
  set(SLOT.metal, '#b9bec6');
  set(SLOT.leather, '#1b1917');
  set(SLOT.lips, '#a8605a');
  set(SLOT.sole, '#161616');
  const glow = new Array<THREE.Color>(16).fill(new THREE.Color(0, 0, 0)).map((c) => c.clone());
  glow[SLOT.reflect].copy(cols[SLOT.reflect]);
  glow[SLOT.hivis].copy(cols[SLOT.hivis]).multiplyScalar(0.35);
  glow[SLOT.check].copy(cols[SLOT.check]).multiplyScalar(0.5);
  // The moustache (the model's group 8): one in three by the name, the same on every page and every time (of
  // Officer 1 to 6, the most there are at once: 1 and 6).
  const beard = s % 3 === 0 ? 1 : 0;
  const m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.8, metalness: 0 });
  m.emissive = FIGURE_GLOW; // shared: the night's strength (net/swat.ts setTeamGlow)
  m.userData.palette = cols; // (tools/dev pictures can tint a slot)
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uPal = { value: cols };
    shader.uniforms.uPalGlow = { value: glow };
    shader.uniforms.uBeard = { value: beard };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
uniform float uBeard;
flat varying int vSlot;
varying float vShade;`)
      .replace('#include <skinning_vertex>', `#include <skinning_vertex>
float pGroup = floor(uv.x / 16.0);
if (pGroup > 0.5 && !(abs(pGroup - ${BEARD}.0) < 0.5 && uBeard > 0.5)) transformed = vec3(0.0);
vSlot = int(mod(floor(uv.x), 16.0));
vShade = uv.y;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
uniform vec3 uPal[16];
uniform vec3 uPalGlow[16];
flat varying int vSlot;
varying float vShade;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
diffuseColor.rgb = uPal[vSlot] * vShade;`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
totalEmissiveRadiance *= uPalGlow[vSlot];`);
  };
  m.customProgramCacheKey = () => 'police-officer';
  return m;
}

const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _q = new THREE.Quaternion();
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** An officer's figure; `null` before the model is in. */
export function buildOfficer(name: string, hitMaterial: THREE.Material, headBox: THREE.BufferGeometry, bodyBox: THREE.BufferGeometry): Body | null {
  const t = template;
  if (!t) return null;
  const model = SkeletonUtils.clone(t.scene) as THREE.Group;
  model.rotation.y = Math.PI; // the model faces +z; figures face -z
  const tilt = new THREE.Group(); // falling over: about the feet
  tilt.add(model);
  const root = new THREE.Group();
  root.add(tilt);
  const material = officerMaterial(name);
  let near: THREE.SkinnedMesh | null = null;
  let far: THREE.SkinnedMesh | null = null;
  let cloth: THREE.MeshStandardMaterial | null = null; // the person in uniform's (net/officerReal.ts)
  const number = Number(/\d+/.exec(name)?.[0] ?? 1);
  model.traverse((o) => {
    o.userData.ignoreRay = true;
    if (!(o as THREE.SkinnedMesh).isSkinnedMesh) return;
    const m = o as THREE.SkinnedMesh;
    m.material = material;
    m.castShadow = true;
    if (m.name.endsWith('_far')) far = m;
    else near = m;
  });
  const bone = (n: string) => model.getObjectByName(`police_${n}`)!;
  const head = bone('Head');
  const handR = bone('HandR');
  const chest = bone('Chest');
  const spine = bone('Spine');
  const neck = bone('Neck');
  const plainShape = (near as THREE.SkinnedMesh | null)!.geometry;

  // The pistol: drawn when the officer shoots, in the right hand, the barrel where he looks.
  const gun = gunModel('pistol');
  gun.traverse((o) => (o.userData.ignoreRay = true));
  const muzzle = gun.getObjectByName('muzzle');
  const box = new THREE.Box3().setFromObject(gun);
  const flash = muzzleFlash(0.18);
  flash.position.copy(muzzle ? muzzle.position : new THREE.Vector3(0, 0, box.min.z));
  gun.add(flash);
  gun.visible = false;
  root.add(gun);

  // Hit boxes: the head follows the head bone, the body stays upright, as a player's (net/swat.ts).
  const hitHead = new THREE.Mesh(headBox, hitMaterial);
  hitHead.position.y = 0.1;
  hitHead.userData = { player: name, part: 'head' };
  head.add(hitHead);
  const hitBody = new THREE.Mesh(bodyBox, hitMaterial);
  hitBody.position.y = 0.73;
  hitBody.userData = { player: name, part: 'body' };
  root.add(hitBody);

  const mixer = new THREE.AnimationMixer(model);
  const act = (n: string, once = false) => {
    const c = t.clips.get(n);
    if (!c) return null;
    const a = mixer.clipAction(c);
    if (once) {
      a.setLoop(THREE.LoopOnce, 1);
      a.clampWhenFinished = true;
    }
    a.play();
    a.setEffectiveWeight(0);
    return a;
  };
  const A: Record<string, THREE.AnimationAction | null> = {
    Idle: act('Idle'), Look: act('Look'), Look2: act('Look2'), Walk: act('Walk'), Jog: act('Jog'), Run: act('Run'), AimLegs: act('AimLegs'), WalkLegs: act('WalkLegs'), JogLegs: act('JogLegs'), RunLegs: act('RunLegs'),
    AimUpper: act('AimUpper'), LowUpper: act('LowUpper'), Spot: act('Spot', true), Cuff: act('Cuff'),
  };
  const W: Record<string, number> = Object.fromEntries(Object.keys(A).map((k) => [k, 0]));
  A.Idle?.setEffectiveWeight(1);
  W.Idle = 1;
  for (const g of GAITS) for (const n of [g, `${g}Legs`]) A[n]?.setEffectiveTimeScale(0); // moved by the stride's phase
  const jolt = new Jolt();
  let stand = number % STANDS.length; // two together don't look round at once
  let stoodT = 0;
  let spotting = false;
  let deathT = 0;
  let flashT = 0;
  let pending = 0;
  let skip = 0;
  let phase = 0;

  const body: Body = {
    root,
    hits: [hitHead, hitBody],
    shared: true,
    footfall: false,
    crouched: 0,
    flash() {
      flashT = 0.06;
      if (!gun.visible) return null;
      flash.fire();
      return flash.getWorldPosition(new THREE.Vector3());
    },
    flinch(by?: Blow) {
      const e = root.matrixWorld.elements;
      jolt.take(root, by ?? { x: e[12] - e[8], z: e[14] - e[10] }); // no `by`: from ahead
    },
    dispose() {
      material.dispose();
      cloth?.dispose();
      model.traverse((o) => {
        if ((o as THREE.SkinnedMesh).isSkinnedMesh) (o as THREE.SkinnedMesh).skeleton.dispose();
      });
      mixer.stopAllAction();
      mixer.uncacheRoot(model);
    },
    animate(dtFrame: number, p: Pose) {
      body.footfall = false;
      pending += dtFrame;
      const every = p.far > 70 ? 4 : p.far > 35 ? 2 : 1;
      if (++skip < every && p.alive && flashT <= 0) return;
      skip = 0;
      const dt = Math.min(pending, 0.25);
      pending = 0;
      const k = (rate: number) => 1 - Math.exp(-dt * rate);
      const alive = p.alive;
      // Near the full figure, further off the light one; on Medium and up a person in uniform.
      const plain = figuresPlain();
      if (!plain) bringReal();
      const person = plain ? null : real;
      const isFar = p.far > (person ? REAL_FAR : 30);
      if (near) {
        const m = near as THREE.SkinnedMesh;
        m.visible = !isFar;
        m.geometry = person ? person.shapes(number)[p.far > REAL_NEAR ? 1 : 0] : plainShape;
        m.material = person ? (cloth ??= person.material(number)) : material;
        m.receiveShadow = !!person;
        m.userData.noAO = !!person; // it has its own shade
      }
      if (far) (far as THREE.SkinnedMesh).visible = isFar;

      const gesture = alive ? p.gesture ?? null : null;
      const armed = alive && p.armed && !gesture;
      const moving = alive ? smooth(0.15, 0.5, p.speed) : 0;
      const spot = gesture === 'spot' ? 1 : 0;
      const cuff = gesture === 'cuff' ? 1 : 0;
      if (gesture === 'spot' && !spotting) A.Spot?.reset().play();
      spotting = gesture === 'spot';
      const rest = (1 - spot) * (1 - cuff);
      const run = smooth(3.1, 4.1, p.speed);
      const jog = smooth(2.0, 2.8, p.speed) * (1 - run);
      const gait = { Walk: 1 - run - jog, Jog: jog, Run: run };
      // Standing: one stand after another, each to its end.
      const still = A[STANDS[stand]];
      stoodT = moving < 0.5 && !armed ? stoodT + dt : 0;
      if (still && stoodT > still.getClip().duration - 0.3) {
        stand = (stand + 1) % STANDS.length;
        stoodT = 0;
        A[STANDS[stand]]?.reset().play();
      }
      const bare = armed ? 0 : rest;
      const held = armed ? rest : 0;
      const up = p.aim ? 1 : 0;
      const want: Record<string, number> = {
        Idle: 0, Look: 0, Look2: 0, AimLegs: (1 - moving) * held, AimUpper: held * up, LowUpper: held * (1 - up), Spot: spot, Cuff: cuff,
      };
      want[STANDS[stand]] = (1 - moving) * bare;
      for (const g of GAITS) (want[g] = moving * gait[g] * bare), (want[`${g}Legs`] = moving * gait[g] * held);
      let stride = 0;
      let going = 0;
      for (const [n, a] of Object.entries(A)) {
        if (!a) continue;
        W[n] += (want[n] - W[n]) * k(9);
        a.setEffectiveWeight(W[n]);
      }
      // One phase for every gait, as fast as the ground goes by: the planted foot stays put.
      for (const g of GAITS) {
        const w = W[g] + W[`${g}Legs`];
        stride += w * (t.even[g]?.dist ?? t.dist[g] ?? 1.6);
        going += w;
      }
      const before = phase;
      if (going > 0.01) phase = (phase + (Math.max(0.2, p.speed) * dt * going) / stride) % 1;
      for (const g of GAITS) for (const a of [A[g], A[`${g}Legs`]]) if (a) a.time = evenAt(t.even[g], phase) * a.getClip().duration;
      if (moving > 0.3 && (Math.floor(before * 2) !== Math.floor(phase * 2) || phase < before)) body.footfall = true;
      mixer.update(dt);

      // Falling, where physics doesn't do it (Low): backwards, about the feet, in half a second; up again at once when alive.
      deathT = alive ? 0 : Math.min(1, deathT + dt / 0.5);
      const e = deathT * deathT * (3 - 2 * deathT);
      tilt.rotation.x = (Math.PI / 2) * e;
      tilt.position.y = 0.12 * e;
      const out = W.AimUpper + W.LowUpper;
      const on = out > 0.01 ? W.AimUpper / out : 0;
      if (alive) {
        // The head looks up and down, and with a gun on someone the whole upper body.
        const tip = Math.max(-0.6, Math.min(0.6, p.pitch));
        chest.rotateX(-tip * 0.75 * on * Math.min(1, out));
        head.rotateX(-tip * (0.5 - 0.35 * on));
        root.updateWorldMatrix(true, false);
        jolt.step(dt, root);
        jolt.pose([spine, spine, chest], neck, head, rotateWorld);
      }

      // The pistol: in the right hand while the gun is out, at the ready pointing at the ground ahead.
      gun.visible = alive && out > 0.5 && p.far < 50;
      flashT -= dt;
      flash.visible = flashT > 0;
      if (gun.visible) {
        root.updateWorldMatrix(true, true);
        handR.getWorldPosition(_v);
        root.getWorldQuaternion(_q);
        _w.set(0, 0.02, -0.07).applyQuaternion(_q); // a little ahead of the wrist and up: the grip in the hand
        gun.position.copy(root.worldToLocal(_v.add(_w)));
        gun.rotation.set(Math.max(-0.6, Math.min(0.6, p.pitch)) * on - 0.75 * (1 - on), 0, 0);
      }
    },
  };
  return limping(body, (near as THREE.SkinnedMesh | null)!, figuresPlain, () => (gun.visible ? gun : null), named);
}
