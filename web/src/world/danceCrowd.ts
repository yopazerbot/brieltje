import * as THREE from 'three';
import { BODY, Body, Rig } from './dances';
import type { BonePicture } from './limpCrowd';

/**
 * Villagers who dance: a recorded body (world/dances.ts) fitted to each kind of them, and written into a row of the villagers'
 * picture of bones that is theirs alone. For the café's guests at a party in the Sparrenhof (world/partyCrowd.ts) and those
 * at the hidden one in the church (world/churchCrowd.ts).
 */
export abstract class DanceCrowd {
  protected readonly rigs: (Rig | null)[];
  /** Per kind which of BODY's bones each of its own is; -1: none, that one stays */
  protected readonly bones: number[][];
  private readonly row: Float32Array;
  private touched = false;

  /** `lines`: a row of the picture for each of them; `skins`: each kind's figure, whose bones are named `names[kind]_…`; `tall` (m). */
  constructor(protected readonly picture: BonePicture, private readonly lines: readonly number[], skins: readonly Pick<THREE.SkinnedMesh, 'skeleton' | 'bindMatrix'>[], names: readonly string[], tall: readonly number[]) {
    this.bones = skins.map((s, k) => s.skeleton.bones.map((b) => (BODY as readonly string[]).indexOf(b.name.slice(names[k].length + 1))));
    this.row = new Float32Array(Math.max(...this.bones.map((b) => b.length)) * 12);
    this.rigs = skins.map((s, k) => {
      if (BODY.some((_, i) => !this.bones[k].includes(i))) return null; // a dog
      const rest = new Float32Array(BODY.length * 3), bind = _m.copy(s.bindMatrix).invert();
      this.bones[k].forEach((b, i) => b >= 0 && _p.setFromMatrixPosition(_m2.copy(s.skeleton.boneInverses[i]).invert().premultiply(bind)).toArray(rest, b * 3));
      return new Rig(rest, tall[k]);
    });
  }

  /** After the last of a frame. */
  end(): void {
    if (this.touched) this.picture.tex.needsUpdate = true;
    this.touched = false;
  }

  /** `b` into the guest's row of the picture, `w` of it over what their own clip has. */
  protected write(kind: number, id: number, b: Body, rig: Rig, rA: number, rB: number, mix: number, w: number): number {
    const { picture, row, lines } = this, bones = this.bones[kind], { rest } = rig, n = bones.length * 12;
    const data = picture.tex.image.data as unknown as Uint16Array, from = THREE.DataUtils.fromHalfFloat, to = THREE.DataUtils.toHalfFloat;
    bones.forEach((j, i) => {
      const o = i * 12;
      if (j < 0) return void (row.fill(0, o, o + 12), (row[o] = row[o + 5] = row[o + 10] = 1));
      const [x, y, z, q] = [b.turn[j * 4], b.turn[j * 4 + 1], b.turn[j * 4 + 2], b.turn[j * 4 + 3]], [p, r, t] = [rest[j * 3], rest[j * 3 + 1], rest[j * 3 + 2]];
      (row[o] = 1 - 2 * (y * y + z * z)), (row[o + 1] = 2 * (x * y - z * q)), (row[o + 2] = 2 * (x * z + y * q));
      (row[o + 4] = 2 * (x * y + z * q)), (row[o + 5] = 1 - 2 * (x * x + z * z)), (row[o + 6] = 2 * (y * z - x * q));
      (row[o + 8] = 2 * (x * z - y * q)), (row[o + 9] = 2 * (y * z + x * q)), (row[o + 10] = 1 - 2 * (x * x + y * y));
      for (let e = 0; e < 3; e++) row[o + e * 4 + 3] = b.at[j * 3 + e] - row[o + e * 4] * p - row[o + e * 4 + 1] * r - row[o + e * 4 + 2] * t;
    });
    const line = lines[id], base = picture.at(line);
    if (w < 1) {
      const [oa, ob] = [picture.at(rA), picture.at(rB)];
      for (let i = 0; i < n; i++) row[i] = row[i] * w + (from(data[oa + i]) * (1 - mix) + from(data[ob + i]) * mix) * (1 - w);
    }
    for (let i = 0; i < n; i++) data[base + i] = to(row[i]);
    if (picture.tex.userData.up) picture.tex.addUpdateRange(base, n); // on the chip already: only this row again
    this.touched = true;
    return line;
  }
}

const _p = new THREE.Vector3();
const [_m, _m2] = [new THREE.Matrix4(), new THREE.Matrix4()];
