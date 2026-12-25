export const PARTY_MS: number;
export const PULL_MS: number;
export class Party {
  players: never[];
  from: number;
  now: number;
  next: number;
  readonly on: boolean;
  pull(on: boolean, now: number): boolean;
  stop(): boolean;
  find(): null;
  join(): false;
  leave(): false;
  step(now: number): boolean;
  state(): { p: never[]; ms: number };
}
