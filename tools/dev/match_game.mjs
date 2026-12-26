// One match of tools/dev/match_sim.mjs: the server's Game with scripted players in it (match_bots.mjs), what each mode
// asks of them, and what is counted. Twenty ticks a second of the match's own clock (match_world.mjs).
import { eyeSight, Ground, dice } from './match_world.mjs';
import { Bot } from './match_bots.mjs';
import { Rides } from './match_rides.mjs';
import { assaultMode } from './match_assault.mjs';
import { ZombieMode } from './match_zombies.mjs';
import { RoomMode } from './match_rooms.mjs';
import { each, once } from './match_whatif.mjs';
import { Mates } from './match_mates.mjs';
import { gameAwards } from './match_awards.mjs';

const TICK = 50;
const other = (t) => (t === 'blue' ? 'red' : 'blue');
const GROUNDS = new Map(); // a field's ground, ways and posts, kept for the next match in this process
let WORLD = null;

/** What every match shares: the server's solids and height, both sights, the roads. */
async function shared(world, game) {
  const { findPath } = await world.from('shared/police.mjs');
  const { makeRoads } = await world.from('shared/roadPath.mjs');
  const { baseOf } = await world.from('shared/flagFields.mjs');
  const { metrics } = await world.from('server/metrics.mjs');
  const { makeTerrain } = await world.from('shared/terrain.mjs');
  const { dropSize } = await world.from('shared/parachute.mjs');
  const { homeAt } = await world.from('shared/homes.mjs');
  const stall = await world.from('shared/stall.mjs');
  const duelRules = await world.from('server/duel.mjs');
  const { arenaOf } = await world.from('shared/arenas.mjs');
  const terrain = makeTerrain(world.json('shared/terrain.json'));
  const env = game.bikeHits.env;
  const eyes = eyeSight(world.makeSight, world.SIGHT_PRISMS, (x, z) => terrain.height(x, z));
  return { dropSize, homeAt, stall, duelRules, headStart: duelRules.headStart, arenaOf, findPath, roads: makeRoads(world.json('src/data/streets.json').graph), baseOf, metrics, eyes, env, at: (x, z) => env.ground(x, z), weapons: world.json('shared/weapons.json') };
}

export class Match {
  constructor({ clock, world, cfg, seed }) {
    Object.assign(this, { clock, world, cfg, seed });
    this.rng = dice(seed * 7919 + 3);
    clock.clear();
    clock.reseed(seed * 104729 + 7);
  }

  async setup() {
    const { world, cfg, clock } = this;
    const store = { addStats: async () => {}, setMeta: async () => {}, getMeta: async () => null, addCar: async () => 1, deleteCar: async () => {}, clearCars: async () => {} };
    const auth = { session: () => null, store, log: () => {}, addressOf: () => '127.0.0.1', sessions: new Map(), touchGame: () => {} };
    const say = console.log;
    console.log = () => {};
    const game = new world.Game(auth, [], null);
    console.log = say;
    for (const t of game.timers) clearInterval(t);
    this.game = game;
    if (!cfg.ticks) game.snapshot = () => { for (const p of game.players.values()) p.fresh = false; };
    game.zombieRun = () => {};
    game.saveZombieBest = () => {};
    WORLD ??= await shared(world, game);
    if (cfg.set && !this.constructor.set) {
      this.constructor.set = true;
      await once(world, cfg.set);
    }
    if (cfg.set) each(this, cfg.set);
    Object.assign(this, WORLD);
    this.shots = game.hitCheck.sight;
    this.claims = {};
    this.metrics.hit = (on, result) => (this.claims[`${on}:${result}`] = (this.claims[`${on}:${result}`] ?? 0) + 1);
    this.bots = [];
    this.byName = new Map();
    this.messages = {};
    this.kills = [];
    this.lastHit = new Map();
    this.touched = new Map();
    this.heat = {};
    this.sharedSpots = 0;
    this.closest = Infinity;
    this.start = clock.now();
    // Every hurt and every tag as the server decides it.
    const damage = game.damage.bind(game);
    game.damage = (name, shooter, target, tp, amount, head, w, now, tell) => {
      const was = tp.alive;
      const st = tp.state && { x: tp.state.x, z: tp.state.z };
      damage(name, shooter, target, tp, amount, head, w, now, tell);
      const a = this.byName.get(name), b = this.byName.get(target);
      if (a && b) this.lastHit.set(target, a);
      if (a && b && was) this.mates?.hit(a, b, !tp.alive, now);
      if (a && b && this.mates && a.side === b.side) return; // nobody's tag
      if (a && b && was) {
        // Who hurt someone a teammate beats within five seconds helped (more often than the server's own assist).
        const t = this.touched.get(target) ?? new Map();
        this.touched.set(target, t);
        if (!tp.alive) {
          for (const [who, at] of t) if (who !== name && now - at < 5000) this.byName.get(who).stats.helped++;
          t.clear();
        } else t.set(name, now);
      }
      if (was && !tp.alive && a && b) this.killed(a, b, w, head, st, now);
    };
    this.mates = cfg.hardcore ? new Mates(this) : null; // hardcore rules (match_mates.mjs)
    this.part2 = cfg.hardcore || cfg.awards ? { ...(cfg.hardcore ? { hardcore: true } : {}), ...(cfg.awards ? { awards: true } : {}) } : null;
    const { [cfg.mode]: Mode } = MODES;
    this.mode = new Mode(this);
    await this.mode.before?.();
    this.people();
    this.mode.start();
    this.onStart?.();
    this.ground = this.mode.ground();
    this.coarse = this.ground.cell >= 1;
    this.mode.ready?.();
  }

