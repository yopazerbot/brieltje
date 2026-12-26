export const LINE: number;
export const STAND: number;
export const REGULAR: string;
export interface BoardPlace {
  id: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  floor: number;
  /** m to the right of the bull, up, out from the face; how wide and high to write on; 1: the game hangs it there */
  slate: [number, number, number, number, number, number];
  /** Its own lamp, m from the bull: up, out from the face; none: null */
  lamp: [number, number] | null;
}
export const BOARDS: BoardPlace[];
export interface PoolPlace {
  id: string;
  x: number;
  z: number;
  /** Its turn round up: its length lies along x at 0 */
  yaw: number;
  floor: number;
  /** The cloth over the floor (m) */
  cloth: number;
}
export const POOLS: PoolPlace[];
export const POOL_EDGE: [number, number];
export interface KickerPlace {
  id: string;
  x: number;
  z: number;
  yaw: number;
  floor: number;
}
export const KICKERS: KickerPlace[];
export const KICKER_EDGE: [number, number];
export interface SwitchPlace extends KickerPlace {
  /** Its middle, m up in the world */
  y: number;
}
export const SWITCHES: SwitchPlace[];
export const DRUMS: KickerPlace[];
export const KEYBOARDS: KickerPlace[];
export const DRUMS_EDGE: [number, number];
export const KEYS_EDGE: [number, number];
export function sideAt(b: { x: number; z: number; yaw: number }, x: number, z: number): 0 | 1;
export function toTable(b: { x: number; z: number; yaw: number }, edge: readonly [number, number], x: number, z: number): number;
export function ahead(yaw: number): [number, number];
export function right(yaw: number): [number, number];
export function throwSpot(b: BoardPlace, back?: number, side?: number): [number, number];
