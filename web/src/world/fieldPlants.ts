import * as THREE from 'three';
import { fieldRelief, type FieldToday } from './fields';
import { plantMaterial } from './pasture';
import { inside, type Area } from './pasturePlan';
import { reflectionSkips } from './reflections';
import { terrain } from './terrain';
import type { GroundShadeUniforms } from './undergrowth';

/**
 * What stands on the open fields, near you: the stubs a maize harvester leaves, with the leaves it dropped between them, the
 * shoots of winter grain in their drilled rows, leeks on their ridges. The fields' shader (world/fields.ts) draws them flat
 * for the distance; this stands on it, on the same rows, and grows into the ground towards the edge of its reach.
 *
 * In patches of a few rows, instanced, in three finenesses by distance, all with the meadows' own material (world/pasture.ts):
 * no program of its own. Where each patch stands follows from the field and its row number alone: the same for everyone.
 * No collision. Medium and up, never on phones (world/fieldGround.ts).
 */

export interface PlantPlot { area: Area; today: FieldToday; y: number; id: number }

type RGB = readonly [number, number, number];
const blend = (a: RGB, b: RGB, k: number): RGB => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
function numbers(seed: number): () => number {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}

/** Triangles being put together: along x a field's row, y up, z across. `out`: each corner's way from its blade's middle line (world/pasture.ts widens it far off). */
class Shape {
  private position: number[] = [];
  private normal: number[] = [];
  private color: number[] = [];
  private out: number[] = [];
  corner(p: RGB, o: RGB, n: RGB, c: RGB): void {
    this.position.push(p[0] + o[0], p[1] + o[1], p[2] + o[2]);
    this.out.push(...o);
    const l = Math.hypot(...n) || 1;
    this.normal.push(n[0] / l, n[1] / l, n[2] / l);
    this.color.push(...c);
  }
  /** A blade from (x, z): heading `a`, leaning `lean` and bending on by `droop`, `long` m, `wide` m at its foot, in `bends` pieces. */
  blade(x: number, y: number, z: number, a: number, lean: number, droop: number, long: number, wide: number, bends: number, low: RGB, mid: RGB, tip: RGB, blunt = 0.12): void {
    const [cx, cz] = [Math.cos(a), Math.sin(a)], step = long / 8;
    const way: RGB[] = [[x, y, z]];
    for (let k = 1; k <= 8; k++) {
      const tilt = lean + droop * ((k - 0.5) / 8), q = way[k - 1];
      way.push([q[0] + Math.sin(tilt) * cx * step, q[1] + Math.cos(tilt) * step, q[2] + Math.sin(tilt) * cz * step]);
    }
    const at = (t: number): RGB => way[Math.round(t * 8)];
    const across = (t: number, s: number): RGB => {
      const w = (wide / 2) * s * Math.max(blunt, 1 - t ** 1.6);
      return [-cz * w, 0, cx * w];
    };
    const tint = (t: number): RGB => (t < 0.5 ? blend(low, mid, t * 2) : blend(mid, tip, t * 2 - 1));
    const n: RGB = [cx * 0.35, 0.9, cz * 0.35];
    for (let k = 0; k < bends; k++) {
      const [t0, t1] = [k / bends, (k + 1) / bends];
      this.corner(at(t0), across(t0, -1), n, tint(t0));
      this.corner(at(t0), across(t0, 1), n, tint(t0));
      this.corner(at(t1), across(t1, 1), n, tint(t1));
      if (k + 1 < bends || blunt > 0.3) {
        this.corner(at(t0), across(t0, -1), n, tint(t0));
        this.corner(at(t1), across(t1, 1), n, tint(t1));
        this.corner(at(t1), across(t1, -1), n, tint(t1));
      }
    }
  }
  /** A dry leaf lying on the ground: `long` m, `wide` m at its middle, its way curving by `curl`, buckled up here and down there. */
  leaf(x: number, y: number, z: number, a: number, curl: number, long: number, wide: number, bends: number, buckle: number, c: RGB, rand: () => number): void {
    const pts: { p: RGB; o: RGB; n: RGB; c: RGB }[] = [];
    let [px, pz, way] = [x, z, a];
    for (let k = 0; k <= bends; k++) {
      const t = k / bends, w = (wide / 2) * Math.max(0.12, Math.sin(Math.PI * (0.12 + 0.8 * t)) ** 0.7), roll = (rand() - 0.5) * 1.3;
      const up = y + buckle * long * Math.abs(Math.sin(t * Math.PI * 1.5 + a)) * (k ? 1 : 0.3), tone = 0.78 + 0.44 * rand();
      pts.push({ p: [px, up, pz], o: [-Math.sin(way) * w * Math.cos(roll), Math.sin(roll) * w * 0.8, Math.cos(way) * w * Math.cos(roll)], n: [Math.sin(way) * Math.sin(roll) * 0.8, 1, -Math.cos(way) * Math.sin(roll) * 0.8], c: [c[0] * tone, c[1] * tone, c[2] * tone] });
      way += (curl / bends) * (0.5 + rand());
      px += (Math.cos(way) * long) / bends;
      pz += (Math.sin(way) * long) / bends;
    }
    for (let k = 0; k < bends; k++) {
      const [a0, a1] = [pts[k], pts[k + 1]], back = (o: RGB): RGB => [-o[0], -o[1], -o[2]];
      this.corner(a0.p, back(a0.o), a0.n, a0.c); this.corner(a0.p, a0.o, a0.n, a0.c); this.corner(a1.p, a1.o, a1.n, a1.c);
      this.corner(a0.p, back(a0.o), a0.n, a0.c); this.corner(a1.p, a1.o, a1.n, a1.c); this.corner(a1.p, back(a1.o), a1.n, a1.c);
    }
  }
  /** A stub: a tube of `sides`, cut off on a slant, its pith showing. Two sides: a flat strip. */
  stub(x: number, z: number, high: number, r: number, lean: [number, number], sides: number, slant: number, foot: RGB, skin: RGB, pith: RGB): void {
    const top = (o: RGB): RGB => [x + lean[0] * high, high + (o[0] / r) * slant, z + lean[1] * high];
    const low: RGB = [x, -0.03, z];
    if (sides < 3) {
      // Lit round, as the tube is: each edge has its own side's light. Paler than the tube: no bright cut end to see.
      const pale: RGB = [skin[0] * 1.35, skin[1] * 1.35, skin[2] * 1.35], dim = blend(foot, pale, 0.45);
      for (const q of sides < 2 ? [Math.PI / 4] : [0.4, 1.97]) {
        const o: RGB = [Math.cos(q) * r, 0, Math.sin(q) * r], m: RGB = [-o[0], 0, -o[2]], t: RGB = [x + lean[0] * high, high, z + lean[1] * high];
        const [no, nm]: [RGB, RGB] = [[Math.cos(q), 0.5, Math.sin(q)], [-Math.cos(q), 0.5, -Math.sin(q)]];
        this.corner(low, o, no, dim); this.corner(low, m, nm, dim); this.corner(t, m, nm, pale);
        this.corner(low, o, no, dim); this.corner(t, m, nm, pale); this.corner(t, o, no, pale);
      }
      return;
    }
    for (let k = 0; k < sides; k++) {
      const [a, b] = [(k / sides) * Math.PI * 2, ((k + 1) / sides) * Math.PI * 2];
      const [oa, ob]: [RGB, RGB] = [[Math.cos(a) * r, 0, Math.sin(a) * r], [Math.cos(b) * r, 0, Math.sin(b) * r]];
      const [na, nb]: [RGB, RGB] = [[Math.cos(a), 0.35, Math.sin(a)], [Math.cos(b), 0.35, Math.sin(b)]];
      const [ta, tb] = [top(oa), top(ob)];
      this.corner(low, oa, na, foot); this.corner(ta, oa, na, skin); this.corner(tb, ob, nb, skin);
      this.corner(low, oa, na, foot); this.corner(tb, ob, nb, skin); this.corner(low, ob, nb, foot);
      const up: RGB = [-slant * 20, 1, 0];
      this.corner([x + lean[0] * high, high, z + lean[1] * high], [0, 0, 0], up, blend(pith, skin, 0.25)); this.corner(tb, ob, up, pith); this.corner(ta, oa, up, pith);
    }
  }
  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    for (const [name, data] of [['position', this.position], ['normal', this.normal], ['color', this.color], ['bladeOut', this.out]] as const) g.setAttribute(name, new THREE.Float32BufferAttribute(data, 3));
    return g;
  }
}

