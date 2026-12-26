import type { Lying, Stroke } from './pool.mjs';

export const SEATS: number;
export const WIN: number;
export const AFTER: number;
export const AGAIN_MS: number;
export const OVER_MS: number;
export const WAY: number;
export const FULL: number;
export const TOP: number;
export function shown(t: number): number;
export function rolled(s: number): number;
export function shotOf(m: Record<string, unknown>): Stroke | null;
export interface PoolPlayer {
  name: string;
  shots: number;
  balls: number;
  won: number;
}
export class Pool {
  constructor(seed?: number);
  players: PoolPlayer[];
  turn: number;
  seed: number;
  balls: Lying[];
  until: number;
  potted: number;
  scratch: boolean;
  over: boolean;
  winner: string;
  readonly shooter: string | null;
  readonly left: number;
  find(name: string): PoolPlayer | null;
  join(name: string): boolean;
  leave(name: string): boolean;
  again(name: string, now: number): boolean;
  fresh(turn: number): void;
  shoot(name: string, s: Stroke | null, now: number): { balls: Lying[]; down: number[]; first: number; t: number } | null;
  step(now: number): boolean;
  state(): Record<string, unknown>;
  static read(s: unknown): Pool | null;
}
