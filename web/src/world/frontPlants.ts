import * as THREE from 'three';
import { COLUMN_HEIGHT, columnConifer } from './cardTrees';
import { Plant, PLANTS, type FrontPlant } from './frontGardens';
import { ballSprigs } from './hedgeCards';
import { cardsShown, leafCardMaterial, watchCards } from './leafCards';
import { reflectionSkips } from './reflections';
import { sway } from './wind';

/**
 * The plants of the front gardens' beds (world/frontGardens.ts says which and where): one instanced mesh a kind, holding
 * the plants within REACH metres of the eye and filled again as you move, in leaf cards and sprigs the game has painted
 * already (world/leafCards.ts), so nothing more to fetch. On Medium and up: Low and phones never draw them.
 */

/** Metres from the eye the plants are drawn, growing in over the last FADE of them; filled again after MOVE. */
const REACH = 95;
const FADE = 18;
const MOVE = 6;
const CELL = 32;
const CAPACITY = [700, 700, 900, 600, 120];

/** Dark evergreens; heather, hebe and lavender in winter; dry grass. A colour at each end of a plant's tone. */
const TONES: [THREE.Color, THREE.Color][] = (
  [['#ffffff', '#dfe6d2'], ['#e9f2d0', '#ffe9b8'], ['#d8d6a8', '#ffb4c8'], ['#ffffff', '#e2d3b4'], ['#c9d6c4', '#e6dfc8']] as const
).map(([a, b]) => [new THREE.Color(a), new THREE.Color(b)]);

const LIGHT = new THREE.Color();

