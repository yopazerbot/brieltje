import * as THREE from 'three';
import { behindAltar, CHURCH_FLOOR, CHURCH_SWITCH } from '../../shared/churchParty.mjs';
import { DanceFloor } from '../../shared/danceFloor.mjs';
import { FLOOR } from '../../shared/partyGuests.mjs';
import { ahead, BOARDS, DRUMS, DRUMS_EDGE, KEYBOARDS, KEYS_EDGE, KICKER_EDGE, KICKERS, LINE, POOL_EDGE, POOLS, REGULAR, right, STAND, SWITCHES, throwSpot, toTable, type BoardPlace } from '../../shared/toyPlaces.mjs';
import type { Control } from '../shortcuts';
import { GameLine } from '../ui/gameLine';
import type { GameKind, GameMark } from '../ui/gameMarks';
import { partyPeople } from '../world/partyPeople';
import { churchNow } from './churchNow';
import type { AtPlay, Held, Rider, ToyInput } from './held';
import type { Floors } from './perch';
import type { Guest } from './regular';

/**
 * The games with a place of their own (Yoshi, 24 Dec 2026: "fun but in-theme things to include in the game for people to
 * interact with"): the dart boards in the cafés (toys/darts.ts), the pool table (toys/pool.ts), the table football
 * (toys/kicker.ts), the drums and the keyboard on the Sparrenhof's stage (toys/drums.ts, keys.ts), and the switch for a
 * party beside it (toys/party.ts), and dancing at that party yourself (toys/dance.ts). This knows where they are, fetches a game's code the first time you come near it, offers
 * it to you as you stand there and hands you over to it while you play. Alone the page runs the game itself; together the
 * server does (server/toyTables.mjs) and everyone near sees it.
 */

/** A game's own camera: where, its turn, how wide (degrees, top to bottom), and how much of it there is (0 to 1). */
export interface Film {
  p: THREE.Vector3;
  q: THREE.Quaternion;
  fov: number;
  w: number;
  /** The view stays yours: only your own figure shows, in your own eyes too */
  stays?: boolean;
  /** It films whoever plays, not you: nobody is seen through for standing before you (net/seeThrough.ts) */
  all?: boolean;
}

/** What a game needs of the page. */
export interface PlayDeps {
  /** Where its things are drawn: the world as it is, no turn of its own */
  group: THREE.Object3D;
  /** Your name in it; and whether the server runs it (together) */
  me: () => string;
  together: () => boolean;
  send: (m: Record<string, unknown>) => void;
  /** Everything there is, to look for what of the café's own has to make room */
  scene: () => THREE.Object3D | null;
  /** Room to stand at (x, z) on `floor` */
  free: (x: number, z: number, floor: number) => boolean;
  /** Its shaders made beside the game (main.ts precompile), before it shows */
  compile: (root: THREE.Object3D) => Promise<unknown>;
  /** On the graphics setting Low, where a room's light is flat: what hangs in it must be darker by itself */
  low: () => boolean;
  /** Looking up and down is turned round (the settings): a hand that goes with it isn't */
  inverted: () => boolean;
  /** Two real lights, for this frame: where each hangs, its colour, how strong it is (cd) and how far it reaches (world/keet.ts lend) */
  lamps?: Lend;
  /** The light from everywhere in the room you are in, for this frame `much` of the way (0 to 1) to `colour` times it (world/indoorLight.ts dye) */
  dye?: Dye;
  /** The café's regular (toys/regular.ts), drawn as a player is, each frame; null: gone (net/avatars.ts guest) */
  guest?: (name: string, look: string, at: Guest | null) => void;
  /** The Music setting (0 to 1), and whether you look out of your own eyes, not from behind your figure */
  music?: () => number;
  eyes?: () => boolean;
  /** The Camera movement setting (0: none, to 1) */
  sway?: () => number;
  /** How far it is night (0 to 1); who draws; and where a player is ('': you), their head's height, or null (toys/churchParty.ts) */
  night?: () => number;
  renderer?: () => THREE.WebGLRenderer;
  who?: (name: string) => { x: number; y: number; z: number } | null;
  /** Where everybody stands who plays, you too */
  players?: () => readonly { x: number; z: number }[];
  /** The village's people, for a dozen more of them */
  villagers?: import('../world/villagers').Villagers | null;
}
/** How a game stands, for the line at the top of the screen (ui/gameLine.ts). */
export interface Score {
  seats: {
    /** Who, or what is counted; and how much */
    name: string;
    n: string;
    /** It is their turn */
    up?: boolean;
    /** Darts they still have this turn, of three */
    darts?: number;
    /** Games they have won here */
    won?: number;
    /** They have won this one */
    best?: boolean;
  }[];
  /** What the café's regular says, while they play against you */
  says?: string;
  /** What just happened, or what it is about; '' for nothing */
  note: string;
  /** It just happened */
  fresh?: boolean;
}
export type Lend = (at: readonly THREE.Vector3[], colours: readonly THREE.Color[], cd: readonly number[], reach: readonly number[]) => void;
export type Dye = (colour: THREE.Color, much: number, air?: number) => void;

