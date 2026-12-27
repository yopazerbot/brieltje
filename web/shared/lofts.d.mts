import type { ClimbSpec } from './climbs.mjs';

/** shared/lofts.json: the floors on the roofs per Zombies place, in rows (tools/roofwalk.mjs) */
export interface LoftsData {
  places: Record<string, { x0: number; z0: number; rows: number[][]; shut: number[] }>;
}

/** The floors on a place's roofs: the outdoor grid's square, m, whether it slopes, the sides with a wall (1 +x, 2 -x, 4 +z, 8 -z); with the ways between them and the ground. */
export interface Lofts {
  x0: number;
  z0: number;
  I: Int16Array;
  J: Int16Array;
  Y: Float32Array;
  D: Uint8Array;
  S: Uint8Array;
  climbs: ClimbSpec[];
}

/** m up or down from one square to the next at most, and that much on a drawn slope */
export const STEP: number;
export const STEEP: number;

/** One floor on a roof as tools/roofwalk.mjs finds it: its square, height (m), whether it slopes, the sides with a wall */
export interface LoftCell {
  i: number;
  j: number;
  y: number;
  drawn: boolean | number;
  shut?: number;
}

/** The floors of a place in rows, as lofts.json has them, and back. */
export function packLofts(cells: LoftCell[], x0: number, z0: number): LoftsData['places'][string];
export function unpackLofts(p: { x0: number; z0: number; rows: number[][]; shut?: number[] }): Omit<Lofts, 'climbs'>;

/** What the roofs' part of the grid is made on: the grid's other parts (zombies.mjs navBase). */
export interface LoftGround {
  x0: number;
  z0: number;
  nx: number;
  nz: number;
  n: number;
  m: number;
  H: { colAt(x: number, z: number): number };
  FY: ArrayLike<number>;
  colStart: ArrayLike<number>;
  block: ArrayLike<number>;
  enabled: ArrayLike<number>;
  edge: { inside(x: number, z: number): boolean };
  ground(x: number, z: number): number;
}

/** The roofs' part of a place's grid: per loft its square, height and slopes; the first of each square; the plain joins. */
export interface LoftGrid {
  r: number;
  K: Int32Array;
  Y: Float32Array;
  GX: Float32Array;
  GZ: Float32Array;
  at: Uint16Array;
  start: Int32Array;
  to: Int32Array;
  cost: Uint8Array;
  rowOf: Map<number, number>;
}

/** Null with floors made for another edge of the place. */
export function loftGrid(lofts: Omit<Lofts, 'climbs'>, g: LoftGround): LoftGrid | null;

/** What makeNav takes as `lofts` at place `id`; null where there is no roof. */
export function loftsAt(id: string, lofts: LoftsData, climbs: { places: Record<string, ClimbSpec[]> }): Lofts | null;
