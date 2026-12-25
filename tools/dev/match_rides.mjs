// Bikes, cars and helicopters for the players of tools/dev/match_sim.mjs, through the server's own messages: walked to,
// asked for, driven or flown within its budgets, shot at (`vhit`) and left. What each kind of player does with them:
//
// - a bike: to the other side's stand along the road (6.4 m/s), off it when hit or near; a run home on one that stands
//   close by.
// - a car (the village's field): along the road at 13 m/s with one more aboard if one comes in time; out by the stand.
// - the team's helicopter: up to four aboard, 6 s to spin up, high over the street, and over the other side's stand those
//   who know the trick jump with a parachute (nobody can be hurt in it), the others land beside it.
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const yawTo = (dx, dz) => Math.atan2(-dx, -dz);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** m/s a car of the village goes on average along its streets, a bike, a helicopter at cruise and climbing. */
export const RIDE = { car: 13, bike: 6.4, heli: 24, climb: 8, sink: 5.5, high: 62 };

export class Rides {
  /** `mode`: the flag game's (match_game.mjs FlagMode). */
  constructor(mode) {
    this.mode = mode;
    this.m = mode.m;
    this.flights = [];
    this.count = { heli: 0, jumped: 0, landed: 0, heliLost: 0, car: 0, carLost: 0, bike: 0 };
  }
  get game() {
    return this.m.game;
  }

  /** What `bot` may want at the start of a life. */
  wish(bot) {
    const { k } = bot;
    bot.wantHeli = bot.role !== 'defend' && bot.rng() < k.heli;
    bot.wantCar = !!this.mode.f.field.vehicles.blue.cars.length && bot.role !== 'defend' && bot.rng() < k.car;
    bot.wantBike = bot.role !== 'defend' && bot.rng() < k.bike;
  }

  /** On the way to a wish; false when there is none any more. */
  go(bot, t) {
    if (bot.wantHeli && this.toHeli(bot, t)) return true;
    if (bot.wantCar && this.toCar(bot, t)) return true;
    return !!bot.wantBike && this.toBike(bot, t);
  }

  heliOf(side) {
    return this.game.helis.machines.get(this.mode.f.field.heli?.[this.mode.f.sideOf(side)]?.id) ?? null;
  }

  toHeli(bot, t) {
    const h = this.heliOf(bot.side);
    const d = h ? Math.hypot(h.x - bot.pos.x, h.z - bot.pos.z) : Infinity;
    if (!h || d > 60 || !h.seats.includes(null) || this.game.vehicleDamage.out('heli', h.id) || h.y - this.m.at(h.x, h.z) > 1.5) return (bot.wantHeli = false);
    if (d < 3.4 && t >= (bot.askAt ?? 0)) {
      bot.askAt = t + 400;
      bot.state(t);
      bot.send({ t: 'heli', op: 'in', id: h.id });
      const seat = h.seats.indexOf(bot.name);
      if (seat >= 0) {
        Object.assign(bot, { seat: 'heli', ride: h.id, target: null, engaged: false, goal: null, path: null, wantHeli: false });
        if (seat === 0) {
          bot.flight = { stage: 'spin', t, n: 0, y0: h.y, jumps: bot.rng() < bot.k.jumps, wait: 3000 + bot.rng() * 5000 };
          this.count.heli++;
        }
        return true;
      }
      if (++bot.asked > 6) return (bot.wantHeli = false);
    }
    const side = [h.x + Math.cos(h.yaw) * 2.3, h.z - Math.sin(h.yaw) * 2.3];
    const at = this.m.ground.near(side[0], side[1], 4) ?? side;
    bot.walkTo(at[0], at[1], 0.4);
    return true;
  }

