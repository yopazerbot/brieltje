// Types for wire.mjs (the shared house's ticks, protocol 2).

export const PROTO: number;
export const TICK_MS: number;
export const FLAG: { armed: number; flying: number; crouch: number; car: number; alive: number; safe: number; chute: number; open: number; bike: number; aim: number; reload: number };

/** One entry of a tick's list, as it travels. */
export type Entry = unknown[];

/** A tick from the server. */
export interface Tick {
  t: 's';
  st: number;
  p?: Entry[];
  c?: Entry[];
  h?: Entry[];
  k?: Entry[];
  /** The helicopters (server/helis.mjs) */
  e?: Entry[];
  b?: Entry[];
  z?: Entry[];
  /** Players gone out of this page's sight since its last tick (inside a home it has no right to): their figures go */
  o?: string[];
  /** Things gone out of this page's sight (into a home it may not see into), by list: cars, horses, bikes, helicopters, strongmen, zombies */
  g?: { c?: string[]; h?: number[]; k?: string[]; e?: number[]; b?: number[]; z?: number[] };
}

export interface PlayerSample {
  name: string;
  age: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** The way the figure faces when it walks its own way, not where they look (filmed from behind); null: where they look */
  fy?: number | null;
  pitch: number;
  armed: boolean;
  flying: boolean;
  c: boolean;
  d: boolean;
  alive: boolean;
  safe: boolean;
  warp: number;
  w: string;
  /** In a drop (shared/parachute.mjs) */
  chute: boolean;
  /** Its canopy is out (before it: the free fall) */
  open: boolean;
  /** On a bike (src/world/bike.ts) */
  bike: boolean;
  /** The gun at their eye: the figure aims, a sniper's scope glints */
  aim: boolean;
  /** A police officer's gesture (shared/police.mjs GESTURE): 0 drawn, 1 holstered, 2 spot, 3 cuff; 0 for a player */
  gs: number;
  /** Reloading: the figure shows it (src/net/swat.ts RELOAD) */
  rl: boolean;
  /** What they carry from the Christmas market (shared/treats.mjs readTreat); 0: nothing */
  tr?: number;
}

export interface CarSample {
  id: string;
  age: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  s: number;
  driver: string | null;
  passenger: string | null;
}

export interface HorseSample {
  i: number;
  age: number;
  x: number;
  z: number;
  yaw: number;
  speed: number;
  jump: number;
  rider: string | null;
  parked: boolean;
  /** Who sits behind the rider (server/horseRide.mjs) */
  pillion: string | null;
}

export interface BikeSample {
  id: string;
  age: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  rider: string | null;
  /** Knocked over by a car (shared/bikeKnock.mjs): 1 lying on its right side, -1 on its left, 0 standing */
  lie: number;
}

export interface HeliSample {
  id: string;
  age: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** Pitch and roll (rad) */
  p: number;
  r: number;
  /** The rotor's speed, 0 to 1 */
  n: number;
  /** At rest, the pilot's word (only for how it looks): 0 or 1 */
  g: number;
  /** Who sits in each of the four seats (seat 0 flies) */
  seats: (string | null)[];
}

export interface BruteSample {
  id: number;
  x: number;
  z: number;
  yaw: number;
  speed: number;
  act: 'walk' | 'throw' | 'stomp';
  hp: number;
}

export type ZombieAct = 'walk' | 'attack' | 'hurt' | 'down';
export const ZOMBIE_ACTS: ZombieAct[];

export interface ZombieSample {
  id: number;
  x: number;
  z: number;
  yaw: number;
  act: ZombieAct;
  /** 0 to 3: the regular ones (shared/zombies.mjs VARIANTS; 1 the runners); 4: the big one */
  kind: number;
  hp: number;
  /** The floor it walks on (m); null from a server before it */
  y: number | null;
  /** One that throws cobblestones (shared/stones.mjs): 1; 2 while its arm goes back and it throws. 0: any other */
  stones: 0 | 1 | 2;
}

export function zombieEntry(z: { id: number; x: number; z: number; yaw: number; act: string; kind: number; hp: number; y?: number; hurler?: boolean; aim?: unknown }): Entry;
/** What the server has of a player, a car, a horse, a bike and a strongman as an entry, without the name or id and the age. */
export function playerFields(s: {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  armed?: boolean;
  flying?: boolean;
  c?: boolean;
  d?: boolean;
  chute?: boolean;
  open?: boolean;
  /** On a bike, the gun at their eye, reloading, a police officer's gesture */
  bk?: boolean;
  a?: boolean;
  rl?: boolean;
  gs?: number;
  w?: string;
  fy?: number | null;
  tr?: number;
}, alive: boolean, safe: boolean, warp: number): Entry;
export function carFields(c: { x: number; y: number; z: number; yaw: number; s?: number; driver?: string | null; passenger?: string | null }): Entry;
export function horseFields(h: { x: number; z: number; yaw: number; speed?: number; jump?: number; rider?: string | null; parked?: boolean; pillion?: string | null }): Entry;
export function bikeFields(k: { x: number; y: number; z: number; yaw: number; rider?: string | null; lie?: number }): Entry;
/** With its number: [id, x, z, yaw, speed, act, hp]. */
export function bruteEntry(id: number, b: { x: number; z: number; yaw: number; speed: number; act: string; hp: number }): Entry;
export function readZombie(e: Entry): ZombieSample;
export function readPlayer(e: Entry): PlayerSample;
export function readCar(e: Entry): CarSample;
export function readHorse(e: Entry): HorseSample;
export function readBike(e: Entry): BikeSample;
export function heliFields(h: { x: number; y: number; z: number; yaw: number; p?: number; r?: number; n?: number; g?: number; seats?: (string | null)[] }): Entry;
export function readHeli(e: Entry): HeliSample;
/** A helicopter from the server, held within reach (places, angles, rotor), its seats names or null. */
export function heliOf(id: string, v: { x?: unknown; y?: unknown; z?: unknown; yaw?: unknown; p?: unknown; r?: unknown; n?: unknown; g?: unknown; seats?: unknown }): Omit<HeliSample, 'age'>;
export function readBrute(e: Entry): BruteSample;