/** A tuft of ornamental grass, 1 high and about 1 across: thin blades arching out, some with a feathered head. */
function tuft(): THREE.BufferGeometry {
  let s = 91;
  const rand = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const pos: number[] = [], nor: number[] = [], col: number[] = [];
  const foot = new THREE.Color('#5b5232'), tip = new THREE.Color('#b09a68'), head = new THREE.Color('#c4b48e'), c = new THREE.Color();
  for (let i = 0; i < 74; i++) {
    const a = rand() * Math.PI * 2, lean = 0.12 + 0.42 * rand(), h = 0.55 + 0.45 * rand(), w = 0.007 + 0.007 * rand();
    const [dx, dz] = [Math.cos(a), Math.sin(a)];
    const at = (t: number): [number, number, number] => [dx * (0.05 + lean * t * t), h * (t - 0.18 * lean * t * t * t), dz * (0.05 + lean * t * t)];
    const plume = i % 6 === 0;
    for (let k = 0; k < 3; k++) {
      const [p, q] = [at(k / 3), at((k + 1) / 3)];
      const wide = (j: number) => (plume && j === 2 ? w * 3.2 : w * (1 - (j / 3) * 0.85));
      const [w0, w1] = [wide(k), wide(k + 1)];
      const v = [[p, -w0, k], [p, w0, k], [q, w1, k + 1], [p, -w0, k], [q, w1, k + 1], [q, -w1, k + 1]] as [[number, number, number], number, number][];
      for (const [b, o, j] of v) {
        pos.push(b[0] - dz * o, b[1], b[2] + dx * o);
        nor.push(dx * 0.4, 0.9, dz * 0.4);
        c.copy(foot).lerp(plume && j > 1 ? head : tip, j / 3).multiplyScalar(0.45 + 0.55 * (j / 3));
        col.push(c.r, c.g, c.b);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}

/** The dark inside of a box ball, a little smaller than its sprigs. */
function core(): THREE.BufferGeometry {
  return new THREE.SphereGeometry(0.82, 12, 8);
}

class FrontPlants {
  readonly group = new THREE.Group();
  private cells = new Map<number, { p: FrontPlant; y: number }[]>();
  private meshes: THREE.InstancedMesh[] = [];
  private cores: THREE.InstancedMesh[] = [];
  private last = new THREE.Vector3(Infinity, 0, 0);
  private cards = false;
  private bark: THREE.Material | null = null;

  private cell(x: number, z: number): number {
    return (Math.floor(x / CELL) + 4096) * 8192 + Math.floor(z / CELL) + 4096;
  }

  /** `bark`: what the beds are drawn with, shown and hidden with the plants. */
  build(plants: FrontPlant[], groundAt: (x: number, z: number) => number, bark: THREE.Material): void {
    if (!plants.length || this.meshes.length) return;
    for (const p of plants) {
      const k = this.cell(p.x, p.z);
      const list = this.cells.get(k);
      const e = { p, y: groundAt(p.x, p.z) };
      if (list) list.push(e);
      else this.cells.set(k, [e]);
    }
    const leaves = leafCardMaterial(0.02, 0.015, false, 0.5);
    const grass = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide });
    sway(grass, 0.09, 0.02);
    const sprigs = ballSprigs();
    const parts: [THREE.BufferGeometry, THREE.Material][] = [
      [sprigs.geometry, sprigs.material],
      [sprigs.geometry, sprigs.material],
      [sprigs.geometry, sprigs.material],
      [tuft(), grass],
      [columnConifer(131), leaves],
    ];
    const add = (g: THREE.BufferGeometry, m: THREE.Material, n: number, name: string) => {
      const mesh = new THREE.InstancedMesh(g, m, n);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.setColorAt(0, new THREE.Color(1, 1, 1));
      mesh.count = 0;
      mesh.frustumCulled = false; // the copies spread round the eye; the reach keeps them few
      mesh.receiveShadow = true;
      mesh.userData.ignoreRay = true;
      mesh.raycast = () => {};
      mesh.name = name;
      this.group.add(mesh);
      return mesh;
    };
    for (let k = 0; k < PLANTS; k++) this.meshes.push(add(parts[k][0], parts[k][1], CAPACITY[k], `front plants ${k}`));
    // Dark inside, so nothing shows through between the leaves.
    const inside = new THREE.MeshStandardMaterial({ color: '#141a0d', roughness: 1 }), ball = core();
    for (const k of [Plant.Ball, Plant.Shrub, Plant.Mound]) this.cores.push(add(ball, inside, CAPACITY[k], `front plants ${k}, inside`));
    this.group.visible = false;
    this.bark = bark;
    reflectionSkips.objects.add(this.group); // not in the reflections (world/reflections.ts)
    this.cards = cardsShown();
    watchCards((full) => (this.cards = full));
  }

  /** The plants round the eye; none on Low (`low`) and until the leaves are painted. */
  update(eye: THREE.Vector3, low: boolean): void {
    if (!this.meshes.length) return;
    if (this.bark) this.bark.visible = !low; // a bare bed is no garden: on Low the lawn under it shows
    const show = !low && this.cards;
    if (show !== this.group.visible) {
      this.group.visible = show;
      this.last.setX(Infinity);
    }
    if (!show || Math.hypot(eye.x - this.last.x, eye.z - this.last.z) < MOVE) return;
    this.last.copy(eye);
    const n = new Array<number>(PLANTS).fill(0);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), at = new THREE.Vector3(), size = new THREE.Vector3(), c = new THREE.Color();
    for (let cx = Math.floor((eye.x - REACH) / CELL); cx <= Math.floor((eye.x + REACH) / CELL); cx++) {
      for (let cz = Math.floor((eye.z - REACH) / CELL); cz <= Math.floor((eye.z + REACH) / CELL); cz++) {
        for (const { p, y } of this.cells.get((cx + 4096) * 8192 + cz + 4096) ?? []) {
          const d = Math.hypot(p.x - eye.x, p.z - eye.z, y - eye.y);
          if (d > REACH || n[p.kind] >= CAPACITY[p.kind]) continue;
          const grow = Math.min(1, (REACH - d) / FADE + 0.05);
          c.copy(TONES[p.kind][0]).lerp(TONES[p.kind][1], p.tone);
          // The hedge's leaves are dark: the free ones lighter and yellower, the heather in flower.
          if (p.kind === Plant.Shrub) c.multiply(LIGHT.set(1.25 + 0.7 * p.tone, 1.25 + 0.4 * p.tone, 1));
          else if (p.kind === Plant.Mound && p.tone > 0.45) c.multiply(LIGHT.set(2.3, 0.95, 3.3));
          else if (p.kind === Plant.Mound) c.multiply(LIGHT.set(1.5, 1.35, 1.9));
          const put = (x: number, up0: number, z: number, sx: number, sy: number, sz: number, turn: number) => {
            const i = n[p.kind];
            if (i >= CAPACITY[p.kind]) return;
            n[p.kind]++;
            m.compose(at.set(p.x + x * grow, y - 0.07 + up0 * grow, p.z + z * grow), q.setFromAxisAngle(up, turn), size.set(sx * grow, sy * grow, sz * grow));
            this.meshes[p.kind].setMatrixAt(i, m);
            this.meshes[p.kind].setColorAt(i, c);
            this.cores[p.kind]?.setMatrixAt(i, m);
          };
          if (p.kind === Plant.Ball) put(0, p.h * 0.52, 0, p.h / 2, p.h / 2, p.h / 2, p.turn);
          else if (p.kind === Plant.Mound) put(0, p.h * 0.3, 0, p.w / 2, p.h * 0.68, p.w * (0.42 + 0.1 * p.tone), p.turn);
          else if (p.kind === Plant.Shrub) {
            // Not clipped: three lobes of different heights grown into each other.
            for (let l = 0; l < 3; l++) {
              const a = p.turn + l * 2.3, r = l ? p.w * 0.24 : 0, tall = p.h * (l ? 0.62 + 0.2 * Math.abs(Math.sin(p.turn * 7 + l)) : 1), wide = p.w * (l ? 0.33 : 0.36);
              put(Math.cos(a) * r, tall * 0.5, Math.sin(a) * r, wide, tall * 0.52, wide * 0.92, a * 1.7);
            }
          } else if (p.kind === Plant.Column) put(0, 0, 0, p.w / 2, p.h / COLUMN_HEIGHT, p.w / 2, p.turn);
          else put(0, 0, 0, p.w, p.h, p.w, p.turn);
        }
      }
    }
    this.meshes.forEach((mesh, k) => this.fill(mesh, n[k]));
    this.cores.forEach((mesh, k) => this.fill(mesh, n[k]));
  }

  private fill(mesh: THREE.InstancedMesh, n: number): void {
    mesh.count = n;
    mesh.visible = n > 0;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }
}

export const frontPlants = new FrontPlants();
