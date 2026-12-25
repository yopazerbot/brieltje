// Zombies for the players of tools/dev/match_sim.mjs: a whole group on the server's own Zombies game (server/zombies.mjs),
// starting with the pistol as everyone does, picking up what falls, buying at the stall in the break, helping each other
// up, and walking to the green dots on the map when there is nothing to shoot where they stand.
//
//   node ../tools/dev/match_sim.mjs --mode zombies --place house --players 30 --minutes 20 --seeds 8
//        [--final]  (the duel's final: nobody comes back)   [--wave 10]  (begin at wave 10, as the host can; with --final
//        as the duel does it: a rifle and coins for everyone)
//
// tools/dev/horde_sim.mjs measures the horde alone, with players who stand near their start and hold a rifle; this one
// plays the game round it, so what it says of waiting, coins and helping is worth more, and what it says of one wave
// against another less. Players keep to the ground outside: no roofs, no stairs, no rooms.
//
// What is counted, a second at a time in every wave: whether a player has a zombie in their sight (any side, 45 m), and
// what they do; per wave its length, how long its last three took, who went down and how they came back.
import { Bot, PACE } from './match_bots.mjs';

const VIEW = 45; // m: a zombie further off is a dot between the houses
const BIG = 4;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const yawTo = (dx, dz) => Math.atan2(-dx, -dz);

/** How each kind of player goes about Zombies: m they keep to the group, s before they go looking, and chances. */
const HOW = {
  beginner: { group: 7, roam: 25, bored: 9, flee: 0.45, near: 2.2, loot: 0.45, help: 0.45, shop: 0.5, lay: 0.4, heads: 0.05, wish: ['medkit', 'gun', 'armor', 'nades', 'claymore'] },
  average: { group: 11, roam: 42, bored: 5, flee: 0.8, near: 2.8, loot: 0.7, help: 0.75, shop: 0.85, lay: 0.75, heads: 0.3, wish: ['medkit', 'gun', 'armor', 'claymore', 'turret', 'nades'] },
  good: { group: 16, roam: 60, bored: 2.5, flee: 0.95, near: 3.2, loot: 0.85, help: 0.92, shop: 0.95, lay: 0.95, heads: 0.7, wish: ['gun', 'medkit', 'armor', 'laser', 'turret', 'claymore'] },
};

/** A cobblestone thrown at them: the chance that they see it coming and step aside, s after it left the hand, and the chance that they shoot it first (guesses of ours). */
const STONES = { beginner: [0.35, 0.75, 0.02], average: [0.6, 0.6, 0.06], good: [0.85, 0.45, 0.15] };

/** A zombie as a player aims at it. */
class Target {
  constructor(id) {
    this.id = id;
    this.name = id;
    this.p = { alive: true };
    this.trail = [];
    this.pos = { x: 0, y: 0, z: 0 };
  }
  at(z) {
    this.z = z;
    this.big = z.kind === BIG;
    this.size = this.big ? 1.7 : 1;
    this.p.alive = z.act !== 'down';
    const last = this.trail.at(-1);
    this.pos = { x: z.x, y: z.y ?? 0, z: z.z };
    this.trail.push([z.x, z.y ?? 0, z.z, last ? (z.x - last[0]) / 0.05 : 0, last ? (z.z - last[2]) / 0.05 : 0]);
    if (this.trail.length > 6) this.trail.shift();
  }
  drawn() {
    return this.trail[Math.max(0, this.trail.length - 3)];
  }
}

/** A player in Zombies: the hand and the aim are the team games' (match_bots.mjs), the eyes, feet and head its own. */
export class Survivor extends Bot {
  constructor(...a) {
    super(...a);
    this.how = HOW[this.kind];
    this.w = this.own = 'pistol';
    this.z = { idle: 0, seen: 0, up: 0, shop: 0, downS: 0, row: 0, wait: 0, break: 0, tail: 0, tailIdle: 0, items: 0, spent: 0, buys: {}, laid: 0 };
  }

