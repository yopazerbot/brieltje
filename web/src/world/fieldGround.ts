import * as THREE from 'three';
import { fieldRelief, fieldToday, type FieldToday } from './fields';
import { pushNormal } from './groundSheet';
import { blockMaterial } from './houseMeshes';
import type { DipSpec, Prism } from './houseData';
import { FieldPlants } from './fieldPlants';
import { areaOf, inside, type Area, type Ring } from './pasturePlan';
import { reflectionSkips } from './reflections';
import { snowCover } from './snowCover';
import { terrain } from './terrain';
import type { GroundShadeUniforms } from './undergrowth';

/**
 * The earth of the fields round you, standing up: the plough's ridges with their clods, the rough ground between maize
 * stubble, a drilled field's crumbs. The fields' shader (world/fields.ts) draws their rows on a level sheet; from a rider's
 * or a walker's eyes that is a printed cloth. Big games lay a finer mesh over the ground close by and let it sink into the
 * plain one further off; so does this. It is drawn with the field's own material, which goes on colouring it, so there is no
 * edge to see: only the corners carry how high they stand (`fieldLift`) and the vertex shader lets them down with distance.
 *
 * Squares of 4 m along each field's own rows, in three finenesses by distance, each in a fixed place of one mesh per
 * fineness: three draw calls. A square is worked out as you come near (a few milliseconds a frame, the nearest first), from
 * the data and the day alone: the same for everyone. The rows' own light and shade stays the shader's; the corners' normals
 * only add the clods'. Nothing to walk against: a boot sinks a few centimetres into it, as in a field.
 *
 * Medium and up, never on phones: this module is only fetched there.
 */

/** m: a square's side, twelve furrows of the plough (world/fields.ts: 34 cm). */
export const SIDE = 4.08;
/** The level sheet lies up to 2 cm over its height (world/houseMeshes.ts SOIL): this is over it everywhere. */
const OVER = 0.022;

/** How rough a field is (m): its ridges over the furrows, large clods (some 25 cm), small ones (5 to 12 cm). */
interface Rough { ridge: number; large: number; small: number }
/** By what stands on it today; null: covered, no earth to see. */
export function roughness(f: FieldToday): Rough | null {
  switch (f.kind) {
    case 1: return f.worked > 0.5 ? { ridge: 0.012, large: 0.022, small: 0.03 } : { ridge: 0.075, large: 0.05, small: 0.05 };
    case 2: return { ridge: 0.012, large: 0.022, small: 0.026 };
    case 3: return f.grow < 0.5 ? { ridge: 0, large: 0.012, small: 0.02 } : null;
    case 4: return { ridge: 0, large: 0.018, small: 0.024 };
    case 6: return { ridge: 0.09, large: 0.015, small: 0.02 };
    case 11: return { ridge: 0, large: 0.012, small: 0.016 };
    default: return null;
  }
}