  /** The players of the match, dealt over the kinds, and joined. */
  people() {
    const { cfg } = this;
    const n = cfg.split ? cfg.split[0] + cfg.split[1] : cfg.players;
    const [b, a] = cfg.mix;
    const kinds = cfg.kinds ?? Array.from({ length: n }, (_, i) => (i < Math.round(n * b) ? 'beginner' : i < Math.round(n * (b + a)) ? 'average' : 'good'));
    // Dealt evenly: each kind in turn to one side and the other, the odd ones by the dice.
    const sides = cfg.sides ?? [[], []]; // --mode swap has dealt them itself (match_swap.mjs)
    let turn = this.rng() < 0.5 ? 0 : 1;
    const want = cfg.split ?? [Math.ceil(n / 2), Math.floor(n / 2)];
    if (!cfg.split && this.rng() < 0.5) want.reverse();
    for (const k of cfg.sides ? [] : kinds) {
      if (sides[turn].length >= want[turn]) turn = 1 - turn;
      sides[turn].push(k);
      turn = 1 - turn;
    }
    if (cfg.better) {
      const [team, more] = cfg.better.split(':');
      const [us, them] = team === 'blue' ? sides : [...sides].reverse();
      for (let i = 0; i < Number(more ?? 1); i++) {
        const q = us.indexOf('average');
        if (q >= 0) us[q] = 'good';
      }
      void them;
    }
    this.sides = sides;
    const names = [];
    sides.forEach((list, s) => list.forEach((k, i) => names.push([`${s ? 'R' : 'B'}${i + 1}${k[0]}`, k, s ? 'red' : 'blue', cfg.steady?.[s][i]])));
    names.forEach(([name, kind, side, steady], i) => {
      const bot = new (this.mode.Player ?? Bot)(this, name, kind, this.seed * 1000 + i * 17 + 5);
      bot.side = side;
      if (steady) bot.steady = steady; // the same person in the next game
      this.bots.push(bot);
      this.byName.set(name, bot);
      bot.connect();
    });
  }

  async play() {
    await this.setup();
    const { cfg, clock, game } = this;
    const quits = Array.from({ length: cfg.quit }, () => ({ at: this.start + (0.15 + 0.7 * this.rng()) * this.mode.length(), done: false }));
    const lates = Array.from({ length: cfg.late }, () => ({ at: this.start + (0.1 + 0.5 * this.rng()) * this.mode.length(), done: false }));
    let sampleAt = clock.now();
    const most = this.start + this.mode.most();
    // Whose shot the server hears first when two fire in the same tick: another order every tick, never one team's always.
    const turn = [];
    while (!this.mode.over() && clock.now() < most) {
      clock.advance(TICK);
      const now = clock.now();
      game.tick();
      this.mode.early?.(now);
      while (turn.length < this.bots.length) turn.push(turn.length);
      for (let i = turn.length - 1; i > 0; i--) {
        const j = Math.floor(this.rng() * (i + 1));
        [turn[i], turn[j]] = [turn[j], turn[i]];
      }
      for (const i of turn) if (!this.bots[i].gone) this.bots[i].step(now, TICK / 1000);
      this.mode.tick?.(now);
      for (const q of quits) if (!q.done && now >= q.at) {
        q.done = true;
        const here = this.bots.filter((b) => !b.gone);
        here[Math.floor(this.rng() * here.length)]?.leave();
        this.foeLists = null;
      }
      for (const q of lates) if (!q.done && now >= q.at) {
        q.done = true;
        this.late(this.rng() < 0.5 ? 'beginner' : 'average');
      }
      if (now >= sampleAt) {
        sampleAt = now + 1000;
        if (now % 5000 < 1000) this.foeLists = null;
        for (const b of this.bots) if (!b.gone && b.p?.alive && b.pos) this.warm(`stand:${b.side}`, b.pos.x, b.pos.z);
      }
    }
    const awards = cfg.awards ? gameAwards(this) : null; // match_awards.mjs
    return { ...this.result(), ...(awards ? { awards } : {}) };
  }

  /** The evening's two teams as the host has them (server/host.mjs), so our deal of the kinds holds. */
  evening() {
    const { host } = this.game;
    host.teamCount = 2;
    for (const b of this.bots) host.teams[b.name] = b.side === 'blue' ? 0 : 1;
  }

  late(kind) {
    const i = this.bots.length;
    const bot = new (this.mode.Player ?? Bot)(this, `L${i + 1}${kind[0]}`, kind, this.seed * 1000 + i * 17 + 5);
    this.bots.push(bot);
    this.byName.set(bot.name, bot);
    bot.connect();
    bot.side = this.mode.sideOf(bot.name);
    this.foeLists = null;
  }

  groundOf(key, how) {
    return groundOf(this, key, how);
  }

