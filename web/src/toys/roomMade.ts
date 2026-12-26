import * as THREE from 'three';

/**
 * Things of our own in a café's room (toys/kickerLook.ts, drumLook.ts), and things of the café's own that come to move. Both
 * are drawn with the café's own material (world/cafeRoomsLook.ts): the same light, the room mirrored in what shines, the sun
 * when it falls in, and no shader more. How much light comes from which side was worked out beforehand for what stood
 * there: ours read it off those corners.
 */

/** What something is made of: its colour, its kind in the café's palette, how rough, metal (1) or not. */
export type Stuff = readonly [colour: string, kind: keyof typeof TELLS, rough: number, metal: number];
/** Colours in the café's palette that tell its kinds' numbers (tools/sparrenhof_kit.py MATS) */
const TELLS = { wood: '#4a3322', metal: '#d3d6d8', gloss: '#8e1f1d', paint: '#1b1b1d', leather: '#232120', cloth: '#17181a', glow: '#ffd9a0', lamp: '#2fae62', mirror: '#c9d2d4' } as const;

export type Uniforms = Record<string, { value: unknown }>;
/** What the café's material is fed with; null: it is no such material. */
export function fed(m: THREE.Material): Uniforms | null {
  const s = { uniforms: {} as Uniforms, vertexShader: '', fragmentShader: '' };
  try {
    m.onBeforeCompile(s as unknown as THREE.WebGLProgramParametersWithUniforms, null as unknown as THREE.WebGLRenderer);
  } catch {
    return null;
  }
  return s.uniforms.spPalette ? s.uniforms : null;
}

/** The café's own material of one that is drawn in another light for now (toys/hallLight.ts). */
const owns = new WeakMap<THREE.Material, THREE.Material>();
export const plainOf = (m: THREE.Material): THREE.Material => owns.get(m) ?? m;
export const stoodInFor = (m: THREE.Material, own: THREE.Material): void => void owns.set(m, own);

/** Our colours, laid out as the café has its own: a row each. `numbers`: its kinds', of a room whose palette has other colours (the church's). */
export function palette(u: Uniforms, list: readonly Stuff[], numbers?: Record<Stuff[1], number>): THREE.DataTexture {
  const from = (u.spPalette.value as THREE.DataTexture).image.data as Uint8Array;
  const c = new THREE.Color();
  const bytes = (hex: string) => {
    c.set(hex).convertLinearToSRGB();
    return [c.r, c.g, c.b].map((v) => Math.round(v * 255));
  };
  const kinds: Record<string, number> = { ...numbers };
  if (!numbers) for (const [kind, hex] of Object.entries(TELLS)) {
    const [r, g, b] = bytes(hex);
    for (let i = 0; i < 256 && kinds[kind] === undefined; i++) if (from[4 * i] === r && from[4 * i + 1] === g && from[4 * i + 2] === b) kinds[kind] = from[4 * i + 3];
  }
  const to = new Uint8Array(256 * 2 * 4);
  list.forEach(([hex, kind, rough, metal], i) => {
    to.set([...bytes(hex), kinds[kind] ?? kinds.paint ?? 0], i * 4);
    to.set([Math.round(rough * 255), Math.round(metal * 255), 0, 255], (256 + i) * 4);
  });
  const t = new THREE.DataTexture(to, 256, 2);
  t.needsUpdate = true;
  return t;
}

/** The café's own material with our colours in the place of its own. */
export function ours(own: THREE.Material, colours: THREE.DataTexture): THREE.Material {
  const m = own.clone();
  const mine = { value: colours };
  m.onBeforeCompile = (s, r) => {
    own.onBeforeCompile(s, r);
    s.uniforms.spPalette = mine;
  };
  m.customProgramCacheKey = () => own.customProgramCacheKey(); // the café's own program: only its colours are ours
  return m;
}

type Spot = readonly [number, number, number];

/** Triangles whose corners' light is still to come: place, facing, metres along and across the grain, made of, how open they lie. */
export class Shape {
  readonly p: number[] = [];
  readonly n: number[] = [];
  readonly g: number[] = [];
  readonly c: number[] = [];
  readonly o: number[] = [];
  /** Lies flat on what it is on: takes that one's own light */
  readonly flat: number[] = [];
  /** Three corners a triangle, against the clock as seen from its front */
  readonly i: number[] = [];

