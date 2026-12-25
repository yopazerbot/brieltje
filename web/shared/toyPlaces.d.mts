export const LINE: number;
export const STAND: number;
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
export function toPool(b: PoolPlace, x: number, z: number): number;
export function ahead(yaw: number): [number, number];
export function right(yaw: number): [number, number];
export function throwSpot(b: BoardPlace, back?: number, side?: number): [number, number];
