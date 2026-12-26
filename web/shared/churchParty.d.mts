import { Party } from './party.mjs';

export const CHURCH_AT: { x: number; z: number; yaw: number; ground: number };
export function toMap(u: number, n: number): [number, number];
export function toPlan(x: number, z: number): [number, number];
export function faces(du: number, dn: number): number;
export const NAVE: number;
export const CHOIR: number;
export function floorAt(u: number): number;
export const CHURCH_SWITCH: { id: string; x: number; y: number; z: number; yaw: number; floor: number };
export function behindAltar(x: number, z: number, more?: number): boolean;
export function inChurch(x: number, z: number): boolean;
export const DROP_MS: number;
export const CHURCH_BEATS: number;
export const BAR_MS: number;
export const EMPTY_MS: number;
export const CHURCH_HEARD: number;
export const SEES: number;
export const HAND: number;
export interface ChurchGuest {
  readonly id: number;
  readonly u: number;
  readonly n: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  readonly kind: 'man' | 'woman' | 'elder' | 'teen' | 'child';
}
export const CHURCH_GUESTS: readonly ChurchGuest[];
export const DECKS: { readonly u: number; readonly n: number; readonly apart: number; readonly y: number };
export const PRIEST: { readonly u: number; readonly n: number; readonly x: number; readonly y: number; readonly z: number; readonly yaw: number };
/** Where Jesus is at a moment of the party (shared/churchParty.mjs jesusAt). */
export interface Leads {
  x: number;
  y: number;
  z: number;
  u: number;
  n: number;
  yaw: number;
  clip: string | null;
  leg: number;
  bar: number;
  bars: number;
  speed: number;
}
export const GREET_BAR: number;
export const GREET_BARS: number;
export function jesusAt(ms: number, out: Leads): Leads;
export function greetsAt(leg: number): number;
export function churchEase(k: number): number;
export const CHURCH_FLOOR: { id: string; x: number; z: number; r: number; floor: number; guests: never[]; free(x: number, z: number, edge?: number): boolean; up(x: number, z: number): number };
export class ChurchParty extends Party {
  open: boolean;
  inside: () => readonly { name: string; x: number; z: number }[];
  hi: [string, number] | null;
  readonly dances: boolean;
}
