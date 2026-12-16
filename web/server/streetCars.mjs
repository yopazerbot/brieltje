// The village's everyday cars, taken (shared/streetCars.mjs): a parked one somebody gets into, or one driving round that
// somebody stops, its driver pulled out (Yoshi, 16 Dec 2026). Until then they are only drawn by the pages; from here on one
// is a car of the game like a spawned Tesla (Game.cars, `street`: 1), and left alone for a while it is gone again and the
// page draws it where it belongs.
//
// Guarded against (the attack table: DECISIONS.md, "Every car in the village drives"):
// - a car from nowhere: a page only names which car. A parked one stands where roads.json has it; one of the traffic only
//   where its own timetable allows it now (shared mayBe), and its spot is worked out here from how far along it is, never
//   taken from the page. The height is the server's ground, at most LIFT off for a kerb;
// - the seat's own rules, all of them (Game.maySeat, fightRefused): in reach, alive, on foot, not right after a fight, not
//   into a home they have no right to, at most one ask every 300 ms;
// - a flood of cars: at most STREET.max out at once, each car once; the longest left alone goes back for the next one. None
//   is stored, and none counts for the spawned Teslas;
// - a car as a hiding place or a way off during a match: not in a room, in Steal the flag or Attack and defend, or Zombies;
// - skipping the pulling out: the car doesn't move before it is over (held), whatever the page's states say;
// - another player's seat: only the village's own drivers are ever pulled out. A car with a player in it is never offered.
import { boxesOverlap } from '../shared/parking.mjs';
import { STAGE } from './vehicleDamage.mjs';
import { goesBack, jackRoll, jackTimes, makeRoute, mayBe, onRoute, poseAt, STREET, STREET_ORDER, STREET_PAINTS, streetId, streetKind, streetOf } from '../shared/streetCars.mjs';

/** m a page's height for a car may differ from the server's ground (a kerb, a paved drive). */
const LIFT = 0.6;

export class StreetCars {
  /** `game`: the Game. `env`: roads.json (`roads`), the cars' sizes (`carSpec`), the ground's height and the server's clock (`mono`). */
  constructor(game, { roads, carSpec, ground, mono }) {
    this.game = game;
    this.env = { carSpec, ground, mono };
    this.parked = roads.parked.map(([x, z, yaw, k, paint]) => ({ x, z, yaw, kind: streetKind(STREET_ORDER[k], STREET_PAINTS[paint]) }));
    this.traffic = roads.routes.flatMap((r) => {
      const route = makeRoute(r);
      return r.cars.map(([model, paint, phase]) => ({ route, phase, kind: streetKind(model, paint) }));
    });
    /** Car id -> since when nobody sits in it (the game's clock). */
    this.idle = new Map();
    /** Car id -> { x, z, on }: whether it stands on the traffic's way there (inLane). */
    this.lanes = new Map();
    /** Car id -> until when its driver is still being pulled out. */
    this.jacks = new Map();
  }

  /** The street's own cars that are out now. */
  out() {
    return Object.values(this.game.cars).filter((c) => c.street);
  }

  /** Whether parked car `n` is still where the village has it (Game's parking and the knocked bikes ask). */
  stands(n) {
    return !Object.hasOwn(this.game.cars, streetId('parked', n));
  }

  /** Whether the village's cars can be taken now. */
  open() {
    const g = this.game;
    return !g.room && !g.modes.zombies && !g.modes.flag;
  }

  /** Car `m.id`'s state as it would come into the game now, with the pulling out's times (`jack`); null when it can't. */
  fresh(m, player, now) {
    const at = streetOf(m.id);
    if (!at) return null;
    if (at.what === 'parked' && m.op === 'in') {
      const p = this.parked[at.n];
      return p ? { car: this.state(m, p) } : null;
    }
    if (at.what !== 'traffic' || m.op !== 'jack') return null;
    const t = this.traffic[at.n];
    const v = typeof m.v === 'number' && m.v >= 0 && m.v <= STREET.jackSpeed + 1 ? m.v : null;
    if (!t || v === null || !mayBe(t.route, t.phase, now / 1000, m.leg, m.s)) return null;
    const leg = t.route.legs[m.leg];
    const from = poseAt(leg, m.s);
    const car = this.state(m, { ...poseAt(leg, m.s + jackRoll(v)), kind: t.kind });
    // From where they stand to the driver's door (the left one).
    const half = this.env.carSpec(car).width / 2 + 0.5;
    const door = { x: car.x - Math.cos(car.yaw) * half, z: car.z + Math.sin(car.yaw) * half };
    const far = Math.hypot(player.state.x - door.x, player.state.z - door.z);
    return { car, jack: { v, far, from, times: jackTimes(v, far) } };
  }

  state(m, { x, z, yaw, kind }) {
    const floor = this.env.ground(x, z);
    const y = typeof m.y === 'number' && Math.abs(m.y - floor) <= LIFT ? m.y : floor;
    const r = (n, k) => Math.round(n * k) / k;
    return { id: m.id, kind, street: 1, x: r(x, 1000), y: r(y, 1000), z: r(z, 1000), yaw: r(yaw, 10000), s: 0, driver: null, passenger: null };
  }

