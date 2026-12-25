export type Goods = 'choco' | 'waffles' | 'smoutebollen' | 'decorations';

export interface ChaletSpot {
  /** The middle of its front wall on the ground */
  x: number;
  z: number;
  /** The way its front faces, as an angle about up: the front looks along (sin face, cos face) */
  face: number;
  goods: Goods;
}

export const CHALET: { w: number; d: number; counter: number };
export const CHALETS: readonly ChaletSpot[];
export const TABLES: readonly { x: number; z: number }[];
export const TABLE_R: number;
export const BINS: readonly { x: number; z: number }[];
export const BIN_R: number;
export function chaletRing(c: ChaletSpot): [number, number][];
export function tableRing(t: { x: number; z: number }, r?: number): [number, number][];
export function binRing(b: { x: number; z: number }): [number, number][];
/** Whether (x, z) lies in the row of chalets, in a table or a bin, `room` m round them included. */
export function inMarket(x: number, z: number, room?: number): boolean;
/** Whether (x, z) lies in the gap behind the chalets. */
export function behindMarket(x: number, z: number): boolean;
