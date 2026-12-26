export const ORDER: readonly number[];
export const RINGS: { bull: number; outer: number; treble: [number, number]; double: [number, number]; edge: number };
export const START: number;
export const DARTS: number;
export const FAR: number;
export const SEATS: number;
export const PULL_MS: number;
export const AGAIN_MS: number;
export const OVER_MS: number;
export const CHALK: number;

export interface Hit {
  /** 1 to 20, 25 the bull, 0 beside the segments */
  n: number;
  times: number;
  points: number;
}
export function scoreAt(x: number, y: number): Hit;
export function middleOf(n: number, times?: number): [number, number];

export interface DartPlayer {
  name: string;
  left: number;
  from: number;
  thrown: number;
  won: number;
  chalk: number[];
}
export interface DartState {
  p: [string, number, number, number, number, number[]][];
  t: number;
  d: [number, number][];
  u: number;
  b: number;
  w: string;
}
export class Darts {
  players: DartPlayer[];
  turn: number;
  stuck: [number, number][];
  until: number;
  bust: boolean;
  winner: string;
  get thrower(): string | null;
  find(name: string): DartPlayer | null;
  join(name: string): boolean;
  leave(name: string): boolean;
  again(name: string, now: number): boolean;
  empty(): void;
  fresh(turn: number): void;
  throw(name: string, x: number, y: number, now: number): Hit | null;
  step(now: number): boolean;
  state(): DartState;
  static read(s: unknown): Darts | null;
}
