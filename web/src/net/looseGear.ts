import * as THREE from 'three';
import { AERIAL, HEM, HOLSTER, LEG, PACK, POUCH, Sway, tailOf, tipOf, type Hangs } from './gearSway';

/**
 * Hair, hems and worn gear that go along with a moving figure with a little weight (net/gearSway.ts), on Medium and up: the
 * pack with its aerial, the pouches on the belt, the holster on the thigh, the woman's tail of hair, a coat's or a jumper's
 * hem, the ends of trouser legs. The vertex shader moves them, in the materials the figures have already (net/figureLook.ts, net/everyday.ts): not a
 * draw call, a bone or a shader more.
 *
 * Each point has its share in `cSway`, worked out once when a mesh comes in (`shareGear`, `shareClothes`): which spring,
 * how far along with it, how far off the body with it, and how far with the next one, on the end of it. Where a thing
 * touches what it is worn on, nothing leaves the surface: a pouch is fast at its rim and its front goes, so no gap opens.
 * And towards the body it goes a quarter of the way, a hem less: a pack can't go into a back. What of the trousers is under
 * a hem goes along with it, so it never comes through.
 */
const WHICH = { pack: 0, aerial: 1, tail: 2, tip: 3, pouches: 4, holster: 5 };
/** Clothes have their hem where the gear has its pack, and the trouser legs' ends in the last two places. */
const HEMS = WHICH.pack, LEGS = { L: 4, R: 5 };
const COUNT = 6;
/** The body's own middle, from which `off the body` counts (m, ahead of the model's origin), and a trouser leg's (m to a side). */
const MIDDLE = 0.04, LEG_AT = 0.19;

const swayVert = (aside: string, inward: number) => /* glsl */ `
attribute vec4 cSway;
uniform vec3 figSway[${COUNT}];
uniform vec3 figTie;
// Where what hangs loose is now (net/looseGear.ts), in the rest pose.
vec3 swayed(vec3 p) {
  if (cSway.y == 0.0) return p;
  int k = int(cSway.x * 255.0 + 0.5);
  vec3 by = figSway[k], off = normalize(vec3(p.x - ${aside}, 0.0, p.z - ${MIDDLE}));
  float o = dot(by, off);
  vec3 q = p + cSway.y * (by - off * o) + cSway.z * off * (o < 0.0 ? ${inward} * o : o);
  if (cSway.w > 0.0) q += cSway.w * figSway[k + 1];
  if (k == ${WHICH.tail}) q = figTie + normalize(q - figTie) * distance(p, figTie); // hair swings, it doesn't get longer
  return q;
}
`;
export const GEAR_VERT = swayVert('0.0', 0.25), CLOTHES_VERT = swayVert(`(k > 3 ? sign(p.x) * ${LEG_AT} : 0.0)`, 0.1);

export interface SwayNumbers {
  figSway: { value: THREE.Vector3[] };
  figTie: { value: THREE.Vector3 };
}
const numbers = new WeakMap<THREE.Material, SwayNumbers>(); // not in its userData: a copy of a material would get them as bare objects
/** A material's numbers for those two: all at rest until a figure moves them (`Loose`). */
export function swayOf(m: THREE.Material): SwayNumbers {
  let n = numbers.get(m);
  if (!n) numbers.set(m, (n = { figSway: { value: Array.from({ length: COUNT }, () => new THREE.Vector3()) }, figTie: { value: new THREE.Vector3(0, 9, 0) } }));
  return n;
}

const smooth = (a: number, b: number, v: number): number => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** A shape's shares: 4 bytes a point. */
class Shares {
  readonly all: Uint8Array;
  constructor(count: number) {
    this.all = new Uint8Array(count * 4);
  }
  set(i: number, which: number, along: number, out: number, end = 0): void {
    this.all.set([which, Math.round(along * 255), Math.round(out * 255), Math.round(end * 255)], i * 4);
  }
  put(geo: THREE.BufferGeometry): void {
    geo.setAttribute('cSway', new THREE.BufferAttribute(this.all, 4, true));
  }
}

