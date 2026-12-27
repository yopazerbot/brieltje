import type { TrailLine, TrailSpot } from './trail.mjs';

export interface RampSpot {
  part: 'climb' | 'platform' | 'run';
  /** The planks' top, metres over the flat ground */
  y: number;
  /** Metres along that part, and to the right of its middle */
  s: number;
  t: number;
  half: number;
  /** The way it goes there */
  dx: number;
  dz: number;
}

export interface RampBlock {
  m: string;
  n: string;
  y0: number;
  y1: number;
  p: [number, number][][];
}

export const HALF_CLIMB: number;
export const HALF_RUN: number;
export const PLATFORM: { long: number; half: number; y: number };
export const LIP: number;
export const RAILS_TO: number;
export const LANDING: { at: number; h: number; round: number; fall: number; out: number; half: number };
export const LAND_TO: number;
export const POSTS: { s: number; t: number; r: number; h: number };
export function runTop(u: number): number;
export function runSlope(u: number): number;
export function climbTop(s: number): number;
export function climbLine(): { long: number; at(s: number): [number, number, number, number] };
export function onRun(u: number, t?: number): [number, number];
export function runWay(): [number, number];
export function raisedAt(x: number, z: number): RampSpot | null;
export function landTop(d: number): number;
export function landLift(x: number, z: number): number;
export function landWay(): TrailLine;
export function landSpot(x: number, z: number): TrailSpot | null;
export function landRounds(): [number, number, number][];
export function landRing(more?: number): [number, number][];
export function rails(): [number, number, number][][];
export function legs(ground: (x: number, z: number) => number): [number, number, number, number][];
export function rampBlocks(base: number, ground: (x: number, z: number) => number, rail?: boolean): RampBlock[];
export function guided(x: number, z: number, y: number, yaw: number, dt: number): { x: number; z: number; way: number; run: boolean } | null;
