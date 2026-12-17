// Cars that really collide (Yoshi, 16 Dec 2026: "taking into account good physics"): a parked car a player runs into is
// pushed, slides and turns until its tyres have stopped it; one of the village's own, parked or driving round, becomes a
// car of the game then (server/streetCars.mjs); another player's car gets its half of the push. The physics is
// shared/carCrash.mjs, the same on the page, which shows the crash at once. Who decides is this file.
//
// The page at the wheel says `ram`: which car it touched, where its own car was and how fast it went at that moment.
// What a page could forge, and why it gets nowhere:
// - hit forgery (pushing a car from across the map, through a wall, or one it never touched): only the driver of a car,
//   alive and free to move; its claimed place must be where the server had that car within the last moments (PUSH.near
//   and a little more the faster it goes) with nothing solid between there and the claim, the two boxes must touch by the
//   server's own place of the other car, and nothing the server knows stands where they touch;
// - a hard push from a standstill: the claimed speed counts only as far as the server saw the car go (speedOf: its own
//   clock, no lurch), else the server's own figure is used; never over the car's top speed;
// - position forgery (a car sent into a house, a pond, a portal, over somebody): no place of a pushed car is ever read
//   from a page. The server works out the push and moves the car itself, step by step, and `free` stops it before walls,
//   hedges, homes, indoor floors, water, portals, the edge, steep steps, people and bikes;
// - one of the traffic conjured up: only where its own timetable allows it now (shared mayBe), at no more than the
//   timetable's speed, and only for a real knock (PUSH.stop);
// - flooding and griefing: at most PUSH.burst rams a second a player, one every PUSH.again ms a car; the village's cars out
//   at once are capped (STREET.max) and go home by themselves (StreetCars.tick), sooner from the road;
// - throwing another player about: their car's half is the server's sum from its own speeds of both, at most PUSH.most m/s,
//   once every PUSH.pair ms for two cars, whichever of the two tells it; their page moves their car, within the speed
//   budget every state is held to;
// - dents and heat from nothing: both by CarSmash.struck, from the speed worked out here.
import { apart, bodyOf, collide, CRASH, resting, slide, touch, velocityAt } from '../shared/carCrash.mjs';
import { homeAt, inEndGarden } from '../shared/homes.mjs';
import { boxesOverlap, boxPoints, clearOfPortals } from '../shared/parking.mjs';
import { PORTALS, REACH } from '../shared/portals.mjs';
import { mayBe, poseAt, speedAt, STREET, streetOf } from '../shared/streetCars.mjs';

/**
 * m the two boxes may be apart (the page is a moment ahead); m the claimed place may be off the server's; ms between two
 * rams on one car, rams a second a player; the knock (m/s) that stops a car of the traffic; the most a player's car gets
 * (m/s), and ms between two pushes of one pair; m of height between two cars that meet; m a step up or down stops it at.
 */
export const PUSH = { gap: 0.6, near: 1.2, again: 90, burst: 16, stop: 2.5, most: 20, pair: 500, height: 1.5, climb: 0.12, chain: 1 };

const num = (v) => typeof v === 'number' && Number.isFinite(v);
const turned = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

export class CarPush {
  /**
   * `game`: the Game. `env`: `solids`, `map` (the edge), `carSpec(car)`, `mono()`, `ground(x, z)`, `inside` (the indoor
   * floors as blocks) and `dips` (ponds and ditches), as server/bikeHits.mjs has them, and the `trees`.
   */
  constructor(game, env) {
    this.game = game;
    this.env = env;
    /** car id -> { b (shared/carCrash.mjs Body), until, held, fit } of a car sliding on its own */
    this.bodies = new Map();
    /** "a|b" -> when two driven cars last pushed each other */
    this.pairs = new Map();
    this.last = null;
  }

  /** Whether cars push each other now: in the open world, as the village's cars can be taken (no match, no Zombies, no room). */
  open() {
    return this.game.streetCars.open();
  }

  /** How fast car `id` slides by itself now (server/carSmash.mjs: a dent is by how fast they close). */
  speedOf(id) {
    const b = this.bodies.get(id)?.b;
    return b ? [b.vx, b.vz] : [0, 0];
  }

