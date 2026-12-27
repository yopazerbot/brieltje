// Types for zombies.mjs (the Zombies game's horde, shared with the server).

import type { Bounds } from './bounds.mjs';
import type { ClimbSpec } from './climbs.mjs';
import type { Lofts } from './lofts.mjs';

export const VARIANTS: string[];
export const BIG: number;
/** The runners' kind (the teen in the hoodie) */
export const RUNNER: number;
/** Whose figure the ones who throw stones have (the overall) */
export const HURLER: number;
export const MAX_ADMIN_WAVE: number;
export const ZOMBIE: {
  cell: number;
  fine: number;
  firstBreak: number;
  break: number;
  breakStep: number;
  breakMax: number;
  maxAlive: number;
  crowd: number;
  crowdWave: number;
  crowdCap: number;
  crowdMax: number;
  crowdPulse: number;
  crowdGap: number;
  crowdStagger: number;
  crowdBig: number;
  radius: number;
  bigRadius: number;
  attackFrom: number;
  reach: number;
  bigFrom: number;
  bigReach: number;
  impact: number;
  attackMs: number;
  bigImpact: number;
  bigAttackMs: number;
  swipeEvery: number;
  bigEvery: number;
  shield: number;
  hear: Record<string, number>;
  alert: number;
  alertMs: number;
  loud: number;
  lame: number;
  hurtMs: number;
  downMs: number;
  straight: number;
  fieldReach: number;
  fieldEvery: number;
  lostMs: number;
  spawnMin: number;
  spawnBest: number;
  spawnFar: number;
  spawnMax: number;
  pulse: number;
  pulsePer: number;
  pulseGrow: number;
  pulseGap: [number, number];
  gapShrink: number;
  gapLeast: number;
  peak: [number, number];
  calm: number;
  calmPer: number;
  rest: number;
  restMax: number;
  bigAt: number;
  stagger: number;
  groupSpread: number;
  flank: number;
  hurry: number;
  bigHurry: number;
  hurryFrom: number;
  sightFar: number;
  runFrom: number;
  runShare: number;
  runGrow: number;
  runMax: number;
  runSpeed: number;
  runTop: number;
  lateFrom: number;
  lateSize: number;
  lateHp: number;
  lateHit: number;
  lateHitMax: number;
  lateRun: number;
  lateRunMax: number;
  lateCap: number;
  lateCapMax: number;
  lateGap: number;
  lateGapLeast: number;
  lateBigFrom: number;
  perchWarn: number;
  perchMs: number;
  shoveMs: number;
  shoveFor: number;
};

export function waveSize(n: number, players: number): number;
export function waveCount(n: number, players: number): number;
export function waveKind(n: number): 'plain' | 'big' | 'rush' | 'fog';
export function bigOf(n: number): number;
export function aliveCap(players: number, wave?: number): number;
export function lateOf(n: number): number;
export function runnersOf(n: number, size: number): number;
export function zombieStats(n: number, big: boolean, jitter?: number, runner?: boolean): { speed: number; hp: number; damage: number };
/** ms of the break after wave `n` is beaten (0: the first break before wave 1) */
export function breakAfter(n: number): number;

interface Prism {
  p: number[][][];
  y0: number;
  y1: number;
  d?: number | boolean;
  n?: string;
  m?: string;
}

interface DoorSpec {
  id: string;
  y0: number;
  y1: number;
  open?: boolean;
  both?: boolean;
  panels: { a: number[]; b: number[]; offset?: number; thickness?: number; glass?: boolean; swing?: number; slide?: number[] }[];
}