/** Clods scattered over a tile that repeats: how high the earth stands, 0 to about 1. */
export class Clods {
  private data: Float32Array;
  constructor(readonly side: number, private n: number, count: number, from: number, to: number, seed: number) {
    let s = seed;
    const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    this.data = new Float32Array(n * n);
    const px = n / side;
    for (let k = 0; k < count; k++) {
      const size = from + (to - from) * rand() ** 2.2, r = size * px, cx = rand() * n, cz = rand() * n;
      const turn = rand() * Math.PI, c = Math.cos(turn), d = Math.sin(turn), long = 0.65 + 0.35 * rand();
      // Broken earth has faces: three pairs of sides, a flattish top that tips one way.
      const tip = [(rand() - 0.5) * 0.7, (rand() - 0.5) * 0.7], high = (0.55 + 0.45 * rand()) * (size / to);
      for (let j = Math.ceil(cz - r); j <= cz + r; j++) for (let i = Math.ceil(cx - r); i <= cx + r; i++) {
        const x = (i - cx) / r, z = (j - cz) / r, u = (x * c + z * d) / long, v = z * c - x * d;
        const out = Math.max(Math.abs(u), Math.abs(v), Math.abs(u + v) * 0.74, Math.abs(u - v) * 0.7);
        if (out >= 1) continue;
        const h = high * Math.min(1, (1 - out) * 2.4) * (1 + tip[0] * u + tip[1] * v);
        const at = (((j % n) + n) % n) * n + (((i % n) + n) % n);
        if (h > this.data[at]) this.data[at] = h;
      }
    }
  }
  at(x: number, z: number): number {
    const n = this.n, u = (x / this.side) * n, v = (z / this.side) * n, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j;
    const i0 = ((i % n) + n) % n, j0 = (((j % n) + n) % n) * n, i1 = (i0 + 1) % n, j1 = (j0 + n) % (n * n), D = this.data;
    return (D[j0 + i0] * (1 - a) + D[j0 + i1] * a) * (1 - b) + (D[j1 + i0] * (1 - a) + D[j1 + i1] * a) * b;
  }
}
// Two tiles of each, whose sides never meet, so no clod comes back at a stride's distance.
const large = [new Clods(5.3, 160, 170, 0.09, 0.2, 4177), new Clods(7.1, 200, 260, 0.08, 0.17, 911)];
const small = [new Clods(2.3, 160, 420, 0.03, 0.075, 2239), new Clods(3.1, 200, 620, 0.03, 0.065, 7001)];

/**
 * How high the earth stands at (along, across) m in the field's own frame, into `out`: the ridge and the large clods, and
 * the small ones on top.
 */
export function earth(f: FieldToday, rough: Rough, along: number, across: number, out: [number, number]): [number, number] {
  const s = across / f.spacing, off = (s - Math.floor(s) - 0.5) * 2, wave = 0.5 + 0.5 * Math.cos(off * Math.PI); // 1 on a row's middle
  const uneven = 0.82 + 0.18 * Math.sin(along * 1.9 + Math.floor(s) * 2.4) * Math.sin(along * 0.83 - Math.floor(s) * 1.1);
  const big = Math.max(large[0].at(along, across), 0.9 * large[1].at(across + 1.7, along)) * (0.55 + 0.45 * wave);
  const bits = Math.max(small[0].at(along, across), 0.95 * small[1].at(across, along + 0.9));
  out[0] = OVER + rough.ridge * wave * uneven + rough.large * big;
  out[1] = rough.small * bits;
  return out;
}

interface Plot { area: Area; today: FieldToday; rough: Rough; y: number; tint: THREE.Color; id: number }

/** A fineness: squares cut in `across` by `along` pieces, and how many of them at most. */
interface Fine { across: number; along: number; most: number }
/** Per preset: from and to where the earth sinks away, and the small clods; how far the finest and the middle squares reach; the squares. */
const PRESETS: Record<string, { reach: [number, number, number, number]; to: [number, number]; fine: [Fine, Fine, Fine] }> = {
  medium: { reach: [9, 15, 3.5, 6], to: [5, 10], fine: [{ across: 48, along: 48, most: 16 }, { across: 48, along: 20, most: 30 }, { across: 24, along: 8, most: 60 }] },
  high: { reach: [15, 26, 5.5, 9], to: [7.5, 15], fine: [{ across: 72, along: 72, most: 26 }, { across: 48, along: 24, most: 64 }, { across: 24, along: 10, most: 150 }] },
  ultra: { reach: [20, 36, 7.5, 12], to: [10.5, 20], fine: [{ across: 72, along: 80, most: 44 }, { across: 48, along: 28, most: 110 }, { across: 24, along: 12, most: 260 }] },
};
/** ms a frame may spend working out squares. */
const WORK_MS = 2.5;
/** m between two heights for the slope at a corner of a coarser square. */
const NEXT = 0.05;
/** m the eye moves before the squares round it are looked at again. */
const MOVE = 0.8;
/** m over the ground up to which there is anything to see of it. */
const HIGH = 14;

