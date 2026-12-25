import * as THREE from 'three';
import type { Point, WayRope } from './rope';

/**
 * What hangs from a rope between two roofs for the time of year: small warm lights in the Christmas season, as along the
 * gutters round the square (world/christmas.ts makes them), bunting in summer. It goes with the rope as that sways.
 */

export type Trim = 'lights' | 'bunting' | null;

/** m between two lights and between two flags; a flag's width and height; how far a light hangs under its rope */
const LIGHTS = { apart: 0.46, under: 0.05 };
const FLAGS = { apart: 0.36, wide: 0.2, high: 0.27 };
const COLOURS = ['#b8402f', '#d9a832', '#2f659a', '#3d8450', '#ddd6c6'].map((c) => new THREE.Color(c));

const P: Point = { x: 0, y: 0, z: 0 };
const M = new THREE.Matrix4();

/** The rope's line that carries it: a bridge's hand ropes, or the rope itself. */
type Line = (t: number, out: Point) => Point;
const lines = (rope: WayRope): Line[] => (rope.spec.kind === 'bridge' ? [-1, 1].map((s): Line => (t, out) => rope.hand(t, s, out)) : [(t, out) => rope.point(t, out)]);

export class RopeTrim {
  readonly mesh: THREE.Object3D;
  private readonly write: (time: number, gust: number) => void;

  /** `bulbs` makes so many lights, not placed yet; null when there are none to be had. */
  static make(rope: WayRope, what: Trim, bulbs: (n: number) => THREE.InstancedMesh | null): RopeTrim | null {
    if (!what) return null;
    const on = lines(rope);
    if (what === 'bunting') return new RopeTrim(...bunting(rope, on));
    const each = Math.max(2, Math.round(rope.length / LIGHTS.apart));
    const mesh = bulbs(each * on.length);
    if (!mesh) return null;
    mesh.frustumCulled = false;
    return new RopeTrim(mesh, () => {
      on.forEach((line, k) => {
        for (let i = 0; i < each; i++) {
          line((i + 0.5) / each, P);
          mesh.setMatrixAt(k * each + i, M.makeTranslation(P.x, P.y - LIGHTS.under, P.z));
        }
      });
      mesh.instanceMatrix.needsUpdate = true;
    });
  }

  private constructor(mesh: THREE.Object3D, write: (time: number, gust: number) => void) {
    this.mesh = mesh;
    this.write = write;
    this.draw(0, 0);
  }

  /** As the rope hangs now; `gust` 0 to 1: how the flags lift. */
  draw(time: number, gust: number): void {
    this.write(time, gust);
  }
}

function bunting(rope: WayRope, on: Line[]): [THREE.Mesh, (time: number, gust: number) => void] {
  const each = Math.max(2, Math.floor((rope.length - 0.4) / FLAGS.apart));
  const n = each * on.length;
  const pos = new Float32Array(n * 9);
  const nor = new Float32Array(n * 9);
  const col = new Float32Array(n * 9);
  for (let i = 0; i < n; i++) for (let v = 0; v < 3; v++) COLOURS[(i * 3 + Math.floor(i / each)) % COLOURS.length].toArray(col, i * 9 + v * 3);
  const g = new THREE.BufferGeometry();
  const at = new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage);
  const face = new THREE.BufferAttribute(nor, 3).setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('position', at);
  g.setAttribute('normal', face);
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const { a, b } = rope.spec;
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), rope.length / 2 + 2);
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide });
  material.name = 'roofs bunting';
  const mesh = new THREE.Mesh(g, material);
  mesh.name = `bunting ${rope.spec.id}`;
  mesh.castShadow = true;
  mesh.userData.ignoreRay = true;
  mesh.raycast = () => {};
  const Q: Point = { x: 0, y: 0, z: 0 };
  const [rx, rz] = rope.right;
  return [mesh, (time, gust) => {
    on.forEach((line, k) => {
      for (let i = 0; i < each; i++) {
        const t = (0.2 + (i + 0.5) * FLAGS.apart) / rope.length;
        const half = FLAGS.wide / 2 / rope.length;
        line(t - half, P);
        line(t + half, Q);
        const lift = (0.12 + 0.75 * gust) * (0.75 + 0.35 * Math.sin(time * (3.1 + (i % 5) * 0.37) + i * 1.9 + k * 2)) * (k ? 1 : -1);
        const [out, down] = [Math.sin(lift) * FLAGS.high, Math.cos(lift) * FLAGS.high];
        const o = (k * each + i) * 9;
        pos.set([P.x, P.y, P.z, Q.x, Q.y, Q.z, (P.x + Q.x) / 2 + rx * out, (P.y + Q.y) / 2 - down, (P.z + Q.z) / 2 + rz * out], o);
        const [nx, ny, nz] = [rx * Math.cos(lift), Math.sin(lift), rz * Math.cos(lift)];
        for (let v = 0; v < 3; v++) nor.set([nx, ny, nz], o + v * 3);
      }
    });
    at.needsUpdate = face.needsUpdate = true;
  }];
}