/** A game at its place. */
export interface Table {
  /** You take part, or stop. */
  join(p: { x: number; z: number; feet: number; yaw: number }): void;
  leave(): void;
  /** Whether you can take part now: 'play' nobody there, 'join' with someone, 'full'. */
  offer(): 'play' | 'join' | 'full';
  /** Nothing to do there just now: not offered */
  readonly shut?: boolean;
  /** m to walk to its place from (x, z), round what stands there; Infinity: there is no way */
  far?(x: number, z: number): number;
  /** The use key once a game is over: another one. False: that isn't what the key is for now */
  again?(): boolean;
  /** How it stands, while you are at it */
  score?(): Score | null;
  /** You are at it: false once it has let go of you */
  readonly on: boolean;
  /** You come up to it: what takes a moment to make, made now */
  ready(): void;
  /** One frame of you at it */
  step(p: Rider, dt: number, input: ToyInput): Held;
  /** Your own figure and the camera, while you are at it */
  readonly mine: AtPlay | null;
  readonly film: Film | null;
  /** Another player at (x, z), looking `yaw`: what their figure does, when they take part */
  other(name: string, x: number, z: number, y: number, yaw: number, dt: number): AtPlay | null;
  /** The server's word of it */
  hear(m: Record<string, unknown>): void;
  /** The line at the bottom of the screen; '' for none */
  line(control: Control): string;
  update(dt: number, camera: THREE.Vector3): void;
  /** Not now: a team game or Zombies is on */
  quiet?(): void;
  dispose(): void;
}

/** 'lever': the church's, which is on no map */
export type Kind = GameKind | 'lever';
/** What only one can do at a time: nobody joins them */
type Alone = 'drums' | 'keys';
/** The line at a game (src/i18n.ts); at the party's switch 'join' is to stop it */
export type Offered = `${Exclude<Kind, Alone | 'party' | 'dance'>}.${'play' | 'join' | 'full'}` | `${Alone | 'dance'}.${'play' | 'full'}` | `party.${'play' | 'join'}`;
type Stands = { x: number; z: number; yaw: number };
/** Where it is; how far (rad) someone standing there and looking `yaw` looks beside it, Infinity when it isn't offered there; and its game, fetched once you are near. */
interface Place {
  id: string;
  kind: Kind;
  x: number;
  z: number;
  floor: number;
  off(p: Stands): number;
  /** Its mark on the minimap, where that isn't (x, z) */
  mark?: [number, number];
  /** What it needs is made from this far on already (m): it is to be seen from across the room */
  soon?: number;
  /** Heard from further off than it is seen: fetched from there too while somebody plays, or the party is on (m) */
  afar?: number;
  /** Told of from further off than the others (m) */
  told?: number;
  /** Fetched from so near when nobody plays (m), in place of FETCH */
  from?: () => number;
  make(deps: PlayDeps): Promise<Table>;
}
const FETCH = 16;
/** Faster than this (m/s: at a run) you are on your way elsewhere; walking up to a game it is offered already */
const BY = 3.2;
/** From here on the server says no more of it (toyTables.mjs HEAR): what it said is old (m) */
const TOLD = 29;
/** From here on you may sit down to it any moment (m): what it needs is made */
const SOON = 5;
const KEEP = 45;
/** m on foot to a game, at most, for it to be offered: not one behind a wall */
const WALK = 5;
/** rad either side of the way to it that you may look */
const FACING = 0.85;
/** rad between two ways to look; `by` or more: Infinity */
const beside = (yaw: number, to: number, by = FACING): number => {
  const a = Math.abs(Math.atan2(Math.sin(to - yaw), Math.cos(to - yaw)));
  return a < by ? a : Infinity;
};

