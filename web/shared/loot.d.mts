// Types for loot.mjs (the Zombies game's rewards, shared with the server).

import type { Nav, Zombie } from './zombies.mjs';

export type LootKind = 'ammo' | 'scope' | 'claymore' | 'stakes' | 'turret' | 'medkit' | 'armor' | 'nades' | 'lull' | 'gun' | 'rifle' | 'laser';

export const LOOT: {
  chance: number;
  runnerChance: number;
  bigChance: number;
  weights: [LootKind, number][];
  lying: number;
  life: number;
  reach: number;
  rise: number;
  bigMag: number;
  scoped: string[];
  carry: number;
  placed: number;
  placeReach: number;
  placeRise: number;
  apart: number;
  armMs: number;
  trigger: number;
  cone: number;
  blast: number;
  blastCone: number;
  close: number;
  damage: number;
  bundle: number;
  stakesCarry: number;
  stakesPlaced: number;
  stakesAll: number;
  stakesApart: number;
  stakeGap: number;
  stakeHalf: number;
  front: number;
  back: number;
  slow: number;
  bigSlow: number;
  slowMs: number;
  hold: number;
  bigWear: number;
  turretsAll: number;
  turretArm: number;
  turretRange: number;
  turretRounds: number;
  turretEvery: number;
  turretDamage: number;
  turretTurn: number;
  turretCone: number;
  health: number;
  heal: number;
  healMin: number;
  armor: number;
  nades: number;
  nadesCarry: number;
  nadeGap: number;
  guns: string[];
  laserFrom: number;
  laserShare: number;
  laserBigShare: number;
  lullReach: number;
  lullRise: number;
  lullMs: number;
  lullSlow: number;
  lullBigSlow: number;
  lullHold: number;
  lullsAll: number;
};

export interface Kit {
  ammo: string[];
  scope: boolean;
  claymores: number;
  /** Rows of stakes carried */
  stakes: number;
  /** A turret carried (0 or 1) */
  turrets: number;
  /** Armour points left of a vest */
  armor: number;
  /** Spare grenades carried */
  nades: number;
}

export interface Item {
  id: number;
  kind: LootKind;
  x: number;
  y: number;
  z: number;
  until: number;
}

export interface Mine {
  id: number;
  owner: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  armedAt: number;
}

/** A row of stakes: its middle, facing (the way the stakes lean), m along it each side, wear, stakes standing, zombies in it. */
export interface Row {
  id: number;
  owner: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  a: number;
  b: number;
  wear: number;
  up: number;
  in: Set<number>;
}

/** A turret up: where it stands, its yaw as set up and where it aims now, its rounds, its next shot (ms) and the zombie it shoots. */
export interface Turret {
  id: number;
  owner: string;
  x: number;
  y: number;
  z: number;
  set: number;
  yaw: number;
  armedAt: number;
  rounds: number;
  next: number;
  target: number;
  at: number;
}

/** A music box playing: where it lies, and until when (ms). */
export interface Lull {
  id: number;
  x: number;
  y: number;
  z: number;
  until: number;
}

type At = { x: number; y: number; z: number; yaw: number };
/** Whether (x, y, z) is where the player may put nothing: inside a home they may not see into (server/homeGate.mjs) */
type Hidden = ((x: number, y: number, z: number) => boolean) | null;

export class Loot {
  /** `drops`: a dice of its own for what each wave's beaten zombies leave */
  constructor(nav: Nav, rand?: () => number, drops?: ((wave: number) => () => number) | null);
  items: Map<number, Item>;
  mines: Map<number, Mine>;
  rows: Map<number, Row>;
  turrets: Map<number, Turret>;
  lulls: Map<number, Lull>;
  kits: Map<string, Kit>;
  kit(name: string): Kit;
  soak(name: string, amount: number): number;
  spare(name: string): boolean;
  put(kind: LootKind, x: number, y: number, z: number, now: number): Item;
  /** Wave `n` begins */
  wave(n?: number): void;
  drop(z: Zombie, now: number, last?: boolean, fighters?: string[], rifled?: boolean, wave?: number, lasered?: boolean): Item[];
  take(name: string, p: { x: number; y: number; z: number; w: string; hp?: number; guns?: string[] }, id: number, now: number): { kind: LootKind; w?: string; heal?: number; kit: Kit } | null;
  give(name: string, p: { x: number; y: number; z: number; w: string; hp?: number; guns?: string[] }, kind: LootKind, now: number, at?: { x: number; y: number; z: number }): { kind: LootKind; w?: string; heal?: number; kit: Kit } | null;
  place(name: string, p: { x: number; y: number; z: number }, at: At, now: number, hidden?: Hidden): { mine?: Mine; why?: 'none' | 'max' | 'spot' };
  spot(p: { x: number; y: number; z: number }, at: At, hidden?: Hidden): (At & { node: number }) | null;
  placeStakes(name: string, p: { x: number; y: number; z: number }, at: At, hidden?: Hidden): { row?: Row; why?: 'none' | 'max' | 'spot' };
  preview(kind: 'claymore' | 'stakes' | 'turret', name: string, p: { x: number; y: number; z: number }, at: At, now: number, hidden?: Hidden): { ok: boolean; why?: 'none' | 'max' | 'all' | 'spot'; a?: number; b?: number };
  placeTurret(name: string, p: { x: number; y: number; z: number }, at: At, now: number, hidden?: Hidden): { turret?: Turret; why?: 'none' | 'max' | 'all' | 'spot' };
  sees(t: Turret, q: Zombie): number;
  /** Everything waits `ms` longer: the host's freeze (server/modes.mjs hold) */
  hold(ms: number): void;
  tick(now: number, zombies: Iterable<Zombie>): { gone: number[]; booms: { mine: Mine; ids: number[] }[]; broke: Row[]; worn: boolean; shots: { turret: Turret; id: number }[]; spent: Turret[]; faded: number[] };
  view(): {
    items: [number, LootKind, number, number, number][];
    mines: [number, number, number, number, number, string][];
    stakes: [number, number, number, number, number, number, number, number, string][];
    turrets: [number, number, number, number, number, string][];
    lulls: [number, number, number, number][];
  };
  clear(): void;
}
