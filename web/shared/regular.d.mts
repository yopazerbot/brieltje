import type { Darts } from './darts.mjs';
import type { Lying } from './pool.mjs';
import type { Pool } from './poolGame.mjs';
export const REGULAR: string;
export const FIRST: { darts: number; pool: number };
export function aimAt(left: number): [number, number];
export function shotAt(balls: readonly Lying[]): { x: number; y: number; v: number; ease: number };
export class Regular<K extends 'darts' | 'pool' = 'darts' | 'pool'> {
  constructor(kind: K, dice?: () => number);
  readonly kind: K;
  skill: number;
  meet(game: Darts | Pool): boolean;
  part(game: Darts | Pool): boolean;
  act(game: K extends 'darts' ? Darts : Pool, now: number): (K extends 'darts' ? [number, number] : { x: number; y: number; v: number; top: number }) | null;
}
