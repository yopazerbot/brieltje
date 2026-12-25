// Jumping out of a car (Yoshi, 12 Dec 2026: "People should be able to jump out of cars if the cars are being
// targeted"). Getting out is never refused: not under fire, not burning, not in the ten seconds of a fight (that clock,
// Game.fightRefused, only stops getting IN), not at speed. At speed it goes as in GTA: you tumble out beside the car with
// a little damage, and the car you drove rolls on without you until it slows to a stop or meets something.
//
// The server decides it all, from what it already has:
// - the speed is the server's own (CarSmash.speedOf: where it had the car over its last 300 ms, held against a lurch),
//   never a number from the page; the tumble's damage follows from it, never kills (1 hp is the least) and is not a
//   fight's (no hurtAt: it doesn't stop you getting into a car, or holstering);
// - the rolling car moves only on the server's tick, along the way it went, slowing by BAIL.decel, at most BAIL.top m/s,
//   at most BAIL.ms, on the server's relief (env.ground: up and down a slope with it); it stops at the first step that
//   climbs or drops more than BAIL.climb (a kerb, a bank), or meets a wall, a hedge or a house the server knows, another car, a
//   bike, someone on foot (it runs nobody over: families play), the map's edge or any home's outline; and the moment
//   anyone takes its wheel or it is wrecked. So a page can't send a car anywhere: it only lets go of one it drove.
// Damage avoidance: getting out of a car under fire makes nobody harder to hit: on foot they are a target again at once
// (no protection is given). Kill forgery: nothing here kills or credits anyone.
import { boxesOverlap } from '../shared/parking.mjs';
import { homeAt } from '../shared/homes.mjs';
import { allOf, wound } from './hearts.mjs';

/**
 * m/s from which a tumble hurts; hp a m/s over it; the most; m/s² a car let go of slows; its top speed (m/s); the
 * longest it rolls (ms); the sweep's step (m).
 */
export const BAIL = { from: 6, per: 1.5, most: 25, decel: 5, top: 40, ms: 8000, step: 0.25, climb: 0.3 };

export class CarBail {
  /**
   * `game`: the Game. `env`: `solids` (shared/parking.mjs makeSolids), `map` (the edge), `carSpec(car)`, `mono()`,
   * `ground(x, z)` (the relief's height, as the bikes and the helicopters have it).
   */
  constructor(game, env) {
    this.game = game;
    this.env = env;
    /** car id -> { v, dx, dz, until } for a car rolling on without its driver */
    this.rolls = new Map();
    this.last = null;
  }

  /** `out` from a seat, always granted. At the server's speed, a tumble; the driver's car rolls on. */
  out(name, p, now) {
    const g = this.game;
    const car = g.carOf(name);
    if (!car) return;
    const driver = car.driver === name;
    const { v, dx, dz } = g.carSmash.speedOf(car, now);
    g.releaseCar(name); // beside the car, on foot (server/carSeats.mjs out)
    if (!(v >= BAIL.from)) return;
    const hurt = Math.min(BAIL.most, Math.round((v - BAIL.from) * BAIL.per));
    if (p.alive && hurt > 0 && now >= (p.protectedUntil || 0) && !g.calm(p)) {
      g.send(p.ws, { t: 'hurt', ...wound(p, Math.min(hurt, allOf(p) - 1)), by: '', from: { x: car.x, z: car.z } });
    }
    if (driver && !car.driver && (dx || dz)) this.rolls.set(car.id, { v: Math.min(v, BAIL.top), dx, dz, until: now + BAIL.ms, who: name });
  }

  /** From the game's tick: each car let go of rolls on and slows; told as any car's move (its stamp, Game.carAt). */
  tick(now) {
    const dt = this.last === null ? 0 : Math.min(0.5, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    const g = this.game;
    for (const [id, r] of this.rolls) {
      const car = Object.hasOwn(g.cars, id) ? g.cars[id] : null;
      if (!car || car.driver || now > r.until || g.vehicleDamage.out('car', id)) {
        this.rolls.delete(id);
        continue;
      }
      const go = (r.v - (BAIL.decel * dt) / 2) * dt;
      r.v = Math.max(0, r.v - BAIL.decel * dt);
      let moved = 0;
      while (moved < go) {
        const d = Math.min(BAIL.step, go - moved);
        const x = car.x + r.dx * d, z = car.z + r.dz * d;
        const rise = this.env.ground(x, z) - this.env.ground(car.x, car.z); // the relief's change under it, its own height kept
        const y = car.y + rise;
        if (Math.abs(rise) > BAIL.climb || !this.free(car, x, z, r.who, y)) {
          r.v = 0;
          break;
        }
        car.x = x;
        car.y = y;
        car.z = z;
        moved += d;
      }
      if (moved > 0) g.carAt[id] = this.env.mono();
      if (r.v <= 0) {
        car.s = 0;
        this.rolls.delete(id);
      }
    }
  }

  /**
   * Car `car` may stand at (x, `y`, z): no wall the server knows, no other car, bike or walker (but `who`, who just jumped
   * out beside it), inside the edge and in no home; all at that height (`y`: the ground there, else where it is).
   */
  free(car, x, z, who = null, y = car.y) {
    const g = this.game;
    const s = this.env.carSpec(car);
    const box = { x, z, yaw: car.yaw, halfL: s.length / 2, halfW: s.width / 2 };
    if (!this.env.map.inside(x, z) || homeAt(x, z, y + 0.5)) return false;
    if (!this.env.solids.boxFree(x, z, car.yaw, box.halfL, box.halfW, y + 0.3, y + s.height)) return false;
    for (const c of Object.values(g.cars)) {
      if (c === car || Math.abs(c.y - y) > 2.5) continue;
      const o = this.env.carSpec(c);
      if (boxesOverlap(box, { x: c.x, z: c.z, yaw: c.yaw, halfL: o.length / 2, halfW: o.width / 2 })) return false;
    }
    for (const b of Object.values(g.bikes ?? {})) {
      if (Math.abs(b.y - y) < 2 && boxesOverlap(box, { x: b.x, z: b.z, yaw: b.yaw ?? 0, halfL: 1, halfW: 0.4 })) return false;
    }
    for (const [n, p] of g.players) {
      const st = p.state;
      if (st && p.alive && n !== who && !g.carOf(n) && Math.abs(st.y - y) < 2.5 && boxesOverlap({ ...box, halfL: box.halfL + 0.3, halfW: box.halfW + 0.3 }, { x: st.x, z: st.z, yaw: 0, halfL: 0.35, halfW: 0.35 })) return false;
    }
    return true;
  }
}