  /** To a car of the field, or to `only` (Attack and defend's spawn truck: nobody else drives off with it but a carrier). */
  toCar(bot, t, only = null) {
    const truck = this.mode.f.field.assault?.truck ?? null;
    let best = null, bd = 70;
    for (const c of Object.values(this.game.cars)) {
      if (only ? c.id !== only : c.id === truck && !this.m.carries(bot)) continue;
      if (this.mode.f.mayEnter && !this.mode.f.mayEnter(bot.name, c.id)) continue;
      if (!c.flag || (c.driver && c.passenger) || this.game.vehicleDamage.out('car', c.id)) continue;
      if (c.driver && this.m.byName.get(c.driver)?.side !== bot.side) continue;
      const d = Math.hypot(c.x - bot.pos.x, c.z - bot.pos.z);
      if (d < bd) [best, bd] = [c, d];
    }
    if (!best) return (bot.wantCar = bot.wantTruck = false);
    if (bd < (only ? 4 : 3) && t >= (bot.askAt ?? 0)) {
      bot.askAt = t + 400;
      bot.state(t);
      bot.send({ t: 'car', op: 'in', id: best.id });
      if (best.driver === bot.name || best.passenger === bot.name) {
        Object.assign(bot, { seat: 'car', ride: best.id, target: null, engaged: false, goal: null, path: null, wantCar: false, wantTruck: false });
        if (best.driver === bot.name) {
          bot.goAt = t + 2500 + bot.rng() * 3500;
          bot.pos = { x: best.x, y: best.y, z: best.z };
          this.count.car++;
        }
        return true;
      }
      if (++bot.asked > 6) return (bot.wantCar = bot.wantTruck = false);
    }
    const out = best.id === truck ? 2 : 1.6;
    bot.walkTo(best.x + Math.cos(best.yaw) * out, best.z - Math.sin(best.yaw) * out, 0.5);
    return true;
  }

  toBike(bot, t, far = 30) {
    let best = null, bd = far;
    for (const k of Object.values(this.game.bikes)) {
      if (!k.id.startsWith('flag') || k.rider) continue;
      const d = Math.hypot(k.x - bot.pos.x, k.z - bot.pos.z);
      if (d < bd) [best, bd] = [k, d];
    }
    if (!best) return (bot.wantBike = false);
    if (bd < 1.7) {
      bot.state(t);
      bot.send({ t: 'bike', op: 'on', id: best.id });
      if (this.game.bikeOf(bot.name)) {
        Object.assign(bot, { seat: 'bike', target: null, engaged: false, goal: null, pos: { x: best.x, y: best.y, z: best.z } });
        this.count.bike++;
      }
      bot.wantBike = false;
      return !!bot.seat;
    }
    bot.walkTo(best.x, best.z, 0.8);
    return true;
  }

  off(bot) {
    const what = bot.seat;
    bot.send(what === 'car' ? { t: 'car', op: 'out' } : what === 'heli' ? { t: 'heli', op: 'out' } : { t: 'bike', op: 'off' });
    Object.assign(bot, { seat: null, ride: null, goal: null, path: null, flight: null });
    const s = bot.p.state;
    const at = this.m.ground.near(s.x, s.z, 8) ?? [s.x, s.z];
    bot.pos = { x: at[0], y: this.m.at(at[0], at[1]), z: at[1] };
  }

  /** Whether the seat is still the bot's (put out by a wreck, a crash, the server). */
  kept(bot) {
    const { game } = this;
    if (bot.seat === 'bike') return !!game.bikeOf(bot.name);
    if (bot.seat === 'car') return !!game.carOf(bot.name);
    return !!game.helis.of(bot.name);
  }

  /** The place over the other side's stand a flight goes to: open ground for the rotor, near it. */
  pads(side) {
    const g = this.m.ground;
    const key = `pads:${this.mode.f.sideOf(side)}`;
    return (g[key] ??= (() => {
      const [sx, sz] = this.mode.stand(side === 'blue' ? 'red' : 'blue');
      const list = [];
      for (let r = 8; r < 60 && list.length < 14; r += 2) for (let i = 0; i < 24 && list.length < 14; i++) {
        const x = sx + Math.sin((i / 24) * Math.PI * 2) * r, z = sz + Math.cos((i / 24) * Math.PI * 2) * r;
        let open = g.free(x, z);
        for (let j = 0; open && j < 12; j++) for (const q of [3, 5.6]) if (!g.passable(x + Math.sin((j / 12) * Math.PI * 2) * q, z + Math.cos((j / 12) * Math.PI * 2) * q)) open = false;
        if (open && list.every((p) => Math.hypot(p[0] - x, p[1] - z) > 4)) list.push([x, z]);
      }
      return list.length ? list : [[sx, sz]];
    })());
  }

  /** A tick aboard. */
  move(bot, now, dt) {
    if (!this.kept(bot)) {
      Object.assign(bot, { seat: null, ride: null, goal: null, path: null, flight: null });
      const s = bot.p.state;
      bot.pos = { x: s.x, y: s.y, z: s.z };
      return;
    }
    if (bot.seat === 'car') return this.drive(bot, now, dt);
    if (bot.seat === 'heli') return this.fly(bot, now, dt);
  }