  corner(x: number, y: number, z: number, nx: number, ny: number, nz: number, made: number, u = 0, v = 0, open = 1, flat = 0): number {
    this.p.push(x, y, z);
    this.n.push(nx, ny, nz);
    this.g.push(u, v);
    this.o.push(open);
    this.flat.push(flat);
    return this.c.push(made) - 1;
  }

  /** A flat face with corners a b c d in turn (seen from its front, against the clock), facing n. */
  face(q: readonly Spot[], n: Spot, made: number, open: number | ((p: Spot) => number) = 1, flat = 0): void {
    const along = Math.abs(n[1]) > 0.7 ? 0 : Math.abs(n[0]) > 0.7 ? 2 : 0;
    const over = Math.abs(n[1]) > 0.7 ? 2 : 1;
    const [a, b, c, d] = q.map((p) => this.corner(p[0], p[1], p[2], n[0], n[1], n[2], made, p[along] + 1, p[over] + 1, typeof open === 'number' ? open : open(p), flat));
    this.i.push(a, b, c);
    if (d !== undefined) this.i.push(a, c, d);
  }

  /** A box from a to b (each the lower and the upper side), without the sides named in `skip` ('-y +z'). */
  box(a: Spot, b: Spot, made: number, open = 1, skip = ''): void {
    const [x, y, z] = [[a[0], b[0]], [a[1], b[1]], [a[2], b[2]]];
    for (const [name, n, q] of [
      ['+x', [1, 0, 0], [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]]], ['-x', [-1, 0, 0], [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]]],
      ['+y', [0, 1, 0], [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]]], ['-y', [0, -1, 0], [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]]],
      ['+z', [0, 0, 1], [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]]], ['-z', [0, 0, -1], [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]]],
    ] as [string, Spot, Spot[]][]) if (!skip.includes(name)) this.face(q.map(([i, j, k]): Spot => [x[i], y[j], z[k]]), n, made, open);
  }

  /** Another one moved by (x, y, z), turned about when `back`. */
  take(s: Shape, x: number, y: number, z: number, back = false): void {
    const k = back ? -1 : 1;
    const first = this.c.length;
    for (let i = 0; i < s.c.length; i++) {
      this.corner(s.p[3 * i] * k + x, s.p[3 * i + 1] + y, s.p[3 * i + 2] * k + z, s.n[3 * i] * k, s.n[3 * i + 1], s.n[3 * i + 2] * k, s.c[i], s.g[2 * i], s.g[2 * i + 1], s.o[i], s.flat[i]);
    }
    for (const v of s.i) this.i.push(first + v);
  }

  /** Another one, moved and turned by `m`. */
  put(s: Shape, m: THREE.Matrix4): void {
    const first = this.c.length;
    for (let i = 0; i < s.c.length; i++) {
      _v.set(s.p[3 * i], s.p[3 * i + 1], s.p[3 * i + 2]).applyMatrix4(m);
      _n.set(s.n[3 * i], s.n[3 * i + 1], s.n[3 * i + 2]).transformDirection(m);
      this.corner(_v.x, _v.y, _v.z, _n.x, _n.y, _n.z, s.c[i], s.g[2 * i], s.g[2 * i + 1], s.o[i], s.flat[i]);
    }
    for (const v of s.i) this.i.push(first + v);
  }

  /** The same lying along x instead of along z. */
  along(): Shape {
    const s = new Shape();
    for (let i = 0; i < this.c.length; i++) s.corner(this.p[3 * i + 2], this.p[3 * i + 1], -this.p[3 * i], this.n[3 * i + 2], this.n[3 * i + 1], -this.n[3 * i], this.c[i], this.g[2 * i], this.g[2 * i + 1], this.o[i]);
    s.i.push(...this.i);
    return s;
  }
}

/** Something round lying along z: rings [z, radius], smooth or with flat sides. */
export function lathe(s: Shape, rings: readonly (readonly [number, number])[], sides: number, made: number, open: (z: number) => number = () => 1, flat = false): void {
  const step = (2 * Math.PI) / sides;
  for (let k = 0; k + 1 < rings.length; k++) {
    const [[z0, r0], [z1, r1]] = [rings[k], rings[k + 1]];
    const l = Math.hypot(z1 - z0, r1 - r0), nz = (r0 - r1) / l, nr = (z1 - z0) / l;
    if (!l) continue;
    const c = (z: number, r: number, t: number, f: number) => s.corner(Math.cos(t) * r, Math.sin(t) * r, z, Math.cos(f) * nr, Math.sin(f) * nr, nz, made, z + 1.2, t * 0.0165 + 0.2, open(z));
    let was: [number, number] | null = null;
    for (let i = 0; i < sides; i++) {
      const [a, b] = [i * step, (i + 1) * step];
      const mid = (a + b) / 2;
      const [p, q] = !flat && was ? was : [c(z0, r0, a, flat ? mid : a), c(z1, r1, a, flat ? mid : a)];
      const [u, v] = [c(z0, r0, b, flat ? mid : b), c(z1, r1, b, flat ? mid : b)];
      s.i.push(p, u, v, p, v, q);
      was = [u, v];
    }
  }
}