/** Anywhere round table `b` (`edge`: how far from its middle it goes, along and across; `by`: m from its edge), looking over it; within `reach` of its middle. */
function round(b: { x: number; z: number; yaw: number }, edge: readonly [number, number], by = 0.8, reach = 9): Place['off'] {
  const [c, s] = [Math.cos(b.yaw), Math.sin(b.yaw)];
  return (p) => {
    if (toTable(b, edge, p.x, p.z) > by || Math.hypot(p.x - b.x, p.z - b.z) > reach) return Infinity;
    // To the nearest place over its middle line.
    const u = (p.x - b.x) * c - (p.z - b.z) * s;
    const near = Math.max(-1, Math.min(1, u / (edge[0] - 0.4))) * (edge[0] - 0.4);
    return beside(p.yaw, Math.atan2(p.x - (b.x + near * c), p.z - (b.z - near * s)), 0.95);
  };
}

/** m from the line that darts is offered, and from the pool table's middle: a little less than the server allows (server/toyTables.mjs reach 3.2 and 2.6), as it has you where you were a moment ago */
const TO_LINE = 3;
const TO_POOL = 2.45;
/** Anywhere before a dart board, up to the board itself, looking at it; or at the line, a little less so. */
function before(b: BoardPlace): Place['off'] {
  const [A, R] = [ahead(b.yaw), right(b.yaw)];
  const [lx, lz] = throwSpot(b);
  return (p) => {
    const [dx, dz] = [p.x - b.x, p.z - b.z];
    const [out, side] = [-(dx * A[0] + dz * A[1]), Math.abs(dx * R[0] + dz * R[1])];
    const line = Math.hypot(p.x - lx, p.z - lz);
    if (out < 0.12 || out > LINE + STAND + 2.1 || side > 0.8 + out * 0.6 || line > TO_LINE) return Infinity;
    // Right before it the board fills your view: looking a little past it is looking at it.
    const at = beside(p.yaw, Math.atan2(dx, dz), out < 1 ? 1.05 : 0.75);
    return Math.min(at, line < 0.6 ? Infinity : beside(p.yaw, Math.atan2(p.x - lx, p.z - lz), 0.45) + 0.3);
  };
}

const PLACES: Place[] = [
  ...BOARDS.map((b): Place => {
    const [x, z] = throwSpot(b);
    return { id: b.id, kind: 'darts', x, z, floor: b.floor, mark: [b.x, b.z], soon: 11, off: before(b), make: async (deps) => new (await import('./darts')).DartCorner(b, deps) };
  }),
  ...POOLS.map((b): Place => ({ id: b.id, kind: 'pool', x: b.x, z: b.z, floor: b.floor, off: round(b, POOL_EDGE, 1.5, TO_POOL), make: async (deps) => new (await import('./pool')).PoolTable(b, deps) })),
  ...KICKERS.map((b): Place => ({ id: b.id, kind: 'kicker', x: b.x, z: b.z, floor: b.floor, off: round(b, KICKER_EDGE), make: async (deps) => new (await import('./kicker')).KickerCorner(b, deps) })),
  ...DRUMS.map((b): Place => ({ id: b.id, kind: 'drums', x: b.x, z: b.z, floor: b.floor, afar: TOLD, off: round(b, DRUMS_EDGE), make: async (deps) => new (await import('./drums')).DrumCorner(b, deps) })),
  ...KEYBOARDS.map((b): Place => ({ id: b.id, kind: 'keys', x: b.x, z: b.z, floor: b.floor, afar: TOLD, off: round(b, KEYS_EDGE), make: async (deps) => new (await import('./keys')).KeyCorner(b, deps) })),
  ...SWITCHES.map((b): Place => ({ id: b.id, kind: 'party', x: b.x, z: b.z, floor: b.floor, afar: TOLD, off: (p) => (Math.hypot(p.x - b.x, p.z - b.z) < 1.15 ? beside(p.yaw, b.yaw) : Infinity), make: async (deps) => new (await import('./party')).PartySwitch(b, deps) })),
  // On the back of the church's altar, for whoever walks round behind it: nowhere is it said that it is there.
  { id: CHURCH_SWITCH.id, kind: 'lever', x: CHURCH_SWITCH.x, z: CHURCH_SWITCH.z, floor: CHURCH_SWITCH.floor, afar: 70, told: 78, from: () => 8, off: (p) => (behindAltar(p.x, p.z) ? beside(p.yaw, CHURCH_SWITCH.yaw, 1) : Infinity), make: async (deps) => new (await import('./churchParty')).ChurchSwitch(deps) },
  // Anywhere on the church's floor and on the hall's while the party there is on, clear of its tables.
  { id: CHURCH_FLOOR.id, kind: 'dance', x: CHURCH_FLOOR.x, z: CHURCH_FLOOR.z, floor: CHURCH_FLOOR.floor, afar: TOLD, from: () => (churchNow.on ? 25 : 0), off: (p) => (churchNow.on && CHURCH_FLOOR.free(p.x, p.z) ? 9 : Infinity), make: async (deps) => { const { CHURCH, DanceSpot } = await import('./dance'); return new DanceSpot(deps, CHURCH); } },
  { id: FLOOR.id, kind: 'dance', x: FLOOR.x, z: FLOOR.z, floor: FLOOR.floor, afar: TOLD, off: (p) => (partyPeople.clock.on && DanceFloor.free(p.x, p.z) ? 9 : Infinity), make: async (deps) => new (await import('./dance')).DanceSpot(deps) },
];
/** What the server said of a game: somebody plays, or it is on. */
const goesOn = (s: unknown): boolean => {
  const { p, ms } = (s ?? {}) as { p?: unknown; ms?: unknown };
  return (Array.isArray(p) && p.length > 0) || (typeof ms === 'number' && ms >= 0);
};

