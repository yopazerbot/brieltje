import type * as THREE from 'three';
import type { Control } from '../shortcuts';
import type { AtPlay, Held, Rider, ToyInput } from '../toys/held';
import type { AtHand } from '../useKey';
import type { World } from '../world/collision';
import type { LampSpot } from '../world/lampLight';
import type { LadderHold } from '../world/playground';
import type { Ways } from './ways';

/**
 * The ways over the roofs round the church square (roofs/ways.ts), fetched the first time you come near: until then there
 * is nothing of them here but this. Asked by the player, the others' figures, the camera behind you and the line at the
 * bottom of the screen, which all get "no" while they aren't there.
 */

/** The square, and from how far they are fetched (m) */
const SQUARE = { x: 530, z: -772 };
const FETCH = 170;

export interface RoofDeps {
  world: World;
  scene: THREE.Scene;
  renderer: THREE.WebGLRenderer;
  phone: boolean;
  /** Compiles what it is given out of the picture */
  prepare: (root: THREE.Object3D) => Promise<unknown>;
  /** What a shot can hit */
  shots: (root: THREE.Object3D) => void;
  /** So many of the Christmas lights' glows (world/christmas.ts), null while there are none */
  bulbs: (n: number) => THREE.InstancedMesh | null;
  /** Lamps of theirs that light what comes near (world/streetLights.ts addOwn) */
  lamps: (lamps: readonly LampSpot[]) => void;
  /** Their blocks are in: the villagers look again where they can stand */
  stands: () => void;
}

export class Roofs {
  /** Once they are there (window.briel.roofs, the checks) */
  ways: Ways | null = null;
  private job: Promise<void> | null = null;
  private ready = false;

  constructor(private readonly deps: RoofDeps) {}

  /** The village is there: fetched from now on, once `after` is done (playing, the start's own work behind it). */
  open(after: Promise<unknown>): void {
    void after.then(() => (this.ready = true));
  }

  private async fetch(low: boolean): Promise<void> {
    const { world, scene, renderer, prepare, shots, bulbs } = this.deps;
    const [{ Ways: Made }, { roofLook }] = await Promise.all([import('./ways'), import('./look')]);
    const look = await roofLook(renderer, low);
    const ways = new Made(world, look, bulbs, low);
    await prepare(ways.group);
    scene.add(ways.group);
    shots(look.root);
    this.ways = ways;
    this.deps.lamps(ways.lamps);
    this.deps.stands();
    // The cat up there: its fur and its walk are the garden cats' own (world/cats.ts).
    const { RoofCat } = await import('./roofCat');
    ways.cat = new RoofCat(world);
    scene.add(ways.cat.cats.group);
  }

  /** Every frame. `shut`: a game in which nobody goes up (one side's base against another's); `game`: any game, no little lights over it. */
  update(dt: number, eye: { x: number; y: number; z: number }, low: boolean, shut: boolean, game: boolean, strength: number, outside: boolean, night: number): void {
    if (!this.job && this.ready && Math.hypot(eye.x - SQUARE.x, eye.z - SQUARE.z) < FETCH) {
      this.job = this.fetch(low || this.deps.phone).catch((e) => console.warn('roof ways not loaded', e));
    }
    const w = this.ways;
    if (!w) return;
    w.shut = shut;
    w.game = game;
    w.strength = strength;
    w.outside = outside;
    w.update(dt, eye, low || this.deps.phone, night);
    w.cat?.update(dt, eye, night, !low && !this.deps.phone);
  }

  // As a thing that has the player for a while (toys/held.ts), src/player.ts `ways`.
  step(p: Rider, dt: number, input: ToyInput): Held | null {
    return this.ways?.step(p, dt, input) ?? null;
  }
  drop(): void {
    this.ways?.drop();
  }
  /** Something hit you (a zombie's stone). */
  struck(): void {
    this.ways?.struck();
  }

  get busy(): boolean {
    return !!this.ways?.busy;
  }
  get ladder(): LadderHold | null {
    return this.ways?.ladder ?? null;
  }
  get play(): AtPlay | null {
    return this.ways?.play ?? null;
  }
  get faces(): number | null {
    return this.ways?.faces ?? null;
  }
  /** The line about them at the bottom of the screen, and what E does there (src/useKey.ts); null when there is nothing to say. */
  hand(control: Control, p: { x: number; z: number; feet: number }): AtHand | null {
    const w = this.ways;
    if (!w?.hint) return null;
    return { line: () => w.line(control), use: w.hint === 'cat' ? () => w.pet(p) : undefined };
  }

  // The others (net/avatars.ts `ways`).
  floorAt(x: number, z: number, y: number): number | null {
    return this.ways?.floorAt(x, z, y) ?? null;
  }
  onLadder(x: number, z: number, y: number): LadderHold | null {
    return this.ways?.onLadder(x, z, y) ?? null;
  }
  other(name: string, x: number, z: number, y: number, yaw: number, dt: number): AtPlay | null {
    return this.ways?.other(name, x, z, y, yaw, dt) ?? null;
  }
}