const EARTHY: RGB = [0.05, 0.036, 0.021], STRAW: RGB = [0.235, 0.178, 0.095], GREY: RGB = [0.165, 0.135, 0.09], PITH: RGB = [0.42, 0.36, 0.24], HUSK: RGB = [0.29, 0.232, 0.135];

/** A metre of a maize row: a stub every 16 cm, some missing, some pushed over by a wheel, and dry leaves between this row and the next. */
function stubble(level: number, seed: number): THREE.BufferGeometry {
  const rand = numbers(seed), s = new Shape();
  for (let k = 0; k < 6; k++) {
    const [gone, tall, fat, tone] = [rand(), rand(), rand(), rand()], x = (k + 0.5) / 6 - 0.5 + (rand() - 0.5) * 0.05, z = (rand() - 0.5) * 0.04, over = rand() < 0.14 ? 0.9 : 0.12;
    const lean: [number, number] = [(rand() - 0.5) * 2 * over, (rand() - 0.5) * 2 * over], turn = rand();
    if (gone < 0.07) continue;
    const skin = blend(blend(STRAW, GREY, tone), HUSK, tall * 0.4);
    s.stub(x, z, 0.12 + 0.12 * tall, (level ? 0.0135 : 0.0115) + 0.004 * fat, lean, level === 0 ? 6 : level === 1 ? 2 : 1, 0.008 + 0.01 * turn, EARTHY, skin, PITH);
    if (level === 0) {
      // The torn sheath of its lowest leaf, hanging, and the roots that prop it.
      if (turn > 0.35) s.blade(x, 0.05 + 0.05 * tall, z, turn * 12, 0.5, 1.9, 0.12 + 0.12 * fat, 0.022, 4, skin, HUSK, GREY, 0.3);
      for (let q = 0; q < 4; q++) s.blade(x, 0.028, z, q * 1.6 + turn * 4, 1.5, 1.1, 0.05, 0.006, 2, blend(EARTHY, STRAW, 0.5), EARTHY, EARTHY);
    }
  }
  const leaves = level === 0 ? 17 : level === 1 ? 10 : 5;
  for (let k = 0; k < leaves; k++) {
    const x = rand() - 0.5, z = (rand() - 0.5) * 0.72, a = rand() * Math.PI * 2, long = 0.1 + 0.34 * rand() ** 1.6, tone = blend(HUSK, blend(GREY, EARTHY, rand() * 0.7), rand());
    s.leaf(x, 0.022 + rand() * 0.012, z, a, (rand() - 0.5) * 2.6, long, (level === 2 ? 0.05 : 0.022) + 0.026 * rand(), level === 0 ? 5 : level === 1 ? 3 : 1, 0.05 + 0.1 * rand(), tone, rand);
  }
  return s.geometry();
}

