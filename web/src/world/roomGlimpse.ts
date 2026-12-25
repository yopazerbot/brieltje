import * as THREE from 'three';
import { distance, faces, type Opening } from './cafeRoomsSight';

/**
 * How much of a room can show in the picture. From the lawn a room upstairs shows its ceiling and the lamp under it, and
 * all that stands on its floor lies hidden under the sill; yet the whole room was worked through. Now every opening a room
 * is seen through (a window, a door, a wide passage) becomes the rectangle round its corners on the screen: what lies
 * behind it shows inside that rectangle only, and what lies behind a second one only where the two overlap. The cells of
 * what stands in the room (world/viewCells.ts) are then looked up with a camera narrowed to it. The picture stays as it was.
 * Known as portal culling.
 */

/** Across and up the screen, -1 to 1: x0 y0 x1 y1 */
export type Frame = [number, number, number, number];
const WHOLE: Frame = [-1, -1, 1, 1];
/** Metres round an opening that belong to it: what stands in the wall's thickness, a frame, a plant on the sill. */
const ROUND = 0.35;
/** Metres: this close to an opening everything beyond it may be in the picture (the eye may stand in it). */
const NEAR = 0.7;
/** Metres: a camera this close to the eye takes the eye's own picture; a mirror's and the sun's stand elsewhere. */
const SAME = 0.3;
/** Openings one behind the other */
const DEEP = 5;

/** The rectangle of opening `o` and `round` metres about it on the screen, or null when it lies behind the eye. `clip`: from (u, height, d) to the screen, before the division (a matrix's 16 numbers). */
function onScreen(o: Opening, clip: ArrayLike<number>, round: number): Frame | null {
  const [, , u0, d0, u1, d1, y0, y1] = o;
  const long = Math.hypot(u1 - u0, d1 - d0) || 1;
  const eu = ((u1 - u0) / long) * round, ed = ((d1 - d0) / long) * round;
  const f: Frame = [Infinity, Infinity, -Infinity, -Infinity];
  let before = 0;
  for (let i = 0; i < 4; i++) {
    const u = i & 1 ? u1 + eu : u0 - eu, d = i & 1 ? d1 + ed : d0 - ed, y = i & 2 ? y1 + round : y0 - round;
    const w = clip[3] * u + clip[7] * y + clip[11] * d + clip[15];
    if (w < 0.05) continue;
    before++;
    const px = (clip[0] * u + clip[4] * y + clip[8] * d + clip[12]) / w, py = (clip[1] * u + clip[5] * y + clip[9] * d + clip[13]) / w;
    f[0] = Math.min(f[0], px);
    f[1] = Math.min(f[1], py);
    f[2] = Math.max(f[2], px);
    f[3] = Math.max(f[3], py);
  }
  return before === 4 ? f : before ? WHOLE : null; // partly beside or behind the eye: rather too much than too little
}

/**
 * For each room the rectangle it shows in, or null: seen from (u, d) in room `from` (-1: outside). `middles`, `open` as in
 * roomsSeen (world/cafeRoomsSight.ts), `clip` and `round` as above. Goes into `out`; its last, after the rooms', is out of doors.
 */
export function framesSeen(openings: readonly Opening[], middles: readonly (readonly number[])[], from: number, u: number, d: number, open: (door: string) => boolean, clip: ArrayLike<number>, out: (Frame | null)[], round = ROUND): (Frame | null)[] {
  out.length = middles.length;
  out.fill(null);
  let outside: Frame | null = null;
  if (from >= 0) out[from] = WHOLE;
  else outside = WHOLE;
  const near = openings.map((o) => distance(o[2] - u, o[3] - d, o[4] - u, o[5] - d) < NEAR);
  const on = openings.map((o, i) => (near[i] ? WHOLE : onScreen(o, clip, round)));
  const queue: [number, Frame, number, number][] = [[from, WHOLE, -1, 0]];
  for (let q = 0; q < queue.length; q++) {
    const [room, seen, came, depth] = queue[q];
    for (let i = 0; i < openings.length; i++) {
      const o = openings[i], r = on[i];
      if (!r || i === came || (o[0] !== room && o[1] !== room) || (!o[9] && !open(o[8]))) continue;
      const to = o[0] === room ? o[1] : o[0];
      if (room < 0 && !near[i] && !faces(o, middles[to], u, d)) continue;
      const x0 = Math.max(seen[0], r[0]), y0 = Math.max(seen[1], r[1]), x1 = Math.min(seen[2], r[2]), y1 = Math.min(seen[3], r[3]);
      if (x0 >= x1 || y0 >= y1) continue;
      const had: Frame | null = to >= 0 ? out[to] : outside;
      if (had && had[0] <= x0 && had[1] <= y0 && had[2] >= x1 && had[3] >= y1) continue; // been there with as much
      const all: Frame = had ? [Math.min(had[0], x0), Math.min(had[1], y0), Math.max(had[2], x1), Math.max(had[3], y1)] : [x0, y0, x1, y1];
      if (to >= 0) out[to] = all;
      else outside = all;
      if (depth < DEEP) queue.push([to, all, i, depth + 1]);
    }
  }
  out[middles.length] = outside;
  return out;
}

