import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { tileAt } from './cafeArt';
import type { World } from './collision';
import { bar, box, part } from './gardenProps';
import type { Prism } from './houseData';
import { reflectionSkips } from './reflections';
import { snowy } from './snowCover';

/**
 * A small terrace before the café at the church, on Medium and up: two round tables with folding chairs, a parasol (shut
 * from October to March, with sheepskins on the chairs and a lantern on each table then), a chalkboard by the door and two
 * wall lamps. Made up, made in code. Its frame is the café's own: x along the front from the west corner, z into the
 * building, so the square is at -z. It leaves the way to the door free (x 4.2 to 5.3). It is walked against while it is
 * drawn; the shots of a game pass it, as the server knows nothing of it. The chairs are loose (world/looseThings.ts).
 */
const TABLES: [number, number][] = [[2.2, -0.95], [2.2, -2.55]];
const PARASOL: [number, number] = [2.2, -1.75];
const BOARD: [number, number] = [3.62, -1.0];
const [GREEN, IRON, ZINC, SLAT, CANVAS, WOOL, WARM] = ['#24402f', '#26262a', '#9fa5a8', '#8a6238', '#d8cdb0', '#e6dfd0', '#ffc37a'];

/** Where its chairs stand (x, z in its frame, their turn), a little askew, as people leave them. */
export const CHAIRS: readonly [number, number, number][] = TABLES.flatMap(([x, z], i) =>
  [[-1, 0.02 + i * 0.05, 0.12], [1, -0.04, -0.16 + i * 0.3]].map(([side, back, turn]) => [x + side * 0.56, z + back, (-side * Math.PI) / 2 + turn] as [number, number, number]));

type Ground = (x: number, z: number) => number;
const at = (x: number, y: number, z: number, turn = 0) => new THREE.Matrix4().makeRotationY(turn).setPosition(x, y, z);

/** A folding chair, its seat's middle over the origin, looking to +z; `skin`: a sheepskin on it. */
export function terraceChair(skin: boolean): THREE.BufferGeometry {
  const out: THREE.BufferGeometry[] = [];
  for (const s of [-1, 1]) {
    out.push(bar([s * 0.2, 0, 0.2], [s * 0.2, 0.86, -0.23], 0.018, GREEN)); // the long legs, up into the back
    out.push(bar([s * 0.17, 0, -0.2], [s * 0.17, 0.45, 0.19], 0.018, GREEN));
  }
  out.push(bar([-0.2, 0.1, 0.15], [0.2, 0.1, 0.15], 0.012, GREEN), bar([-0.17, 0.1, -0.12], [0.17, 0.1, -0.12], 0.012, GREEN));
  for (let k = 0; k < 6; k++) out.push(box(0.4, 0.014, 0.05, [0, 0.455, -0.16 + k * 0.064], SLAT));
  for (const [y, z] of [[0.68, -0.142], [0.76, -0.182], [0.84, -0.222]]) out.push(box(0.41, 0.055, 0.014, [0, y, z], SLAT));
  if (skin) {
    out.push(part(new THREE.SphereGeometry(1, 14, 8), WOOL, new THREE.Matrix4().makeScale(0.19, 0.022, 0.19).setPosition(0, 0.472, 0)));
    out.push(part(new THREE.SphereGeometry(1, 14, 8), WOOL, new THREE.Matrix4().makeRotationX(-0.45).scale(new THREE.Vector3(0.17, 0.2, 0.022)).setPosition(0, 0.68, -0.13)));
  }
  return mergeGeometries(out);
}

function table(): THREE.BufferGeometry[] {
  const ring = (r0: number, r1: number, h: number, y: number, c: string, n = 28) => part(new THREE.CylinderGeometry(r1, r0, h, n), c, at(0, y, 0));
  const out = [ring(0.3, 0.3, 0.022, 0.735, ZINC), ring(0.305, 0.305, 0.03, 0.728, '#7d8386'), ring(0.02, 0.02, 0.66, 0.39, IRON, 10), ring(0.05, 0.03, 0.08, 0.68, IRON, 12)];
  for (let k = 0; k < 3; k++) {
    const a = (k * Math.PI * 2) / 3 + 0.4;
    out.push(bar([0, 0.13, 0], [Math.cos(a) * 0.17, 0.09, Math.sin(a) * 0.17], 0.026, IRON), bar([Math.cos(a) * 0.17, 0.09, Math.sin(a) * 0.17], [Math.cos(a) * 0.25, 0.012, Math.sin(a) * 0.25], 0.026, IRON));
  }
  return out;
}

