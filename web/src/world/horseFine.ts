import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { quick } from '../net/quickBones';
import { hairs } from './fur';
import { horseCoat, horseGeometry, type HorseLook, type HorsePictures, type HorseUniforms } from './horseCoat';
import { cadence, carriage, HorseGait, paceOf, type HorseWay, type Landed } from './horseGait';
import { hairGeometry, horseHair, type HairUniforms } from './horseHair';
import { horseTack, tackGeometry, type HorseTack } from './horseTack';
import type { ReinFit } from './reins';
import { softCuts } from './softCut';
import { loadFile } from './textureFiles';
import { wind, windAt } from './wind';

/**
 * The riding horse as you see it from close by (tools/horse_fine.py): its body with a skeleton under it, a coat, mane, tail
 * and tack, moved by world/horseGait.ts. Medium and up only: world/horses.ts fetches this module, its model and its three
 * pictures when a horse is near for the first time, so Low and phones never do and keep horse.glb.
 *
 * From a few metres its winter coat stands off the skin in shells, which sink into it with the distance until the smooth
 * one is left; from a dozen metres on a coarser body of a quarter of the triangles takes over, in the same colours. That one
 * throws the shadow at every distance.
 */

/** A colour, and what it wears. */
export interface HorseDress {
  look: HorseLook;
  tack: HorseTack;
}

const TACK: HorseTack = { leather: '#4a2a17', seat: '#3c2214', cloth: '#1d2b44', edge: '#cfc6b0', metal: '#bdbcb8' };
/** The herd's, in its order: a bay, a chestnut with a stripe and socks, a dappled grey; and a black one with a blaze. */
export const DRESSES: readonly HorseDress[] = [
  { look: { coat: '#5e3520', belly: '#86593a', points: '#120d0b', mane: '#120e0c', tail: '#120e0c', dark: 1, dapple: 0, face: [0.03, 0, 0, 0.012], socks: [0, 0, 0.17, 0], gloss: 1, seed: 1 }, tack: TACK },
  { look: { coat: '#703e21', belly: '#93653f', points: '#5f331b', mane: '#744426', tail: '#704225', dark: 0.5, dapple: 0, face: [0.04, 0.026, 0.6, 0.022], socks: [0.24, 0, 0.3, 0.22], gloss: 1.1, seed: 2 }, tack: { ...TACK, leather: '#3a2013', seat: '#2e1a10', cloth: '#2c3a2a' } },
  { look: { coat: '#a9a7a2', belly: '#c2c0ba', points: '#3a3a3c', mane: '#b9b6ae', tail: '#c6c3ba', dark: 0.85, dapple: 0.8, face: [0, 0, 0, 0], socks: [0, 0, 0, 0], gloss: 0.8, seed: 3 }, tack: { ...TACK, leather: '#1c1614', seat: '#191412', cloth: '#5a1f24' } },
  { look: { coat: '#1b1614', belly: '#2a201b', points: '#100d0c', mane: '#0f0d0d', tail: '#0f0d0d', dark: 1, dapple: 0, face: [0.045, 0.034, 0.62, 0.03], socks: [0.3, 0.27, 0.36, 0.33], gloss: 1.2, seed: 4 }, tack: TACK },
];

/** m from the eye: its coat stands off it whole up to the first, not at all from the second on; from the third on the coarser body */
const FULL = 4;
const FLAT = 9;
const COARSE = 14;
/** m: the hair and the tack throw a shadow of their own up to there */
const SMALL_SHADOWS = 30;
/** Where the bit's ring lies between the two sides of its mouth, standing (world/reins.ts hangs the reins on it) */
const BIT = new THREE.Vector3(0, 1.467, 1.3604);

/** Its neck's section, measured on horse_fine.glb as world/reins.ts has the plain horse's. */
const NECK = [[0.25, 0.1, 0.168, 0.334], [0.4, 0.09, 0.134, 0.251], [0.55, 0.094, 0.118, 0.209], [0.7, 0.092, 0.103, 0.169], [0.85, 0.088, 0.093, 0.145]] as const;
/** What the slack reins lie on, from the bit on to the withers: at which of their places each of these has them whole. */
const LIES = [['Head', 1.5], ['Neck3', 4], ['Neck2', 7], ['Neck1', 10]] as const;

