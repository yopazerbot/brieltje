import * as THREE from 'three';
import type { Prism, Ring } from './houseData';

type Point = Ring[number];
const distance = (a: Point, b: Point) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const lerp = THREE.MathUtils.lerp;

/** A clipped garden hedge: slightly narrower and lower at its tips, with rounded shoulders.
 * Build along both long edges of its footprint, following the relief under each side. */
export function clippedHedge(p: Prism, step: number, ground: (x: number, z: number) => number): THREE.BufferGeometry | undefined {
  const ring = p.p[0];
  if (p.p.length !== 1 || ring.length !== 4 || p.y1 - p.y0 < 0.45) return;
  const first = distance(ring[0], ring[1]) >= distance(ring[1], ring[2]) ? 0 : 1;
  const [a, b, c, d] = [0, 1, 2, 3].map(i => ring[(first + i) % 4]);
  const length = Math.max(distance(a, b), distance(d, c));
  const w0 = distance(a, d);
  const w1 = distance(b, c);
  if (Math.min(w0, w1) < 0.25 || Math.max(w0, w1) > Math.min(2, length / 2)) return;
  // A cut at a junction can leave a diagonal sliver: keep the original outline there.
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const squareEnd = (l: Point, r: Point) =>
    Math.abs(dx * (r[0] - l[0]) + dz * (r[1] - l[1])) < 0.2 * distance(a, b) * distance(l, r);
  if (!squareEnd(a, d) || !squareEnd(b, c)) return;
  const cross = (l: Point, r: Point) => dx * (r[1] - l[1]) - dz * (r[0] - l[0]);
  if (cross(a, d) * cross(b, c) <= 0) return;
  const winding = cross(a, d) > 0;
  const pos: number[] = [];
  const uv: number[] = [];
  const crest: number[] = []; // 1 at the corners of its flat top
  type Vertex = [number, number, number, number?];
  const face = (corners: Vertex[], flip: boolean, top: boolean, end: boolean) => {
    const useX = end ? Math.abs(dx) < Math.abs(dz) : Math.abs(dx) >= Math.abs(dz);
    for (let i = 1; i < corners.length - 1; i++) {
      for (const [x, y, z, up = 0] of [corners[0], corners[flip ? i + 1 : i], corners[flip ? i : i + 1]]) {
        pos.push(x, y, z);
        crest.push(up);
        if (top) uv.push(x, -z);
        else uv.push(useX ? x : z, y);
      }
    }
  };

  const tipLength = Math.min(0.24, length * 0.12);
  const middleLength = length - 2 * tipLength;
  const pieces = Math.ceil(middleLength / step);
  const stations = [0];
  for (let i = 0; i <= pieces; i++) stations.push(tipLength + middleLength * i / pieces);
  stations.push(length);
  let prev: Vertex[] = [];
  for (const s of stations) {
    const t = s / length;
    const lx = lerp(a[0], b[0], t), lz = lerp(a[1], b[1], t);
    const rx = lerp(d[0], c[0], t), rz = lerp(d[1], c[1], t);
    const width = Math.hypot(rx - lx, rz - lz);
    const tip = s === 0 || s === length;
    const trim = tip ? 0.08 : 0;
    const shoulder = Math.min(0.10, width * 0.18);
    // A few centimetres of uneven clipping on either side, fixed in world space.
    const uneven = (x: number, z: number) => 0.025 * Math.sin(x + 1.7 * z) + 0.016 * Math.sin(2.9 * x - 2.3 * z + 1);
    const leftTop = p.y1 - (tip ? 0.065 : 0) + uneven(lx, lz);
    const rightTop = p.y1 - (tip ? 0.065 : 0) + uneven(rx, rz);
    const point = (fraction: number, height: number, up = 0): Vertex => {
      const x = lerp(lx, rx, fraction), z = lerp(lz, rz, fraction);
      return [x, ground(x, z) + height, z, up];
    };
    const row = [
      point(trim, p.y0), point(trim, leftTop - shoulder), point(trim + shoulder / width, leftTop, 1),
      point(1 - trim - shoulder / width, rightTop, 1), point(1 - trim, rightTop - shoulder), point(1 - trim, p.y0),
    ];
    if (tip) face(row, (s === 0) === winding, false, true);
    for (let i = 0; i < prev.length - 1; i++) {
      face([prev[i], prev[i + 1], row[i + 1], row[i]], !winding, i === 2, false);
    }
    prev = row;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.computeVertexNormals();
  geo.userData.crest = crest; // where snow lies (world/houseMeshes.ts)
  return geo;
}
