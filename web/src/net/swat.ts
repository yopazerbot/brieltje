import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { gunModel, WEAPON_IDS, type WeaponId } from '../weapon';
import { muzzleFlash } from '../world/effects';
import { wearPaint } from '../world/paintOn';
import { GRIPS, gripPose, fitGrip, slideBack, alignHand } from './grip';
import type { RiderFeel } from '../world/horses';

/**
 * Other players as a rigged, animated character: the "SWAT" model by
 * Quaternius (CC0, poly.pizza/m/Btfn3G5Xv4), recoloured per player, with a
 * helmet in their colour and the gun they hold.
 *
 * One mesh, one draw: the model's nine parts are merged into one skinned mesh
 * when it loads. Each part's colour comes from a small picture per player (the
 * palette: suit, gear, skin, visor, helmet, and a team game's marks), so a figure costs one draw and one
 * shadow draw, and every figure shares one shader. Its bounds are set by hand
 * (an animated body isn't where its rest pose is), so figures out of view and
 * out of the sun's shadow area cost nothing.
 *
 * Moving: the walk, run, strafe and run-back clips are blended by speed and
 * direction and all played at one shared phase of the stride, which advances
 * with the distance covered: the feet stay planted at any speed. Standing, the
 * upper body turns to where they look and the legs follow with a step when the
 * twist gets large. Crouching bends the knees (the hips go down, the legs reach
 * the feet where the clip put them). In the air the legs tuck up, and a hard
 * landing dips the knees. Flying, the legs hang and the body leans into the
 * flight. On a horse they sit in the saddle, the balls of their feet on the stirrups' treads and their hands on
 * the reins (the left alone with the pistol): the seat goes with the horse's back, rises at the trot, goes forward
 * into a half seat at the gallop and folds over a jump.
 * The head looks up and down with them, and a shot hit plays a flinch on top.
 *
 * Both hands hold the gun: after the animation has posed the body, each arm
 * is bent (two-bone IK) so the hands land on the gun's grip and fore-end.
 * Long guns sit in the right shoulder, with the chest turned a little so the
 * left hand reaches (the model's arms are short); the pistol is held out in
 * front with both hands. A shot pushes the gun back and up, and the hands
 * go with it.
 */

export interface Pose {
  /** m/s, and its parts along and across where they face */
  speed: number;
  forward: number;
  side: number;
  armed: boolean;
  /** The gun at their eye: the head goes down to the sights, the shoulders in */
  aim?: boolean;
  alive: boolean;
  crouch: boolean;
  flying: boolean;
  pitch: number;
  weapon: WeaponId;
  /** Where they look (rad, world, as a camera's yaw): the root faces this way */
  yaw: number;
  /** How high their feet are over the ground under them (m), and how fast they rise (m/s) */
  air: number;
  vy: number;
  /** On a horse: the way it faces (as a camera's yaw); null on foot */
  seat: number | null;
  /** Metres from the camera: far figures are updated less often and hold no gun in view */
  far: number;
  /** On a bike (world/bike.ts, with `seat`): where the feet go (the pedals) and the hands (the grips), left then right, in the world */
  bike?: { pedals: [THREE.Vector3, THREE.Vector3]; grips: [THREE.Vector3, THREE.Vector3] } | null;
  /**
   * In a car's seat (world/carPeople.ts, with `seat`): where the ankles and the wrists go, left then right, in the world;
   * how far the head turns (rad, to the left); how far apart the knees go (m)
   */
  car?: { feet: [THREE.Vector3, THREE.Vector3]; hands: [THREE.Vector3, THREE.Vector3]; head: number; knees: number } | null;
  /** On a horse (world/horses.ts, with `seat`): its stirrups and how its saddle moves */
  horse?: RiderFeel | null;
  /** Getting on or off a horse (net/avatars.ts): how far into the saddle, 0 standing beside it .. 1 seated */
  ride?: number;
  /** A village police officer's gesture (server/police.mjs, wire FLAG.gesture): seen you (a hand to the radio, pointing), or the arrest */
  gesture?: 'holster' | 'spot' | 'cuff' | null;
  /** Taken in by an officer (net/handsUp.ts): both hands up over the head, no gun */
  handsUp?: boolean;
  /** On foot, taking hold of something (world/carJack.ts): where the wrists go, left then right, in the world, and how much (0 to 1) */
  grab?: { hands: [THREE.Vector3, THREE.Vector3]; w: number } | null;
}

export interface Body {
  /** Feet at y = 0, facing -z */
  root: THREE.Object3D;
  /** Invisible hit boxes, userData { player, part } */
  hits: THREE.Mesh[];
  animate(dt: number, pose: Pose): void;
  /** Muzzle flash; returns where the muzzle is */
  flash(): THREE.Vector3 | null;
  /** Where the muzzle of the gun they hold is now; null without one in view */
  muzzle?(): THREE.Vector3 | null;
  /** A short flinch when hit */
  flinch?(): void;
  /** Geometry shared with other figures (not to be disposed) */
  shared?: boolean;
  /** A foot came down in the last animate (the footsteps follow the legs) */
  footfall?: boolean;
  /** How far the hips are lowered (crouching), 0..1, for the name over them */
  crouched?: number;
  /** Let go of what this figure alone uses on the graphics card */
  dispose?(): void;
}

export interface Outfit {
  main: string;
  dark: string;
}

const HEIGHT = 1.8;
/** How far the hips sit under the saddle's point when riding (m, from where the feet would be standing). */
export const SEAT_HIP = 0.8;
/**
 * The seat on a horse (m, rad): the hip joints over the saddle's deepest point and a little behind it, the ankles over
 * and behind the stirrup's tread (the ball of the foot on it), the heels down, the toes a little out; the back upright
 * at a halt and a walk, a little forward at the trot, a half seat at the gallop and the fold over a jump.
 */
const RIDE = {
  hipUp: 0.085, hipBack: 0.03, ankleUp: 0.03, ankleBack: 0.07, ankleIn: 0.03, heel: 0.3, toeOut: 0.12,
  lean: { halt: 0.05, trot: 0.12, post: 0.08, gallop: 0.42, jump: 0.38 },
  post: 0.07, // m the hips rise out of the saddle at a rising trot
};
/**
 * Which of the model's animations to use when holding a gun. The arms are posed by IK
 * either way; these give the legs and a square, upright stance (the 'Gun_Shoot' clip
 * turns the body side-on and bows the head).
 */
export const CLIPS = { armedIdle: 'Idle_Gun_Pointing', armedRun: 'Run_Shoot' };
/**
 * The locomotion clips: how fast each carries the body when played at its own pace (m/s, from
 * the planted foot, at the figure's 1.8 m) and where in it (0..1) the left foot comes down.
 * They are all played at one phase of the stride, so the feet stay planted in any blend.
 * The walk played backwards is the walk back: there its left foot lands where it lifted.
 */
const GAIT: Record<string, { speed: number; left: number }> = {
  Walk: { speed: 1.35, left: 0.03 },
  Walk_Back: { speed: 1.35, left: 0.63 },
  Run: { speed: 2.96, left: 0.46 },
  Run_Shoot: { speed: 2.93, left: 0.44 },
  Run_Back: { speed: 2.97, left: 0.32 },
  Run_Left: { speed: 2.97, left: 0 },
  Run_Right: { speed: 2.97, left: 0.46 },
};
/** A long gun's butt ahead of the shoulder's joint (m: on the vest, not in it), and how far the left hand may slide back along the gun. */
const BUTT = 0.085;
const SLIDE = 0.2;
const CROUCH_DROP = 0.3; // m the hips go down crouching (the head ends near a crouching player's eye)
const CROUCH_LEAN = 0.45; // rad the upper body leans forward crouching
const TWIST = 1.05; // rad the upper body turns before the legs step round (standing)
const MAX_TWIST = 1.4;
/** Long guns are drawn a little smaller in the figures' hands: the model's arms are short. */
const GUN_SCALE: Record<WeaponId, number> = { pistol: 1, rifle: 0.85, shotgun: 0.85, sniper: 0.82, bazooka: 0.85, launcher: 0.85, laser: 0.85 };
/**
 * The palette's columns: what each part of the model is painted with. The upper arms, the bands round them, the plate
 * carrier and the band round the helmet have columns of their own for a team game's marks (TeamLook); outside one they
 * are painted as the suit, the gear and the helmet around them.
 */