  look(now) {
    const { eyes, mode } = this.sim;
    const ex = this.pos.x, ey = this.pos.y + 1.6, ez = this.pos.z;
    const near = [];
    for (const e of mode.up) {
      const q = e.drawn();
      const d = Math.hypot(q[0] - ex, q[2] - ez);
      if (d > 60) continue;
      const off = Math.abs(wrap(yawTo(q[0] - ex, q[2] - ez) - this.yaw));
      // Out of the corner of the eye, or heard close by.
      if (off > this.k.fov && d > 4 && e !== this.target) continue;
      near.push([d * (1 + off * 0.5) * (e === this.target ? 0.7 : 1), d, off, e]);
    }
    near.sort((a, b) => a[0] - b[0]);
    let best = null, tries = 0;
    for (const [, d, off, e] of near) {
      if (++tries > 7) break;
      const q = e.drawn();
      if (!eyes.clear(ex, ey, ez, q[0], q[1] + (e.big ? 2 : 1.5), q[2]) && !eyes.clear(ex, ey, ez, q[0], q[1] + 0.9, q[2])) continue;
      let s = this.seen.get(e.id);
      if (!s) this.seen.set(e.id, (s = { t: 0, known: false }));
      s.last = now;
      if (!s.known) {
        s.t += 0.1;
        if (s.t < this.k.notice * (1 + (d / 40) ** 2) * (1 + off)) continue;
        s.known = true;
      }
      if (d > this.gunReach()) continue;
      best = e;
      break;
    }
    if (best && best !== this.target) {
      this.aimAt(best, now);
      this.headed = this.rng() < this.how.heads;
    } else if (!best && this.target && now - (this.seen.get(this.target.id)?.last ?? 0) > 400) {
      this.target = null;
      this.engaged = false;
    }
    if (best) {
      this.contact(now);
      const q = best.drawn(), d = Math.hypot(q[0] - ex, q[2] - ez);
      if (d > 8 && d < 24 && this.rng() < this.k.nade * 0.06 && mode.up.filter((e) => Math.hypot(e.pos.x - q[0], e.pos.z - q[2]) < 3.5).length > 2) this.throwAt(q[0], q[2], now);
    }
  }
  /** m from which this player shoots at a zombie with what is in hand. */
  gunReach() {
    return ({ pistol: 26, rifle: 42, shotgun: 13, sniper: 60, laser: 45 }[this.w] ?? 26) * this.steady;
  }
  hands(w, now, quiet) { // the best they carry, for the distance if they mind
    const has = (g) => this.p.weapons.has(g);
    const d = this.target ? Math.hypot(this.target.pos.x - this.pos.x, this.target.pos.z - this.pos.z) : 20;
    let want = has('laser') ? 'laser' : has('rifle') ? 'rifle' : has('shotgun') && (d < 12 || this.kind !== 'good') ? 'shotgun' : has('sniper') && this.kind !== 'beginner' && d > 20 ? 'sniper' : 'pistol';
    if (this.kind === 'good' && has('shotgun') && d < 6 && !has('laser')) want = 'shotgun';
    if (want === this.w) return;
    this.w = want;
    if (!quiet) this.nextShot = Math.max(this.nextShot ?? 0, now + 450);
  }

