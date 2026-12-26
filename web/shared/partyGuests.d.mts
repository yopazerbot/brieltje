export const UP: number;
export const HOLD: number;
export const ALL: number;
export const FLOOR: { id: string; x: number; z: number; r: number; floor: number; corners: [number, number][]; tables: [number, number][] };
export const DOOR: string;
export interface Guest {
  id: number;
  /** x, z, the way they look, the seat's height over the floor (m) */
  seat: [number, number, number, number];
  child: boolean;
  /** s on the guests' clock: they get up, they have arrived */
  start: number;
  there: number;
  pace: number;
  side: [number, number];
  turn: 1 | -1;
  at: [number, number];
  ring: [number, number];
  pts: [number, number][];
  far: number[];
  long: number;
  walk: number;
}
export const GUESTS: Guest[];
export function guestsOf(set: { list: readonly object[] }): Map<number, Guest>;
export class GuestClock {
  on: boolean;
  at(now: number): number;
  turn(on: boolean, now: number): void;
  clear(): void;
  stays(now: number): number;
  set(on: boolean, value: number, stay: number, now: number): void;
}
export interface GuestPlace {
  x: number;
  z: number;
  yaw: number;
  hx: number;
  hz: number;
  speed: number;
  sit: boolean;
  rise: number;
  there: boolean;
  /** m along their way from table */
  gone: number;
}
export function wayAt(g: Guest, d: number): [number, number, number, number];
export function guestAt<T extends GuestPlace>(g: Guest, ms: number, back: boolean, out: T): T;
export function onFloor(x: number, z: number, edge?: number): boolean;
