import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { quick } from '../net/quickBones';
import { hairs } from './fur';
import { horseCoat, horseGeometry, type HorseLook, type HorsePictures, type HorseUniforms } from './horseCoat';
import { cadence, carriage, type Ground, HorseGait, paceOf, type HorseWay, type Landed } from './horseGait';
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
/**
 * The herd's, in its order (shared/horses.json): a bay, a chestnut with a stripe and socks, a dappled grey; and the jumping
 * course's own, each with a cloth in its bay's colour: a black one with a blaze, a palomino, a buckskin and a white one.
 */
export const DRESSES: readonly HorseDress[] = [
  { look: { coat: '#45291d', belly: '#694935', points: '#120d0b', mane: '#120e0c', tail: '#120e0c', dark: 1, dapple: 0, face: [0.03, 0, 0, 0.012], socks: [0, 0, 0.17, 0], gloss: 1, seed: 1 }, tack: TACK },
  { look: { coat: '#583625', belly: '#7a5841', points: '#492a1c', mane: '#543726', tail: '#503423', dark: 0.5, dapple: 0, face: [0.04, 0.026, 0.6, 0.022], socks: [0.24, 0, 0.3, 0.22], gloss: 1.1, seed: 2 }, tack: { ...TACK, leather: '#3a2013', seat: '#2e1a10', cloth: '#2c3a2a' } },
  { look: { coat: '#a9a7a2', belly: '#c2c0ba', points: '#3a3a3c', mane: '#b9b6ae', tail: '#c6c3ba', dark: 0.85, dapple: 0.8, face: [0, 0, 0, 0], socks: [0, 0, 0, 0], gloss: 0.8, seed: 3 }, tack: { ...TACK, leather: '#1c1614', seat: '#191412', cloth: '#5a1f24' } },
  { look: { coat: '#1b1614', belly: '#2a201b', points: '#100d0c', mane: '#0f0d0d', tail: '#0f0d0d', dark: 1, dapple: 0, face: [0.045, 0.034, 0.62, 0.03], socks: [0.3, 0.27, 0.36, 0.33], gloss: 1.2, seed: 4 }, tack: { ...TACK, leather: '#1c1614', seat: '#191412', cloth: '#8e2226' } },
  { look: { coat: '#8b6233', belly: '#b08a55', points: '#80592f', mane: '#cdbd98', tail: '#d6c8a6', dark: 0.3, dapple: 0.1, face: [0.05, 0.036, 0.6, 0.026], socks: [0.22, 0, 0.27, 0.3], gloss: 1.15, seed: 5 }, tack: { ...TACK, cloth: '#234a78' } },
  { look: { coat: '#8f6f47', belly: '#ab8c62', points: '#16110e', mane: '#130f0d', tail: '#130f0d', dark: 1, dapple: 0, face: [0.024, 0, 0, 0], socks: [0, 0, 0, 0], gloss: 1, seed: 6 }, tack: { ...TACK, leather: '#3a2013', seat: '#2e1a10', cloth: '#c79a2b' } },
  { look: { coat: '#cbc8c0', belly: '#d8d5cd', points: '#6f6c68', mane: '#d6d3ca', tail: '#dedbd2', dark: 0.45, dapple: 0.1, face: [0, 0, 0, 0], socks: [0, 0, 0, 0], gloss: 0.8, seed: 7 }, tack: { ...TACK, cloth: '#2f6a41' } },
];

/** m from the eye: its coat stands off it whole up to the first, not at all from the second on; from the third on the coarser body */
const FULL = 4;
const FLAT = 9;
const COARSE = 14;
/** m: the hair and the tack throw a shadow of their own up to there */
const SMALL_SHADOWS = 30;
/** Where the bit's ring lies between the two sides of its mouth, standing (world/reins.ts hangs the reins on it) */
const BIT = new THREE.Vector3(0, 1.467, 1.3604);

/**
 * Its neck, standing: at eight places along its axis (from its foot at the breast on) how far the middle lies over the axis and
 * half its depth (m), and at which parts of that depth the skin of its sides is looked up. The held reins go round that.
 */
const NECK = { from: [1.2, 0.54], way: [0.779, 0.627], rows: [[0.05, 0.1, 0.36], [0.16, 0.1, 0.36], [0.28, 0.1, 0.325], [0.4, 0.09, 0.251], [0.54, 0.094, 0.211], [0.68, 0.092, 0.173], [0.82, 0.089, 0.149], [0.94, 0.088, 0.14]], parts: [-0.95, -0.7, -0.35, 0, 0.35, 0.65, 0.85, 0.96] } as const;
/** The slack reins, from the bit's ring back along the neck and over it in front of the withers, where the two are one (m). */
const SLACK = { ring: [0.066, 1.485, 1.3394], over: [1.777, 0.6], sag: 0.035, off: 0.010, mane: 0.024, at: [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.88, 0.94, 0.98, 1] } as const;
/** A place on it: where it is on the standing horse, and which bones carry the skin under it */
interface Lying {
  at: THREE.Vector3;
  on: [bone: string, share: number][];
}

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

