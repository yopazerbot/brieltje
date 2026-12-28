import type { Mover } from './looseProps';

/**
 * Who and what knocks the loose things about (world/looseProps.ts), gathered anew each frame: the cars, quads, bikes and
 * horses being ridden, you, the other players on foot, the nearest zombies, and for what lies off its place already the
 * traffic and the villagers. One list and one record per mover, kept from frame to frame: no new objects every frame.
 *
 * Only near the eye. What happens further off nobody sees, and it is back in its place by the time you get there.
 */

/** How far from the eye they count (m): on foot, in or on something fast. */
const NEAR = { foot: 30, ride: 60 };
/** Zombies come in hordes: this many of the nearest move things. */
const ZOMBIES = 8;
/** Records kept before those not seen this frame are let go (zombies come and go all evening). */
const KEEP = 160;

export class LooseMovers {
  readonly list: Mover[] = [];
  private of = new Map<Mover['key'], Mover>();
  private names = new Map<string, number>();
  private bikes = new Map<string, number>();
  private ex = 0;
  private ez = 0;
  private horde: Mover[] = [];

  /** A new frame, seen from (x, z). */
  start(x: number, z: number): this {
    this.list.length = this.horde.length = 0;
    this.ex = x;
    this.ez = z;
    if (this.of.size > KEEP) this.of.clear();
    return this;
  }

  private far(x: number, z: number, reach: number): boolean {
    return Math.abs(x - this.ex) > reach || Math.abs(z - this.ez) > reach;
  }

  private record(key: Mover['key'], vehicle: boolean): Mover {
    let m = this.of.get(key);
    if (!m) this.of.set(key, (m = { key, x: 0, z: 0, y: 0, height: 0, yaw: 0, halfL: 0, halfW: 0, r: 0, vehicle }));
    return m;
  }

  /** A box on wheels or hooves, `yaw` along its length. */
  private box(key: Mover['key'], vehicle: boolean, x: number, y: number, z: number, yaw: number, height: number, halfL: number, halfW: number, force = 1, strays = false, felt?: Mover['felt']): void {
    if (this.far(x, z, NEAR.ride)) return;
    const m = this.record(key, vehicle);
    m.x = x;
    m.y = y;
    m.z = z;
    m.yaw = yaw;
    m.height = height;
    m.halfL = halfL;
    m.halfW = halfW;
    m.force = force;
    m.strays = strays;
    m.felt = felt;
    this.list.push(m);
  }

  private foot(key: Mover['key'], x: number, y: number, z: number, r: number, force: number, strays: boolean): Mover {
    const m = this.record(key, false);
    m.x = x;
    m.y = y;
    m.z = z;
    m.r = r;
    m.height = 1.8;
    m.force = force;
    m.strays = strays;
    return m;
  }

  /** Someone on foot, their feet at y. */
  person(key: Mover['key'], x: number, y: number, z: number, strays = false): void {
    if (!this.far(x, z, NEAR.foot)) this.list.push(this.foot(key, x, y, z, 0.3, 1, strays));
  }

  /** A number of its own for a name: no text made up each frame. */
  private numbered(of: Map<string, number>, name: string, from: number): number {
    let n = of.get(name);
    if (n === undefined) of.set(name, (n = from + of.size));
    return n;
  }

  /** Another player on foot, by name. */
  player = (name: string, x: number, y: number, z: number): void => this.person(this.numbered(this.names, name, 5e6), x, y, z);

  /** A car or a quad of the game, driven or parked: parked it only stops what comes its way. */
  car(c: { id: string; x: number; y: number; z: number; yaw: number; spec: { length: number; width: number }; bump(strength: number): void }): void {
    this.box(c.id, true, c.x, c.y, c.z, c.yaw, 1.5, c.spec.length / 2, c.spec.width / 2, 1, false, c);
  }

  /** A bike with its rider. */
  bike(k: { id: string; x: number; y: number; z: number; yaw: number }): void {
    this.box(this.numbered(this.bikes, k.id, 6e6), true, k.x, k.y, k.z, k.yaw, 1.6, 0.85, 0.2);
  }

  /** A villager on their way: they only kick aside what lies in it. */
  villager = (id: number, x: number, y: number, z: number): void => this.person(2e6 + id, x, y, z, true);

  /** A car of the traffic, on its lane: it only runs into what lies there. */
  traffic = (n: number, x: number, y: number, z: number, yaw: number, length: number, width: number): void =>
    this.box(3e6 + n, true, x, y, z, yaw, 1.4, length / 2, width / 2, 1, true);

  /** A horse with a rider, its hooves at y (over a fence: that much higher). It treads things aside rather than ramming them. */
  horse = (i: number, x: number, y: number, z: number, yaw: number): void => this.box(4e6 + i, false, x, y, z, yaw, 1.9, 1.05, 0.28, 1.5);

  /** A zombie up on its feet; the nearest few of these count (`nearest`). */
  zombie = (id: number, x: number, y: number, z: number, big: boolean): void => {
    if (!this.far(x, z, NEAR.foot)) this.horde.push(this.foot(1e6 + id, x, y, z, big ? 0.55 : 0.3, big ? 2 : 1, false));
  };

  /** After the zombies: the nearest of them into the list. */
  nearest(): void {
    const { horde, ex, ez } = this;
    if (horde.length > ZOMBIES) horde.sort((a, b) => Math.hypot(a.x - ex, a.z - ez) - Math.hypot(b.x - ex, b.z - ez));
    for (let i = 0; i < Math.min(ZOMBIES, horde.length); i++) this.list.push(horde[i]);
  }
}
