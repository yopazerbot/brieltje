import * as THREE from 'three';
import { COLUMN_HEIGHT, columnConifer } from './cardTrees';
import { Plant, type FrontPlant } from './frontGardens';
import { behind } from './behindWalls';
import { sprigMaterial } from './hedgeCards';
import { InSight, viewOf } from './inSight';
import { cardsShown, leafCardMaterial, watchCards } from './leafCards';
import { growing, Look, LOOKS, plantShapes } from './plantShapes';
import { reflectionSkips } from './reflections';
import { dayNow } from './season';
import { sway } from './wind';

/**
 * The plants of the front gardens' beds (world/frontGardens.ts says which and where): an instanced mesh or two a look
 * (world/plantShapes.ts: how each kind grows and what the time of year leaves of it), for the plants within REACH metres
 * of the eye, found again as you move, and of those only the ones in sight (world/inSight.ts), in sprigs the game has painted already (world/leafCards.ts), so nothing more to
 * fetch. On Medium and up: Low and phones never draw them.
 */

/** Metres from the eye the plants are drawn, growing in over the last FADE of them; filled again after MOVE. */
const REACH = 95;
const FADE = 18;
const MOVE = 6;
const CELL = 32;
const CAPACITY = [700, 420, 420, 500, 500, 600, 120, 160, 80, 40];

/** Which look a plant has: of the shrubs some keep their leaves in the winter, of the low cushions some are heather and some lavender. */
const lookOf = ({ kind, tone }: FrontPlant): Look =>
  kind === Plant.Ball ? Look.Ball
    : kind === Plant.Shrub ? (tone < 0.55 ? Look.Evergreen : Look.Leafy)
    : kind === Plant.Mound ? (tone < 0.5 ? Look.Heather : Look.Lavender)
    : kind === Plant.Grass ? Look.Grass
    : kind === Plant.Column ? Look.Column
    : kind === Plant.Flower ? Look.Flower : kind === Plant.Hydrangea ? Look.Hydrangea : Look.Fern;

/** What a look's own colours are times, at each end of a plant's tone (every plant a little lighter or darker besides). */
const TONES: [THREE.Color, THREE.Color][] = (
  [
    [[1, 1, 0.9], [0.86, 0.94, 0.84]],
    [[0.95, 1.05, 0.9], [1.45, 1.32, 0.9]],
    [[1.5, 1.5, 0.95], [1.75, 1.45, 0.95]],
    [[1, 0.92, 0.9], [1.12, 1.1, 1.18]],
    [[1, 1, 1], [0.92, 0.95, 1]],
    [[1, 1, 1], [0.76, 0.66, 0.46]],
    [[0.58, 0.67, 0.55], [0.79, 0.74, 0.58]],
    [[1, 1, 1], [1, 0.58, 0.42]],
    [[1, 1, 1], [0.77, 0.74, 0.25]],
    [[1, 1, 1], [0.88, 0.8, 0.76]],
  ] as [number, number, number][][]
).map(([a, b]) => [new THREE.Color(...a), new THREE.Color(...b)]);

