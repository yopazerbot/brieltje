import * as THREE from 'three';
import { poleId, type Fence, type Size } from '../../shared/jumping.mjs';
import { ARCH, BALE, BALES, BAYS, COURSE, HUT, PADS, place, RAIL, RUNS, STAND, TROUGH, WING } from './jumpPlace';
import { snowy } from './snowCover';

/**
 * The jumping course as you see it: the white rail with its way in, the fences with their wings, flags and flowers, the
 * bays of its own horses, the judges' hut and the bales of straw. All our own, made here in code, no letters or numbers anywhere: each number has two
 * colours and a picture of the village on its wings (a hen, a heart, a fir, the sun, a horseshoe, the church, the
 * brook, a leaf, a cow's coat, the flag's three colours); a red flag on the right, a white one on the left.
 *
 * Two meshes, both in the material the gardens' things have (a colour per corner, snow lies on it): what stands, and what
 * moves: the poles, planks and the wall's top, each of whose corners are written again only while it rocks, falls or is
 * put back up. Two small ones of plain colour: the glow on the pole you are coming to, and the arrow over your next fence.
 * Fetched when you come near (world/jumping.ts). `plain` (Low and phones): fewer corners, no blossoms, no boards.
 */

type RGB = [number, number, number];
const rgb = (hex: string): RGB => {
  const c = new THREE.Color(hex);
  return [c.r, c.g, c.b];
};
const WHITE = '#ece9e1', DARK = '#3b3a37', WOOD = '#9a7650', STEEL = '#5d6163';
/** Leaves: the dark ones inside first. */
const GREENS = ['#33552b', '#3f6a34', '#4f7c3b', '#5f8c45', '#7a9c52'];

/** A repeatable run of numbers from 0 to 1. */
function numbers(seed: number): () => number {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}

/** Boxes, rods and flat shapes gathered into one mesh's numbers, each where `m` has it. */
class Build {
  readonly pos: number[] = [];
  readonly nor: number[] = [];
  readonly col: number[] = [];
  readonly m = new THREE.Matrix4();
  private readonly base = new THREE.Matrix4();
  private readonly rand = numbers(77);
  /** m over the ground up to which it is darker (mud, damp); 0: none */
  mud = 0;

  /** From here on in this frame: at (x, y, z), its own x axis turned by `yaw`. */
  at(x: number, y: number, z: number, yaw: number): this {
    this.base.makeRotationY(yaw).setPosition(x, y, z);
    this.m.copy(this.base);
    return this;
  }
  /** Within that frame: moved by (x, y, z), then turned about y, z and x. */
  on(x: number, y: number, z: number, ry = 0, rz = 0, rx = 0): this {
    this.m.copy(this.base).multiply(_m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz, 'YZX')), ONE));
    return this;
  }

  /** One corner. */
  put(x: number, y: number, z: number, nx: number, ny: number, nz: number, c: RGB, k = 1): void {
    const e = this.m.elements, wy = e[1] * x + e[5] * y + e[9] * z + e[13];
    this.pos.push(e[0] * x + e[4] * y + e[8] * z + e[12], wy, e[2] * x + e[6] * y + e[10] * z + e[14]);
    this.nor.push(e[0] * nx + e[4] * ny + e[8] * nz, e[1] * nx + e[5] * ny + e[9] * nz, e[2] * nx + e[6] * ny + e[10] * nz);
    if (this.mud) k *= 0.72 + 0.28 * Math.min(1, Math.max(0, (wy - this.base.elements[13]) / this.mud));
    this.col.push(Math.min(255, c[0] * k * 255), Math.min(255, c[1] * k * 255), Math.min(255, c[2] * k * 255));
  }
  tri(a: number[], b: number[], c: number[], n: number[], color: RGB, k = 1): void {
    for (const p of [a, b, c]) this.put(p[0], p[1], p[2], n[0], n[1], n[2], color, k);
  }
  quad(a: number[], b: number[], c: number[], d: number[], n: number[], color: RGB, k = 1): void {
    this.tri(a, b, c, n, color, k);
    this.tri(a, c, d, n, color, k);
  }

  /** A box w x h x d, its foot in the middle at the frame's own point (`mid`: its middle). */
  box(w: number, h: number, d: number, color: string | RGB, mid = false): this {
    const c = typeof color === 'string' ? rgb(color) : color, k = 0.95 + 0.08 * this.rand();
    const [x, z, lo, hi] = [w / 2, d / 2, mid ? -h / 2 : 0, mid ? h / 2 : h];
    this.quad([-x, lo, z], [x, lo, z], [x, hi, z], [-x, hi, z], [0, 0, 1], c, k);
    this.quad([x, lo, -z], [-x, lo, -z], [-x, hi, -z], [x, hi, -z], [0, 0, -1], c, k);
    this.quad([x, lo, z], [x, lo, -z], [x, hi, -z], [x, hi, z], [1, 0, 0], c, k);
    this.quad([-x, lo, -z], [-x, lo, z], [-x, hi, z], [-x, hi, -z], [-1, 0, 0], c, k);
    this.quad([-x, hi, z], [x, hi, z], [x, hi, -z], [-x, hi, -z], [0, 1, 0], c, k);
    this.quad([-x, lo, -z], [x, lo, -z], [x, lo, z], [-x, lo, z], [0, -1, 0], c, k * 0.8);
    return this;
  }

  /** A round rod along x, `len` long, its middle at the frame's point, in bands of these colours. `arc`: only its upper half, on a flat foot. */
  rod(r: number, len: number, sides: number, bands: string[], arc = false): this {
    const cs = bands.map(rgb), n = cs.length;
    const ring = Array.from({ length: sides + 1 }, (_, i) => {
      const a = arc ? (i / sides) * Math.PI : (i / sides) * Math.PI * 2;
      return [Math.sin(a - (arc ? Math.PI / 2 : 0)), Math.cos(a - (arc ? Math.PI / 2 : 0))]; // y up is cos
    });
    cs.forEach((c, b) => {
      const [x0, x1] = [-len / 2 + (len * b) / n, -len / 2 + (len * (b + 1)) / n];
      for (let i = 0; i < sides; i++) {
        const [z0, y0] = ring[i], [z1, y1] = ring[i + 1];
        for (const [x, y, z] of [[x0, y0, z0], [x0, y1, z1], [x1, y1, z1], [x0, y0, z0], [x1, y1, z1], [x1, y0, z0]]) this.put(x, y * r, z * r, 0, y, z, c);
      }
    });
    for (const s of [-1, 1]) {
      const c = cs[s < 0 ? 0 : n - 1], x = (s * len) / 2;
      for (let i = 0; i < sides; i++) {
        const [z0, y0] = ring[i], [z1, y1] = ring[i + 1], a = [x, y0 * r, z0 * r], q = [x, y1 * r, z1 * r];
        this.tri([x, 0, 0], ...(s < 0 ? [q, a] : [a, q]) as [number[], number[]], [s, 0, 0], c, 0.9);
      }
    }
    return this;
  }

  /** A flat shape in the frame's x and y, `thick` along z (its front at +thick / 2), seen from both sides; `edge`: with its sides. */
  flat(points: readonly (readonly [number, number])[], thick: number, color: string, edge = true): this {
    const c = rgb(color), v = points.map(([x, y]) => new THREE.Vector2(x, y));
    if (THREE.ShapeUtils.isClockWise(v)) v.reverse();
    const t = thick / 2;
    for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(v, [])) {
      const [a, b, d] = [v[i], v[j], v[k]];
      this.tri([a.x, a.y, t], [b.x, b.y, t], [d.x, d.y, t], [0, 0, 1], c);
      this.tri([a.x, a.y, -t], [d.x, d.y, -t], [b.x, b.y, -t], [0, 0, -1], c);
    }
    if (edge) v.forEach((a, i) => {
      const b = v[(i + 1) % v.length], l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      this.quad([a.x, a.y, t], [a.x, a.y, -t], [b.x, b.y, -t], [b.x, b.y, t], [(b.y - a.y) / l, (a.x - b.x) / l, 0], c, 0.85);
    });
    return this;
  }

  /** A leaf or a petal: folded along its middle, from `at` along `to` (any length), `l` long, `w` half as wide, lit from above and outside. */
  leaf(at: number[], to: number[], l: number, w: number, color: RGB, k = 1): void {
    const n = Math.hypot(to[0], to[1], to[2]) || 1, [x, y, z] = to.map((v) => v / n), flat = Math.hypot(x, z) || 1, [sx, sz] = [-z / flat, x / flat];
    const p = (f: number, s: number, up: number) => [at[0] + x * l * f + sx * w * s, at[1] + y * l * f + up, at[2] + z * l * f + sz * w * s];
    const [a, b, c, d] = [p(0, 0, 0), p(0.5, 1, w * 0.35), p(1, 0, 0), p(0.5, -1, w * 0.35)], up = [x * 0.35, 0.94, z * 0.35];
    for (const [q, r, t] of [[a, b, c], [a, c, b], [a, c, d], [a, d, c]]) this.tri(q, r, t, up, color, k);
  }

  /** A rough little ball: the heart of a blossom, of a tuft of leaves. */
  ball(x: number, y: number, z: number, r: number, color: RGB, k = 1): void {
    const p = [[r, 0, 0], [0, r, 0], [0, 0, r], [-r, 0, 0], [0, -r, 0], [0, 0, -r]];
    for (const [i, j, l] of [[0, 1, 2], [2, 1, 3], [3, 1, 5], [5, 1, 0], [2, 4, 0], [3, 4, 2], [5, 4, 3], [0, 4, 5]]) {
      for (const q of [p[i], p[j], p[l]]) this.put(x + q[0], y + q[1], z + q[2], q[0] / r, q[1] / r, q[2] / r, color, k * (q[1] < 0 ? 0.75 : 1));
    }
  }

  get count(): number {
    return this.pos.length / 3;
  }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(this.col), 3, true));
    return g;
  }
}
const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler();
const ONE = new THREE.Vector3(1, 1, 1), _n = new THREE.Matrix3(), _v = new THREE.Vector3();