/** One fineness: its squares in fixed places of one mesh. */
class Layer {
  readonly mesh: THREE.Mesh;
  readonly corners: number;
  private free: number[] = [];
  readonly at = new Map<string, number>();
  private g = new THREE.BufferGeometry();
  readonly position: Float32Array;
  readonly normal: Int8Array;
  readonly uv: Float32Array;
  readonly color: Float32Array;
  readonly row: Int8Array;
  readonly lift: Float32Array;

  constructor(readonly fine: Fine, material: THREE.Material, name: string) {
    const [m, n] = [fine.across + 1, fine.along + 1], per = (this.corners = m * n), all = per * fine.most;
    const index = new Uint32Array(fine.across * fine.along * 6 * fine.most);
    let k = 0;
    for (let q = 0; q < fine.most; q++) for (let j = 0; j < fine.along; j++) for (let i = 0; i < fine.across; i++) {
      const a = q * per + j * m + i, b = a + 1, c = a + m, d = c + 1;
      // Across goes left of along: this way round they face up. Every other square cut the other way, so no comb shows.
      if ((i + j) & 1) index.set([a, b, d, a, d, c], k);
      else index.set([a, b, c, b, d, c], k);
      k += 6;
    }
    this.g.setIndex(new THREE.BufferAttribute(index, 1));
    const put = <T extends Float32Array | Int8Array>(what: string, data: T, size: number): T => {
      this.g.setAttribute(what, new THREE.BufferAttribute(data, size, data instanceof Int8Array).setUsage(THREE.DynamicDrawUsage));
      return data;
    };
    this.position = put('position', new Float32Array(all * 3).fill(-999), 3);
    this.normal = put('normal', new Int8Array(all * 4), 4);
    this.uv = put('uv', new Float32Array(all * 2), 2);
    this.color = put('color', new Float32Array(all * 3), 3);
    this.row = put('row', new Int8Array(all * 4), 4);
    this.lift = put('fieldLift', new Float32Array(all * 4), 4);
    for (let q = fine.most - 1; q >= 0; q--) this.free.push(q);
    this.mesh = new THREE.Mesh(this.g, material);
    this.mesh.name = `field ground ${name}`;
    this.mesh.frustumCulled = false; // spread round the eye
    this.mesh.receiveShadow = true;
    this.mesh.userData.ignoreRay = true;
    this.mesh.raycast = () => {};
    this.mesh.visible = false;
  }

  /** A place for this square; null when all are taken. */
  take(key: string): number | null {
    const q = this.free.pop();
    if (q === undefined) return null;
    this.at.set(key, q);
    return q;
  }

  /** The square is written: to the chip. */
  sent(q: number): void {
    for (const [name, a] of Object.entries(this.g.attributes)) {
      if (name === 'color' && !this.fresh.has(q)) continue;
      (a as THREE.BufferAttribute).addUpdateRange(q * this.corners * a.itemSize, this.corners * a.itemSize);
      (a as THREE.BufferAttribute).needsUpdate = true;
    }
    this.fresh.delete(q);
  }
  /** Places whose colour was written. */
  readonly fresh = new Set<number>();

  drop(key: string): void {
    const q = this.at.get(key);
    if (q === undefined) return;
    this.at.delete(key);
    this.free.push(q);
    const from = q * this.corners * 3;
    this.position.fill(-999, from, from + this.corners * 3); // all on one spot under the ground: nothing to draw
    const a = this.g.attributes.position as THREE.BufferAttribute;
    a.addUpdateRange(from, this.corners * 3);
    a.needsUpdate = true;
  }

  dispose(): void {
    this.g.dispose();
  }
}

export interface FieldPiece { prisms?: Prism[]; dips?: DipSpec[] }