  // ---- what the players ask of the match
  foes(bot) {
    if (this.mode.foes) return this.mode.foes(bot);
    this.foeLists ??= { blue: this.bots.filter((b) => !b.gone && b.side === 'red'), red: this.bots.filter((b) => !b.gone && b.side === 'blue') };
    return this.foeLists[bot.side] ?? [];
  }
  /** Whether the relief lets the line through (a rise of the ground between two far players). */
  overHill(ax, ay, az, bx, by, bz, d) {
    if (d < 25) return true;
    const n = Math.floor(d / 10);
    for (let i = 1; i < n; i++) {
      const u = i / n;
      if (this.at(ax + (bx - ax) * u, az + (bz - az) * u) > ay + (by - ay) * u) return false;
    }
    return true;
  }
  /** A free straight line on the ground. */
  line(ax, az, bx, bz) {
    const d = Math.hypot(bx - ax, bz - az);
    const n = Math.max(1, Math.ceil(d / (this.ground.cell * 0.8)));
    for (let i = 1; i <= n; i++) if (!this.ground.free(ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n)) return false;
    return true;
  }
  way(ax, az, bx, bz) {
    const free = (x, z) => this.ground.free(x, z);
    const p = this.findPath(free, ax, az, bx, bz, { budget: 9000, margin: 25 });
    return p ? p.map((q) => [q.x, q.z]) : null;
  }
  carries(bot) {
    return !!this.game.modes.carrying(bot.name);
  }
  nearGoal(bot, r) {
    return this.mode.nearGoal?.(bot, r) ?? false;
  }
  coverOf(bot, b) {
    return this.foes(bot).filter((e) => e.pos && Math.hypot(e.pos.x - b.x, e.pos.z - b.z) < 6 && !this.shots.clear(b.x, b.y + 0.4, b.z, e.pos.x, e.pos.y + 1, e.pos.z)).map((e) => e.name);
  }

  /** A return by parachute: from where the server put them in the sky to the place it named, steered on towards the other side. */
  dropTo(bot, now) {
    const { x, z, y } = bot.pos;
    const place = bot.place ?? { x, z };
    const [fx, fz] = this.mode.baseSpot(other(bot.side)) ?? [place.x, place.z];
    const d = Math.hypot(fx - place.x, fz - place.z) || 1;
    for (let i = 0; i < 12; i++) {
      const r = Math.min(d * 0.7, bot.k.steer * bot.rng()), a = bot.gauss() * 0.6;
      const c = Math.cos(a), s = Math.sin(a), ux = (fx - place.x) / d, uz = (fz - place.z) / d;
      const x1 = place.x + (ux * c - uz * s) * r, z1 = place.z + (ux * s + uz * c) * r;
      if (this.ground.free(x1, z1)) return { t: now, s: this.dropSize(true).time * (0.92 + 0.14 * bot.rng()), open: 12, x0: x, z0: z, y0: y, x1, z1 };
    }
    return { t: now, s: this.dropSize(true).time, open: 12, x0: x, z0: z, y0: y, x1: place.x, z1: place.z };
  }

  // ---- what is counted
  began(bot, now) {
    // Two on one spot: anyone who started in the last two seconds, or stands there.
    for (const b of this.bots) {
      if (b === bot || b.gone || b.air || !b.pos || !b.p?.alive || b.side !== bot.side) continue;
      const d = Math.hypot(b.pos.x - bot.pos.x, b.pos.z - bot.pos.z);
      if (b.life && now - b.life.t < 2000) this.closest = Math.min(this.closest, d);
      if (d < 0.6) this.sharedSpots++;
    }
    this.mode.began?.(bot, now);
  }
  shot(bot) {
    this.mates?.noise(bot, this.clock.now());
    this.warm(`shoot:${bot.side}`, bot.pos.x, bot.pos.z);
  }
  claim(bot, target, body, head) {
    if (this.mode.claim) return this.mode.claim(bot, target, body, head);
    bot.send({ t: 'hit', target: target.name, w: bot.w, body, head });
  }
  killed(a, b, w, head, st, now) {
    a.stats.tags++;
    b.stats.tagged++;
    const s = st ?? b.pos;
    const base = this.mode.baseSpot(b.side);
    this.kills.push({
      t: (now - this.start) / 1000, k: a.name, v: b.name, kk: a.kind, vk: b.kind, side: a.side, w, head: !!head, d: Math.hypot(a.pos.x - s.x, a.pos.z - s.z), since: b.life ? (now - b.life.land) / 1000 : 99,
      base: base ? Math.hypot(s.x - base[0], s.z - base[1]) : 999, seat: b.seat ?? undefined, x: Math.round(s.x), z: Math.round(s.z), kx: Math.round(a.pos.x), kz: Math.round(a.pos.z),
    });
    this.warm(`down:${b.side}`, s.x, s.z);
    this.warm(`from:${a.side}`, a.pos.x, a.pos.z);
    this.mode.killed?.(a, b, now);
  }
  warm(layer, x, z) {
    if (!this.cfg.heat) return;
    const l = (this.heat[layer] ??= {});
    const k = `${Math.floor(x / 4)},${Math.floor(z / 4)}`;
    l[k] = (l[k] ?? 0) + 1;
  }
  /** What the server told a page: counted by type; a few read. */
  told(bot, data) {
    const t = data.slice(6, data.indexOf('"', 6));
    const m = (this.messages[t] ??= [0, 0]);
    m[0]++;
    m[1] += data.length;
    if (t === 'assist') bot.stats.assists++;
    if (t === 'respawn') { // where the server lets this one land
      const r = JSON.parse(data);
      if (r.name === bot.name) bot.place = Number.isFinite(r.x) ? { x: r.x, z: r.z } : null;
    }
    this.mode.told?.(bot, t, data);
  }