const SHOOT: RGB = [0.05, 0.062, 0.024], GRAIN: RGB = [0.072, 0.112, 0.036], TIP: RGB = [0.12, 0.158, 0.056], YELLOW: RGB = [0.2, 0.165, 0.08];
/** m: along and across of a patch of grain, three drilled rows. */
const GRAIN_LONG = 0.42, GRAIN_ROWS = 3, GRAIN_ROW = 0.14;
/** m: how high the grain's models are. */
const GRAIN_HIGH = 0.09;
/** Young winter grain, a hand high: drawn higher as it comes on. */
function grain(level: number, seed: number): THREE.BufferGeometry {
  const rand = numbers(seed), s = new Shape(), plants = level === 0 ? 21 : level === 1 ? 14 : 6, blades = level === 0 ? 3 : level === 1 ? 2 : 1;
  for (let row = 0; row < GRAIN_ROWS; row++) for (let k = 0; k < plants; k++) {
    if (rand() < 0.08) continue;
    const x = ((k + rand()) / plants - 0.5) * GRAIN_LONG, z = (row - 1) * GRAIN_ROW + (rand() - 0.5) * 0.022, turn = rand() * 6.28;
    for (let b = 0; b < blades; b++) {
      const old = b === 2 && rand() < 0.3, a = turn + b * 2.5 + rand() * 0.6, shade = (level === 2 ? 1.05 : 0.8) + 0.4 * rand();
      const tint = (c: RGB): RGB => [c[0] * shade, c[1] * shade, c[2] * shade];
      s.blade(x, -0.006, z, a, 0.1 + rand() * 0.45, 0.4 + rand() * 1.3, 0.055 + 0.06 * rand(), level === 0 ? 0.0048 : level === 1 ? 0.0085 : 0.022, level === 0 ? 2 : 1, tint(SHOOT), tint(old ? YELLOW : GRAIN), tint(old ? YELLOW : TIP));
    }
  }
  return s.geometry();
}