interface Files {
  scene: THREE.Object3D;
  near: THREE.BufferGeometry;
  smooth: THREE.BufferGeometry;
  mid: THREE.BufferGeometry;
  tack: THREE.BufferGeometry;
  hair: THREE.BufferGeometry;
  block: THREE.Data3DTexture;
  pictures: HorsePictures;
}

let job: Promise<Files> | null = null;
/** The model and its pictures, fetched once for every horse there is. */
export function horseFiles(renderer: THREE.WebGLRenderer): Promise<Files> {
  return (job ??= (async () => {
    const picture = (name: string) => loadFile(`/models/horse/${name}.ktx2`, `/models/horse/${name}.webp`, false, renderer, { flipY: true });
    const [normal, coat, hair] = [picture('normal'), picture('coat'), picture('hair')];
    const [gltf, block] = await Promise.all([new GLTFLoader().loadAsync('/models/horse_fine.glb'), hairs(), normal.ready, coat.ready, hair.ready]);
    const shape = (name: string) => (gltf.scene.getObjectByName(name) as THREE.SkinnedMesh).geometry;
    return {
      scene: gltf.scene, near: shape('horse_near'), smooth: horseGeometry(shape('horse_near'), false), mid: horseGeometry(shape('horse_mid'), false),
      tack: tackGeometry(shape('horse_tack')), hair: hairGeometry(shape('horse_hair')), block, pictures: { normal: normal.texture, coat: coat.texture, hair: hair.texture },
    };
  })().catch((e) => {
    job = null; // the net was away: the next time a horse is near it is tried again
    throw e;
  }));
}

const _wind = new THREE.Vector3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _back = new THREE.Matrix4();

export class FineHorse {
  /** To hang in the herd's group for it, which stands where the horse is */
  readonly model: THREE.Object3D;
  /** The bit in its mouth */
  readonly bit = new THREE.Object3D();
  readonly gait: HorseGait;
  readonly reins: ReinFit;
  private bones: Record<string, THREE.Object3D> = {};
  private near: THREE.SkinnedMesh;
  private mid: THREE.SkinnedMesh;
  private fur: THREE.SkinnedMesh;
  private hair: THREE.SkinnedMesh;
  private tack: THREE.SkinnedMesh;
  private coat: HorseUniforms = { uShells: { value: 1 }, uLong: { value: 1 } };
  private blown: HairUniforms = { uSwing: { value: new THREE.Vector3() }, uGust: { value: new THREE.Vector3() }, uTime: wind.time };

  constructor(files: Files, { look, tack }: HorseDress) {
    const model = (this.model = SkeletonUtils.clone(files.scene));
    const part = (name: string, shape: THREE.BufferGeometry, paint: THREE.Material): THREE.SkinnedMesh => {
      const m = model.getObjectByName(name) as THREE.SkinnedMesh;
      m.geometry = shape;
      m.material = paint;
      return m;
    };
    const { block, pictures } = files;
    this.near = part('horse_near', files.smooth, horseCoat(look, this.coat, block, pictures, false));
    this.mid = part('horse_mid', files.mid, horseCoat(look, this.coat, block, null, false));
    this.tack = part('horse_tack', files.tack, horseTack(tack, block));
    this.hair = part('horse_hair', files.hair, horseHair(look, this.blown, pictures));
    // (a shape of its own over the same numbers: how many shells are drawn is each horse's own)
    this.fur = new THREE.SkinnedMesh(horseGeometry(files.near, true), horseCoat(look, this.coat, block, pictures, true));
    this.fur.name = 'horse_fur';
    this.near.parent!.add(this.fur);
    this.fur.bind(this.near.skeleton, this.near.bindMatrix);
    // A ball that holds it in every pose: rearing over a jump, its head down, its tail out.
    const ball = new THREE.Sphere(new THREE.Vector3(0, 1.05, 0.15), 2.1);
    for (const m of [this.near, this.mid, this.fur, this.hair, this.tack]) {
      m.boundingSphere = ball;
      m.receiveShadow = true;
      m.userData.ignoreRay = true;
    }
    this.fur.userData.noAO = this.hair.userData.noAO = true;
    this.mid.castShadow = true;
    const { bones } = this;
    model.traverse((o) => void (o.name.startsWith('horse_') && !(o as THREE.Mesh).isMesh && (bones[o.name.slice(6)] = o)));
    this.gait = new HorseGait((n) => bones[n], look.seed);
    this.bit.position.copy(BIT).sub(this.gait.standing('Head'));
    bones.Head.add(this.bit);
    quick(...Object.values(bones));
    this.reins = { neck: NECK, leather: new THREE.MeshStandardMaterial({ color: tack.leather, roughness: 0.55 }), lie: (k, rest) => this.lie(k, rest) };
    this.dress(0);
  }

