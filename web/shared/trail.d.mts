export interface TrailFeature {
  kind: 'hill' | 'table' | 'roll' | 'bank' | 'dip' | 'roots' | 'deck' | 'drop' | 'log';
  /** Metres along its line where it starts */
  s: number;
  h?: number;
  to?: number;
  up?: number;
  top?: number;
  down?: number;
  n?: number;
  every?: number;
  long?: number;
  ramp?: number;
  half?: number;
}

/** A spot of the track: how far along its line, how far to the right of its middle (m), and what is there. */
export interface TrailSpot {
  line: 'loop' | 'side' | 'back' | 'land';
  s: number;
  t: number;
  on: 'planks' | 'mud' | 'earth' | null;
  half: number;
}

export interface TrailLine {
  /** Metres from one end to the other (round, for the loop) */
  long: number;
  closed: boolean;
  /** Half the width of its trodden part (m) */
  half: number;
  /** The middle at `s` m along it and the way it goes there: x, z, dx, dz */
  at(s: number): [number, number, number, number];
  /** How high its bank is there (m): over 0 on its right, under 0 on its left */
  bank(s: number): number;
  banks: (TrailFeature & { side: 1 | -1 })[];
}

export const HALF: number;
export const HALF_SIDE: number;
export const HALF_BACK: number;
export const ON_LOOP: TrailFeature[];
export const ON_SIDE: TrailFeature[];
export const ON_BACK: TrailFeature[];
export const START_DECK: { s: number; t: number; long: number; wide: number; h: number; ramp: number };
export const QUAD_STAND: { x: number; z: number; r: number; yaw: number; at: [number, number][] };
export function startDeck(): { x: number; z: number; dx: number; dz: number };
export function trailLift(x: number, z: number): number;
export function earthLift(x: number, z: number): number;
export function trailAt(x: number, z: number): TrailSpot | null;
export function trailLine(name: 'loop' | 'side' | 'back' | 'land'): TrailLine;
/** The way along the track between two spots on it ([x, z]), as it is ridden; `either`: the other way round when shorter */
export function alongTrail(from: [number, number], to: [number, number], either?: boolean): [number, number][];
/** Rounds [x, z, r] that cover both lines and the start's deck */
export function keptClear(): [number, number, number][];