  /** The feet: back from one too close, else on to where the head wants, slower while shooting. */
  move(now, dt) {
    if (now < this.idleUntil || (this.helps && now < this.helps.until)) return void (this.v = [0, 0]);
    const { mode, ground: g } = this.sim;
    let close = null, cd = Infinity, px = 0, pz = 0;
    for (const e of mode.up) {
      const dx = this.pos.x - e.pos.x, dz = this.pos.z - e.pos.z, d = Math.hypot(dx, dz) || 0.1;
      if (d < 5) {
        px += dx / d / d;
        pz += dz / d / d;
      }
      const dd = d - (e.big ? 1.6 : 0);
      if (dd < cd) [close, cd] = [e, dd];
    }
    let vx = 0, vz = 0;
    const aside = this.dodge && now >= this.dodge.at && now < this.dodge.until ? this.dodge : null;
    const scared = close && cd < this.how.near && (this.fleeing ?? (this.fleeing = this.rng() < this.how.flee));
    if (!close || cd > this.how.near + 1.5) this.fleeing = undefined;
    if (aside) [vx, vz] = [aside.x * PACE.jog, aside.z * PACE.jog];
    else if (scared) {
      const n = Math.hypot(px, pz) || 1;
      let [ux, uz] = [px / n, pz / n];
      // Into a wall: along it.
      if (!g.passable(this.pos.x + ux * 1.2, this.pos.z + uz * 1.2)) {
        const s = this.aside || 1;
        for (const a of [0.7, -0.7, 1.4, -1.4]) {
          const c = Math.cos(a * s), t = Math.sin(a * s);
          const wx = ux * c - uz * t, wz = ux * t + uz * c;
          if (g.passable(this.pos.x + wx * 1.2, this.pos.z + wz * 1.2)) {
            [ux, uz] = [wx, wz];
            break;
          }
        }
      }
      const pace = this.running || cd < 1.6 ? PACE.sprint : PACE.jog;
      [vx, vz] = [ux * pace, uz * pace];
    } else if (this.goal) {
      if (now >= (this.steerAt ?? 0) || !this.path?.length) {
        this.steerAt = now + 400;
        this.steer(now);
      }
      const shooting = this.engaged && this.target;
      [vx, vz] = this.along(this.path, shooting ? PACE.walk : this.running ? PACE.sprint : PACE.jog, dt);
      if (Math.hypot(this.goal.x - this.pos.x, this.goal.z - this.pos.z) < (this.goal.near ?? 1)) vx = vz = 0;
    }
    if (!this.target) {
      const to = vx || vz ? yawTo(vx, vz) : this.watchTo ? yawTo(this.watchTo.x - this.pos.x, this.watchTo.z - this.pos.z) + Math.sin(now / 1500 + this.i * 2) * 1.2 : this.yaw + Math.sin(now / 1100 + this.i) * 0.05;
      const turn = this.k.turn * 0.7 * dt;
      this.yaw = wrap(this.yaw + Math.max(-turn, Math.min(turn, wrap(to - this.yaw))));
    }
    let nx = this.pos.x + vx * dt, nz = this.pos.z + vz * dt;
    if (!g.passable(nx, nz)) {
      if (g.passable(nx, this.pos.z)) nz = this.pos.z;
      else if (g.passable(this.pos.x, nz)) nx = this.pos.x;
      else [nx, nz] = [this.pos.x, this.pos.z];
    }
    this.v = [(nx - this.pos.x) / dt, (nz - this.pos.z) / dt];
    this.stats.far += Math.hypot(nx - this.pos.x, nz - this.pos.z);
    Object.assign(this.pos, { x: nx, z: nz, y: this.sim.at(nx, nz) });
  }

  think(now) {
    this.hands(null, now, true);
    this.sim.mode.think(this, now);
  }
}

