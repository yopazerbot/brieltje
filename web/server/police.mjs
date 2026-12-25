// The village police on the server (shared/police.mjs has the numbers and the officer's brain; Yoshi, 12 Dec 2026:
// "I want some kind of a police system so that when people kill a lot of villagers or destroy cars, that they get some
// kind of a you are being wanted indication, something subtle. And I want a police guy to show up and either try to
// take them into custody or actually try to shoot at them.").
//
// Heat: points per player for what the server itself saw them do, never a number from a page:
// - a villager it let them knock over (Game.villagersHit, after all its checks; paintball's splats are no misdeed);
// - a car or a helicopter they wrecked (server/vehicleDamage.mjs destroy: the last attacker of record);
// - a hard knock into a parked car (server/carSmash.mjs dentParked: the server's own speed of the driver's car);
// - an animal (a cat) it let them knock over (Game 'cat', a little less than a villager);
// - a hit on an officer, or one knocked down (Game.damage).
// Only in free play (server/carHits.mjs freeFight: no party game, Zombies, team match, room or duel), never in the host's
// calm or freeze, and only from a player who is alive and armed (Explore does no harm). A hit on another player is no
// misdeed: a fight between players is free play's own game. Heat goes with the session (its key), not the name: a
// reload doesn't clear it (its clock stops meanwhile, HEAT.keepMs at most), and nobody else's name carries it over.
//
// Officers are entries in Game.players as Steal the flag's guards are (server/flagGuards.mjs: a stub socket, `guard`
// set, so every "not a person" rule holds: no session, no stats, no score, not in the host's lists or the caps), with
// `police` set too. The pages draw them as players in a uniform (src/net/avatars.ts, by the name "Officer n"); a hit on
// one is checked by Game.hit as on a player. Each chases one wanted player (shared/police.mjs stepOfficer): it takes
// them into custody when they are unarmed, holstered or stand still, or shoots at them (Game.hit, every gate a player's
// shot has) when they fight on with a gun. Custody: OFFICER.cuffMs frozen (Game.handle and state, as the host's
// freeze), then back at a start place by the normal respawn, the heat gone, no death counted.
//
// Guarded against: hit forgery (the officers' shots are the server's own, through Game.hit; a page's hit on an officer
// is checked as on a player), heat forgery (no message raises or clears heat: only what the server decided), and
// griefing (an officer chases, takes in or shoots only its own wanted player, whose heat only their own deeds made;
// nobody can make the police chase someone else; a shot at an officer gives the shooter heat, not the officer's target,
// and turns the officer to the shooter only once the shooter is wanted too). Flooding: no new message from a page.
// Nothing is stored or logged.

import { marketAt } from '../shared/calendar.mjs';
import { inMarket } from '../shared/christmasMarket.mjs';
import { homeAt } from '../shared/homes.mjs';
import { addHeat, cooled, GESTURE, heatLevel, HEAT, newHeat, newOfficer, OFFICER, officerName, seesWay, spawnSpot, stepOfficer } from '../shared/police.mjs';
import { noShoot } from '../shared/zones.mjs';
import { freeFight } from './carHits.mjs';

/** An officer's socket: never open, nothing is ever sent to it (as a flag game's guard's). */
const STUB = Object.freeze({ readyState: 3, OPEN: 1, CLOSED: 3, send() {}, close() {}, terminate() {}, on() {} });
const mono = () => Math.round(performance.now());
/** ms an officer knocked down lies before it goes. */
const DOWN_MS = 2500;

export class Police {
  /** `game`: the Game (server/game.mjs); `ground(x, z)`: the ground's height; `rand`: for the tests. */
  constructor(game, { ground, rand = Math.random }) {
    this.game = game;
    this.ground = ground;
    this.rand = rand;
    /** session key -> { name, h: the heat (shared/police.mjs newHeat), lv, seen: as last told, goneAt, spawnAt } */
    this.heat = new Map();
    /** officer name -> its entry in game.players (rec.cop: its brain) */
    this.officers = new Map();
    /** player name -> { until, by }: in cuffs */
    this.cuffs = new Map();
    /** player name -> { x, z, since }: where they stood still since */
    this.still = new Map();
    this.on = false;
  }

