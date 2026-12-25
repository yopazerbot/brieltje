/** A calendar day: month 1 to 12. */
export interface Day {
  y: number;
  m: number;
  d: number;
}
export function weekday(y: number, m: number, d: number): number;
/** The first Sunday of Advent, as [month, day]. */
export function firstAdvent(y: number): [number, number];
export function brusselsDay(now: Date): Day;
/** The Christmas market's last day, in January. */
export const MARKET_UNTIL: number;
export function marketOn(day: Day): boolean;
export function marketAt(ms: number): boolean;