export class ZombieMode {
  constructor(m) {
    this.m = m;
    this.Player = Survivor;
    this.targets = new Map();
    this.up = [];
    this.waves = [];
    this.w = null;
    this.reasons = { helped: 0, wave: 0 };
    this.cause = new Map(); // name -> what hurt them last: 'swipe' or 'stoneHit'
    this.pops = []; // shots at a stone, each at its time
    this.asked = new Map();
  }
  length() {
    return (this.m.cfg.minutes ?? 20) * 60_000;
  }
  most() {
    return this.length();
  }
  start() {
    const { game, cfg } = this.m;
    game.modes.start('zombies', 'host', cfg.place ?? 'house', { look: cfg.look, part2: this.m.part2 });
    if (game.modes.state.kind !== 'zombies') throw new Error('the game did not start');
    this.z = game.modes.state.z;
    if (cfg.final) this.z.duel = { final: true, over: () => (this.done = true), downed: () => {} };
    if (cfg.wave > 1 && cfg.final) { // as the duel lets a final begin later (server/duel.mjs): the break before it, a rifle and coins for everyone
      this.z.from = { wave: cfg.wave, coins: this.m.headStart(cfg.wave, game.players.size) };
      this.z.horde.start(this.m.clock.now(), cfg.wave);
      for (const [name, p] of game.players) this.z.equip(name, p);
    } else if (cfg.wave > 1) this.z.selectWave(cfg.wave, 'host', this.m.clock.now());
    const pts = this.m.bots.map((b) => b.p.state);
    this.home = [pts.reduce((s, p) => s + p.x, 0) / pts.length, pts.reduce((s, p) => s + p.z, 0) / pts.length];
    this.watch();
  }
  /** What the horde does, as its events say it, and who is helped up or goes down (each run of a room: match_rooms.mjs). */
  watch() {
    const tick = this.z.horde.tick.bind(this.z.horde);
    this.z.horde.tick = (now, dt, roster) => {
      const events = tick(now, dt, roster);
      for (const e of events) this.event(e, now);
      return events;
    };
    const up = this.z.up.bind(this.z);
    this.z.up = (name, q, by, now) => {
      up(name, q, by, now);
      this.reasons.helped++;
      if (this.w) this.w.helped++;
    };
    const downed = this.z.downed.bind(this.z);
    this.z.downed = (name) => {
      downed(name);
      if (this.w) this.w.downs++;
      if (this.w && this.cause.get(name) === 'stoneHit') this.w.stones.downs++;
    };
    const pop = this.z.horde.pop.bind(this.z.horde);
    this.z.horde.pop = (...a) => {
      const s = pop(...a);
      if (s && this.w) this.w.stones.shot++;
      return s;
    };
  }
  sideOf() {
    return 'blue';
  }
  over() {
    return this.done || this.m.game.modes.state.kind !== 'zombies' || this.m.game.modes.state.phase === 'done';
  }
  baseSpot() {
    return this.home;
  }
  ground() {
    const { edge } = this.z;
    const box = [edge.minX - 1, edge.minZ - 1, edge.maxX + 1, edge.maxZ + 1];
    return this.m.groundOf(`zombies:${this.z.arena.id}`, { edge, box, cell: 0.5 });
  }
  ready() {
    const at = this.z.stallAt;
    this.stall = at ? this.m.ground.near(at.x, at.z, 4) : null;
  }
  event(e, now) {
    const t = (now - this.m.start) / 1000;
    if (e.type === 'wave') {
      this.w = { firstSeen: null, wave: e.wave, count: e.count, sort: e.sort, at: t, idle: 0, person: 0, downs: 0, helped: 0, up: [], tail: null, s: null, hurt: 0, stones: { thrown: 0, hit: 0, shot: 0, downs: 0 }, kinds: { beginner: [0, 0], average: [0, 0], good: [0, 0] } };
      this.waves.push(this.w);
    } else if (e.type === 'cleared' && this.w) {
      this.w.s = t - this.w.at;
      this.w.tailS = this.w.tail === null ? 0 : t - this.w.tail;
      this.w = null;
    } else if (e.type === 'swipe' || e.type === 'stoneHit') {
      this.cause.set(e.name, e.type);
      if (this.w && e.type === 'swipe') this.w.hurt++;
      else if (this.w) this.w.stones.hit++;
    } else if (e.type === 'stone') {
      if (this.w) this.w.stones.thrown++;
      this.coming(this.m.byName.get(e.name), e, now);
    }
    else if (e.type === 'over' && this.w) this.w.s = t - this.w.at;
  }
  /** Stone `s` is on its way to `bot`: aside, a shot at it, or not seen in time (less often from behind). */
  coming(bot, s, now) {
    if (!bot) return;
    const [aside, after, shoot] = STONES[bot.kind];
    const dx = bot.pos.x - s.x, dz = bot.pos.z - s.z, d = Math.hypot(dx, dz) || 1;
    const seen = Math.abs(wrap(yawTo(-dx, -dz) - bot.yaw)) < bot.k.fov ? 1 : 0.4;
    const r = bot.rng();
    if (r < shoot * seen) this.pops.push({ at: now + 550, bot, n: s.n });
    else if (r < (shoot + aside) * seen) {
      const side = [1, -1].find((k) => this.m.ground.passable(bot.pos.x - (dz / d) * k * 1.2, bot.pos.z + (dx / d) * k * 1.2)) ?? 0;
      const at = now + after * 1000 * (0.8 + 0.5 * bot.rng());
      bot.dodge = { at, until: at + 450, x: (-dz / d) * side, z: (dx / d) * side };
    }
  }
  /** After the server's tick, before the players': the zombies where they are drawn. */
  early() {
    const alive = new Set();
    this.up = [];
    for (const z of this.z.horde.zombies.values()) {
      let t = this.targets.get(z.id);
      if (!t) this.targets.set(z.id, (t = new Target(z.id)));
      t.at(z);
      alive.add(z.id);
      if (t.p.alive) this.up.push(t);
    }
    for (const id of this.targets.keys()) if (!alive.has(id)) {
      this.targets.get(id).p.alive = false;
      this.targets.delete(id);
    }
  }
  foes() {
    return this.up;
  }
  claim(bot, target, body, head) {
    bot.send({ t: 'zhit', w: bot.w, hits: [[target.id, body, head]] });
  }
  began(bot, t) {
    const a = bot.rng() * Math.PI * 2, r = 2 + bot.rng() * (bot.how.group - 2);
    bot.post = this.m.ground.near(this.home[0] + Math.sin(a) * r, this.home[1] + Math.cos(a) * r, 8) ?? this.home;
    bot.quietSince = t;
    bot.helps = null;
    bot.hands(null, t, true);
  }
  nearGoal() {
    return false;
  }