/** On the standing horse, its coarser body: the outermost skin on a side (1 its left, -1 its right) at a height and a distance ahead, and its bones. */
function sideOf(skin: THREE.SkinnedMesh): (s: number, y: number, z: number) => Lying | null {
  const { position: P, skinIndex: J, skinWeight: W } = skin.geometry.attributes, I = skin.geometry.index!;
  const name = (j: number) => skin.skeleton.bones[j].name.slice(6);
  return (s, y, z) => {
    let best: Lying | null = null;
    for (let t = 0; t < I.count; t += 3) {
      const v = [I.getX(t), I.getX(t + 1), I.getX(t + 2)], [y0, y1, y2] = v.map((i) => P.getY(i) - y), [z0, z1, z2] = v.map((i) => P.getZ(i) - z);
      const c = [y1 * z2 - y2 * z1, y2 * z0 - y0 * z2, y0 * z1 - y1 * z0], all = c[0] + c[1] + c[2];
      if (Math.abs(all) < 1e-10 || c.some((q) => q / all < 0)) continue;
      const x = v.reduce((a, i, k) => a + (P.getX(i) * c[k]) / all, 0) * s;
      if (x <= 0 || (best && x <= best.at.x * s)) continue;
      const on = new Map<string, number>();
      v.forEach((i, k) => { for (let q = 0; q < 4; q++) on.set(name(J.getComponent(i, q)), (on.get(name(J.getComponent(i, q))) ?? 0) + (W.getComponent(i, q) * c[k]) / all); });
      best = { at: new THREE.Vector3(x * s, y, z), on: [...on].filter(([, w]) => w > 0.004) };
    }
    return best;
  };
}

/** The sides of its neck, the left one's places and then the right one's, row by row; null where there is no skin. */
export function neckSides(skin: THREE.SkinnedMesh): (Lying | null)[] {
  const under = sideOf(skin), { from, way, rows, parts } = NECK, long = 0.926;
  return [1, -1].flatMap((s) => rows.flatMap(([a, mid, half]) => parts.map((b) => under(s, from[0] + way[0] * a * long + way[1] * (mid + half * b), from[1] + way[1] * a * long - way[0] * (mid + half * b)))));
}

/** The slack reins laid on the standing horse's skin: each place goes along with what it lies on. */
export function layReins(skin: THREE.SkinnedMesh): Lying[] {
  const under = sideOf(skin), [ry, rz] = [SLACK.ring[1], SLACK.ring[2]], [oy, oz] = SLACK.over;
  const out: Lying[] = [];
  for (const s of [1, -1]) {
    const row = SLACK.at.map((t, k): Lying | null => {
      if (k === 0) return { at: new THREE.Vector3(SLACK.ring[0] * s, ry, rz), on: [['Head', 1]] };
      const y = ry + (oy - ry) * t - SLACK.sag * 4 * t * (1 - t), z = rz + (oz - rz) * t;
      if (t === 1) return { at: new THREE.Vector3(0, y + SLACK.mane, z), on: under(s, y - 0.03, z)!.on };
      const p = under(s, y, z);
      if (p) p.at.x += s * (SLACK.off + SLACK.mane * (s < 0 ? Math.min(1, t * 4) : Math.max(0, t - 0.7))); // (over the mane, which falls to its right)
      return p && z < 1.1 ? p : null;
    });
    // From the ring to where it first touches the neck it hangs free.
    const first = row.findIndex((p, k) => k > 0 && p), a = row[0]!, b = row[first]!;
    for (let k = 1; k < first; k++) {
      const t = k / first, y = ry + (oy - ry) * SLACK.at[k] - SLACK.sag * 4 * SLACK.at[k] * (1 - SLACK.at[k]);
      row[k] = { at: a.at.clone().lerp(b.at, t).setY(y), on: [...a.on.map(([n, w]): [string, number] => [n, w * (1 - t)]), ...b.on.map(([n, w]): [string, number] => [n, w * t])] };
    }
    out.push(...(row as Lying[]));
  }
  return out;
}
let lying: Lying[] | null = null; // the same for every one of them
let sides: (Lying | null)[] | null = null;

const _wind = new THREE.Vector3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _back = new THREE.Matrix4();

