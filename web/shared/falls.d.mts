/** What a fall costs and how it is told from a walk down (falls.mjs). */
export const FALL: { free: number; per: number; soft: number; top: number; g: number };
/** The landing roll: crouch pressed at most `late` ms before landing from over `from` m; it costs the same. */
export const ROLL: { late: number; from: number };
/** The share of a fall's cost that is left on material `mat`: 0 in deep water or on a trampoline, a half on what gives, else 1. */
export function softness(mat: string | undefined): number;
/** The health a fall of `m` metres costs; `share`: what is left of it. */
export function fallCost(m: number, share?: number): number;
/** How hard a landing is from `m` metres up: 0 as long as it costs nothing, 1 where it costs a whole health. */
export function hardFall(m: number): number;
/** The server's watch on one player's way up and down. */
export class FallWatch {
  constructor();
  reset(caught?: boolean): void;
  /** How fast they come down (m/s) over the last `ms`, as far back as `fits(mark)`; 0 when that does not go back so far. */
  sinking(ms?: number, fits?: (mark: unknown) => boolean): number;
  feed(t: number, y: number, mark?: unknown): { height: number; marks: unknown[]; fast: number; on: number } | null;
}
