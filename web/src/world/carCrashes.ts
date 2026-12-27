import { apart, bodyOf, collide, CRASH, resting, slide, touch, velocityAt, type Body, type Contact, type Free } from '../../shared/carCrash.mjs';
import { homeAt, inEndGarden } from '../../shared/homes.mjs';
import { boxPoints, clearOfPortals } from '../../shared/parking.mjs';
import { PORTALS, REACH } from '../../shared/portals.mjs';
import { streetSpec } from '../../shared/streetCars.mjs';
import type { Car, CarState, CrashHit, Obstacle, Rams } from './car';
import type { World } from './collision';
import type { StreetNear, Traffic } from './traffic';
import { waterLevel } from './water';

/**
 * Cars that run into each other, on this page (Yoshi, 16 Dec 2026: "taking into account good physics"). The car you drive
 * meets the others here instead of as walls (world/car.ts step): both get their share of the push (shared/carCrash.mjs), a
 * parked one slides off and turns until its tyres have stopped it, one of the village's own becomes a car of the game the
 * moment you touch it, one driving by stands still after it with its driver getting out (world/carJack.ts).
 *
 * Playing together the server decides (server/carPush.mjs): your page tells it of the crash (`ram`) and shows it at once by
 * the same sums; when the car has come to rest it glides the last bit to where the server has it. A car somebody else
 * drives is moved by their page: yours takes its half, the server tells theirs (`shove`).
 */
interface Deps {
  world: World;
  traffic: () => Traffic;
  cars: () => readonly Car[];
  /** The car you drive, if any */
  mine: () => Car | null;
  /** Whether cars push each other now: not in a match, the Zombies or a room of your own (as the server: CarPush.open) */
  open: () => boolean;
  add: (st: CarState) => Car | null;
  remove: (c: Car) => void;
  /** Alone: room for one more of the village's own (src/streetRide.ts) */
  room: () => boolean;
  /** Whether you play together: the server decides */
  together: () => boolean;
  send: (m: Record<string, unknown>) => void;
  /** People on foot round about: a sliding car stops for them */
  people: () => Obstacle[];
  trees: Obstacle[];
}

/** A car near yours this frame. */
interface Other {
  id: string;
  b: Body;
  y: number;
  /** In the game already */
  car: Car | null;
  /** The village's own, not taken yet */
  street: StreetNear | null;
  /** One of the traffic still driving; `was`: where on its route as the frame began (the server works its place out from that) */
  moving: boolean;
  was: StreetNear['move'];
  /** Somebody else is at its wheel: their page moves it */
  driven: boolean;
}

/** A car sliding on by itself, as this page has it. */
interface Loose {
  car: Car;
  b: Body;
  y: number;
  /** Its driver stood on the brake */
  held: boolean;
  fit: { k: number; wet: boolean; gate: boolean } | null;
  /** s since it was last touched; s into the glide to where the server has it */
  since: number;
  glide: number;
}

const GIVE = 2.5; // m/s of a real knock: a car of the traffic stops for good (server/carPush.mjs PUSH.stop)
const TELL = 120; // ms between two words to the server about one car while you push it along
const PAIR = 500; // ms two players' cars count as one crash (PUSH.pair)
const UNSURE = 1500; // ms a car of the village stays without the server's word
const STILL = 0.06; // m/s: less than this against a car that stands is no new push (else one you stand against never settles)
const CLEAR = 0.3; // m: kerbs and paving don't stop it (world/car.ts)
const CLIMB = 0.3; // m a kerb it slides up or down, no higher
const GLIDE = 0.5; // s

const round = (v: number) => Math.round(v * 1000) / 1000;
const turnTo = (a: number, b: number, u: number) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * u;

export class CarCrashes implements Rams {
  private me: Body | null = null;
  private near: Other[] = [];
  private loose = new Map<string, Loose>();
  /** Car id -> when you last told the server of it */
  private told = new Map<string, number>();
  /** Another player's car -> when yours last took its half of a crash with it, and what that was (m/s, rad/s) */
  private met = new Map<string, { at: number; dx: number; dz: number; dw: number }>();
  /** A car of the village put into the game here, not heard of from the server yet -> until when it may stand so */
  private unsure = new Map<string, number>();
  /** The sliding cars went on with the car you drive this frame already (meet) */
  private stepped = false;
  /** People and trees round the cars that slide or may, gathered once a frame */
  private round: Obstacle[] = [];
  /** The parked cars near a sliding one, gathered once a frame for it */
  private rows = new Map<string, Other[]>();