/** Where the games stand, for the minimap (ui/gameMarks.ts). */
export const MARKS: GameMark[] = PLACES.flatMap((s) => (s.kind === 'dance' || s.kind === 'lever' ? [] : [{ kind: s.kind, x: s.mark?.[0] ?? s.x, z: s.mark?.[1] ?? s.z, y: s.floor }]));

export class Play {
  readonly group = new THREE.Group();
  /** The game offered to you now, and the one you are at */
  near: Place | null = null;
  private at: Table | null = null;
  private tables = new Map<string, Table | null>();
  private heard = new Map<string, Record<string, unknown>>();
  private last: Table | null = null;
  me: () => string = () => '';
  scene: () => THREE.Object3D | null = () => null;
  together: () => boolean = () => false;
  send: (m: Record<string, unknown>) => void = () => {};
  compile: (root: THREE.Object3D) => Promise<unknown> = async () => {};
  low: () => boolean = () => false;
  inverted: () => boolean = () => false;
  lamps: Lend = () => {};
  dye: Dye = () => {};
  music: () => number = () => 0.5;
  eyes: () => boolean = () => false;
  sway: () => number = () => 1;
  guest: NonNullable<PlayDeps['guest']> = () => {};
  night: () => number = () => 0;
  renderer: NonNullable<PlayDeps['renderer']> | null = null;
  who: NonNullable<PlayDeps['who']> = () => null;
  players: NonNullable<PlayDeps['players']> = () => [];
  villagers: PlayDeps['villagers'] = null;
  /** Your own figure, which a game films, is made */
  ready: () => void = () => {};
  private made = new Set<Table>();
  private readonly bar = new GameLine(document.getElementById('hud')!);

  constructor(private world: Floors) {
    this.group.name = 'play';
  }

  /** At a game: from the first step to its place until you walk away from it. */
  get busy(): boolean {
    return !!this.at;
  }

  get mine(): AtPlay | null {
    return this.at?.mine ?? null;
  }

  get film(): Film | null {
    return (this.at ?? this.last)?.film ?? null;
  }

  /**
   * The game within reach of someone standing there at `speed` m/s, looking at it: of two side by side the one they look
   * at most, and none when they rather look at the chair at hand (`seat`: rad beside it, Infinity without one). The dance
   * floor only when nothing else is at hand.
   */
  look(p: { x: number; z: number; feet: number; yaw: number }, speed: number, seat = Infinity): Place | null {
    this.near = null;
    if (this.at || speed > BY) return null;
    let least = seat;
    for (const s of PLACES) {
      const t = this.tables.get(s.id);
      if (Math.abs(p.feet - s.floor) > 0.6 || !t || t.shut) continue;
      const off = s.off(p);
      if (off < least && (!t.far || t.far(p.x, p.z) < WALK) && this.sees(p, s)) [least, this.near] = [off, s];
    }
    return this.near;
  }

  /** Whether nothing as high as your eyes stands between you and what hangs on the wall there: not from the next room. */
  private sees(p: { x: number; z: number }, s: Place): boolean {
    if (!s.mark) return true;
    const [dx, dz] = [s.mark[0] - p.x, s.mark[1] - p.z], l = Math.hypot(dx, dz);
    for (let d = 0.3; d < l - 0.25; d += 0.2) if (!this.world.boxFree(p.x + (dx * d) / l, p.z + (dz * d) / l, 0, 0.03, 0.03, s.floor + 1.55, s.floor + 1.7)) return false;
    return true;
  }