export class FieldGround {
  readonly group = new THREE.Group();
  private plots: Plot[] = [];
  private near = new Map<string, Plot[]>();
  private clear = new Map<string, Area[]>();
  private layers: Layer[] = [];
  private material: THREE.Material;
  private quality = '';
  private last = new THREE.Vector3(Infinity, 0, 0);
  private waiting: { key: string; d: number; plot: Plot; i: number; j: number; level: number }[] = [];

  /** What grows on them, or is left of it. */
  readonly plants: FieldPlants;
  private earth = new THREE.Group();

  constructor(private renderer: THREE.WebGLRenderer, shade: GroundShadeUniforms) {
    this.group.name = 'field ground';
    this.plants = new FieldPlants(shade, (x, z, r) => this.plotsNear(x, z, r), (x, z, r) => this.coversNear(x, z, r));
    this.group.add(this.earth, this.plants.group);
    this.material = blockMaterial('field_soil', renderer).material;
    reflectionSkips.objects.add(this.group);
  }

  /** A piece of the data: its fields, and what lies over them (roads, paving, water, buildings). */
  add(piece: FieldPiece): void {
    for (const p of piece.prisms ?? []) {
      const rings = p.p as Ring[];
      if (!(rings[0]?.length > 2)) continue;
      const today = fieldToday(p);
      if (!today) {
        if (p.m !== 'forest') this.index(this.clear, areaOf(rings, p.y1 - p.y0 > 0.5 ? 0.3 : 0.12));
        continue;
      }
      const rough = roughness(today);
      if (!rough) continue;
      const plot = { area: areaOf(rings, 0), today, rough, y: p.y1, tint: blockMaterial(p.m, this.renderer).tint, id: this.plots.length };
      this.plots.push(plot);
      this.index(this.near, plot.area, plot);
    }
    for (const d of piece.dips ?? []) this.index(this.clear, areaOf([d.rim as Ring], 0.4));
    this.again();
  }

  private index<T>(map: Map<string, T[]>, a: Area, what = a as T): void {
    for (let i = Math.floor((a.box[0] - a.margin) / 32); i <= Math.floor((a.box[2] + a.margin) / 32); i++) {
      for (let j = Math.floor((a.box[1] - a.margin) / 32); j <= Math.floor((a.box[3] + a.margin) / 32); j++) {
        const list = map.get(`${i},${j}`);
        if (list) list.push(what);
        else map.set(`${i},${j}`, [what]);
      }
    }
  }

  private plotsNear(x: number, z: number, r: number): Set<Plot> {
    const found = new Set<Plot>();
    for (let i = Math.floor((x - r) / 32); i <= Math.floor((x + r) / 32); i++) {
      for (let j = Math.floor((z - r) / 32); j <= Math.floor((z + r) / 32); j++) for (const p of this.near.get(`${i},${j}`) ?? []) found.add(p);
    }
    return found;
  }

  private coversNear(x: number, z: number, r: number): Area[] {
    const found: Area[] = [];
    for (let i = Math.floor((x - r) / 32); i <= Math.floor((x + r) / 32); i++) {
      for (let j = Math.floor((z - r) / 32); j <= Math.floor((z + r) / 32); j++) for (const a of this.clear.get(`${i},${j}`) ?? []) if (!found.includes(a) && inside(x, z, a, r + a.margin)) found.push(a);
    }
    return found;
  }

  private again(): void {
    this.plants.again();
    for (const l of this.layers) for (const key of [...l.at.keys()]) l.drop(key);
    this.waiting = [];
    this.last.set(Infinity, 0, 0);
  }

  setQuality(quality: string, phone: boolean): void {
    const q = phone || quality === 'low' ? '' : PRESETS[quality] ? quality : 'high';
    if (q === this.quality) return;
    this.quality = q;
    for (const l of this.layers) {
      this.earth.remove(l.mesh);
      l.dispose();
    }
    this.layers = q ? PRESETS[q].fine.map((f, k) => new Layer(f, this.material, ['near', 'middle', 'far'][k])) : [];
    for (const l of this.layers) this.earth.add(l.mesh);
    this.plants.setQuality(q);
    if (q) fieldRelief.reach.value.fromArray(PRESETS[q].reach);
    this.again();
  }