  /** `name`'s page: the car it drives touched car `m.id` (the header says what is checked). A refusal is told to that page alone. */
  ram(name, p, m, now) {
    const g = this.game;
    const car = g.carOf(name);
    if (!car || car.driver !== name || typeof m.id !== 'string' || m.id.length > 24 || m.id === car.id) return;
    if (![m.x, m.z, m.yaw, m.vx, m.vz, m.w].every(num)) return;
    const no = () => g.send(p.ws, { t: 'ram', id: m.id, no: true });
    p.rams = (p.rams ?? []).filter((r) => now - r.at < 1000 && now >= r.at);
    if (p.rams.length >= PUSH.burst || p.rams.some((r) => r.id === m.id && now - r.at < PUSH.again)) return no();
    p.rams.push({ id: m.id, at: now });
    if (!p.alive || !this.open() || g.lan?.holds(p) || g.police?.holds(p) || g.streetCars.held(car, now) || g.vehicleDamage.out('car', car.id)) return no();
    const a = this.mover(car, m, now);
    if (!a) return no();
    const hit = Object.hasOwn(g.cars, m.id) ? this.known(g.cars[m.id], car, m, now) : this.village(a, car, m, now);
    if (!hit) return no();
    const c = touch(a, hit.b, PUSH.gap);
    if (!c || !this.clear(c, car)) return no();
    const was = [hit.b.vx, hit.b.vz, hit.b.w];
    if (hit.traffic) {
      const [ax, az] = velocityAt(a, c.x, c.z), [bx, bz] = velocityAt(hit.b, c.x, c.z);
      if (-((ax - bx) * c.nx + (az - bz) * c.nz) < PUSH.stop) return no();
    }
    const { speed } = collide(a, hit.b, c);
    if (hit.car.driver) return this.shove(car, hit, c, speed, was, now);
    if (!(speed > 0)) return;
    if (hit.fresh && !this.enter(hit.car, now)) return no();
    this.start(hit.car, hit.b, now, !!hit.traffic);
    g.carSmash.struck(hit.car, c.x, c.z, speed, name, now);
  }

  /** The driver's own car as it says it was, held to what the server saw of it; null when it can't have been there. */
  mover(car, m, now) {
    const spec = this.env.carSpec(car);
    const smash = this.game.carSmash;
    let seen = { v: 0, dx: 0, dz: 0 };
    for (const back of [0, 150, 300, 450]) {
      const s = smash.speedOf(car, now - back);
      if (s.v > seen.v) seen = s;
    }
    const reach = PUSH.near + 0.12 * seen.v;
    const spots = [car, ...(smash.trails.get(car.id)?.points.filter((q) => q.t >= now - 500) ?? [])];
    // The nearest place the server had it, and nothing solid between there and where it says it was (not through a wall).
    const q = spots.reduce((p, n) => (Math.hypot(n.x - m.x, n.z - m.z) < Math.hypot(p.x - m.x, p.z - m.z) ? n : p));
    if (Math.hypot(q.x - m.x, q.z - m.z) > reach || turned(m.yaw, car.yaw) > 0.8 || !this.between(q.x, q.z, m.x, m.z, car.y)) return null;
    let [vx, vz] = [m.vx, m.vz];
    const top = Math.min(spec.maxSpeed, seen.v + 3);
    // Its own word where that is close to what the server saw (a moment newer), else the server's.
    if (Math.hypot(vx - seen.dx * seen.v, vz - seen.dz * seen.v) > 3 + 0.5 * seen.v) [vx, vz] = [seen.dx * seen.v, seen.dz * seen.v];
    const v = Math.hypot(vx, vz);
    if (v > top) [vx, vz] = [(vx * top) / v, (vz * top) / v];
    return bodyOf(spec, { x: m.x, z: m.z, yaw: m.yaw }, vx, vz, Math.max(-3, Math.min(3, m.w)));
  }