  /** The use key at the game offered. */
  start(p: { x: number; z: number; feet: number; yaw: number }): void {
    const t = this.near && this.tables.get(this.near.id);
    if (!t || t.offer() === 'full') return;
    this.at = t;
    this.near = null;
    t.join(p);
  }

  /** The use key while you are at it: once more when the game is over, else you stop. */
  stand(): void {
    if (!this.at?.again?.()) this.at?.leave();
  }

  /** How the game you are at stands. */
  get score(): Score | null {
    return this.at?.score?.() ?? null;
  }

  drop(): void {
    this.at?.leave();
    this.last = this.at ?? this.last;
    this.at = null;
  }

  step(p: Rider, dt: number, input: ToyInput): Held | null {
    if (!this.at) return null;
    const held = this.at.step(p, dt, input);
    if (!this.at.on) {
      this.last = this.at;
      this.at = null;
      held.done = true;
    }
    return held;
  }

  other(name: string, x: number, z: number, y: number, yaw: number, dt: number): AtPlay | null {
    if (name.startsWith(REGULAR)) return this.tables.get(name.slice(REGULAR.length))?.other(REGULAR, x, z, y, yaw, dt) ?? null;
    for (const t of this.tables.values()) {
      const a = t?.other(name, x, z, y, yaw, dt);
      if (a) return a;
    }
    return null;
  }

  /** The server's word of a game: `m.at` says which. */
  hear(m: Record<string, unknown>): void {
    const id = String(m.at);
    const t = this.tables.get(id);
    if (t) t.hear(m);
    else if (m.s && PLACES.some((s) => s.id === id)) this.heard.set(id, m); // its code is still on its way
  }

  /** What the line says: for the game you are at, or the one offered. */
  line(control: Control): string {
    return this.at ? this.at.line(control) : '';
  }

  /** What the game offered would be: to start one, to join someone, or full; and its line. null: none offered. */
  get offer(): { how: 'play' | 'join' | 'full'; line: Offered } | null {
    const t = this.near && this.tables.get(this.near.id);
    if (!t) return null;
    const how = t.offer();
    return { how, line: `${this.near!.kind}.${how}` as Offered };
  }

  /** Once a frame, after the figures. `on`: not in Zombies. */
  update(dt: number, camera: THREE.Vector3, on: boolean): void {
    this.bar.set(this.score);
    for (const s of PLACES) {
      const d = Math.hypot(camera.x - s.x, camera.z - s.z);
      if (d > (s.told ?? TOLD)) this.heard.delete(s.id);
      const played = s.afar && goesOn(this.heard.get(s.id)?.s);
      if (on && d < (played ? s.afar! : (s.from?.() ?? FETCH)) && Math.abs(camera.y - s.floor) < 5 && !this.tables.has(s.id)) {
        this.tables.set(s.id, null);
        void this.fetch(s);
      }
      const t = this.tables.get(s.id);
      if (!t) continue;
      if (d < (s.soon ?? SOON) && !this.made.has(t)) {
        this.made.add(t);
        t.ready();
        this.ready();
      }
      if (!on) t.quiet?.();
      if (d < KEEP + (s.told ? s.told - TOLD : 0)) t.update(dt, camera);
      else if (t !== this.at) {
        t.dispose();
        this.made.delete(t);
        this.tables.delete(s.id);
        this.heard.delete(s.id);
        if (this.last === t) this.last = null;
      }
    }
  }

  private async fetch(s: Place): Promise<void> {
    const deps: PlayDeps = {
      group: this.group, me: () => this.me(), together: () => this.together(), send: (m) => this.send(m), scene: () => this.scene(),
      free: (x, z, floor) => this.world.boxFree(x, z, 0, 0.27, 0.27, floor + 0.35, floor + 1.7), compile: (root) => this.compile(root), low: () => this.low(), inverted: () => this.inverted(),
      lamps: (...a) => this.lamps(...a), dye: (...a) => this.dye(...a), music: () => this.music(), eyes: () => this.eyes(), sway: () => this.sway(), guest: (...a) => this.guest(...a),
      night: () => this.night(), renderer: this.renderer ?? undefined, who: (name) => this.who(name), players: () => this.players(), villagers: this.villagers,
    };
    const t = await s.make(deps).catch(() => null);
    if (!t) return void this.tables.delete(s.id); // no net just now: again the next time round
    this.tables.set(s.id, t);
    const heard = this.heard.get(s.id);
    if (heard) t.hear(heard);
    this.heard.delete(s.id);
  }
}