  result() {
    const now = this.clock.now();
    const seconds = (now - this.start) / 1000;
    const r = this.mode.result();
    return {
      seed: this.seed, seconds, pages: this.bots.length, claims: this.claims, messages: this.messages, kills: this.kills, shared: this.sharedSpots, closest: this.closest, heat: this.cfg.heat ? this.heat : undefined,
      places: this.mode.places?.() ?? null, mates: this.mates?.result(),
      players: this.bots.map((b) => {
        if (b.life) b.ended(now);
        const s = b.stats;
        return {
          name: b.name, kind: b.kind, side: b.side, tags: s.tags, tagged: s.tagged, assists: s.assists, helped: s.helped, shots: s.shots, hits: s.hits, alive: s.alive, fight: s.fight, flag: s.flag, walk: s.walk, wait: s.wait, down: s.down,
          bike: s.bike, heli: s.heli, air: s.air, far: Math.round(s.far), points: this.mode.pointsOf?.(b.name) ?? 0,
          contacts: s.contacts.map(([, g]) => g).filter((g) => g > QUIET_S),
          lives: s.lives.map((l) => ({ s: (l.end - l.land) / 1000, air: (l.land - l.t) / 1000, first: l.first === null ? null : (l.first - l.t) / 1000, beaten: l.end < now })),
        };
      }), ...r,
    };
  }
}
const QUIET_S = 3;

/** Who leads over time, from a list of [seconds, blue's points, red's points]. */
function leads(line, seconds, winner) {
  let lead = null, changes = 0, since = null;
  for (const [t, b, r] of line) {
    const l = b === r ? lead : b > r ? 'blue' : 'red';
    if (l !== lead) {
      if (lead !== null) changes++;
      lead = l;
      since = t;
    }
  }
  return { leadChanges: changes, decided: winner && lead === winner && since !== null ? since / seconds : null };
}

/** The ground of a field: its squares, cached by `key` in this process. */
function groundOf(m, key, { edge, box, cell }) {
  let g = GROUNDS.get(key);
  if (!g) {
    const roads = new Map();
    const near = (x, z) => {
      const k = `${Math.floor(x / 4)},${Math.floor(z / 4)}`;
      if (!roads.has(k)) roads.set(k, m.roads.nearest(x, z).d);
      return roads.get(k);
    };
    g = new Ground({ solids: m.env.solids, at: m.at, edge, box, cell, road: near, shut: (x, z, y) => !!m.homeAt(x, z, y) });
    GROUNDS.set(key, g);
  }
  return g;
}

