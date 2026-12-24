import * as THREE from 'three';
import { BOARDS, throwSpot } from '../../shared/toyPlaces.mjs';
import type { Control } from '../shortcuts';
import type { AtPlay, Held, Rider, ToyInput } from './held';
import type { Floors } from './perch';

/**
 * The games with a place of their own (Yoshi, 24 Dec 2026: "fun but in-theme things to include in the game for people to
 * interact with"): the dart boards in the cafés (toys/darts.ts). This knows where they are, fetches a game's code the first
 * time you come near it, offers it to you as you stand there and hands you over to it while you play. Alone the page runs
 * the game itself; together the server does (server/toyTables.mjs) and everyone near sees it.
 */

/** A game's own camera: where, its turn, how wide (degrees, top to bottom), and how much of it there is (0 to 1). */
export interface Film {
  p: THREE.Vector3;
  q: THREE.Quaternion;
  fov: number;
  w: number;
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
}

/** A game at its place. */
export interface Table {
  /** You take part, or stop. */
  join(p: { x: number; z: number; feet: number; yaw: number }): void;
  leave(): void;
  /** Whether you can take part now: 'play' nobody there, 'join' with someone, 'full'. */
  offer(): 'play' | 'join' | 'full';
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
  dispose(): void;
}

type Kind = 'darts';
/** Where you stand to be offered it, and how far from there it counts (m); from `fetch` m on it is there. */
interface Place {
  id: string;
  kind: Kind;
  x: number;
  z: number;
  yaw: number;
  floor: number;
  reach: number;
}
const PLACES: Place[] = BOARDS.map((b) => {
  const [x, z] = throwSpot(b);
  return { id: b.id, kind: 'darts', x, z, yaw: b.yaw, floor: b.floor, reach: 1.15 };
});
const FETCH = 16;
/** From here on you may sit down to it any moment (m): what it needs is made */
const SOON = 5;
const KEEP = 45;
/** rad either side of the way to it that you may look */
const FACING = 0.85;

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
  /** Your own figure, which a game films, is made */
  ready: () => void = () => {};
  private made = new Set<Table>();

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

  /** The game within reach of someone standing there at `speed` m/s, looking at it. */
  look(p: { x: number; z: number; feet: number; yaw: number }, speed: number): Place | null {
    this.near = null;
    if (this.at || speed > 1.6) return null;
    for (const s of PLACES) {
      if (Math.abs(p.feet - s.floor) > 0.6 || Math.hypot(p.x - s.x, p.z - s.z) > s.reach || !this.tables.get(s.id)) continue;
      if (Math.abs(Math.atan2(Math.sin(s.yaw - p.yaw), Math.cos(s.yaw - p.yaw))) < FACING) this.near = s;
    }
    return this.near;
  }

  /** The use key at the game offered. */
  start(p: { x: number; z: number; feet: number; yaw: number }): void {
    const t = this.near && this.tables.get(this.near.id);
    if (!t || t.offer() === 'full') return;
    this.at = t;
    this.near = null;
    t.join(p);
  }

  /** The use key while you are at it: you stop. */
  stand(): void {
    this.at?.leave();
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
    else if (PLACES.some((s) => s.id === id)) this.heard.set(id, m); // its code is still on its way
  }

  /** What the line says: for the game you are at, or the one offered. */
  line(control: Control): string {
    return this.at ? this.at.line(control) : '';
  }

  /** What the game offered would be: to start one, to join someone, or full; null: none offered. */
  get offer(): { kind: Kind; how: 'play' | 'join' | 'full' } | null {
    const t = this.near && this.tables.get(this.near.id);
    return t ? { kind: this.near!.kind, how: t.offer() } : null;
  }

  /** Once a frame, after the figures. `on`: not in Zombies. */
  update(dt: number, camera: THREE.Vector3, on: boolean): void {
    for (const s of PLACES) {
      const d = Math.hypot(camera.x - s.x, camera.z - s.z);
      if (on && d < FETCH && Math.abs(camera.y - s.floor) < 5 && !this.tables.has(s.id)) {
        this.tables.set(s.id, null);
        void this.fetch(s);
      }
      const t = this.tables.get(s.id);
      if (!t) continue;
      if (d < SOON && !this.made.has(t)) {
        this.made.add(t);
        t.ready();
        this.ready();
      }
      if (d < KEEP) t.update(dt, camera);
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
      free: (x, z, floor) => this.world.boxFree(x, z, 0, 0.27, 0.27, floor + 0.35, floor + 1.7), compile: (root) => this.compile(root), low: () => this.low(),
    };
    const m = await import('./darts').catch(() => null);
    if (!m) return void this.tables.delete(s.id); // no net just now: again the next time round
    const t = new m.DartCorner(BOARDS.find((b) => b.id === s.id)!, deps);
    this.tables.set(s.id, t);
    const heard = this.heard.get(s.id);
    if (heard) t.hear(heard);
    this.heard.delete(s.id);
  }
}
