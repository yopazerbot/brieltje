// The players of tools/dev/match_sim.mjs: people of three kinds who play the team games and Zombies on the server's own
// Game (tools/dev/match_world.mjs), each with their own seeded dice.
//
// - A beginner jogs along the road (many don't know the run key), holds the rifle the game hands them at the start, needs
//   most of a second to notice and to aim, stands still to shoot, walks into the open and sometimes the wrong way.
// - An average player runs, uses the rifle, steps aside while shooting, sometimes takes cover to mend.
// - A good player knows every way, picks the gun for the distance, aims at the chest and the head, keeps moving, breaks
//   off a lost fight, and minds the flag.
//
// How they shoot: an eye sees someone when the sight lines are free (hedges hide), in their view, after a time that grows
// with the distance and how far aside it is; then a reaction, a turn of the hand (Fitts' law: the smaller and further the
// target, the longer), and shots whose aim wanders round the target (a wandering error, more on a moving target, the
// gun's own spread on top). What the aim meets on the body as drawn (an eighth of a second behind, as on a page) is
// claimed as a page claims it, and the server weighs it. The numbers aim at what shooters publish of their players: about
// 15 to 20 shots in a hundred meet for an average player, under 10 for a beginner, about 30 for a good one.
import { dice } from './match_world.mjs';

export const KINDS = {
  beginner: {
    notice: 0.55, react: 0.6, fitts: [0.32, 0.22], sigma: 0.05, lag: 0.2, settle: 1.1, turn: 3.2, fov: 0.75, run: 0.3, strafe: 0.15, stand: 0.75, cover: 0.08, turnTo: 0.45,
    guns: [['rifle', 0.85], ['shotgun', 0.1], ['sniper', 0.05]], reach: { pistol: 38, rifle: 55, shotgun: 22, sniper: 80 }, wild: 0.3, scope: 0.75, click: 0.34, burst: [5, 14], pause: [0.35, 0.9], nade: 0.02, bike: 0.15, heli: 0.05, car: 0.35, jumps: 0.25, rideHome: 0.25, upAt: 0.35, onHeli: 0.12, ways: [0, 0, 0, 1], lost: 0.25, chase: 0.2, escort: 0.1, rack: 0.03, push: 0.35, steer: 25,
    roles: [['attack', 0.55], ['defend', 0.2], ['mid', 0.1], ['roam', 0.15]], help: 0.35, shop: 0.4,
  },
  average: {
    notice: 0.3, react: 0.34, fitts: [0.2, 0.14], sigma: 0.026, lag: 0.11, settle: 0.7, turn: 6, fov: 0.8, run: 0.75, strafe: 0.55, stand: 0.25, cover: 0.35, turnTo: 0.7,
    guns: [['rifle', 0.68], ['pistol', 0.08], ['shotgun', 0.1], ['sniper', 0.14]], reach: { pistol: 32, rifle: 62, shotgun: 15, sniper: 110 }, wild: 0.2, scope: 0.62, click: 0.24, burst: [4, 9], pause: [0.2, 0.5], nade: 0.1, bike: 0.3, heli: 0.12, car: 0.6, jumps: 0.55, rideHome: 0.55, upAt: 0.5, onHeli: 0.3, ways: [0, 1, 2, 3], lost: 0.06, chase: 0.5, escort: 0.4, rack: 0.08, push: 0.45, steer: 55,
    roles: [['attack', 0.55], ['defend', 0.22], ['mid', 0.2], ['roam', 0.03]], help: 0.7, shop: 0.8,
  },
  good: {
    notice: 0.17, react: 0.21, fitts: [0.12, 0.095], sigma: 0.0165, lag: 0.065, settle: 0.45, turn: 11, fov: 0.85, run: 0.97, strafe: 0.85, stand: 0.05, cover: 0.65, turnTo: 0.92,
    guns: [['rifle', 0.74], ['sniper', 0.2], ['shotgun', 0.06]], reach: { pistol: 35, rifle: 70, shotgun: 11, sniper: 120 }, wild: 0.05, scope: 0.62, click: 0.18, burst: [4, 8], pause: [0.15, 0.32], nade: 0.25, bike: 0.35, heli: 0.25, car: 0.75, jumps: 0.85, rideHome: 0.85, upAt: 0.7, onHeli: 0.55, ways: [1, 2, 3, 4], lost: 0, chase: 0.75, escort: 0.55, rack: 0.2, push: 0.5, steer: 85,
    roles: [['attack', 0.55], ['defend', 0.18], ['mid', 0.27]], help: 0.9, shop: 1,
  },
};

