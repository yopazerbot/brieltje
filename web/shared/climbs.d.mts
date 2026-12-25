export type V3 = readonly [number, number, number];

/** A way the zombies climb (shared/climbs.json, tools/roofwalk.mjs): from `a` at its foot to `b` at its head, over the edge `e`. */
export interface ClimbSpec {
  id: string;
  /** 'rope': one a player crosses and the horde goes round */
  kind: 'ladder' | 'rungs' | 'gutter' | 'hop' | 'bridge' | 'rope';
  a: V3;
  b: V3;
  e?: V3;
  /** The feet's line on a ladder or a bridge */
  line?: readonly V3[];
  /** m between two rungs, m the first is up, and what they are made of */
  rung?: number;
  first?: number;
  made?: 'wood' | 'steel';
  /** The big ones fit on it too */
  big?: number;
}

export type ClimbPhase = 'go' | 'off' | 'climb' | 'hang' | 'haul' | 'lower' | 'drop' | 'land' | 'cross';

export interface Course {
  /** s from one end to the other */
  time: number;
  legs: { phase: ClimbPhase; t: number; p: V3; q: V3; yaw: number }[];
}

export const CLIMB: {
  pace: number; walk: number; near: number; hang: number; hold: number; brief: number; low: number; haul: number; lower: number;
  land: number; out: number; gap: number; gapBridge: number;
};

export function wayClimbs(data: import('./roofways.mjs').RoofwayData): ClimbSpec[];
export function courseOf(c: ClimbSpec, up: boolean): Course;
export function climbTime(c: ClimbSpec): number;
export function onCourse<T extends object>(course: Course, t: number, out: T): T & { x: number; y: number; z: number; yaw: number; phase: ClimbPhase; k: number };
export function offLine(c: ClimbSpec, x: number, y: number, z: number): number;
