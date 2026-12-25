// Types for arenas.mjs (where the Zombies game is played, shared with the server).

import type { Bounds } from './bounds.mjs';
import type { Prism } from '../src/world/houseData';
import type { Church } from './church.mjs';
import type { Cafe } from './sparrenhof.mjs';
import type { Keet, KeetDoor } from './keet.mjs';
import type { TreeSpot } from './trees.mjs';
import type { Area, Spot } from './zombies.mjs';

export interface Arena {
  id: string;
  /** At home: where the horde heads with nobody to chase */
  home?: [number, number];
  /** In Smetlede: the middle of its circle and its radius (m) */
  center?: [number, number];
  radius?: number;
  /** At the edge of a wood: the horde comes out from among its trees (shared/sparrenhof.mjs) */
  woods?: boolean;
  /** In Smetlede: a ring (world x, z) added to the circle (the café at the church and round it) */
  also?: [number, number][];
}

export const ARENAS: Arena[];
export function arenaOf(id: string | undefined | null): Arena;
export function portalOf(a: Arena): { id: string; name: string; x: number; z: number; yaw: number; out: number[]; car: number[] } | undefined;
export function arenaEdge(a: Arena, edges: { map: Bounds; party: Bounds }): Bounds;
export function arenaHome(a: Arena): { x: number; z: number };
export function arenaPrisms<P extends { p: number[][][] }>(prisms: P[], edge: Bounds): P[];
export function villageGround(a: Arena, edge: Bounds, village: { prisms?: Prism[]; walls?: Prism[]; trees?: TreeSpot[] }, church: Church, cafe: Cafe, keet?: Keet | null, corner?: Cafe | null, ways?: Prism[]): { prisms: Prism[]; areas: Area[]; doors: KeetDoor[]; relief: (height: (x: number, z: number) => number, base: number) => (x: number, z: number) => number };
export function arenaSpots(a: Arena, spots: Spot[], village: { prisms?: Prism[] }, cafe: Cafe): Spot[];