/** The way from `a` to `b` for something that lies along z (lathe): its z = 0 at a. */
export function toward(a: Spot, b: Spot): THREE.Matrix4 {
  _v.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
  return new THREE.Matrix4().compose(new THREE.Vector3(...a), new THREE.Quaternion().setFromUnitVectors(_z, _v), new THREE.Vector3(1, 1, 1));
}

/** A shape for the graphics chip, laid out as the café's things are; `lay` puts the light on corner `i` into its bytes. `grain`: m a step of its metres (spGrain); `room`: which of the café's rooms it is in. */
export function dressed(s: Shape, grain: number, room: number, lay: (i: number, lit: Uint8Array, more: Uint8Array) => void): THREE.BufferGeometry {
  const n = s.c.length;
  const g = new THREE.BufferGeometry();
  const normal = new Int8Array(n * 4), along = new Uint16Array(n * 2), lit = new Uint8Array(n * 4), more = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < 3; k++) normal[4 * i + k] = Math.round(s.n[3 * i + k] * 127);
    for (let k = 0; k < 2; k++) along[2 * i + k] = Math.max(0, Math.round(s.g[2 * i + k] / grain));
    lay(i, lit, more);
    more[4 * i + 2] = s.c[i];
    more[4 * i + 3] = room;
  }
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(s.p), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(normal, 4, true));
  g.setAttribute('grain', new THREE.BufferAttribute(along, 2, true));
  g.setAttribute('lit', new THREE.BufferAttribute(lit, 4, true));
  g.setAttribute('more', new THREE.BufferAttribute(more, 4, true));
  g.setIndex(s.i);
  g.computeBoundingSphere();
  return g;
}

/** The light round a place in a café's room: what fell on the faces near it, towards each of six sides (the lamps' red, green and blue, the sky's, the flames', the sun's off the floor). */
export class LightRound {
  room = 0;
  private readonly e = new Float32Array(6 * 6);

  /** `g`: the room's mesh, `to`: from it to the plan (x, y, z) is on; `reach` m round it. */
  constructor(g: THREE.BufferGeometry, to: THREE.Matrix4, [x, y, z]: Spot, reach: number) {
    const { position: pos, normal, lit, more } = g.attributes as Record<string, THREE.BufferAttribute>;
    const m = to.elements, p = pos.array, n = normal.array, l = lit.array, q = more.array;
    const [sp, sn, sl, sq] = [pos.itemSize, normal.itemSize, lit.itemSize, more.itemSize];
    const w = new Float32Array(6), one = new Float32Array(6), all = new Float32Array(6);
    let sum = 0;
    for (let i = 0; i < pos.count; i++) {
      const [a, b, c] = [p[i * sp], p[i * sp + 1], p[i * sp + 2]];
      const [dx, dy, dz] = [m[0] * a + m[4] * b + m[8] * c + m[12] - x, m[1] * a + m[5] * b + m[9] * c + m[13] - y, m[2] * a + m[6] * b + m[10] * c + m[14] - z];
      const d = dx * dx + dy * dy + dz * dz;
      if (d > reach * reach) continue;
      const near = 1 / (0.01 + d);
      const [u, v, t] = [n[i * sn] / 127, n[i * sn + 1] / 127, n[i * sn + 2] / 127];
      const [nx, ny, nz] = [m[0] * u + m[4] * v + m[8] * t, m[1] * u + m[5] * v + m[9] * t, m[2] * u + m[6] * v + m[10] * t];
      for (let k = 0; k < 4; k++) one[k] = (l[i * sl + k] / 255) ** 2;
      one[4] = (q[i * sq] / 255) ** 2;
      one[5] = (q[i * sq + 1] / 255) ** 2;
      this.room = q[i * sq + 3];
      sum += near;
      for (let k = 0; k < 6; k++) all[k] += near * one[k];
      [nx, -nx, ny, -ny, nz, -nz].forEach((f, s) => {
        if (f < 0.2) return;
        w[s] += near * f * f;
        for (let k = 0; k < 6; k++) this.e[s * 6 + k] += near * f * f * one[k];
      });
    }
    for (let s = 0; s < 6; s++) for (let k = 0; k < 6; k++) this.e[s * 6 + k] = w[s] ? this.e[s * 6 + k] / w[s] : all[k] / Math.max(1e-9, sum);
  }