// ------------------------------------------------------------------ the pictures on the wings, about 0.6 m, their middle at (0, 0)

type Shape = [string, [number, number][]];
const disc = (x: number, y: number, r: number, n = 14, from = 0, to = Math.PI * 2): [number, number][] => Array.from({ length: n }, (_, i) => {
  const a = from + ((to - from) * i) / (to - from > 6.2 ? n : n - 1);
  return [x + Math.cos(a) * r, y + Math.sin(a) * r];
});
const rect = (x: number, y: number, w: number, h: number): [number, number][] => [[x - w / 2, y], [x + w / 2, y], [x + w / 2, y + h], [x - w / 2, y + h]];
const wavy = (y: number, h: number): [number, number][] => {
  const top = Array.from({ length: 13 }, (_, i): [number, number] => [-0.36 + i * 0.06, y + h + 0.045 * Math.sin(i * 1.57)]);
  return [...top, ...top.map(([x, q]): [number, number] => [x, q - h]).reverse()];
};
/** One side of an oak's leaf, from its foot to its tip. */
const oak = (s: number): [number, number][] => Array.from({ length: 25 }, (_, i) => {
  const t = i / 24;
  return [s * (0.02 + 0.19 * Math.sin(Math.PI * Math.min(1, t * 0.92 + 0.08)) ** 0.8 * (1 - 0.3 * Math.cos(t * Math.PI * 8))) * (i === 24 ? 0 : 1), -0.24 + 0.6 * t];
});
/** A round, uneven blot, as on a cow. */
const blot = (x: number, y: number, r: number, k: number): [number, number][] => Array.from({ length: 20 }, (_, i) => {
  const a = (i / 20) * Math.PI * 2, q = r * (1 + 0.2 * Math.sin(2 * a + k) + 0.13 * Math.sin(3 * a + k * 2.3));
  return [x + Math.cos(a) * q, y + Math.sin(a) * q * 0.9];
});
const PICTURES: Record<string, () => Shape[]> = {
  hen: () => [
    ['#d98a2b', rect(-0.05, -0.36, 0.022, 0.16)], ['#d98a2b', rect(0.05, -0.36, 0.022, 0.16)], ['#8a4a1c', [[-0.12, -0.04], [-0.26, 0.06], [-0.3, 0.24], [-0.21, 0.21], [-0.15, 0.27], [-0.06, 0.08]]],
    ['#b8642a', Array.from({ length: 24 }, (_, i): [number, number] => [-0.01 + 0.19 * Math.cos((i / 24) * Math.PI * 2), -0.08 + 0.15 * Math.sin((i / 24) * Math.PI * 2)])], ['#b8642a', [[0.02, -0.02], [0.18, -0.06], [0.2, 0.18], [0.1, 0.2]]],
    ['#b8642a', disc(0.15, 0.2, 0.075, 14)], ['#c4232b', [[0.08, 0.25], [0.09, 0.36], [0.13, 0.3], [0.16, 0.37], [0.19, 0.3], [0.23, 0.33], [0.21, 0.24]]], ['#e8a51c', [[0.21, 0.23], [0.3, 0.18], [0.21, 0.15]]], ['#c4232b', disc(0.2, 0.11, 0.03, 8)],
    [DARK, disc(0.17, 0.215, 0.014, 8)], ['#8a4a1c', [[-0.14, -0.02], [0.05, -0.03], [0.02, -0.13], [-0.08, -0.17]]],
  ],
  heart: () => [['#c9252b', Array.from({ length: 26 }, (_, i): [number, number] => {
    const a = (i / 26) * Math.PI * 2;
    return [0.019 * 16 * Math.sin(a) ** 3, 0.02 + 0.019 * (13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a))];
  })]],
  fir: () => [['#6b4a2f', rect(0, -0.34, 0.08, 0.14)], ['#2e6b3a', [[-0.27, -0.2], [0.27, -0.2], [0.13, -0.02], [0.2, -0.02], [0.09, 0.15], [0.14, 0.15], [0, 0.38], [-0.14, 0.15], [-0.09, 0.15], [-0.2, -0.02], [-0.13, -0.02]]]],
  sun: () => [['#e8a51c', Array.from({ length: 24 }, (_, i): [number, number] => [Math.cos((i / 24) * Math.PI * 2) * (i % 2 ? 0.21 : 0.35), Math.sin((i / 24) * Math.PI * 2) * (i % 2 ? 0.21 : 0.35)])], ['#f6cf52', disc(0, 0, 0.18)]],
  shoe: () => [['#7b8084', [...disc(0, 0.04, 0.3, 15, -0.95, Math.PI + 0.95), ...disc(0, 0.04, 0.185, 15, -0.85, Math.PI + 0.85).reverse()]], ...[-0.5, 0.25, 1, Math.PI - 1, Math.PI - 0.25, Math.PI + 0.5].map((a): Shape => [DARK, disc(Math.cos(a) * 0.243, 0.04 + Math.sin(a) * 0.243, 0.02, 6)])],
  church: () => [['#a8553c', rect(0, -0.34, 0.26, 0.42)], ['#54606b', [[-0.16, 0.08], [0.16, 0.08], [0.02, 0.4], [-0.02, 0.4]]], ['#efe9dc', disc(0, -0.01, 0.06, 12)], [DARK, rect(-0.055, -0.2, 0.05, 0.12)], [DARK, rect(0.055, -0.2, 0.05, 0.12)]],
  brook: () => [['#1f6f9c', wavy(-0.3, 0.13)], ['#4fa3c4', wavy(-0.08, 0.13)], ['#a9d6e2', wavy(0.14, 0.1)]],
  leaf: () => [['#8a4a1c', rect(0, -0.38, 0.035, 0.2)], ['#bf6f24', [...oak(1), ...oak(-1).reverse()]], ['#8a4a1c', rect(0, -0.22, 0.018, 0.5)]],
  cow: () => [[DARK, blot(-0.13, 0.17, 0.17, 1)], [DARK, blot(0.15, -0.15, 0.19, 4)], [DARK, blot(0.18, 0.24, 0.09, 2)], [DARK, blot(-0.16, -0.22, 0.1, 7)]],
  three: () => [['#1f1d1c', rect(-0.21, -0.28, 0.2, 0.56)], ['#f0c02c', rect(0, -0.28, 0.21, 0.56)], ['#c4232b', rect(0.21, -0.28, 0.2, 0.56)]],
};