/** A little lantern: a frame of iron round a candle. Its flame goes with the lights that glow. */
function lantern(): THREE.BufferGeometry[] {
  const out = [box(0.13, 0.012, 0.13, [0, 0.006, 0], IRON), box(0.13, 0.012, 0.13, [0, 0.19, 0], IRON), part(new THREE.ConeGeometry(0.08, 0.05, 4), IRON, new THREE.Matrix4().makeRotationY(Math.PI / 4).setPosition(0, 0.22, 0))];
  for (const x of [-1, 1]) for (const z of [-1, 1]) out.push(bar([x * 0.058, 0, z * 0.058], [x * 0.058, 0.19, z * 0.058], 0.008, IRON));
  out.push(part(new THREE.CylinderGeometry(0.026, 0.026, 0.09, 12), '#efe6cf', at(0, 0.055, 0)));
  return out;
}

function parasol(shut: boolean): THREE.BufferGeometry[] {
  const out = [part(new THREE.CylinderGeometry(0.24, 0.26, 0.09, 24), '#5e6164', at(0, 0.045, 0)), bar([0, 0, 0], [0, 2.52, 0], 0.045, SLAT, true)];
  if (shut) {
    // Folded: hanging pleats, tied at two thirds, narrower to the top.
    const pts = [[0.1, 0.98], [0.115, 1.05], [0.1, 1.35], [0.062, 1.5], [0.1, 1.66], [0.09, 2.1], [0.045, 2.42], [0.0, 2.46]].map(([r, y]) => new THREE.Vector2(r, y));
    const g = new THREE.LatheGeometry(pts, 48);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const a = Math.atan2(p.getZ(i), p.getX(i));
      const k = 1 + 0.24 * Math.cos(a * 8);
      p.setXYZ(i, p.getX(i) * k, p.getY(i), p.getZ(i) * k);
    }
    g.computeVertexNormals();
    out.push(part(g, CANVAS), part(new THREE.TorusGeometry(0.068, 0.012, 6, 20), SLAT, new THREE.Matrix4().makeRotationX(Math.PI / 2).setPosition(0, 1.5, 0)));
  } else {
    const top = part(new THREE.ConeGeometry(1.35, 0.42, 8, 1, true), CANVAS, at(0, 2.33, 0));
    const under = part(new THREE.ConeGeometry(1.34, 0.42, 8, 1, true).scale(-1, 1, 1), '#a89f86', at(0, 2.32, 0));
    out.push(top, under);
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4 + Math.PI / 8;
      out.push(bar([0, 2.08, 0], [Math.cos(a) * 0.75, 2.27, Math.sin(a) * 0.75], 0.014, SLAT), box(0.02, 0.1, 0.02, [Math.sin(a) * 1.33, 2.09, Math.cos(a) * 1.33], CANVAS));
    }
  }
  return out;
}

/** A wall lamp on the front (the wall behind it at z 0): an arm and a six-sided lantern. */
function wallLamp(): [THREE.BufferGeometry[], THREE.BufferGeometry] {
  const m = (y: number) => at(0, y, -0.2);
  return [[
    box(0.09, 0.24, 0.02, [0, 0.02, -0.01], GREEN), bar([0, 0.09, -0.01], [0, 0.17, -0.2], 0.02, GREEN), bar([0, -0.05, -0.01], [0, 0.15, -0.16], 0.014, GREEN),
    part(new THREE.CylinderGeometry(0.02, 0.105, 0.07, 6), GREEN, m(0.115)), part(new THREE.CylinderGeometry(0.06, 0.05, 0.02, 6), GREEN, m(-0.165)),
    ...Array.from({ length: 6 }, (_, k) => {
      const a = (k * Math.PI) / 3 + Math.PI / 6;
      return bar([Math.sin(a) * 0.09, 0.08, -0.2 + Math.cos(a) * 0.09], [Math.sin(a) * 0.058, -0.155, -0.2 + Math.cos(a) * 0.058], 0.009, GREEN);
    }),
  ], part(new THREE.CylinderGeometry(0.084, 0.054, 0.225, 6), WARM, m(-0.04))];
}

export class CafeTerrace {
  readonly group = new THREE.Group();
  private readonly glow = new THREE.MeshBasicMaterial({ vertexColors: true });
  private readonly solids: number[] = [];
  private shown = true;

