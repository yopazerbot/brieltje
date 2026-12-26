import type { GuestClock } from './partyGuests.mjs';

export const DANCES: number;
export const DANCERS: number;
export interface Dancer {
  name: string;
  d: number;
  x: number;
  z: number;
  yaw: number;
  from: number;
  guest: number;
  to: [number, number] | null;
}
export class DanceFloor {
  constructor(guests: Pick<GuestClock, 'on' | 'at'> | { readonly on: boolean } | null, free?: ((x: number, z: number) => boolean) | null);
  guests: { readonly on: boolean } | null;
  players: Dancer[];
  now: number;
  static free(x: number, z: number, edge?: number): boolean;
  find(name: string): Dancer | null;
  join(name: string, d: number, at: { x: number; z: number; yaw?: number }, now: number): boolean;
  dance(name: string, d: number, now: number): boolean;
  leave(name: string): boolean;
  step(now: number): boolean;
  state(): { p: [string, number, number, number, number, number, number, number, number][] };
}
