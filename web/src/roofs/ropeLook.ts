import * as THREE from 'three';
import type { Point, WayRope } from './rope';

/**
 * A rope between two roofs, drawn: on a bridge two ropes side by side to walk on, a hand rope either side and the ties
 * that hold them together; on its own one thick one. All in one draw, its corners written again only while it moves
 * (roofs/rope.ts says how it hangs), so an empty rope costs nothing but the draw. Never thinner than a pixel, as the
 * cables over the streets (world/thinWires.ts `wireOut`).
 */

const SIZE = { foot: 0.0165, pair: 0.0145, hand: 0.0115, tie: 0.0055 };
/** m between two ties, and between two corners of a rope */
const TIES = 0.92;
const PIECE = 0.36;
/** A rope's lay: a strand is once round it every so many radii */
const LAY = 7;

const A = new THREE.Vector3();
const B = new THREE.Vector3();
const D = new THREE.Vector3();
const U = new THREE.Vector3();
const S = new THREE.Vector3();
const P: Point = { x: 0, y: 0, z: 0 };
const Q: Point = { x: 0, y: 0, z: 0 };

interface Strand {
  /** Its first corner, how many rings, how many corners round, how thick */
  first: number;
  rings: number;
  sides: number;
  r: number;
  at(i: number, out: Point): void;
}

export class RopeLook {
  readonly mesh: THREE.Mesh;
  private readonly strands: Strand[] = [];
  private readonly position: THREE.BufferAttribute;
  private readonly normal: THREE.BufferAttribute;
  private readonly out: THREE.BufferAttribute;

  /** `thick`: half as thick as a single one is (m). */
  constructor(readonly rope: WayRope, material: THREE.Material, thick = SIZE.foot) {
    const { spec, length } = rope;
    const n = Math.max(12, Math.round(length / PIECE));
    let corners = 0;
    const strand = (rings: number, sides: number, r: number, at: Strand['at']): void => {
      this.strands.push({ first: corners, rings, sides, r, at });
      corners += rings * (sides + 1);
    };
    if (spec.kind === 'bridge') {
      for (const s of [-1, 1]) strand(n + 1, 6, SIZE.pair, (i, p) => this.beside(rope.point(i / n, p), s * 0.019));
      for (const s of [-1, 1]) strand(n + 1, 6, SIZE.hand, (i, p) => rope.hand(i / n, s, p));
      const ties = Math.round(length / TIES);
      for (let k = 1; k < ties; k++) {
        for (const s of [-1, 1]) {
          strand(4, 4, SIZE.tie, (i, p) => {
            rope.point(k / ties, Q);
            rope.hand(k / ties, s, p);
            // From under the foot ropes up over the hand rope, and a little knot's end beyond it.
            const f = [0, 0.06, 1, 1.025][i];
            const below = i === 0 ? -0.022 : 0;
            p.x = Q.x + (p.x - Q.x) * f;
            p.y = Q.y + below + (p.y - Q.y) * f;
            p.z = Q.z + (p.z - Q.z) * f;
          });
        }
      }
    } else strand(n + 1, 8, thick, (i, p) => rope.point(i / n, p));

    const uv = new Float32Array(corners * 2);
    const index: number[] = [];
    for (const s of this.strands) {
      let long = 0; // m along it
      for (let i = 0; i < s.rings; i++) {
        s.at(i, P);
        if (i) long += Math.hypot(P.x - A.x, P.y - A.y, P.z - A.z);
        A.set(P.x, P.y, P.z);
        for (let j = 0; j <= s.sides; j++) {
          const v = s.first + i * (s.sides + 1) + j;
          uv[v * 2] = j / s.sides;
          uv[v * 2 + 1] = long / (LAY * s.r);
          if (i + 1 < s.rings && j < s.sides) {
            const w = v + s.sides + 1;
            index.push(v, w + 1, v + 1, v, w, w + 1);
          }
        }
      }
    }
    const g = new THREE.BufferGeometry();
    const moving = (): THREE.BufferAttribute => new THREE.BufferAttribute(new Float32Array(corners * 3), 3).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', (this.position = moving()));
    g.setAttribute('normal', (this.normal = moving()));
    g.setAttribute('wireOut', (this.out = moving()));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setIndex(index);
    this.mesh = new THREE.Mesh(g, material);
    this.mesh.name = `rope ${spec.id}`;
    const [a, b] = [spec.a, spec.b];
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), length / 2 + 2);
    this.mesh.userData.ignoreRay = true;
    this.mesh.raycast = () => {};
    this.draw();
  }

  /** `p` moved `m` to the right of the rope's way. */
  private beside(p: Point, m: number): void {
    p.x += this.rope.right[0] * m;
    p.z += this.rope.right[1] * m;
  }

  /** Its corners written as it hangs now. */
  draw(): void {
    const { right } = this.rope;
    S.set(right[0], 0, right[1]);
    const pos = this.position.array as Float32Array;
    const nor = this.normal.array as Float32Array;
    const out = this.out.array as Float32Array;
    for (const s of this.strands) {
      for (let i = 0; i < s.rings; i++) {
        s.at(Math.max(0, i - 1), P);
        A.set(P.x, P.y, P.z);
        s.at(Math.min(s.rings - 1, i + 1), P);
        D.set(P.x, P.y, P.z).sub(A).normalize();
        s.at(i, P);
        // Two directions square to it: to the side as far as that goes, and up from both.
        B.copy(S).addScaledVector(D, -S.dot(D));
        if (B.lengthSq() < 0.02) B.set(this.rope.way[0], 0, this.rope.way[1]).addScaledVector(D, -(this.rope.way[0] * D.x + this.rope.way[1] * D.z));
        B.normalize();
        U.crossVectors(D, B);
        for (let j = 0; j <= s.sides; j++) {
          const a = (j / s.sides) * Math.PI * 2;
          const [c, d] = [Math.cos(a), Math.sin(a)];
          const v = (s.first + i * (s.sides + 1) + j) * 3;
          for (const [k, x, y, at] of [[0, B.x, U.x, P.x], [1, B.y, U.y, P.y], [2, B.z, U.z, P.z]] as const) {
            const dir = x * c + y * d;
            nor[v + k] = dir;
            out[v + k] = dir * s.r;
            pos[v + k] = at + dir * s.r;
          }
        }
      }
    }
    this.position.needsUpdate = this.normal.needsUpdate = this.out.needsUpdate = true;
  }
}
