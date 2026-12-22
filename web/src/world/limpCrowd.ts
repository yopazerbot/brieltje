import * as THREE from 'three';
import { HEAD_UP, PART_BONES, PARTS, Ragdoll, segmentOf, SEGS, type RagdollWorld } from './ragdoll';

/**
 * Figures drawn from a picture of bones (world/villagers.ts) going limp: the solver of the fallen zombies
 * (world/ragdoll.ts), started from the pose they were last drawn in, its result written into rows of that same picture
 * kept free for it. Drawn like any other pose then: the near, the far and the real-looking figure alike.
 */

/** A kind's skeleton as the picture has it: its bones, which part moves each, where the points start (the bind pose). */
export interface LimpRig {
  bones: number;
  seg: Uint8Array;
  points: { bone: number; at: THREE.Vector3 }[];
  height: number;
}

/** What it takes from a kind's skinned mesh; null if a joint is missing (a dog, a bike: they tip over). `prefix`: before its bones' names. */
export function limpRig(mesh: THREE.SkinnedMesh, prefix: string, height: number): LimpRig | null {
  const names = mesh.skeleton.bones.map((b) => b.name.slice(prefix.length).replace(/[._\s]/g, '').toLowerCase());
  const bind = mesh.bindMatrix.clone().invert();
  const points = PART_BONES.map((n, i) => {
    const bone = names.indexOf(n);
    if (bone < 0) return null;
    const m = bind.clone().multiply(mesh.skeleton.boneInverses[bone].clone().invert());
    const at = new THREE.Vector3().setFromMatrixPosition(m);
    if (i === 3) at.addScaledVector(new THREE.Vector3().setFromMatrixColumn(m, 1).normalize(), HEAD_UP * height);
    return { bone, at };
  });
  if (points.some((p) => !p)) return null;
  return { bones: names.length, seg: Uint8Array.from(names.map(segmentOf)), points: points as LimpRig['points'], height };
}

/** The picture: its half floats, and where a row of it begins in them. */
export interface BonePicture {
  tex: THREE.DataTexture;
  at: (row: number) => number;
}

export interface Fallen {
  body: Ragdoll;
  row: number;
  /** Where it stood (its own frame to the world), as the bones' picture is in that frame */
  inst: THREE.Matrix4;
}

const _m = new THREE.Matrix4();
const _n = new THREE.Matrix4();
const _v = new THREE.Vector3();

export class LimpCrowd {
  private free: number[] = [];
  private frames = new Float32Array(SEGS * 16);
  private moves = Array.from({ length: SEGS }, () => new THREE.Matrix4());
  private skins = new Map<number, Float32Array>();
  private falling: Fallen[] = [];

  /** `rows`: the free rows of the picture. `most`: how many fall at once (the oldest stops where it is). */
  constructor(private picture: BonePicture, rows: number[], private world: RagdollWorld, private most: number) {
    this.free = rows;
  }

  /**
   * Down it goes: from rows `a` and `b` mixed by `mix` (as it was drawn), standing at `inst`, facing `yaw`, moving
   * `speed` m/s that way, pushed (`px`, `pz`) m/s. Null when no row is free.
   */
  fall(rig: LimpRig, a: number, b: number, mix: number, inst: THREE.Matrix4, yaw: number, speed: number, px: number, pz: number): Fallen | null {
    const row = this.free.pop();
    if (row === undefined) return null;
    const data = this.picture.tex.image.data as unknown as Uint16Array;
    const from = THREE.DataUtils.fromHalfFloat;
    const skin = new Float32Array(rig.bones * 12);
    const oa = this.picture.at(a), ob = this.picture.at(b);
    for (let i = 0; i < skin.length; i++) skin[i] = from(data[oa + i]) * (1 - mix) + from(data[ob + i]) * mix;
    this.skins.set(row, skin);
    const pts = new Float64Array(PARTS * 3);
    const vel = new Float64Array(PARTS * 3);
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    rig.points.forEach((p, i) => {
      const o = p.bone * 12;
      const { x, y, z } = p.at;
      _v.set(skin[o] * x + skin[o + 1] * y + skin[o + 2] * z + skin[o + 3], skin[o + 4] * x + skin[o + 5] * y + skin[o + 6] * z + skin[o + 7], skin[o + 8] * x + skin[o + 9] * y + skin[o + 10] * z + skin[o + 11]).applyMatrix4(inst);
      pts.set([_v.x, _v.y, _v.z], i * 3);
      vel.set([fx * speed, 0, fz * speed], i * 3);
    });
    const tall = rig.height * inst.getMaxScaleOnAxis();
    const body = new Ragdoll(pts, { fwd: [fx, fz], scale: tall / 1.75, vel });
    const [hx, hy, hz] = pts;
    const side = (Math.random() - 0.5) * 0.6; // not all alike
    body.push(px - pz * side, 0.3, pz + px * side, { x: hx, y: hy + 0.2 * tall, z: hz }, 0.3 * tall);
    // The knees give, so it doesn't stand balanced on stiff legs.
    body.push(fx * 0.7, 0, fz * 0.7, { x: hx, y: hy - 0.26 * tall, z: hz }, 0.14 * tall, 0);
    const f: Fallen = { body, row, inst: inst.clone() };
    this.falling.push(f);
    this.write(f, rig);
    const awake = this.falling.filter((o) => o.body.awake);
    for (let i = 0; i < awake.length - this.most; i++) awake[i].body.awake = false;
    return f;
  }

  /** A frame on. */
  step(f: Fallen, rig: LimpRig, dt: number): void {
    if (!f.body.awake) return;
    f.body.step(dt, this.world, 6, 4);
    this.write(f, rig);
  }

  /** Gone: its row is free for the next. */
  release(f: Fallen): void {
    const i = this.falling.indexOf(f);
    if (i < 0) return;
    this.falling.splice(i, 1);
    this.skins.delete(f.row);
    this.free.push(f.row);
  }

  /** Its parts' moves since the fall, taken into its own frame, on each bone as it was. */
  private write(f: Fallen, rig: LimpRig): void {
    const skin = this.skins.get(f.row)!;
    f.body.frames(this.frames);
    _n.copy(f.inst).invert();
    this.moves.forEach((m, s) => m.multiplyMatrices(_n, _m.fromArray(this.frames, s * 16)).multiply(f.inst));
    const tex = this.picture.tex;
    const data = tex.image.data as unknown as Uint16Array;
    const base = this.picture.at(f.row);
    for (let b = 0; b < rig.bones; b++) {
      const e = this.moves[rig.seg[b]].elements;
      const o = b * 12;
      for (let i = 0; i < 3; i++)
        for (let j = 0; j < 4; j++) data[base + o + i * 4 + j] = THREE.DataUtils.toHalfFloat(e[i] * skin[o + j] + e[4 + i] * skin[o + 4 + j] + e[8 + i] * skin[o + 8 + j] + (j === 3 ? e[12 + i] : 0));
    }
    if (tex.userData.up) tex.addUpdateRange(base, rig.bones * 12); // on the chip already: only this row again
    tex.needsUpdate = true;
  }
}
