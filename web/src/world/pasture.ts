import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { FIELDS } from '../../shared/flagFields.mjs';
import BOUNDS from '../../shared/bounds.json';
import FOOTBALL from '../../shared/football.json';
import HELI_DATA from '../../shared/heli.json';
import { PORTALS } from '../../shared/portals.mjs';
import { keptClear } from '../../shared/trail.mjs';
import { groundNoise } from './groundNoise';
import { GROUNDS, YARD } from './jumpPlace';
import { leafLight } from './leaves';
import { areaOf, CELL, clearRound, Kind, plan, STRIDE, type Area, type Ring } from './pasturePlan';
import { reflectionSkips } from './reflections';
import { snowCover } from './snowCover';
import type { GroundShadeUniforms } from './undergrowth';
import { WASH_GLSL, washUniforms } from './washShader';
import { TREAD_GLSL, treadUniforms } from './tread';
import { PLANT_YEAR_GLSL, plantUniforms, wind } from './wind';

/**
 * What stands on the meadows: rush in the damp hollows, the tussocks cattle graze round, dead dock, a mole's heaps, and
 * the long fringe along the fence. The blades of grass (world/grassTufts.ts) reach some 30 m; beyond them a meadow was a
 * bare green sheet to the horizon. Where each stands: world/pasturePlan.ts.
 *
 * Medium and up, not on phones: this module is only fetched there. Nothing to download, all opaque, no collision: people
 * and cattle walk through. Two instanced meshes per kind: the near model within some 16 m, a far one of a few triangles
 * beyond. A blade is never drawn much thinner than a pixel (as the cables, world/thinWires.ts), so far clumps don't
 * sparkle; and they grow out of the ground towards the edge of the reach, so none pops in. They take the ground's baked
 * light at their foot, as the undergrowth does (world/undergrowth.ts), sway, turn green in summer and sink under snow.
 */

const CAPACITY = [4000, 9000, 900, 1200];
const BLOCK = 64;
const NEAR = 16; // m
/** How big each kind is, m: its least height, and how much more the biggest has. */
const SIZE: [number, number][] = [[0.45, 0.35], [0.2, 0.24], [0.5, 0.42], [0.11, 0.1]];

/** A repeatable run of numbers from 0 to 1. */
function numbers(seed: number): () => number {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}

type RGB = readonly [number, number, number];
const mix = (a: RGB, b: RGB, k: number): RGB => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];

/**
 * A clump of blades 1 m high: each from a foot within `foot` m of the middle, leaning out by up to `lean` and bending on by
 * `droop`, `wide` m across at the foot. `bends`: pieces along a blade. `out` holds each corner's way from its blade's own
 * middle line, for the shader to widen it by.
 */