  drive(bot, now, dt) {
    const car = this.game.carOf(bot.name);
    const [x, z] = this.goalOf(bot);
    if (car.driver !== bot.name) { // riding along
      bot.pos = { x: car.x, y: car.y, z: car.z };
      const driver = this.m.byName.get(car.driver);
      if ((!driver || Math.hypot(car.x - x, car.z - z) < 14 || (car.hurt && bot.rng() < 0.02)) && !this.m.carries(bot)) this.off(bot);
      return;
    }
    if (now < bot.goAt && !this.m.carries(bot)) return (bot.v = [0, 0]);
    const g = this.m.ground;
    const key = `stand:${this.mode.side(this.m.carries(bot) ? bot.side : bot.side === 'blue' ? 'red' : 'blue')}`;
    if (now >= (bot.steerAt ?? 0) || !bot.path?.length) {
      bot.steerAt = now + 500;
      bot.path = g.down(g.flow(key, x, z, 'car'), bot.pos.x, bot.pos.z, 40);
    }
    const d = Math.hypot(bot.pos.x - x, bot.pos.z - z);
    const truck = car.id === this.mode.f.field.assault?.truck;
    if (d < (this.m.carries(bot) ? 3 : truck ? bot.stopAt ?? 130 : 12) || !bot.path?.length) {
      if (!this.m.carries(bot) || !bot.path?.length) this.off(bot);
      return;
    }
    const pace = RIDE.car * Math.min(1, 0.35 + d / 60) * (bot.kind === 'beginner' ? 0.7 : 1);
    const [vx, vz] = bot.along(bot.path, pace, dt);
    bot.pos.x += vx * dt;
    bot.pos.z += vz * dt;
    bot.pos.y = this.m.at(bot.pos.x, bot.pos.z);
    bot.v = [vx, vz];
    bot.stats.far += pace * dt;
    if (vx || vz) bot.yaw = yawTo(vx, vz);
    bot.state(now, { d: true, s: 0, pitch: 0 });
  }

  goalOf(bot) {
    return this.m.carries(bot) ? this.mode.homeOf(bot) : this.mode.stand(bot.side === 'blue' ? 'red' : 'blue');
  }

  fly(bot, now, dt) {
    const h = this.game.helis.of(bot.name);
    const [ex, ez] = this.mode.stand(bot.side === 'blue' ? 'red' : 'blue');
    if (h.seats[0] !== bot.name) { // a passenger: jumps over the stand, or gets out where it lands
      bot.pos = { x: h.x, y: h.y, z: h.z };
      const over = Math.hypot(h.x - ex, h.z - ez);
      const high = h.y - this.m.at(h.x, h.z);
      if (over < 20 && high > 25 && (bot.k.jumps > bot.rng() || !h.seats[0])) return this.jump(bot, now, h);
      if (h.g === 1 && over < 70) return this.off(bot);
      if (h.g === 1 && !h.seats[0]) return this.off(bot); // the pilot went
      if (!h.seats[0] && high > 12) return this.jump(bot, now, h);
      return;
    }
    const f = bot.flight ?? (bot.flight = { stage: 'climb', t: now, n: 1, y0: h.y, jumps: true, wait: 0 });
    let rest = false, tilt = 0;
    if (f.stage === 'spin') {
      rest = true;
      f.n = Math.min(1, f.n + dt / 6);
      if (f.n >= 1 && (now - f.t > f.wait || !h.seats.includes(null))) {
        f.stage = 'climb';
        const pads = this.pads(bot.side);
        f.to = f.jumps ? [ex, ez] : pads[Math.floor(bot.rng() * Math.min(6, pads.length))];
      }
    } else if (f.stage === 'climb' || f.stage === 'cruise') {
      const top = this.m.at(h.x, h.z) + (f.jumps ? RIDE.high : 34);
      bot.pos.y = Math.min(top, bot.pos.y + RIDE.climb * dt);
      if (bot.pos.y > this.m.at(h.x, h.z) + 24) f.stage = 'cruise';
      if (f.stage === 'cruise') {
        const dx = f.to[0] - bot.pos.x, dz = f.to[1] - bot.pos.z, d = Math.hypot(dx, dz);
        bot.yaw = wrap(bot.yaw + clamp(wrap(yawTo(dx, dz) - bot.yaw), -1.1 * dt, 1.1 * dt));
        f.v = Math.min((f.v ?? 0) + 5 * dt, RIDE.heli, 2 + d * 0.7);
        const v = Math.min(f.v, d / dt);
        bot.pos.x += (dx / (d || 1)) * v * dt;
        bot.pos.z += (dz / (d || 1)) * v * dt;
        tilt = 0.12;
        if (d < (f.jumps ? 12 : 1.5)) {
          if (f.jumps) return this.jump(bot, now, h);
          f.stage = 'down';
        }
      }
    } else {
      const g = this.m.at(bot.pos.x, bot.pos.z);
      bot.pos.y = Math.max(g, bot.pos.y - RIDE.sink * dt);
      if (bot.pos.y <= g + 0.02) {
        rest = true;
        if (f.stage === 'down') [f.stage, f.t] = ['out', now];
        else if (now - f.t > 700) {
          this.count.landed++;
          bot.state(now, { d: true, hn: 1, hg: 1, hp: 0, hr: 0, pitch: 0 });
          return this.off(bot);
        }
      }
    }
    bot.state(now, { d: true, hn: Math.round(f.n * 100) / 100, hg: rest ? 1 : 0, hp: tilt, hr: 0, pitch: 0 });
  }