const SHANK: RGB = [0.36, 0.38, 0.27], LEEK_LOW: RGB = [0.07, 0.12, 0.055], LEEK: RGB = [0.036, 0.075, 0.047], LEEK_TIP: RGB = [0.075, 0.11, 0.05];
/** A metre of leeks: one every 12 cm, a fan of straps in one plane, each its own way round. */
function leeks(level: number, seed: number): THREE.BufferGeometry {
  const rand = numbers(seed), s = new Shape(), leaves = level === 0 ? 8 : level === 1 ? 6 : 3;
  for (let k = 0; k < 8; k++) {
    const x = (k + 0.5) / 8 - 0.5 + (rand() - 0.5) * 0.02, z = (rand() - 0.5) * 0.02, fan = rand() * 3.14, size = 0.8 + 0.35 * rand();
    if (level < 2) s.stub(x, z, 0.11, 0.0145, [0, 0], level === 0 ? 6 : 2, 0, SHANK, LEEK_LOW, LEEK_LOW);
    for (let b = 0; b < leaves; b++) {
      const side = b % 2 ? Math.PI : 0, up = b / leaves, old = b === 0 && rand() < 0.5;
      s.blade(x, 0.06 + 0.06 * up, z, fan + side + (rand() - 0.5) * 0.3, 0.75 - 0.6 * up, 1.5 - 0.7 * up + rand() * 0.4, (0.3 + 0.16 * rand()) * size, level === 0 ? 0.034 : level === 1 ? 0.04 : 0.055, level === 0 ? 4 : level === 1 ? 2 : 1, LEEK_LOW, old ? YELLOW : LEEK, old ? YELLOW : LEEK_TIP);
    }
  }
  return s.geometry();
}

/** A kind of plant: how its patches lie, how far each fineness reaches (m, on High), and what it looks like. */
interface Sort {
  long: number;
  rows: number;
  /** Patches of a square, along and across. */
  square: [number, number];
  to: [number, number, number];
  dead: boolean;
  make: (level: number, seed: number) => THREE.BufferGeometry;
  /** How high its models are drawn, m a unit. */
  high: (f: FieldToday) => number;
}
export const SORTS: Record<number, Sort> = {
  2: { long: 1, rows: 1, square: [4, 5], to: [8, 19, 44], dead: true, make: stubble, high: () => 1 },
  3: { long: GRAIN_LONG, rows: GRAIN_ROWS, square: [9, 9], to: [5, 11, 24], dead: false, make: grain, high: (f) => (0.06 + 0.18 * f.grow) / GRAIN_HIGH },
  6: { long: 1, rows: 1, square: [4, 5], to: [8, 18, 40], dead: false, make: leeks, high: () => 1 },
};
/** Different models of each sort, so a row doesn't repeat itself. */
const VARIANTS = 2;
const REACH: Record<string, number> = { medium: 0.62, high: 1, ultra: 1.35 };
const WORK_MS = 1.5, MOVE = 1.5, HIGH = 30;
/** Squares kept while you walk on. */
const KEPT = 3000;

/** A square's patches: per model, matrices (16 numbers) and colours (3). */
interface Square { m: Float32Array[]; c: Float32Array[]; x: number; z: number }
const EMPTY = new Float32Array(0);

class Stand {
  readonly meshes: THREE.InstancedMesh[] = [];
  readonly counts: number[] = [];
  readonly reach = { value: 40 };
  constructor(readonly sort: Sort, group: THREE.Group, shade: GroundShadeUniforms, pixel: { value: number }, scale: number, spacing: number, readonly kind: number) {
    const material = plantMaterial(shade, false, this.reach, pixel, sort.dead);
    const size = new THREE.Vector2();
    material.onBeforeRender = (renderer, _scene, camera) => {
      const target = renderer.getRenderTarget();
      pixel.value = 2 / (camera.projectionMatrix.elements[5] * Math.max(1, target ? target.height : renderer.getDrawingBufferSize(size).y));
    };
    this.reach.value = sort.to[2] * scale;
    const patch = sort.long * sort.rows * spacing, wide = Math.hypot(sort.square[0] * sort.long, sort.square[1] * sort.rows * spacing) / 2;
    for (let level = 0; level < 3; level++) {
      const [from, to] = [level ? Math.max(0, sort.to[level - 1] * scale - wide) : 0, sort.to[level] * scale + wide];
      const most = Math.ceil(((Math.PI * (to * to - from * from)) / patch / VARIANTS) * 1.15) + 40;
      for (let v = 0; v < VARIANTS; v++) {
        const mesh = new THREE.InstancedMesh(sort.make(level, 311 + v * 577 + kind * 31), material, most);
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        mesh.setColorAt(0, new THREE.Color(1, 1, 1));
        mesh.instanceColor!.setUsage(THREE.DynamicDrawUsage);
        mesh.count = 0;
        mesh.visible = false;
        mesh.frustumCulled = false; // the copies lie all round the eye
        mesh.receiveShadow = true;
        mesh.raycast = () => {};
        mesh.userData.ignoreRay = true;
        mesh.name = `field plants ${kind} ${level}`;
        group.add(mesh);
        this.meshes.push(mesh);
        this.counts.push(0);
      }
    }
  }
}

