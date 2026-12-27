// Types for sparrenhof.mjs (the café Sparrenhof's blocks and stairs, the tree huts, and the wood round it).
import type { Prism } from '../src/world/houseData';
import type { Area, Spot } from './zombies.mjs';
import type { TreeSpot } from './trees.mjs';

type Point = { x: number; y: number; z: number };
type Stair = { id: string; foot: Point; top: Point; risers: number; rise: number; going: number };
/** A tree hut in the wood (tools/tree_huts.py): its trees, floors (the platform first), stairs, finer grid and footprint */
export interface TreeHut {
  id: string;
  trees: number[][];
  floors: Point[];
  stairs: Stair[];
  area: Area;
  footprint: number[][];
}
/** One of its doors, in the world (web/src/world/doors.ts takes it as it is) */
export interface CafeDoor {
  id: string;
  name: string;
  open: boolean;
  both?: boolean;
  y0: number;
  y1: number;
  panels: { a: [number, number]; b: [number, number]; offset: number; thickness: number; glass: boolean; glassNo?: number; outside?: 1 | -1; swing?: number; [k: string]: unknown }[];
}
export interface Cafe {
  /** Its blocks for walking into: the outside, the rooms, the breakable panes (`m: 'glass'`, numbered in `glass`), the huts' */
  prisms: Prism[];
  /** The rooms' floor (the game's height), and whether (x, z) lies in the building (its porch left out) */
  floor: number;
  contains(x: number, z: number): boolean;
  /** Each room's floor, a block named after it; it counts as that room up to `top` */
  rooms: (Prism & { top: number })[];
  doors: CafeDoor[];
  /** The numbers of its panes (windows and door glass) */
  panes: number[];
  doorIds: Set<string>;
  publicPane(i: unknown): boolean;
  spots: { name: string; x: number; z: number; y: number }[];
  /** The rooms as solid blocks, for what is put down out of doors */
  fill: Prism[];
  /** The café's outlines on the plan: the open data's standing blocks in them make way for its own */
  outlines: number[][][];
  clear: number[][][];
  area: Area;
  /** The zombies' finer grids: the café's, then each hut's */
  areas: Area[];
  stairs: Stair[];
  roofs: { id: string; at: Point }[];
  huts: TreeHut[];
}
export const CAFE_PANES: { glass: number; doorGlass: number; size: number };
export const CAFE_DOOR: RegExp;
/** The blocks as the zombies' grid takes them with the café's rooms open */
export function cafeGround(prisms: Prism[], cafe: Cafe): Prism[];
/** Whose building it is: its name in an error, its landmark, its panes' numbers and what its door ids look like */
export interface CafeOwn {
  name: string;
  lm: string;
  panes: { glass: number; doorGlass: number; size: number };
  door: RegExp;
}
/** `own`: another building made the same way (cornerCafe.mjs, lanHall.mjs); the café Sparrenhof without it */
export function makeCafe(data: unknown, ground: number, huts?: unknown, own?: CafeOwn): Cafe;
export function cafePrisms(prisms: Prism[], cafe: Cafe): Prism[];
export function woodTrunks(trees: readonly TreeSpot[], cafe: Cafe, box: { minX: number; maxX: number; minZ: number; maxZ: number }): Prism[];
export const WOOD_DEPTH: number;
export const HUT_KEEP: number;
export function woodSpots(spots: Spot[], prisms: Prism[], cafe: Cafe): (Spot & { wood: true })[];