/** Steal the flag. */
class FlagMode {
  constructor(m) {
    this.m = m;
    this.events = [];
    this.line = [[0, 0, 0]];
    this.runs = [];
    this.ways = { take: [], cap: [] };
    this.ends = [];
    this.rides = new Rides(this);
  }
  get place() {
    return this.m.cfg.mode;
  }
  length() {
    return (this.m.cfg.minutes ?? 12) * 60_000;
  }
  most() {
    return this.length() + 3 * 60_000;
  }
  start() {
    const { game, cfg, bots } = this.m;
    this.m.evening();
    game.modes.start('flag', 'host', this.place, { part2: this.m.part2, minutes: cfg.minutes ?? undefined, look: cfg.look, defend: this.defend });
    this.f = game.modes.state.f;
    if (!this.f) throw new Error('the game did not start');
    for (const b of bots) b.side = game.modes.state.teams[b.name];
    const evs = game.modes.flagEvents.bind(game.modes);
    game.modes.flagEvents = (events) => {
      for (const e of events) this.event(e);
      evs(events);
    };
  }
  sideOf(name) {
    return this.m.game.modes.state.teams[name];
  }
  get state() {
    return this.m.game.modes.state;
  }
  over() {
    return this.state.phase === 'done' || this.state.kind !== 'flag';
  }
  field() {
    return this.f.field;
  }
  stand(team) {
    return this.f.baseOf(team).stand;
  }
  /** Where a carrier takes the flag. */
  homeOf(bot) {
    return this.stand(bot.side);
  }
  /** Whether the field is wide enough beside its street for a way round behind the houses. */
  get wide() {
    const e = this.field().edge;
    return !!e && Math.max(e.half, e.south ?? 0) > 45;
  }
  /** Whose ways and posts of the field's ground these are (kept for the next match in this process). */
  side(team) {
    return this.f.sideOf(team);
  }
  /** The share of the way between the stands where the middle's players keep. */
  midShare() {
    return [0.3, 0.7];
  }
  midOf(bot) {
    const list = this.m.ground.mids;
    return list[Math.floor(bot.rng() * list.length)];
  }
  baseSpot(team) {
    return this.stand(team);
  }
  ground() {
    const { m } = this;
    const f = this.field();
    const edge = this.f.edge;
    // The stands and the places everybody starts at (with the flags moved further in these lie far behind them).
    const pts = [this.stand('blue'), this.stand('red'), ...['blue', 'red'].flatMap((team) => this.f.baseOf(team).spawns)];
    const pad = f.edge ? 40 : 260;
    // The whole of a band with a way round behind the houses.
    if (this.wide) pts.push(...edge.ring);
    const box = [Math.min(...pts.map((p) => p[0])) - pad - 20, Math.min(...pts.map((p) => p[1])) - pad, Math.max(...pts.map((p) => p[0])) + pad + 40, Math.max(...pts.map((p) => p[1])) + pad];
    return groundOf(m, `flag:${f.id}`, { edge, box, cell: f.edge ? 0.5 : 1 });
  }
  ready() {
    const { m } = this;
    const g = m.ground;
    g.posts ??= {};
    for (const team of ['blue', 'red']) {
      const [sx, sz] = this.stand(team);
      // Where a defender stands: free ground 6 to 24 m from the stand, with the flag in sight.
      const mine = this.side(team);
      g.posts[mine] ??= (() => {
        const list = [];
        const rng = dice(mine === 'blue' || mine === 'def' ? 5 : 6);
        for (let i = 0; i < 4000 && list.length < 60; i++) {
          const a = rng() * Math.PI * 2, r = 6 + rng() * 18;
          const x = sx + Math.sin(a) * r, z = sz + Math.cos(a) * r;
          if (g.free(x, z) && m.eyes.clear(x, m.at(x, z) + 1.6, z, sx, m.at(sx, sz) + 1.2, sz) && list.every((q) => Math.hypot(q[0] - x, q[1] - z) > 2.5)) list.push([x, z]);
        }
        return list;
      })();
      // The way each way of walking takes to each stand (worked out now: once in this process).
      for (const way of [0, 1, 2, 3, 4]) g.flow(`stand:${mine}`, sx, sz, way);
    }
    const [bx, bz] = this.stand('blue'), [rx, rz] = this.stand('red');
    this.apart = Math.hypot(bx - rx, bz - rz);
    // Between the bases: free ground where people meet, on the way either way.
    g.mids ??= (() => {
      const rng = dice(9);
      const flows = { blue: g.flow(`stand:${this.side('blue')}`, bx, bz, 1), red: g.flow(`stand:${this.side('red')}`, rx, rz, 1) };
      // From the field's first side (blue's; in Attack and defend the defenders').
      const first = this.f.sideOf('blue');
      const [ox, oz] = this.stand(other(first));
      const a = flows[first], b = flows[other(first)];
      const list = [];
      const whole = a[g.index(...g.near(ox, oz))];
      const [from, to] = this.midShare();
      for (let i = 0; i < 60000 && list.length < 80; i++) {
        const k = Math.floor(rng() * g.kind.length);
        if (g.kind[k] !== 1 || !Number.isFinite(a[k]) || a[k] + b[k] > whole * 1.12) continue;
        const s = a[k] / whole;
        if (s > from && s < to) list.push([...g.middle(k), s]);
      }
      return list;
    })();
    this.walk = g.flow(`stand:${this.side('red')}`, rx, rz, 0)[g.index(...g.near(bx, bz))];
  }
  event(e) {
    const t = (this.m.clock.now() - this.m.start) / 1000;
    const { m } = this;
    this.events.push([t, e.ev, e.team, e.name]);
    const bot = m.byName.get(e.name);
    if (e.ev === 'taken') {
      const how = bot?.seat === 'bike' ? 'bike' : now(m) - (bot?.landedAt ?? -1e9) < 25_000 ? 'helicopter' : now(m) - (bot?.droveAt ?? -1e9) < 25_000 ? 'car' : 'foot';
      this.ways.take.push(how);
      this.runs.push({ t, by: e.name, team: e.team });
    }
    if (e.ev === 'captured') {
      this.ways.cap.push(bot?.seat ?? 'foot');
      this.ends.push('in');
      const s = this.f.score;
      this.line.push([t, s.blue, s.red]);
    }
    if (e.ev === 'dropped') this.ends.push(bot && !bot.p.alive ? 'beaten' : 'left');
    if (e.ev === 'returned') this.ends.push(e.name ? 'home by a player' : 'home by itself');
  }
  nearGoal(bot, r) {
    const [x, z] = this.stand(other(bot.side));
    return Math.hypot(bot.pos.x - x, bot.pos.z - z) < r;
  }
  busy(bot) {
    if (this.m.carries(bot) || this.nearGoal(bot, 12)) return true;
    const f = this.f.flags;
    return ['blue', 'red'].some((t) => f[t].at === 'ground' && Math.hypot(f[t].x - bot.pos.x, f[t].z - bot.pos.z) < 12);
  }
  began(bot) {
    const k = bot.k;
    this.rides.wish(bot);
    bot.asked = 0;
    bot.wantRack = bot.rng() < k.rack;
    bot.post = null;
    bot.mid = null;
    bot.chasing = null;
    bot.landedAt = bot.droveAt = undefined;
    bot.homeRide = undefined;
  }