  /** A car of the game it touched: where the server has it, or for one somebody drives where it was a moment ago (as the page drew it). */
  known(other, mine, m, now) {
    const g = this.game;
    const spec = this.env.carSpec(other);
    if (!spec || other.flag || g.vehicleDamage.out('car', other.id) || Math.abs((other.y ?? 0) - (mine.y ?? 0)) > PUSH.height) return null;
    if (!other.driver) {
      if (other.passenger || homeAt(other.x, other.z, other.y + 0.5)) return null;
      const going = this.bodies.get(other.id);
      return { car: other, b: going?.b ?? bodyOf(spec, other) };
    }
    if (g.streetCars.held(other, now) || ![m.ox, m.oz, m.oyaw].every(num)) return null;
    const driver = g.players.get(other.driver);
    if (!driver?.alive || g.lan?.holds(driver) || g.police?.holds(driver)) return null;
    const seen = g.carSmash.speedOf(other, now);
    const spots = [other, ...(g.carSmash.trails.get(other.id)?.points.filter((q) => q.t >= now - 700) ?? [])];
    if (!spots.some((q) => Math.hypot(q.x - m.ox, q.z - m.oz) <= PUSH.near + 0.12 * seen.v) || turned(m.oyaw, other.yaw) > 0.8) return null;
    return { car: other, b: bodyOf(spec, { x: m.ox, z: m.oz, yaw: m.oyaw }, seen.dx * seen.v, seen.dz * seen.v) };
  }

  /** One of the village's own that nobody has taken: where it is parked, or where its timetable has it. */
  village(a, mine, m, now) {
    const s = this.game.streetCars;
    const at = streetOf(m.id);
    if (!at) return null;
    let state, v = 0;
    if (at.what === 'parked') {
      const p = s.parked[at.n];
      if (!p) return null;
      state = s.state(m, p);
    } else {
      const t = s.traffic[at.n];
      if (!t || !num(m.v) || m.v < 0 || !mayBe(t.route, t.phase, now / 1000, m.leg, m.s)) return null;
      const leg = t.route.legs[m.leg];
      v = Math.min(m.v, speedAt(leg, m.s) + 1);
      state = s.state(m, { ...poseAt(leg, m.s), kind: t.kind });
    }
    if (Math.abs(state.y - mine.y) > PUSH.height || Math.hypot(state.x - a.x, state.z - a.z) > 12) return null;
    if (homeAt(state.x, state.z, state.y + 0.5)) return null;
    const b = bodyOf(this.env.carSpec(state), state, -Math.sin(state.yaw) * v, -Math.cos(state.yaw) * v);
    return { car: state, b, fresh: true, traffic: at.what === 'traffic' };
  }

  /** Nothing solid on the straight line from (ax, az) to (bx, bz), between the kerbs and the roof of a car at height y. */
  between(ax, az, bx, bz, y) {
    const len = Math.hypot(bx - ax, bz - az);
    if (len < 0.05) return true;
    return this.env.solids.boxFree((ax + bx) / 2, (az + bz) / 2, Math.atan2(ax - bx, az - bz), len / 2, 0.05, y + 0.4, y + 1);
  }

  /** Nothing the server knows stands where the two touch. */
  clear(c, car) {
    return c.depth > -0.05 || this.env.solids.boxFree(c.x + c.nx * -c.depth / 2, c.z + c.nz * -c.depth / 2, Math.atan2(-c.nx, -c.nz), 0.04, 0.04, car.y + 0.4, car.y + 1);
  }

  /** A car of the village into the game where it stands; false when too many are out. */
  enter(car, now) {
    const g = this.game, s = g.streetCars;
    if (s.out().length >= STREET.max && !s.room(now)) return false;
    g.cars[car.id] = car;
    g.carAt[car.id] = this.env.mono();
    g.sendPlaced();
    return true;
  }

  /** `car` (nobody in it) slides on as `b` goes; `held`: its driver stood on the brake. */
  start(car, b, now, held = false) {
    const was = this.bodies.get(car.id);
    if (was) {
      was.until = now + CRASH.long;
      return;
    }
    this.game._carBail?.rolls.delete(car.id);
    this.bodies.set(car.id, { b, until: now + CRASH.long, held, fit: null });
  }

  /** Another player's car gets its half: told to its driver's page, which moves it (src/world/carCrashes.ts shoved). */
  shove(car, { car: other, b }, c, speed, was, now) {
    const g = this.game;
    const key = [car.id, other.id].sort().join('|');
    if (now - (this.pairs.get(key) ?? -Infinity) < PUSH.pair || !(speed > 0)) return;
    this.pairs.set(key, now);
    const r = (v) => Math.round(v * 100) / 100;
    let [dx, dz] = [b.vx - was[0], b.vz - was[1]];
    const d = Math.hypot(dx, dz);
    if (d > PUSH.most) [dx, dz] = [(dx * PUSH.most) / d, (dz * PUSH.most) / d];
    g.send(g.players.get(other.driver)?.ws, { t: 'shove', by: car.id, x: r(c.x), z: r(c.z), dx: r(dx), dz: r(dz), dw: r(Math.max(-3, Math.min(3, b.w - was[2]))), v: r(speed) });
  }

