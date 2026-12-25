import * as THREE from 'three';
import { Plant, type FrontPlant } from './frontGardens';

/**
 * The raised bed along the church's nave, before which everybody lands: a dense band of tall grass, a few low grey-green
 * cushions, and hydrangeas by the transept. The model has them as folded spikes and balls (tools/school.py), which Low and
 * phones keep; on Medium and up the gardens' own plants stand there (world/frontPlants.ts), blade by blade, that move in the
 * wind, take the snow and go with the seasons.
 */

/** The church's own frame (tools/church.py): x along its axis to the choir, y to the north. The bed's sides in it, and its earth over the ground. */
const AT = [521.51, -744.15], TURN = 2.525;
const [COS, SIN] = [Math.cos(TURN), Math.sin(TURN)];
const WEST = -15.82, EAST = -0.08, WALL = -6.42, NAVE = -5.44;
const EARTH = 0.36;
const MIDDLE = (WALL + NAVE) / 2;
/** Metres round it: a blade or a head of the model's own plants leans this far out over the wall. */
const LEAN = 0.7;
/** The colours the model's plants have, and nothing else in the bed (its signs, its poles and flags, its earth). */
const FOLDED = ['#6f5c3c', '#b39457', '#cfb67e', '#a98c55', '#c4a86c', '#7f8b74', '#6f7c66', '#8a5a3c', '#7a4b33', '#966a48'];

/** In the church's frame, from the game's x and z. */
export const inChurch = (x: number, z: number): [number, number] => {
  const [a, b] = [x - AT[0], z - AT[1]];
  return [a * COS - b * SIN, -a * SIN - b * COS];
};

/** What grows in it, on ground of height `groundAt`. */
export function churchBed(groundAt: (x: number, z: number) => number): FrontPlant[] {
  let s = 4211;
  const rand = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const out: FrontPlant[] = [];
  const put = (kind: Plant, u: number, v: number, h: number, w: number, tone: number) => {
    const x = AT[0] + u * COS - v * SIN, z = AT[1] - u * SIN - v * COS;
    out.push({ kind, x, z, y: groundAt(x, z) + EARTH, h, w, turn: 6.2832 * rand(), tone });
  };
  // Two rows, one between the gaps of the other: from the square one band, no two tufts as tall.
  for (let u = WEST + 0.35, k = 0; u < -6.3; u += 0.31, k++) put(Plant.Grass, u, MIDDLE + (k % 2 ? 0.22 : -0.2) + 0.08 * (rand() - 0.5), 0.98 + 0.34 * rand(), 0.95 + 0.25 * rand(), 0.55 * rand());
  for (let u = -5.95, k = 0; u < -3.5; u += 0.42, k++) put(Plant.Mound, u, MIDDLE + (k % 2 ? 0.2 : -0.2), 0.42 + 0.12 * rand(), 0.6 + 0.12 * rand(), 0.6 + 0.35 * rand());
  for (let u = -3.0, k = 0; u < EAST - 0.3; u += 0.66, k++) put(Plant.Hydrangea, u, MIDDLE + (k % 2 ? 0.14 : -0.12), 0.88 + 0.2 * rand(), 1.0 + 0.16 * rand(), rand());
  return out;
}

/**
 * The model's own plants in that bed, to show or to leave out: a second list of `root`'s triangles without them, on the same
 * corners. Null where the model has none.
 */
export function foldedPlants(root: THREE.Object3D): { visible: boolean } | null {
  const mesh = root.getObjectByName('school_fittings') as THREE.Mesh | undefined;
  const whole = mesh?.geometry.index, color = mesh?.geometry.getAttribute('color'), position = mesh?.geometry.getAttribute('position');
  if (!mesh || !whole || !color || !position) return null;
  const folded = FOLDED.map((c) => new THREE.Color(c));
  const own = (i: number) => folded.some((c) => Math.abs(c.r - color.getX(i)) + Math.abs(c.g - color.getY(i)) + Math.abs(c.b - color.getZ(i)) < 0.006);
  mesh.updateWorldMatrix(true, false);
  const p = new THREE.Vector3();
  const there = new Uint8Array(position.count); // 1 elsewhere, 2 one of those plants
  const theirs = (i: number) => {
    if (!there[i]) {
      const [u, v] = inChurch(p.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld).x, p.z);
      there[i] = u > WEST - LEAN && u < EAST + LEAN && v > WALL - LEAN && v < NAVE + LEAN && own(i) ? 2 : 1;
    }
    return there[i] === 2;
  };
  const rest: number[] = [];
  for (let t = 0; t < whole.count; t += 3) {
    const [a, b, c] = [whole.getX(t), whole.getX(t + 1), whole.getX(t + 2)];
    if (!(theirs(a) && theirs(b) && theirs(c))) rest.push(a, b, c);
  }
  if (rest.length === whole.count) return null;
  const without = new THREE.BufferAttribute(whole.array instanceof Uint32Array ? new Uint32Array(rest) : new Uint16Array(rest), 1);
  return {
    get visible() { return mesh.geometry.index === whole; },
    set visible(on: boolean) { mesh.geometry.setIndex(on ? whole : without); },
  };
}
