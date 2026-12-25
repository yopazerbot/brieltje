import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { hotAt } from './marketStands';
import { ball, baubleParts, candleParts, CONE, coneParts, drinkAt, FLAME_AT, forkPart, ladlePart, MUG, mugParts, shakerPart, skimmerPart, treatMaterial, WAFFLE, waffleParts, type Part } from './treatModels';

/**
 * A handful of the things of world/treatModels.ts, ready to be put in hands: all of them one mesh and one draw call, every
 * part on a bone of its own. Each frame: `begin`, a `put` for whatever is held, `end`; what isn't put is gone. The places
 * are kept from the mesh's own middle (`moveTo`), so nothing trembles far from the map's.
 */
export type Thing = 'mug' | 'waffle' | 'cone' | 'candle' | 'bauble' | 'ladle' | 'skimmer' | 'fork' | 'shaker' | 'ball';
const MAKE: Record<Thing, (fine: boolean) => Part[]> = {
  mug: (fine) => mugParts(fine ? 28 : 16),
  waffle: (fine) => waffleParts(fine),
  cone: (fine) => coneParts(fine ? 20 : 12, fine ? 14 : 8),
  candle: (fine) => candleParts(fine ? 24 : 12),
  bauble: (fine) => baubleParts(fine ? 26 : 14),
  ladle: () => [ladlePart()],
  skimmer: () => [skimmerPart()],
  fork: () => [forkPart()],
  shaker: () => [shakerPart()],
  ball: () => [{ name: 'ball', g: ball(9, 9) }],
};
/** How many bites a waffle has, how many smoutebollen a cone. */
const BITES = WAFFLE.bites, BALLS = CONE.n;
/** From a mug's middle up to its rim (m). */
const RIM = MUG.h / 2;

const _part = new THREE.Matrix4(), _own = new THREE.Matrix4(), _gone = new THREE.Matrix4().makeScale(0, 0, 0);

export class TreatPool {
  readonly mesh: THREE.SkinnedMesh;
  private bones: THREE.Bone[] = [];
  private static made = 0;
  /** Which of the pools this is: its mugs steam by their own numbers (world/steam.ts) */
  private number = ++TreatPool.made;
  /** Each thing's copies: the number of its first part */
  private slots = new Map<Thing, { firsts: number[]; parts: number; used: number; was: number }>();

  /** `counts`: how many of each at once; `fine`: rounder, for what is held right before the eye. */
  constructor(counts: Partial<Record<Thing, number>>, fine = false) {
    const all: THREE.BufferGeometry[] = [];
    for (const [thing, n] of Object.entries(counts) as [Thing, number][]) {
      const parts = MAKE[thing](fine);
      const slot = { firsts: [] as number[], parts: parts.length, used: 0, was: 0 };
      for (let i = 0; i < n; i++) {
        slot.firsts.push(this.bones.length);
        for (const { g } of parts) {
          const own = i ? g.clone() : g;
          const count = own.attributes.position.count, at = new Float32Array(count * 4), full = new Uint8Array(count * 4);
          for (let k = 0; k < count; k++) (at[k * 4] = this.bones.length), (full[k * 4] = 255);
          own.setAttribute('skinIndex', new THREE.BufferAttribute(at, 4));
          own.setAttribute('skinWeight', new THREE.BufferAttribute(full, 4, true));
          all.push(own);
          const bone = new THREE.Bone();
          bone.matrixAutoUpdate = bone.matrixWorldAutoUpdate = false;
          bone.matrixWorld.copy(_gone);
          this.bones.push(bone);
        }
      }
      this.slots.set(thing, slot);
    }
    const mesh = new THREE.SkinnedMesh(mergeGeometries(all)!, treatMaterial());
    for (const g of all) g.dispose();
    mesh.bindMode = 'detached';
    mesh.bind(new THREE.Skeleton(this.bones, this.bones.map(() => new THREE.Matrix4())), new THREE.Matrix4());
    mesh.frustumCulled = false; // its things are where its bones are
    mesh.receiveShadow = true;
    mesh.visible = false;
    mesh.raycast = () => {};
    mesh.userData.ignoreRay = true;
    mesh.userData.noAO = true;
    mesh.name = 'treats';
    this.mesh = mesh;
  }

  /** The middle its places are kept from: near where they are held. */
  moveTo(x: number, y: number, z: number): void {
    this.mesh.position.set(x, y, z);
  }

  begin(): void {
    for (const s of this.slots.values()) (s.was = s.used), (s.used = 0);
  }

  /** One of `thing` at `at` (world): `left` of it (1 to 0), turned `turn` rad round the way it stands. Nothing if all are out. */
  put(thing: Thing, at: THREE.Matrix4, left = 1, turn = 0): void {
    const s = this.slots.get(thing);
    if (!s || s.used >= s.firsts.length) return;
    const first = s.firsts[s.used++], o = this.mesh.position;
    _own.copy(at);
    const e = _own.elements;
    if (thing === 'mug' && left > 0.05) hotAt(this.number * 16 + s.used, e[12] + e[4] * RIM, e[13] + e[5] * RIM, e[14] + e[6] * RIM, 0.45 + 0.4 * left, 0.03);
    (e[12] -= o.x), (e[13] -= o.y), (e[14] -= o.z);
    if (turn) _own.multiply(_part.makeRotationY(turn));
    for (let i = 0; i < s.parts; i++) {
      const m = this.bones[first + i].matrixWorld;
      // What of it is gone: the drink stands lower, the waffle's bites go from its top, the smoutebollen one by one.
      const gone = (thing === 'mug' && i === 1 && left < 0.02) || (thing === 'waffle' && i > 0 && i - 1 < Math.round((1 - left) * BITES)) || (thing === 'cone' && i > Math.round(left * BALLS) && i > 0);
      if (gone) {
        m.copy(_gone);
        continue;
      }
      m.copy(_own);
      if (thing === 'mug' && i === 1) {
        const [y, wide] = drinkAt(left);
        m.multiply(_part.makeScale(wide, 1, wide).setPosition(0, y, 0));
      }
      if (thing === 'candle' && i === 2) {
        // Its flame flickers, straight up whatever way the glass is held.
        const t = performance.now() / 1000 + first, wide = 1 + 0.08 * Math.sin(t * 13);
        _own.elements.forEach((v, k) => (m.elements[k] = k < 12 ? 0 : v));
        for (const k of [0, 1, 2]) m.elements[12 + k] += _own.elements[4 + k] * FLAME_AT;
        (m.elements[0] = m.elements[10] = wide), (m.elements[5] = 1 + 0.16 * Math.sin(t * 9.1) + 0.1 * Math.sin(t * 23));
        (m.elements[4] = 0.12 * Math.sin(t * 5.3)), (m.elements[6] = 0.1 * Math.sin(t * 4.1 + 1));
      }
    }
  }

  /** After the last one of a frame: what isn't held any more goes. */
  end(): void {
    let any = false;
    for (const s of this.slots.values()) {
      for (let k = s.used; k < s.was; k++) for (let i = 0; i < s.parts; i++) this.bones[s.firsts[k] + i].matrixWorld.copy(_gone);
      any ||= s.used > 0;
    }
    this.mesh.visible = any;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.mesh.skeleton.dispose();
  }
}
