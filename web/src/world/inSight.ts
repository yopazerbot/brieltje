import * as THREE from 'three';
import type { Horizon } from './behindWalls';
import { planesOf } from './viewCells';

/**
 * Copies that stand all round the eye, of which only those in sight go to the graphics chip: those in the picture's angle and
 * not behind walls (world/hidden.ts). What grows in the front gardens (world/frontPlants.ts) stands up to 95 metres off on
 * every side, and the chip worked through all of it, also in a room with one window: 175,000 triangles, of which a few
 * thousand showed (measured, 25 Dec 2026).
 *
 * They stand upright, turned round their own axis only, and out of doors. Fill them with `clear`, `add` for each and `done`;
 * `look` before every picture. A mesh keeps its place among what is drawn with none of its copies in sight, so its shader is
 * made with the others' and not at the first turn of your head.
 */

/** Metres kept round a copy: the wind moves its tips. */
const ROOM = 0.3;
/** What is kept of each to pick it by: the middle of it (x, y, z), how far it reaches round that, how far round its foot, its top. */
const PER = 6;

const clip = new THREE.Matrix4();
const planes = new Float64Array(24);

/** The view of `camera` as five planes (its sides and where it begins), a, b, c, d each: a metre inside one, a x + b y + c z + d is 1. */
export function viewOf(camera: THREE.Camera): Float64Array {
  planesOf(clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).elements, planes);
  for (let p = 0; p < 20; p += 4) {
    const l = Math.hypot(planes[p], planes[p + 1], planes[p + 2]) || 1;
    for (let k = 0; k < 4; k++) planes[p + k] /= l;
  }
  return planes;
}

export class InSight {
  /** How many there are, and how many of them the last picture drew. */
  count = 0;
  shown = 0;
  private readonly meshes: THREE.InstancedMesh[];
  private readonly at: Float32Array;
  private readonly matrix: Float32Array;
  private readonly colours: Float32Array[];
  private readonly picked: Uint16Array;
  /** They were filled anew since the last picture. */
  private fresh = true;
  /** How far the shapes reach round their own axis, and their lowest and highest point. */
  private wide = 0;
  private foot = Infinity;
  private head = -Infinity;

  /** `meshes`: the parts of one thing, each with its own shape and colours, in the same places. */
  constructor(meshes: THREE.InstancedMesh[]) {
    this.meshes = meshes;
    const most = Math.min(...meshes.map((m) => m.instanceMatrix.count));
    this.at = new Float32Array(most * PER);
    this.matrix = new Float32Array(most * 16);
    this.colours = meshes.map(() => new Float32Array(most * 3));
    this.picked = new Uint16Array(most);
    for (const { geometry } of meshes) {
      const p = geometry.getAttribute('position');
      for (let i = 0; i < p.count; i++) {
        this.wide = Math.max(this.wide, Math.hypot(p.getX(i), p.getZ(i)));
        this.foot = Math.min(this.foot, p.getY(i));
        this.head = Math.max(this.head, p.getY(i));
      }
    }
  }

  clear(): void {
    this.count = 0;
  }

  /** One more, with a colour for each of the meshes. */
  add(m: THREE.Matrix4, ...colours: THREE.Color[]): void {
    const e = m.elements;
    const i = this.count++;
    m.toArray(this.matrix, i * 16);
    this.colours.forEach((list, k) => colours[k].toArray(list, i * 3));
    const wide = this.wide * Math.hypot(e[0], e[1], e[2]) + ROOM;
    const [low, top] = [e[13] + this.foot * e[5], e[13] + this.head * e[5]];
    this.at.set([e[12], (low + top) / 2, e[14], Math.hypot(wide, (top - low) / 2), wide, top + ROOM], i * PER);
  }

  done(): void {
    this.fresh = true;
    for (const mesh of this.meshes) mesh.visible = this.count > 0;
  }

  /** Before a picture through a camera with this view (viewOf), the eye behind these walls. */
  look(view: ArrayLike<number>, walls: Horizon | null): void {
    const { at, picked } = this;
    let n = 0;
    let same = !this.fresh;
    for (let i = 0, o = 0; i < this.count; i++, o += PER) {
      const [x, y, z, r] = [at[o], at[o + 1], at[o + 2], at[o + 3]];
      let p = 0;
      while (p < 20 && view[p] * x + view[p + 1] * y + view[p + 2] * z + view[p + 3] >= -r) p += 4;
      if (p < 20) continue;
      const w = at[o + 4];
      if (walls !== null && walls.hides(x - w, z - w, x + w, z + w, at[o + 5], true)) continue;
      same = same && n < this.shown && picked[n] === i;
      picked[n++] = i;
    }
    if (same && n === this.shown) return;
    this.fresh = false;
    this.shown = n;
    this.meshes.forEach((mesh, k) => {
      mesh.count = n;
      if (!n) return;
      this.lay(this.matrix, mesh.instanceMatrix, 16);
      if (mesh.instanceColor) this.lay(this.colours[k], mesh.instanceColor, 3);
    });
  }

  /** The picked ones' numbers, `per` each, first in what goes to the chip. */
  private lay(all: Float32Array, to: THREE.InstancedBufferAttribute, per: number): void {
    const out = to.array as Float32Array;
    for (let k = 0, o = 0; k < this.shown; k++) for (let i = this.picked[k] * per, end = i + per; i < end; i++, o++) out[o] = all[i];
    to.clearUpdateRanges();
    to.addUpdateRange(0, this.shown * per);
    to.needsUpdate = true;
  }
}
