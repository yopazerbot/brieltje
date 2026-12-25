import * as THREE from 'three';
import type { Bunch } from './cafeRoomsPack';

/** The flat mirrors on the walls of a home's rooms, found among what stands in there (for world/roomMirror.ts, which draws what they show). */

/** One flat mirror in the world: its middle, the way it faces, and half its sides across that. */
export interface FlatMirror {
  middle: THREE.Vector3;
  normal: THREE.Vector3;
  right: THREE.Vector3;
  up: THREE.Vector3;
  half: [number, number];
  room: number;
}

/** Smaller than this (square metres) it is a shaving mirror: its room's picture will do */
const LEAST = 0.05;
/** Triangles whose planes are less apart than this (m, and as part of a way) are one mirror */
export const SAME = 0.004;

/** The upright mirrors among a room's things, `from` where the home's model has its middle in the world. `isMirror`: whether a number of the palette is a mirror's. */
export function mirrorsIn(b: Bunch, room: number, isMirror: (palette: number) => boolean, from = new THREE.Vector3()): FlatMirror[] {
  const [p, q, r] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const found: { normal: THREE.Vector3; off: number; area: number; corners: number[] }[] = [];
  const at = (i: number, v: THREE.Vector3) => v.fromArray(b.position, i * 3);
  for (let t = 0; t < b.index.length; t += 3) {
    const corners = [b.index[t], b.index[t + 1], b.index[t + 2]];
    if (!isMirror(b.more[corners[0] * 4 + 2])) continue;
    at(corners[0], p);
    const n = at(corners[1], q).sub(p).cross(at(corners[2], r).sub(p)).clone();
    const area = n.length() / 2;
    if (area < 1e-7 || Math.abs(n.y) > area * 0.5) continue; // no wall mirror
    n.divideScalar(area * 2);
    // The way it faces is its normals', whichever way round its triangles are.
    if (n.x * b.normal[corners[0] * 4] + n.y * b.normal[corners[0] * 4 + 1] + n.z * b.normal[corners[0] * 4 + 2] < 0) n.negate();
    const off = n.dot(p);
    let one = found.find((f) => f.normal.distanceToSquared(n) < 1e-4 && Math.abs(f.off - off) < SAME && near(b, f.corners, p));
    if (!one) found.push((one = { normal: n, off, area: 0, corners: [] }));
    one.area += area;
    one.corners.push(...corners);
  }
  return found.filter((f) => f.area >= LEAST).map(({ normal, off, corners }) => {
    const up = new THREE.Vector3(0, 1, 0).addScaledVector(normal, -normal.y).normalize();
    const right = new THREE.Vector3().crossVectors(up, normal);
    const [lo, hi] = [[Infinity, Infinity], [-Infinity, -Infinity]];
    for (const i of corners) {
      at(i, p);
      [p.dot(right), p.dot(up)].forEach((v, k) => {
        lo[k] = Math.min(lo[k], v);
        hi[k] = Math.max(hi[k], v);
      });
    }
    const middle = normal.clone().multiplyScalar(off).addScaledVector(right, (lo[0] + hi[0]) / 2).addScaledVector(up, (lo[1] + hi[1]) / 2).add(from);
    return { middle, normal, right, up, half: [(hi[0] - lo[0]) / 2, (hi[1] - lo[1]) / 2], room };
  });
}

/** Whether `p` lies within a hand of what is there already: two mirrors on one wall are two. */
function near(b: Bunch, corners: number[], p: THREE.Vector3): boolean {
  for (const i of corners) if (Math.hypot(b.position[i * 3] - p.x, b.position[i * 3 + 1] - p.y, b.position[i * 3 + 2] - p.z) < 0.6) return true;
  return false;
}

/** A place in a view before the division by its depth */
export interface Place {
  x: number;
  y: number;
  w: number;
}
/** What lies nearer the eye's own plane than this, or behind it, is out of the view */
const BEFORE = 0.02;

/** A flat shape (its corners in order round) as far as `side` is positive. */
const cut = (shape: Place[], side: (p: Place) => number): Place[] =>
  shape.flatMap((a, i) => {
    const b = shape[(i + 1) % shape.length], p = side(a), q = side(b), out = p >= 0 ? [a] : [];
    if (p >= 0 !== q >= 0) {
      const t = p / (p - q);
      out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, w: a.w + (b.w - a.w) * t });
    }
    return out;
  });

/**
 * The part of the picture (left, foot, right, head; -1 to 1) that flat shapes take up, no more than `within` it; null: none of
 * it. Each shape is cut to the view first: a mirror beside the eye, half behind it, took up the whole picture before.
 */
export function shownPart(shapes: readonly Place[][], [left, foot, right, head]: readonly number[] = [-1, -1, 1, 1]): [number, number, number, number] | null {
  const sides: ((p: Place) => number)[] = [(p) => p.w - BEFORE, (p) => p.x - left * p.w, (p) => right * p.w - p.x, (p) => p.y - foot * p.w, (p) => head * p.w - p.y];
  const seen = shapes.flatMap((s) => sides.reduce(cut, s));
  if (!seen.length) return null;
  const xs = seen.map((p) => p.x / p.w), ys = seen.map((p) => p.y / p.w);
  const part: [number, number, number, number] = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  return part[2] - part[0] > 0.004 && part[3] - part[1] > 0.004 ? part : null;
}

/** How large such a part shows in a view that many pixels wide and high: the side of a square as large. */
export const across = (part: [number, number, number, number], width: number, height: number): number => Math.sqrt(((part[2] - part[0]) / 2) * width * ((part[3] - part[1]) / 2) * height);