  /** Officers now (they take no place: Game.fullWhy, the metrics). */
  get size() {
    return this.officers.size;
  }

  // ------------------------------------------------------------------ the game asks

  /** Whether the police work now: free play in the open world, not the host's calm or freeze. */
  active() {
    const g = this.game;
    return !g.room && freeFight(g) && !g.host?.calm?.() && !g.host?.frozen;
  }

  /** Whether `p` can be made wanted now: a real player, alive, armed (not in Explore). */
  fair(p) {
    return !!p && !p.guard && !!p.key && p.alive && !!p.state?.armed;
  }

  /** Whether player `p` is held: in cuffs (their moves and shots are refused, as in the host's freeze). */
  holds(p) {
    for (const [n, c] of this.cuffs) if (this.game.players.get(n) === p) return !!c;
    return false;
  }

  recOf(p) {
    return p?.key ? this.heat.get(p.key) : undefined;
  }

  /** A misdeed of `name` (`p`): `kind` one of HEAT's (villager, animal, wreck, ram, officerHit, officerDown), `n` times. */
  crime(name, p, kind, n = 1, now = Date.now()) {
    if (!this.active() || !this.fair(p) || this.game.calm(p) || this.cuffs.has(name) || !Object.hasOwn(HEAT, kind) || typeof HEAT[kind] !== 'number') return; // nothing counts on the school grounds
    let r = this.heat.get(p.key);
    if (!r) {
      this.forget(name, p);
      this.heat.set(p.key, (r = { name, h: newHeat(now), lv: 0, seen: false, goneAt: 0, spawnAt: 0 }));
    }
    r.name = name;
    if (addHeat(r.h, HEAT[kind] * Math.max(1, Math.min(8, n | 0)), now) && r.lv === 0) r.spawnAt = now + 1500; // the first officer a moment after
    if (kind === 'officerHit' || kind === 'officerDown') r.h.hostile = true;
    this.tell(name, p, r);
  }

  /** `name` fired a shot (Game 'shot', after its checks): standing still ends, and in front of one of their officers they fight on. */
  shot(name, p, now = Date.now()) {
    this.still.delete(name);
    const r = this.recOf(p);
    if (!r || heatLevel(r.h.pts) === 0) return;
    for (const o of this.officers.values()) if (o.cop.target === name && o.cop.seeing) r.h.hostile = true;
  }

  /**
   * A hit on someone (Game.damage, before the health is taken): on an officer, the shooter's misdeed, and the officer
   * turns to them; `died`: it went down.
   */
  struck(by, shooter, targetName, target, died, now = Date.now()) {
    if (!target?.police) return;
    if (!shooter || shooter.guard) return;
    this.crime(by, shooter, died ? 'officerDown' : 'officerHit', 1, now);
    // It turns to the shooter only once they are wanted themselves (level 1 or more): an officer whose new target has
    // no level goes (tick), so a bystander's single hit would send away someone else's officer.
    const r = this.recOf(shooter);
    if (r && heatLevel(r.h.pts) > 0 && this.fair(shooter)) target.cop.target = by;
    if (died) target.goneAt = now + DOWN_MS;
  }

  /** `name` went down (any death): their heat, cuffs and officers go, as the big games clear a wanted level at a death. */
  died(name, p) {
    if (p?.police) return;
    const r = this.recOf(p);
    if (r) this.heat.delete(p.key);
    this.cuffs.delete(name);
    this.still.delete(name);
    if (r) this.tell(name, p, { lv: 0, seen: false, h: newHeat(0) }, true);
    for (const [n, o] of this.officers) if (o.cop.target === name) this.remove(n);
  }

  /** `name` joined (Game.join): heat of their session kept from before, its clock going again. */
  joined(name, p, now = Date.now()) {
    this.forget(name, p);
    const r = this.recOf(p);
    if (!r) return;
    if (r.goneAt) {
      const away = now - r.goneAt;
      r.h.crimeAt += away;
      r.h.seenAt += away;
      r.goneAt = 0;
    }
    r.name = name;
    r.lv = -1; // told again
    this.tell(name, p, r);
  }