export class FieldPlants {
  readonly group = new THREE.Group();
  private stands = new Map<number, Stand>();
  private squares = new Map<string, Square>();
  private pixel = { value: 0.002 };
  private quality = '';
  private last = new THREE.Vector3(Infinity, 0, 0);
  private waiting = false;

  /** `near`: the fields round a place; `over`: what lies on the ground there, that nothing grows through. */
  constructor(private shade: GroundShadeUniforms, private near: (x: number, z: number, r: number) => Iterable<PlantPlot>, private over: (x: number, z: number, r: number) => Area[]) {
    this.group.name = 'field plants';
    reflectionSkips.objects.add(this.group);
  }

  again(): void {
    this.squares.clear();
    this.last.set(Infinity, 0, 0);
  }

  setQuality(quality: string): void {
    this.quality = quality;
    for (const s of this.stands.values()) for (const m of s.meshes) {
      this.group.remove(m);
      m.geometry.dispose();
      m.dispose();
    }
    this.stands.clear();
    this.again();
  }

  update(eye: THREE.Vector3): void {
    const high = eye.y - terrain.height(eye.x, eye.z);
    this.group.visible = !!this.quality && high < HIGH;
    // Where leeks stand, the field's flat row of them gives way (world/fields.ts); from the air it is back.
    fieldRelief.leeks.value = this.group.visible ? SORTS[6].to[2] * (REACH[this.quality] ?? 1) * Math.min(1, (1 - high / HIGH) * 4) : 0;
    if (!this.group.visible) return;
    if (!this.waiting && Math.hypot(eye.x - this.last.x, eye.z - this.last.z) < MOVE) return;
    this.last.copy(eye);
    this.waiting = false;
    const scale = REACH[this.quality] ?? 1, start = performance.now();
    for (const s of this.stands.values()) s.counts.fill(0);
    // Walked far: only what lies round you stays.
    if (this.squares.size > KEPT) for (const [key, s] of this.squares) if (Math.hypot(s.x - eye.x, s.z - eye.z) > 90 * scale) this.squares.delete(key);
    for (const plot of this.near(eye.x, eye.z, 44 * scale)) {
      const f = plot.today, sort = SORTS[f.kind];
      if (!sort) continue;
      let stand = this.stands.get(f.kind);
      if (!stand) this.stands.set(f.kind, (stand = new Stand(sort, this.group, this.shade, this.pixel, scale, f.spacing, f.kind)));
      const [A, C] = [sort.square[0] * sort.long, sort.square[1] * sort.rows * f.spacing], reach = stand.reach.value, wide = Math.hypot(A, C) / 2;
      const a = eye.x * f.dir[0] + eye.z * f.dir[1], c = eye.x * f.perp[0] + eye.z * f.perp[1];
      for (let i = Math.floor((a - reach) / A); i <= Math.floor((a + reach) / A); i++) for (let j = Math.floor((c - reach) / C); j <= Math.floor((c + reach) / C); j++) {
        const d = Math.hypot((i + 0.5) * A - a, (j + 0.5) * C - c);
        if (d > reach + wide) continue;
        const [x, z] = [f.dir[0] * (i + 0.5) * A + f.perp[0] * (j + 0.5) * C, f.dir[1] * (i + 0.5) * A + f.perp[1] * (j + 0.5) * C], box = plot.area.box;
        if (x < box[0] - wide || x > box[2] + wide || z < box[1] - wide || z > box[3] + wide) continue;
        const key = `${plot.id}|${i}|${j}`;
        let square = this.squares.get(key);
        if (!square) {
          if (performance.now() - start > WORK_MS) {
            this.waiting = true;
            continue;
          }
          this.squares.set(key, (square = this.lay(plot, sort, i, j)));
        }
        const level = d < sort.to[0] * scale ? 0 : d < sort.to[1] * scale ? 1 : 2;
        for (let v = 0; v < VARIANTS; v++) {
          const at = level * VARIANTS + v, mesh = stand.meshes[at], n = square.m[v].length / 16;
          if (!n || stand.counts[at] + n > mesh.instanceMatrix.count) continue;
          (mesh.instanceMatrix.array as Float32Array).set(square.m[v], stand.counts[at] * 16);
          (mesh.instanceColor!.array as Float32Array).set(square.c[v], stand.counts[at] * 3);
          stand.counts[at] += n;
        }
      }
    }
    for (const s of this.stands.values()) s.meshes.forEach((mesh, k) => {
      const count = (mesh.count = s.counts[k]);
      mesh.visible = count > 0;
      if (!count) return;
      for (const [a, n] of [[mesh.instanceMatrix, 16], [mesh.instanceColor!, 3]] as const) {
        a.clearUpdateRanges();
        a.addUpdateRange(0, count * n);
        a.needsUpdate = true;
      }
    });
  }