  constructor(private d: Deps) {}

  /** A moving part that is a car (world/collision.ts setMoving keys). */
  readonly soft = (key: string): boolean => key.startsWith('car-') || key.startsWith('traffic-');
  /** One of the street's parked cars (world/traffic.ts addParked). */
  readonly gives = (b: { mat?: string; name?: string }): boolean => b.mat === 'car' && b.name === 'Car';

  // ------------------------------------------------------------------ the car you drive

  /** A frame at the wheel of `car` begins: the cars near it. Null when cars don't push each other now. */
  begin(car: Car, vx: number, vz: number, dt: number): Body | null {
    this.near.length = 0;
    this.rows.clear();
    if (!this.d.open()) return null;
    this.near = this.about(car, 11 + Math.hypot(vx, vz) * dt, true);
    this.stepped = this.near.length > 0 || this.loose.size > 0;
    if (this.stepped) this.gather(car);
    return (this.me = bodyOf(car.spec, car));
  }

  /**
   * The cars with their middle within `r` m of `at`; `all`: the ones driving too. Never `at` itself: one of the village's own is
   * drawn as parked until its own model is there, and it was pushed out of itself (over to your side, with a wall behind it).
   */
  private about(at: Car, r: number, all: boolean): Other[] {
    const list: Other[] = [];
    const by = (o: { x: number; z: number; y: number }) => Math.abs(o.x - at.x) < r && Math.abs(o.z - at.z) < r && Math.abs(o.y - at.y) < 1.5;
    for (const c of this.d.cars()) {
      if (c === at || c === this.d.mine() || !c.ready || c.away || c.taken || !by(c)) continue;
      const driven = !!c.driver || !!c.passenger;
      if (driven && !all) continue;
      const l = this.loose.get(c.id);
      const v = c.driver ? c.speed : 0;
      const b = l && l.glide <= 0 ? l.b : bodyOf(c.spec, c, -Math.sin(c.yaw) * v, -Math.cos(c.yaw) * v);
      list.push({ id: c.id, b, y: c.y, car: c, street: null, moving: false, was: null, driven });
    }
    for (const s of this.d.traffic().around(at.x, at.z, r)) {
      const spec = streetSpec(s.kind);
      if (!spec || s.id === at.id || !by(s) || (s.move && !all) || list.some((o) => o.id === s.id)) continue;
      const v = s.move?.v ?? 0;
      list.push({ id: s.id, b: bodyOf(spec, s, -Math.sin(s.yaw) * v, -Math.cos(s.yaw) * v), y: s.y, car: null, street: s, moving: !!s.move, was: s.move, driven: false });
    }
    return list;
  }

  /**
   * After one small step of the car you drive (its body, as begin gave it and the car filled it in): what it ran into
   * pushes back, and the cars already sliding go on as far. Returns the hardest knock, or null. `can`: where yours may stand.
   */
  meet(car: Car, dt: number, can: (x: number, z: number) => boolean): CrashHit | null {
    const me = this.me!;
    let hit: CrashHit | null = null;
    for (const o of this.near) {
      const c = touch(me, o.b);
      if (!c) continue;
      const v = this.knock(me, o, c, can);
      if (v > (hit?.speed ?? 0)) hit = { x: c.x, y: car.y + 0.55, z: c.z, nx: c.nx, nz: c.nz, speed: v, what: `car-${o.id}` };
    }
    for (const l of this.loose.values()) if (l.glide <= 0) this.roll(l, dt);
    return hit;
  }