  think(bot, t) {
    const { m, f } = this;
    const my = bot.side, their = other(my);
    const own = f.flags[my], theirs = f.flags[their];
    const near = (q) => Math.hypot(q.x - bot.pos.x, q.z - bot.pos.z);
    bot.watchTo = null;
    // On a bike: ridden to the flag, or as far as the ride goes.
    if (bot.seat === 'bike' && !m.game.bikeOf(bot.name)) bot.seat = null;
    if (bot.seat === 'heli' || (bot.seat === 'car' && !m.carries(bot))) return;
    if (m.carries(bot)) {
      const [hx, hz] = this.homeOf(bot);
      // A bike or a car close by takes them home sooner.
      if (!bot.seat && Math.hypot(hx - bot.pos.x, hz - bot.pos.z) > 60 && t - bot.hurtAt > 1500) {
        bot.homeRide ??= bot.rng() < bot.k.rideHome;
        if (bot.homeRide && ((this.f.field.vehicles.blue.cars.length && (bot.wantCar = true) && this.rides.toCar(bot, t)) || this.rides.toBike(bot, t, 22))) return;
      }
      if (bot.seat === 'car') return;
      if (this.homeOf(bot) === this.stand(my)) bot.flowTo(`stand:${this.side(my)}`, hx, hz, 0.6);
      else bot.walkTo(hx, hz, 0.6);
      bot.running = true;
      if (own.at !== 'home' && Math.hypot(hx - bot.pos.x, hz - bot.pos.z) < 12) {
        // Our own flag is away: near the stand, out of the way, until it is back.
        bot.post ??= this.postOf(bot, my);
        bot.walkTo(...bot.post);
        bot.watchTo = { x: this.stand(their)[0], z: this.stand(their)[1] };
      }
      return;
    }
    if (bot.seat === 'bike') {
      const hurt = t - bot.hurtAt < 1500;
      if ((hurt && bot.rng() < 0.4) || (bot.role !== 'attack' && this.nearGoal(bot, this.apart * 0.5))) return this.rides.off(bot);
      const [x, z] = this.stand(their);
      return bot.flowTo(`stand:${this.side(their)}`, x, z, 0.5);
    }
    if (bot.engaged) return;
    // A little time for a wish: a bike, the bazooka.
    if (bot.life && t - bot.life.land < 25_000) {
      if (this.rides.go(bot, t)) return;
      if (bot.wantRack && this.toRack(bot)) return;
    }
    if (own.at === 'ground' && near(own) < 70 && (bot.kind !== 'beginner' || near(own) < 15)) return bot.walkTo(own.x, own.z, 0.3);
    if (theirs.at === 'ground' && near(theirs) < 60) return bot.walkTo(theirs.x, theirs.z, 0.3);
    if (own.at === 'carried') {
      if (bot.chasing?.out !== own.out) bot.chasing = { out: own.out, yes: bot.rng() < bot.k.chase };
      if (bot.chasing.yes) {
        const c = m.byName.get(own.by);
        bot.running = true;
        if (c?.pos && (own.seen || near(c.pos) < 45 || bot.seen.get(c)?.known)) return bot.walkTo(c.pos.x, c.pos.z, 0.5);
        const [x, z] = this.stand(their); // cut them off at their own base
        return bot.flowTo(`stand:${this.side(their)}`, x, z);
      }
    }
    if (theirs.at === 'carried') {
      const c = m.byName.get(theirs.by);
      if (c?.pos && near(c.pos) < 40 && bot.rng() < bot.k.escort) return bot.walkTo(c.pos.x + Math.sin(bot.i) * 3, c.pos.z + Math.cos(bot.i) * 3, 2);
    }
    if (bot.lost && bot.life && t - bot.life.t < 45_000) return this.wander(bot, t);
    if (bot.role === 'attack') {
      const [x, z] = this.stand(their);
      return bot.flowTo(`stand:${this.side(their)}`, x, z, 0.4);
    }
    if (bot.role === 'defend') {
      if (!bot.post || t > bot.postUntil) {
        bot.post = this.postOf(bot, my);
        bot.postUntil = t + 15_000 + bot.rng() * 35_000;
      }
      bot.watchTo = this.lookOut(my, bot.way);
      return bot.walkTo(bot.post[0], bot.post[1], 1);
    }
    if (bot.role === 'mid') {
      if (!bot.mid || t > bot.midUntil) {
        bot.mid = this.midOf(bot);
        if (!bot.mid) return this.wander(bot, t);
        bot.midUntil = t + 60_000 + bot.rng() * 30_000;
      }
      const [x, z] = bot.mid;
      const d = Math.hypot(x - bot.pos.x, z - bot.pos.z);
      if (d > 45) {
        const [sx, sz] = this.stand(their);
        return bot.flowTo(`stand:${this.side(their)}`, sx, sz);
      }
      bot.watchTo = { x: this.stand(their)[0], z: this.stand(their)[1] };
      return bot.walkTo(x, z, 1.5);
    }
    this.wander(bot, t);
  }
  /** Where the others come in to `team`'s stand, 40 m before it: each defender keeps an eye on one of the ways (`way`). */
  lookOut(team, way) {
    const g = this.m.ground;
    const mine = this.side(team);
    return ((g.looks ??= {})[`${mine}:${way}`] ??= (() => {
      const [sx, sz] = this.stand(team);
      let at = g.near(...this.stand(other(team)));
      const flow = g.flow(`stand:${mine}`, sx, sz, way);
      while (at && Math.hypot(at[0] - sx, at[1] - sz) > 40) {
        const next = g.down(flow, at[0], at[1], 6)?.at(-1);
        if (!next || (next[0] === at[0] && next[1] === at[1])) break;
        at = next;
      }
      return { x: at?.[0] ?? sx, z: at?.[1] ?? sz };
    })());
  }
  wander(bot, t) {
    if (!bot.spot || t > bot.spotUntil || Math.hypot(bot.spot[0] - bot.pos.x, bot.spot[1] - bot.pos.z) < 3) {
      for (let i = 0; i < 30; i++) {
        const a = bot.rng() * Math.PI * 2, r = 12 + bot.rng() * 45;
        const x = bot.pos.x + Math.sin(a) * r, z = bot.pos.z + Math.cos(a) * r;
        if (this.m.ground.free(x, z)) {
          bot.spot = [x, z];
          break;
        }
      }
      bot.spotUntil = t + 25_000;
    }
    if (bot.spot) bot.walkTo(bot.spot[0], bot.spot[1], 2);
  }
  postOf(bot, team) {
    const list = this.m.ground.posts[this.side(team)];
    // Not where a teammate stands already.
    for (let i = 0; i < 8; i++) {
      const q = list[Math.floor(bot.rng() * list.length)];
      if (this.m.bots.every((b) => b === bot || b.side !== bot.side || !b.post || Math.hypot(b.post[0] - q[0], b.post[1] - q[1]) > 3)) return q;
    }
    return list[Math.floor(bot.rng() * list.length)];
  }
  toRack(bot) {
    const r = this.f.arms?.racks?.[bot.side];
    const at = this.f.baseOf(bot.side).rack;
    if (!r || r.at !== 'rack' || !at || Math.hypot(at[0] - bot.pos.x, at[1] - bot.pos.z) > 35) return (bot.wantRack = false);
    bot.walkTo(at[0], at[1], 0.5);
    return true;
  }
  tick(t) {
    if (t % 1000 < TICK) {
      this.rides.underFire(t);
      for (const b of this.m.bots) {
        if (b.gone) continue;
        if (b.p?.weapons?.has('bazooka') !== (b.w === 'bazooka')) this.launcher(b, t);
        // A sniper rifle from a crate (Attack and defend: nobody starts with one) is what they use as long as they have it.
        if (this.f.assault && b.p?.weapons?.has('sniper') && b.own !== 'sniper') [b.kept, b.own] = [b.own, 'sniper'];
        else if (b.kept && !b.p?.weapons?.has('sniper')) [b.own, b.kept] = [b.kept, null];
      }
      const { tags } = this.f;
      const last = this.tagLine?.at(-1);
      this.tagLine ??= [];
      if (!last || last[1] !== tags.blue || last[2] !== tags.red) this.tagLine.push([(t - this.m.start) / 1000, tags.blue, tags.red]);
    }
  }
  /** The team's bazooka came into, or went out of, a player's hands. */
  launcher(b) {
    b.wantRack = false;
    if (b.p.weapons.has('bazooka')) {
      if (b.role === 'attack' || b.rng() < 0.7) b.w = 'bazooka';
    } else if (b.w === 'bazooka') b.w = b.own === 'bazooka' ? 'rifle' : b.own;
  }
  pointsOf(name) {
    const c = this.f.counts.get(name);
    return c ? c.captures + c.returns + c.stops + c.guards + c.assists : 0;
  }
  /** The furthest either team got the other's flag, 0 to 1 (server/flags.mjs way, server/assault.mjs best). */
  furthest() {
    return Math.max(this.f.way?.blue ?? 0, this.f.way?.red ?? 0);
  }
  result() {
    const s = this.state;
    const seconds = (this.m.clock.now() - this.m.start) / 1000;
    const { blue, red } = this.f.score;
    const code = s.resultCode ?? 'none';
    const winner = s.resultArgs?.team ?? (blue > red ? 'blue' : red > blue ? 'red' : null);
    const by = blue !== red ? this.line : this.tagLine ?? [];
    return {
      score: [blue, red], tags: [this.f.tags.blue, this.f.tags.red], code, winner, ...leads(by, seconds, winner), captures: blue + red, takes: this.runs.length, furthest: this.furthest(), takeWays: this.ways.take, capWays: this.ways.cap, flagEnds: this.ends,
      extra: { walkM: Math.round(this.walk), rides: { ...this.rides.count }, way: [`${Math.round(this.f.way.blue * 100)}/${Math.round(this.f.way.red * 100)}`] }, events: this.events,
    };
  }
  places() {
    return { blue: this.stand('blue'), red: this.stand('red') };
  }
}
const now = (m) => m.clock.now();