  /** Each frame: which squares lie round the eye, and a few of the missing ones worked out. */
  update(eye: THREE.Vector3): void {
    if (!this.quality) return;
    const low = eye.y - terrain.height(eye.x, eye.z) < HIGH;
    this.plants.update(eye);
    this.earth.visible = low && snowCover.value < 0.98;
    if (!this.earth.visible) return;
    fieldRelief.up.value = 1 - snowCover.value; // under the snow's own cover the ground is level
    if (Math.hypot(eye.x - this.last.x, eye.z - this.last.z) >= MOVE) {
      this.last.copy(eye);
      this.look(eye);
    }
    const start = performance.now();
    while (this.waiting.length) {
      const w = this.waiting.pop()!, layer = this.layers[w.level], q = layer.take(w.key);
      if (q === null) continue;
      this.build(layer, q, w.plot, w.i, w.j);
      for (const l of this.layers) if (l !== layer) l.drop(w.key); // the square as it was till now
      if (performance.now() - start > WORK_MS) break;
    }
    for (const l of this.layers) l.mesh.visible = l.at.size > 0;
  }

  private look(eye: THREE.Vector3): void {
    const { reach, to } = PRESETS[this.quality], far = reach[1], half = SIDE / 2;
    const wanted = new Map<string, number>();
    this.waiting = [];
    for (const plot of this.plotsNear(eye.x, eye.z, far)) {
      const { dir, perp } = plot.today, a = eye.x * dir[0] + eye.z * dir[1], c = eye.x * perp[0] + eye.z * perp[1];
      for (let i = Math.floor((a - far) / SIDE); i <= Math.floor((a + far) / SIDE); i++) {
        for (let j = Math.floor((c - far) / SIDE); j <= Math.floor((c + far) / SIDE); j++) {
          const da = (i + 0.5) * SIDE - a, dc = (j + 0.5) * SIDE - c;
          const d = Math.hypot(Math.max(0, Math.abs(da) - half), Math.max(0, Math.abs(dc) - half)); // to its nearest side
          if (d > far) continue;
          const x = eye.x + dir[0] * da + perp[0] * dc, z = eye.z + dir[1] * da + perp[1] * dc;
          if (!inside(x, z, plot.area, half * Math.SQRT2)) continue;
          const key = `${plot.id}|${i}|${j}`, was = this.layers.findIndex((l) => l.at.has(key));
          let level = d < to[0] - half ? 0 : d < to[1] - half ? 1 : 2;
          if (was >= 0 && was < level && d < (to[was] ?? far) - half + 1) level = was; // no to and fro at the border
          wanted.set(key, level);
          if (was !== level) this.waiting.push({ key, d, plot, i, j, level });
        }
      }
    }
    for (const l of this.layers) for (const key of [...l.at.keys()]) if (!wanted.has(key)) l.drop(key);
    this.waiting.sort((p, q) => q.d - p.d);
  }