  /** On with its stride: the new place in it (rad), and how its back goes with that. */
  carry(gait: number, dt: number, speed: number, turn: number, w: readonly [number, number, number]): { gait: number; moving: number; bounce: number; rock: number; sway: number; nod: number } {
    const to = gait + cadence(speed, turn, w) * Math.PI * 2 * dt * Math.sign(speed || 1), moving = Math.min(1, paceOf(speed, turn) / 0.4);
    return { gait: to, moving, ...carriage(to, w, moving) };
  }

  /** Every joint for this frame; `group` stands where the herd has put it. Returns the hooves that came down. */
  step(dt: number, group: THREE.Object3D, yaw: number, ground: number, way: HorseWay, far: number): readonly Landed[] {
    this.gait.step(dt, group, yaw, ground, way);
    this.blown.uSwing.value.copy(this.gait.swing);
    // The wind as the horse has it, about its own upright.
    const w = windAt(group.position.x, group.position.z), c = Math.cos(yaw), s = Math.sin(yaw), k = 0.011;
    this.blown.uGust.value.copy(_wind.set((w.x * c - w.z * s) * k, Math.min(0.02, w.speed * 0.003), (w.x * s + w.z * c) * k));
    this.dress(far);
    return this.gait.landed;
  }

  /** A place on a slack rein, gone along with the bones it lies on (in the horse's frame, once `step` has moved them). */
  private lie(k: number, rest: THREE.Vector3): THREE.Vector3 {
    let i = 0;
    while (i < LIES.length - 1 && k > LIES[i + 1][1]) i++;
    const on = (n: number, out: THREE.Vector3) => out.copy(rest).sub(this.gait.standing(LIES[n][0])).applyMatrix4(this.bones[LIES[n][0]].matrixWorld);
    on(i, _a);
    if (i < LIES.length - 1 && k > LIES[i][1]) _a.lerp(on(i + 1, _b), (k - LIES[i][1]) / (LIES[i + 1][1] - LIES[i][1]));
    return _a.applyMatrix4(_back.copy(this.model.parent!.matrixWorld).invert());
  }

  /** As fine as `far` (m from the eye) asks. */
  private dress(far: number): void {
    const long = far <= FULL ? 1 : far >= FLAT ? 0 : 1 - (far - FULL) / (FLAT - FULL), furry = long > 0, fine = far < COARSE;
    this.fur.visible = furry;
    this.near.visible = fine && !furry;
    if (furry) {
      this.coat.uLong.value = long;
      (this.fur.geometry as THREE.InstancedBufferGeometry).instanceCount = this.coat.uShells.value = softCuts() ? (far < FULL ? 6 : 4) : 4;
    }
    // From near by the coarser one still throws the shadow, and paints nothing.
    const plain = this.mid.material as THREE.Material;
    plain.colorWrite = plain.depthWrite = !fine;
    this.hair.castShadow = this.tack.castShadow = far < SMALL_SHADOWS;
  }
}
