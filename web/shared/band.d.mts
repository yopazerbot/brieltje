export const PARTS: number;
export const VOICES: number;
export const KEYS: [number, number];
export const SOUNDS: number;
export const REST: number;
export function playedOf(m: unknown, kind: 'drums' | 'keys'): number[] | null;
export class Seat {
  constructor(kind: 'drums' | 'keys');
  kind: 'drums' | 'keys';
  players: { name: string }[];
  voice: number;
  last: number;
  find(name: string): { name: string } | null;
  join(name: string, now: number): boolean;
  leave(name: string): boolean;
  play(name: string, v: readonly number[], now: number): boolean;
  step(now?: number): boolean;
  state(): { p: [string][]; v: number };
}