  /** `name` gets into a parked car of the village (`in`), or stops one and pulls its driver out (`jack`). */
  take(name, p, m, now) {
    const g = this.game;
    if (!p.alive || !p.state || !this.open()) return;
    const it = this.fresh(m, p, now);
    if (!it) return;
    const { car, jack } = it;
    if (g.fightRefused(p, 'car', null, now)) return void g.send(p.ws, { t: 'system', text: 'Not right after a fight. Wait a few seconds.', code: 'heliFight' });
    if (p.state.flying || g.dropping(p, now) || !g.maySeat(name, p, car, jack ? STREET.jackReach : 0)) return;
    if (this.out().length >= STREET.max && !this.room(now)) return void g.send(p.ws, { t: 'system', text: 'Too many cars are out. Take one of those.', code: 'streetFull' });
    car.driver = name;
    g.cars[car.id] = car;
    g.carAt[car.id] = this.env.mono();
    if (jack) {
      this.jacks.set(car.id, now + jack.times.in);
      // First what happens, so that the pages show it; the list right behind it has the car with `name` at its wheel.
      const { v, far, from } = jack;
      g.broadcastThing({ t: 'jack', by: name, car, v, far: Math.round(far * 100) / 100, from: [from.x, from.z, from.yaw].map((n) => Math.round(n * 1000) / 1000) }, 'car', car);
      g.police?.crime(name, p, 'carjack', 1, now);
    }
    g.sendPlaced();
    g.broadcastThing({ t: 'car', car }, 'car', car);
  }

  /** Whether `car` stands still because its old driver is still being pulled out (its new driver's states don't move it). */
  held(car, now) {
    const until = this.jacks.get(car.id);
    if (until === undefined) return false;
    if (now < until && car.driver) return true;
    this.jacks.delete(car.id);
    return false;
  }

  /** The car left alone the longest goes back to make room; false when none can. */
  room(now) {
    for (const [id] of [...this.idle].sort((a, b) => a[1] - b[1])) {
      const car = this.game.cars[id];
      if (car && this.nearest(car) > STREET.by && this.back(car, now)) return true;
    }
    return false;
  }

  /** How far the nearest player is from `car` (m). */
  nearest(car) {
    let d = Infinity;
    for (const [, p] of this.game.players) if (p.state) d = Math.min(d, Math.hypot(p.state.x - car.x, p.state.z - car.z));
    return d;
  }

  /** Its own parking place, when it has one and something stands there now (a player, another car). */
  blocked(car) {
    const at = streetOf(car.id);
    if (at?.what !== 'parked') return false;
    const p = this.parked[at.n];
    const s = this.env.carSpec(car);
    const box = { x: p.x, z: p.z, yaw: p.yaw, halfL: s.length / 2 + 0.2, halfW: s.width / 2 + 0.2 };
    for (const c of Object.values(this.game.cars)) {
      if (c === car) continue;
      const o = this.env.carSpec(c);
      if (boxesOverlap(box, { x: c.x, z: c.z, yaw: c.yaw, halfL: o.length / 2, halfW: o.width / 2 })) return true;
    }
    for (const [n, q] of this.game.players) {
      if (q.state && !this.game.carOf(n) && boxesOverlap(box, { x: q.state.x, z: q.state.z, yaw: 0, halfL: 0.35, halfW: 0.35 })) return true;
    }
    return false;
  }

  /** `car` back to the village: whoever is in it out first, then gone here, and the pages draw it where it belongs. False when its place isn't free. */
  back(car) {
    const g = this.game;
    if (this.blocked(car)) return false;
    for (const n of [car.driver, car.passenger]) if (n) g.releaseCar(n);
    delete g.cars[car.id];
    delete g.carAt[car.id];
    this.idle.delete(car.id);
    this.lanes.delete(car.id);
    this.jacks.delete(car.id);
    if (g.vehicleDamage.recs.delete(`car:${car.id}`)) g.broadcastThing({ t: 'vdmg', k: 'car', id: car.id, hp: 100, st: STAGE.whole }, 'car', car); // the next one to take it has it whole
    g.sendPlaced();
    return true;
  }

  /** Whether `car` stands where the traffic drives (worked out again only when it stands elsewhere). */
  inLane(car) {
    const was = this.lanes.get(car.id);
    if (was && was.x === car.x && was.z === car.z) return was.on;
    const on = onRoute(new Set(this.traffic.map((t) => t.route)), car.x, car.z);
    this.lanes.set(car.id, { x: car.x, z: car.z, on });
    return on;
  }

  /** Every tick: the ones left alone long enough go back; all of them when nobody plays or a match starts. */
  tick(now) {
    for (const id of this.idle.keys()) if (!this.game.cars[id]) this.idle.delete(id);
    const out = this.out();
    if (!out.length) return;
    const close = !this.game.players.size || !this.open();
    for (const car of out) {
      if (car.driver || car.passenger) {
        this.idle.delete(car.id);
        continue;
      }
      if (close) {
        this.back(car);
        continue;
      }
      if (!this.idle.has(car.id)) this.idle.set(car.id, now);
      const left = now - this.idle.get(car.id);
      const at = streetOf(car.id);
      const p = at.what === 'parked' ? this.parked[at.n] : null;
      const there = !!p && Math.hypot(car.x - p.x, car.z - p.z) < 0.3 && Math.abs(Math.sin(car.yaw - p.yaw)) < 0.05 && Math.cos(car.yaw - p.yaw) > 0;
      if (goesBack(left, this.nearest(car), there, this.inLane(car))) this.back(car);
    }
  }
}
