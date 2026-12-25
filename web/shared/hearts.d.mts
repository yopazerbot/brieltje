/** Hearts to find (hearts.mjs). */
export const HEARTS: { health: number; whole: number; extra: number; up: number; backMs: number; apart: number; away: number; reach: number; under: number; over: number; easy: Record<string, number>; zombies: number };
/** A place for one: its floor's height too; `by`: a start it is near; `roof`: up on one. */
export interface HeartPlace { id: string; x: number; y: number; z: number; by?: string; roof?: number }
type Spots = readonly { x: number; z: number }[];
/** What a heart makes of `hp` with `extra` on top (`most` at most), or null when it gives nothing. */
export function heal(hp: number, extra?: number, most?: number): { hp: number; extra: number } | null;
/** `amount` of damage to someone with `extra` on top: what stays of that, and what is left for the health. */
export function soak(extra: number, amount: number): { extra: number; left: number };
/** The numbers of the places with a heart in wave `wave` of a Zombies game with edge `inside`. */
export function ofWave(places: readonly HeartPlace[], wave: number, inside: (x: number, z: number) => boolean): number[];
export class Hearts {
  constructor(places: readonly HeartPlace[], random?: () => number);
  places: readonly HeartPlace[];
  lying: Set<number>;
  clear(): void;
  fill(people?: Spots): number[];
  lay(i: number | null): boolean;
  short(by: string): boolean;
  pick(fits: (p: HeartPlace) => boolean, people?: Spots): number | null;
  quiet(p: { x: number; z: number }, people: Spots): boolean;
  touched(x: number, y: number, z: number): number;
  take(i: number, now: number, back?: boolean): boolean;
  tick(now: number, people?: Spots): { on: number[]; off: number[] };
}