  /** Your car touches `o`: both pushed. How hard they met (m/s). */
  private knock(me: Body, o: Other, c: Contact, can: (x: number, z: number) => boolean): number {
    const stands = (b: Body, x: number, z: number) => (b === me ? can(x, z) : this.mayStand(o, x, z));
    const only = (b: Body, x: number, z: number) => b === me && can(x, z);
    const before = { ...me };
    const [ax, az] = velocityAt(me, c.x, c.z);
    const [bx, bz] = velocityAt(o.b, c.x, c.z);
    const closing = -((ax - bx) * c.nx + (az - bz) * c.nz);
    if (!(closing > (resting(o.b) ? STILL : 0))) {
      apart(me, o.b, c, o.driven || o.moving ? only : stands);
      return 0;
    }
    if (o.driven || (o.moving && closing < GIVE)) {
      // Another player's car, or a brush with the traffic: their half is not this page's to give.
      const as = { ...o.b };
      collide(me, as, c);
      apart(me, as, c, only);
      if (o.driven) {
        this.took(o.id, me.vx - before.vx, me.vz - before.vz, me.w - before.w);
        if (closing > 0.6) this.tell(before, o, closing);
      }
      return closing;
    }
    if (!o.car && !this.enter(o)) {
      const wall = { ...o.b, vx: 0, vz: 0, w: 0, m: 1e7, I: 1e8 }; // no room for one more (alone): it stands like a block
      collide(me, wall, c);
      apart(me, wall, c, only);
      return closing;
    }
    // One of the traffic, really hit, has its driver on the brake and is a car like any other from here on.
    this.start(o);
    this.tell(before, o, closing);
    collide(me, o.b, c);
    apart(me, o.b, c, stands);
    o.car!.struck(c.x, c.z, closing);
    return closing;
  }

  /** Your car's share of a crash with another player's, added up while it is one crash (shoved). */
  private took(id: string, dx: number, dz: number, dw: number): { dx: number; dz: number; dw: number } {
    const now = performance.now();
    const was = this.met.get(id);
    const one = was && now - was.at < PAIR + 100 ? was : { at: now, dx: 0, dz: 0, dw: 0 };
    Object.assign(one, { dx: one.dx + dx, dz: one.dz + dz, dw: one.dw + dw });
    this.met.set(id, one);
    return one;
  }

  /** One of the village's own into the game, where it stands now. */
  private enter(o: Other): boolean {
    const s = o.street!;
    const together = this.d.together();
    if (!together && !this.d.room()) return false;
    const c = this.d.add({ id: s.id, kind: s.kind, x: s.x, y: s.y, z: s.z, yaw: s.yaw, s: 0, driver: null });
    if (!c) return false;
    if (together) this.unsure.set(s.id, performance.now() + UNSURE);
    o.car = c;
    return true;
  }

  /** `o` (nobody's) slides by itself from now. */
  private start(o: Other): void {
    const held = o.moving;
    o.moving = false;
    const was = this.loose.get(o.id);
    if (!was) {
      this.loose.set(o.id, { car: o.car!, b: o.b, y: o.y, held, fit: null, since: 0, glide: 0 });
      return;
    }
    if (was.b !== o.b) was.b = o.b; // it was gliding: on from where it is drawn
    was.since = was.glide = 0;
  }

  /** The server is told: which car, and yours as it was when they touched. */
  private tell(at: Body, o: Other, closing: number): void {
    if (!this.d.together()) return;
    const now = performance.now();
    const last = this.told.get(o.id) ?? -Infinity;
    if (now - last < (o.driven ? PAIR : TELL) || (closing < 0.05 && now - last < 1000)) return;
    this.told.set(o.id, now);
    const [x, z, yaw, vx, vz, w] = [at.x, at.z, at.yaw, at.vx, at.vz, at.w].map(round);
    this.d.send({ t: 'ram', id: o.id, x, z, yaw, vx, vz, w, y: round(o.y), ...o.was, ...(o.driven ? { ox: round(o.b.x), oz: round(o.b.z), oyaw: round(o.b.yaw) } : {}) });
  }

  // ------------------------------------------------------------------ a car sliding by itself

  private gather(at: { x: number; z: number } | null): void {
    const spots = [...this.loose.values()].map((l) => l.b as { x: number; z: number });
    if (at) spots.push(at);
    const by = (o: Obstacle) => spots.some((b) => Math.abs(o.x - b.x) < 18 && Math.abs(o.z - b.z) < 18);
    this.round = [...this.d.people(), ...this.d.trees].filter(by);
  }

  /** Whether the other car's box may stand at (x, z), for easing two cars out of each other. */
  private mayStand(o: Other, x: number, z: number): boolean {
    const l = this.loose.get(o.id);
    return !!l && this.freeFor(l)(x, z, l.b.yaw, l.b.hl, l.b.hw);
  }