  /** `frame`: the café's own (src/data/keet_shell.json); `month` 1 to 12; `art`: the café's pictures, for the slate. */
  constructor(private world: World, frame: { o: number[]; a: number; floor: number }, groundAt: Ground, month: number, art: THREE.Texture) {
    const g = this.group;
    g.name = 'café terrace';
    g.position.set(frame.o[0], 0, frame.o[1]);
    g.rotation.y = frame.a;
    g.updateMatrixWorld(true);
    const v = new THREE.Vector3();
    const map = (x: number, z: number): [number, number] => {
      v.set(x, 0, z).applyMatrix4(g.matrixWorld);
      return [v.x, v.z];
    };
    const ground = (x: number, z: number) => groundAt(...map(x, z));
    const cold = month < 4 || month > 9;
    const solid: THREE.BufferGeometry[] = [], lit: THREE.BufferGeometry[] = [];
    const blocks: Prism[] = [];
    const block = (x0: number, z0: number, x1: number, z1: number, y0: number, y1: number) =>
      blocks.push({ m: 'metal', y0, y1, p: [[map(x0, z0), map(x1, z0), map(x1, z1), map(x0, z1)]] } as unknown as Prism);
    const put = (parts: THREE.BufferGeometry[], m: THREE.Matrix4) => solid.push(mergeGeometries(parts).applyMatrix4(m));
    TABLES.forEach(([x, z], i) => {
      const y = ground(x, z);
      put(table(), at(x, y, z, i));
      block(x - 0.24, z - 0.24, x + 0.24, z + 0.24, y, y + 0.74);
      if (cold) {
        put(lantern(), at(x + 0.05, y + 0.746, z - 0.03, 0.5));
        lit.push(part(new THREE.SphereGeometry(1, 8, 6), WARM, new THREE.Matrix4().makeScale(0.009, 0.02, 0.009).setPosition(x + 0.05, y + 0.87, z - 0.03)));
      }
    });
    const [px, pz] = PARASOL;
    const py = ground(px, pz);
    put(parasol(cold), at(px, py, pz));
    block(px - 0.1, pz - 0.1, px + 0.1, pz + 0.1, py, py + 2.4);
    // The chalkboard: two boards leaning together, a slate on each.
    const [bx, bz] = BOARD;
    const by = ground(bx, bz);
    const slates: THREE.BufferGeometry[] = [];
    const [u0, v0, s] = tileAt(12);
    for (const side of [-1, 1]) {
      const m = at(bx, by, bz, 0.25).multiply(new THREE.Matrix4().makeRotationY(side > 0 ? 0 : Math.PI)).multiply(new THREE.Matrix4().makeTranslation(0, 0, 0.2)).multiply(new THREE.Matrix4().makeRotationX(-0.2));
      put([box(0.05, 1, 0.025, [-0.29, 0.5, 0], SLAT), box(0.05, 1, 0.025, [0.29, 0.5, 0], SLAT), box(0.6, 0.05, 0.025, [0, 0.975, 0], SLAT), box(0.6, 0.05, 0.025, [0, 0.2, 0], SLAT), box(0.55, 0.76, 0.012, [0, 0.59, 0], '#1d2022')], m);
      const p = new THREE.PlaneGeometry(0.53, 0.73).translate(0, 0.587, 0.008);
      const uv = p.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + uv.getX(i) * s, v0 + uv.getY(i) * s);
      slates.push(p.applyMatrix4(m));
    }
    block(bx - 0.3, bz - 0.22, bx + 0.3, bz + 0.22, by, by + 0.98);
    for (const x of [3.72, 5.52]) {
      const [arm, light] = wallLamp();
      put(arm, at(x, frame.floor + 2.2, 0));
      lit.push(light.applyMatrix4(at(x, frame.floor + 2.2, 0)));
    }
    const all = mergeGeometries(solid);
    const body = new THREE.Mesh(all, snowy(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 })));
    body.castShadow = true;
    const chalk = new THREE.Mesh(mergeGeometries(slates), new THREE.MeshStandardMaterial({ map: art, roughness: 0.85 }));
    const lamps = new THREE.Mesh(mergeGeometries(lit), this.glow);
    for (const m of [body, chalk, lamps]) {
      m.receiveShadow = m !== lamps;
      m.userData.ignoreRay = true;
      m.raycast = () => {};
      g.add(m);
    }
    const first = world.addPrisms(blocks);
    blocks.forEach((_, i) => this.solids.push(first + i));
    reflectionSkips.objects.add(g);
  }

  update(fine: boolean, night: number): void {
    this.group.visible = fine;
    if (fine !== this.shown) {
      this.shown = fine;
      for (const i of this.solids) this.world.setSolid(i, fine);
    }
    this.glow.color.setScalar(0.75 + 3.2 * night);
  }
}