  think(bot, t) {
    const { z } = this;
    const at = (x, y) => Math.hypot(x - bot.pos.x, y - bot.pos.z);
    bot.goal = null;
    if (bot.engaged) bot.quietSince = t;
    const danger = this.up.some((e) => at(e.pos.x, e.pos.z) < 3.5);
    // Helping someone up: hold on until it is done, unless a zombie comes.
    if (bot.helps) {
      if (t < bot.helps.until && !danger) return;
      if (danger) bot.send({ t: 'revive', on: false });
      bot.helps = null;
    }
    if (z.down.size && !danger && !z.duel?.final) {
      for (const name of z.down) {
        const f = z.fell.get(name);
        if (!f || name === bot.name || at(f.x, f.z) > 26) continue;
        const key = `${bot.name}|${name}|${this.waves.length}`;
        if (!this.asked.has(key)) this.asked.set(key, bot.rng() < bot.how.help);
        if (!this.asked.get(key) || [...z.helping].some(([h, q]) => q.target === name && h !== bot.name)) continue;
        if (at(f.x, f.z) < 1.5) {
          bot.state(t);
          bot.send({ t: 'revive', name, on: true });
          if (z.helping.get(bot.name)) bot.helps = { until: t + 3300 };
          return;
        }
        const g = this.m.ground.near(f.x, f.z, 1.4) ?? [f.x, f.z];
        return bot.walkTo(g[0], g[1], 0.5);
      }
    }
    // What lies near.
    if (!bot.engaged || bot.kind !== 'beginner') {
      for (const it of z.loot.items.values()) {
        const d = at(it.x, it.z);
        if (d > 16) continue;
        const key = `${bot.name}|i${it.id}`;
        if (!this.asked.has(key)) this.asked.set(key, bot.rng() < bot.how.loot);
        if (!this.asked.get(key)) continue;
        if (d < 1.15) {
          bot.state(t);
          bot.send({ t: 'zitem', id: it.id });
          this.asked.set(key, false); // of no use to them: leave it
          if (!z.loot.items.has(it.id)) bot.z.items++;
          continue;
        }
        return bot.walkTo(it.x, it.z, 0.3);
      }
    }
    this.lay(bot, t);
    const brk = z.horde.phase === 'break';
    if (brk && this.shop(bot, t)) return;
    if (bot.engaged) return;
    // Nothing to shoot: to the nearest dot on the map, as far from the group as this player goes.
    const bored = (t - bot.quietSince) / 1000 > bot.how.bored * (0.7 + 0.6 * bot.steady - 0.3);
    if (!brk && bored) {
      let best = null, bd = Infinity;
      for (const e of this.up) {
        const d = at(e.pos.x, e.pos.z);
        if (d < bd && Math.hypot(e.pos.x - this.home[0], e.pos.z - this.home[1]) < bot.how.roam) [best, bd] = [e, d];
      }
      if (best) {
        const g = this.m.ground.near(best.pos.x, best.pos.z, 5);
        if (g) return bot.walkTo(g[0], g[1], 8);
      }
    }
    if (at(...bot.post) > 6 || brk) bot.walkTo(bot.post[0], bot.post[1], 1.5);
    const e = this.up[Math.floor(bot.rng() * this.up.length)];
    if (e && !bot.watchTo) bot.watchTo = e.pos;
    else if (bot.rng() < 0.2) bot.watchTo = e?.pos ?? null;
  }

