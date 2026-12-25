export const R: number;
export const HALF: readonly [number, number];
export const CORNER: number;
export const MIDDLE: number;
export const DT: number;
export const FASTEST: number;
export const BALLS: number;
export const HOLES: readonly (readonly [number, number, number])[];
export const WALLS: readonly (readonly [number, number, number, number, number, number])[];

export interface Lying {
  x: number;
  y: number;
  on: boolean;
}
export interface Rolling extends Lying {
  vx: number;
  vy: number;
  rx: number;
  ry: number;
}
export interface Stroke {
  x: number;
  y: number;
  v: number;
  top?: number;
}
export interface Heard {
  k: 'ball' | 'wall' | 'hole';
  a: number;
  b: number;
  v: number;
  x: number;
  y: number;
}
export function rack(seed?: number): Lying[];
export function spot(balls: readonly Lying[]): [number, number];
export class Shot {
  constructor(balls: readonly Lying[], shot: Stroke);
  balls: Rolling[];
  t: number;
  heard: Heard[];
  down: number[];
  first: number;
  moving: boolean;
  step(): boolean;
  stop(): void;
  lie(): Lying[];
}
export function play(balls: readonly Lying[], shot: Stroke): { balls: Lying[]; down: number[]; first: number; t: number };
export function ahead(balls: readonly Lying[], dx: number, dy: number): { x: number; y: number; ball: number; nx: number; ny: number; far: number };
