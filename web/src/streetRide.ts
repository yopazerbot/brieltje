import { goesBack, jackRoll, STREET, streetOf } from '../shared/streetCars.mjs';
import type { JackMsg } from './world/carJack';
import type { Car, CarState } from './world/car';
import type { StreetNear, Traffic } from './world/traffic';

/**
 * Taking one of the village's everyday cars (shared/streetCars.mjs): the one next to you, parked or driving by, asked of
 * the server when you play together (server/streetCars.mjs decides) and decided here when you are alone, by the same
 * rules: at most STREET.max out at once, and one left alone goes back when you are away from it.
 */
interface Deps {
  traffic: () => Traffic;
  cars: () => readonly Car[];
  /** The car you drive or sit in, if any */
  mine: () => Car | null;
  /** A car into the game, and out of it */
  add: (st: CarState) => Car | null;
  remove: (c: Car) => void;
  send: (m: Record<string, unknown>) => void;
  jack: (m: JackMsg, c: Car) => void;
  /** One of the traffic out with nobody at its wheel: somebody ran into it (world/carJack.ts hit) */
  hit: (c: Car) => void;
}

export const isStreet = (c: { id: string }) => streetOf(c.id) !== null;

export class StreetRide {
  /** The car asked of the server, until it answers */
  asked: string | null = null;
  private idle = new Map<string, number>();
  private wait = 0;

  constructor(private d: Deps) {}

  /** The village's car next to you, when none of the game's is nearer (`other` m to that). */
  near(x: number, z: number, feet: number, reach: number, other: number): StreetNear | null {
    const n = this.d.traffic().nearest(x, z, feet, reach);
    return n && n.d < other ? n : null;
  }

  /** Ask the server for it. */
  ask(n: StreetNear): void {
    this.asked = n.id;
    this.d.send({ t: 'car', op: n.move ? 'jack' : 'in', id: n.id, y: n.y, ...n.move });
  }

  /** Alone: it is yours at once; `far`: how far you are from its door. Null when too many are out. */
  take(n: StreetNear, name: string): Car | null {
    if (!this.room()) return null;
    const st: CarState = { id: n.id, kind: n.kind, x: n.x, y: n.y, z: n.z, yaw: n.yaw, s: 0, driver: name };
    if (n.move) Object.assign(st, this.d.traffic().stopsAt(n.id, jackRoll(n.move.v)) ?? {});
    const c = this.d.add(st);
    if (!c) return null;
    c.driver = name;
    if (n.move) this.d.jack({ t: 'jack', by: name, car: st, v: n.move.v, far: n.d, from: [n.x, n.z, n.yaw] }, c);
    return c;
  }

  /** Alone: room for one more of the village's cars, the one left alone the longest going back for it; false when none can. */
  room(): boolean {
    const out = this.d.cars().filter(isStreet);
    if (out.length < STREET.max) return true;
    const oldest = [...this.idle].sort((a, b) => a[1] - b[1]).map(([id]) => out.find((c) => c.id === id)).find((c) => c);
    if (!oldest) return false;
    this.d.remove(oldest);
    return true;
  }

  /** Every frame: the traffic leaves out what is taken; alone, what is left alone goes back. */
  step(dt: number, alone: boolean, x: number, z: number): void {
    const taken = this.d.cars().filter(isStreet);
    for (const c of taken) if (c.shown && !c.driver && streetOf(c.id)?.what === 'traffic') this.d.hit(c);
    this.d.traffic().setOut(taken.filter((c) => c.shown).map((c) => c.id));
    if (!alone || (this.wait -= dt) > 0) return;
    this.wait = 1;
    const now = performance.now();
    for (const id of this.idle.keys()) if (!taken.some((c) => c.id === id)) this.idle.delete(id);
    for (const c of taken) {
      if (c === this.d.mine()) {
        this.idle.delete(c.id);
        continue;
      }
      c.driver = null;
      if (!this.idle.has(c.id)) this.idle.set(c.id, now);
      const home = this.d.traffic().homeOf(c.id);
      const there = !!home && Math.hypot(home.x - c.x, home.z - c.z) < 0.3 && Math.cos(home.yaw - c.yaw) > 0.998;
      if (goesBack(now - this.idle.get(c.id)!, Math.hypot(c.x - x, c.z - z), there, this.d.traffic().inLane(c.x, c.z))) this.d.remove(c);
    }
  }
}