  /** Heat of another session under `name` goes (a second session took the name: the old one's record would stay for good). */
  forget(name, p) {
    for (const [key, r] of this.heat) if (r.name === name && key !== p?.key) this.heat.delete(key);
  }

  /** `name` left (Game.left): their heat waits (clock stopped), their officers go. */
  left(name, p, now = Date.now()) {
    const r = this.recOf(p);
    if (r) r.goneAt = now;
    this.cuffs.delete(name);
    this.still.delete(name);
    for (const [n, o] of this.officers) if (o.cop.target === name) this.remove(n);
  }

  /** The player's wanted mark (src/ui/wanted.ts): told only to them, when its level or whether they are seen changed. */
  tell(name, p, r, force = false, siren = false) {
    const lv = heatLevel(r.h.pts);
    const seen = !!r.seen;
    if (!force && !siren && lv === r.lv && seen === r.told) return;
    r.lv = lv;
    r.told = seen;
    if (p?.ws) this.game.send(p.ws, { t: 'wanted', lv, seen, ...(siren ? { siren: 1 } : {}) });
  }

  /** Everyone's heat and every officer gone (free play ended: a party game, a team match, the host's calm). */
  clear() {
    for (const n of [...this.officers.keys()]) this.remove(n);
    for (const [key, r] of this.heat) {
      const p = this.game.players.get(r.name);
      if (p?.key === key && heatLevel(r.h.pts) > 0) this.tell(r.name, p, { lv: 0, seen: false, h: newHeat(0) }, true);
    }
    this.heat.clear();
    this.cuffs.clear();
    this.still.clear();
  }

  // ------------------------------------------------------------------ the officers come and go

  /** Room to walk for an officer: room to stand, on the map, off the school grounds, in no private home. */
  walkable(x, z) {
    const g = this.game;
    return g.free(x, z) && !(marketAt(Date.now()) && inMarket(x, z, 0.3)) && !noShoot(x, z) && g.fence().inside(x, z) && !homeAt(x, z, this.ground(x, z));
  }

  env() {
    const fence = this.game.fence();
    const free = this.game.free;
    // The Christmas market stands on the square in free play: round it, not through it, and no seeing or shooting through it.
    const market = marketAt(Date.now()) ? inMarket : () => false;
    const walls = free.solid ?? (() => false);
    const solid = (x, z) => walls(x, z) || market(x, z);
    const ok = (x, z) => free(x, z) && !market(x, z, 0.3) && !noShoot(x, z) && fence.inside(x, z) && !homeAt(x, z, this.ground(x, z));
    return { free: ok, ok, solid, ground: this.ground, sees: (ax, az, bx, bz) => seesWay(solid, ax, az, bx, bz) };
  }

  /** An officer for `target` at (x, z): in the players' list, drawn by every page. False when no name is free. */
  add(target, x, z, now) {
    const g = this.game;
    let i = 1;
    while (i <= OFFICER.max && (this.officers.has(officerName(i)) || g.players.has(officerName(i)))) i++;
    if (i > OFFICER.max) return false;
    const name = officerName(i);
    const y = this.ground(x, z);
    const t = mono();
    const rec = {
      ws: STUB, key: null, role: 'guard', guard: { team: null, i }, police: true, color: OFFICER.color,
      state: { x, y, z, yaw: 0, pitch: 0, armed: true, flying: false, w: OFFICER.gun, c: false, a: false },
      lastChat: 0, msgs: 0, window: 0, address: null, device: null,
      score: { kills: 0, assists: 0, deaths: 0, points: 0 }, hp: OFFICER.hp, alive: true, respawnAt: Infinity, protectedUntil: 0, nextHit: 0, weapons: new Set([OFFICER.gun]), joinTime: now, spawned: false,
      nades: [], thrown: [],
      sight: false, stamp: t, fresh: true, warp: 0, sentKey: '', slot: (i * 7) % 20, full: false,
      states: 0, others: 0, pingN: 0, pingAt: 0, pingNext: Infinity, rtt: null, rttAvg: null, ctGap: null, ctAt: 0, heard: Infinity,
      movedAt: now, budget: 0.5, vbudget: 0.5,
      cop: newOfficer(x, y, z, target, now, g.players.get(target)?.state), goneAt: 0,
    };
    const q = g.players.get(target)?.state;
    if (q) rec.state.yaw = rec.cop.yaw = Math.atan2(-(q.x - x), -(q.z - z));
    g.players.set(name, rec);
    this.officers.set(name, rec);
    g.broadcast({ t: 'officer', name, color: OFFICER.color, on: 1 }); // not 'join': a page from before the police would say "Officer 1 joined"
    return true;
  }

