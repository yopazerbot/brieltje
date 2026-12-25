import * as THREE from 'three';

/** One model with something in it that makes room: the numbers that change, in the order of its corners or in their places, as they are and as they become. */
interface Cut {
  attr: THREE.BufferAttribute;
  at: number[];
  was: number[];
  to: number[];
  /** They have become so */
  done: boolean;
}

/** m further than the reach of a place that nothing of it has a corner */
const FAR = 1.5;

/** Whether `o` still hangs in the scene: a café's rooms are made anew with another graphics setting. */
function stands(o: THREE.Object3D, scene: THREE.Object3D): boolean {
  for (let p: THREE.Object3D | null = o; p; p = p.parent) if (p === scene) return true;
  return false;
}

/** Whether it is drawn at all. */
function seen(o: THREE.Mesh): boolean {
  if ((o.material as THREE.Material).visible === false) return false;
  for (let p: THREE.Object3D | null = o; p; p = p.parent) if (!p.visible) return false;
  return true;
}

/**
 * Making room for a game in a café: what of the room's own model stands where the game's things come (its darts in the board,
 * its pool table's top, its table football's rods) goes, and comes back afterwards. The room's meshes come and go (its plain rooms first, the fine ones
 * a moment later, others again with another graphics setting), so it looks for them now and then. A model keeps its own
 * numbers but for the triangles that go: their three corners in one place. Whoever copies it meanwhile copies no more than that.
 */
export class Room {
  private cuts = new Map<THREE.BufferGeometry, Cut | null>();
  private meshes: THREE.Mesh[] = [];
  private gone = false;

  /** The triangles that `takes` says, their corners on `place`'s own plan, in every mesh within `reach` m of it. Those of `place` itself stay, and what is ours anywhere else (`userData.ours`). */
  constructor(private readonly place: THREE.Object3D, private readonly reach: number, private readonly takes: (corners: readonly THREE.Vector3[]) => boolean) {}

  /** Something of the café's own stands there, and is drawn. */
  get there(): boolean {
    return this.meshes.some((m) => seen(m) && this.cuts.get(m.geometry));
  }

  /** The one that is drawn and has something in it that makes room. */
  get mesh(): THREE.Mesh | null {
    return this.meshes.find((m) => seen(m) && this.cuts.get(m.geometry)) ?? null;
  }

  /** Whether the one called `name` is drawn: which of its versions the café shows. */
  shows(name: string): boolean {
    return this.meshes.some((m) => m.name === name && seen(m));
  }

  find(scene: THREE.Object3D): void {
    const mid = _w.setFromMatrixPosition(this.place.matrixWorld);
    const to = _to.copy(this.place.matrixWorld).invert();
    const had = new Set(this.cuts.keys());
    this.meshes = [];
    scene.traverse((o) => {
      const m = o as THREE.Mesh & { isInstancedMesh?: boolean; isSkinnedMesh?: boolean };
      if (!m.isMesh || m.isInstancedMesh || m.isSkinnedMesh || m.userData.ours) return;
      const g = m.geometry;
      had.delete(g);
      let cut = this.cuts.get(g);
      if (cut === undefined) {
        if (!g.attributes.position?.count) return;
        if (!g.boundingSphere) g.computeBoundingSphere();
        const far = _v.copy(g.boundingSphere!.center).applyMatrix4(m.matrixWorld).distanceTo(mid);
        if (far > g.boundingSphere!.radius * m.matrixWorld.getMaxScaleOnAxis() + this.reach || stands(m, this.place)) return;
        this.cuts.set(g, (cut = this.cut(g, _at.multiplyMatrices(to, m.matrixWorld))));
      }
      if (cut) this.meshes.push(m);
    });
    for (const g of had) this.cuts.delete(g); // no longer in the café
    this.out(this.gone);
  }

  /** Make room, or put it all back. */
  out(on: boolean): void {
    this.gone = on;
    for (const c of this.cuts.values()) {
      if (!c || c.done === on) continue;
      c.done = on;
      const a = c.attr.array, from = on ? c.to : c.was;
      let [lo, hi] = [Infinity, 0];
      c.at.forEach((i, n) => {
        a[i] = from[n];
        lo = Math.min(lo, i);
        hi = Math.max(hi, i);
      });
      c.attr.addUpdateRange(lo, hi - lo + 1);
      c.attr.needsUpdate = true;
    }
  }

  private cut(g: THREE.BufferGeometry, at: THREE.Matrix4): Cut | null {
    const pos = g.attributes.position as THREE.BufferAttribute;
    const index = g.index;
    if (!pos.array || (index && !index.array) || (!index && !pos.isBufferAttribute)) return null; // the village's own tiles keep none (world/tiles.ts)
    const attr = index ?? pos;
    const c: Cut = { attr, at: [], was: [], to: [], done: false };
    const n = index ? index.count : pos.count;
    const a = attr.array, m = at.elements, p = pos.array, far = (this.reach + FAR) ** 2;
    for (let i = 0; i + 2 < n; i += 3) {
      // Most of a room is nowhere near: its first corner tells.
      const j = (index ? index.array[i] : i) * pos.itemSize;
      const [x, y, z] = [p[j], p[j + 1], p[j + 2]];
      if (pos.isBufferAttribute && !pos.normalized && (m[0] * x + m[4] * y + m[8] * z + m[12]) ** 2 + (m[1] * x + m[5] * y + m[9] * z + m[13]) ** 2 + (m[2] * x + m[6] * y + m[10] * z + m[14]) ** 2 > far) continue;
      for (let k = 0; k < 3; k++) _t[k].fromBufferAttribute(pos, index ? index.array[i + k] : i + k).applyMatrix4(at);
      if (!this.takes(_t)) continue;
      const size = index ? 1 : pos.itemSize;
      for (let k = size; k < 3 * size; k++) {
        c.at.push(i * size + k);
        c.was.push(a[i * size + k]);
        c.to.push(a[i * size + (k % size)]);
      }
    }
    return c.at.length ? c : null;
  }
}

const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _t = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
const _to = new THREE.Matrix4();
const _at = new THREE.Matrix4();