  /** In the break: to the stall with a wish that the coins allow. */
  shop(bot, t) {
    const { z } = this;
    if (!this.stall || !z.stallAt) return false;
    if (bot.shopWave !== z.horde.wave) {
      bot.shopWave = z.horde.wave;
      bot.shops = bot.rng() < bot.how.shop ? 2 : 0;
      bot.shopAt = t + bot.rng() * 3000;
    }
    if (!bot.shops || t < bot.shopAt) return false;
    const coins = z.stall.of(bot.name);
    const kit = z.loot.kit(bot.name);
    const wants = bot.how.wish.filter((k) => (k === 'medkit' ? bot.p.hp <= 60 : k === 'gun' ? !['rifle', 'shotgun', 'sniper', 'laser'].some((w) => bot.p.weapons.has(w)) || (!bot.p.weapons.has('rifle') && !bot.p.weapons.has('laser')) : k === 'laser' ? !bot.p.weapons.has('laser') : k === 'armor' ? kit.armor < 25 : k === 'claymore' ? kit.claymores < 2 : k === 'turret' ? !kit.turrets : kit.nades < 3));
    const { priceOf, STALL } = this.m.stall;
    const had = z.stall.view(bot.name).n;
    const k = wants.find((q) => priceOf(q, had[STALL.items.findIndex(([i]) => i === q)]) <= coins);
    if (!k) return false;
    const { x, z: sz } = z.stallAt;
    if (Math.hypot(x - bot.pos.x, sz - bot.pos.z) < 3.2) {
      if (t < (bot.buyAt ?? 0)) return true;
      bot.buyAt = t + 700 + bot.rng() * 900;
      bot.state(t);
      bot.send({ t: 'zbuy', k });
      const left = z.stall.of(bot.name);
      if (left < coins) {
        bot.z.spent += coins - left;
        bot.z.buys[k] = (bot.z.buys[k] ?? 0) + 1;
      }
      bot.shops--;
      return true;
    }
    bot.walkTo(this.stall[0], this.stall[1], 0.5);
    return true;
  }
  /** What they carry to put down: in front of them, towards where the zombies are. */
  lay(bot, t) {
    const kit = this.z.loot.kits.get(bot.name);
    if (!kit || !(kit.claymores || kit.stakes || kit.turrets) || t < (bot.layAt ?? 0) || bot.engaged) return;
    bot.layAt = t + 1500 + bot.rng() * 2500;
    if (bot.rng() > bot.how.lay) return;
    let best = null, bd = 40;
    for (const e of this.up) {
      const d = Math.hypot(e.pos.x - bot.pos.x, e.pos.z - bot.pos.z);
      if (d < bd) [best, bd] = [e, d];
    }
    if (!best) return;
    const dx = (best.pos.x - bot.pos.x) / bd, dz = (best.pos.z - bot.pos.z) / bd;
    const kind = kit.turrets ? 'turret' : kit.claymores ? 'claymore' : 'stakes';
    const x = bot.pos.x + dx * 1.6, zz = bot.pos.z + dz * 1.6;
    bot.state(t);
    bot.send({ t: kind, x, y: this.m.at(x, zz), z: zz, yaw: yawTo(dx, dz) });
    bot.z.laid++;
  }