/** A geometry from its corners, three a triangle. */
function shape(pos: number[], nor: number[], col: number[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}

/**
 * An upright perennial, 1 high and about 1 across: some thirty stems from one foot, narrow leaves in pairs up the lower
 * half, a long spike on top: in flower from May to October (salvia, loosestrife), its brown seed head left standing in the
 * winter as gardeners do now.
 */
function flower(): THREE.BufferGeometry {
  let s = 57;
  const rand = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const { m } = dayNow();
  const bloom = m >= 5 && m <= 10;
  const foot = new THREE.Color(bloom ? '#2f4022' : '#4a3f28'), leaf = new THREE.Color(bloom ? '#6d8a4a' : '#84704a');
  const low = new THREE.Color(bloom ? '#5e4a86' : '#4a3625'), high = new THREE.Color(bloom ? '#9a86bb' : '#76593c'), c = new THREE.Color();
  const pos: number[] = [], nor: number[] = [], col: number[] = [];
  const tri = (points: [number, number, number][], shades: THREE.Color[], n: [number, number, number]) =>
    points.forEach((p, i) => { pos.push(...p); nor.push(...n); col.push(shades[i].r, shades[i].g, shades[i].b); });
  for (let i = 0; i < 30; i++) {
    const a = rand() * Math.PI * 2, r = 0.09 * Math.sqrt(rand()), lean = 0.06 + 0.3 * rand(), h = 0.72 + 0.28 * rand();
    const [dx, dz] = [Math.cos(a), Math.sin(a)];
    const at = (t: number): [number, number, number] => [dx * (r + lean * t * t), h * t, dz * (r + lean * t * t)];
    const n: [number, number, number] = [dx * 0.5, 0.8, dz * 0.5];
    const [p, q] = [at(0), at(0.62)];
    const w = 0.006;
    const mid = c.copy(foot).lerp(leaf, 0.6).clone();
    tri([[p[0] - dz * w, p[1], p[2] + dx * w], [p[0] + dz * w, p[1], p[2] - dx * w], [q[0], q[1], q[2]]], [foot, foot, mid], n);
    // The spike: two thin lozenges across each other.
    const [e, f, g] = [at(0.58), at(0.7), at(1)];
    for (const [ux, uz] of [[-dz, dx], [dx, dz]]) {
      const b = 0.02 + 0.012 * rand();
      const l: [number, number, number] = [f[0] - ux * b, f[1], f[2] - uz * b], o: [number, number, number] = [f[0] + ux * b, f[1], f[2] + uz * b];
      const m0 = low.clone().lerp(high, 0.35 + 0.3 * rand());
      tri([e, l, o], [low, m0, m0], n);
      tri([l, g, o], [m0, high, m0], n);
    }
    for (let k = 0; k < 4; k++) {
      const t = 0.08 + 0.13 * k + 0.04 * rand(), b = at(t), turn = a + (k % 2 ? 1 : -1) * (0.9 + 0.8 * rand()), long = 0.15 - 0.022 * k;
      const [lx, lz] = [Math.cos(turn), Math.sin(turn)];
      const tip: [number, number, number] = [b[0] + lx * long, b[1] + 0.05, b[2] + lz * long], half: [number, number, number] = [b[0] + lx * long * 0.45, b[1] + 0.05, b[2] + lz * long * 0.45];
      const base = foot.clone().lerp(leaf, 0.35 + 0.12 * k), end = leaf.clone().multiplyScalar(0.85 + 0.3 * rand());
      const side: [number, number, number][] = [[half[0] - lz * 0.017, half[1], half[2] + lx * 0.017], [half[0] + lz * 0.017, half[1], half[2] - lx * 0.017]];
      tri([b, side[0], side[1]], [base, end, end], n);
      tri([side[0], tip, side[1]], [end, end, end], n);
    }
  }
  return shape(pos, nor, col);
}

/** A fern, 1 high and 1 across: fronds arching out from the middle, each a row of narrow leaflets either side of its rib. */
function fern(): THREE.BufferGeometry {
  let s = 23;
  const rand = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const { soft } = growing(); // its fronds turn russet in the winter and sink
  const deep = new THREE.Color(soft ? '#1c2a12' : '#2f2114'), fresh = new THREE.Color(soft ? '#6f9440' : '#94693c'), c = new THREE.Color();
  const pos: number[] = [], nor: number[] = [], col: number[] = [];
  for (let i = 0; i < 15; i++) {
    const a = (i + 0.7 * rand()) * 2.4, reach = (soft ? 0.36 : 0.42) + 0.16 * rand(), top = (soft ? 0.72 : 0.44) + 0.3 * rand();
    const [dx, dz] = [Math.cos(a), Math.sin(a)];
    const at = (t: number): [number, number, number] => [dx * (0.03 + reach * t ** 1.4), top * (1.75 * t - 0.95 * t * t), dz * (0.03 + reach * t ** 1.4)];
    const N = 13;
    for (let k = 1; k < N; k++) {
      const t = 0.1 + (0.9 * k) / N, [p, q] = [at(t - 0.032), at(t + 0.032)];
      const long = 0.15 * Math.sin(Math.PI * Math.min(1, 0.2 + 0.82 * t)) + 0.012;
      for (const side of [1, -1]) {
        const tip = [q[0] - dz * side * long + dx * 0.03, q[1] - 0.25 * long, q[2] + dx * side * long + dz * 0.03];
        pos.push(...p, ...q, ...tip);
        const lit = 0.3 + 0.7 * t;
        for (const l of [lit * 0.8, lit * 0.85, lit]) {
          nor.push(dx * 0.35 - dz * side * 0.2, 0.9, dz * 0.35 + dx * side * 0.2);
          c.copy(deep).lerp(fresh, l);
          col.push(c.r, c.g, c.b);
        }
      }
    }
  }
  return shape(pos, nor, col);
}

/** Fewer of a plant's own blades further off (their `own`, world/plantShapes.ts), as the hedges' sprigs. */
function thinned(m: THREE.MeshStandardMaterial): void {
  const before = m.onBeforeCompile, key = m.customProgramCacheKey.bind(m);
  m.onBeforeCompile = (shader, renderer) => {
    before.call(m, shader, renderer);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute float own;').replace('#include <project_vertex>', `
      #ifdef USE_INSTANCING
      if (own > mix(1.0, 0.3, smoothstep(12.0, 60.0, distance((modelMatrix * instanceMatrix[3]).xz, cameraPosition.xz)))) transformed = vec3(0.0);
      #endif
      #include <project_vertex>`);
  };
  m.customProgramCacheKey = () => `${key()}|own`;
}

class FrontPlants {
  readonly group = new THREE.Group();
  private cells = new Map<number, { p: FrontPlant; y: number; look: Look }[]>();
  /** By look: its leaves, and its wood or dense middle, for the plants round the eye. */
  private beds: InSight[] = [];
  /** Those of wood only: bare shrubs in the winter. */
  private bare: boolean[] = [];
  private last = new THREE.Vector3(Infinity, 0, 0);
  private cards = false;
  private bark: THREE.Material | null = null;
  private standIns: { visible: boolean }[] = [];

  private cell(x: number, z: number): number {
    return (Math.floor(x / CELL) + 4096) * 8192 + Math.floor(z / CELL) + 4096;
  }

  /**
   * `bark`: what the beds are drawn with, shown and hidden with the plants. `standIns`: the plain bushes that stand in the
   * main house's borders, and in the bed by the church (world/churchBed.ts), while the plants don't (Low).
   */
  build(plants: FrontPlant[], groundAt: (x: number, z: number) => number, bark: THREE.Material, standIns: ({ visible: boolean } | null | undefined)[] = []): void {
    if (!plants.length || this.beds.length) return;
    for (const p of plants) {
      const k = this.cell(p.x, p.z);
      const list = this.cells.get(k);
      const e = { p, y: p.y ?? groundAt(p.x, p.z), look: lookOf(p) };
      if (list) list.push(e);
      else this.cells.set(k, [e]);
    }
    const grass = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide });
    sway(grass, 0.09, 0.02);
    thinned(grass);
    const wood = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide });
    thinned(wood);
    const add = (g: THREE.BufferGeometry | null, m: THREE.Material, n: number, name: string) => {
      if (!g) return null;
      const mesh = new THREE.InstancedMesh(g, m, n);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.setColorAt(0, new THREE.Color(1, 1, 1));
      mesh.count = 0;
      mesh.frustumCulled = false; // copy by copy (look)
      mesh.receiveShadow = true;
      mesh.userData.ignoreRay = true;
      mesh.raycast = () => {};
      mesh.name = name;
      this.group.add(mesh);
      return mesh;
    };
    const shapes = plantShapes();
    const own: Partial<Record<Look, [THREE.BufferGeometry, THREE.Material]>> = {
      [Look.Column]: [columnConifer(131), leafCardMaterial(0.02, 0.015, false, 0.5)],
      [Look.Flower]: [flower(), grass],
      [Look.Fern]: [fern(), grass],
    };
    for (let k = 0 as Look; k < LOOKS; k++) {
      const s = shapes[k], [g, m] = own[k] ?? [s?.leaves ?? null, s?.sprigs ? sprigMaterial() : grass];
      const parts = [add(g, m, CAPACITY[k], `front plants ${k}`), add(s?.inside ?? null, wood, CAPACITY[k], `front plants ${k}, inside`)];
      this.beds.push(new InSight(parts.filter((part) => part !== null)));
      this.bare.push(!parts[0]);
    }
    this.group.visible = false;
    this.bark = bark;
    this.standIns = standIns.filter((s) => !!s);
    reflectionSkips.objects.add(this.group); // not in the reflections (world/reflections.ts)
    this.cards = cardsShown();
    watchCards((full) => (this.cards = full));
  }

  /** The plants round the eye; none on Low (`low`) and until the leaves are painted. */
  update(eye: THREE.Vector3, low: boolean): void {
    if (!this.beds.length) return;
    if (this.bark) this.bark.visible = !low; // a bare bed is no garden: on Low the lawn under it shows
    const show = !low && this.cards;
    if (show !== this.group.visible) {
      this.group.visible = show;
      for (const s of this.standIns) s.visible = !show;
      this.last.setX(Infinity);
    }
    if (!show || Math.hypot(eye.x - this.last.x, eye.z - this.last.z) < MOVE) return;
    this.last.copy(eye);
    for (const bed of this.beds) bed.clear();
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), at = new THREE.Vector3(), size = new THREE.Vector3(), c = new THREE.Color(), dark = new THREE.Color();
    for (let cx = Math.floor((eye.x - REACH) / CELL); cx <= Math.floor((eye.x + REACH) / CELL); cx++) {
      for (let cz = Math.floor((eye.z - REACH) / CELL); cz <= Math.floor((eye.z + REACH) / CELL); cz++) {
        for (const { p, y, look } of this.cells.get((cx + 4096) * 8192 + cz + 4096) ?? []) {
          const d = Math.hypot(p.x - eye.x, p.z - eye.z, y - eye.y);
          const bed = this.beds[look];
          if (d > REACH || bed.count >= CAPACITY[look]) continue;
          const grow = Math.min(1, (REACH - d) / FADE + 0.05);
          const lot = Math.abs(Math.sin(p.turn * 91.7 + p.tone * 47.3)); // each its own size and tone
          c.copy(TONES[look][0]).lerp(TONES[look][1], p.tone).multiplyScalar(0.84 + 0.3 * lot);
          if (look === Look.Ball) m.compose(at.set(p.x, y - 0.07 + p.h * 0.52 * grow, p.z), q.setFromAxisAngle(up, p.turn), size.setScalar((p.h / 2) * grow));
          else {
            const [w, h] = look === Look.Column ? [p.w / 2, p.h / COLUMN_HEIGHT] : [p.w * (0.9 + 0.2 * lot), p.h];
            m.compose(at.set(p.x, y - 0.05, p.z), q.setFromAxisAngle(up, p.turn), size.set(w * grow, h * grow, w * grow));
          }
          dark.setScalar(0.85 + 0.3 * lot);
          bed.add(m, this.bare[look] ? dark : c, dark);
        }
      }
    }
    for (const bed of this.beds) bed.done();
  }

  /** Before the scene is drawn through `camera` (main.ts): of the plants round you those in its view and not behind walls. */
  look(camera: THREE.Camera): void {
    if (!this.group.visible || !camera.layers.test(this.group.layers)) return;
    const view = viewOf(camera);
    for (const bed of this.beds) bed.look(view, behind.walls);
  }
}

export const frontPlants = new FrontPlants();
