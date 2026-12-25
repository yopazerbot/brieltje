// Attack and defend for the players of tools/dev/match_sim.mjs (the server's own server/assault.mjs keeps the rules): two
// rounds, the church and then the Sparrenhof, the teams' roles swapped between them.
//
// - Attackers come out of their camp: the first who thinks of it drives the spawn truck to about 130 m from the flag and
//   leaves it there (then the others come back beside it), some take a car or the helicopter, the rest run the road; most
//   go for the flag, some cover from closer by. Who has the flag goes home to the camp, by car when one stands close.
// - Defenders: half of them round the flag, the others further out on the ways to it. A flag on the ground is brought home,
//   a carrier is chased.
// - Both use their crates on the way out: a vest, a heavy weapon, and the defenders' claymores and turret.
// What is counted on top of Steal the flag's numbers: each round's outcome, and the two roles apart.

const other = (t) => (t === 'blue' ? 'red' : 'blue');

/** The way each kind of player uses what the camp and the base offer (chances a life). */
const HOW = {
  beginner: { truck: 0.15, stop: [60, 260], vest: 0.2, heavy: 0.08, trap: 0.08 },
  average: { truck: 0.5, stop: [122, 200], vest: 0.45, heavy: 0.15, trap: 0.2 },
  good: { truck: 0.8, stop: [122, 150], vest: 0.7, heavy: 0.25, trap: 0.3 },
};

