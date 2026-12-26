import type { GuestClock } from './partyGuests.mjs';

export const PARTY_MS: number;
export const PULL_MS: number;
export class Party {
  players: never[];
  from: number;
  now: number;
  next: number;
  guests: GuestClock;
  readonly on: boolean;
  awake(now: number): boolean;
  pull(on: boolean, now: number): boolean;
  stop(now?: number): boolean;
  find(): null;
  join(): false;
  leave(): false;
  step(now: number): boolean;
  state(): { p: never[]; ms: number; g: [number, number] };
}