function clump(o: { blades: number; foot: number; lean: number; droop: number; wide: number; bends: number; seed: number; low: RGB; mid: RGB; tip: RGB; dead: RGB; deadShare: number }): THREE.BufferGeometry {
  const rand = numbers(o.seed);
  const position: number[] = [];
  const normal: number[] = [];
  const color: number[] = [];
  const out: number[] = [];
  for (let b = 0; b < o.blades; b++) {
    const a = (b / o.blades) * Math.PI * 2 * 5.236 + rand() * 0.8;
    const r = Math.sqrt(rand()) * o.foot;
    const lean = o.lean * (0.25 + 0.75 * rand());
    const long = 0.62 + 0.38 * rand();
    const [cx, cz] = [Math.cos(a), Math.sin(a)];
    const dead = rand() < o.deadShare;
    const turn = a + Math.PI / 2 + (rand() - 0.5) * 1.6; // which way its flat side runs
    const [wx, wz] = [Math.cos(turn), Math.sin(turn)];
    const at = (t: number): [number, number, number] => {
      const tilt = lean + o.droop * t * t;
      return [cx * (r + Math.sin(tilt) * long * t), Math.cos(Math.min(1.45, tilt)) * long * t, cz * (r + Math.sin(tilt) * long * t)];
    };
    const shade = 0.82 + 0.36 * rand();
    const tint = (t: number): RGB => {
      const c = dead ? mix(o.low, o.dead, Math.min(1, t * 3)) : t < 0.55 ? mix(o.low, o.mid, t / 0.55) : mix(o.mid, o.tip, (t - 0.55) / 0.45);
      return [c[0] * shade, c[1] * shade, c[2] * shade];
    };
    const corner = (t: number, side: number) => {
      const [x, y, z] = at(t);
      const w = (o.wide / 2) * side * (1 - t * 0.85);
      position.push(x + wx * w, y, z + wz * w);
      out.push(wx * w, 0, wz * w);
      const n = new THREE.Vector3(cx * 0.45, 0.9, cz * 0.45).normalize(); // lit as the ground it stands in, a little by its side
      normal.push(n.x, n.y, n.z);
      color.push(...tint(t));
    };
    for (let k = 0; k < o.bends; k++) {
      const [t0, t1] = [k / o.bends, (k + 1) / o.bends];
      corner(t0, -1);
      corner(t0, 1);
      corner(t1, k + 1 < o.bends ? 1 : 0.4);
      if (k + 1 < o.bends) {
        corner(t0, -1);
        corner(t1, 1);
        corner(t1, -1);
      }
    }
  }
  return finish(position, normal, color, out);
}