  remove(name) {
    const g = this.game;
    if (!this.officers.has(name)) return;
    this.officers.delete(name);
    if (g.players.get(name)?.police) g.players.delete(name);
    g.broadcast({ t: 'officer', name, on: 0 });
  }

  // ------------------------------------------------------------------ every tick

  tick(now = Date.now()) {
    const g = this.game;
    if (!this.active()) {
      if (this.on) this.clear();
      this.on = false;
      return;
    }
    this.on = true;
    // Sessions long gone lose their heat.
    for (const [key, r] of this.heat) if (r.goneAt && now - r.goneAt > HEAT.keepMs) this.heat.delete(key);
    // Standing still: since when each player moved less than OFFICER.stillM.
    for (const [name, p] of g.players) {
      if (p.guard || !p.state) continue;
      const s = this.still.get(name);
      if (!s || Math.hypot(p.state.x - s.x, p.state.z - s.z) > OFFICER.stillM) this.still.set(name, { x: p.state.x, z: p.state.z, since: now });
    }
    // Cuffs run out: back at a start place, no death, the heat gone, their officers away.
    for (const [name, c] of this.cuffs) {
      if (now < c.until) continue;
      const p = g.players.get(name);
      this.cuffs.delete(name);
      if (!p || !p.alive) continue;
      if (this.recOf(p)) this.heat.delete(p.key);
      this.tell(name, p, { lv: 0, seen: false, h: newHeat(0) }, true);
      for (const [n, o] of this.officers) if (o.cop.target === name) this.remove(n);
      g.respawn(name, p, now, null, true);
    }
    const env = this.env();
    const dtOf = (rec) => {
      const dt = Math.min(0.2, Math.max(0, (now - (rec.stepAt ?? now)) / 1000));
      rec.stepAt = now;
      return dt;
    };
    // The officers: each its step, gone when its job is over.
    for (const [name, rec] of [...this.officers]) {
      if (!rec.alive) {
        rec.respawnAt = Infinity; // never back at a start place (Game.tick): it goes
        if (now >= rec.goneAt) this.remove(name);
        continue;
      }
      const o = rec.cop;
      const q = g.players.get(o.target);
      const r = q && this.recOf(q);
      const far = q?.state ? Math.hypot(q.state.x - o.x, q.state.z - o.z) > OFFICER.far : true;
      const over = !q || !q.alive || !r || heatLevel(r.h.pts) === 0 || far;
      if (over || g.host?.holds(rec)) {
        if (over) this.remove(name);
        continue;
      }
      if (this.cuffs.has(o.target)) {
        rec.state.a = false;
        rec.state.gs = o.gs = GESTURE.cuff;
        dtOf(rec);
        continue;
      }
      const dt = dtOf(rec);
      const st = q.state;
      const n = o.target;
      const target = {
        x: st.x, y: st.y, z: st.z, alive: q.alive, armed: !!st.armed, hostile: r.h.hostile,
        onFoot: !g.carOf(n) && !g.helis?.of(n) && !g.horseOf?.(n) && !g.bikeOf?.(n) && !g.dropping(q, now) && !st.flying,
        stillMs: now - (this.still.get(n)?.since ?? now),
        hidden: noShoot(st.x, st.z) || !!g.gate.insideOf(q) || !g.gate.mayHurt(rec, q),
      };
      const did = stepOfficer(o, target, env, now, dt, this.rand);
      Object.assign(rec.state, { x: o.x, y: o.y, z: o.z, yaw: o.yaw, pitch: o.pitch, a: o.aim, w: OFFICER.gun, armed: true, gs: o.gs });
      rec.stamp = Math.max(mono(), rec.stamp + 1);
      rec.fresh = true;
      rec.movedAt = now;
      if (did === 'arrest') this.arrest(n, q, name, now);
      else if (did) this.fire(name, rec, n, did.miss, now);
    }
    // The radio: an officer who sees its player tells the others after them where.
    for (const o of this.officers.values()) {
      if (!o.alive || !o.cop.seeing) continue;
      for (const q of this.officers.values()) if (q !== o && q.cop.target === o.cop.target && !q.cop.seeing) q.cop.lastSeen = { ...o.cop.lastSeen };
    }
    // Each wanted player: seen or not, the quiet spell, officers to come.
    let count = this.officers.size;
    let tried = false; // one look for a place to come in a tick, in the whole game (each costs path searches)
    for (const [key, r] of this.heat) {
      if (r.goneAt) continue;
      const p = g.players.get(r.name);
      if (!p || p.key !== key) {
        r.goneAt = now; // its session is no longer here (not told by left): it waits HEAT.keepMs, then goes
        continue;
      }
      const mine = [...this.officers.values()].filter((o) => o.cop.target === r.name);
      r.seen = mine.some((o) => o.alive && o.cop.seeing);
      if (r.seen) r.h.seenAt = now;
      if (cooled(r.h, now)) {
        this.heat.delete(key);
        this.tell(r.name, p, { lv: 0, seen: false, h: newHeat(0) }, true);
        continue;
      }
      const lv = heatLevel(r.h.pts);
      this.tell(r.name, p, r);
      if (!lv || !p.alive || !p.state || this.cuffs.has(r.name) || now < r.spawnAt) continue;
      if (mine.filter((o) => o.alive).length >= OFFICER.perLevel[lv] || count >= OFFICER.max) continue;
      if (noShoot(p.state.x, p.state.z) || g.gate?.insideOf(p)) continue; // nobody comes for them there; the quiet spell runs
      if (tried) continue; // their turn next tick
      tried = true;
      r.spawnAt = now + OFFICER.spawnMs;
      const at = spawnSpot(p.state.x, p.state.z, env, this.rand);
      if (!at) r.spawnAt = now + OFFICER.spawnRetryMs; // nowhere this time: a longer wait
      if (!at || !this.add(r.name, at.x, at.z, now)) continue;
      count++;
      if (!mine.length) this.tell(r.name, p, r, false, true); // the first comes: a short siren on their page
    }
  }