  /** What falls on a face that looks (nx, ny, nz), dimmed by `ao`: into the corner's bytes at `o`. */
  lay(nx: number, ny: number, nz: number, ao: number, lit: Uint8Array, more: Uint8Array, o: number): void {
    const [a, b, c] = [nx > 0 ? 0 : 1, ny > 0 ? 2 : 3, nz > 0 ? 4 : 5];
    for (let k = 0; k < 6; k++) {
      const v = nx * nx * this.e[a * 6 + k] + ny * ny * this.e[b * 6 + k] + nz * nz * this.e[c * 6 + k];
      const byte = Math.min(255, Math.round(255 * Math.sqrt(v * ao)));
      if (k < 4) lit[o + k] = byte;
      else more[o + k - 4] = byte;
    }
  }

  /** A shape with this light on it. */
  dress(s: Shape, grain: number): THREE.BufferGeometry {
    return dressed(s, grain, this.room, (i, lit, more) => this.lay(s.n[3 * i], s.n[3 * i + 1], s.n[3 * i + 2], s.o[i], lit, more, 4 * i));
  }
}

/** The triangles of a room's mesh (where each begins in its index) with a corner within `far` m of a place on the plan (`to`: from the mesh to it): for `lifted`. */
export function near(from: THREE.Mesh, to: THREE.Matrix4, [x, y, z]: Spot, far: number): number[] {
  const ix = from.geometry.index, pos = from.geometry.attributes.position as THREE.BufferAttribute | undefined;
  if (!ix || !pos?.array) return [];
  const m = to.elements, p = pos.array, a = ix.array, s = pos.itemSize, d = far * far;
  const got: number[] = [];
  for (let i = 0; i + 2 < ix.count; i += 3) {
    const j = a[i] * s, [u, v, w] = [p[j], p[j + 1], p[j + 2]];
    if ((m[0] * u + m[4] * v + m[8] * w + m[12] - x) ** 2 + (m[1] * u + m[5] * v + m[9] * w + m[13] - y) ** 2 + (m[2] * u + m[6] * v + m[10] * w + m[14] - z) ** 2 < d) got.push(i);
  }
  return got;
}

/**
 * Something of the café's own taken out of its room's mesh, to move on its own: the triangles `among` these that `takes`
 * says (their corners on the plan, `to`: from the mesh to it). Its corners keep all they have, its light among it. Null: nothing there.
 */
export function lifted(from: THREE.Mesh, to: THREE.Matrix4, among: readonly number[], takes: (corners: readonly THREE.Vector3[]) => boolean): THREE.BufferGeometry | null {
  const g = from.geometry, ix = g.index, pos = g.attributes.position as THREE.BufferAttribute | undefined;
  if (!ix || !pos?.array) return null;
  const at = new Map<number, number>();
  const index: number[] = [];
  for (const i of among) {
    for (let k = 0; k < 3; k++) _t[k].fromBufferAttribute(pos, ix.array[i + k]).applyMatrix4(to);
    if (!takes(_t)) continue;
    for (let k = 0; k < 3; k++) {
      const v = ix.array[i + k];
      if (!at.has(v)) at.set(v, at.size);
      index.push(at.get(v)!);
    }
  }
  if (!index.length) return null;
  const out = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(g.attributes) as [string, THREE.BufferAttribute][]) {
    const Kind = a.array.constructor as new (n: number) => THREE.TypedArray;
    const to_ = new Kind(at.size * a.itemSize);
    for (const [v, n] of at) for (let k = 0; k < a.itemSize; k++) to_[n * a.itemSize + k] = a.array[v * a.itemSize + k];
    out.setAttribute(name, new THREE.BufferAttribute(to_, a.itemSize, a.normalized));
  }
  out.setIndex(index);
  out.computeBoundingSphere();
  return out;
}

const _v = new THREE.Vector3();
const _n = new THREE.Vector3();
const _z = new THREE.Vector3(0, 0, 1);
const _t = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
