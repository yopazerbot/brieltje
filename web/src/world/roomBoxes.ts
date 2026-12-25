import type * as THREE from 'three';

/**
 * A home's lit rooms as plain boxes, for an eye that looks into them from outside: their light was worked out beforehand with
 * the shade of every corner in it (world/homeRooms.ts), so the screen's own corner shade leaves them alone (aoReach.ts). On
 * top of that light it drew specks along the edges of white walls.
 */
export interface BakedRooms {
  /** From the world to the rooms' own axes (u, height, d) */
  to: THREE.Matrix4;
  /** Along those axes, lowest corner and highest (u y d u y d), of the rooms in view, the nearest first */
  boxes: (readonly number[])[];
}

/** Metres a box reaches past its room's floor: into a doorway, short of the outer face of a wall. */
const ROUND = 0.12;

/** A floor's outline (u d u d …) in rectangles side by side along u, each u0 d0 u1 d1; beside a slanting edge as far as its middle. */
export function rectangles(ring: readonly number[]): [number, number, number, number][] {
  const out: [number, number, number, number][] = [];
  const us = [...new Set(ring.filter((_, i) => !(i & 1)))].sort((a, b) => a - b);
  for (let i = 1; i < us.length; i++) {
    const [from, to] = [us[i - 1], us[i]], mid = (from + to) / 2, cuts: number[] = [];
    for (let k = 0, j = ring.length - 2; k < ring.length; j = k, k += 2)
      if (ring[j] > mid !== ring[k] > mid) cuts.push(ring[j + 1] + ((ring[k + 1] - ring[j + 1]) * (mid - ring[j])) / (ring[k] - ring[j]));
    cuts.sort((a, b) => a - b);
    for (let k = 1; k < cuts.length; k += 2) {
      const same = out.find((r) => r[2] === from && r[1] === cuts[k - 1] && r[3] === cuts[k]);
      if (same) same[2] = to;
      else out.push([from, cuts[k - 1], to, cuts[k]]);
    }
  }
  return out;
}

/** The boxes of a room whose floor (one outline or more) lies at `foot` and its ceiling at `head`. */
export const roomBoxes = (floors: readonly (readonly number[])[], foot: number, head: number): number[][] =>
  floors.flatMap(rectangles).map(([u0, d0, u1, d1]) => [u0 - ROUND, foot - ROUND, d0 - ROUND, u1 + ROUND, head + ROUND, d1 + ROUND]);
