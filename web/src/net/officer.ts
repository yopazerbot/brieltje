import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { gunModel } from '../weapon';
import { muzzleFlash } from '../world/effects';
import { FIGURE_GLOW, type Body, type Pose } from './swat';

/**
 * The village police's officer (server/police.mjs, world/police.ts): a patrol officer built in Blender by tools/police.py
 * (web/public/models/police.glb): a navy jacket under a fluorescent yellow-green vest with silver bands and POLICE on its
 * back, a duty belt, a radio, a plain badge, navy trousers with a light stripe, boots, a peaked cap with a chequered band.
 *
 * Loaded only when the police are first needed (net/avatars.ts loadOfficers, a dynamic import): a phone that never
 * meets an officer downloads none of it. One skinned mesh near (about 5,700 triangles) and one far (1,500), one draw
 * each, coloured from a palette by the slot in their UVs (as the villagers are): no texture at all. At most six of them.
 *
 * Moving: the clips made with the model (Idle, Walk, Jog) blended by speed, the walk and the jog played at the pace they
 * go so the feet keep to the ground. A gun drawn: the Aim clip's arms over the legs of the walk, the jog or the stand,
 * the pistol in the right hand. A gesture from the server (Pose.gesture): Spot (seen you: a hand to the radio, the other
 * arm pointing, once) or Cuff (the arrest). Down: falls backwards.
 */

const URL_GLB = '/models/police.glb';
const ARM = /_(Clavicle|UpperArm|LowerArm|Hand)[LR]\./;
/** The palette's slots (tools/police.py, as the villagers' tools/villagers.py) */
const SLOT = { skin: 0, hair: 1, jacket: 2, trousers: 3, boots: 4, hivis: 5, reflect: 6, stripe: 7, letters: 8, check: 9, black: 10, metal: 11, leather: 13, lips: 14, sole: 15 };
const BEARD = 8;
/** The moustache (the model's group 8): off for now; from the front it read as a dark spot on the lip. */
const MOUSTACHE = false;
const SKINS = ['#e3b696', '#d29e7b', '#c08463', '#a46c4c', '#ebc5a8', '#87553a'];
const HAIRS = ['#2b2018', '#3d2a1c', '#5a4030', '#1d1a18', '#7a6a5a'];

interface Template {
  scene: THREE.Group;
  clips: Map<string, THREE.AnimationClip>;
  dist: Record<string, number>;
}
let template: Template | null = null;