export const assaultMode = (FlagMode) => class AssaultMode extends FlagMode {
  constructor(m) {
    super(m);
    this.defend = m.cfg.defend ?? (m.seed % 2 ? 'blue' : 'red'); // who defends the church
    this.stood = []; // [round, m from the flag, s since the round's start] each time the spawn truck became a start place
    this.back = { truck: 0, camp: 0 };
    this.first = []; // each round: s until an attacker first stood within 30 m of the flag
  }
  get place() {
    return 'assault';
  }
  length() {
    return 2 * (this.m.cfg.minutes ?? 10) * 60_000 + 20_000;
  }
  most() {
    return this.length() + 20_000;
  }
  /** The ways and posts of a field belong to its two roles, whichever team has them. */
  side(team) {
    return team === this.f.defender() ? 'def' : 'att';
  }
  attacks(bot) {
    return bot.side !== this.f.defender();
  }
  start() {
    super.start();
    const { f } = this;
    // The break puts everyone on the other field at once: its ground under them in the same tick.
    const turn = f.breakTime.bind(f);
    f.breakTime = (now, modes) => {
      turn(now, modes);
      this.m.ground = this.ground();
      this.m.coarse = this.m.ground.cell >= 1;
      this.ready();
      this.near = null;
      for (const b of this.m.bots) Object.assign(b, { path: null, goal: null, post: null, mid: null, spot: null, seat: null, ride: null, flight: null, role: null, wantTruck: false, list: [] });
    };
  }
  ready() {
    super.ready();
    const g = this.m.ground;
    const list = g.mids ?? [];
    // `s`: the share of the way still to go to the flag. The defenders' outposts on its last two fifths, the attackers'
    // covering places a little further back.
    g.outposts ??= list.filter((q) => q[2] > 0.06 && q[2] < 0.34);
    g.covers ??= list.filter((q) => q[2] > 0.12 && q[2] < 0.42);
  }
  /** Free ground on the ways between the two, from close to the flag to halfway. */
  midShare() {
    return [0.05, 0.55];
  }
  midOf(bot) {
    const g = this.m.ground;
    const list = this.attacks(bot) ? g.covers : g.outposts;
    return list[Math.floor(bot.rng() * list.length)] ?? null;
  }
  /** What a player does in this life: attackers mostly go for it, defenders hold the flag or a place further out. */
  roleOf(bot) {
    const u = bot.rng();
    if (this.attacks(bot)) return u < 0.78 ? 'attack' : u < 0.95 ? 'mid' : 'roam';
    return u < (this.m.guards ?? 0.5) ? 'defend' : u < 0.93 || bot.kind !== 'beginner' ? 'mid' : 'roam';
  }

  began(bot, t) {
    super.began(bot, t);
    const how = HOW[bot.kind];
    const att = this.attacks(bot);
    const { f } = this;
    if (bot.life) Object.assign(bot.life, { att, round: f.phase === 'break' ? 2 : f.round, wave: f.phase });
    if (!att) bot.wantHeli = bot.wantCar = bot.wantBike = false;
    const a = f.field.assault;
    const crates = att ? a.camp.crates : a.crates;
    const by = (kind) => crates.findIndex((c) => c.kind === kind);
    const close = crates.some((c) => Math.hypot(c.at[0] - bot.pos.x, c.at[1] - bot.pos.z) < 40);
    if (att && f.phase !== 'break') this.back[close ? 'camp' : 'truck']++;
    bot.list = [];
    if (close) {
      const want = [];
      if (bot.rng() < how.vest) want.push('med');
      if (bot.rng() < how.heavy) want.push(bot.rng() < 0.6 ? 'bazooka' : 'sniper');
      if (!att && bot.rng() < how.trap) want.push(bot.rng() < 0.65 ? 'claymore' : 'turret');
      bot.list = want.map((kind) => ({ kind, i: by(kind) })).filter((q) => q.i >= 0).map(({ kind, i }) => ({ kind, id: `${att ? 'c' : 'd'}${i}`, at: crates[i].at }));
    }
    bot.wantTruck = false;
    if (att && close && !this.m.bots.some((b) => b !== bot && !b.gone && b.side === bot.side && b.wantTruck) && !f.truckSpawn(t) && bot.rng() < how.truck) {
      bot.wantTruck = true;
      const less = this.truckLeast ? 120 - this.truckLeast : 0; // a what-if: the truck may stand closer (match_whatif.mjs)
      bot.stopAt = how.stop[0] - less + bot.rng() * (how.stop[1] - how.stop[0]);
      bot.wantHeli = bot.wantCar = false;
    }
  }

  think(bot, t) {
    const { f, m } = this;
    if (f.phase === 'break') {
      if (bot.seat) this.rides.off(bot);
      return void Object.assign(bot, { goal: null, path: null });
    }
    if (!bot.seat && !bot.engaged && !m.carries(bot) && bot.life) {
      const fresh = t - bot.life.land < 40_000;
      if (fresh && bot.list?.length && this.shop(bot)) return;
      if (bot.trap && this.lay(bot)) return;
      if (fresh && bot.wantTruck && this.rides.toCar(bot, t, f.field.assault.truck)) return;
    }
    super.think(bot, t);
  }

  /** On to the next crate on the list; what it gives is the server's. */
  shop(bot) {
    const c = bot.list[0];
    if (Math.hypot(c.at[0] - bot.pos.x, c.at[1] - bot.pos.z) < 1.9) {
      bot.list.shift();
      bot.state(this.m.clock.now());
      bot.send({ t: 'asup', id: c.id });
      const kit = this.f.supply.loot?.kit(bot.name);
      if (c.kind === 'claymore' && kit?.claymores) bot.trap = { kind: 'claymore', n: kit.claymores };
      if (c.kind === 'turret' && kit?.turrets) bot.trap = { kind: 'turret', n: 1 };
      return bot.list.length > 0;
    }
    bot.walkTo(c.at[0], c.at[1], 0.6);
    return true;
  }
  /** A trap put down on the attackers' way in, 8 to 25 m before the flag, looking up that way. */
  lay(bot) {
    const g = this.m.ground;
    const [sx, sz] = this.stand(bot.side);
    if (!bot.trap.at) {
      const path = g.down(g.flow('stand:att', ...this.stand(other(bot.side)), 1), sx, sz, 60) ?? [];
      const at = path[Math.min(path.length - 1, Math.round((8 + bot.rng() * 17) / g.cell))];
      const on = path[Math.min(path.length - 1, Math.round(30 / g.cell))];
      if (!at || !on) return (bot.trap = null) !== null;
      bot.trap.at = at;
      bot.trap.yaw = Math.atan2(-(on[0] - at[0]), -(on[1] - at[1]));
    }
    const [x, z] = bot.trap.at;
    if (Math.hypot(x - bot.pos.x, z - bot.pos.z) > 1.3) {
      bot.walkTo(x, z, 0.5);
      return true;
    }
    bot.state(this.m.clock.now());
    bot.send({ t: bot.trap.kind, x, y: this.m.at(x, z), z, yaw: bot.trap.yaw });
    this.laid = (this.laid ?? 0) + 1;
    if (--bot.trap.n <= 0) bot.trap = null;
    else bot.trap = { kind: bot.trap.kind, n: bot.trap.n };
    return false;
  }

  tick(t) {
    super.tick(t);
    const { f } = this;
    if (f.phase === 'break') return;
    if (t % 1000 < 50) {
      const [sx, sz] = this.stand(f.defender());
      if (!this.first[f.round - 1] && this.m.bots.some((b) => !b.gone && b.p?.alive && b.pos && !b.air && this.attacks(b) && Math.hypot(b.pos.x - sx, b.pos.z - sz) < 30)) this.first[f.round - 1] = (t - f.roundStart) / 1000;
      const c = f.truckSpawn(t);
      if (c && this.truckOn !== `${f.round}:${Math.round(c.x)}`) {
        this.truckOn = `${f.round}:${Math.round(c.x)}`;
        this.stood.push([f.round, Math.round(Math.hypot(c.x - sx, c.z - sz)), Math.round((t - f.roundStart) / 1000)]);
      }
    }
  }

  result() {
    const r = super.result();
    const { f, m } = this;
    const roles = { att: null, def: null };
    for (const role of ['att', 'def']) {
      const lives = m.bots.flatMap((b) => b.stats.lives.filter((l) => l.att === (role === 'att')).map((l) => ({ ...l, kind: b.kind, name: b.name })));
      const sum = (k) => lives.reduce((s, l) => s + (l[k] ?? 0), 0);
      const all = sum('fight') + sum('flag') + sum('walk') + sum('wait');
      const firsts = lives.filter((l) => l.first !== null).map((l) => (l.first - l.t) / 1000).sort((a, b) => a - b);
      roles[role] = { lives: lives.length, fight: sum('fight') / all, flag: sum('flag') / all, walk: sum('walk') / all, wait: sum('wait') / all, first: firsts[Math.floor(firsts.length / 2)] ?? null, first90: firsts[Math.floor(firsts.length * 0.9)] ?? null };
    }
    const attTags = m.kills.filter((k) => k.att).length;
    return {
      ...r,
      rounds: f.results.map((q, i) => ({ ...q, by: undefined, first: this.first[i] ?? null })), roles,
      extra: { back: { ...this.back }, stood: this.stood.map((q) => q.join('/')), laid: this.laid ?? 0, attTags, defTags: m.kills.length - attTags, guns: undefined, rides: { ...this.rides.count } },
    };
  }
  killed(a) {
    this.m.kills.at(-1).att = this.attacks(a);
  }
};
