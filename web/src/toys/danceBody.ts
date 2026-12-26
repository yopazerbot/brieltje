import * as THREE from 'three';
import { BODY, mul, nlerp, PLAYER, Rig, type Body } from '../world/dances';

/**
 * Recorded movement (world/dances.ts) on your own figure and the other players' (net/swat.ts, by toys/held.ts AtPlay
 * `body`): laid over the pose they have, each bone turned as the recording has it, the hips and the feet where it puts them.
 */

type Name = (typeof BODY)[number];
/** Their bones that the recording doesn't have: which of its they go by (two: half way between those) */
const MORE: readonly (readonly [bone: string, a: Name, b: Name])[] = [['Hips', 'Hips', 'Hips'], ['Torso', 'Spine', 'Chest']];
/** What moves as well as turns: these hang from the figure itself, not from each other */
const MOVES = new Set(['Body', 'FootL', 'FootR']);

interface Joint {
  bone: THREE.Object3D;
  /** Of BODY */
  a: number;
  b: number;
  /** Which of the joints it hangs from; -1: the figure */
  up: number;
  moves: boolean;
}

export class Frame {
  readonly rig: Rig;
  private readonly joints: Joint[] = [];
  /** Four numbers a joint: how it is turned at rest, and now, in the figure */
  private readonly rest: Float32Array;
  private readonly now: Float32Array;

  constructor(figure: THREE.SkinnedMesh, tall = 1.8) {
    const { bones, boneInverses } = figure.skeleton;
    const at = (name: string): THREE.Matrix4 => {
      const i = bones.findIndex((b) => b.name === name);
      if (i < 0) throw new Error(`dance: no bone ${name}`);
      return new THREE.Matrix4().copy(boneInverses[i]).invert();
    };
    const spot = (name: string): number[] => new THREE.Vector3().setFromMatrixPosition(at(name)).toArray();
    this.rig = new Rig(new Float32Array(BODY.flatMap((n) => spot(PLAYER[n]))), tall, new Float32Array([...spot('Middle1L'), ...spot('Middle1R')]));
    const goes = new Map<string, readonly [number, number]>(BODY.map((n, i) => [PLAYER[n], [i, i]]));
    for (const [bone, a, b] of MORE) goes.set(bone, [BODY.indexOf(a), BODY.indexOf(b)]);
    // Each after the one it hangs from.
    const add = (bone: THREE.Object3D, up: number): void => {
      const g = goes.get(bone.name);
      if (g) up = this.joints.push({ bone, a: g[0], b: g[1], up, moves: MOVES.has(bone.name) }) - 1;
      for (const c of bone.children) add(c, up);
    };
    add(bones[0].parent && !(bones[0].parent as THREE.Bone).isBone ? bones[0] : top(bones[0]), -1);
    if (this.joints.length !== goes.size) throw new Error('dance: another figure');
    this.rest = new Float32Array(this.joints.length * 4);
    this.now = new Float32Array(this.joints.length * 4);
    this.joints.forEach((j, i) => new THREE.Quaternion().setFromRotationMatrix(at(j.bone.name)).toArray(this.rest, i * 4));
  }

  /** The figure in pose `b`, `w` of the way there from the one it has. */
  lay(b: Body, w: number): void {
    const { now, rest } = this;
    this.joints.forEach((j, i) => {
      nlerp(b.turn, j.a * 4, b.turn, j.b * 4, j.a === j.b ? 0 : 0.5, _t, 0);
      mul(_t, 0, rest, i * 4, now, i * 4);
      if (j.up < 0) _q.fromArray(now, i * 4);
      else {
        for (let k = 0; k < 3; k++) _t[k] = -now[j.up * 4 + k];
        _t[3] = now[j.up * 4 + 3];
        mul(_t, 0, now, i * 4, _t, 4);
        _q.fromArray(_t, 4);
      }
      if (w < 0.999) j.bone.quaternion.slerp(_q, w);
      else j.bone.quaternion.copy(_q);
      if (j.moves) j.bone.position.lerp(_p.fromArray(b.at, j.a * 3), Math.min(1, w));
    });
    for (const j of this.joints) if (j.moves) j.bone.updateMatrixWorld(true);
  }
}

const top = (bone: THREE.Object3D): THREE.Object3D => ((bone.parent as THREE.Bone | null)?.isBone ? top(bone.parent!) : bone);

const frames = new WeakMap<THREE.Object3D, Frame | null>();
/** The bones of the figure in `root` (net/swat.ts); null: another kind of figure, it stands as it did. */
export function frameOf(root: THREE.Object3D): Frame | null {
  let f = frames.get(root);
  if (f === undefined) {
    const figure = root.getObjectByName('SwatFigure') as THREE.SkinnedMesh | undefined;
    try {
      f = figure?.isSkinnedMesh ? new Frame(figure) : null;
    } catch {
      f = null;
    }
    frames.set(root, f);
  }
  return f;
}

const _t = new Float32Array(8);
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