/** A mesh's loose pieces: points that no triangle ties to the others, wherever its texture was cut. */
function pieces(geo: THREE.BufferGeometry): number[][] {
  const { position } = geo.attributes, index = geo.index!, n = position.count;
  const over = new Int32Array(n);
  for (let i = 0; i < n; i++) over[i] = i;
  const top = (i: number): number => {
    while (over[i] !== i) i = over[i] = over[over[i]];
    return i;
  };
  const same = new Map<string, number>();
  for (let i = 0; i < n; i++) {
    const at = `${Math.round(position.getX(i) * 5000)},${Math.round(position.getY(i) * 5000)},${Math.round(position.getZ(i) * 5000)}`;
    const first = same.get(at);
    if (first === undefined) same.set(at, i);
    else over[top(i)] = top(first);
  }
  for (let i = 0; i < index.count; i += 3) {
    const a = top(index.getX(i));
    over[top(index.getX(i + 1))] = a;
    over[top(index.getX(i + 2))] = a;
  }
  const all = new Map<number, number[]>();
  for (let i = 0; i < n; i++) {
    const t = top(i), of = all.get(t);
    if (of) of.push(i);
    else all.set(t, [i]);
  }
  return [...all.values()];
}

/** How far (m) each of these points is from the piece's open edge: where a pouch meets what it lies on. */
function fromRim(geo: THREE.BufferGeometry, piece: number[]): Map<number, number> {
  const { position } = geo.attributes, index = geo.index!, mine = new Set(piece);
  const key = (i: number): string => `${Math.round(position.getX(i) * 5000)},${Math.round(position.getY(i) * 5000)},${Math.round(position.getZ(i) * 5000)}`;
  const edges = new Map<string, { n: number; a: number; b: number }>();
  for (let i = 0; i < index.count; i += 3) {
    const c = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    if (!mine.has(c[0])) continue;
    for (let k = 0; k < 3; k++) {
      const a = c[k], b = c[(k + 1) % 3], [s, t] = [key(a), key(b)], name = s < t ? `${s}|${t}` : `${t}|${s}`, e = edges.get(name);
      if (e) e.n++;
      else edges.set(name, { n: 1, a, b });
    }
  }
  const rim = [...new Set([...edges.values()].filter((e) => e.n === 1).flatMap((e) => [e.a, e.b]))].map((i) => new THREE.Vector3().fromBufferAttribute(position, i));
  const p = new THREE.Vector3();
  return new Map(piece.map((i) => [i, rim.length ? Math.sqrt(rim.reduce((least, r) => Math.min(least, r.distanceToSquared(p.fromBufferAttribute(position, i))), 9)) : 0]));
}

/** The woman's tail of hair in combat gear: from under the helmet down (m). */
const HELMET_TAIL = { tie: [0, 1.65, -0.055], long: 0.2 };
/** And in everyday clothes, from its band at the back of the head; what of her hair is on this side of `behind` is the tail. */
const BAND_TAIL = { tie: [0, 1.7, -0.098], long: 0.33, behind: -0.072 };

/**
 * The combat gear's shares (the model of tools/player.py, which is one mesh). `joint`: a bone's name by its number. The
 * pieces are known by where they are, how big they are, what colour they have (net/swat.ts SLOTS) and the bone they go with.
 */