/** Starts loading the model (once); resolves false if it can't be loaded (the placeholder figure stays then). */
export const officerReady: Promise<boolean> = new GLTFLoader().loadAsync(URL_GLB).then(
  (gltf) => {
    const clips = new Map<string, THREE.AnimationClip>();
    for (const c of gltf.animations) clips.set(c.name.replace(/^police_/, ''), c);
    // The arms alone of the aim (laid over the legs of the others), and the others without their arms.
    const only = filtered;
    for (const n of ['Idle', 'Walk', 'Jog']) {
      const c = clips.get(n);
      if (c) clips.set(`${n}Legs`, only(c, (t) => !ARM.test(t), `${n}Legs`));
    }
    const aim = clips.get('Aim');
    if (aim) clips.set('AimArms', only(aim, (t) => ARM.test(t), 'AimArms'));
    let dist: Record<string, number> = {};
    gltf.scene.traverse((o) => {
      if (typeof o.userData.clips === 'string') dist = JSON.parse(o.userData.clips) as Record<string, number>;
      if ((o as THREE.SkinnedMesh).isSkinnedMesh) {
        const g = (o as THREE.SkinnedMesh).geometry;
        g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 1.3); // any pose
      }
    });
    template = { scene: gltf.scene, clips, dist };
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

export const hasOfficer = (): boolean => !!template;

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
  const beard = MOUSTACHE && (s >>> 8) % 3 === 0 ? 1 : 0; // one in three wears a moustache, once it reads well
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
  const A = {
    Idle: act('Idle'), Walk: act('Walk'), Jog: act('Jog'), IdleLegs: act('IdleLegs'), WalkLegs: act('WalkLegs'), JogLegs: act('JogLegs'),
    AimArms: act('AimArms'), Spot: act('Spot', true), Cuff: act('Cuff'),
  };
  const W: Record<string, number> = Object.fromEntries(Object.keys(A).map((k) => [k, 0]));
  A.Idle?.setEffectiveWeight(1);
  W.Idle = 1;
  const walkPace = (t.dist.Walk ?? 1.6) / (A.Walk?.getClip().duration ?? 1);
  const jogPace = (t.dist.Jog ?? 2.4) / (A.Jog?.getClip().duration ?? 0.7);
  let spotting = false;
  let deathT = 0;
  let flinchT = 0;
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
    flinch() {
      flinchT = 0.3;
    },
    dispose() {
      material.dispose();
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
      // Near the full figure, further off the light one.
      const isFar = p.far > 30;
      if (near) (near as THREE.SkinnedMesh).visible = !isFar;
      if (far) (far as THREE.SkinnedMesh).visible = isFar;

      const gesture = alive ? p.gesture ?? null : null;
      const armed = alive && p.armed && !gesture;
      const moving = alive ? smooth(0.15, 0.5, p.speed) : 0;
      const run = smooth(2.3, 3.3, p.speed);
      const spot = gesture === 'spot' ? 1 : 0;
      const cuff = gesture === 'cuff' ? 1 : 0;
      if (gesture === 'spot' && !spotting) A.Spot?.reset().play();
      spotting = gesture === 'spot';
      const rest = (1 - spot) * (1 - cuff);
      const want: Record<string, number> = {
        Idle: armed ? 0 : (1 - moving) * rest, Walk: armed ? 0 : moving * (1 - run) * rest, Jog: armed ? 0 : moving * run * rest,
        IdleLegs: armed ? (1 - moving) * rest : 0, WalkLegs: armed ? moving * (1 - run) * rest : 0, JogLegs: armed ? moving * run * rest : 0,
        AimArms: armed ? rest : 0, Spot: spot, Cuff: cuff,
      };
      for (const [n, a] of Object.entries(A)) {
        if (!a) continue;
        W[n] += (want[n] - W[n]) * k(9);
        a.setEffectiveWeight(W[n]);
      }
      // The walk and the jog at the pace they go: the planted foot stays put.
      const pace = Math.max(0.3, p.speed);
      for (const [n, base] of [['Walk', walkPace], ['WalkLegs', walkPace], ['Jog', jogPace], ['JogLegs', jogPace]] as const) A[n]?.setEffectiveTimeScale(pace / base);
      const before = phase;
      const loco = W.Walk + W.WalkLegs > W.Jog + W.JogLegs ? A.Walk : A.Jog;
      if (loco) phase = (loco.time / loco.getClip().duration) % 1;
      if (moving > 0.3 && (Math.floor(before * 2) !== Math.floor(phase * 2) || phase < before)) body.footfall = true;
      mixer.update(dt);

      // Falling: backwards, about the feet, in half a second; up again at once when alive.
      deathT = alive ? 0 : Math.min(1, deathT + dt / 0.5);
      const e = deathT * deathT * (3 - 2 * deathT);
      tilt.rotation.x = (Math.PI / 2) * e;
      tilt.position.y = 0.12 * e;
      // A hit: the chest knocked back a moment.
      if (flinchT > 0) {
        flinchT = Math.max(0, flinchT - dt);
        chest.rotateX(-0.35 * Math.sin((Math.PI * flinchT) / 0.3));
      }
      // The head nods up and down with where he looks.
      if (alive) head.rotateX(-Math.max(-0.6, Math.min(0.6, p.pitch)) * 0.5);

      // The pistol: in the right hand while the gun is out.
      gun.visible = W.AimArms > 0.5 && p.far < 50;
      flashT -= dt;
      flash.visible = flashT > 0;
      if (gun.visible) {
        root.updateWorldMatrix(true, true);
        handR.getWorldPosition(_v);
        root.getWorldQuaternion(_q);
        _w.set(0, 0.02, -0.07).applyQuaternion(_q); // a little ahead of the wrist and up: the grip in the hand
        gun.position.copy(root.worldToLocal(_v.add(_w)));
        gun.rotation.set(Math.max(-0.6, Math.min(0.6, p.pitch)), 0, 0);
      }
    },
  };
  return body;
}