function finish(position: number[], normal: number[], color: number[], out: number[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  g.setAttribute('bladeOut', new THREE.Float32BufferAttribute(out, 3));
  return g;
}

/** Dead dock, 1 m high: two or three stiff stalks with the rusty seed crowded round their upper half. */
function dock(stalks: number, seeds: number, seed: number): THREE.BufferGeometry {
  const rand = numbers(seed);
  const position: number[] = [];
  const normal: number[] = [];
  const color: number[] = [];
  const out: number[] = [];
  const corner = (mid: [number, number, number], w: [number, number, number], c: RGB, a: number) => {
    position.push(mid[0] + w[0], mid[1] + w[1], mid[2] + w[2]);
    out.push(...w);
    normal.push(Math.cos(a) * 0.7, 0.7, Math.sin(a) * 0.7);
    color.push(...c);
  };
  const STALK: RGB = [0.085, 0.042, 0.022];
  for (let k = 0; k < stalks; k++) {
    const a = rand() * Math.PI * 2;
    const lean = 0.08 + rand() * 0.22;
    const high = k ? 0.6 + rand() * 0.3 : 1;
    const at = (t: number): [number, number, number] => [Math.cos(a) * (0.03 + Math.sin(lean) * high * t), high * t, Math.sin(a) * (0.03 + Math.sin(lean) * high * t)];
    for (const q of [0.3, 1.87]) { // the stalk: two flat strips crossed
      const w = (s: number): [number, number, number] => [Math.cos(q) * 0.006 * s, 0, Math.sin(q) * 0.006 * s];
      corner(at(0), w(-1), STALK, a);
      corner(at(0), w(1), STALK, a);
      corner(at(1), w(0.3), STALK, a);
    }
    for (let n = 0; n < seeds; n++) {
      const t = 0.45 + 0.55 * ((n + rand()) / seeds);
      const m = at(t);
      const q = n * 2.4 + rand();
      const big = (seeds > 6 ? 0.05 : 0.085) * (1.15 - t * 0.55) * (0.7 + 0.6 * rand());
      const c = mix([0.105, 0.05, 0.026], [0.055, 0.028, 0.017], rand());
      const o: [number, number, number] = [Math.cos(q) * big * 0.55, 0, Math.sin(q) * big * 0.55];
      const mid: [number, number, number] = [m[0], m[1], m[2]];
      corner(mid, [-o[0] * 0.7, -big * 0.8, -o[2] * 0.7], c, q);
      corner(mid, [o[0], big * 0.2, o[2]], c, q);
      corner(mid, [o[0] * 0.1, big * 1.1, o[2] * 0.1], c, q);
    }
  }
  return finish(position, normal, color, out);
}

/** A molehill: a heap of crumbs 1 m across and 1 m high (squashed by its size), its foot a little under the grass. */
function heap(round: number, up: number, seed: number): THREE.BufferGeometry {
  const rand = numbers(seed);
  const rows: THREE.Vector3[][] = [];
  const tone: number[][] = [];
  for (let j = 0; j <= up; j++) {
    const t = j / up; // 0 at the foot, 1 at the top
    rows.push([]);
    tone.push([]);
    for (let i = 0; i < round; i++) {
      const a = (i / round) * Math.PI * 2;
      const lump = 1 + (rand() - 0.5) * (j === up ? 0 : 0.34);
      const r = 0.5 * Math.pow(1 - t, 0.62) * lump;
      rows[j].push(new THREE.Vector3(Math.cos(a) * r, -0.12 + (Math.sin(t * Math.PI * 0.5) * 1.12) * (1 + (rand() - 0.5) * 0.16), Math.sin(a) * r));
      tone[j].push(0.72 + rand() * 0.56);
    }
  }
  const position: number[] = [];
  const color: number[] = [];
  const push = (j: number, i: number) => {
    const v = rows[j][i % round];
    const k = tone[j][i % round] * (j ? 1 : 0.7);
    position.push(v.x, v.y, v.z);
    color.push(0.036 * k, 0.027 * k, 0.02 * k);
  };
  for (let j = 0; j < up; j++) {
    for (let i = 0; i < round; i++) {
      push(j, i); push(j + 1, i); push(j, i + 1);
      if (j + 1 < up) { push(j, i + 1); push(j + 1, i); push(j + 1, i + 1); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  g.computeVertexNormals(); // a facet a crumb
  g.setAttribute('bladeOut', new THREE.Float32BufferAttribute(new Float32Array(position.length), 3));
  return g;
}

/** Near and far shapes per kind. */
function shapes(): [THREE.BufferGeometry, THREE.BufferGeometry][] {
  const rush = { foot: 0.15, lean: 0.55, droop: 0.1, low: [0.03, 0.04, 0.014] as RGB, mid: [0.055, 0.08, 0.033] as RGB, tip: [0.13, 0.1, 0.05] as RGB, dead: [0.16, 0.125, 0.072] as RGB, deadShare: 0.36 };
  const tuft = { foot: 0.3, lean: 0.75, droop: 0.85, low: [0.036, 0.05, 0.017] as RGB, mid: [0.088, 0.115, 0.033] as RGB, tip: [0.14, 0.14, 0.055] as RGB, dead: [0.185, 0.155, 0.08] as RGB, deadShare: 0.45 };
  return [
    [clump({ ...rush, blades: 84, wide: 0.0085, bends: 2, seed: 311 }), clump({ ...rush, blades: 30, wide: 0.016, bends: 1, seed: 733 })],
    [clump({ ...tuft, blades: 80, wide: 0.021, bends: 2, seed: 977 }), clump({ ...tuft, blades: 22, wide: 0.05, bends: 1, seed: 521 })],
    [mergeGeometries([dock(3, 15, 191)]), dock(2, 4, 877)],
    [heap(13, 4, 4421), heap(7, 2, 1777)],
  ];
}

/** A piece of the data the meadows come from (the ring round the house, the village). */
export interface MeadowGround {
  grass?: { meadows?: { p: Ring[] }[]; lawns?: { p: Ring[] }[] };
  prisms?: { m: string; p: unknown; y0: number; y1: number }[];
  dips?: { rim: [number, number][] }[];
}

/** The meadows' plants for these pieces, off the landing pads, the portals and where a flag game's teams start. */
export function growPasture(pieces: MeadowGround[], height: (x: number, z: number) => number, shade: GroundShadeUniforms): Pasture {
  const made = new Pasture(height, shade);
  for (const p of pieces) made.add(p);
  for (const p of PORTALS) {
    made.keepClear(p.x, p.z, 4);
    if (p.car) made.keepClear(p.car[0], p.car[1], 3.5);
  }
  made.keepOff([FOOTBALL.plot as Ring], 1);
  made.keepOff([GROUNDS as Ring], 1); // the jumping course's ring is mown
  made.keepOff([YARD as Ring], 0.3); // and by its horses' bays it is trodden
  for (const p of HELI_DATA.pads) made.keepClear(p.x, p.z, 9);
  for (const [x, z, r] of keptClear()) made.keepClear(x, z, r); // the track in the woods, where it runs out over the meadow
  for (const f of Object.values(FIELDS)) {
    for (const b of Object.values(f.bases)) {
      made.keepClear(b.stand[0], b.stand[1], 4);
      for (const s of b.spawns) made.keepClear(s[0], s[1], 1.2);
    }
  }
  return made;
}

const GREEN = new THREE.Color(0.86, 1.02, 0.92);
const STRAW = new THREE.Color(1.22, 1.08, 0.86);

export class Pasture {
  readonly group = new THREE.Group();
  private meadows: Area[] = [];
  /** What nothing stands on, by squares of BLOCK m. */
  private clear = new Map<string, Area[]>();
  /** All the ground of the map: its grass is what nothing covers. */
  private open = [areaOf([BOUNDS.map as Ring])];
  private squares = new Map<string, Float32Array>();
  private slots: { near: THREE.InstancedMesh; far: THREE.InstancedMesh; n: number; f: number }[] = [];
  private last = new THREE.Vector3(Infinity, 0, 0);
  private reach = { value: 110 };
  private pixel = { value: 0.002 };
  private share = 1;
  private noise: (u: number, v: number) => number;

  /** `height(x, z)`: the ground. `shade`: the ground's baked light. */
  constructor(private height: (x: number, z: number) => number, shade: GroundShadeUniforms) {
    this.group.name = 'pasture';
    const tile = groundNoise().image as { data: Uint8Array; width: number };
    this.noise = (u, v) => {
      const n = tile.width;
      const [x, y] = [u * n - 0.5, v * n - 0.5];
      const [i, j] = [Math.floor(x), Math.floor(y)];
      const [fx, fy] = [x - i, y - j];
      const at = (a: number, b: number) => tile.data[(((b % n) + n) % n) * n + (((a % n) + n) % n)] / 255;
      return (at(i, j) * (1 - fx) + at(i + 1, j) * fx) * (1 - fy) + (at(i, j + 1) * (1 - fx) + at(i + 1, j + 1) * fx) * fy;
    };
    const blade = plantMaterial(shade, false, this.reach, this.pixel);
    const soil = plantMaterial(shade, true, this.reach, this.pixel);
    const size = new THREE.Vector2();
    blade.onBeforeRender = (renderer, _scene, camera) => {
      const target = renderer.getRenderTarget();
      this.pixel.value = 2 / (camera.projectionMatrix.elements[5] * Math.max(1, target ? target.height : renderer.getDrawingBufferSize(size).y));
    };
    shapes().forEach((pair, kind) => {
      const [near, far] = pair.map((g, lod) => {
        const mesh = new THREE.InstancedMesh(g, kind === Kind.Mole ? soil : blade, lod ? CAPACITY[kind] : 400);
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        mesh.setColorAt(0, new THREE.Color(1, 1, 1));
        mesh.instanceColor!.setUsage(THREE.DynamicDrawUsage);
        mesh.count = 0;
        mesh.visible = false;
        mesh.frustumCulled = false; // the copies spread round the eye
        mesh.raycast = () => {};
        mesh.userData.ignoreRay = true;
        mesh.name = `pasture ${['rush', 'tussock', 'dock', 'mole'][kind]} ${lod ? 'far' : 'near'}`;
        this.group.add(mesh);
        return mesh;
      });
      this.slots.push({ near, far, n: 0, f: 0 });
    });
    reflectionSkips.objects.add(this.group);
  }

  /** A piece of the data: its meadows, and what covers the ground on them (roads, paving, water, buildings), where nothing stands. */
  add(piece: MeadowGround): void {
    this.meadows.push(...(piece.grass?.meadows ?? []).filter((m) => m.p[0]?.length > 2).map((m) => areaOf(m.p)));
    for (const p of piece.prisms ?? []) this.keepOff(p.p as Ring[], clearRound(p));
    for (const l of piece.grass?.lawns ?? []) this.keepOff(l.p, 1.5);
    for (const d of piece.dips ?? []) this.keepOff([d.rim], 0.7);
    this.again();
  }

  /** Nothing within `margin` m of this area. Kept by squares of 64 m: a village has thousands. */
  keepOff(rings: Ring[], margin: number): void {
    if (!(rings[0]?.length > 2)) return;
    const a = areaOf(rings, margin);
    for (let i = Math.floor((a.box[0] - margin) / BLOCK); i <= Math.floor((a.box[2] + margin) / BLOCK); i++) {
      for (let j = Math.floor((a.box[1] - margin) / BLOCK); j <= Math.floor((a.box[3] + margin) / BLOCK); j++) {
        const list = this.clear.get(`${i},${j}`);
        if (list) list.push(a);
        else this.clear.set(`${i},${j}`, [a]);
      }
    }
  }

  /** Keep the ground free within `r` m of (x, z): a landing pad, a portal, a flag's stand. */
  keepClear(x: number, z: number, r: number): void {
    this.keepOff([Array.from({ length: 12 }, (_, k) => [x + Math.cos((k / 6) * Math.PI) * r, z + Math.sin((k / 6) * Math.PI) * r])], 0.7);
    this.again();
  }

  private again(): void {
    this.squares.clear();
    this.last.set(Infinity, 0, 0);
  }

  setQuality(quality: string, phone: boolean): void {
    this.group.visible = quality !== 'low' && !phone;
    this.reach.value = quality === 'medium' ? 70 : quality === 'high' ? 110 : 150;
    this.share = quality === 'medium' ? 0.6 : 1;
    this.last.set(Infinity, 0, 0);
  }

  /** Gather what stands round the eye again once it has moved a few metres. */
  update(eye: THREE.Vector3): void {
    if (!this.group.visible) return;
    if (Math.hypot(eye.x - this.last.x, eye.z - this.last.z) < 4 && Math.abs(eye.y - this.last.y) < 6) return;
    this.last.copy(eye);
    for (const s of this.slots) s.n = s.f = 0;
    const reach = this.reach.value;
    if (eye.y - this.height(eye.x, eye.z) < reach) {
      const [ci, cj, r] = [Math.floor(eye.x / CELL), Math.floor(eye.z / CELL), Math.ceil(reach / CELL)];
      for (let i = ci - r; i <= ci + r; i++) {
        for (let j = cj - r; j <= cj + r; j++) {
          const list = this.square(i, j);
          for (let k = 0; k < list.length; k += STRIDE) {
            if (list[k + 6] > this.share) continue;
            const d = Math.hypot(list[k] - eye.x, list[k + 1] - eye.z);
            if (d < reach) this.stand(list, k, d < NEAR);
          }
        }
      }
    }
    for (const s of this.slots) {
      for (const [mesh, count] of [[s.near, s.n], [s.far, s.f]] as const) {
        mesh.count = count;
        mesh.visible = count > 0;
        if (!count) continue;
        for (const [a, n] of [[mesh.instanceMatrix, 16], [mesh.instanceColor!, 3]] as const) {
          a.clearUpdateRanges();
          a.addUpdateRange(0, count * n);
          a.needsUpdate = true;
        }
      }
    }
  }

  private square(i: number, j: number): Float32Array {
    const key = `${i},${j}`;
    let list = this.squares.get(key);
    if (!list) this.squares.set(key, (list = this.lay(i, j)));
    return list;
  }

  private lay(i: number, j: number): Float32Array {
    const near = new Set<Area>();
    for (const x of [i * CELL, (i + 1) * CELL]) {
      for (const z of [j * CELL, (j + 1) * CELL]) for (const a of this.clear.get(`${Math.floor(x / BLOCK)},${Math.floor(z / BLOCK)}`) ?? []) near.add(a);
    }
    return plan(i, j, this.meadows, [...near], this.noise, this.open);
  }

  private static readonly at = new THREE.Vector3();
  private static readonly scale = new THREE.Vector3();
  private static readonly q = new THREE.Quaternion();
  private static readonly m = new THREE.Matrix4();
  private static readonly c = new THREE.Color();
  private static readonly up = new THREE.Vector3(0, 1, 0);

  /** One plant into its mesh. */
  private stand(list: Float32Array, k: number, close: boolean): void {
    const { at, scale, q, m, c, up } = Pasture;
    const kind = list[k + 2];
    const s = this.slots[kind];
    const near = close && s.n < s.near.instanceMatrix.count;
    if (!near && s.f >= s.far.instanceMatrix.count) return;
    const [x, z, size, tone] = [list[k], list[k + 1], list[k + 3], list[k + 5]];
    const high = SIZE[kind][0] + SIZE[kind][1] * size;
    if (kind === Kind.Mole) scale.set(0.34 + 0.34 * size, high, 0.34 + 0.3 * tone);
    else if (kind === Kind.Tussock) scale.set(high * 1.15 + 0.08, high, high * 1.15 + 0.08);
    else scale.set(high * (0.85 + 0.35 * tone), high, high * (0.85 + 0.35 * tone));
    at.set(x, this.height(x, z), z);
    m.compose(at, q.setFromAxisAngle(up, list[k + 4]), scale);
    if (kind === Kind.Mole) c.setRGB(1.5 - 0.55 * tone, 1.45 - 0.5 * tone, 1.35 - 0.4 * tone); // an old heap dries paler
    else if (kind === Kind.Dock) c.setScalar(0.8 + 0.5 * tone);
    else c.copy(GREEN).lerp(STRAW, tone).multiplyScalar(0.85 + 0.3 * size);
    const mesh = near ? s.near : s.far;
    const n = near ? s.n++ : s.f++;
    mesh.setMatrixAt(n, m);
    mesh.setColorAt(n, c);
  }
}

/**
 * What the meadows' plants are drawn with, and the stubble and young grain on the fields (world/fieldPlants.ts): one shader
 * for all. `reach`: m to where they grow out of the ground; `pixel`: a pixel's width at 1 m. `dead`: straw, that never turns green.
 */
export function plantMaterial(shade: GroundShadeUniforms, soil: boolean, reach: { value: number }, pixel: { value: number }, dead = false): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: soil ? THREE.FrontSide : THREE.DoubleSide });
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      paReach: reach, paPixel: pixel, paSnow: snowCover, windTime: wind.time, windStrength: wind.strength, windDir: wind.dir, windSpeed: wind.speed,
      paShade: shade.groundShade, paShadeAll: shade.groundShadeAll, paArea: shade.groundArea, paAreaAll: shade.groundAreaAll,
      paDusk: shade.groundContact, paDuskAll: shade.groundContactAll, paDuskK: shade.groundDuskK, paDuskKAll: shade.groundDuskKAll,
    });
    if (!soil) {
      Object.assign(shader.uniforms, washUniforms, treadUniforms);
      plantUniforms(shader.uniforms);
      if (dead) shader.uniforms.plantYear = { value: new THREE.Vector4(1, 1, 1, 1) };
    }
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        ${soil ? '' : `${PLANT_YEAR_GLSL}\n${WASH_GLSL}\n${TREAD_GLSL}\nattribute vec3 bladeOut;`}
        uniform float paReach;
        uniform float paPixel;
        uniform float paSnow;
        uniform float windTime;
        uniform float windStrength;
        uniform vec2 windDir;
        uniform float windSpeed;
        uniform sampler2D paShade;
        uniform sampler2D paShadeAll;
        uniform vec3 paArea;
        uniform vec3 paAreaAll;
        uniform sampler2D paDusk;
        uniform sampler2D paDuskAll;
        uniform float paDuskK;
        uniform float paDuskKAll;
        varying vec2 vPaLight;`)
      .replace('#include <color_vertex>', `#include <color_vertex>\n${soil ? '' : 'vColor.rgb = plantGreen(vColor.rgb, 1.0 - plantYear.w);'}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec3 paRoot = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        float paFar = distance(cameraPosition, paRoot);
        ${soil ? '' : `// Never much thinner than a pixel: wider with distance, round the blade's own middle.
        float paThick = length(bladeOut) * length(instanceMatrix[0].xyz);
        transformed += bladeOut * (clamp(0.4 * paPixel * paFar / max(paThick, 1e-4), 1.0, 5.0) - 1.0);`}
        // Grown in towards the edge of the reach, and under the snow.
        transformed *= smoothstep(paReach, paReach * 0.75, paFar);
        ${soil ? 'transformed.y -= (transformed.y + 0.03) * paSnow;' : `// It lies a hand deep round a clump's foot: what hangs low is under it, white is caught between the blades, the tips stay bare.
        float paTall = length(instanceMatrix[1].xyz);
        transformed.y -= paSnow * (0.15 * transformed.y + 0.09 / paTall);
        vColor.rgb = mix(vColor.rgb, vec3(0.76, 0.79, 0.84), paSnow * (0.2 + 0.75 * smoothstep(0.13, 0.0, transformed.y * paTall)));`}
        ${soil ? '' : `transformed.xz += windDir * sin(windTime * 1.9 + paRoot.x * 0.5 + paRoot.z * 0.35 + position.x * 3.0) * 0.07 * position.y * position.y * windStrength * windSpeed;
        transformed.xz += washAt(paRoot.xz).xy * 0.4 * position.y;
        treadPlant((modelMatrix * instanceMatrix * vec4(transformed.x * 0.7, 0.0, transformed.z * 0.7, 1.0)).xz, instanceMatrix, 0.95, 0.7, transformed); // who goes through (world/tread.ts)`}
        {
          // The ground's light at the foot (sun, sky), as world/groundShade.ts gives the grass round it.
          vec2 uvFine = (paRoot.xz - paArea.xy) / paArea.z * 0.5 + 0.5;
          vec2 uvAll = (paRoot.xz - paAreaAll.xy) / paAreaAll.z * 0.5 + 0.5;
          vec2 edgeFine = abs(uvFine - 0.5);
          vec2 edgeAll = abs(uvAll - 0.5);
          float fine = smoothstep(0.5, 0.46, max(edgeFine.x, edgeFine.y));
          vec4 gs = vec4(1.0, 1.0, 0.5, 0.5);
          if (fine < 1.0 && max(edgeAll.x, edgeAll.y) < 0.5) {
            gs = textureLod(paShadeAll, uvAll, 0.0);
            if (paDuskKAll > 0.0) gs.r = mix(gs.r, textureLod(paDuskAll, uvAll, 0.0).g, paDuskKAll);
          }
          if (fine > 0.0) {
            vec4 gsHere = textureLod(paShade, uvFine, 0.0);
            if (paDuskK > 0.0) gsHere.r = mix(gsHere.r, textureLod(paDusk, uvFine, 0.0).g, paDuskK);
            gs = mix(gs, gsHere, fine);
          }
          vPaLight = gs.rg;
        }`);
    shader.fragmentShader = leafLight(shader.fragmentShader, soil ? 0 : 0.5)
      .replace('#include <normal_fragment_begin>', soil ? '#include <normal_fragment_begin>' : '#include <normal_fragment_begin>\n#ifdef DOUBLE_SIDED\nnormal *= faceDirection;\n#endif')
      .replace('#include <common>', '#include <common>\nvarying vec2 vPaLight;')
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        reflectedLight.directDiffuse *= vPaLight.x;
        reflectedLight.indirectDiffuse *= vPaLight.y;`);
  };
  mat.customProgramCacheKey = () => `pasture|${soil}`;
  return mat;
}