/** m/s on foot, as src/player.ts: walking 1.4, the keys' own jog, the sprint. */
export const PACE = { walk: 1.4, jog: 2.45, sprint: 3.5 };
/** A player's eyes, head, chest and hips over their feet (m), as server/hitCheck.mjs. */
const EYE = 1.6, HEAD = 1.66, CHEST = 1.25;
/** Ticks the others are drawn behind (50 ms each): about an eighth of a second on a LAN. */
const BEHIND = 2;
/** m a player looks for opponents. */
const LOOK_FAR = 120;
/** ms after which a fight counts as over. */
const QUIET = 3000;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const yawTo = (dx, dz) => Math.atan2(-dx, -dz);
const r2 = (v) => Math.round(v * 100) / 100;
const r3 = (v) => Math.round(v * 1000) / 1000;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export class Bot {
  constructor(sim, name, kind, seed) {
    this.sim = sim;
    this.name = name;
    this.kind = kind;
    this.k = sim.cfg.aim && sim.cfg.aim !== 1 ? { ...KINDS[kind], sigma: KINDS[kind].sigma * sim.cfg.aim, notice: KINDS[kind].notice * sim.cfg.aim } : KINDS[kind];
    this.rng = dice(seed);
    this.i = sim.bots.length;
    this.pos = null;
    this.yaw = 0;
    this.pitch = 0;
    this.v = [0, 0];
    this.trail = []; // the last ticks' places: [x, y, z, vx, vz, crouch]
    this.w = this.pick(this.k.guns);
    this.own = this.w; // the gun they like
    this.seen = new Map();
    this.target = null;
    this.path = null;
    this.role = null;
    this.err = [0, 0];
    this.nades = [0, 0];
    this.booms = [];
    this.stats = { shots: 0, hits: 0, tags: 0, tagged: 0, assists: 0, helped: 0, alive: 0, fight: 0, flag: 0, walk: 0, wait: 0, down: 0, contacts: [], lives: [], bike: 0, heli: 0, car: 0, far: 0, air: 0 };
    /** This one's own distance for opening fire (a factor), and whether they are in a fight now. */
    this.steady = 0.8 + 0.4 * this.rng();
    this.engaged = false;
    this.air = null;
    this.life = null;
    this.quietFrom = 0;
    this.lastContact = -1e9;
    this.hurtAt = -1e9;
  }

  /** Which way they like this time: one of their kind's, or on a field with room beside the street the one behind the houses. */
  takeWay() {
    const list = this.sim.mode.wide ? [...this.k.ways, ...(this.kind === 'beginner' ? [5] : [5, 5])] : this.k.ways;
    this.way = list[Math.floor(this.rng() * list.length)];
  }

  // ---- dice
  pick(list) {
    let u = this.rng() * list.reduce((s, [, p]) => s + p, 0);
    for (const [v, p] of list) if ((u -= p) <= 0) return v;
    return list[list.length - 1][0];
  }
  between([a, b]) {
    return a + (b - a) * this.rng();
  }
  gauss() {
    return Math.sqrt(-2 * Math.log(1 - this.rng())) * Math.cos(2 * Math.PI * this.rng());
  }

  // ---- the page's side of the wire
  connect() {
    const bot = this;
    const on = new Map();
    this.ws = {
      name: this.name, readyState: 1, OPEN: 1, bufferedAmount: 0,
      send(data) { bot.sim.told(bot, data); },
      on(ev, fn) { on.set(ev, fn); return this; },
      ping() {},
      close() { bot.leave(); },
      terminate() { bot.leave(); },
    };
    this.on = on;
    this.sim.game.join(this.ws, { username: this.name, role: 'guest', key: `k-${this.name}` }, { headers: {}, socket: {}, url: '/ws?v=2&sight=1' });
    this.p = this.sim.game.players.get(this.name);
    this.here();
  }
  leave() {
    if (this.ws?.readyState !== 1) return;
    this.ws.readyState = 3;
    this.on.get('close')?.(1000);
    this.gone = true;
    this.sim.foeLists = null;
  }
  send(m) {
    if (this.ws?.readyState === 1) this.on.get('message')?.(JSON.stringify(m));
  }
  /** Where the server has us, taken over (a start, a respawn, a move by the server). */
  here() {
    const s = this.p.state;
    this.pos = { x: s.x, y: s.y, z: s.z };
    this.yaw = s.yaw || this.yaw;
    this.warp = this.p.warp;
    this.trail = [];
    this.v = [0, 0];
  }
  state(now, more = null) {
    const p = this.pos;
    this.send({
      t: 'state', x: r2(p.x), y: r2(p.y), z: r2(p.z), yaw: r3(wrap(this.yaw)), pitch: r3(this.pitch), flying: false, c: false, armed: true, w: this.w,
      a: this.engaged, ct: now, ...(this.seat === 'heli' ? this.stick : {}), ...more,
    });
  }

  /** The eighth of a second: where the others see us now. */
  drawn() {
    return this.trail[Math.max(0, this.trail.length - 1 - BEHIND)] ?? [this.pos.x, this.pos.y, this.pos.z, 0, 0];
  }

  // ---- a tick (50 ms): the eyes, a thought, the feet, the hand; the state goes out before the shot, as on a page
  step(now, dt) {
    const p = this.p;
    if (this.gone || !p?.state) return;
    if (this.booms.length && now >= this.booms[0].at) {
      const b = this.booms.shift();
      this.send({ t: 'boom', x: r2(b.x), y: r2(b.y), z: r2(b.z), cover: this.sim.coverOf(this, b) });
    }
    if (!p.alive) {
      if (this.life) this.ended(now);
      if (p.pingN) this.send({ t: 'pong', n: p.pingN }); // a page that is down still answers: silent for 30 s, it is let go
      this.stats.down += dt;
      this.target = null;
      this.engaged = false;
      this.seat = null;
      this.path = null;
      this.air = null;
      return;
    }
    if (this.life && this.warp !== p.warp && (this.seat || now - (this.rodeAt ?? -1e9) < 3000)) this.warp = p.warp; // in or out of a seat
    if (this.seat) this.rodeAt = now;
    if (!this.life || this.warp !== p.warp) this.started(now);
    if (this.air) return this.fall(now, dt);
    this.stats.alive += dt;
    // The server kept us back (a wall it knows and we don't): from where it has us, another way.
    const s = p.state;
    if ((!this.seat || this.seat === 'bike') && Math.hypot(s.x - this.pos.x, s.z - this.pos.z) > 2.5) {
      this.sim.kept = (this.sim.kept ?? 0) + 1;
      this.pos = { x: s.x, y: s.y, z: s.z };
      this.path = null;
      this.takeWay();
    }
    this.watch(now);
    if (now >= (this.lookAt ?? 0)) {
      this.lookAt = now + 100;
      this.look(now);
    }
    if (now >= (this.thinkAt ?? 0)) {
      this.thinkAt = now + 350 + this.rng() * 200;
      this.think(now);
    }
    this.move(now, dt);
    this.aim(now, dt);
    this.trail.push([this.pos.x, this.pos.y, this.pos.z, this.v[0], this.v[1]]);
    if (this.trail.length > 12) this.trail.shift();
    if (this.air || this.seat === 'heli' || this.seat === 'car') return this.count(now, dt); // the ride sends its own state
    if (this.v[0] || this.v[1] || this.target || now - (this.sentAt ?? 0) >= 250) {
      this.sentAt = now;
      this.state(now);
    }
    this.shoot(now);
    this.count(now, dt);
  }

  /**
   * Down by parachute (shared/parachute.mjs): 12 s falling, 10 under the canopy, onto the place or steered away from it
   * towards the other side (`k.steer` m at most). Nobody can hurt or be hurt meanwhile.
   */
  fall(now, dt) {
    const a = this.air;
    this.stats.air += dt;
    const t = (now - a.t) / 1000;
    const u = Math.min(1, t / a.s);
    const part = a.part ?? 0.735; // of the height, before the canopy is open
    const h = t < a.open ? 1 - (t / a.open) * part : (1 - part) * Math.max(0, 1 - (t - a.open) / (a.s - a.open));
    const g = this.sim.at(a.x1, a.z1);
    this.pos = { x: a.x0 + (a.x1 - a.x0) * u, y: g + (a.y0 - g) * h, z: a.z0 + (a.z1 - a.z0) * u };
    if (u >= 1) {
      this.air = null;
      this.pos.y = g;
      if (a.jump) this.landedAt = now;
      else this.life.land = now;
      this.idleUntil = now + 300;
      this.state(now);
      this.warp = this.p.warp;
      return this.sim.landed?.(this, now);
    }
    if (now - (this.sentAt ?? 0) < 100) return;
    this.sentAt = now;
    this.state(now, { pc: true, po: t > a.open });
  }

  started(now) {
    this.here();
    this.seat = null;
    this.hp = this.p.hp;
    this.seen.clear();
    this.target = null;
    this.engaged = false;
    this.path = null;
    this.goal = null;
    this.hold = 0;
    this.nades = [0, 0];
    this.ammo = {};
    this.life = { t: now, land: now, x: this.pos.x, z: this.pos.z, first: null };
    this.quietFrom = now;
    this.air = this.p.drop ? this.sim.dropTo(this, now) : null;
    // A moment to see where you are: longer for someone new.
    this.idleUntil = now + (this.kind === 'beginner' ? 900 + this.rng() * 1600 : this.kind === 'average' ? 350 + this.rng() * 700 : 150 + this.rng() * 250);
    if (!this.role || this.rng() < 0.5) this.takeRole(now);
    if (this.rng() < 0.15) this.own = this.pick(this.k.guns);
    this.hands(this.own, now, true);
    this.takeWay();
    this.running = this.rng() < this.k.run;
    this.lost = this.rng() < this.k.lost;
    this.sim.began(this, now);
  }

  /** What to do in this life: by taste, but nobody joins four who guard already; a guard has enough of it after a while. */
  takeRole(now) {
    const own = this.sim.mode.roleOf?.(this); // a mode with roles of its own
    if (own) {
      this.role = own;
      this.roleUntil = now + 45_000 + this.rng() * 75_000;
      return;
    }
    this.role = this.pick(this.k.roles);
    const guards = this.sim.bots.filter((b) => b !== this && b.side === this.side && !b.gone && b.role === 'defend').length;
    if (this.role === 'defend' && guards >= Math.max(1, Math.round(this.sim.bots.length * 0.13))) this.role = 'attack';
    this.roleUntil = now + (this.role === 'attack' ? 1e9 : 45_000 + this.rng() * 75_000);
  }

  ended(now) {
    const l = this.life;
    l.end = now;
    l.xe = this.pos.x;
    l.ze = this.pos.z;
    this.stats.lives.push(l);
    this.life = null;
  }

  /** Something happened between you and an opponent: the first in this life, or after a quiet spell. */
  contact(now) {
    if (this.life && this.life.first === null) this.life.first = now;
    if (now - this.lastContact > QUIET) this.stats.contacts.push([now, (now - Math.max(this.quietFrom, this.lastContact)) / 1000]);
    this.lastContact = now;
  }

  /** What our health says. */
  watch(now) {
    if (this.p.hp < this.hp - 0.5) {
      this.contact(now);
      this.hurtAt = now;
      this.hurtBy = this.sim.lastHit.get(this.name) ?? null;
      // Hit by someone not in view: a turn to them after a moment, for who gets it.
      if (!this.target && this.hurtBy && this.rng() < this.k.turnTo) this.turnAt = now + (this.k.react * 1.2 + this.rng() * 0.3) * 1000;
    }
    this.hp = this.p.hp;
  }

  // ---- eyes
  look(now) {
    if (this.seat) return;
    const { eyes } = this.sim;
    const ex = this.pos.x, ey = this.pos.y + EYE, ez = this.pos.z;
    const moving = Math.hypot(...this.v) > 0.5;
    let best = null, bestCost = Infinity;
    for (const e of this.sim.mates ? this.sim.mates.foes(this, now) : this.sim.foes(this)) {
      if (!e.p?.alive || !e.pos || e.gone || e.air || e.seat === 'heli') {
        this.seen.delete(e);
        continue;
      }
      const q = e.drawn();
      const dx = q[0] - ex, dz = q[2] - ez;
      const d = Math.hypot(dx, dz);
      let s = this.seen.get(e);
      if (d > LOOK_FAR) {
        if (s) this.seen.delete(e);
        continue;
      }
      const off = Math.abs(wrap(yawTo(dx, dz) - this.yaw));
      if (off > this.k.fov && !(s?.known && now - s.last < 600)) continue;
      const free = eyes.clear(ex, ey, ez, q[0], q[1] + HEAD, q[2]) || eyes.clear(ex, ey, ez, q[0], q[1] + 1, q[2]);
      if (!free || !this.sim.overHill(ex, ey, ez, q[0], q[1] + HEAD, q[2], d)) {
        if (s) {
          s.t = Math.max(0, s.t - 0.06);
          if (now - s.last > 1500) s.known = false;
        }
        continue;
      }
      if (!s) this.seen.set(e, (s = { t: 0, known: false, last: 0 }));
      s.last = now;
      if (!s.known) {
        // How soon someone is noticed: further, aside, standing still and while running yourself later; a shot gives away.
        const need = this.k.notice * (1 + (d / 32) ** 2) * (1 + off) * (Math.hypot(q[3], q[4]) > 0.5 ? 1 : 1.5) * (moving ? 1.15 : 1) * (now - (e.shotAt ?? -1e9) < 1000 ? 0.5 : 1);
        s.t += 0.1;
        if (s.t < need) continue;
        s.known = true;
      }
      const carrier = this.sim.carries(e);
      const cost = d * (1 + off * 0.8) * (carrier ? 0.4 : 1) * (e === this.target ? 0.6 : 1);
      // Too far for the gun in hand: seen, not shot at, but by who tries anyway.
      if (d > this.far(s, d, carrier)) continue;
      if (cost < bestCost) [best, bestCost] = [e, cost];
    }
    if (best && best !== this.target) this.aimAt(best, now);
    else if (!best && this.target && now - (this.seen.get(this.target)?.last ?? 0) > 500) {
      const q = this.target.drawn();
      this.lostAt = { x: q[0], z: q[2], at: now, e: this.target };
      this.target = null;
      this.engaged = false;
      const d = Math.hypot(q[0] - ex, q[2] - ez);
      if (d > 7 && d < 26 && this.rng() < this.k.nade * 2) this.throwAt(q[0], q[2], now); // behind something: a grenade over it
    }
    if (best) {
      this.contact(now);
      if (this.rng() < this.k.nade * 0.02) { // two or more together: a grenade between them
        const q = best.drawn(), d = Math.hypot(q[0] - ex, q[2] - ez);
        if (d > 11 && d < 27 && this.sim.foes(this).filter((e) => e.p?.alive && e.pos && !e.air && Math.hypot(e.pos.x - q[0], e.pos.z - q[2]) < 5).length > 1) this.throwAt(q[0], q[2], now);
      }
    }
  }

  /** m at which this player opens fire with the gun they like: further on somebody with the flag; some try from anywhere. */
  far(s, d, carrier) {
    if (this.w === 'bazooka') return 90;
    s.wild ??= this.rng() < this.k.wild;
    s.snipe ??= this.kind === 'good' && this.own === 'rifle' && this.rng() < 0.18 && !this.sim.cfg.without?.includes('sniper');
    const own = this.k.reach[this.sim.cfg.without?.includes(this.own) ? 'rifle' : this.own] ?? 50;
    return Math.max(own, s.snipe ? this.k.reach.sniper : 0) * this.steady * (carrier ? 1.35 : 1) * (s.wild ? 1.5 : 1);
  }

  /** A new target: the reaction and the turn of the hand (Fitts' law). */
  aimAt(e, now) {
    const q = e.drawn();
    const dx = q[0] - this.pos.x, dz = q[2] - this.pos.z;
    const d = Math.max(1, Math.hypot(dx, dz));
    const off = Math.abs(wrap(yawTo(dx, dz) - this.yaw));
    const size = Math.atan(0.5 / d);
    const id = Math.log2(off / size + 1);
    this.target = e;
    this.aimed = now + (this.k.react * (0.75 + 0.5 * this.rng()) + this.k.fitts[0] + this.k.fitts[1] * id) * 1000;
    this.onSince = this.aimed;
    this.err = [this.gauss() * this.k.sigma * 1.5, this.gauss() * this.k.sigma];
    this.shotsLeft = Math.round(this.between(this.k.burst));
    this.sideAt = 0;
    this.still = this.rng() < this.k.stand;
    this.pushes = this.rng() < this.k.push;
    this.engaged = true;
    // The gun for the distance, for who minds it.
    if (this.w === 'bazooka') return;
    if (this.kind === 'good') this.hands(this.seen.get(e)?.snipe && d > this.k.reach.rifle * 0.8 ? 'sniper' : this.own === 'sniper' && d < 18 ? 'rifle' : d < 7 && this.rng() < 0.3 ? 'shotgun' : this.own, now);
    else if (this.kind === 'average') this.hands(this.own === 'sniper' && d < 14 ? 'rifle' : this.own, now);
    if (this.w === 'sniper') { // through the scope: a moment to bring it up, and standing for the shot
      this.aimed += 350;
      this.still = this.rng() < 0.85;
    }
  }

  hands(w, now, quiet = false) {
    if (this.sim.cfg.without?.includes(w)) w = 'rifle'; // a what-if: nobody uses that gun
    if (!this.p.weapons.has(w)) w = this.p.weapons.has('rifle') && this.kind !== 'beginner' ? 'rifle' : 'pistol';
    if (w === this.w) return;
    this.w = w;
    if (!quiet) this.nextShot = Math.max(this.nextShot ?? 0, now + 450);
  }

  // ---- the shooting
  /** The hand: the look turns to who is aimed at, with the aim's wandering error; or to who hit us. */
  aim(now, dt) {
    if (this.seat) return;
    const t = this.target;
    if (!t) {
      if (this.turnAt && now >= this.turnAt && this.hurtBy?.pos) {
        this.turnAt = 0;
        this.face = { x: this.hurtBy.pos.x, z: this.hurtBy.pos.z, until: now + 1500 };
      }
      return;
    }
    if (!t.p?.alive || !t.pos || t.air) {
      this.target = null;
      this.engaged = false;
      return;
    }
    const q = t.drawn();
    const dx = q[0] - this.pos.x, dz = q[2] - this.pos.z;
    const d = Math.max(0.5, Math.hypot(dx, dz));
    const want = yawTo(dx, dz);
    const turn = this.k.turn * dt;
    this.yaw = wrap(this.yaw + clamp(wrap(want - this.yaw), -turn, turn));
    this.pitch = Math.atan2(q[1] + CHEST - (this.pos.y + EYE), d);
    if (now < this.aimed) return;
    // Smaller the longer on the target.
    const on = (now - this.onSince) / 1000;
    const sigma = this.k.sigma * (0.55 + 0.9 * Math.exp(-on / this.k.settle)) * (Math.hypot(...this.v) > 0.5 ? 1.25 : 1);
    const tau = 0.3;
    for (const a of [0, 1]) this.err[a] += (-this.err[a] * dt) / tau + sigma * (a ? 0.7 : 1) * Math.sqrt((2 * dt) / tau) * this.gauss();
  }

  /** The trigger: a shot at who is aimed at, when the gun is up, loaded and points there. */
  shoot(now) {
    const t = this.target;
    if (this.seat || !t || now < this.aimed || !this.engaged) return;
    const spec = this.sim.weapons[this.w];
    const q = t.drawn();
    const dx = q[0] - this.pos.x, dz = q[2] - this.pos.z;
    const d = Math.max(0.5, Math.hypot(dx, dz));
    if (Math.abs(wrap(yawTo(dx, dz) - this.yaw)) > 0.12) return;
    if (this.reload && now < this.reload) return;
    const left = (this.ammo[this.w] ??= spec.mag);
    if (left <= 0) {
      this.reload = now + spec.reload * 1000;
      this.ammo[this.w] = spec.mag;
      return;
    }
    if (now < (this.nextShot ?? 0) || d > 118) return;
    const ex = this.pos.x, ey = this.pos.y + EYE, ez = this.pos.z;
    const { shots } = this.sim;
    const chest = shots.clear(ex, ey, ez, q[0], q[1] + CHEST, q[2]);
    const head = shots.clear(ex, ey, ez, q[0], q[1] + HEAD, q[2]);
    if (!chest && !head) return;
    // Hardcore rules (match_mates.mjs): somebody of the own team in the way.
    const line = this.sim.mates?.line(this, q, d);
    if (line && this.sim.mates.holds(this, line, d, now, this.w === 'bazooka' ? [q[0], q[2]] : null)) return void (this.nextShot = now + 100);
    // Pull the trigger.
    this.ammo[this.w]--;
    this.shotAt = now;
    this.sim.shot(this, d);
    if (this.w === 'bazooka') { // at the feet, with the hand's error: what it does is the server's blast
      if (d < 7) return void (this.nextShot = now + 500);
      this.nextShot = now + spec.reload * 1000;
      const miss = (this.k.sigma * 1.1 + 0.01) * d;
      return this.send({ t: 'rocket', tx: r2(q[0] + this.gauss() * miss), ty: r2(q[1] + 0.2), tz: r2(q[2] + this.gauss() * miss) });
    }
    this.stats.shots++;
    if (spec.auto) {
      this.nextShot = now + spec.delay * 1000 * 1.02;
      if (--this.shotsLeft <= 0) {
        this.shotsLeft = Math.round(this.between(this.k.burst));
        this.nextShot = now + this.between(this.k.pause) * 1000;
      }
    } else this.nextShot = now + Math.max(spec.delay, this.k.click * (0.8 + 0.5 * this.rng())) * 1000 * (this.w === 'sniper' ? 1 + 0.35 * this.rng() : 1);
    this.send({ t: 'shot', w: this.w, x: r2(ex), y: r2(ey - 0.1), z: r2(ez) });
    // The gun's own spread (rad, src/weapon.ts): from the hip three to four times what it is aimed.
    const scoped = this.w === 'sniper';
    const spread = scoped ? 0.0015 : this.w === 'shotgun' ? 0.075 : this.kind === 'beginner' || d < 12 ? spec.spread * 0.95 : spec.spread * 0.3;
    const cross = (q[3] - this.v[0]) * (dz / d) - (q[4] - this.v[1]) * (dx / d); // m/s across the line of sight
    const drift = (cross / d) * this.k.lag * (0.5 + this.rng());
    const kick = spec.auto ? 0.0018 * Math.min(8, this.k.burst[1] - this.shotsLeft) * (this.kind === 'good' ? 0.3 : 1) : 0;
    const steady = scoped ? this.k.scope : this.kind !== 'beginner' && d > 12 && this.w !== 'shotgun' ? 0.75 : 1; // aimed: the picture comes nearer
    const aimY = head && (!chest || this.headed) ? HEAD : this.kind === 'good' && this.w === 'rifle' ? 1.38 : CHEST;
    const size = t.size ?? 1; // a big zombie
    let body = 0, heads = 0;
    const others = new Map(); // of the own team, under hardcore rules: how many bullets met them
    for (let i = 0; i < spec.pellets; i++) {
      const u = spread * Math.sqrt(this.rng()), a = this.rng() * Math.PI * 2;
      const side = (this.err[0] * steady + drift + u * Math.cos(a)) * d;
      const up = (this.err[1] * steady + kick + u * Math.sin(a)) * d + aimY;
      const onHead = head && Math.abs(side) < 0.12 * size && Math.abs(up - HEAD) < 0.14 * size;
      const onBody = !onHead && Math.abs(side) < (up > 0.85 ? 0.25 : 0.17) * size && up > 0.05 && up < 1.53 * size && (chest || up > 1.35);
      const mate = line?.length ? this.sim.mates.meets(this, line, q, d, side, up, onHead || onBody) : null;
      if (mate) others.set(mate, (others.get(mate) ?? 0) + 1);
      else if (onHead) heads++;
      else if (onBody) body++;
    }
    for (const [mate, n] of others) this.sim.claim(this, mate, n, 0, now);
    if (body + heads) {
      this.stats.hits++;
      this.contact(now);
      this.sim.claim(this, t, body, heads, now);
    }
  }

  /** A grenade at a spot `d` m off: thrown now, off in three seconds near it. */
  throwAt(x, z, now) {
    const i = this.nades.findIndex((t) => now >= t);
    if (i < 0 || this.sim.mates?.holds(this, [], 0, now, [x, z])) return false;
    this.nades[i] = now + 15_000;
    const d = Math.hypot(x - this.pos.x, z - this.pos.z);
    const ux = (x - this.pos.x) / d, uz = (z - this.pos.z) / d;
    const v = Math.min(14, 5 + d * 0.45);
    this.send({ t: 'nade', x: r2(this.pos.x), y: r2(this.pos.y + 1.5), z: r2(this.pos.z), vx: r2(ux * v), vy: 5, vz: r2(uz * v) });
    const miss = { beginner: 5, average: 2.6, good: 1.4 }[this.kind];
    const bx = x + this.gauss() * miss, bz = z + this.gauss() * miss;
    this.booms.push({ at: now + 3000, x: bx, y: this.sim.at(bx, bz) + 0.1, z: bz });
    this.shotAt = now;
    return true;
  }

  // ---- the way
  /** The points to `goal` (a flow's key, or a place), from where we are. */
  steer(now) {
    const g = this.goal;
    if (!g) return;
    if (g.flow) {
      const d = this.sim.ground.down(g.flow, this.pos.x, this.pos.z, this.sim.coarse ? 14 : 26);
      this.path = d?.length ? d : null;
    } else if (this.sim.line(this.pos.x, this.pos.z, g.x, g.z)) this.path = [[g.x, g.z]]; // straight there
    else if (!this.path || now >= (this.repath ?? 0)) {
      this.repath = now + 1200 + this.rng() * 600;
      this.path = this.sim.way(this.pos.x, this.pos.z, g.x, g.z);
    }
  }

  walkTo(x, z, near = 1.2) {
    this.goal = { x, z, near };
  }
  flowTo(key, x, z, near = 1.2) {
    if (this.goal?.key === key && this.goal.way === this.way) return;
    this.goal = { key, way: this.way, flow: this.sim.ground.flow(key, x, z, this.way), x, z, near };
    this.path = null;
  }

  /** Where the feet go this tick. */
  move(now, dt) {
    if (this.seat === 'heli' || this.seat === 'car') return this.sim.mode.rides.move(this, now, dt);
    if (now < this.idleUntil) return this.v = [0, 0];
    const t = this.engaged ? this.target : null;
    const carrying = this.sim.carries(this);
    let vx = 0, vz = 0, face = null;
    if (t && !carrying && !this.seat) {
      // In a fight: steps aside, back to cover when it goes badly, or stands.
      const q = t.drawn();
      const dx = q[0] - this.pos.x, dz = q[2] - this.pos.z;
      const d = Math.hypot(dx, dz) || 1;
      if (this.hide && now < this.hide.until) {
        [vx, vz] = this.along(this.hide.path, PACE.sprint, dt);
        if (!vx && !vz) this.hide.until = Math.min(this.hide.until, now + 4000);
      } else {
        this.hide = null;
        if (this.p.hp < 40 && !this.triedCover && this.rng() < this.k.cover * 0.25) this.toCover(q, now);
        if (!this.still) {
          if (now >= this.sideAt) {
            this.aside = this.rng() < 0.5 ? -1 : 1;
            this.sideAt = now + 350 + this.rng() * 800;
            this.ahead = this.rng() < 0.5 ? 0 : d > 14 ? 1 : d < 5 ? -1 : 0;
          }
          const s = this.rng() < this.k.strafe ? PACE.jog : PACE.walk;
          vx = (-dz / d) * this.aside * s + (dx / d) * this.ahead * 1.4;
          vz = (dx / d) * this.aside * s + (dz / d) * this.ahead * 1.4;
        }
      }
      // Someone going for the flag goes on, shooting as they come.
      if (this.goal?.key && this.pushOn(d)) {
        this.steer(now);
        [vx, vz] = this.along(this.path, PACE.jog, dt);
      }
    } else {
      this.hide = this.hide && now < this.hide.until ? this.hide : null;
      if (this.hide) [vx, vz] = this.along(this.hide.path, PACE.sprint, dt);
      else {
        if (now >= (this.steerAt ?? 0) || !this.path?.length) {
          this.steerAt = now + 300;
          this.steer(now);
        }
        const pace = this.seat === 'bike' ? 6.4 : carrying || this.running ? PACE.sprint : PACE.jog;
        [vx, vz] = this.along(this.path, pace, dt);
      }
      if (vx || vz) face = yawTo(vx, vz) + (this.seat ? 0 : Math.sin(now / 900 + this.i) * (this.kind === 'beginner' ? 0.12 : 0.35));
      else if (this.face && now < this.face.until) face = yawTo(this.face.x - this.pos.x, this.face.z - this.pos.z);
      else if (this.watchTo) face = yawTo(this.watchTo.x - this.pos.x, this.watchTo.z - this.pos.z) + Math.sin(now / 1300 + this.i * 2) * 0.9;
      if (this.face && now < this.face.until) face = yawTo(this.face.x - this.pos.x, this.face.z - this.pos.z);
      if (face !== null) {
        const turn = this.k.turn * 0.7 * dt;
        this.yaw = wrap(this.yaw + clamp(wrap(face - this.yaw), -turn, turn));
        this.pitch *= 0.8;
      }
    }
    // A low fence is climbed over, slowly.
    const g = this.sim.ground;
    const k = g.index(this.pos.x, this.pos.z);
    const slow = k >= 0 && g.kind[k] === 2 ? 0.35 : 1;
    let nx = this.pos.x + vx * dt * slow, nz = this.pos.z + vz * dt * slow;
    if (!g.passable(nx, nz)) {
      if (g.passable(nx, this.pos.z)) nz = this.pos.z;
      else if (g.passable(this.pos.x, nz)) nx = this.pos.x;
      else {
        nx = this.pos.x;
        nz = this.pos.z;
        if (g.kind[k] !== 1) { // stood in something (put there by the server): out of it
          const out = g.near(nx, nz, 4);
          if (out) [nx, nz] = [nx + clamp(out[0] - nx, -0.1, 0.1), nz + clamp(out[1] - nz, -0.1, 0.1)];
        }
      }
    }
    this.v = [(nx - this.pos.x) / dt, (nz - this.pos.z) / dt];
    this.stats.far += Math.hypot(nx - this.pos.x, nz - this.pos.z);
    this.pos.x = nx;
    this.pos.z = nz;
    this.pos.y = this.sim.at(nx, nz);
  }

  /** The velocity along `path` at `pace`: towards its next point, points reached taken off. */
  along(path, pace, dt) {
    if (!path?.length) return [0, 0];
    const { x, z } = this.pos;
    while (path.length && Math.hypot(path[0][0] - x, path[0][1] - z) < Math.max(0.25, pace * dt)) path.shift();
    if (!path.length) return [0, 0];
    // The furthest of the next few points with a free line: no zigzag from square to square.
    let to = path[0], skip = 0;
    for (let i = Math.min(path.length - 1, 9); i > 0; i--) if (this.sim.line(x, z, path[i][0], path[i][1])) {
      to = path[i];
      skip = i;
      break;
    }
    path.splice(0, skip);
    const dx = to[0] - x, dz = to[1] - z, d = Math.hypot(dx, dz) || 1;
    return [(dx / d) * pace, (dz / d) * pace];
  }

  /** Behind something near, out of the sight of (qx, qz). */
  toCover(q, now) {
    this.triedCover = true;
    const { eyes, ground } = this.sim;
    let best = null, bd = Infinity;
    for (let i = 0; i < 16; i++) {
      const a = this.rng() * Math.PI * 2, r = 2.5 + this.rng() * 9;
      const x = this.pos.x + Math.sin(a) * r, z = this.pos.z + Math.cos(a) * r;
      if (r >= bd || !ground.free(x, z)) continue;
      const y = this.sim.at(x, z);
      if (eyes.clear(x, y + 1.4, z, q[0], q[1] + EYE, q[2])) continue;
      const path = this.sim.way(this.pos.x, this.pos.z, x, z);
      if (!path) continue;
      [best, bd] = [path, r];
    }
    if (best) this.hide = { path: best, until: now + (this.kind === 'good' ? 7000 : 4500) };
  }

  /** Going for the flag or home, does the player go on through a fight at `d` m? */
  pushOn(d) {
    if (this.role !== 'attack' || this.w === 'sniper') return false;
    return this.sim.nearGoal(this, 15) ? this.rng() < 0.9 : this.pushes && (d > 18 || this.kind === 'beginner');
  }

  // ---- what each mode asks (tools/dev/match_sim.mjs)
  think(now) {
    this.triedCover = false;
    if (now > (this.roleUntil ?? Infinity)) {
      this.role = this.sim.mode.roleOf?.(this) ?? 'attack'; // standing about gets dull
      this.roleUntil = now + (this.sim.mode.roleOf ? 45_000 + this.rng() * 75_000 : 1e9);
      this.post = this.mid = null;
    }
    this.sim.mode.think(this, now);
  }

  /** The time's share: in a fight, busy with the flag, on the way, waiting. */
  count(now, dt) {
    const s = this.stats;
    const what = now - this.lastContact < QUIET ? 'fight' : this.sim.mode.busy?.(this) ? 'flag' : this.v[0] || this.v[1] || this.seat ? 'walk' : 'wait';
    s[what] += dt;
    if (this.life) this.life[what] = (this.life[what] ?? 0) + dt;
    if (this.seat) s[this.seat] += dt;
  }
}