  /**
   * The test `slide` asks: as the server's (CarPush.room), with what this page knows of the world. What was in its way
   * already (its nose in a hedge) doesn't hold it: a smaller box of it is asked, the largest that stood free.
   */
  private freeFor(l: Loose): Free {
    const { world } = this.d;
    const b = l.b;
    const top = l.car.spec.height;
    const test: Free = (x, z, yaw, hl, hw) => world.boxFree(x, z, yaw, hl, hw, l.y + CLEAR, l.y + top, this.soft, this.gives);
    const gate = (x: number, z: number, yaw: number) => clearOfPortals({ x, z, yaw, halfL: b.hl, halfW: b.hw }, PORTALS, REACH);
    const wet = (x: number, z: number, yaw: number) => boxPoints(x, z, yaw, b.hl, b.hw, 2).some(([px, pz]) => waterLevel(px, pz) !== null);
    const fit = (l.fit ??= {
      k: [1, 0.9, 0.75, 0.6, 0.4].find((k) => test(b.x, b.z, b.yaw, b.hl * k, b.hw * k)) ?? 0,
      wet: wet(b.x, b.z, b.yaw),
      gate: gate(b.x, b.z, b.yaw),
    });
    return (x, z, yaw, hl, hw) => {
      if (!fit.k || !test(x, z, yaw, hl * fit.k, hw * fit.k) || !world.boxInBounds(x, z, yaw, hl, hw, b)) return false;
      const fx = -Math.sin(yaw);
      const fz = -Math.cos(yaw);
      for (const o of this.round) {
        const dx = o.x - x;
        const dz = o.z - z;
        if (Math.abs(dx) > 5 || Math.abs(dz) > 5) continue;
        if (Math.hypot(Math.max(0, Math.abs(dx * fx + dz * fz) - hl * fit.k), Math.max(0, Math.abs(-dx * fz + dz * fx) - hw * fit.k)) < o.r) return false;
      }
      if (hl !== b.hl) return true; // its corners alone (shared/carCrash.mjs wall): the walls only
      if (Math.abs(world.groundAt(x, z, l.y, CLEAR).y - l.y) > CLIMB) return false;
      if ((fit.gate && !gate(x, z, yaw)) || (!fit.wet && wet(x, z, yaw))) return false;
      return !boxPoints(x, z, yaw, hl, hw, 2).some(([px, pz]) => homeAt(px, pz, l.y + 0.5) || inEndGarden(px, pz, l.y + 0.5));
    };
  }

  /** `dt` s of sliding; it knocks on what stands in its way. */
  private roll(l: Loose, dt: number): void {
    if (!l.b.vx && !l.b.vz && !l.b.w) return;
    const free = this.freeFor(l);
    slide(l.b, dt, free, { held: l.held, after: (b) => this.chain(l, b, free) });
    l.y = this.d.world.groundAt(l.b.x, l.b.z, l.y, CLEAR).y;
  }

  private chain(l: Loose, b: Body, free: Free): void {
    let row = this.rows.get(l.car.id);
    if (!row) {
      // The same cars as the ones round yours, where they are the same.
      row = this.about(l.car, 14, false).map((o) => this.near.find((n) => n.id === o.id) ?? o);
      this.rows.set(l.car.id, row);
    }
    for (const o of row) {
      const c = touch(b, o.b);
      if (!c) continue;
      const { speed } = collide(b, o.b, c);
      if (speed > 0.15 && (o.car || this.enter(o))) {
        this.start(o);
        o.car!.struck(c.x, c.z, speed);
        if (speed > 2.5) l.car.clash({ x: c.x, y: l.y + 0.55, z: c.z, nx: c.nx, nz: c.nz, speed, what: `car-${o.id}` });
      }
      if (c.depth > 0.02) apart(b, o.b, c, (q, x, z) => (q === b ? free(x, z, q.yaw, q.hl, q.hw) : this.mayStand(o, x, z)));
    }
  }