export interface Area {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export function houseAreas(prisms: Prism[], pad?: number): Area[];

/** Where zombies come out: a spot on the open ground and its node. */
export interface Spot {
  x: number;
  z: number;
  node: number;
  /** Deep in a wood (shared/sparrenhof.mjs woodSpots): one may come out here in sight, far enough off */
  wood?: boolean;
}

export interface Seed {
  node: number;
  /** m from the node's square to the player */
  gap: number;
  x: number;
  z: number;
}

export interface Nav {
  cell: number;
  x0: number;
  z0: number;
  nx: number;
  nz: number;
  nodes: number;
  outdoor: number;
  /** The first node on a roof (shared/lofts.mjs); `nodes` when the place has none */
  roof: number;
  /** The climbs of this game (shared/climbs.mjs), and the way there would be through more than one of them */
  ways: { c: { spec: ClimbSpec }; a: number; b: number; foot: number[]; head: number[]; up: number; down: number; /** s each one before you makes you wait */ each: number }[];
  ground(x: number, z: number): number;
  /** The place's blocks, this game's cars, whether a pane is out, how high a roof's skin is (or -Infinity): what a stone breaks on */
  prisms: Prism[];
  /** How many of them, from the first, may be a pane with a number; the relief those with `d` follow */
  panes: number;
  height(x: number, z: number): number;
  boxes: { x: number; z: number; yaw: number; halfL: number; halfW: number }[];
  gone(i: number): boolean;
  roofTop(x: number, z: number): number;
  walkable(x: number, z: number): boolean;
  inHouse(x: number, z: number): boolean;
  clear(ax: number, az: number, bx: number, bz: number, sight?: boolean): boolean;
  locate(x: number, y: number, z: number, up?: number): number;
  seed(x: number, y: number, z: number, accept?: ((node: number, x: number, z: number, gap: number) => boolean) | null): Seed | null;
  step(k: number, x: number, z: number): number;
  y(k: number, x?: number, z?: number): number;
  px(k: number): number;
  pz(k: number): number;
  open(k: number): boolean;
  field(sources: number[], until?: number[] | null, big?: boolean, must?: number): void;
  distance(k: number): number;
  region(k: number): number;
  /** The piece of ground or floor it is in on foot, without the roofs and the climbs; and whether only those lead there */
  piece(k: number): number;
  aloft(k: number): boolean;
  readonly version: number;
  joined(a: number, b: number): boolean;
  next(k: number): number;
  walk(k: number, ax: number, az: number, bx: number, bz: number): number;
  reach(ax: number, ay: number, az: number, bx: number, by: number, bz: number): boolean;
  setPanes(list: Iterable<number>): void;
  spawnSpots(): Spot[];
  floors(): { x: number; z: number; y: number; open: boolean; links: number; node: number }[];
}

/** A place, for its grid: its blocks, relief, edge, houses, doors and roofs */
export interface NavPlace {
  prisms: Prism[];
  height: (x: number, z: number) => number;
  base?: number;
  edge: Bounds;
  areas?: Area[];
  doors?: DoorSpec[];
  shut?: boolean;
  panes?: number;
  lofts?: Lofts | null;
}

/** A car where it stands as the grid is made */
export interface NavBox {
  x: number;
  z: number;
  yaw: number;
  halfL: number;
  halfW: number;
}

export function makeNav(o: NavPlace & { boxes?: NavBox[] }): Nav;

/** The part of a place's grid that never changes: made once, only read after, by any number of games at once (navOn). */
export interface NavBase {
  readonly prisms: Prism[];
  readonly x0: number;
  readonly z0: number;
  readonly nx: number;
  readonly nz: number;
  /** Its squares outdoors, and its floors in the houses */
  readonly n: number;
  readonly m: number;
  readonly [part: string]: unknown;
}

/** Made in one go, or in parts of a few ms each: the generator returns it. */
export function navBase(o: NavPlace): NavBase;
export function navBaseSteps(o: NavPlace): Generator<undefined, NavBase, void>;
/** One game's grid on it, with the cars where they stand. */
export function navOn(nb: NavBase, boxes?: NavBox[]): Nav;

export type ZombieAct = 'walk' | 'attack' | 'hurt' | 'down';

export interface Zombie {
  id: number;
  /** 0 to 3 a regular one (VARIANTS; RUNNER the runners), 4 the big one */
  kind: number;
  x: number;
  /** The floor it walks on, and its node on the grid */
  y: number;
  node: number;
  z: number;
  yaw: number;
  speed: number;
  top: number;
  hp: number;
  max: number;
  damage: number;
  act: ZombieAct;
  actAt: number;
  until: number;
  struck: boolean;
  next: number;
  downAt: number;
  target: string | null;
  /** In a row of stakes (shared/loot.mjs): the share of its pace it walks at, until slowUntil (ms) */
  slow?: number;
  slowUntil?: number;
  /** Near a music box playing (shared/loot.mjs): the share of its pace it walks at, until lullUntil (ms) */
  lull?: number;
  lullUntil?: number;
  /** Heard a shot: walks faster until this (ms) */
  alertUntil?: number;
  /** Shot in the legs: limps for good */
  lame?: boolean;
  /** On a way up to a roof or down (its number in nav.ways), so many s along it */
  on?: { w: number; up: boolean; t: number; phase: string } | null;
  /** It carries stones and throws them (shared/stones.mjs); whom it takes its arm back for now */
  hurler?: boolean;
  aim?: { name: string; k: number; x: number; y: number; z: number; seen: boolean } | null;
}

/** A stone in the air: its number, who threw it and at whom, when it left the hand (ms), where and how fast; after how many s it breaks on what stands there, and what that is */
export interface Stone { n: number; by: number; name: string; at: number; x: number; y: number; z: number; vx: number; vy: number; vz: number; end: number; m: string; glass: number; damage: number; t: number; landed: boolean }

export interface HordePlayer {
  name: string;
  x: number;
  y: number;
  z: number;
  alive: boolean;
  fighter: boolean;
  safe: boolean;
  /** ms their own page is behind (a stone hits where that page shows it), and how tall they are now (m) */
  lag?: number;
  tall?: number;
}

export type HordeEvent =
  | { type: 'wave'; wave: number; count: number; big: boolean; bigs: number; runners: number }
  | { type: 'spawn'; id: number }
  | { type: 'runners' }
  | { type: 'throwers' }
  | ({ type: 'stone' } & Stone)
  | { type: 'stoneHit'; n: number; id: number; name: string; damage: number; x: number; y: number; z: number; from: { x: number; z: number } }
  | { type: 'stoneOn'; n: number; id: number; x: number; y: number; z: number }
  | { type: 'stoneEnd'; n: number; name: string; m: string; glass: number; x: number; y: number; z: number }
  | { type: 'swipe'; id: number; name: string; damage: number }
  | { type: 'door'; id: string; dir: number }
  | { type: 'perch'; name: string; ms: number }
  | { type: 'perchOut'; name: string }
  | { type: 'cleared'; wave: number; ms: number }
  | { type: 'gone'; ids: number[] }
  | { type: 'over'; wave: number };

export class Horde {
  constructor(nav: Nav, spots: Spot[], o?: { home?: { x: number; z: number }; rand?: () => number; /** A dice of its own for each wave's zombies */ mix?: ((wave: number) => () => number) | null; doors?: DoorSpec[]; doorOpen?: (id: string) => boolean });
  nav: Nav;
  phase: 'break' | 'wave' | 'over';
  wave: number;
  until: number;
  toSpawn: number;
  runners: number;
  bigs: number;
  cap: number;
  zombies: Map<number, Zombie>;
  beaten: Record<string, number>;
  readonly left: number;
  stones: Map<number, Stone>;
  /** A shot broke stone `n` (`lag` ms behind): the stone, or null when it was not in the air any more */
  pop(n: number, now: number, lag?: number): Stone | null;
  readonly bigWave: boolean;
  start(now: number, first?: number): void;
  /** The wave the game begins at */
  first: number;
  /** The wave being played or just beaten; 0 before the game's first */
  readonly reached: number;
  selectWave(now: number, wave: number, players: number): HordeEvent[] | null;
  tick(now: number, dt: number, players: HordePlayer[]): HordeEvent[];
  /** Everything waits `ms` longer: the host's freeze (server/modes.mjs hold) */
  hold(ms: number): void;
  hit(id: number, amount: number, by: string, now: number, flinch?: boolean): 'down' | 'hurt' | null;
  noise(x: number, z: number, w: string, now: number, name?: string | null): number;
  lame(id: number): boolean;
  blast(x: number, z: number, radius: number, amount: number, by: string, now: number, y?: number | null): [number, 'down' | 'hurt'][];
  reachOf(p: { name?: string; x: number; y: number; z: number }): (Seed & { ok: boolean; rope?: boolean }) | null;
}
