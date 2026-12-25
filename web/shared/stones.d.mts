// Types for stones.mjs (the stones a zombie throws, shared with the server).

export const STONE: {
  near: number; far: number; close: number; fog: number;
  wind: number; after: number; every: [number, number]; alone: number;
  air: [number, number]; drop: number; fastest: number; g: number;
  size: number; body: number; shot: number; hand: [number, number, number];
  damage: [number, number]; shove: number; miss: [number, number, number]; lead: number; aloft: number; spare: number; lag: number;
  from: number; per: number; most: number; share: number; last: number;
};

/** Where a stone left the hand, and how fast (m/s) */
export interface Flight { x: number; y: number; z: number; vx: number; vy: number; vz: number }
interface Point { x: number; y: number; z: number }
interface Block { p: number[][][]; y0: number; y1: number; d?: number | boolean; m?: string; glass?: number }
export interface Met { u: number; m: string; glass: number; nx: number; ny: number; nz: number }
export interface Blocks { size: number; first(ax: number, ay: number, az: number, bx: number, by: number, bz: number, gone?: ((glass: number) => boolean) | null): Met | null }
export interface StoneWorld {
  blocks: Blocks[];
  gone?: ((glass: number) => boolean) | null;
  ground(x: number, z: number): number;
  roof(x: number, z: number): number;
  door?: ((ax: number, az: number, bx: number, bz: number, y: number) => boolean) | null;
}

export function throwersOf(n: number, size: number, kind?: string, players?: number): number;
export function throwersUp(players: number): number;
export function airTime(d: number, h?: number): number;
export function throwTo(s: Flight, x: number, y: number, z: number, t: number): boolean;
export function stoneAt(s: Flight, t: number, out?: Point): Point;
export function meets(s: Flight, t0: number, t1: number, x: number, y: number, z: number, tall?: number, r?: number): number;
export function blocksOf(prisms: readonly Block[], o?: { height?: (x: number, z: number) => number; panes?: number }): Blocks;
export function pathEnd(world: StoneWorld, s: Flight, most?: number): { t: number; m: string; glass: number; nx: number; ny: number; nz: number } | null;