  private heights = new Float32Array(0);
  /** One square written into its place. */
  private build(layer: Layer, q: number, plot: Plot, i: number, j: number): void {
    const { across: nc, along: na } = layer.fine, { dir, perp, code } = plot.today, wide = nc + 3;
    const [stepC, stepA] = [SIDE / nc, SIDE / na], fine = layer === this.layers[0];
    if (this.heights.length < wide * (na + 3)) this.heights = new Float32Array(wide * (na + 3));
    const H = this.heights, e: [number, number] = [0, 0], x0 = i * SIDE, z0 = j * SIDE;
    // Is any of it at the field's edge, or under something? Most squares lie free.
    const half = SIDE / 2, cx = dir[0] * (x0 + half) + perp[0] * (z0 + half), cz = dir[1] * (x0 + half) + perp[1] * (z0 + half), r = half * Math.SQRT2 + 0.1;
    const over = this.coversNear(cx, cz, r);
    const whole = inside(cx, cz, plot.area) && !nearEdge(cx, cz, plot.area, r + 0.35);
    // The clods' heights with one more all round, for their light: the rows' own slope is the shader's. A coarser square's
    // corners lie too far apart for that: there the slope is measured at the corner itself.
    const flat = { ...plot.rough, ridge: 0 };
    const bare = (a: number, c: number) => (earth(plot.today, flat, a, c, e), e[0] + e[1]);
    if (fine) for (let k = -1; k <= na + 1; k++) for (let l = -1; l <= nc + 1; l++) {
      H[(k + 1) * wide + l + 1] = bare(x0 + k * stepA, z0 + l * stepC);
    }
    const n: number[] = [];
    let v = q * layer.corners;
    for (let k = 0; k <= na; k++) for (let l = 0; l <= nc; l++, v++) {
      const a = x0 + k * stepA, c = z0 + l * stepC, x = dir[0] * a + perp[0] * c, z = dir[1] * a + perp[1] * c;
      let free = 1;
      if (!whole) free = !inside(x, z, plot.area) ? 0 : Math.min(1, edge(x, z, plot.area, 0.35) / 0.35);
      if (free > 0 && over.some((o) => inside(x, z, o, o.margin))) free = 0;
      layer.position[v * 3] = x;
      layer.position[v * 3 + 1] = terrain.height(x, z) + plot.y - (free ? 0 : 0.12);
      layer.position[v * 3 + 2] = z;
      layer.uv[v * 2] = x;
      layer.uv[v * 2 + 1] = -z;
      if (free) {
        earth(plot.today, plot.rough, a, c, e);
        layer.lift[v * 4] = 0.003 + (e[0] - 0.003) * free;
        layer.lift[v * 4 + 1] = e[1] * free;
        const at = (k + 1) * wide + l + 1, here = fine ? 0 : bare(a, c);
        const ga = (fine ? (H[at + wide] - H[at - wide]) / (2 * stepA) : (bare(a + NEXT, c) - here) / NEXT) * free;
        const gc = (fine ? (H[at + 1] - H[at - 1]) / (2 * stepC) : (bare(a, c + NEXT) - here) / NEXT) * free;
        layer.lift[v * 4 + 2] = dir[0] * ga + perp[0] * gc;
        layer.lift[v * 4 + 3] = dir[1] * ga + perp[1] * gc;
      } else layer.lift.fill(0, v * 4, v * 4 + 4);
      n.length = 0;
      pushNormal(n, x, z);
      layer.normal[v * 4] = Math.round(n[0] * 127);
      layer.normal[v * 4 + 1] = Math.round(n[1] * 127);
      layer.normal[v * 4 + 2] = Math.round(n[2] * 127);
      layer.color[v * 3] = plot.tint.r;
      layer.color[v * 3 + 1] = plot.tint.g;
      layer.color[v * 3 + 2] = plot.tint.b;
      layer.row.set(code, v * 4);
    }
    layer.fresh.add(q);
    layer.sent(q);
  }

  /** How many squares of each fineness lie there now, and how many wait (for the dev tools). */
  stats(): { squares: number[]; waiting: number; plots: number; plants: Record<string, number[]> } {
    return { plants: this.plants.stats(), squares: this.layers.map((l) => l.at.size), waiting: this.waiting.length, plots: this.plots.length };
  }
}

/** m from (x, z) to the nearest side of the area, at most `most`. */
function edge(x: number, z: number, a: Area, most: number): number {
  let best = most * most;
  for (const ring of a.rings) for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, az] = ring[j], ex = ring[i][0] - ax, ez = ring[i][1] - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1)));
    best = Math.min(best, (ax + ex * t - x) ** 2 + (az + ez * t - z) ** 2);
  }
  return Math.sqrt(best);
}
const nearEdge = (x: number, z: number, a: Area, m: number): boolean => edge(x, z, a, m) < m;