export function shareGear(geo: THREE.BufferGeometry, joint: string[]): void {
  const { position, uv1, skinIndex, skinWeight } = geo.attributes, shares = new Shares(position.count);
  const box = new THREE.Box3(), at = new THREE.Vector3(), mid = new THREE.Vector3(), size = new THREE.Vector3();
  const known = pieces(geo).map((piece) => {
    box.makeEmpty();
    const bones = new Map<string, number>();
    for (const i of piece) {
      box.expandByPoint(at.fromBufferAttribute(position, i));
      for (let c = 0; c < 4; c++) {
        const b = joint[skinIndex.getComponent(i, c)];
        bones.set(b, (bones.get(b) ?? 0) + skinWeight.getComponent(i, c));
      }
    }
    return { piece, slot: Math.floor(uv1.getX(piece[0]) * 16), bone: [...bones].sort((a, b) => b[1] - a[1])[0][0], low: box.min.y, high: box.max.y, mid: box.getCenter(mid).clone(), size: box.getSize(size).clone() };
  });
  const TORSO = /^(Torso|Chest|Abdomen)$/;
  const aerial = known.find((p) => p.slot === 1 && TORSO.test(p.bone) && p.high > 1.5 && p.mid.z < -0.1 && p.size.x < 0.05);
  const behind = known.filter((p) => p !== aerial && TORSO.test(p.bone) && p.mid.z < -0.085 && p.mid.y > 1.05 && p.mid.y < 1.48);
  const pack = behind.reduce<(typeof known)[number] | null>((most, p) => (!most || p.size.y > most.size.y ? p : most), null);
  if (pack) {
    // The pack: its front is fast to the plate behind it and slides on it, its back goes; more at its foot than at the straps.
    const hung = (i: number) => 1 - 0.55 * smooth(pack.low, pack.high, position.getY(i));
    for (const [i, rim] of fromRim(geo, pack.piece)) {
      const out = smooth(0.002, 0.045, rim);
      shares.set(i, WHICH.pack, hung(i) * (0.42 + 0.58 * out), hung(i) * out);
    }
    // What is on it goes with it: the pocket and the handle all of them, the small straps down its sides from where they leave the plate.
    for (const p of behind) {
      if (p === pack) continue;
      for (const i of p.piece) {
        const on = Math.abs(p.mid.x) < 0.03 ? 1 : 0.7 * smooth(0.148, 0.108, Math.abs(position.getX(i))), w = on * hung(i);
        shares.set(i, WHICH.pack, w, w);
      }
    }
    if (aerial) {
      for (const i of aerial.piece) {
        const u = (position.getY(i) - aerial.low) / aerial.size.y;
        shares.set(i, WHICH.pack, 0.5, 0.3, u ** 1.7);
      }
    }
  }
  /** A pouch: fast at its rim, its front goes, `slide` of it along at the rim. */
  const pouch = (p: (typeof known)[number], which: number, share = 1, slide = 0) => {
    const deep = Math.min(p.size.x, p.size.y, p.size.z, 0.04) * 0.9;
    for (const [i, d] of fromRim(geo, p.piece)) {
      const out = smooth(0, deep, d);
      shares.set(i, which, share * (slide + (1 - slide) * out), share * out);
    }
  };
  for (const p of known) {
    if (p.slot === 11 && p.low < 1.52) {
      for (const i of p.piece) {
        const u = Math.min(1, Math.max(0, (HELMET_TAIL.tie[1] - position.getY(i)) / HELMET_TAIL.long));
        shares.set(i, WHICH.tail, u, u, u * u);
      }
    } else if (p.slot !== 1) continue;
    else if (/^(Hips|Body)$/.test(p.bone) && p.size.x < 0.2 && p.size.y > 0.06) pouch(p, WHICH.pouches, 1, 0.3);
    else if (p.bone === 'UpperLegR' && p.size.y > 0.15 && p.size.x < 0.12) pouch(p, WHICH.holster, p.mid.x < -0.205 ? 1 : 0.3); // the holster, and the plate it is on
    else if (p !== aerial && TORSO.test(p.bone) && Math.abs(p.mid.x) > 0.14 && p.size.y < 0.16) pouch(p, WHICH.pack, 0.6); // the radio on one side, a pouch on the other
  }
  shares.put(geo);
}