const SLOT = { main: 0, dark: 1, skin: 2, visor: 3, helmet: 4, sleeve: 5, armBand: 6, vest: 7, helmetBand: 8 } as const;
const SLOTS = 16;
const SKIN = '#7e5e48';
const VISOR = '#151515';
/**
 * Where the team's marks are on the model as it stands in its rest pose (m; arms out sideways along x, facing +z): a
 * band round the middle of each upper arm (|x|), the plate carrier above the belt (y), and round the helmet a band
 * above the visor's middle (y from it), on its sides and back only (z: the front is the visor's).
 */
const MARKS = { armBand: [0.2, 0.245], vestFrom: 1.1, helmetBand: [0.025, 0.07], helmetBandBack: 0.12 } as const;

/**
 * A team's look in a team game (net/avatars.ts): its suit for everyone on it instead of their own outfit, its colour on
 * the helmet, both upper arms and the plate carrier, and a band of a second colour round the helmet and each arm.
 */
export interface TeamLook {
  suit: Outfit;
  /** The helmet and the upper arms */
  mark: string;
  /** The plate carrier, front and back */
  vest: string;
  /** The bands round the helmet and the arms */
  band: string;
  /** The bands catch light at night (reflective, as the cat's eyes on a helmet band); else only the colours do */
  bandGlows: boolean;
  /** A peak at the front of the helmet: the village police's cap (net/avatars.ts POLICE_LOOK) */
  cap?: boolean;
}

interface Template {
  scene: THREE.Group;
  clips: Map<string, THREE.AnimationClip>;
  flinch: THREE.AnimationClip | null;
  scale: number;
  lift: number;
  /** The nine parts merged into one skinned mesh painted from a palette (false: the parts as loaded) */
  merged: boolean;
  grip: ReturnType<typeof gripPose>;
}
let template: Template | null = null;

/** A copy of an attribute as a plain array (the loader's may be interleaved), in `Kind`: the vertices `from` lists, in its order. */
function plain(a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, Kind: Float32ArrayConstructor | Uint16ArrayConstructor, from: number[]): THREE.BufferAttribute {
  const s = a.itemSize;
  const out = new Kind(from.length * s);
  const get = [a.getX, a.getY, a.getZ, a.getW];
  for (let i = 0; i < from.length; i++) for (let c = 0; c < s; c++) out[i * s + c] = get[c].call(a, from[i]);
  return new THREE.BufferAttribute(out, s);
}

const near = (a: THREE.Matrix4, b: THREE.Matrix4) => a.elements.every((v, i) => Math.abs(v - b.elements[i]) <= 1e-4 * Math.max(1, Math.abs(v)));

/**
 * The model's parts (legs, feet, body, head; each one to three materials) as one skinned mesh.
 * Each part keeps its colour through its texture coordinates, which point at a column of the
 * palette; the helmet (the gear's part of the head above the middle of the visor) gets a column
 * of its own, for the player's colour, and so do the places of a team game's marks (MARKS). Returns false (the parts stay) if they don't share one
 * skeleton and bind pose.
 */
function mergeParts(scene: THREE.Group): boolean {
  const parts: THREE.SkinnedMesh[] = [];
  scene.traverse((o) => {
    if ((o as THREE.SkinnedMesh).isSkinnedMesh) parts.push(o as THREE.SkinnedMesh);
  });
  scene.updateMatrixWorld(true);
  const first = parts[0];
  if (!first) return false;
  const one = parts.every((p) => {
    const a = p.skeleton;
    const b = first.skeleton;
    return a.bones.length === b.bones.length && a.bones.every((bone, i) => bone === b.bones[i]) && a.boneInverses.every((m, i) => near(m, b.boneInverses[i]))
      && near(p.bindMatrix, first.bindMatrix) && near(p.matrixWorld, first.matrixWorld) && !Array.isArray(p.material);
  });
  if (!one) return false;
  // The middle of the visor, in the rest pose: above it the head's gear is the helmet.
  const v = new THREE.Vector3();
  let visorY = NaN;
  const visor = parts.find((p) => (p.material as THREE.Material).name === 'Visor');
  if (visor) {
    const box = new THREE.Box3();
    const pos = visor.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) box.expandByPoint(v.fromBufferAttribute(pos, i).applyMatrix4(visor.matrixWorld));
    visorY = (box.min.y + box.max.y) / 2;
  }
  const geos: THREE.BufferGeometry[] = [];
  const mid = new THREE.Vector3();
  for (const p of parts) {
    const name = (p.material as THREE.Material).name;
    const base = name === 'Swat' ? SLOT.main : name === 'Skin' ? SLOT.skin : name === 'Visor' ? SLOT.visor : SLOT.dark;
    const head = /head/i.test(p.name) || /head/i.test(p.parent?.name ?? '');
    const src = p.geometry;
    const pos = src.attributes.position;
    const si = src.attributes.skinIndex;
    const sw = src.attributes.skinWeight;
    const corner = (t: number) => (src.index ? src.index.getX(t) : t);
    const corners = src.index ? src.index.count : pos.count;
    /** The bone that moves a vertex most. */
    const boneOf = (i: number) => {
      let best = 0;
      for (let k = 1; k < 4; k++) if (sw.getComponent(i, k) > sw.getComponent(i, best)) best = k;
      return p.skeleton.bones[si.getComponent(i, best)]?.name ?? '';
    };
    // Each triangle's column, from where it is in the rest pose and the bone that moves it (two of its corners agree,
    // or the middle one's): the head's gear above the visor's middle is the helmet, and the team's marks (MARKS).
    const slotOf = (t: number): number => {
      mid.set(0, 0, 0);
      for (let k = 0; k < 3; k++) mid.add(v.fromBufferAttribute(pos, corner(t + k)).applyMatrix4(p.matrixWorld));
      mid.divideScalar(3);
      const [b0, b1, b2] = [0, 1, 2].map((k) => boneOf(corner(t + k)));
      const bone = b0 === b1 || b0 === b2 ? b0 : b1;
      const x = Math.abs(mid.x);
      if (base === SLOT.main && /^(UpperArm|Shoulder)/.test(bone)) return x > MARKS.armBand[0] && x < MARKS.armBand[1] ? SLOT.armBand : SLOT.sleeve;
      if (base === SLOT.dark && head && !Number.isNaN(visorY) && mid.y > visorY) {
        const up = mid.y - visorY;
        return up > MARKS.helmetBand[0] && up < MARKS.helmetBand[1] && mid.z < MARKS.helmetBandBack ? SLOT.helmetBand : SLOT.helmet;
      }
      if (base === SLOT.dark && !head && /^(Chest|Torso|Abdomen|Shoulder)/.test(bone) && mid.y > MARKS.vestFrom) return SLOT.vest;
      return base;
    };
    // A vertex shared by triangles of two columns is copied, one for each: every triangle is one colour.
    const kept = new Map<number, number>();
    const from: number[] = [];
    const cols: number[] = [];
    const index: number[] = [];
    for (let t = 0; t < corners; t += 3) {
      const s = slotOf(t);
      for (let k = 0; k < 3; k++) {
        const i = corner(t + k);
        let j = kept.get(i * SLOTS + s);
        if (j === undefined) {
          j = from.length;
          kept.set(i * SLOTS + s, j);
          from.push(i);
          cols.push(s);
        }
        index.push(j);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', plain(pos, Float32Array, from));
    g.setAttribute('normal', plain(src.attributes.normal, Float32Array, from));
    g.setAttribute('skinIndex', plain(si, Uint16Array, from));
    g.setAttribute('skinWeight', plain(sw, Float32Array, from));
    const uv = new Float32Array(from.length * 2);
    for (let i = 0; i < from.length; i++) uv.set([(cols[i] + 0.5) / SLOTS, 0.5], i * 2);
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setIndex(index);
    geos.push(g);
  }
  const geometry = mergeGeometries(geos);
  if (!geometry) return false;
  const mesh = new THREE.SkinnedMesh(geometry, new THREE.MeshStandardMaterial());
  mesh.name = 'SwatFigure';
  mesh.position.copy(first.position);
  mesh.quaternion.copy(first.quaternion);
  mesh.scale.copy(first.scale);
  first.parent!.add(mesh);
  mesh.bind(first.skeleton, first.bindMatrix);
  for (const p of parts) p.removeFromParent();
  return true;
}

/** Starts loading at once; resolves false if the model can't be loaded (block figures are used then). */
export const swatReady: Promise<boolean> = new GLTFLoader().loadAsync('/models/swat.glb').then(
  (gltf) => {
    const box = new THREE.Box3().setFromObject(gltf.scene);
    const scale = HEIGHT / (box.max.y - box.min.y);
    const clips = new Map(gltf.animations.map((c) => [c.name.split('|').pop()!, c]));
    // The walk backwards is the walk played in reverse: a clip of its own, so it can blend with the walk.
    const walk = clips.get('Walk');
    if (walk) clips.set('Walk_Back', Object.assign(walk.clone(), { name: 'Walk_Back' }));
    // The hit reaction, played on top of whatever the body is doing (rotations only, so it doesn't slide).
    const hit = clips.get('HitRecieve');
    let flinch: THREE.AnimationClip | null = null;
    if (hit) {
      flinch = hit.clone();
      flinch.tracks = flinch.tracks.filter((tr) => tr.name.endsWith('.quaternion'));
      THREE.AnimationUtils.makeClipAdditive(flinch);
    }
    const merged = mergeParts(gltf.scene);
    const reference = SkeletonUtils.clone(gltf.scene);
    reference.rotation.y = Math.PI;
    const grip = gripPose(reference, clips.get('Run_Shoot') ?? clips.get(CLIPS.armedIdle)!);
    template = { scene: gltf.scene, clips, flinch, scale, lift: -box.min.y * scale, merged, grip };
    return true;
  },
  () => false,
);

export const hasSwat = (): boolean => !!template;

/** Where the police cap's peak sits from the head bone in the rest pose (m): up, and ahead of it. */
const CAP = { up: 0.165, ahead: 0.1 };
let peakGeo: THREE.BufferGeometry | null = null;
const peakMats = new Map<string, THREE.Material>();
/** The cap's peak: a thin half disc, tilted down a little at the front. */
function capPeak(): THREE.BufferGeometry {
  if (!peakGeo) {
    peakGeo = new THREE.CylinderGeometry(0.13, 0.13, 0.014, 14, 1, false, Math.PI / 2, Math.PI); // the half towards -z: ahead
    peakGeo.scale(1, 1, 0.75);
    peakGeo.rotateX(-0.18); // its front edge lower
  }
  return peakGeo;
}
function capMaterial(color: string): THREE.Material {
  let m = peakMats.get(color);
  if (!m) peakMats.set(color, (m = new THREE.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0.1 })));
  return m;
}