  private static readonly m = new THREE.Matrix4();
  /** The patches of square (i, j) of a field. */
  private lay(plot: PlantPlot, sort: Sort, i: number, j: number): Square {
    const f = plot.today, [na, nc] = sort.square, [long, wide] = [sort.long, sort.rows * f.spacing];
    const m: number[][] = [], c: number[][] = [];
    for (let v = 0; v < VARIANTS; v++) m.push([]), c.push([]);
    const [ma, mc] = [(i + 0.5) * na * long, (j + 0.5) * nc * wide], x = f.dir[0] * ma + f.perp[0] * mc, z = f.dir[1] * ma + f.perp[1] * mc, r = Math.hypot(na * long, nc * wide) / 2;
    if (inside(x, z, plot.area, r)) {
      const over = this.over(x, z, r + 0.6), high = sort.high(f);
      const rand = numbers(((Math.imul(i, 73856093) ^ Math.imul(j, 19349663) ^ Math.imul(plot.id + 1, 83492791)) >>> 0) % 2147483645 + 1);
      rand();
      for (let p = 0; p < na; p++) for (let q = 0; q < nc; q++) {
        const [turn, size, tone, model, stretch] = [rand(), rand(), rand(), rand(), rand()];
        const a = (i * na + p + 0.5) * long, b = (j * nc + q + 0.5) * wide, px = f.dir[0] * a + f.perp[0] * b, pz = f.dir[1] * a + f.perp[1] * b;
        // Off the field's edge: a hand's breadth for its corners.
        let free = true;
        for (const [s, t] of [[0.5, 0.5], [0.5, -0.5], [-0.5, 0.5], [-0.5, -0.5]]) if (!inside(px + f.dir[0] * s * long + f.perp[0] * t * wide, pz + f.dir[1] * s * long + f.perp[1] * t * wide, plot.area)) free = false;
        if (!free || over.some((o) => inside(px, pz, o, o.margin + Math.max(long, wide) / 2))) continue;
        const v = Math.min(VARIANTS - 1, Math.floor(model * VARIANTS)), way = turn < 0.5 ? 1 : -1, up = high * (0.84 + 0.32 * size), l = way * (0.95 + 0.1 * stretch);
        // Along the row (or the other way round), up, across.
        FieldPlants.m.set(f.dir[0] * l, 0, f.perp[0] * way, px, 0, up, 0, terrain.height(px, pz) + plot.y + 0.012, f.dir[1] * l, 0, f.perp[1] * way, pz, 0, 0, 0, 1);
        for (const e of FieldPlants.m.elements) m[v].push(e);
        // Lighter and darker stretches across the field, some metres wide.
        const patchy = Math.sin(px * 0.21 + pz * 0.13) * Math.sin(pz * 0.17 - px * 0.08), k = 0.92 + 0.22 * tone + 0.12 * patchy;
        c[v].push(k * (1 + 0.05 * patchy), k, k * (0.97 - 0.05 * patchy));
      }
    }
    return { m: m.map((l) => (l.length ? new Float32Array(l) : EMPTY)), c: c.map((l) => (l.length ? new Float32Array(l) : EMPTY)), x, z };
  }

  stats(): Record<string, number[]> {
    return Object.fromEntries([...this.stands].map(([k, s]) => [k, s.counts]));
  }
}
