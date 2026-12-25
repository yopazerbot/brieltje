import type { ChaletSpot } from './christmasMarket.mjs';

export interface Treat {
  id: 'choco' | 'waffle' | 'bollen' | 'candle' | 'bauble';
  /** The chalet that gives it */
  stall: number;
  /** Sips or bites in it; 0: carried, not eaten */
  n: number;
}
export const TREATS: readonly (Treat | null)[];
export type MarketAct = 'sell' | 'order' | 'eat' | 'talk' | 'back' | 'bin' | 'look' | 'via';
export interface MarketStop {
  x: number;
  z: number;
  face?: number;
  act: MarketAct;
  s?: number;
  item?: number;
}
export interface MarketPerson {
  kind: number;
  /** The chalet they sell in */
  sells?: number;
  item?: number;
  talks?: boolean;
  guards?: boolean;
  few?: boolean;
  wet?: boolean;
  /** s into their round at the clock's zero */
  at?: number;
  /** m to their right: the one who goes with them, to talk to */
  mate?: number;
  with?: number;
  side?: number;
  stops?: readonly MarketStop[];
}
/** What someone is about now */
export interface Doing {
  act: MarketAct;
  item: number;
  left: number;
  bite: number;
}
export const INSIDE: number;
export const BEFORE: number;
export const ROUND_S: number;
export const ORDER: { s: number; gives: number; takes: number };
export const BITE: { every: number; s: number };
export const MARKET_PEOPLE: readonly MarketPerson[];
export function atStall(c: ChaletSpot, u: number, v: number): [number, number];
export function roundOf(m: MarketPerson, pace: number): { pts: number[]; pause: number[] };
export function marketDoing(m: MarketPerson, a: number, s: number, pause: number, seed: number, out: Doing): Doing;