  /** Every frame, before the cars are drawn: those that slide go on, and end where the server has them. */
  update(dt: number): void {
    const now = performance.now();
    for (const [id, until] of this.unsure) {
      if (now < until) continue;
      this.unsure.delete(id);
      this.drop(id); // the server never had it out: back where the village has it
    }
    const stepped = this.stepped;
    this.stepped = false;
    if (!this.loose.size) return;
    if (!stepped) {
      this.near.length = 0;
      this.rows.clear();
      this.gather(null);
    }
    const open = this.d.open();
    const together = this.d.together();
    for (const [id, l] of this.loose) {
      const c = l.car;
      if (!open || c.driver || c === this.d.mine() || !this.d.cars().includes(c)) {
        c.loose = null;
        this.loose.delete(id);
        continue;
      }
      if (!stepped && l.glide <= 0) this.roll(l, dt);
      const b = l.b;
      l.since += dt;
      let { x, z, yaw } = b;
      let y = l.y;
      if (l.glide > 0 || (resting(b) && l.since > 0.35) || l.since * 1000 > CRASH.long) {
        const at = together ? c.serverPose() : null;
        if (at) {
          l.glide += dt;
          const u = Math.min(1, l.glide / GLIDE);
          const k = u * u * (3 - 2 * u);
          [x, y, z, yaw] = [x + (at[0] - x) * k, y + (at[1] - y) * k, z + (at[2] - z) * k, turnTo(yaw, at[3], k)];
        }
        if (at ? l.glide >= GLIDE : !together || l.since > 3) {
          Object.assign(c, { x, y, z, yaw, speed: 0, loose: null });
          this.loose.delete(id);
          continue;
        }
      }
      c.loose = { x, y, z, yaw, speed: -(b.vx * Math.sin(yaw) + b.vz * Math.cos(yaw)) };
    }
  }

  // ------------------------------------------------------------------ the server's word

  /** Whether `id` is out by this page's own word, the server's still to come: its list doesn't take it away yet (main.ts setPlaced). */
  keeps(id: string): boolean {
    return this.unsure.has(id);
  }

  /** The server has `id` in the game. */
  sure(id: string): void {
    this.unsure.delete(id);
  }

  /**
   * The server didn't take your word for it: the car stops and goes to where the server has it. One still sliding that
   * the server hasn't had yet waits for its list (UNSURE): a later word may have been taken (dropped at once, it went back
   * and came again a moment later, a jump).
   */
  refused(id: unknown): void {
    if (typeof id !== 'string') return;
    const l = this.loose.get(id);
    if (!l) {
      if (this.unsure.delete(id)) this.drop(id);
      return;
    }
    Object.assign(l.b, { vx: 0, vz: 0, w: 0 });
    l.since = 1;
  }

  private drop(id: string): void {
    const c = this.d.cars().find((o) => o.id === id);
    this.loose.delete(id);
    if (c && !c.driver) this.d.remove(c);
  }

  /** Another player ran into you (`shove`): your car's half of it. How hard (m/s), 0 when it was all counted here already. */
  shoved(m: Record<string, unknown>): number {
    const car = this.d.mine();
    const n = [m.x, m.z, m.dx, m.dz, m.dw, m.v];
    if (!car || typeof m.by !== 'string' || !n.every((v) => typeof v === 'number' && Number.isFinite(v))) return 0;
    const [x, z, dx, dz, dw, v] = n as number[];
    const size = Math.hypot(dx, dz);
    const k = size > 20 ? 20 / size : 1;
    const speed = Math.min(40, Math.abs(v));
    // Both pages saw it: what yours took by itself already counts (the other car is drawn a moment late here, and may
    // have lost its speed on its own page before it touched yours on this one); only what is missing is added.
    const had = { ...this.took(m.by, 0, 0, 0) };
    const [mx, mz] = [dx * k - had.dx, dz * k - had.dz];
    if (mx * dx + mz * dz <= 0.1 * size) return 0;
    const turn = Math.max(-3, Math.min(3, dw)) - had.dw;
    this.took(m.by, mx, mz, turn);
    car.shove(mx, mz, turn, { x, y: car.y + 0.55, z, nx: size ? dx / size : 0, nz: size ? dz / size : 0, speed, what: `car-${m.by}` });
    return speed;
  }

  /** A new connection, or back alone: nothing of before counts. */
  reset(): void {
    for (const l of this.loose.values()) l.car.loose = null;
    for (const m of [this.loose, this.unsure, this.told, this.met]) m.clear();
  }
}
