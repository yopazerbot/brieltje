/** Something held: its number in TREATS (marketPeople.mjs), and the sips or bites left in it */
export interface Held {
  item: number;
  left: number;
}
/** Where (x, z) is before chalet `i`: m along its front from its middle, and out of it. */
export function beforeStall(i: number, x: number, z: number): [number, number];
/** Whether (x, z) is at the counter of chalet `i`, `room` m more on every side. */
export function atCounter(i: number, x: number, z: number, room?: number): boolean;
/** The chalet at whose counter (x, z) is; -1: none. */
export function counterAt(x: number, z: number, room?: number): number;
/** What is held as it travels to the others, one whole number; 0: nothing. */
export function treatCode(h: Held | null | undefined): number;
/** The same read back, whatever comes in; null: nothing, or nothing there is. */
export function readTreat(v: unknown): Held | null;