/** The team deathmatch from two starts the host picks. */
class TeamsMode {
  constructor(m) {
    this.m = m;
    this.line = [[0, 0, 0]];
  }
  length() {
    return (this.m.cfg.minutes ?? 10) * 60_000;
  }
  most() {
    return this.length() + 5000;
  }
  start() {
    const { game, cfg } = this.m;
    this.m.evening();
    const [blue, red] = cfg.starts ?? ['house', 'bungalow'];
    game.host.helpOff = cfg.beginners === false;
    game.modes.start('teams', 'host', 'house', { part2: this.m.part2, minutes: cfg.minutes ?? undefined, goal: cfg.goal ?? undefined, look: cfg.look, starts: { blue, red } });
    this.s = game.modes.state;
    if (this.s.kind !== 'teams') throw new Error('the game did not start');
    const mid = (list) => [list.reduce((s, q) => s + q.x, 0) / list.length, list.reduce((s, q) => s + q.z, 0) / list.length];
    this.at = { blue: mid(this.s.starts.house.spots), red: mid(this.s.starts.bungalow.spots) };
  }
  sideOf(name) {
    return this.m.game.modes.state.teams[name] === 'house' ? 'blue' : 'red';
  }
  over() {
    const s = this.m.game.modes.state;
    return s.kind !== 'teams' || s.phase === 'done';
  }
  baseSpot(team) {
    return this.at[team];
  }
  ground() {
    const pts = [this.at.blue, this.at.red];
    const far = Math.hypot(pts[0][0] - pts[1][0], pts[0][1] - pts[1][1]);
    const pad = 90;
    const box = [Math.min(pts[0][0], pts[1][0]) - pad, Math.min(pts[0][1], pts[1][1]) - pad, Math.max(pts[0][0], pts[1][0]) + pad, Math.max(pts[0][1], pts[1][1]) + pad];
    this.apart = far;
    return groundOf(this.m, `teams:${this.m.cfg.starts ?? 'house,bungalow'}`, { edge: this.m.game.bikeHits.env.map, box, cell: far > 300 ? 1 : 0.5 });
  }
  ready() {
    for (const team of ['blue', 'red']) for (const way of [0, 1, 2, 3, 4]) this.m.ground.flow(`base:${team}`, ...this.at[team], way);
    const g = this.m.ground;
    const k = g.near(...this.at.blue, 12);
    this.walk = k ? g.flow('base:red', ...this.at.red, 1)[g.index(...k)] : NaN;
  }
  nearGoal() {
    return false;
  }
  think(bot, t) {
    bot.watchTo = null;
    if (bot.engaged) return;
    const their = other(bot.side);
    // Towards who is near: the minimap's arrow names the nearest one with the distance.
    let best = null, bd = Infinity;
    for (const e of this.m.foes(bot)) {
      if (!e.p?.alive || !e.pos || e.gone || e.air) continue;
      const d = Math.hypot(e.pos.x - bot.pos.x, e.pos.z - bot.pos.z);
      if (d < bd) [best, bd] = [e, d];
    }
    if (this.m.mates) { // hardcore rules: no opponent on the map, a shot heard
      const n = this.m.mates.heard(bot, t);
      [best, bd] = n ? [{ pos: n }, Math.hypot(n.x - bot.pos.x, n.z - bot.pos.z)] : [null, Infinity];
    }
    const look = { beginner: 0.25, average: 0.6, good: 0.85 }[bot.kind];
    if (bot.hunt && t < bot.hunt.until) return bot.walkTo(bot.hunt.x, bot.hunt.z, 3);
    if (best && bd < 140 && bot.rng() < look) {
      bot.hunt = { x: best.pos.x, z: best.pos.z, until: t + 4000 + bot.rng() * 4000 };
      const g = this.m.ground.near(best.pos.x, best.pos.z, 8);
      if (g) return bot.walkTo(g[0], g[1], 3);
    }
    if (bot.lost) return FlagMode.prototype.wander.call(this, bot, t);
    if (bot.role === 'defend' && bot.life && t - bot.life.t < 40_000) {
      bot.watchTo = { x: this.at[their][0], z: this.at[their][1] };
      if (!bot.post) FlagMode.prototype.wander.call(this, bot, t), (bot.post = bot.spot);
      if (bot.post) return bot.walkTo(bot.post[0], bot.post[1], 2);
    }
    bot.flowTo(`base:${their}`, ...this.at[their], 4);
  }
  began(bot) {
    bot.post = null;
    bot.hunt = null;
    bot.spot = null;
  }
  tick(t) {
    const { house, bungalow } = this.m.game.modes.state.score ?? {};
    const last = this.line.at(-1);
    if (last[1] !== house || last[2] !== bungalow) this.line.push([(t - this.m.start) / 1000, house, bungalow]);
  }
  result() {
    const s = this.m.game.modes.state;
    const seconds = (this.m.clock.now() - this.m.start) / 1000;
    const { house, bungalow } = s.score;
    const winner = house > bungalow ? 'blue' : bungalow > house ? 'red' : null;
    return { score: [house, bungalow], tags: [house, bungalow], code: s.resultCode ?? 'none', winner, lead: Array.from({ length: Math.ceil(seconds / 60) }, (_, i) => Math.max(0, ...this.line.filter(([t]) => t <= (i + 1) * 60).map(([, a, b]) => Math.max(a, b)))), ...leads(this.line, seconds, winner), extra: { apart: Math.round(this.apart), walkM: Math.round(this.walk) } };
  }
  places() {
    return this.at;
  }
}

const MODES = { compact: FlagMode, meadow: FlagMode, village: FlagMode, assault: assaultMode(FlagMode), teams: TeamsMode, zombies: ZombieMode, rooms: RoomMode };