/** By their number: its two colours, the picture on its wings, and what lies under it. */
const LOOKS: Record<number, { a: string; b: string; picture: string; under: ('flowers' | 'hedge' | 'logs' | 'gate' | 'pots')[]; bloom: string }> = {
  1: { a: '#3c8d4d', b: WHITE, picture: 'hen', under: ['pots'], bloom: '#e6e2d8' },
  2: { a: '#c62f2f', b: WHITE, picture: 'heart', under: ['flowers'], bloom: '#d8352f' },
  3: { a: '#22597f', b: WHITE, picture: 'fir', under: ['gate'], bloom: '#f1ede4' },
  4: { a: '#efbf2f', b: '#2f6fae', picture: 'sun', under: [], bloom: '#efbf2f' },
  5: { a: '#d9742a', b: WHITE, picture: 'shoe', under: ['flowers', 'pots'], bloom: '#e58a2c' },
  6: { a: '#a8553c', b: WHITE, picture: 'church', under: [], bloom: WHITE },
  7: { a: '#2b8fb3', b: WHITE, picture: 'brook', under: [], bloom: '#7fb9d6' },
  8: { a: '#74503a', b: '#d9c7a2', picture: 'leaf', under: ['logs'], bloom: '#b5651d' },
  9: { a: '#2c2b2a', b: WHITE, picture: 'cow', under: ['hedge', 'flowers', 'flowers'], bloom: '#c65a8e' },
  10: { a: '#c4232b', b: '#f0c02c', picture: 'three', under: ['flowers'], bloom: '#f0c02c' },
};

const POLE = { r: 0.05, long: 3.72 };
/** How the course's things come down and lie (m, s). */
const DROP = { g: 9.8, bounce: 0.28, up: 0.55 };

/** Something of a fence that moves: its corners in the moving mesh, and where it is. */
interface Piece {
  id: string | null; // which pole of the rules it goes with; null: it only stands at another height (a cup, a lower pole)
  f: Fence;
  from: number;
  n: number;
  /** Right of the fence's middle, past its front pole, and its height at each size (m); null: not there at that size */
  u: number;
  a: [number, number];
  y: [number | null, number | null];
  tilt: [number, number];
  r: number; // from its middle to what it lies on
  seed: number;
  // Falling: how far past its place, each end's height and speed (one lets go of its cup before the other), its turn, its roll
  s: null | { t: number; a: number; va: number; e: [number, number]; ve: [number, number]; late: [number, number]; yaw: number; vyaw: number; spin: number; hits: number; done: boolean };
  rock: number; // s since it was touched, or -1
  back: number; // s of being put back, or -1
}

export class JumpRing {
  readonly group = new THREE.Group();
  /** The poles that lie, as shown. */
  readonly down = new Set<string>();
  size: Size = 0;
  /** A pole's wood: against the horse, or on the ground (`first`: the first time it meets it). */
  onKnock: (at: THREE.Vector3, loud: number, first: boolean) => void = () => {};
  private pieces: Piece[] = [];
  private rest = new Float32Array(0);
  private restN = new Float32Array(0);
  private moving: THREE.Mesh;
  private glow: THREE.Mesh;
  private arrow: THREE.Mesh;
  private busy = new Set<Piece>();
  private wait = 0;
  private clock = 0;
  private arrowAt = -1;