  /** From the game's tick: every pushed car slides on, knocks what it meets, and rests. Its moves go out as any car's (Game.carAt). */
  tick(now) {
    const dt = this.last === null ? 0 : Math.min(0.5, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    if (this.pairs.size) for (const [k, t] of this.pairs) if (now - t > PUSH.pair) this.pairs.delete(k);
    if (!this.bodies.size || !dt) return;
    const g = this.game;
    const open = this.open();
    for (const [id, r] of [...this.bodies]) {
      const car = Object.hasOwn(g.cars, id) ? g.cars[id] : null;
      if (!car || car.driver || car.passenger || now > r.until || !open || g.vehicleDamage.out('car', id)) {
        this.bodies.delete(id);
        continue;
      }
      // Moved by something else meanwhile (the admin put it elsewhere): that stands.
      if (Math.hypot(car.x - r.b.x, car.z - r.b.z) > 0.05) {
        this.bodies.delete(id);
        continue;
      }
      const near = this.around(car, r.b);
      const free = this.room(car, r, near);
      slide(r.b, dt, free, { held: r.held, after: (b) => this.chain(b, near, free, now) });
      this.put(car, r.b);
      if (resting(r.b)) this.bodies.delete(id);
    }
  }

  /** The car where its body is now, at the height of the ground there. */
  put(car, b) {
    if (b.x === car.x && b.z === car.z && b.yaw === car.yaw) return;
    const y = car.y + this.env.ground(b.x, b.z) - this.env.ground(car.x, car.z);
    Object.assign(car, { x: b.x, y, z: b.z, yaw: b.yaw, s: 0 });
    this.game.carAt[car.id] = this.env.mono();
  }

  /** What is near a sliding car this tick: the cars it may knock on, the people and bikes it stops for. */
  around(car, b) {
    const g = this.game;
    const by = (o, d) => Math.abs(o.x - b.x) < d && Math.abs(o.z - b.z) < d;
    const cars = [];
    for (const c of Object.values(g.cars)) {
      const s = c === car || c.driver || !by(c, 14) || Math.abs(c.y - car.y) > PUSH.height ? null : this.env.carSpec(c);
      if (s) cars.push({ car: c, b: this.bodies.get(c.id)?.b ?? bodyOf(s, c) });
    }
    if (!g.room) {
      for (const [n, p] of g.streetCars.parked.entries()) {
        if (!by(p, 14) || !g.streetCars.stands(n)) continue;
        const c = g.streetCars.state({ id: `sp${n}` }, p);
        if (Math.abs(c.y - car.y) < PUSH.height) cars.push({ car: c, b: bodyOf(this.env.carSpec(c), c), fresh: true });
      }
    }
    const soft = [];
    for (const [n, p] of g.players) {
      const st = p.state;
      if (st && p.alive && by(st, 14) && Math.abs(st.y - car.y) < 2.5 && !g.carOf(n)) soft.push({ x: st.x, z: st.z, yaw: 0, halfL: 0.35, halfW: 0.35 });
    }
    for (const k of Object.values(g.bikes ?? {})) if (by(k, 14) && Math.abs(k.y - car.y) < 2) soft.push({ x: k.x, z: k.z, yaw: k.yaw ?? 0, halfL: 0.9, halfW: 0.3 });
    for (const t of this.env.trees ?? []) if (by(t, 14)) soft.push({ x: t.x, z: t.z, yaw: 0, halfL: 0.3, halfW: 0.3 });
    const dips = (g.bikeHits.dips ?? []).filter((d) => b.x > d.x0 - 14 && b.x < d.x1 + 14 && b.z > d.z0 - 14 && b.z < d.z1 + 14);
    const portals = PORTALS.filter((q) => by(q, 25) || Math.hypot(q.out[0] - b.x, q.out[1] - b.z) < 25 || Math.hypot(q.car[0] - b.x, q.car[1] - b.z) < 25);
    return { cars, soft, dips, portals };
  }

  /** Other cars in its way: knocked on in their turn (a row of parked cars), or held against. */
  chain(b, near, free, now) {
    for (const o of near.cars) {
      const c = touch(b, o.b);
      if (!c) continue;
      const { speed } = collide(b, o.b, c);
      if (c.depth > 0.02) {
        // Never left in each other: the one that slides gives way, else the other where it may.
        const { solids } = this.env;
        const h = this.env.carSpec(o.car).height;
        apart(o.b, b, { ...c, nx: -c.nx, nz: -c.nz }, (q, x, z) => (q === b ? free(x, z, q.yaw, q.hl, q.hw)
          : !o.fresh && solids.boxFree(x, z, q.yaw, q.hl, q.hw, o.car.y + 0.3, o.car.y + h) && !this.wet({ ...q, x, z }, near.dips)));
        if (!o.fresh) this.put(o.car, o.b);
      }
      if (!(speed > 0.15)) continue;
      if (o.fresh) {
        if (!this.enter(o.car, now)) continue;
        o.fresh = false;
      }
      this.start(o.car, o.b, now);
      this.game.carSmash.struck(o.car, c.x, c.z, speed, null, now);
    }
  }

  /**
   * The test `slide` asks of every step for car `car`. What already was in its way as the push began (a car left with its
   * nose in a hedge, or in a ditch) doesn't hold it: a smaller box of it is asked, the largest that stood free (`fit`).
   */
  room(car, r, near) {
    const y = car.y, h = this.env.carSpec(car).height;
    const { solids, map, inside, ground } = this.env;
    const test = (x, z, yaw, hl, hw) => solids.boxFree(x, z, yaw, hl, hw, y + 0.3, y + h);
    if (!r.fit) {
      const fit = [1, 0.9, 0.75, 0.6, 0.4].find((k) => test(r.b.x, r.b.z, r.b.yaw, r.b.hl * k, r.b.hw * k)) ?? 0;
      r.fit = { k: fit, wet: this.wet(r.b, near.dips), gate: clearOfPortals({ ...r.b, halfL: r.b.hl, halfW: r.b.hw }, near.portals, REACH) };
    }
    const { k, wet, gate } = r.fit;
    return (x, z, yaw, hl, hw) => {
      if (!k) return false;
      if (!map.boxInside(x, z, yaw, hl, hw) || !this.game.fence().boxInside(x, z, yaw, hl, hw)) return false;
      const whole = hl === r.b.hl; // its corners alone (shared/carCrash.mjs wall) are asked about walls only
      if (!test(x, z, yaw, hl * k, hw * k)) return false;
      if (!whole) return true;
      // Up or down a slope with it, not over a bank.
      const go = Math.hypot(x - r.b.x, z - r.b.z);
      if (Math.abs(ground(x, z) - ground(r.b.x, r.b.z)) > PUSH.climb + go * 0.5) return false;
      const box = { x, z, yaw, halfL: hl, halfW: hw };
      if (near.soft.some((o) => boxesOverlap(box, o))) return false;
      if (gate && near.portals.length && !clearOfPortals(box, near.portals, REACH)) return false;
      if (!wet && this.wet({ x, z, yaw, hl, hw }, near.dips)) return false;
      if (inside && !inside.boxFree(x, z, yaw, hl, hw, 0, 1)) return false;
      const points = boxPoints(x, z, yaw, hl, hw, 1);
      return !points.some(([px, pz]) => homeAt(px, pz, y + 0.5) || inEndGarden(px, pz, y + 0.5));
    };
  }

  /** Whether a wheel of it would stand in a pond or a ditch. */
  wet(b, dips) {
    if (!dips.length) return false;
    return boxPoints(b.x, b.z, b.yaw, b.hl, b.hw, 1).some(([px, pz]) => dips.some((d) => px >= d.x0 && px <= d.x1 && pz >= d.z0 && pz <= d.z1 && inRing(px, pz, d.rim)));
  }
}

/** Even-odd test of a point against an outline. */
function inRing(x, z, ring) {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i], [xj, zj] = ring[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) hit = !hit;
  }
  return hit;
}