  tick(t) {
    for (const s of this.pops.filter((q) => t >= q.at)) {
      this.pops.splice(this.pops.indexOf(s), 1);
      s.bot.state(t);
      if (s.bot.p?.alive) s.bot.send({ t: 'zpop', n: s.n, w: s.bot.w });
    }
    if (t % 1000 >= 50) return;
    const { z, m } = this;
    const wave = z.horde.phase === 'wave';
    if (wave && this.w) {
      this.w.up.push(this.up.length);
      if (this.w.tail === null && z.horde.left <= 3) this.w.tail = (t - m.start) / 1000;
    }
    for (const b of m.bots) {
      if (b.gone || !b.p) continue;
      if (!b.p.alive) {
        b.z.downS++;
        b.z.wait = Math.max(b.z.wait, ++b.z.row); // the longest they lay there watching, in one go
        b.z.firstDown ??= (t - m.start) / 1000;
        continue;
      }
      b.z.row = 0;
      if (!wave) {
        b.z.break++;
        continue;
      }
      b.z.up++;
      const ex = b.pos.x, ey = b.pos.y + 1.6, ez = b.pos.z;
      const sees = this.up.some((e) => Math.hypot(e.pos.x - ex, e.pos.z - ez) < VIEW && m.eyes.clear(ex, ey, ez, e.pos.x, e.pos.y + (e.big ? 2 : 1.5), e.pos.z));
      if (sees && this.w) (this.w.saw ??= new Map()).has(b.name) || this.w.saw.set(b.name, (t - m.start) / 1000 - this.w.at);
      if (sees) b.z.seen++;
      else b.z.idle++;
      if (this.w) {
        this.w.person++;
        if (!sees) this.w.idle++;
        const k = this.w.kinds[b.kind];
        k[0]++;
        if (!sees) k[1]++;
        if (this.w.tail !== null) {
          b.z.tail++;
          if (!sees) b.z.tailIdle++;
        }
      }
    }
  }
  pointsOf(name) {
    return this.z.helps[name] ?? 0;
  }
  result() {
    const { z, m } = this;
    const beaten = m.bots.map((b) => z.horde.beaten[b.name] ?? 0);
    m.bots.forEach((b, i) => (b.stats.tags = beaten[i]));
    return {
      score: [z.horde.wave, 0], tags: [beaten.reduce((s, v) => s + v, 0), 0], code: this.over() ? 'caught' : 'time', winner: null, leadChanges: 0, decided: null,
      zombies: {
        wave: z.horde.wave, caught: this.over(), s: (m.clock.now() - m.start) / 1000, waves: this.waves.map((w) => ({ ...w, saw: [...(w.saw?.values() ?? [])], up: w.up.length ? w.up.reduce((s, v) => s + v, 0) / w.up.length : 0 })), helped: this.reasons.helped,
        players: m.bots.map((b) => ({ kind: b.kind, beaten: z.horde.beaten[b.name] ?? 0, downs: z.downs[b.name] ?? 0, helps: z.helps[b.name] ?? 0, coins: z.stall.of(b.name), guns: [...(b.p?.weapons ?? [])], shots: b.stats.shots, hits: b.stats.hits, firstDown: null, ...b.z })),
      },
    };
  }
  places() {
    return { blue: this.home, red: this.home };
  }
}