  constructor(private readonly ground: (x: number, z: number) => number, private readonly plain: boolean) {
    this.group.name = 'jumping ring';
    const wood = snowy(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }));
    const still = new THREE.Mesh(this.stands(), wood);
    still.name = 'jumping ring stands';
    this.moving = new THREE.Mesh(this.moves(), wood);
    this.moving.name = 'jumping ring poles';
    for (const m of [still, this.moving]) {
      m.castShadow = m.receiveShadow = true;
      m.userData.material = 'old_wood';
      this.group.add(m);
    }
    // (They fall anywhere round their fences: one reach for all of them.)
    this.moving.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(COURSE.ring.x, ground(COURSE.ring.x, COURSE.ring.z), COURSE.ring.z), 44);
    this.moving.geometry.boundingBox = new THREE.Box3().setFromCenterAndSize(this.moving.geometry.boundingSphere.center, new THREE.Vector3(82, 6, 82));
    // As the timed routes' rings (world/routes.ts), so in their shaders.
    const tube = new THREE.CylinderGeometry(0.062, 0.062, POLE.long, 8, 1, true).rotateZ(Math.PI / 2);
    this.glow = new THREE.Mesh(tube, new THREE.MeshBasicMaterial({ color: '#ffd257', transparent: true, opacity: 0.4, depthWrite: false }));
    const b = new Build();
    b.at(0, 0, 0, 0).flat([[0, 0], [0.34, 0.36], [0.13, 0.36], [0.13, 0.72], [-0.13, 0.72], [-0.13, 0.36], [-0.34, 0.36]], 0.09, '#ffffff');
    const g = b.geometry();
    g.deleteAttribute('color');
    g.deleteAttribute('normal');
    this.arrow = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: '#ffc83a' }));
    for (const m of [this.glow, this.arrow]) {
      m.visible = false;
      m.castShadow = m.receiveShadow = false;
      m.userData.ignoreRay = true;
      m.raycast = () => {};
      this.group.add(m);
    }
    this.glow.name = 'jumping ring glow';
    this.arrow.name = 'jumping ring arrow';
    for (const p of this.pieces) this.write(p);
    this.upload();
  }

  // ---------------------------------------------------------------- what you ask of it

  /** All the fences at the small or the big height, with every pole up. */
  setSize(size: Size): void {
    if (size === this.size) return;
    this.size = size;
    for (const p of this.pieces) if (!p.s) this.write(p);
  }

  /** The pole falls: `dir` 1 the way the fence is jumped, -1 the other; `quiet`: it lay there before you came. */
  fall(id: string, dir = 1, quiet = false): void {
    if (this.down.has(id)) return;
    this.down.add(id);
    for (const p of this.pieces) {
      if (p.id !== id || p.y[this.size] === null) continue;
      const r = numbers(1 + Math.floor(p.seed * 1e6));
      const s = r() < 0.5 ? -1 : 1;
      p.back = p.rock = -1;
      const y = p.y[this.size]!, end = this.half(p) * Math.sin(p.tilt[this.size]), up = 0.4 + 0.5 * r(), slow = 0.05 + 0.12 * r();
      p.s = { t: 0, a: 0, va: dir * (1.1 + 0.9 * r()), e: [y - end, y + end], ve: [up, up * r()], late: s < 0 ? [0, slow] : [slow, 0], yaw: 0, vyaw: (r() - 0.5) * 0.9, spin: 0, hits: 0, done: false };
      if (quiet) while (!p.s.done) this.drop(p, 1 / 60, true);
      this.busy.add(p);
      if (!quiet) this.onKnock(this.where(p), 0.8, false);
    }
  }

  /** Touched: it rocks in its cups and stays. */
  touch(id: string): void {
    if (this.down.has(id)) return;
    for (const p of this.pieces) if (p.id === id && p.y[this.size] !== null) (p.rock = 0), this.busy.add(p), this.onKnock(this.where(p), 0.35, false);
  }

  /** Put back up. */
  up(id: string): void {
    if (!this.down.delete(id)) return;
    for (const p of this.pieces) if (p.id === id && p.s) (p.back = 0), this.busy.add(p);
  }

  /** Which poles lie: what isn't there yet falls or is put back. */
  show(down: ReadonlySet<string>, quiet = false): void {
    for (const id of [...this.down]) if (!down.has(id)) this.up(id);
    for (const id of down) this.fall(id, 1, quiet);
  }

  /** The pole of the fence you are coming to, brighter as the moment to jump comes (0..1; fence -1: none). */
  shine(i: number, back: boolean, k: number): void {
    const f = i >= 0 ? COURSE.fences[i] : null, m = this.glow;
    m.visible = !!f && k > 0.01;
    if (!f || !m.visible) return;
    const deep = f.deep[this.size], a = back ? deep : 0, high = this.down.has(poleId(i, back && deep > 0)) ? 0.2 : f.high[this.size] - (f.kind === 'planks' ? 0.08 : f.kind === 'wall' ? 0 : POLE.r);
    const x = f.x + f.dx * a, z = f.z + f.dz * a;
    m.position.set(x, this.ground(x, z) + high, z);
    m.rotation.set(0, Math.atan2(-f.rz, f.rx), 0);
    m.scale.set(1, 0.9 + 0.3 * k, 0.9 + 0.3 * k);
    (m.material as THREE.MeshBasicMaterial).opacity = 0.08 + 0.6 * k;
  }

  /** An arrow over the fence that is next in your round (-1: none). */
  next(i: number): void {
    this.arrowAt = i;
    this.arrow.visible = i >= 0;
  }

  /** Every frame it is near: what falls or rises moves on, and what changed goes to the graphics card (a new height too). */
  update(dt: number, eye: THREE.Vector3): void {
    this.clock += dt;
    if (this.arrow.visible) {
      const f = COURSE.fences[this.arrowAt];
      this.arrow.position.set(f.x, this.ground(f.x, f.z) + f.high[this.size] + 1.75 + 0.09 * Math.sin(this.clock * 3.2), f.z);
      this.arrow.rotation.y = Math.atan2(eye.x - f.x, eye.z - f.z);
      // Close before the fence you know where it is: it shrinks away, and doesn't hang before your own eyes as you take off.
      this.arrow.scale.setScalar(Math.max(0.001, Math.min(1, (Math.hypot(eye.x - f.x, eye.z - f.z) - 4) / 5)));
    }
    for (const p of this.busy) {
      if (p.back >= 0) {
        p.back += dt;
        if (p.back >= DROP.up) (p.back = -1), (p.s = null);
      } else if (p.s && !p.s.done) this.drop(p, dt, false);
      else if (p.rock >= 0 && (p.rock += dt) > 1.1) p.rock = -1;
      this.write(p);
      if (p.back < 0 && p.rock < 0 && (!p.s || p.s.done)) this.busy.delete(p);
    }
    this.upload();
  }

  dispose(): void {
    this.group.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    this.group.removeFromParent();
  }

  // ---------------------------------------------------------------- how a pole falls

  private where(p: Piece): THREE.Vector3 {
    const a = p.a[this.size] + (p.s?.a ?? 0), x = p.f.x + p.f.rx * p.u + p.f.dx * a, z = p.f.z + p.f.rz * p.u + p.f.dz * a;
    return new THREE.Vector3(x, this.ground(x, z) + (p.s ? (p.s.e[0] + p.s.e[1]) / 2 : p.y[this.size] ?? 0), z);
  }

  private drop(p: Piece, dt: number, quiet: boolean): void {
    const s = p.s!;
    for (let left = Math.min(dt, 0.1); left > 1e-6 && !s.done; left -= 1 / 60) {
      const h = Math.min(left, 1 / 60);
      s.t += h;
      s.a += s.va * h;
      s.yaw += s.vyaw * h;
      s.spin += (s.va / p.r) * h * (s.hits ? 1 : 0.35);
      let still = true;
      for (const i of [0, 1] as const) {
        if (s.t < s.late[i]) {
          still = false;
          continue;
        }
        s.ve[i] -= DROP.g * h;
        s.e[i] += s.ve[i] * h;
        if (s.e[i] < p.r) {
          const hard = -s.ve[i];
          if (hard > 0.9 && !quiet) this.onKnock(this.where(p), Math.min(1, hard / 5), s.hits === 0);
          s.hits++;
          s.e[i] = p.r;
          s.ve[i] = hard > 0.8 ? hard * DROP.bounce : 0;
          s.va *= 0.8;
          s.vyaw *= 0.7;
        }
        if (s.e[i] > p.r + 0.002 || s.ve[i] > 0.01) still = false;
      }
      // On the ground it rolls on a little; a plank or a stone doesn't.
      const rub = !s.hits ? 0 : p.r < 0.04 ? 7 : 1.7;
      s.va *= Math.max(0, 1 - rub * h);
      s.vyaw *= Math.max(0, 1 - 2 * rub * h);
      if ((still && Math.abs(s.va) < 0.05) || s.t > 4) (s.done = true), (s.e = [p.r, p.r]);
    }
  }

  /** Half how long it is. */
  private half(p: Piece): number {
    return Math.abs(this.rest[p.from * 3]);
  }

  /** Its corners where it is now. */
  private write(p: Piece): void {
    const at = this.moving.geometry.attributes.position as THREE.BufferAttribute, nor = this.moving.geometry.attributes.normal as THREE.BufferAttribute;
    const P = at.array as Float32Array, N = nor.array as Float32Array, { f, size } = { f: p.f, size: this.size };
    const own = p.y[size];
    let a = p.a[size], y = own ?? -50, tilt = p.tilt[size], yaw = 0, spin = 0;
    if (p.s) {
      const k = p.back >= 0 ? 1 - p.back / DROP.up : 1, e = k * k * (3 - 2 * k);
      a += p.s.a * e;
      y += ((p.s.e[0] + p.s.e[1]) / 2 - y) * e + (p.back >= 0 ? 0.25 * Math.sin(Math.PI * k) : 0);
      tilt += (Math.asin(Math.max(-0.9, Math.min(0.9, (p.s.e[1] - p.s.e[0]) / 2 / this.half(p)))) - tilt) * e;
      yaw = p.s.yaw * e;
      spin = p.r < 0.04 ? 0 : p.s.spin; // (what is flat lies flat)
    } else if (p.rock >= 0) {
      const k = Math.exp(-4 * p.rock), w = Math.sin(p.rock * 30);
      a += 0.022 * k * w;
      y += 0.014 * k * Math.abs(w);
      tilt += 0.012 * k * Math.sin(p.rock * 23 + p.seed * 6);
      spin = 0.25 * k * w;
    }
    const x = f.x + f.rx * p.u + f.dx * a, z = f.z + f.rz * p.u + f.dz * a;
    _m.compose(_p.set(x, this.ground(x, z) + y, z), _q.setFromEuler(_e.set(-spin, Math.atan2(-f.rz, f.rx) + yaw, tilt, 'YZX')), ONE);
    _n.setFromMatrix4(_m);
    for (let i = p.from; i < p.from + p.n; i++) {
      _v.fromArray(this.rest, i * 3).applyMatrix4(_m).toArray(P, i * 3);
      _v.fromArray(this.restN, i * 3).applyMatrix3(_n).toArray(N, i * 3);
    }
    for (const q of [at, nor]) q.addUpdateRange(p.from * 3, p.n * 3);
    this.wait++;
  }

  private upload(): void {
    if (!this.wait) return;
    this.wait = 0;
    this.moving.geometry.attributes.position.needsUpdate = this.moving.geometry.attributes.normal.needsUpdate = true;
  }

  // ---------------------------------------------------------------- the moving mesh

  private moves(): THREE.BufferGeometry {
    const b = new Build(), sides = this.plain ? 5 : 9;
    let n = 0;
    const piece = (f: Fence, id: string | null, u: number, a: [number, number], y: [number | null, number | null], r: number, make: () => void, tilt: [number, number] = [0, 0]) => {
      const from = b.count;
      b.at(0, 0, 0, 0);
      make();
      this.pieces.push({ id, f, from, n: b.count - from, u, a, y, tilt, r, seed: ((n++ * 0.6180339) % 1) * 0.98 + 0.01, s: null, rock: -1, back: -1 });
    };
    for (const f of COURSE.fences) {
      const look = LOOKS[f.no], [h0, h1] = f.high, deep = f.deep as [number, number];
      const bands = f.no === 10 ? ['#1f1d1c', '#f0c02c', '#c4232b', '#f0c02c', '#1f1d1c'] : [look.a, look.b, look.a, look.b, look.a, look.b, look.a];
      const cups = (a: [number, number], y: [number | null, number | null], r = POLE.r) => {
        for (const s of [-1, 1]) piece(f, null, s * (STAND - 0.05), a, y.map((q) => (q === null ? null : q - r - 0.012)) as [number, number], 0.02, () => b.box(0.09, 0.035, 0.12, STEEL, true));
      };
      const pole = (id: string | null, a: [number, number], y: [number | null, number | null], colours = bands, tilt: [number, number] = [0, 0], cup = true) => {
        piece(f, id, 0, a, y, POLE.r, () => b.rod(POLE.r, POLE.long, sides, colours), tilt);
        if (cup) cups(a, y);
      };
      const [front, rear] = [poleId(f.i, false), poleId(f.i, true)], top: [number, number] = [h0 - POLE.r, h1 - POLE.r];
      const at0: [number, number] = [0, 0];
      if (f.kind === 'cross') {
        // Two poles across each other: the lowest place in the middle.
        const t = [h0, h1].map((h) => Math.atan2(h - 0.09, POLE.long / 2)) as [number, number], mid: [number, number] = [h0 - POLE.r - 0.02, h1 - POLE.r - 0.02];
        pole(front, [0.055, 0.055], mid, bands, t, false);
        pole(front, [-0.055, -0.055], mid, bands, [-t[0], -t[1]], false);
      } else if (f.kind === 'planks') {
        for (let i = 0; i < 3; i++) {
          const y: [number, number] = [h0 - 0.11 - i * 0.22, h1 - 0.11 - i * 0.25];
          piece(f, i ? null : front, 0, at0, y, 0.02, () => {
            const w = POLE.long / 6;
            for (let k = 0; k < 6; k++) b.on((k - 2.5) * w, 0, 0).box(w, 0.2, 0.032, (k + i) % 2 ? look.b : look.a, true);
            b.on(0, 0, 0);
          });
        }
      } else if (f.kind === 'wall') {
        const row = (from: number, high: number, lines: number) => {
          b.on(0, from, 0).box(POLE.long - 0.04, high, 0.3, '#cfc4b4');
          const w = (POLE.long - 0.06) / 9;
          for (let i = 0; i < lines; i++) for (let k = 0; k < (this.plain ? 0 : 9); k++) {
            const off = i % 2 ? 0.5 : 0, x = (k - 4 + off) * w;
            if (x > POLE.long / 2 - w / 2) continue;
            b.on(x, from + (i + 0.5) * (high / lines), 0).box(w - 0.02, high / lines - 0.02, 0.325, ['#a8553c', '#b2604a', '#9a4c36', '#ad5a3f'][(k * 7 + i * 3) % 4], true);
          }
          b.on(0, 0, 0);
        };
        piece(f, null, 0, at0, [0, 0], 0.2, () => row(0, 0.46, 3));
        piece(f, null, 0, at0, [null, 0.46], 0.2, () => row(0, 0.5, 3));
        const w = POLE.long / 6;
        for (let k = 0; k < 6; k++) piece(f, front, (k - 2.5) * w, at0, [h0 - 0.24, h1 - 0.24], 0.01, () => {
          b.on(0, 0, 0).box(w - 0.015, 0.06, 0.4, WHITE);
          b.on(0, 0.06, 0).rod(0.18, w - 0.02, this.plain ? 4 : 8, [k % 2 ? WHITE : look.a], true);
          b.on(0, 0, 0);
        });
      } else {
        pole(front, at0, top);
        const low = f.kind === 'water' || f.i % 2 ? [0.55] : [0.64, 0.3];
        for (const k of low) pole(null, at0, [h0 * k, h1 * k], [look.b, look.a, look.b, look.a, look.b]);
        if (deep[1]) {
          pole(rear, deep, [top[0] + 0.02, top[1] + 0.02]);
          // Its stands go with it: further off at the big height.
          for (const s of [-1, 1]) piece(f, null, s * (STAND + 0.05), deep, [0, 0], 0.02, () => {
            b.on(0, 0, 0).box(0.08, 1.5, 0.08, WHITE).box(0.07, 0.07, 0.42, WHITE);
            b.on(0, 1.5, 0).box(0.02, 0.42, 0.02, WHITE);
            b.on(s * 0.16, 1.8, 0).flat([[-0.15, -0.1], [0.15, -0.06], [0.15, 0.14], [-0.15, 0.1]], 0.012, s > 0 ? '#d0211f' : '#f4f3ef');
            b.on(0, 0, 0);
          });
        }
      }
    }
    this.rest = Float32Array.from(b.pos);
    this.restN = Float32Array.from(b.nor);
    const g = b.geometry();
    for (const k of ['position', 'normal']) (g.attributes[k] as THREE.BufferAttribute).setUsage(THREE.DynamicDrawUsage);
    return g;
  }

  // ---------------------------------------------------------------- what stands

  private stands(): THREE.BufferGeometry {
    const b = new Build(), { plain, ground } = this, rand = numbers(4711);
    b.mud = 0.22;
    const [ux, uz] = place(1, 0).map((v, i) => v - place(0, 0)[i]), yaw = Math.atan2(-uz, ux);
    const frame = (u: number, v: number, turn = 0) => {
      const [x, z] = place(u, v);
      return b.at(x, ground(x, z), z, yaw - turn);
    };
    // The rail: a post every 2.4 m, two boards from post to post along the ground's fall.
    for (const [p, q] of RUNS) {
      const long = Math.hypot(q[0] - p[0], q[1] - p[1]), n = Math.round(long / RAIL.every), turn = Math.atan2(q[1] - p[1], q[0] - p[0]);
      const spot = (i: number): [number, number, number] => {
        const [x, z] = place(p[0] + ((q[0] - p[0]) * i) / n, p[1] + ((q[1] - p[1]) * i) / n);
        return [x, ground(x, z), z];
      };
      for (let i = 0; i <= n; i++) {
        const [x, y, z] = spot(i);
        if (i || p[0] !== -U0 || Math.abs(p[1]) < 5) b.at(x, y - 0.1, z, yaw - turn).box(RAIL.thick, RAIL.high + 0.12, RAIL.thick, WHITE); // (a corner has one post)
        if (i === n) break;
        const [x1, y1, z1] = spot(i + 1), l = Math.hypot(x1 - x, z1 - z), slope = Math.atan2(y1 - y, l);
        b.at((x + x1) / 2, (y + y1) / 2, (z + z1) / 2, yaw - turn);
        for (const h of [RAIL.high - 0.06, 0.6]) b.on(0, h, 0, 0, slope).box(l, 0.11, 0.035, WHITE, true);
      }
    }
    // The way in: two tall posts, a beam with pennants under it and a horseshoe in the middle, a tub of flowers at each foot.
    for (const [u, v] of ARCH.at) {
      frame(u, v).box(0.15, ARCH.high, 0.15, WHITE);
      if (!plain) for (let i = 0; i < 6; i++) b.on(0, 0.35 + i * 0.6, 0).box(0.158, 0.16, 0.158, '#3c8d4d');
      this.tub(b, frame(u - 0.5, v + Math.sign(v) * 0.35), rand, '#d8352f');
    }
    const [a0, a1] = ARCH.at, span = a1[1] - a0[1];
    frame(a0[0], 0).on(0, ARCH.high - 0.1, 0).box(0.12, 0.2, span + 0.4, WHITE, true);
    const across = (x: number, y: number) => b.on(-0.02, ARCH.high - 0.18 + y, x, Math.PI / 2);
    for (let i = 0; i < 11; i++) {
      const x = ((i + 0.5) / 11 - 0.5) * span, dip = 0.16 * (1 - (2 * (x / span)) ** 2);
      across(x, -dip - 0.02).flat([[-0.13, 0], [0.13, 0], [0, -0.27]], 0.008, ['#c62f2f', '#efbf2f', '#2f6fae', '#3c8d4d', WHITE][i % 5], false);
    }
    for (const [c, s] of PICTURES.shoe()) across(0, 0.52).flat(s.map(([x, y]) => [x * 1.1, y * 1.1]), c === DARK ? 0.075 : 0.05, c === DARK ? c : '#b98a2e', !plain);
    this.hut(b, frame, rand);
    this.bays(b, yaw, numbers(1213));
    for (const [u, v, turn] of BALES) this.bale(b, frame(u, v, turn), rand);
    for (const f of COURSE.fences) this.fence(b, f, rand);
    const g = b.geometry();
    return g;
  }

  /** A wooden tub with a small shrub and its flowers. */
  private tub(b: Build, _at: Build, rand: () => number, bloom: string, high = 0.42): void {
    b.box(0.42, high * 0.8, 0.42, WOOD);
    this.leaves(b, 0, high * 0.8, 0, 0.24, 0.3, 0.24, rand, bloom);
  }

  /** Green in a heap with blossoms on it: its middle, and how far it goes each way. */
  private leaves(b: Build, x: number, y: number, z: number, w: number, h: number, d: number, rand: () => number, bloom: string | null): void {
    const green = GREENS.map(rgb), some = (list: RGB[]) => list[Math.floor(rand() * list.length)];
    // A dark heart, so nothing shines through; round it the leaves, each its own way.
    const n = this.plain ? 3 : Math.round(3 + w * 7);
    for (let i = 0; i < n; i++) b.ball(x + (((i + 0.5) / n) * 2 - 1) * w * 0.75, y + h * (0.12 + 0.2 * rand()), z + (rand() - 0.5) * d * 0.7, this.plain ? Math.min(w, 0.3) : Math.min(0.13, h * 0.42), green[0], this.plain ? 1 : 0.7);
    if (this.plain) return;
    const edge = (): [number, number, number, number, number] => {
      const q = rand() * 2 - 1, a = rand() * Math.PI, up = Math.sin(a), out = Math.cos(a), r = 0.75 + 0.35 * rand();
      return [x + q * w, y + h * (0.05 + 0.62 * up * r), z + d * out * r, up, out];
    };
    for (let i = Math.round(26 + w * 130); i > 0; i--) {
      const [px, py, pz, up, out] = edge(), l = 0.05 + 0.045 * rand();
      b.leaf([px, py, pz], [(rand() - 0.5) * 1.5, 0.5 * up + 0.5 * (rand() - 0.3), out + 0.6 * (rand() - 0.5)], l, l * 0.42, some(green), 0.72 + 0.5 * up * rand() + 0.15 * up);
    }
    if (!bloom) return;
    const c = rgb(bloom), heart = rgb('#f3cf4a');
    for (let i = Math.round(9 + w * 34); i > 0; i--) {
      const [px, py, pz, up, out] = edge(), r = 0.02 + 0.013 * rand(), k = 0.85 + 0.25 * rand(), turn = rand() * 6;
      if (up < 0.25) continue;
      // Five petals round a yellow heart, open to the light.
      for (let j = 0; j < 5; j++) {
        const a = turn + j * 1.2566;
        b.leaf([px, py + 0.03 * up, pz + 0.02 * out], [Math.cos(a), 0.45, Math.sin(a) + 0.5 * out], r * 1.5, r * 0.75, c, k);
      }
      b.ball(px, py + 0.035 * up, pz + 0.02 * out, r * 0.4, heart, 1);
    }
  }

  /** A bale of straw, pressed and tied twice. */
  private bale(b: Build, _at: Build, rand: () => number): void {
    const [w, h, d] = BALE, n = this.plain ? 1 : 8, m = this.plain ? 1 : 3, mud = b.mud;
    const own = rgb(['#a8935f', '#a08a55', '#b09c6a'][Math.floor(rand() * 3)]), straw = () => own.map((v) => v * (0.93 + 0.13 * rand())) as RGB;
    b.mud = 0.1;
    // Pressed in flakes side by side, none quite as wide as the next.
    for (let i = 0; i < n; i++) for (let k = 0; k < m; k++) b.on(((i + 0.5) / n - 0.5) * w, (k * h) / m, 0.012 * (rand() - 0.5)).box(w / n + 0.004, h / m + 0.004 + 0.012 * rand(), d * (0.955 + 0.05 * rand()), straw());
    // Stalks that stick out, on it and round its foot.
    if (!this.plain) for (let i = 0; i < 46; i++) {
      const foot = i > 32, side = rand() < 0.5 ? -1 : 1, x = (rand() - 0.5) * w * (foot ? 1.5 : 0.98), long = 0.1 + 0.16 * rand();
      if (foot) b.on(x, 0.012, side * (d / 2 + 0.22 * rand()), rand() * 3, 0.06 * rand());
      else if (rand() < 0.5) b.on(x, h + 0.008, (rand() - 0.5) * d * 0.9, rand() * 3, 0.12 * (rand() - 0.5));
      else b.on(x, rand() * h, side * (d / 2 + 0.006), 0.2 * (rand() - 0.5), (rand() - 0.5) * 2.4);
      b.box(long, 0.006, 0.007, straw(), true);
    }
    for (const s of [-0.2, 0.2]) b.on(s, -0.004, 0).box(0.012, h + 0.012, d + 0.03, '#8a3b2a');
    b.on(0, 0, 0);
    b.mud = mud;
  }

  /**
   * The bays of the course's own horses: round posts with two poles between them, in each its horse's colour (its saddle
   * cloth's): a band and a board with a horseshoe on its post, its rope, its bucket and its rug over the pole; beside them
   * a trough, and straw on the ground.
   */
  private bays(b: Build, yaw: number, rand: () => number): void {
    const { plain, ground } = this, { u, v: [back, front], high, poles } = BAYS, some = () => ['#8f6f4b', '#866843', '#97764f', '#7f6140'][Math.floor(rand() * 4)];
    const at = (a: number, c: number, turn = 0) => {
      const [x, z] = place(a, c);
      return b.at(x, ground(x, z), z, yaw - turn);
    };
    const post = (a: number, c: number) => at(a, c).on(0, high / 2 - 0.15, 0, 0, Math.PI / 2).rod(0.065, high + 0.3, plain ? 5 : 9, [some()]);
    const pole = (a0: number, c0: number, a1: number, c1: number, y: number) => {
      const [[x0, z0], [x1, z1]] = [place(a0, c0), place(a1, c1)], [g0, g1] = [ground(x0, z0), ground(x1, z1)], l = Math.hypot(x1 - x0, z1 - z0);
      b.at((x0 + x1) / 2, (g0 + g1) / 2, (z0 + z1) / 2, yaw - Math.atan2(c1 - c0, a1 - a0)).on(0, y, 0, 0, Math.atan2(g1 - g0, l)).rod(0.044, l + 0.16, plain ? 5 : 8, [some()]);
    };
    u.forEach((a, i) => {
      for (const c of [back, front]) post(a, c);
      for (const y of poles) {
        pole(a, back, a, front, y);
        if (i) pole(u[i - 1], back, a, back, y);
      }
      const pad = PADS[i];
      if (!pad) return;
      const n = plain ? 6 : 14;
      at(a, front).on(0, high - 0.2, 0, 0, Math.PI / 2).rod(0.072, 0.16, plain ? 5 : 9, [pad]);
      const bucket = at(a + 0.34, front - 0.3);
      bucket.on(0, 0.14, 0, 0, Math.PI / 2).rod(0.155, 0.28, n, [pad]);
      bucket.on(0, 0.281, 0, 0, Math.PI / 2).rod(0.137, 0.008, n, ['#35444a']);
      if (plain) return;
      // Its rug over the upper pole, with a light edge; its rope in a coil on the post; the board with the horseshoe.
      const rug = at(a, (back + front) / 2 - 0.3, Math.PI / 2);
      for (const s of [-1, 1]) {
        rug.on(0, poles[1] + 0.04 - 0.26, s * 0.055, 0, 0, s * -0.05).box(0.74, 0.52, 0.016, pad, true);
        rug.on(0, poles[1] + 0.04 - 0.51, s * 0.069, 0, 0, s * -0.05).box(0.75, 0.035, 0.018, '#d9d2bf', true);
      }
      rug.on(0, poles[1] + 0.05, 0).box(0.74, 0.018, 0.12, pad, true);
      const face = at(a, front);
      for (let k = 0; k < 12; k++) {
        const q = (k / 12) * Math.PI * 2;
        for (const r of [0.1, 0.122]) face.on(0.075 + 0.006 * rand(), 0.92 + 1.25 * r * Math.sin(q), r * Math.cos(q), Math.PI / 2, -(q + Math.PI / 2)).box(r * 0.62, 0.018, 0.018, pad, true);
      }
      face.on(0.08, 0.7, 0.03).box(0.018, 0.26, 0.018, pad, true);
      face.on(0, high - 0.43, 0.078).box(0.3, 0.3, 0.022, pad, true);
      for (const [c, shape] of PICTURES.shoe()) face.on(0, high - 0.43, 0.092).flat(shape.map(([x, y]) => [x * 0.42, y * 0.42]), c === DARK ? 0.012 : 0.008, c === DARK ? '#5b4a35' : '#e8e2d2', false);
    });
    // The trough: four boards round the water.
    const [long, tall, deep] = TROUGH.size, box = at(...TROUGH.at, Math.PI / 2);
    for (const s of [-1, 1]) {
      box.on(0, 0, s * (deep / 2 - 0.025)).box(long, tall, 0.05, '#7d6a52');
      box.on(s * (long / 2 - 0.025), 0, 0).box(0.05, tall, deep - 0.1, '#73614b');
    }
    box.on(0, tall - 0.09, 0).box(long - 0.1, 0.01, deep - 0.1, '#33434a', true);
    if (plain) return;
    const straw = ['#b8a26a', '#a8935f', '#c4b078'];
    for (let i = 0; i < 190; i++) {
      const bay = i % 4, spill = rand() < 0.2;
      at(u[bay] + 0.2 + 2.2 * rand(), spill ? front + 1.1 * rand() : back + 0.15 + (front - back) * rand(), rand() * 6.3).on(0, 0.03 + 0.012 * rand(), 0, 0, 0.1 * (rand() - 0.5)).box(0.12 + 0.2 * rand(), 0.006, 0.008, straw[Math.floor(rand() * 3)], true);
    }
    b.on(0, 0, 0);
  }

  /** The judges' hut: boards on a plinth, a wide opening on the ring, a pent roof, steps and a bell. */
  private hut(b: Build, frame: (u: number, v: number, turn?: number) => Build, rand: () => number): void {
    const [w, d] = HUT.size, { floor, eaves } = HUT, high = eaves - floor, wall = '#7c9a86', trim = WHITE;
    const F = () => frame(...HUT.at);
    F();
    for (const x of [-w / 2 + 0.15, 0, w / 2 - 0.15]) for (const z of [-d / 2 + 0.15, d / 2 - 0.15]) b.on(x, -0.2, z).box(0.2, floor + 0.2, 0.2, '#8b8579');
    b.on(0, floor - 0.08, 0).box(w + 0.1, 0.1, d + 0.1, WOOD);
    const boards = (x: number, z: number, long: number, turned: boolean, lo: number, hi: number) => {
      const n = this.plain ? 1 : Math.round(long / 0.16);
      for (let i = 0; i < n; i++) {
        const q = ((i + 0.5) / n - 0.5) * long, c = rgb(wall).map((v) => v * (0.9 + 0.18 * rand())) as RGB;
        b.on(x + (turned ? 0 : q), floor + lo, z + (turned ? q : 0), turned ? Math.PI / 2 : 0).box(long / n - (this.plain ? 0 : 0.008), hi - lo, 0.04, c);
      }
    };
    // The ring lies on its low v side: a wide opening there, over a ledge.
    boards(0, -d / 2, w, false, 0, 0.85);
    for (const s of [-1, 1]) boards(s * (w / 2 - 0.15), -d / 2, 0.3, false, 0.85, high + 0.2);
    boards(0, -d / 2, w - 0.6, false, 1.75, high + 0.2);
    for (const s of [-1, 1]) boards((s * w) / 2, 0, d, true, 0, high + 0.06);
    boards(-0.5, d / 2, w - 1, false, 0, high - 0.06);
    boards(w / 2 - 0.05, d / 2, 0.1, false, 0, high - 0.06);
    boards(w / 2 - 0.55, d / 2, 0.9, false, 1.95, high - 0.06);
    // Its door behind, ajar.
    b.on(w / 2 - 0.1 - 0.43 * Math.cos(0.42), floor + 0.02, d / 2 + 0.43 * Math.sin(0.42), 0.42).box(0.86, 1.92, 0.04, '#5c7767').box(0.7, 0.05, 0.06, trim);
    b.on(0, floor + 0.85, -d / 2 - 0.12).box(w - 0.3, 0.045, 0.34, trim);
    for (const s of [-1, 1]) for (const z of [-d / 2, d / 2]) b.on((s * w) / 2, floor, z).box(0.09, high + (z < 0 ? 0.2 : -0.05), 0.09, trim);
    for (const s of [-1, 1]) b.on(s * (w / 2 - 0.3), floor + 0.85, -d / 2 - 0.02).box(0.06, 0.92, 0.07, trim);
    b.on(0, floor + 1.72, -d / 2 - 0.02).box(w - 0.54, 0.07, 0.07, trim);
    // Inside: a dark back, a table and two stools.
    b.on(0, floor + 0.02, 0).box(w - 0.1, 0.02, d - 0.1, '#6f5a43');
    b.on(-0.35, floor, -0.35).box(1.5, 0.74, 0.5, '#8a6a48');
    for (const x of [-0.7, 0.2]) b.on(x, floor, 0.25).box(0.34, 0.46, 0.34, '#6d5136');
    // The roof falls away from the ring.
    b.on(0, floor + high + 0.13, 0, 0, 0, 0.13).box(w + 0.5, 0.07, d + 0.75, '#4d4a47', true);
    b.on(0, floor + high + 0.24, -d / 2 - 0.37, 0, 0, 0.13).box(w + 0.54, 0.15, 0.035, trim, true);
    if (!this.plain) for (let i = 0; i < 9; i++) b.on(((i + 0.5) / 9 - 0.5) * (w + 0.3), floor + high + 0.17, -d / 2 - 0.4).flat([[-0.13, 0], [0.13, 0], [0, -0.24]], 0.008, ['#c62f2f', '#efbf2f', '#2f6fae', '#3c8d4d', WHITE][i % 5], false);
    // Steps up to the door behind, a box of flowers under the opening, a bell beside it.
    for (let i = 0; i < 2; i++) b.on(w / 2 - 0.55, i ? 0.2 : 0, d / 2 + (i ? 0.17 : 0.42)).box(0.85, 0.07 + (i ? 0.02 : 0.02), 0.26, WOOD);
    b.on(0, floor + 0.35, -d / 2 - 0.16).box(1.9, 0.2, 0.22, WOOD);
    b.on(0, 0, 0);
    this.leaves(b, 0, floor + 0.52, -d / 2 - 0.16, 0.95, 0.2, 0.1, rand, '#d8352f');
    b.on(-w / 2 - 0.02, floor + 1.95, -d / 2 - 0.2).box(0.03, 0.03, 0.4, DARK, true);
    b.on(-w / 2 - 0.02, floor + 1.83, -d / 2 - 0.36).box(0.13, 0.15, 0.13, '#b98a2e', true);
    b.on(-w / 2 - 0.02, floor + 1.74, -d / 2 - 0.36).box(0.17, 0.035, 0.17, '#a77a26', true);
  }

  /** What stands of a fence: its wings with their pictures, its flags, and what lies under the poles. */
  private fence(b: Build, f: Fence, rand: () => number): void {
    const look = LOOKS[f.no], { plain } = this, yaw = Math.atan2(-f.rz, f.rx);
    const F = (a = 0) => {
      const x = f.x + f.dx * a, z = f.z + f.dz * a;
      return b.at(x, this.ground(x, z), z, yaw);
    };
    const flag = (s: number, x: number, top: number) => {
      b.on(x, top, 0).box(0.022, 0.5, 0.022, WHITE);
      const c = s > 0 ? '#d0211f' : '#f4f3ef', bend = 0.05;
      b.on(x + s * 0.18, top + 0.37, 0).flat([[-0.17, -0.11], [0.17, -0.11 + bend], [0.17, 0.11 + bend], [-0.17, 0.11]], 0.012, c);
    };
    F();
    const wide = WING.out - STAND, picture = PICTURES[look.picture]();
    for (const s of [-1, 1]) {
      const [inner, outer] = [s * (STAND + 0.05), s * (WING.out - 0.04)], mid = (inner + outer) / 2;
      const [hi, lo] = [1.72, 1.22], slope = Math.atan2(lo - hi, outer - inner) + (s < 0 ? Math.PI : 0);
      b.on(inner, 0, 0).box(0.09, hi + 0.04, 0.09, WHITE);
      b.on(outer, 0, 0).box(0.07, lo + 0.02, 0.07, WHITE);
      for (const x of [inner, outer]) b.on(x, 0, 0).box(0.075, 0.07, WING.deep * 1.6, WHITE);
      b.on(mid, (hi + lo) / 2 - 0.02, 0, 0, slope).box(wide * 1.08, 0.07, 0.05, look.a, true);
      b.on(mid, 0.17, 0).box(wide - 0.06, 0.07, 0.045, look.a, true);
      const n = plain ? 1 : 5;
      for (let i = 0; i < n; i++) {
        const k = (i + 0.5) / n, x = inner + (outer - inner) * k, h = hi + (lo - hi) * k - 0.24;
        b.on(x, 0.2, 0).box((wide - 0.12) / n - (plain ? 0 : 0.022), h, 0.022, look.picture === 'cow' ? WHITE : i % 2 && !plain ? '#dcd8ce' : '#e8e4da');
      }
      for (const [c, shape] of picture) {
        const over = 0.03 + picture.findIndex((q) => q[1] === shape) * 0.006;
        b.on(mid, 0.74, 0).flat(shape.map(([x, y]) => [x * 1.02, y * 1.02]), 0.03 + over, c, !plain);
      }
      flag(s, inner, hi + 0.03);
    }
    // Under it.
    const nth = COURSE.fences.filter((o) => o.no === f.no && o.i < f.i).length, under = look.under[Math.min(nth, look.under.length - 1)];
    const row = (n: number, each: (x: number) => void) => Array.from({ length: n }, (_, i) => each((i - (n - 1) / 2) * (3.3 / n)));
    if (under === 'flowers') row(3, (x) => {
      b.on(x, 0, 0.02).box(0.86, 0.2, 0.26, look.a);
      b.on(0, 0, 0);
      this.leaves(b, x, 0.18, 0.02, 0.4, 0.2, 0.12, rand, look.bloom);
    });
    else if (under === 'pots') for (const s of [-1, 1]) {
      b.on(s * 1.45, 0, 0.55).box(0.36, 0.3, 0.36, WOOD);
      b.on(0, 0, 0);
      this.leaves(b, s * 1.45, 0.28, 0.55, 0.2, 0.42, 0.2, rand, look.bloom);
    } else if (under === 'hedge') {
      b.on(0, 0, 0.04).box(3.3, 0.16, 0.34, WOOD);
      b.on(0, 0, 0);
      for (const x of [-1.2, -0.4, 0.4, 1.2]) this.leaves(b, x, 0.14, 0.04, 0.46, 0.34, 0.15, rand, null);
    } else if (under === 'logs') for (const [y, z] of [[0.11, -0.13], [0.11, 0.13], [0.3, 0]]) b.on(0, y, z).rod(0.11, 3.3, plain ? 5 : 9, ['#8a6b4c', '#7d5f43', '#8f7152', '#80624a']);
    else if (under === 'gate') {
      // A low white gate of upright laths.
      for (const y of [0.12, 0.36]) b.on(0, y, 0.05).box(3.4, 0.05, 0.03, look.a, true);
      row(plain ? 5 : 15, (x) => b.on(x, 0.03, 0.07).box(plain ? 0.4 : 0.1, 0.44, 0.022, WHITE));
    }
    if (f.kind === 'water') {
      // A blue tray with a low rim: the water stands in it, dark and still.
      const [w, d] = [3.3, 1.5], z = -0.2;
      b.on(0, 0, z).box(w, 0.035, d, '#1d5d7d');
      for (const s of [-1, 1]) {
        b.on(0, 0, z + (s * d) / 2).box(w + 0.1, 0.075, 0.07, look.a);
        b.on((s * w) / 2, 0, z).box(0.07, 0.075, d, look.a);
      }
    }
    b.on(0, 0, 0);
  }
}
const U0 = COURSE.ring.half[0];