/** From where to where (m over the ground) a coat's or a jumper's hem hangs free of the body under it, and how much of it goes along. */
const FREE = [{ from: 1.17, to: 0.9, much: 1 }, { from: 1.12, to: 0.93, much: 0.6 }];
/** And from where down a trouser leg does. */
const CALF = 0.4;

/** The everyday clothes' shares (`geo` as net/everyday.ts has it): the woman's tail, the hem of what they wear on top, the trouser legs' ends. `arm`: whether a bone is of an arm. */
export function shareClothes(geo: THREE.BufferGeometry, body: number, arm: (bone: number) => boolean): void {
  const { position, cWhat, skinIndex, skinWeight } = geo.attributes, shares = new Shares(position.count), { from, to, much } = FREE[body];
  for (let i = 0; i < position.count; i++) {
    const what = Math.round(cWhat.getX(i)), slot = what === 31 ? 31 : what % 16, layer = Math.round(cWhat.getY(i)), y = position.getY(i);
    if (slot === 1) {
      if (body === 1 && y < BAND_TAIL.tie[1] && position.getZ(i) < BAND_TAIL.behind) {
        const u = Math.min(1, (BAND_TAIL.tie[1] - y) / BAND_TAIL.long);
        shares.set(i, WHICH.tail, u, u, u * u);
      }
    } else if (slot === 2 || (slot === 31 && layer < 5) || (slot > 5 && slot < 12 && layer < 0)) {
      if (y > from) continue;
      let arms = 0;
      for (let c = 0; c < 4; c++) if (arm(skinIndex.getComponent(i, c))) arms += skinWeight.getComponent(i, c);
      const w = much * smooth(from, to, y) * (1 - Math.min(1, arms * 1.5));
      if (w > 0.004) shares.set(i, HEMS, w, w);
    } else if (slot === 3 && y > to - 0.03 && y < from) { // the trousers under it
      const w = much * smooth(from, to, y) * smooth(to - 0.03, to + 0.01, y);
      shares.set(i, HEMS, w, w);
    } else if (slot === 3 && y < CALF) {
      const w = smooth(CALF, 0.05, y);
      shares.set(i, position.getX(i) > 0 ? LEGS.L : LEGS.R, w, w);
    }
  }
  shares.put(geo);
}

/** Full up to the first distance from the camera (m), none from the second on. */
const SEEN = [9, 14];
/** One thing that hangs: its spring, the bone it goes with and where on it (m, in the rest pose). */
interface Hung {
  sway: Sway;
  to: THREE.Vector3;
  bone: number;
  at: THREE.Vector3;
}

const _m = new THREE.Matrix4();
const _at = new THREE.Vector3();
const _by = new THREE.Vector3();
const _off = new THREE.Vector3();

/** What hangs on one figure: moved on as it is drawn, by where its bones are then, whoever posed them. */
export class Loose {
  /** Whether it hangs free: not in the water, in a car's seat or on somebody who lies dead (net/swat.ts). */
  free = true;
  /** Whether they sit on something: then they sit on their hem too. */
  sits = false;
  /** The game's own time since it was last drawn (s): net/swat.ts adds to it, so a picture in a mirror moves nothing on. */
  passed = 0;
  private share = 1;
  private hem = 1;
  private readonly gear: Hung[];
  private readonly clothes: Hung[];
  private readonly chest: number;
  private readonly figure: THREE.SkinnedMesh;
  private readonly person: THREE.SkinnedMesh | null;