/** The rooms of one home as the eye's camera sees them. */
export class Glimpses {
  private readonly openings: readonly Opening[];
  private readonly open: (door: string) => boolean;
  private readonly frames: (Frame | null)[] = [];
  private readonly middles: number[][];
  private readonly narrow = new THREE.Camera();
  private readonly crop = new THREE.Matrix4();
  private readonly clip = new THREE.Matrix4();
  /** From the rooms' own axes (u, height, d) to the world */
  private readonly place: THREE.Matrix4;
  private readonly eye = new THREE.Vector3();
  private from = -1;
  private u = 0;
  private d = 0;
  /** Which picture `frames` is of: -1 none yet since the eye stood here, -2 the one about to be taken */
  private of = -1;
  /** A mirror's picture this frame: where its camera stands behind the glass, and the rooms as they show in it */
  private readonly glass = new THREE.Vector3(Number.NaN, 0, 0);
  private readonly inGlass: (Frame | null)[] = [];
  private readonly bare: (Frame | null)[] = [];

  constructor(openings: readonly Opening[], seen: readonly (readonly number[])[], corner: THREE.Vector3, u: readonly number[], d: readonly number[], open: (door: string) => boolean) {
    this.openings = openings;
    this.open = open;
    this.middles = seen.map((s) => [s[0], s[2]]);
    this.place = new THREE.Matrix4().set(u[0], 0, d[0], corner.x, 0, 1, 0, corner.y, u[1], 0, d[1], corner.z, 0, 0, 0, 1);
  }

  /** Each frame: where the eye is in the world, along the rooms' axes, and in which of them (-1: outside). */
  stand(eye: THREE.Vector3, u: number, d: number, from: number): void {
    this.eye.copy(eye);
    this.u = u;
    this.d = d;
    this.from = from;
    this.of = -1;
    this.glass.x = Number.NaN;
  }

  /** Where `room` shows in the picture `camera` is about to take from where the eye stands; null: nowhere. */
  frame(room: number, camera: THREE.Camera): Frame | null {
    if (this.of === -1) this.look(camera, -2);
    return this.frames[room] ?? null;
  }

  /** The rooms as they show to the eye's own camera, for picture `n`. */
  private look(camera: THREE.Camera, n: number): void {
    this.of = n;
    this.clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(this.place);
    framesSeen(this.openings, this.middles, this.from, this.u, this.d, this.open, this.clip.elements, this.frames);
  }

  /** `camera` stands behind a mirror on the wall of `room`, its picture no wider than the glass: the next picture it takes is of what shows in there. Back comes whether anything out of doors does. */
  mirror(room: number, camera: THREE.Camera): boolean {
    const at = this.glass.setFromMatrixPosition(camera.matrixWorld).clone().applyMatrix4(this.crop.copy(this.place).invert());
    this.clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(this.place);
    framesSeen(this.openings, this.middles, room, at.x, at.z, this.open, this.clip.elements, this.inGlass);
    const out = this.middles.length;
    // Whether the street does goes by the openings' own edges: with what stands about them, a door just beside the glass drew all of it.
    return !!this.inGlass[out] && !!framesSeen(this.openings, this.middles, room, at.x, at.z, this.open, this.clip.elements, this.bare, 0)[out];
  }

  /** The camera to look up the cells of what stands in `room` with, in picture `n` (renderer.info.render.frame) that `camera` takes. */
  through(room: number, camera: THREE.Camera, n: number): THREE.Camera {
    const m = camera.matrixWorld.elements;
    const off = (p: THREE.Vector3) => Math.hypot(m[12] - p.x, m[13] - p.y, m[14] - p.z);
    const mirrored = off(this.glass) < 1e-3;
    if (!mirrored && off(this.eye) > SAME) return camera;
    if (!mirrored && this.of !== n) this.look(camera, n);
    const [x0, y0, x1, y1] = (mirrored ? this.inGlass : this.frames)[room] ?? [8, 8, 9, 9]; // nowhere in the picture
    const [w, h] = [2 / (x1 - x0), 2 / (y1 - y0)];
    this.crop.set(w, 0, 0, (-w * (x0 + x1)) / 2, 0, h, 0, (-h * (y0 + y1)) / 2, 0, 0, 1, 0, 0, 0, 0, 1);
    this.narrow.projectionMatrix.multiplyMatrices(this.crop, camera.projectionMatrix);
    this.narrow.matrixWorldInverse.copy(camera.matrixWorldInverse);
    return this.narrow;
  }
}