export class FineHorse {
  /** To hang in the herd's group for it, which stands where the horse is */
  readonly model: THREE.Object3D;
  /** The bit in its mouth */
  readonly bit = new THREE.Object3D();
  /** Between its nostrils, looking where its breath goes */
  readonly nose = new THREE.Object3D();
  readonly gait: HorseGait;
  readonly reins: ReinFit;
  private bones: Record<string, THREE.Object3D> = {};
  private neck = new Float32Array(2 * NECK.rows.length * NECK.parts.length * 3); // its sides as it holds it now, in its own frame
  private fresh = false;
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
    const ball = new THREE.Sphere(new THREE.Vector3(0, 1.1, -0.15), 2.15);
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
    this.nose.position.set(0, 1.49, 1.52).sub(this.gait.standing('Head'));
    this.nose.rotation.x = 0.75; // ahead and down
    bones.Head.add(this.nose);
    quick(...Object.values(bones));
    this.reins = { side: (s, y, z) => this.side(s, y, z), leather: new THREE.MeshStandardMaterial({ color: tack.leather, roughness: 0.55 }), lie: (i) => this.lie(i) };
    lying ??= layReins(this.mid);
    sides ??= neckSides(this.mid);
    this.dress(0);
  }

  /** On with its stride: the new place in it (rad), and how its back goes with that. */
  carry(gait: number, dt: number, speed: number, turn: number, w: readonly [number, number, number]): { gait: number; moving: number; bounce: number; rock: number; sway: number; nod: number } {
    const to = gait + cadence(speed, turn, w) * Math.PI * 2 * dt * Math.sign(speed || 1), moving = Math.min(1, paceOf(speed, turn) / 0.4);
    return { gait: to, moving, ...carriage(to, w, moving) };
  }

  /** How many strides a second it takes at that speed, going straight. */
  strides(speed: number, w: readonly [number, number, number]): number {
    return cadence(speed, 0, w);
  }

  /** Every joint for this frame; `group` stands where the herd has put it. Returns the hooves that came down. */
  step(dt: number, group: THREE.Object3D, yaw: number, ground: Ground, way: HorseWay, far: number): readonly Landed[] {
    this.gait.step(dt, group, yaw, ground, way);
    this.fresh = false;
    this.blown.uSwing.value.copy(this.gait.swing);
    // The wind as the horse has it, about its own upright.
    const w = windAt(group.position.x, group.position.z), c = Math.cos(yaw), s = Math.sin(yaw), k = 0.011;
    this.blown.uGust.value.copy(_wind.set((w.x * c - w.z * s) * k, Math.min(0.02, w.speed * 0.003), (w.x * s + w.z * c) * k));
    this.dress(far);
    return this.gait.landed;
  }

  /** A place of the slack reins, gone along with the bones under it (in the horse's frame, once `step` has moved them). */
  private lie(i: number): THREE.Vector3 {
    return this.now(lying![i], _back.copy(this.model.parent!.matrixWorld).invert());
  }

  /** How far out its neck is at a height and a distance ahead (m, in its own frame), on its left (1) or its right (-1); null: over or under it. */
  private side(s: number, y: number, z: number): number | null {
    const at = this.neck, across = NECK.parts.length, rows = NECK.rows.length;
    if (!this.fresh) {
      this.fresh = true;
      _back.copy(this.model.parent!.matrixWorld).invert();
      sides!.forEach((l, i) => (l ? this.now(l, _back).toArray(at, i * 3) : (at[i * 3] = NaN)));
    }
    const o = s < 0 ? rows * across : 0;
    let out: number | null = null;
    // The three corners of each half of a field between four of them, as seen from the side.
    const half = (a: number, b: number, c: number): void => {
      const [ax, ay, az, bx, by, bz, cx, cy, cz] = [at[a], at[a + 1] - y, at[a + 2] - z, at[b], at[b + 1] - y, at[b + 2] - z, at[c], at[c + 1] - y, at[c + 2] - z];
      const p = by * cz - cy * bz, q = cy * az - ay * cz, r = ay * bz - by * az, all = p + q + r;
      if (Math.abs(all) < 1e-9 || p / all < 0 || q / all < 0 || r / all < 0) return;
      const x = ((ax * p + bx * q + cx * r) / all) * s;
      if (x === x && (out === null || x > out)) out = x; // (NaN: no skin there)
    };
    for (let k = 0; k < rows - 1; k++) for (let i = 0; i < across - 1; i++) {
      const a = (o + k * across + i) * 3, b = a + 3, c = a + across * 3, d = c + 3;
      half(a, b, c);
      half(b, d, c);
    }
    return out;
  }

  /** Where a place on its skin is now, by its bones, seen from `back` (what the world is in the horse's frame). */
  private now({ at, on }: Lying, back: THREE.Matrix4): THREE.Vector3 {
    _a.set(0, 0, 0);
    let all = 0;
    for (const [bone, share] of on) {
      _a.addScaledVector(_b.copy(at).sub(this.gait.standing(bone)).applyMatrix4(this.bones[bone].matrixWorld), share);
      all += share;
    }
    return _a.divideScalar(all).applyMatrix4(back);
  }

  /** What throws a shadow in a way nothing else does, for its shader ahead: hair with a soft edge (three cuts its shadow at a half). */
  shadows(): THREE.Object3D {
    const hair = this.hair.material as THREE.Material, m = new THREE.SkinnedMesh(this.hair.geometry, new THREE.MeshDepthMaterial({ side: hair.side, alphaTest: hair.alphaToCoverage ? 0.5 : hair.alphaTest }));
    m.bind(this.hair.skeleton, this.hair.bindMatrix);
    return new THREE.Group().add(m);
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
