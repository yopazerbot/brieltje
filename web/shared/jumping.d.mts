export type Size = 0 | 1;
export type FenceKind = 'cross' | 'upright' | 'spread' | 'planks' | 'wall' | 'water';
export interface Fence {
  i: number;
  no: number;
  /** The index of the first fence under its number */
  first: number;
  kind: FenceKind;
  high: [number, number];
  deep: [number, number];
  x: number;
  z: number;
  dx: number;
  dz: number;
  rx: number;
  rz: number;
  /** A horse's yaw as it jumps it */
  yaw: number;
}
export interface Course {
  id: string;
  rev: number;
  fences: Fence[];
  start: { x: number; z: number };
  end: { x: number; z: number };
  short: number;
  floorMs: number;
  toWorld(u: number, v: number): [number, number];
  toRing(x: number, z: number): [number, number];
  ring: { x: number; z: number; way: number; half: [number, number] };
  gate: { x: number; z: number; half: number; dx: number; dz: number };
  inRing(x: number, z: number, more?: number): boolean;
}
export interface Jump {
  off: number;
  rise: number;
  time: number;
}
export interface At {
  x: number;
  z: number;
  jump: number;
  speed: number;
  yaw: number;
}
export interface Air {
  s: number;
  m: number;
}
export interface Round {
  size: Size;
  asked: number;
  t0: number | null;
  next: number;
  points: number;
  stops: number;
  down: Set<string>;
  near: number;
  air: Air | null;
  path: number;
}
export type RoundEvent =
  | { type: 'start' }
  | { type: 'over'; i: number; touch: boolean }
  | { type: 'pole'; i: number; back: boolean }
  | { type: 'stop'; i: number; out: boolean; next: number }
  | { type: 'end'; ms: number; points: number; time: number; clear: boolean }
  | { type: 'off'; why: 'left' | 'late' };

export const LEGS: number;
export const ROCK: number;
export const FLAG: number;
export const CANTER: number;
export const QUICK: number;
export const LINE: number;
export const ALLOWED: [number, number];
export const MAX_S: number;
export const WAIT_S: number;
export const POLE_POINTS: number;
export const STOP_POINTS: number;
export const TOP: number;
export const AIR_S: number;
export const AIR_M: number;
export const FALL: number;
export const RIGHT_S: number;
export const HEARD_S: number;
export function makeCourse(data: unknown): Course;
export function fromFence(f: Fence, x: number, z: number): { along: number; side: number };
export function scoreKey(course: { id: string; rev: number }, size: Size): string;
export function packScore(points: number, ms: number): number;
export function readScore(v: number): { points: number; ms: number };
export function timePoints(size: Size, ms: number): number;
export function takeOff(high: number, deep: number, v: number, how?: 'clean' | 'touch' | 'fall', from?: number): Jump;
export function riseAt(jump: Jump, t: number): number;
export function latest(v: number): number;
export function timing(s: number): number | null;
export function stepOver(f: Fence, size: Size, a: { x: number; z: number; jump: number }, b: { x: number; z: number; jump: number }): { back: boolean; poles: { back: boolean; low: number }[]; side: number | null } | null;
export function poleId(i: number, back: boolean): string;
export function stepAir(air: Air | null, a: { x: number; z: number; jump: number }, b: { x: number; z: number; jump: number }, secs: number): Air | null;
export function tooLong(air: Air | null): boolean;
export function newRound(size: Size, now: number): Round;
export function stepRound(course: Course, r: Round, a: At, b: At, secs: number, now: number): RoundEvent[];
export function honest(course: Course, r: Round, ms: number): boolean;