  /** Out with a parachute over the other side's stand, down to a step from it. */
  jump(bot, now, h) {
    const from = { x: h.x, y: h.y, z: h.z };
    bot.send({ t: 'heli', op: 'jump' });
    Object.assign(bot, { seat: null, ride: null, goal: null, path: null, flight: null });
    bot.pos = from;
    if (!bot.p.drop) return;
    this.count.jumped++;
    const [ex, ez] = this.mode.stand(bot.side === 'blue' ? 'red' : 'blue');
    const miss = { beginner: 22, average: 11, good: 5 }[bot.kind];
    let to = null;
    for (let i = 0; i < 12 && !to; i++) to = this.m.ground.near(ex + bot.gauss() * miss, ez + bot.gauss() * miss, 5);
    to ??= [ex, ez];
    const high = from.y - this.m.at(to[0], to[1]);
    bot.air = { t: now, s: 1.5 + high / 5, open: 1.2, part: Math.min(0.5, 9 / high), x0: from.x, y0: from.y, z0: from.z, x1: to[0], z1: to[1], jump: true };
  }

  /**
   * Whoever has nobody else to shoot at shoots at a machine of the other side over them or a car coming by: each second
   * the shots a person gets on it, claimed one by one.
   */
  underFire(now) {
    const { game, m } = this;
    const out = [];
    for (const side of ['blue', 'red']) {
      const h = this.heliOf(side);
      if (h && h.seats.some(Boolean) && h.y - m.at(h.x, h.z) > 2) out.push(['heli', h, side]);
    }
    for (const c of Object.values(game.cars)) if (c.flag && c.driver) out.push(['car', c, m.byName.get(c.driver)?.side]);
    for (const [kind, v, side] of out) {
      for (const b of m.bots) {
        if (b.gone || b.side === side || !b.p?.alive || b.air || b.seat || b.engaged || !b.pos || b.w === 'bazooka') continue;
        const dx = v.x - b.pos.x, dy = v.y + 1.4 - b.pos.y - 1.6, dz = v.z - b.pos.z;
        const d = Math.hypot(dx, dy, dz);
        if (d > 110 || (kind === 'car' && d > 60) || b.rng() > b.k.upAt) continue;
        if (!m.eyes.clear(b.pos.x, b.pos.y + 1.6, b.pos.z, v.x, v.y + 1.4, v.z)) continue;
        b.yaw = yawTo(dx, dz);
        b.pitch = Math.asin(clamp(dy / d, -1, 1));
        b.contact(now);
        b.state(now);
        const spec = m.weapons[b.w];
        const rate = spec.auto ? 4.5 : Math.min(3, 1 / Math.max(spec.delay, b.k.click));
        const chance = clamp(b.k.onHeli * (45 / Math.max(20, d)), 0, 0.85);
        for (let i = 0; i < rate; i++) if (b.rng() < chance) this.shots(b, kind, v, now + i * 200);
      }
    }
  }
  shots(b, kind, v, at) {
    setTimeout(() => {
      if (b.p?.alive && !b.gone && !b.seat) b.send({ t: 'vhit', kind, id: v.id, w: b.w, n: b.w === 'shotgun' ? 2 : 1 });
    }, Math.max(1, at - this.m.clock.now()));
  }
}