/** A holder on a bone whose units are metres again (bones carry the model's scale). */
function holder(bone: THREE.Object3D, model: THREE.Object3D): THREE.Group {
  model.updateMatrixWorld(true);
  const s = bone.getWorldScale(new THREE.Vector3()).divide(model.parent ? model.parent.getWorldScale(new THREE.Vector3()) : new THREE.Vector3(1, 1, 1));
  const h = new THREE.Group();
  h.scale.set(1 / s.x, 1 / s.y, 1 / s.z);
  bone.add(h);
  return h;
}

/**
 * A player's palette: one pixel per part (see SLOT), sRGB, read without filtering. In a team game the team's suit and
 * marks; else their own outfit, the helmet in their colour, the marks' places painted as what is round them.
 */
function palette(outfit: Outfit, color: string, team: TeamLook | null = null): THREE.DataTexture {
  return paletteOf(team
    ? [team.suit.main, team.suit.dark, SKIN, VISOR, team.mark, team.mark, team.band, team.vest, team.band]
    : [outfit.main, outfit.dark, SKIN, VISOR, color, outfit.main, outfit.main, outfit.dark, color]);
}

/** One pixel per column, sRGB (`k` scales the colours: a glow's strength), the rest black. */
function paletteOf(cols: (string | null)[], k: number[] = []): THREE.DataTexture {
  const data = new Uint8Array(SLOTS * 4);
  const c = new THREE.Color();
  cols.forEach((hex, i) => {
    if (!hex) return;
    c.setStyle(hex, THREE.NoColorSpace).multiplyScalar(k[i] ?? 1); // the hex's own (sRGB) numbers: the texture is decoded as sRGB
    data.set([Math.round(c.r * 255), Math.round(c.g * 255), Math.round(c.b * 255), 255], i * 4);
  });
  const tex = new THREE.DataTexture(data, SLOTS, 1, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

/**
 * The marks at night: what of a figure shows its own light (the emissive map; the same columns as the palette), one
 * shared by everyone of a team, none outside a team game. Every figure has one (so all share one shader) and the same
 * strength (GLOW, set by the night: setTeamGlow): by day next to nothing, at night as a reflective band in a street
 * lamp's light, never a lamp.
 */
const NO_GLOW = paletteOf([]);
const glows = new Map<TeamLook, THREE.DataTexture>();
const glowOf = (team: TeamLook | null): THREE.DataTexture => {
  if (!team) return NO_GLOW;
  let tex = glows.get(team);
  if (!tex) {
    const band = team.bandGlows ? team.band : null;
    tex = paletteOf([null, null, null, null, team.mark, team.mark, band, team.vest, band], [0, 0, 0, 0, 1, 1, 1, 0.4, 1]);
    glows.set(team, tex);
  }
  return tex;
};
const GLOW = new THREE.Color(0, 0, 0);
/** The night's strength of the figures' own light (setTeamGlow), shared with the police officer's material (net/officer.ts) */
export const FIGURE_GLOW = GLOW;
const GLOW_DAY = 0.04;
const GLOW_NIGHT = 0.36;

/** How dark it is (0 day .. 1 night, main.ts mood.night): how much the team's marks show their own light. */
export function setTeamGlow(night: number): void {
  GLOW.setScalar(GLOW_DAY + GLOW_NIGHT * Math.min(1, Math.max(0, night)));
}

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _d = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _p = new THREE.Quaternion();
const _r = new THREE.Quaternion();
const _ray = new THREE.Ray();
const _m = new THREE.Matrix4();
const _box = new THREE.Box3();
const _sphere = new THREE.Sphere();

const _s = new THREE.Vector3();
/** A bone's world rotation from its world matrix (kept up to date by whoever moved it). */
const worldQuat = (o: THREE.Object3D, out: THREE.Quaternion) => {
  o.matrixWorld.decompose(_s, out, _s);
  return out;
};
const worldPos = (o: THREE.Object3D, out: THREE.Vector3) => out.setFromMatrixPosition(o.matrixWorld);

/**
 * Turn a bone (in world space) so that the direction `from` comes to point along `to`. The
 * bone's and its parent's world matrices must be up to date; the bone's branch is brought up to date.
 */
function turnBone(bone: THREE.Object3D, from: THREE.Vector3, to: THREE.Vector3): void {
  _q.setFromUnitVectors(from.normalize(), to.normalize());
  worldQuat(bone, _p);
  _p.premultiply(_q); // the new world rotation
  worldQuat(bone.parent!, _q);
  bone.quaternion.copy(_q.invert().multiply(_p));
  bone.updateMatrixWorld(true);
}

/** Turn a bone by `angle` round a world axis (its children go with it; matrices are brought up to date by the caller). */
function rotateWorld(bone: THREE.Object3D, axis: THREE.Vector3, angle: number): void {
  if (Math.abs(angle) < 1e-4) return;
  _r.setFromAxisAngle(axis, angle);
  bone.getWorldQuaternion(_p);
  _p.premultiply(_r);
  bone.parent!.getWorldQuaternion(_q);
  bone.quaternion.copy(_q.invert().multiply(_p));
}

/**
 * Two-bone IK: bend upper arm and forearm so the wrist reaches `target` (as far as the
 * arm can), with the elbow pointing towards `pole`. Legs too: thigh, shin, ankle, knee.
 */
function reach(upper: THREE.Object3D, lower: THREE.Object3D, wrist: THREE.Object3D, target: THREE.Vector3, pole: THREE.Vector3): void {
  const a = worldPos(upper, _a);
  const b = worldPos(lower, _b);
  const c = worldPos(wrist, _c);
  const lab = a.distanceTo(b);
  const lbc = b.distanceTo(c);
  const dir = _d.copy(target).sub(a);
  const lat = Math.min(Math.max(dir.length(), 0.01), (lab + lbc) * 0.999);
  dir.normalize();
  const cosA = Math.min(1, Math.max(-1, (lab * lab + lat * lat - lbc * lbc) / (2 * lab * lat)));
  const bend = pole.clone().sub(a);
  bend.addScaledVector(dir, -bend.dot(dir)).normalize();
  const elbow = a.clone().addScaledVector(dir, cosA * lab).addScaledVector(bend, Math.sqrt(1 - cosA * cosA) * lab);
  turnBone(upper, b.clone().sub(a), elbow.sub(a));
  worldPos(lower, _b);
  worldPos(wrist, _c);
  turnBone(lower, _c.clone().sub(_b), target.clone().sub(_b));
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const LOCO = ['Walk', 'Walk_Back', 'Run', 'Run_Shoot', 'Run_Back', 'Run_Left', 'Run_Right'] as const;
type Loco = (typeof LOCO)[number];

export function buildSwat(name: string, color: string, outfit: Outfit, hitMaterial: THREE.Material, headBox: THREE.BufferGeometry, bodyBox: THREE.BufferGeometry, team: TeamLook | null = null): Body {
  const t = template!;
  const model = SkeletonUtils.clone(t.scene) as THREE.Group;
  model.scale.setScalar(t.scale);
  model.position.y = t.lift;
  model.rotation.y = Math.PI; // the model faces +z; players face -z
  const root = new THREE.Group();
  root.add(model);

  // Paint: one material with the player's palette (merged), or the parts recoloured (as loaded).
  const mats = new Map<string, THREE.Material>();
  let figure: THREE.SkinnedMesh | null = null;
  model.traverse((o) => {
    o.userData.ignoreRay = true;
    if (!(o instanceof THREE.Mesh)) return;
    o.castShadow = true;
    if (t.merged && o.name === 'SwatFigure') {
      figure = o as THREE.SkinnedMesh;
      const m = new THREE.MeshStandardMaterial({ map: palette(outfit, color, team), emissiveMap: glowOf(team), roughness: 0.85, metalness: 0.4 });
      m.emissive = GLOW; // shared by every figure: the night's strength (setTeamGlow)
      o.material = m;
      return;
    }
    o.frustumCulled = false; // animated: the bind-pose bounds are not where the body is
    const recolour = (m: THREE.Material) => {
      if (!mats.has(m.name)) {
        const c = (m as THREE.MeshStandardMaterial).clone();
        if (m.name === 'Swat') c.color.set(outfit.main);
        if (m.name === 'Swat_Black') c.color.set(outfit.dark);
        c.roughness = 0.85;
        mats.set(m.name, c);
      }
      return mats.get(m.name)!;
    };
    o.material = Array.isArray(o.material) ? o.material.map(recolour) : recolour(o.material);
  });

  // The loader drops the dot from bone names: 'Wrist.R' becomes 'WristR'.
  const bone = (n: string) => model.getObjectByName(n)!;
  const head = bone('Head');
  const neck = bone('Neck');
  const chest = bone('Chest');
  const spine = [bone('Abdomen'), bone('Torso'), chest];
  const hips = bone('Body'); // the pelvis: the upper body and both thighs hang from it
  const arms = {
    r: { upper: bone('UpperArmR'), lower: bone('LowerArmR'), wrist: bone('WristR') },
    l: { upper: bone('UpperArmL'), lower: bone('LowerArmL'), wrist: bone('WristL') },
  };
  const armList = [arms.r, arms.l];
  root.updateWorldMatrix(true, true);
  const armLengths = armList.map((arm) => {
    const elbow = worldPos(arm.lower, new THREE.Vector3());
    return worldPos(arm.upper, new THREE.Vector3()).distanceTo(elbow) + elbow.distanceTo(worldPos(arm.wrist, new THREE.Vector3()));
  });
  // The feet hang from the root, not from the shins: lowering the hips leaves them planted.
  const legs = (['L', 'R'] as const).map((s) => ({
    upper: bone(`UpperLeg${s}`), lower: bone(`LowerLeg${s}`), ankle: bone(`LowerLeg${s}_end`), foot: bone(`Foot${s}`),
    sign: s === 'L' ? -1 : 1, // the model's left is the player's left: -x in the root
    planted: new THREE.Vector3(), target: new THREE.Vector3(),
  }));
  const ikLegs = legs.every((l) => l.upper && l.lower && l.ankle && l.foot) && !!hips;
  // The bones posed here after the clips, and their pose straight from the clips. The mixer only
  // writes a bone whose value changed (and never one no clip moves, like the abdomen), so each
  // frame they are put back to the clips' pose first: what is done here never adds up.
  const fingers = [...t.grip.fingers].map(([name, q]) => ({ bone: bone(name), q })).filter((f) => !!f.bone);
  const touched = [hips, ...spine, neck, head, ...legs.flatMap((l) => [l.upper, l.lower, l.foot]), arms.r.upper, arms.r.lower, arms.r.wrist, arms.l.upper, arms.l.lower, arms.l.wrist, ...fingers.map((f) => f.bone)].filter(Boolean);
  const clipPose = touched.map((b) => ({ b, q: b.quaternion.clone(), p: b.position.clone() }));

  // Without the merged figure, the player's colour goes on a scarf round the neck.
  if (!figure) {
    const scarf = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.095, 0.07, 14), new THREE.MeshStandardMaterial({ color, roughness: 0.9 }));
    scarf.userData.ignoreRay = true;
    scarf.castShadow = true;
    holder(neck, root).add(scarf);
  }

  // The police's cap: a short peak over the eyes, on the head (it turns and nods with it). One shared shape and colour.
  if (team?.cap) {
    const peak = new THREE.Mesh(capPeak(), capMaterial(team.mark));
    peak.userData.ignoreRay = true;
    peak.castShadow = true;
    root.updateWorldMatrix(true, true);
    const at = worldPos(head, new THREE.Vector3());
    peak.position.set(at.x, at.y + CAP.up, at.z - CAP.ahead); // the figure faces -z
    root.add(peak);
    head.attach(peak);
  }

  // Guns: one per weapon, the one in use shown. They hang from the figure itself and are
  // placed each frame where the hands hold them.
  const guns = new Map<WeaponId, THREE.Group>();
  for (const w of WEAPON_IDS) {
    const g = gunModel(w);
    g.scale.setScalar(GUN_SCALE[w]);
    const box = new THREE.Box3().setFromObject(g); // in the gun's own frame: barrel along -z, grip at 0
    g.userData.bounds = box;
    g.traverse((o) => (o.userData.ignoreRay = true));
    g.userData.meshes = [] as THREE.Mesh[];
    g.traverse((o) => {
      if (o instanceof THREE.Mesh) (g.userData.meshes as THREE.Mesh[]).push(o);
    });
    const muzzle = g.getObjectByName('muzzle');
    const flash = muzzleFlash(w === 'pistol' ? 0.18 : 0.3);
    flash.position.copy(muzzle ? muzzle.position : new THREE.Vector3(0, 0, box.min.z / GUN_SCALE[w]));
    g.add(flash);
    g.userData.flash = flash;
    g.visible = g.matrixWorldAutoUpdate = false;
    root.add(g);
    guns.set(w, g);
  }

  // Hit boxes: the head follows the head bone, the body stays upright (and lower, crouching).
  const hitHead = new THREE.Mesh(headBox, hitMaterial);
  hitHead.position.y = 0.1;
  hitHead.userData = { player: name, part: 'head' };
  holder(head, root).add(hitHead);
  const hitBody = new THREE.Mesh(bodyBox, hitMaterial);
  hitBody.position.y = 0.73;
  hitBody.userData = { player: name, part: 'body' };
  root.add(hitBody);

  if (figure) {
    const mesh = figure as THREE.SkinnedMesh;
    // Bounds for the camera's (and the sun's) culling: a ball round the body that holds every
    // pose, lying down included, in the mesh's own units.
    root.updateMatrixWorld(true);
    const inv = _m.copy(mesh.matrixWorld).invert();
    mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0).applyMatrix4(inv), 1.9 / mesh.matrixWorld.getMaxScaleOnAxis());
    mesh.frustumCulled = true;
    // A ray is tried against the body (for paintball's paint) only when it passes through one of
    // the hit boxes: everything else that passes near costs nothing.
    const skinnedRaycast = THREE.SkinnedMesh.prototype.raycast;
    const crosses = (box: THREE.Mesh, ray: THREE.Ray) => {
      const g = box.geometry;
      _ray.copy(ray).applyMatrix4(_m.copy(box.matrixWorld).invert());
      if (g.boundingBox === null) g.computeBoundingBox();
      if (g.boundingSphere === null) g.computeBoundingSphere();
      return box === hitHead ? _ray.intersectsSphere(_sphere.copy(g.boundingSphere!)) : _ray.intersectsBox(_box.copy(g.boundingBox!));
    };
    mesh.raycast = function (raycaster, intersects) {
      if (!crosses(hitBody, raycaster.ray) && !crosses(hitHead, raycaster.ray)) return;
      skinnedRaycast.call(this, raycaster, intersects);
    };
    wearPaint(mesh, name, root); // the paint look's splats on the body (world/paintOn.ts)
  }

  const mixer = new THREE.AnimationMixer(model);
  const actions = new Map<string, THREE.AnimationAction>();
  const action = (n: string) => {
    let a = actions.get(n);
    if (!a) {
      a = mixer.clipAction(t.clips.get(n) ?? t.clips.get('Idle')!);
      if (n === 'Death') {
        a.setLoop(THREE.LoopOnce, 1);
        a.clampWhenFinished = true;
      }
      a.enabled = true;
      a.weight = 0;
      a.play();
      actions.set(n, a);
    }
    return a;
  };
  // The strides: each locomotion clip held still, its time set from the shared phase.
  const loco = new Map<Loco, { a: THREE.AnimationAction; stride: number; left: number; back: boolean; w: number }>();
  for (const n of LOCO) {
    const a = action(n);
    a.timeScale = 0;
    loco.set(n, { a, stride: GAIT[n].speed * a.getClip().duration, left: GAIT[n].left, back: n === 'Walk_Back', w: 0 });
  }
  const idleArmed = action(CLIPS.armedIdle);
  const idleFree = action('Idle_Neutral');
  const death = action('Death');
  /** An action's share of the pose; one with none is switched off, so the mixer skips it. */
  const weigh = (a: THREE.AnimationAction, w: number) => {
    a.enabled = w > 1e-3;
    a.weight = w;
  };
  const flinch = t.flinch ? mixer.clipAction(t.flinch) : null;
  if (flinch) {
    flinch.blendMode = THREE.AdditiveAnimationBlendMode;
    flinch.setLoop(THREE.LoopOnce, 1);
  }

  let flashTime = 0;
  let recoil = 0;
  let shownGun: THREE.Group | null = null;
  // The legs and how they move
  let phase = 0;
  let legYaw = NaN;
  let stepping = false;
  let armedW = 1;
  let aimW = 0;
  let upW = 0; // hands up (Pose.handsUp)
  let dirW = [1, 0, 0, 0]; // forwards, backwards, right, left
  let crouchW = 0;
  let airW = 0;
  let flyW = 0;
  let deathW = 0;
  let wasDead = false;
  let fall = 0; // the fastest fall of this time in the air (m/s, negative)
  let landT = -1; // s since landing hard
  let landDepth = 0;
  let jumpWas = 0; // the horse's jump height a frame ago: going up or coming down
  let clock = 0;
  let skip = 0;
  let pending = 0;
  const q = new THREE.Quaternion();
  const rootQ = new THREE.Quaternion();
  const barrel = new THREE.Vector3();
  const side = new THREE.Vector3();
  const upAxis = new THREE.Vector3();
  const back = new THREE.Vector3();
  const basis = new THREE.Matrix4();
  const gunAt = new THREE.Vector3();
  const v = new THREE.Vector3();
  const v2 = new THREE.Vector3();
  const target = new THREE.Vector3();
  const pole = new THREE.Vector3();
  const gripFrame = new THREE.Quaternion();
  const gripOffsets = [new THREE.Vector3(), new THREE.Vector3()];
  const shoulders = [new THREE.Vector3(), new THREE.Vector3()];
  const fwd = new THREE.Vector3();
  const right = new THREE.Vector3();
  const UP = new THREE.Vector3(0, 1, 0);

  // On a horse: how far the seat is in a half seat (the gallop) and in the fold over a jump, for the hands.
  let seatGallop = 0;
  let seatAir = 0;
  /**
   * The seat on a horse (`w`: how far into the saddle): the pelvis goes with the saddle's roll and half its pitch, and a
   * walk swings it; the hip joints sit just over the saddle's deepest point (SEAT_HIP over the root, see net/avatars.ts),
   * rising out of it on one beat of each stride at the trot, held just off it at the gallop (the knees taking the
   * horse's bounce), and up and back over a jump. The back stays over the hips against the roll. Returns how far it
   * leans forward (rad).
   */
  const seatOnHorse = (h: RiderFeel, w: number): number => {
    const rising = h.jump > jumpWas + 1e-4;
    jumpWas = h.jump;
    seatAir = smooth(0.05, 0.35, h.jump) * (rising ? 1 : 0.6); // folded on the way up and over, opening to land
    seatGallop = h.gallop;
    const post = h.trot * (1 - h.gallop) * Math.max(0, Math.sin(h.gait)) ** 1.5; // a rising trot: up one beat a stride
    const up = RIDE.hipUp + RIDE.post * post + h.gallop * (0.035 - 0.5 * h.bounce) + 0.06 * seatAir;
    const back = RIDE.hipBack + 0.05 * h.gallop + 0.08 * seatAir;
    const swing = (1 - h.trot - h.gallop) * Math.min(1, Math.abs(h.speed) / 1.2) * Math.sin(h.gait) * 0.06;
    rotateWorld(hips, fwd, h.roll * 0.8 * w);
    rotateWorld(hips, UP, swing * w);
    rotateWorld(hips, right, -h.pitch * 0.5 * w);
    hips.updateMatrixWorld(true);
    worldPos(root, v).addScaledVector(UP, SEAT_HIP + up).addScaledVector(fwd, -back);
    worldPos(legs[0].upper, _c).add(worldPos(legs[1].upper, _d)).multiplyScalar(0.5);
    v.sub(_c).multiplyScalar(w);
    worldPos(hips, _c).add(v);
    hips.position.copy(hips.parent!.worldToLocal(_c));
    hips.updateMatrixWorld(true);
    rotateWorld(spine[0], fwd, -h.roll * 0.6 * w);
    const L = RIDE.lean;
    return w * (L.halt + h.trot * L.trot + post * L.post + h.gallop * L.gallop + seatAir * L.jump);
  };
  /** A hand on the reins: low in front of the saddle's pommel, further up the neck at the gallop and over a jump (`s`: -1 left, 1 right). */
  const toReins = (arm: (typeof armList)[number], s: number, w: number) => {
    worldPos(arm.wrist, v);
    worldPos(root, target).addScaledVector(UP, SEAT_HIP + 0.17 - 0.03 * seatGallop).addScaledVector(fwd, 0.25 + 0.08 * seatGallop + 0.12 * seatAir).addScaledVector(right, s * 0.08);
    target.lerp(v, 1 - w);
    worldPos(arm.upper, pole).addScaledVector(UP, -0.5).addScaledVector(right, s * 0.25).addScaledVector(fwd, -0.2);
    reach(arm.upper, arm.lower, arm.wrist, target, pole);
  };

  const body: Body = {
    root,
    hits: [hitHead, hitBody],
    shared: true,
    footfall: false,
    crouched: 0,
    flash() {
      flashTime = 0.06;
      recoil = 1;
      if (!shownGun) return null;
      const f = shownGun.userData.flash as ReturnType<typeof muzzleFlash>;
      f.fire();
      return f.getWorldPosition(new THREE.Vector3());
    },
    muzzle: () => (shownGun ? (shownGun.userData.flash as THREE.Object3D).getWorldPosition(new THREE.Vector3()) : null),
    flinch() {
      flinch?.reset().setEffectiveWeight(0.9).play();
    },
    dispose() {
      const m = (figure as THREE.SkinnedMesh | null)?.material as THREE.MeshStandardMaterial | undefined;
      m?.map?.dispose();
      m?.dispose();
      for (const c of mats.values()) c.dispose();
      // Each clone's own skeleton: its bone texture on the graphics chip goes with it.
      const skeletons = new Set<THREE.Skeleton>();
      model.traverse((o) => {
        if ((o as THREE.SkinnedMesh).isSkinnedMesh) skeletons.add((o as THREE.SkinnedMesh).skeleton);
      });
      for (const s of skeletons) s.dispose();
      mixer.stopAllAction();
      mixer.uncacheRoot(model);
    },
    animate(dtFrame, p) {
      body.footfall = false;
      // Far away: posed every second or fourth frame (the time adds up), and the gun not drawn.
      pending += dtFrame;
      const every = p.far > 70 ? 4 : p.far > 35 ? 2 : 1;
      if (++skip < every && p.alive === !wasDead && flashTime <= 0) return;
      skip = 0;
      const dt = Math.min(pending, 0.25);
      pending = 0;
      clock += dt;
      const k = (rate: number) => 1 - Math.exp(-dt * rate);
      const alive = p.alive;
      const riding = p.seat !== null && alive;
      const flying = p.flying && alive && !riding;
      const inAir = alive && !flying && !riding && (p.air > 0.2 || (p.air > 0.06 && Math.abs(p.vy) > 1.5));
      const wasInAir = airW > 0.5;
      crouchW += ((p.crouch && alive && !riding ? 1 : 0) - crouchW) * k(10);
      airW += ((inAir ? 1 : 0) - airW) * k(inAir ? 14 : 20);
      flyW += ((flying ? 1 : 0) - flyW) * k(5);
      armedW += ((p.armed ? 1 : 0) - armedW) * k(8);
      aimW += ((p.aim && p.armed && alive ? 1 : 0) - aimW) * k(10);
      upW += ((p.handsUp && alive && !riding ? 1 : 0) - upW) * k(8);
      if (inAir) fall = Math.min(fall, p.vy);
      else {
        // Down from a jump or a fall: the knees take it, deeper the harder it was.
        if (wasInAir && fall < -2.5) {
          landT = 0;
          landDepth = Math.min(0.2, -fall * 0.03);
        }
        fall = 0;
      }
      if (landT >= 0) landT = landT + dt > 0.36 ? -1 : landT + dt;
      const dip = landT >= 0 ? landDepth * Math.sin((Math.PI * landT) / 0.36) : 0;

      // Dying: the fall plays from its start and takes over in a sixth of a second.
      if (!alive && !wasDead) death.reset().play();
      wasDead = !alive;
      deathW = Math.min(1, Math.max(0, deathW + (alive ? -dt / 0.2 : dt / 0.16)));

      // Where the legs face: where they look while moving; standing, the upper body turns first
      // and the legs step round when the twist gets large. On a horse, the horse's way.
      if (Number.isNaN(legYaw)) legYaw = p.yaw;
      const moving = !alive || flying || riding ? 0 : smooth(0.12, 0.45, p.speed);
      let turned = 0;
      if (riding) legYaw = p.seat!;
      else if (alive) {
        const tw = wrap(p.yaw - legYaw);
        if (moving > 0.3 || flyW > 0.5 || airW > 0.5) legYaw += tw * k(10);
        else {
          if (Math.abs(tw) > TWIST) stepping = true;
          if (stepping) {
            turned = Math.sign(tw) * Math.min(Math.abs(tw), dt * 4.5);
            legYaw += turned;
            if (Math.abs(tw) < 0.12) stepping = false;
          }
        }
        const left = wrap(p.yaw - legYaw);
        if (Math.abs(left) > MAX_TWIST) legYaw = p.yaw - Math.sign(left) * MAX_TWIST;
      }
      const twist = wrap(p.yaw - legYaw) * (1 - deathW);
      model.rotation.y = Math.PI - twist;

      // The blend of the strides: by direction (relative to the legs) and by speed (walk to run).
      const len = Math.hypot(p.forward, p.side);
      if (len > 0.1) {
        const c = p.forward / len;
        const s = p.side / len;
        const sum = Math.abs(c) + Math.abs(s);
        const want = [Math.max(0, c) / sum, Math.max(0, -c) / sum, Math.max(0, s) / sum, Math.max(0, -s) / sum];
        dirW = dirW.map((w, i) => w + (want[i] - w) * k(9));
      }
      const run = smooth(1.9, 2.9, p.speed);
      const [fw, bw, rw, lw] = dirW;
      const stepW = stepping ? Math.min(0.55, Math.abs(turned) / dt / 6) : 0; // turning on the spot: a few small steps
      const go = Math.max(moving, stepW) * (1 - deathW);
      const wantLoco: Record<Loco, number> = {
        Walk: fw * (1 - run),
        Walk_Back: bw * (1 - run),
        Run: fw * run * (1 - armedW),
        Run_Shoot: fw * run * armedW,
        Run_Back: bw * run,
        Run_Left: lw,
        Run_Right: rw,
      };
      if (moving < stepW) {
        // On the spot: the walk only, its feet stepping round.
        for (const n of LOCO) wantLoco[n] = n === 'Walk' ? 1 : 0;
      }
      let stride = 0;
      let total = 0;
      for (const n of LOCO) {
        const l = loco.get(n)!;
        l.w = wantLoco[n];
        stride += l.w * l.stride;
        total += l.w;
      }
      stride = total > 0 ? stride / total : 1.8;
      // The phase goes on with the ground covered (not in the air), so the planted foot stays put.
      const before = phase;
      const ground = moving >= stepW ? p.speed * dt * (1 - airW) : Math.abs(turned) * 0.3;
      phase = (((phase + ground / stride) % 1) + 1) % 1;
      if (go > 0.3 && airW < 0.5 && (Math.floor(before * 2) !== Math.floor(phase * 2) || phase < before)) body.footfall = true;
      for (const n of LOCO) {
        const l = loco.get(n)!;
        const u = l.back ? l.left - phase : phase + l.left;
        l.a.time = (((u % 1) + 1) % 1) * l.a.getClip().duration;
        weigh(l.a, l.w * go);
      }
      const still = (1 - go) * (1 - deathW);
      weigh(idleArmed, still * armedW);
      weigh(idleFree, still * (1 - armedW));
      weigh(death, deathW);
      recoil = Math.max(0, recoil - dt * 8);
      for (const s of clipPose) {
        s.b.quaternion.copy(s.q);
        s.b.position.copy(s.p);
      }
      mixer.update(dt);
      for (const s of clipPose) {
        s.q.copy(s.b.quaternion);
        s.p.copy(s.b.position);
      }

      // Everything from here on works in the world: bring the bones' matrices up to date once.
      root.updateWorldMatrix(true, true);
      root.getWorldQuaternion(rootQ);
      const legsQ = model.getWorldQuaternion(_q);
      fwd.set(0, 0, 1).applyQuaternion(legsQ).setY(0).normalize(); // the model's forward is +z
      right.crossVectors(fwd, UP).normalize();

      // Lower body: hips down (crouching, landing), legs reaching their feet (or tucked, hanging, in
      // the stirrups). Standing, walking and running the clips' legs are left as they are.
      const sitting = riding && p.car ? p.car : null; // in a car's seat
      const saddle = riding && !p.bike && !sitting && p.horse ? p.horse : null; // on a horse
      const rideW = saddle ? Math.max(0, Math.min(1, p.ride ?? 1)) : 0;
      if (ikLegs && deathW < 0.99 && (crouchW > 0.005 || airW > 0.005 || flyW > 0.005 || riding || dip > 0)) {
        const live = 1 - deathW;
        for (const l of legs) worldPos(l.ankle, l.planted);
        const drop = (CROUCH_DROP * crouchW + dip) * live;
        const ride = riding ? 1 : 0;
        const bob = flyW * Math.sin(clock * 1.7) * 0.04;
        if (drop > 1e-3 || bob !== 0) {
          worldPos(hips, v);
          v.y -= drop - bob;
          hips.position.copy(hips.parent!.worldToLocal(v));
          hips.updateMatrixWorld(true);
        }
        // Leaning: forward crouching, into the flight when flying.
        const cycling = riding && p.bike ? p.bike : null;
        let lean = CROUCH_LEAN * crouchW * live + flyW * 0.35 * Math.max(0, Math.min(1, p.forward / 3)) + (cycling ? 0.3 : 0); // on a bike, over the bars
        const seatLean = saddle ? seatOnHorse(saddle, rideW) : 0; // on a horse, as its gait asks
        lean += seatLean;
        rotateWorld(spine[0], right, -lean);
        if (seatLean > 0) {
          // Leaning over the horse the head stays up, looking ahead.
          rotateWorld(neck, right, seatLean * 0.4);
          rotateWorld(head, right, seatLean * 0.4);
        }
        // Feet: where the clip put them; in the air drawn up (less as they drop fast), flying
        // hanging back, on a horse in the stirrups.
        const tuck = airW * 0.22 * (1 - 0.6 * smooth(-1, -5, p.vy)) + flyW * 0.09;
        const trail = flyW * 0.2;
        for (const l of legs) {
          l.target.copy(l.planted);
          if (cycling) {
            l.target.copy(cycling.pedals[l.sign < 0 ? 0 : 1]); // on the pedals, going round with them
          } else if (sitting) {
            l.target.copy(sitting.feet[l.sign < 0 ? 0 : 1]); // on the car's floor
          } else if (saddle) {
            // The ball of the foot on the stirrup's tread: the ankle a little over and behind it.
            v.copy(saddle.stirrups[l.sign < 0 ? 0 : 1]).addScaledVector(UP, RIDE.ankleUp).addScaledVector(fwd, -RIDE.ankleBack).addScaledVector(right, -l.sign * RIDE.ankleIn);
            l.target.lerp(v, rideW);
          } else if (ride) {
            l.target.copy(worldPos(hips, v)).addScaledVector(UP, -0.6).addScaledVector(right, l.sign * 0.27).addScaledVector(fwd, 0.1);
          } else {
            l.target.addScaledVector(UP, tuck).addScaledVector(fwd, airW * 0.05 - trail);
          }
          // The knees forward and out (in the stirrups wide; on a bike forward and up, over the pedals; in a car as wide as the seat says).
          if (saddle) worldPos(l.upper, pole).addScaledVector(fwd, 0.7).addScaledVector(right, l.sign * (0.04 + 0.2 * rideW)).addScaledVector(UP, -0.25); // along the saddle's flap
          else worldPos(hips, pole).addScaledVector(fwd, 0.8).addScaledVector(right, l.sign * (sitting ? sitting.knees : 0.12 + ride * (cycling ? 0.04 : 0.3))).addScaledVector(UP, cycling || sitting ? 0.4 : -0.3);
          reach(l.upper, l.lower, l.ankle, l.target, pole);
          // The foot (hung from the root) follows its ankle when the ankle moved.
          v.copy(l.target).sub(l.planted);
          if (v.lengthSq() > 1e-6) {
            worldPos(l.foot, _c).add(v);
            l.foot.position.copy(l.foot.parent!.worldToLocal(_c));
            l.foot.updateMatrixWorld(true);
          }
          if (saddle) {
            // In the stirrup: the heel down, the toes a little out.
            rotateWorld(l.foot, right, RIDE.heel * rideW);
            rotateWorld(l.foot, UP, -l.sign * RIDE.toeOut * rideW);
            l.foot.updateMatrixWorld(true);
          }
        }
      }

      // Upper body: turned back to where they look (shared down the spine and neck), and the head
      // looking up and down with them.
      if (Math.abs(twist) > 1e-3) {
        const share = [0.2, 0.25, 0.25];
        spine.forEach((b, i) => rotateWorld(b, UP, twist * share[i]));
        rotateWorld(neck, UP, twist * 0.15);
        rotateWorld(head, UP, twist * 0.15);
      }
      if (sitting && Math.abs(sitting.head) > 1e-3) {
        // In a car: the head turns a little into the corner.
        rotateWorld(neck, UP, sitting.head * 0.4);
        rotateWorld(head, UP, sitting.head * 0.6);
      }
      const pitch = Math.max(-1.2, Math.min(1.2, p.pitch)) * (1 - deathW);
      if (Math.abs(pitch) > 0.005 || aimW > 0.01) {
        side.set(0, 0, -1).applyQuaternion(rootQ).setY(0).normalize().cross(UP).normalize();
        rotateWorld(neck, side, pitch * (p.armed ? 0.2 : 0.3));
        rotateWorld(head, side, pitch * (p.armed ? 0.35 : 0.45));
        // Aiming: the shoulders come forward over the gun and the head goes down to its sights.
        if (aimW > 0.01) {
          rotateWorld(spine[2], side, -0.12 * aimW);
          rotateWorld(neck, side, -0.1 * aimW);
        }
      }
      spine[0].updateMatrixWorld(true); // the upper body (arms and head with it) as turned

      if (figure) (figure as THREE.SkinnedMesh).castShadow = !sitting; // in a car, the car casts the shadow
      // The body's hit box goes down with the hips.
      const low = 1 - 0.25 * crouchW;
      hitBody.scale.y = low;
      hitBody.position.y = 0.73 * low;
      body.crouched = crouchW;

      const gun = p.armed && alive ? guns.get(p.weapon) ?? guns.get('pistol')! : null;
      if (gun !== shownGun) {
        // A gun put away isn't kept up to date either (the renderer would every frame).
        if (shownGun) shownGun.visible = shownGun.matrixWorldAutoUpdate = false;
        if (gun) gun.visible = gun.matrixWorldAutoUpdate = true;
        shownGun = gun;
      }
      flashTime -= dt;
      for (const g of guns.values()) (g.userData.flash as THREE.Object3D).visible = g === shownGun && flashTime > 0 && g !== guns.get('laser'); // a laser has no flame: its beam's glow (effects.ts)
      const grips = riding && !shownGun ? p.bike?.grips ?? sitting?.hands : undefined;
      if (grips) {
        // On a bike: both hands on the grips, the elbows bent down and a little out (in a car on the wheel, or the lap).
        for (const [arm, grip, s] of [[arms.l, grips[0], -1], [arms.r, grips[1], 1]] as const) {
          worldPos(arm.upper, pole).addScaledVector(UP, -0.45).addScaledVector(right, s * 0.3).addScaledVector(fwd, -0.15);
          reach(arm.upper, arm.lower, arm.wrist, grip, pole);
        }
      }
      if (saddle && !shownGun && rideW > 0.01) {
        // On a horse with no gun in hand: both hands on the reins, the fingers closed round them.
        for (const f of fingers) f.bone.quaternion.copy(f.q);
        toReins(arms.l, -1, rideW);
        toReins(arms.r, 1, rideW);
      }
      if (p.grab && p.grab.w > 0.01 && !shownGun && !riding) {
        for (const [arm, hand, s] of [[arms.l, p.grab.hands[0], -1], [arms.r, p.grab.hands[1], 1]] as const) {
          target.copy(worldPos(arm.wrist, _c)).lerp(hand, p.grab.w);
          worldPos(arm.upper, pole).addScaledVector(UP, -0.5).addScaledVector(right, s * 0.35).addScaledVector(fwd, -0.1);
          reach(arm.upper, arm.lower, arm.wrist, target, pole);
        }
      }
      if (upW > 0.01 && !shownGun) {
        // Hands up (taken in): both arms up over the head, a little apart and forward, the elbows out to the sides.
        for (let i = 0; i < armList.length; i++) {
          const arm = armList[i];
          const s = arm === arms.l ? -1 : 1;
          const shoulder = worldPos(arm.upper, v);
          worldPos(arm.wrist, _c);
          target.copy(UP).multiplyScalar(0.92).addScaledVector(right, s * 0.32).addScaledVector(fwd, 0.18).normalize();
          target.multiplyScalar(armLengths[i] * 0.9).add(shoulder).lerp(_c, 1 - upW);
          pole.copy(shoulder).addScaledVector(right, s * 0.6).addScaledVector(fwd, -0.15);
          reach(arm.upper, arm.lower, arm.wrist, target, pole);
        }
      }
      if (!shownGun) return;
      // Far off the gun itself isn't drawn (a few pixels), its muzzle flash still is; its shadow only close by.
      for (const m of shownGun.userData.meshes as THREE.Mesh[]) {
        m.visible = p.far < 50;
        m.castShadow = p.far < 14;
      }

      const kick = recoil * recoil; // quick back, eased return
      const aim = pitch + kick * 0.12;
      // Aiming frame: barrel where they look, `side` to their right, `upAxis` the top of the gun.
      barrel.set(0, 0, -1).applyQuaternion(rootQ).setY(0).normalize();
      side.crossVectors(barrel, UP).normalize();
      barrel.multiplyScalar(Math.cos(aim)).setY(Math.sin(aim));
      upAxis.crossVectors(side, barrel).normalize();
      back.copy(barrel).negate();

      // Upper body: lean with the aim, and for a long gun turn the chest so the left shoulder comes forward.
      const long = shownGun !== guns.get('pistol');
      q.setFromAxisAngle(side, aim * 0.25);
      if (long) q.multiply(_p.setFromAxisAngle(UP, -0.55));
      chest.getWorldQuaternion(_q);
      chest.quaternion.multiply(_q.clone().invert().multiply(q).multiply(_q));
      chest.updateMatrixWorld(true);

      // Place the gun: long guns with the butt in the right shoulder, the pistol held out in
      // front between the shoulders. A shot pushes it back.
      const box = shownGun.userData.bounds as THREE.Box3;
      const shoulder = worldPos(arms.r.upper, v);
      if (shownGun === guns.get('bazooka')) gunAt.copy(shoulder).addScaledVector(upAxis, 0.04).addScaledVector(barrel, 0.12).addScaledVector(side, 0.02);
      else if (long) gunAt.copy(shoulder).addScaledVector(side, -0.05).addScaledVector(upAxis, -0.02).addScaledVector(barrel, box.max.z + BUTT);
      else gunAt.copy(shoulder).addScaledVector(side, -0.14).addScaledVector(upAxis, 0.02).addScaledVector(barrel, 0.36);
      gunAt.addScaledVector(barrel, -kick * (long ? 0.05 : 0.04));
      basis.makeBasis(side, upAxis, back);
      gripFrame.setFromRotationMatrix(basis);
      const anchors = GRIPS[p.weapon];
      gripOffsets[0].copy(anchors.right).applyQuaternion(gripFrame);
      gripOffsets[1].copy(anchors.left).applyQuaternion(gripFrame);
      for (let i = 0; i < armList.length; i++) worldPos(armList[i].upper, shoulders[i]);
      // The butt stays in front of the shoulder: the left hand comes back along the gun as far as its arm asks.
      if (long && p.weapon !== 'bazooka') gripOffsets[1].addScaledVector(back, slideBack(v2.copy(gunAt).add(gripOffsets[1]), shoulders[1], back, armLengths[1] * 0.97, SLIDE));
      else fitGrip(gunAt, gripOffsets, shoulders, armLengths);
      shownGun.quaternion.copy(gripFrame).premultiply(rootQ.clone().invert());
      shownGun.position.copy(root.worldToLocal(gunAt.clone()));
      shownGun.updateMatrixWorld(true);

      // Hands: on a long gun the right wrist just behind and above the grip, the left under
      // the fore-end; on the pistol the left hand cups the right. Elbows point down and out.
      for (const f of fingers) f.bone.quaternion.copy(f.q);
      target.copy(gunAt).add(gripOffsets[0]);
      pole.copy(shoulder).addScaledVector(UP, -0.5).addScaledVector(side, 0.35).addScaledVector(back, 0.2);
      reach(arms.r.upper, arms.r.lower, arms.r.wrist, target, pole);
      alignHand(arms.r.wrist, gripFrame, t.grip.right);
      // On a horse the pistol is held in the right hand alone: the left keeps the reins.
      if (saddle && !long && rideW > 0.5) return toReins(arms.l, -1, rideW);
      target.copy(gunAt).add(gripOffsets[1]);
      const left = worldPos(arms.l.upper, new THREE.Vector3());
      pole.copy(left).addScaledVector(UP, -0.5).addScaledVector(side, -0.3).addScaledVector(back, 0.1);
      reach(arms.l.upper, arms.l.lower, arms.l.wrist, target, pole);
      alignHand(arms.l.wrist, gripFrame, t.grip.left);
    },
  };
  return body;
}