  /** Officer `by` takes `name` (`p`) into custody: OFFICER.cuffMs held where they stand, everyone told. */
  arrest(name, p, by, now) {
    if (this.cuffs.has(name)) return;
    this.cuffs.set(name, { until: now + OFFICER.cuffMs, by });
    p.protectedUntil = Math.max(p.protectedUntil, now + OFFICER.cuffMs); // nobody shoots someone in cuffs
    const msg = { t: 'arrest', name, by, ms: OFFICER.cuffMs };
    this.game.broadcastFrom(msg, this.game.gate?.insideOf(p) ? p : this.officers.get(by));
  }

  /** Officer `name` shoots at `target`: everyone hears it; a hit goes through Game.hit, every gate a player's shot has. */
  fire(name, rec, target, miss, now) {
    const g = this.game;
    if (g.fightCalm(rec) || g.host?.holds(rec) || g.roundOver) return;
    const s = rec.state;
    const shot = { t: 'shot', name, w: OFFICER.gun, x: Math.round(s.x * 100) / 100, y: Math.round((s.y + 1.6) * 100) / 100, z: Math.round(s.z * 100) / 100 };
    g.broadcastFrom(shot, rec, name);
    if (miss) return;
    rec.nextHit = 0; // the officer's own pace is OFFICER.fireMs (stepOfficer), slower than the pistol's
    g.hit(name, rec, target, OFFICER.gun, 1, 0, now);
  }
}