  constructor(figure: THREE.SkinnedMesh, person: THREE.SkinnedMesh | null, body: number) {
    this.figure = figure;
    this.person = person;
    const bone = (name: string) => figure.skeleton.bones.findIndex((b) => b.name === name);
    this.chest = bone('Chest');
    const list = (m: THREE.SkinnedMesh, all: [number, Hangs, string, number, number, number][]): Hung[] => {
      const { figSway } = swayOf(m.material as THREE.Material);
      return all.map(([which, how, name, x, y, z]) => ({ sway: new Sway(how), to: figSway.value[which], bone: bone(name), at: new THREE.Vector3(x, y, z) }));
    };
    const tail = (m: THREE.SkinnedMesh, { tie: [x, y, z], long }: { tie: number[]; long: number }): Hung[] => {
      swayOf(m.material as THREE.Material).figTie.value.set(x, y, z);
      return body === 1 ? list(m, [[WHICH.tail, tailOf(long), 'Chest', x, y - long * 0.6, z], [WHICH.tip, tipOf(long), 'Chest', x, y - long, z]]) : [];
    };
    this.gear = [
      ...tail(figure, HELMET_TAIL),
      ...list(figure, [[WHICH.pack, PACK, 'Chest', 0, 1.24, -0.15], [WHICH.aerial, AERIAL, 'Chest', 0.09, 1.5, -0.16], [WHICH.pouches, POUCH, 'Hips', 0, 0.97, -0.12], [WHICH.holster, HOLSTER, 'UpperLegR', -0.23, 0.78, 0.01]]),
    ];
    this.clothes = person ? [...tail(person, BAND_TAIL), ...list(person, [[HEMS, HEM, 'Hips', 0, 0.95, 0], [LEGS.L, LEG, 'LowerLegL', LEG_AT, 0.08, 0.02], [LEGS.R, LEG, 'LowerLegR', -LEG_AT, 0.08, 0.02]])] : [];
    for (const m of [figure, person]) {
      if (!m) continue;
      const others = m.onBeforeRender; // net/poseTurns.ts counts what is drawn
      m.onBeforeRender = (...all) => {
        others.apply(m, all);
        this.draw(all[2]);
      };
    }
  }

  private draw(camera: THREE.Camera): void {
    const worn = !!this.person?.visible, m = worn ? this.person! : this.figure, all = worn ? this.clothes : this.gear, { bones, boneInverses } = m.skeleton;
    const far = _at.setFromMatrixPosition(bones[this.chest].matrixWorld).distanceTo(_by.setFromMatrixPosition(camera.matrixWorld));
    if (far >= SEEN[1]) {
      for (const h of all) h.to.set(0, 0, 0); // for this camera; the time stays for another one, or is too long ago once they are near (gearSway.ts LOST)
      return;
    }
    const dt = this.passed;
    this.passed = 0;
    if (dt > 0) {
      const k = 1 - Math.exp(-dt * 7);
      this.share += ((this.free ? 1 : 0) - this.share) * k;
      this.hem += ((this.sits ? 0 : 1) - this.hem) * k;
    }
    const share = this.share < 0.01 ? 0 : this.share * (1 - smooth(SEEN[0], SEEN[1], far));
    const { [WHICH.tip]: tip, [HEMS]: hem } = swayOf(m.material as THREE.Material).figSway.value;
    let before: Hung | null = null;
    for (const h of all) {
      _m.multiplyMatrices(bones[h.bone].matrixWorld, boneInverses[h.bone]).multiply(m.bindMatrix);
      const { sway } = h;
      if (dt > 0) {
        _at.copy(h.at).applyMatrix4(_m);
        if (h.to === tip && before) _at.add(_off.set(before.sway.x, before.sway.y, before.sway.z)); // on the end of the one before
        sway.step(dt, _at.x, _at.y, _at.z);
      }
      // From the world to the pose the points stand in.
      const e = _m.elements, k = (share * sway.shows * (worn && h.to === hem ? this.hem : 1)) / Math.max(1e-6, e[0] * e[0] + e[1] * e[1] + e[2] * e[2]);
      const { x, y, z } = sway;
      h.to.set(k * (e[0] * x + e[1] * y + e[2] * z), k * (e[4] * x + e[5] * y + e[6] * z), k * (e[8] * x + e[9] * y + e[10] * z));
      before = h;
    }
  }
}
