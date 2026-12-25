/** A table: the ball [x, y, vx, vy], whether it is in play, the rods' slides (m) and turns (rad), which pair each side holds, frames since a foot moved the ball. */
export interface KickerTable {
  b: number[];
  on: boolean;
  s: number[];
  a: number[];
  h: number[];
  q: number;
}
export interface Rod {
  x: number;
  men: number;
  /** 0 red, 1 blue */
  side: 0 | 1;
  gap: number;
  travel: number;
}
/** What is heard: a foot or a board or a post hit at a speed (m/s), a goal (1 red, 2 blue), the ball coming in, a nudge. */
export type Told = (kind: 'foot' | 'board' | 'post' | 'goal' | 'in' | 'nudge', speed: number, x: number, y: number) => void;
export const HALF: [number, number];
export const R: number;
export const GOAL: number;
export const HIGH: number;
export const LEG: number;
export const THICK: number;
export const WIDE: number;
export const FPS: number;
export const RODS: Rod[];
export const OWN: [number[], number[]];
export const SLIDE: number;
export const SPIN: number;
export const MOST: number;
export const ALOFT: number;
export const FASTEST: number;
export function sine(a: number): number;
export function cosine(a: number): number;
export function table(): KickerTable;
export function copy(w: KickerTable, to?: KickerTable): KickerTable;
export function frame(w: KickerTable, ts: number[], ta: number[], told?: Told): 0 | 1 | 2;
export function hands(w: KickerTable, side: number): number;
export function holds(w: KickerTable, side: number, k: number): boolean;
/** `v`: the left hand's slide (m towards you) and turn (rad), the right one's slide and turn */
export function steer(w: KickerTable, side: number, v: readonly number[], ts: number[], ta: number[]): void;
export function dice(seed: number): () => number;
export class Mind {
  constructor(level?: number, seed?: number);
  level: number;
  at: number[];
  steer(w: KickerTable, side: number, ts: number[], ta: number[]): void;
  /** The way that is most open from (x, y), as `side` sees the table: rad off straight ahead */
  open(w: KickerTable, side: number, x: number, y: number): number;
}
export const GOALS: number;
export const SAMPLES: number;
export const PUSH: number;
export const WRAP: number;
export const LEVELS: number;
export function movesOf(m: unknown): { f: number; v: number[] } | null;
export class Moves {
  newest: number;
  clear(): void;
  put(f: number, v: readonly number[], at?: number): void;
  take(f: number): number[];
}
export interface KickerShot {
  /** The frame, and the table in it */
  f: number;
  w: KickerTable;
  score: [number, number];
  /** Who won (0 red, 1 blue), or -1 */
  won: number;
  /** Frames until the ball comes in; 0 while it is in play */
  next: number;
  /** Frames each side's hands are ahead of the table */
  ahead: [number, number];
}
export class Kicker {
  constructor(seed?: number);
  w: KickerTable;
  f: number;
  players: { name: string; side: 0 | 1 }[];
  score: [number, number];
  won: number;
  next: number;
  level: number;
  /** The frame each side last moved its hands */
  stirred: [number, number];
  told: Told | null;
  find(name: string): { name: string; side: 0 | 1 } | null;
  join(name: string, level?: number, want?: number): boolean;
  leave(name: string): boolean;
  fresh(): void;
  hear(name: string, moves: { f: number; v: number[] }): boolean;
  ahead(side: number): number;
  play(): void;
  step(now: number): boolean;
  shot(): number[];
  state(): { p: [string, number][] };
  static read(k: unknown, to?: KickerTable): KickerShot | null;
}
