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

/** What makeNav takes as `lofts` at place `id`; null where there is no roof. */
export function loftsAt(id: string, lofts: LoftsData, climbs: { places: Record<string, ClimbSpec[]> }): Lofts | null;
