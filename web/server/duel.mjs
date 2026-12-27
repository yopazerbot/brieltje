// The Zombies duel of a LAN night (Yoshi, 16 Nov 2026: "For zombies I want the group to be split in 2 as well: blue and
// red, they both get a different room, but at the same location so they are put at an equal challenge and can
// compete." "Zombies place = sparrenhof." "Zombie as long as can survive, or until I stop the game."). Only the host
// starts and stops one, from the programme (server/host.mjs, behind POST /api/host and the admin's session).
//
// - The host's two evening teams, blue and red, each get a host room (server/rooms.mjs hostRoom) at Sparrenhof: a game
//   of its own as a players' room is, but not in the list, not joinable by its id, not counted in the four players'
//   rooms, up to the host's limit each (duelPlayers). A page never names its duel room: whoever is on a team is put in their team's room by
//   the server, on any connection (route), and pulled out of the open world or a players' room (pull). Anything else a
//   page asks for is refused as before (a room id not in the list: told it is gone).
// - Fair: one seed for both rooms (duelDice): wave n's k-th zombie is the same zombie in both (its kind, runner or not,
//   its speed), and what beaten zombies leave comes from the same dice per wave (not the same drops: which zombie
//   falls when is the play). The horde scales with the players who fight in
//   the room, as every Zombies game does (shared/zombies.mjs waveSize, aliveCap). Both rooms' first wave comes at the
//   same moment, GATHER_MS after the start plus the usual first break.
// - `warmup`: the item's minutes (WARMUP_MINUTES). Who is down comes back when the wave is beaten, as always; a team
//   caught whole starts again at wave 1, its best run counting. Highest wave wins, then the most zombies beaten (of
//   that run).
// - `final`: nobody comes back (not at the wave's end, not helped up, not by reconnecting, not as someone new once the
//   first wave began). When one team is caught, its room has no zombies any more (free to walk about, nobody hurts
//   anyone in it), and the other must pass its mark (its wave, then its zombies beaten) to win: it wins the moment it
//   does, and loses if it is caught first (both out: check). The duel's look holds in both rooms to the end.
//   The host may let it begin at wave 6 (FINAL_FROM): everyone in both rooms then starts with a rifle and the coins five
//   waves give (headStart), in the break that follows wave 5, and the evening's points count the waves from there.
// - The host's stop ends both at once, ranked as the warm-up.
// - The end: the result on every page for RESULT_MS (the live line and a chat line), then both rooms close and
//   everyone is back in the open world where they stood, with what they carried (back).
// - The live line on every page in both rooms (and in the open world): each team's wave, in a message of its own
//   ('duel'), made by the server alone from the rooms' own games.
// - The evening's scoreboard: a point for playing, three for the winners, a point per three waves (server/host.mjs).
// - `rooms`, Zombies in rooms (25 Dec 2026, server/nightRooms.mjs): the same with 2 to 4 rooms in place of two teams.
//   Everyone who plays is dealt over them by the evening's points, whatever team they are on tonight (the host too,
//   unless the host said not), at the place the host picked. The warm-up's rules and clock, with one difference: a room
//   that is caught whole goes on two waves back with a rifle and coins, so nobody waits for the other rooms. The
//   highest wave wins, then the most zombies beaten. Somebody late comes into the smallest room, with a rifle and coins
//   once the waves are up (late). The sides are r1 to r4 then, in `order`; blue and red in a duel of teams.

import { randomInt } from 'node:crypto';
import { ZombieGame } from './zombies.mjs';
import { bigOf, breakAfter, waveCount } from '../shared/zombies.mjs';
import { bonusOf, STALL } from '../shared/stall.mjs';
import { arenaOf } from '../shared/arenas.mjs';
import { homeAt } from '../shared/homes.mjs';
import { LOOKS } from './modes.mjs';
import { againAt, dealRooms, LATE_WAVE, ROOM_LEAST, ROOM_SIDES, ROOMS_MINUTES, roomsFor } from './nightRooms.mjs';
import { cutOff } from './cutOff.mjs';
import { guard } from './guard.mjs';
import { CAPACITY } from './capacity.mjs';
import { DryCounts, dryAwards } from './dryAwards.mjs';
import { RESULTS_MS } from './awards.mjs';

/**
 * The most in each host room: the host's limit for the open world (game.mjs rules.maxPlayers), as it is when the duel
 * starts, or without one the open world's ceiling (server/capacity.mjs). Each room takes one team, half the hall when the
 * teams are even; a team may be bigger than half, never bigger than everyone allowed in.
 */
export const duelPlayers = (main) => main.rules.maxPlayers || CAPACITY.ceiling;
export const DUEL_KINDS = ['warmup', 'final'];
/** The waves a final may begin at: the first, or the sixth (some five minutes shorter: the first waves are the easy ones). */
export const FINAL_FROM = [1, 6];
export const SIDES = ['blue', 'red']; // the host's first two evening teams (server/host.mjs EVENING_TEAMS)
export const PLACE = 'sparrenhof';
export const WARMUP_MINUTES = 10;
export const RESULT_MS = 10_000;
export const GATHER_MS = 5_000; // the rooms fill (every page moves) before both breaks run
const TICK_MS = 250;
/** m above the relief, out of a home's floors, that counts as in the air when the duel takes someone (pull: aloft) */
const AIR = 3;
/** Rings round the place they left (m, spots): where a way back on the ground is looked for (back) */
const RINGS = [[0, 1], [1.6, 6], [3.2, 10], [4.8, 14], [8, 16], [12, 20]];
const RESEND_MS = 5_000; // the live line again at least this often (the page counts the warm-up's clock down itself)
/** Somebody sent to a room counts as in it for this long before their page is there (smallest) */
const COMING_MS = 8_000;

/**
 * Test only: a shorter minute for the warm-up's clock (tools/dev/duel_ws_check.mjs), from the server's own environment.
 * Never in production (Railway), and nothing a page sends reaches it.
 */
export function minuteMs(env = process.env) {
  if (env.NODE_ENV === 'production' || env.RAILWAY_ENVIRONMENT) return 60_000;
  const v = Number(env.DUEL_TEST_MINUTE_MS);
  return Number.isInteger(v) && v >= 1000 && v < 60_000 ? v : 60_000;
}

/** A small seeded dice (mulberry32): the same seed, the same throws. */
export function dice(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * One run's dice from the duel's seed (server/zombies.mjs opts.dice): where zombies come out, and per wave a dice for its
 * zombies and one for what they leave. Made fresh for each room and each run, so both rooms throw the same.
 */
export function duelDice(seed) {
  const of = (k, n) => dice((seed ^ Math.imul(k, 0x9e3779b1) ^ Math.imul(n, 0x85ebca6b)) >>> 0);
  return { places: dice(seed), mix: (wave) => of(1, wave), drops: (wave) => of(2, wave) };
}

/**
 * The coins someone has when a game for `players` a room begins at wave `first`: what the waves before it would have given
 * each, their bonuses and an equal share of the zombies, in fifties. The same for everyone in both rooms.
 */
export function headStart(first, players) {
  const n = Math.max(1, Math.round(players));
  let coins = 0;
  for (let w = 1; w < first; w++) coins += bonusOf(w) + (waveCount(w, n) * STALL.kill.walker + bigOf(w) * STALL.kill.big) / n;
  return 50 * Math.round(coins / 50);
}

/** A run's mark: the wave reached and the zombies beaten in it. */
export function markOf(z) {
  if (!z) return { wave: 0, beaten: 0 };
  let beaten = 0;
  for (const n of Object.values(z.horde.beaten)) beaten += n;
  return { wave: z.horde.reached, beaten };
}

/** Mark `a` passes mark `b`: a higher wave, or the same wave and more zombies beaten. */
export const passes = (a, b) => a.wave > b.wave || (a.wave === b.wave && a.beaten > b.beaten);
const best = (a, b) => (passes(b, a) ? b : a);

export class Duel {
  /** `hub`: server/rooms.mjs (the open world, the rooms, hostRoom). */
  constructor(hub, { minute = minuteMs() } = {}) {
    this.hub = hub;
    this.minute = minute;
    this.state = null;
    /** Name -> { key, weapons }: what a player carried in the open world when the duel took them (back) */
    this.carried = new Map();
    this.timer = setInterval(guard('duel.tick', () => this.tick(Date.now())), TICK_MS);
    this.timer.unref?.();
  }

  get on() {
    return !!this.state;
  }

  /** The duel rooms' games (none when no duel is on). */
  games() {
    return this.state ? this.state.order.map((t) => this.state.sides[t].game) : [];
  }

  /** The game of side `id` (a team's room, or one of the rooms), or null when there is none of that name. */
  gameFor(id) {
    return this.state?.order.includes(id) ? this.state.sides[id].game : null;
  }

  /** Zombies in rooms is on (kind 'rooms'), not a duel of teams. */
  get inRooms() {
    return this.state?.kind === 'rooms';
  }

  get host() {
    return this.hub.main.host;
  }

  /**
   * The team `name` plays for in this duel: theirs when it began, else (a newcomer, put on a team by the host: host.joined)
   * the host's blue or red from then on. Kept for the duel: the host moving someone later moves nobody between rooms.
   * Zombies in rooms: the room they were dealt; somebody new (`role` their session's) the smallest one from then on, the
   * admin only when the host plays too.
   */
  sideOf(name, role = null) {
    const s = this.state;
    if (!s || typeof name !== 'string') return null;
    if (s.members.has(name)) return s.members.get(name);
    if (s.kind === 'rooms') {
      if (!role || s.phase !== 'playing' || (role === 'admin' && !s.host)) return null;
      const side = this.smallest();
      s.members.set(name, side);
      s.coming.set(name, Date.now());
      return side;
    }
    const i = this.host?.teamCount === 2 && Object.hasOwn(this.host.teams, name) ? this.host.teams[name] : -1;
    if (i !== 0 && i !== 1) return null;
    s.members.set(name, SIDES[i]);
    return SIDES[i];
  }

  /** The room with the fewest people in it or on their way to it; level, the one furthest behind. */
  smallest(now = Date.now()) {
    const st = this.state;
    const n = Object.fromEntries(st.order.map((t) => [t, st.sides[t].game.players.size]));
    for (const [name, at] of st.coming) {
      const t = st.members.get(name);
      if (!t || now - at > COMING_MS || st.sides[t].game.players.has(name)) st.coming.delete(name);
      else n[t]++;
    }
    const mark = (t) => this.markFor(st.sides[t]);
    return st.order.reduce((a, b) => (n[b] < n[a] || (n[b] === n[a] && passes(mark(a), mark(b))) ? b : a));
  }

  /**
   * The host puts `name` in room `side` (server/host.mjs `room`; a family that wants to play together). Out of the room
   * they are in as by leaving it; their page connects again at once and comes into this one with what somebody late gets
   * (late). In the open world: with the next pull. Their points come from the room they end in, once.
   */
  put(name, side, now = Date.now()) {
    const st = this.state;
    if (!this.inRooms || st.phase !== 'playing') return { error: 'Zombies in rooms is not on', code: 'roomsOff' };
    if (typeof side !== 'string' || !st.order.includes(side)) return { error: 'Out of range', code: 'badValue' };
    const g = this.hub.gameOf(name);
    const p = g?.players.get(name);
    if (!p || p.guard) return { error: 'Not here', code: 'notHere' };
    if (st.sides[side].game === g) return { ok: true };
    for (const t of st.order) st.sides[t].players.delete(name);
    st.members.set(name, side);
    st.coming.set(name, now);
    if (this.games().includes(g)) cutOff(p, 4006, 'To another room'); // src/net/client.ts: again at once, and route() puts them in it
    else this.pull();
    return { ok: true };
  }

  /** Everyone who plays now, anywhere: whom Zombies in rooms deals (the admin too, unless `host` is false; no guards). */
  everyone(host = true) {
    const names = new Set();
    for (const g of this.hub.games()) for (const [name, p] of g.players) if (!p.guard && (host || p.role !== 'admin')) names.add(name);
    return [...names];
  }

  /** Why a duel can't start now ({ error, code }), or null. `e`: the host's entry (Zombies in rooms needs people, no teams). */
  cannot(e = null) {
    const h = this.host;
    if (e?.kind === 'rooms') {
      if (this.state) return { error: 'The rooms, or a Zombies duel, are on already', code: 'roomsOn' };
      return roomsFor(this.everyone(e.host !== false).length) ? null : { error: `Zombies in rooms needs at least ${2 * ROOM_LEAST} people`, code: 'roomsFew', args: { n: 2 * ROOM_LEAST } };
    }
    if (this.state) return { error: 'A Zombies duel is on already', code: 'duelOn' };
    if (!h || h.teamCount !== 2) return { error: 'The Zombies duel needs two teams for the evening', code: 'duelTeams' };
    const count = [0, 0];
    for (const g of this.hub.games()) for (const n of g.players.keys()) if (h.teams[n] === 0 || h.teams[n] === 1) count[h.teams[n]]++;
    if (!count[0] || !count[1]) return { error: 'Both teams need someone playing', code: 'duelEmpty' };
    const most = duelPlayers(this.hub.main);
    if (count[0] > most || count[1] > most) return { error: `At most ${most} in a team for the Zombies duel`, code: 'duelTooMany', args: { n: most } };
    return null;
  }

  /** How many of both teams play now, anywhere. */
  playing() {
    let n = 0;
    for (const g of this.hub.games()) for (const name of g.players.keys()) if (this.host.teams[name] === 0 || this.host.teams[name] === 1) n++;
    return n;
  }

  /**
   * The host starts a duel (server/host.mjs, an entry it checked: `duel` one of DUEL_KINDS, `minutes`, `look`, the final's
   * first `wave` one of FINAL_FROM), or Zombies in rooms (`kind` 'rooms', with its `place`, `rooms` and `host`). The rooms
   * open, everyone in it is moved in (pull), and the first waves come at the same moment. `part2`: what it has of the
   * evening's part for sixteen and older (server/part2.mjs forGame), `clothes`: what the zombies wear (shared/crews.mjs), both
   * from the host page only.
   */
  start(e, by, now = Date.now(), part2 = null, clothes = 'waves') {
    const why = this.cannot(e);
    if (why) return why;
    const inRooms = e?.kind === 'rooms';
    const kind = inRooms ? 'rooms' : DUEL_KINDS.includes(e?.duel) ? e.duel : 'warmup';
    const minutes = kind === 'final' ? null : Number.isInteger(e.minutes) && e.minutes >= 1 && e.minutes <= 30 ? e.minutes : inRooms ? ROOMS_MINUTES : WARMUP_MINUTES;
    const first = kind === 'final' && FINAL_FROM.includes(e.wave) ? e.wave : 1;
    const arena = arenaOf(inRooms ? e.place ?? PLACE : PLACE);
    let order = SIDES;
    let members = new Map();
    if (inRooms) {
      const people = this.everyone(e.host !== false).map((name) => ({ name, points: this.host?.scores[name]?.points ?? 0, rate: this.host?.form?.rate(name) ?? 0 }));
      order = ROOM_SIDES.slice(0, roomsFor(people.length, e.rooms ?? null));
      members = dealRooms(people, order);
    } else for (const [n, i] of Object.entries(this.host.teams)) if (i === 0 || i === 1) members.set(n, SIDES[i]);
    const sides = {};
    for (const t of order) {
      const { id, game } = this.hub.hostRoom(t, arena, duelPlayers(this.hub.main));
      game.room.look = LOOKS.includes(e.look) ? e.look : null; // to the duel's end: out, and in its result (game.mjs shownRules)
      sides[t] = { team: t, id, game, z: null, runs: 0, best: { wave: 0, beaten: 0 }, before: 0, out: null, outAt: 0, players: new Set() };
    }
    this.state = {
      kind, minutes, look: LOOKS.includes(e.look) ? e.look : null, part2, clothes, by, arena, seed: randomInt(0, 2 ** 32), started: now,
      until: minutes ? now + GATHER_MS + minutes * this.minute : Infinity, first, from: first > 1 ? { wave: first, coins: headStart(first, this.playing() / 2) } : null, phase: 'playing', doneAt: 0, winner: null, order, members, sides, sent: '', sentAt: 0,
      host: inRooms && e.host !== false, coming: new Map([...members.keys()].map((n) => [n, now])), warned: false,
    };
    for (const t of order) this.run(sides[t], now, now + GATHER_MS + breakAfter(first - 1));
    const line = inRooms
      ? [`Zombies in ${order.length} rooms, ${minutes} minutes. Every room gets the same waves. The highest wave wins.`, 'roomsBegin', { r: order.length, n: minutes }]
      : kind === 'warmup'
      ? [`Zombies duel, warm-up: ${minutes} minutes. Blue and red each get a room at Sparrenhof, with the same waves. The highest wave wins.`, 'duelWarmup', { n: minutes }]
      : ['Zombies duel, the final: nobody comes back. When one team is out, the other must pass its wave to win.', 'duelFinal', {}];
    for (const g of this.hub.games()) {
      g.broadcast({ t: 'system', text: line[0], code: line[1], args: line[2] });
      const { from } = this.state;
      if (from) g.broadcast({ t: 'system', text: `The final begins at wave ${from.wave}. Everyone has a rifle and ${from.coins} coins for the stall.`, code: 'duelFrom', args: { n: from.wave, k: from.coins } });
    }
    this.hub.main.auth.log('duel_started', null, { username: by, detail: `${kind}${inRooms ? ` ${order.length} at ${arena.id}` : ''}${minutes ? ` ${minutes} min` : ''}${first > 1 ? ` from wave ${first}` : ''}` });
    this.pull();
    this.send(now, true);
    return { ok: true };
  }

  /**
   * A new run of the horde in side `s`'s room, with the duel's dice: the first (its break to `until`, the same moment in
   * both rooms), or after the team was caught in the warm-up (everyone there back at the start with the pistol). `from`: at
   * a later wave, with a rifle and coins for everyone (server/zombies.mjs equip).
   */
  run(s, now, until = null, from = this.state.from) {
    const g = s.game;
    const st = this.state;
    const old = g.modes.state;
    if (old.kind === 'zombies' && old.z) old.z.stop();
    const hooks = { final: st.kind === 'final', over: (z, t) => this.over(s, z, t), downed: (z, name) => this.downed(s, z, name), ...(st.kind === 'rooms' ? { late: (z) => this.late(s, z) } : {}) };
    const names = [...g.players.keys()];
    if (st.part2?.awards) s.dry ??= new DryCounts(); // one for the room's whole game, over its runs
    s.dry?.zombies(s.z);
    const z = new ZombieGame(g, g.modes, names, now, st.arena, { dice: duelDice(st.seed), seed: st.seed, clothes: st.clothes, duel: hooks, from });
    if (until) z.horde.until = until;
    g.modes.state = { kind: 'zombies', phase: z.phase, until: z.horde.until, z, look: st.look, part2: st.part2, dry: s.dry ?? null };
    g.roundOver = null;
    if (names.length) {
      g.gather(names, st.arena, false, 'hp');
      g.pistolsOnly();
      for (const n of names) z.equip(n, g.players.get(n));
    }
    s.z = z;
    s.runs++;
    g.modes.send();
  }

  /** Side `s`'s room: everyone who fights there is down (server/zombies.mjs over). */
  over(s, z, now) {
    const st = this.state;
    if (!st || st.phase !== 'playing' || s.z !== z) return;
    const mark = markOf(z);
    s.best = best(s.best, mark);
    const g = s.game;
    if (st.kind === 'rooms') return this.again(s, mark, now);
    if (st.kind === 'warmup') {
      this.run(s, now);
      g.modes.say(`${cap(s.team)} was caught at wave ${mark.wave}. Back to wave 1; the best wave (${s.best.wave}) counts.`, 'duelAgain', { team: s.team, n: mark.wave, best: s.best.wave });
      return this.send(now, true);
    }
    this.out(s, mark, now);
  }

  /**
   * Zombies in rooms: room `s` was caught whole at `mark`. It goes on at once a little way back (nightRooms.mjs againAt),
   * everyone there with a rifle and the coins the waves before it give; its best wave stays, its zombies beaten add up.
   */
  again(s, mark, now) {
    const wave = againAt(mark.wave);
    const coins = headStart(wave, s.game.players.size);
    s.before += mark.beaten;
    this.run(s, now, null, { wave, coins });
    if (wave > 1) s.game.modes.say(`Your room was caught at wave ${mark.wave}. You go on at wave ${wave} with a rifle and ${coins} coins. Your best wave counts.`, 'roomsAgain', { n: mark.wave, w: wave, k: coins });
    else s.game.modes.say(`Your room was caught at wave ${mark.wave}. You start again, now with a rifle. Your best wave counts.`, 'roomsAnew', { n: mark.wave });
    this.send(now, true);
  }

  /** Zombies in rooms: what somebody who comes in at this point of run `z` begins with ({ wave, coins }), or null while the waves are low. */
  late(s, z) {
    const wave = z.horde.reached;
    return wave >= LATE_WAVE ? { wave, coins: headStart(wave, s.game.players.size) } : null;
  }

  /** In the final, side `s` is out with `mark`: its room without zombies, both rooms told, perhaps the end. */
  out(s, mark, now) {
    const st = this.state;
    s.out = mark;
    s.outAt = now;
    s.best = best(s.best, mark);
    s.z?.keep(now); // its run on the boards (kept once: over() did when they were caught)
    const g = s.game;
    if (g.modes.state.kind === 'zombies') g.modes.state.z?.stop();
    g.modes.state = { kind: 'free' };
    g.gunsBack();
    g.modes.send();
    const other = st.sides[SIDES[1 - SIDES.indexOf(s.team)]];
    g.modes.say(`Your team is out at wave ${mark.wave} with ${mark.beaten} zombies beaten. Now the others must pass that.`, 'duelOutUs', { n: mark.wave, k: mark.beaten });
    if (!other.out) other.game.modes.say(`${cap(s.team)} is out at wave ${mark.wave} with ${mark.beaten} zombies beaten. Pass that to win!`, 'duelOutThem', { team: s.team, n: mark.wave, k: mark.beaten });
    this.check(now);
    this.send(now, true);
  }

  /** In the final, `name` went down: they are out for good (their page told why it doesn't count down). */
  downed(s, z, name) {
    if (!z.duel?.final) return;
    const p = s.game.players.get(name);
    if (p) s.game.send(p.ws, { t: 'system', text: "You're out for this final. Your team plays on.", code: 'duelDown' });
  }

  /**
   * The final: one team out, the other past its mark (it wins), or caught too. Both out: the team out second wins if its
   * mark passes the first's (it passed it, and was caught within the same quarter second), else the first wins; out at
   * the same moment, the higher mark wins and the same mark is a draw.
   */
  check(now) {
    const st = this.state;
    if (!st || st.kind !== 'final' || st.phase !== 'playing') return;
    const [a, b] = SIDES.map((t) => st.sides[t]);
    if (a.out && b.out) {
      if (a.outAt === b.outAt) return this.end(passes(a.out, b.out) ? a.team : passes(b.out, a.out) ? b.team : 'draw', now);
      const [first, second] = a.outAt < b.outAt ? [a, b] : [b, a];
      return this.end(passes(second.out, first.out) ? second.team : first.team, now);
    }
    const out = a.out ? a : b.out ? b : null;
    if (!out) return;
    const on = out === a ? b : a;
    if (on.z && passes(markOf(on.z), out.out)) this.end(on.team, now);
  }

  /** The host's stop (server/host.mjs): both rooms end at once, ranked as the warm-up. False when none is on. */
  stop(by, now = Date.now()) {
    if (!this.state || this.state.phase !== 'playing') return false;
    this.hub.main.auth.log('duel_stopped', null, { username: by });
    this.end(this.rank(), now);
    return true;
  }

  /**
   * Each side's mark for the ranking: its best run (its current one too), or where it went out. Zombies in rooms: the
   * best wave, and every zombie the room beat (its earlier runs too).
   */
  markFor(s) {
    const m = markOf(s.z);
    if (this.inRooms) return { wave: Math.max(s.best.wave, m.wave), beaten: s.before + m.beaten };
    return s.out ?? best(s.best, m);
  }

  /** The sides nobody passed: one, or several with the same mark. */
  ahead() {
    const { order, sides } = this.state;
    return order.filter((t) => !order.some((u) => passes(this.markFor(sides[u]), this.markFor(sides[t]))));
  }

  /** The ranking by marks (the warm-up, the rooms, the host's stop): the highest wins; the same mark is a draw. */
  rank() {
    const ahead = this.ahead();
    return ahead.length === 1 ? ahead[0] : 'draw';
  }

  /** The duel is decided: `winner` a side ('blue', 'red', 'r1' ...) or 'draw'. The zombies go; the result shows for RESULT_MS. */
  end(winner, now) {
    const st = this.state;
    if (!st || st.phase !== 'playing') return;
    const marks = Object.fromEntries(st.order.map((t) => [t, this.markFor(st.sides[t])]));
    // Rooms level at the top share the win, unless every room is level (a game stopped before it began).
    const ahead = this.inRooms ? this.ahead() : [winner];
    const won = ahead.length < st.order.length ? ahead : [];
    st.phase = 'done';
    st.doneAt = now;
    st.winner = winner;
    for (const t of st.order) {
      const s = st.sides[t];
      for (const n of s.game.players.keys()) s.players.add(n);
      if (!s.out) s.z?.keep(now); // the run on the boards, ended by the clock, the host's stop or the final won
      if (s.game.modes.state.kind === 'zombies') {
        s.game.modes.state.z?.stop();
        s.game.modes.state = { kind: 'free' };
        s.game.gunsBack();
        s.game.modes.send();
      }
    }
    const [w, l] = winner === 'red' ? ['red', 'blue'] : ['blue', 'red'];
    const top = marks[ahead[0]];
    const line = this.inRooms
      ? !won.length ? [`Every room got as far: wave ${top.wave}.`, 'roomsDraw', { a: top.wave }]
        : won.length > 1 ? [`Rooms ${won.map(roomNumber).join(', ')} win together: wave ${top.wave}, ${top.beaten} zombies beaten.`, 'roomsShare', { list: won.map(roomNumber).join(', '), a: top.wave, k: top.beaten }]
        : [`Room ${roomNumber(won[0])} wins: wave ${top.wave}, ${top.beaten} zombies beaten.`, 'roomsWon', { r: roomNumber(won[0]), a: top.wave, k: top.beaten }]
      : winner === 'draw'
      ? [`The Zombies duel is a draw: wave ${marks.blue.wave} each.`, 'duelDraw', { a: marks.blue.wave }]
      : [`${cap(w)} wins the Zombies duel: wave ${marks[w].wave} against ${marks[l].wave}.`, 'duelWon', { team: w, a: marks[w].wave, b: marks[l].wave }];
    for (const g of this.hub.games()) g.broadcast({ t: 'system', text: line[0], code: line[1], args: line[2] });
    // The evening's scoreboard: everyone who played in each room, a point per three waves of their team's mark (from the
    // wave it began at: none for waves nobody played).
    const h = this.host;
    if (h) {
      const winners = [];
      for (const t of st.order) {
        const names = [...st.sides[t].players];
        if (won.includes(t)) winners.push(...names);
        h.award(names, won.includes(t) ? names : [], h.wavePoints(Math.max(0, marks[t].wave - st.first + 1)));
      }
      h.history.push({ kind: this.inRooms ? 'rooms' : 'duel', at: now, winners });
      if (h.history.length > 50) h.history.shift();
      st.awards = this.dryAwards();
      h.keepAwards(this.inRooms ? 'rooms' : 'duel', st.awards);
    }
    this.hub.main.auth.log('duel_ended', null, { username: st.by, detail: `${st.kind} ${winner} ${st.order.map((t) => marks[t].wave).join('-')}` });
    this.send(now, true);
  }

  /** The dry awards of all its rooms together (server/dryAwards.mjs), with that tick under Part 2; each with the side they played on. */
  dryAwards() {
    const { order, sides } = this.state;
    const side = new Map();
    for (const t of order) {
      sides[t].dry?.zombies(sides[t].z);
      for (const n of sides[t].players) side.set(n, t);
    }
    const list = dryAwards('zombies', order.flatMap((t) => [...(sides[t].dry?.rows ?? [])]), { here: new Set(side.keys()), before: this.host?.part2.given });
    return list.map((a) => ({ ...a, team: side.get(a.name), color: null }));
  }

  /** ms the result shows: with dry awards on the hall's screen as long as after a team game, time to read them. */
  get resultMs() {
    return this.state?.awards?.length ? RESULTS_MS : RESULT_MS;
  }

  /** The result has shown: both rooms close, and every page in them goes back to the open world (where it stood). */
  close() {
    const st = this.state;
    if (!st) return;
    this.state = null; // first: a page reconnecting now goes to the open world
    for (const t of st.order) this.hub.dropHostRoom(st.sides[t].id, st.sides[t].game);
    for (const g of this.hub.games()) g.broadcast({ t: 'duel', duel: null });
  }

  /**
   * The game a page of `session` plays in while a duel is on: its team's room, whatever the page asked for. Null: not in
   * the duel (no duel, not on a team), or kept outside by the host's locked doors (the open world refuses it then).
   */
  route(session) {
    if (!this.state || !session || typeof session.username !== 'string') return null;
    if (this.inRooms && this.host?.shut(session)) return null; // first: nobody kept at the door takes a place in a room
    const side = this.sideOf(session.username, session.role ?? null);
    if (!side) return null;
    if (this.host?.shut(session)) return null;
    return this.state.sides[side].game;
  }

  /**
   * Everyone on a team who plays anywhere else (the open world, a players' room) is moved: their connection there ends
   * (4006, the duel's own close), their page connects again at once and route() puts it in their team's room. Their place
   * in the open world is kept by its leaving (game.mjs lastPos), the guns they carried here (back), their seat in a car
   * or a helicopter given up as on any leaving.
   */
  pull() {
    const st = this.state;
    if (!st || st.phase !== 'playing') return;
    const mine = new Set(this.games());
    for (const g of this.hub.games()) {
      if (mine.has(g)) continue;
      for (const [name, p] of g.players) {
        if (p.guard || p.pulled || !this.sideOf(name, p.role ?? null)) continue;
        p.pulled = true;
        if (g === this.hub.main) this.carried.set(name, { key: p.key, weapons: p.weapons ? [...p.weapons] : null, aloft: this.aloft(g, name, p) });
        cutOff(p, 4006, 'To the Zombies duel'); // src/net/client.ts: again at once, no "room closed" line
      }
    }
  }

  /**
   * `name` joined `game` (server/rooms.mjs joined, before its welcome). Back in the open world from a duel: put where the
   * open world had them (their page is still at Sparrenhof: told by a respawn there, as the host's bring does, not a
   * death), with the guns they carried. In a duel room: the live line after the welcome.
   */
  joined(name, game) {
    const c = this.carried.get(name);
    const p = game.players.get(name);
    if (game === this.hub.main && c && p && !this.sideOf(name, p.role ?? null)) {
      this.carried.delete(name);
      setImmediate(guard('duel.back', () => this.back(name, p, c)));
    }
    if (this.state && game !== this.hub.main && this.games().includes(game) && !c) this.carried.set(name, { key: p?.key, weapons: null });
    const side = this.state?.order.find((t) => this.state.sides[t].game === game) ?? null;
    if (side) this.state.sides[side].players.add(name);
    if (!this.state) return;
    // After the welcome (which clears the page's line): this game's line. In rooms: which one it is, and with whom.
    setImmediate(guard('duel.joined', () => {
      const q = game.players.get(name);
      if (!q || !this.state) return;
      game.send(q.ws, { t: 'duel', duel: this.view() });
      if (this.inRooms && side && this.state.phase === 'playing') game.send(q.ws, this.withWhom(side, name));
    }));
  }

  /** The line that tells `name` which room they are in and who else is (those in it, and those on their way to it). */
  withWhom(side, name) {
    const st = this.state;
    const names = [...st.members].filter(([n, t]) => t === side && n !== name && (st.sides[side].game.players.has(n) || st.coming.has(n))).map(([n]) => n).sort();
    const n = roomNumber(side);
    return names.length
      ? { t: 'system', text: `You are in room ${n}, with ${names.join(', ')}.`, code: 'roomsYours', args: { r: n, list: names.join(', ') } }
      : { t: 'system', text: `You are in room ${n}.`, code: 'roomsYour', args: { r: n } };
  }

  /**
   * Whether player `p` (`name`, in the open world `g`) was anywhere but on their own feet on a floor when the duel took
   * them: down, flying, in a drop or a parachute, in a car, on a bike or a horse, in a helicopter, or up in the air (more
   * than AIR over the relief and not on a floor of a home). Their place is then no place to come back to (back).
   */
  aloft(g, name, p) {
    const s = p.state;
    if (!s || !p.alive || s.flying || s.chute || g.dropping(p, Date.now()) || !g.onFoot(name) || g.bikeOf(name)) return true;
    return s.y - g.helis.floor(s.x, s.z) > AIR && !homeAt(s.x, s.z, s.y);
  }

  /**
   * A place on the ground near (x, z) for player `p` in the open world `g`, the server's own tests for a respawn there
   * (gather, bring): inside the edge that holds, no wall within a metre (game.free, which also keeps out of the
   * buildings' blocks), never inside a home they may not enter (gate.mayStand), clear of the cars. Under where they were
   * first, then rings round it; null when none (their usual spawn then).
   */
  groundNear(g, p, x, z) {
    const fence = g.fence();
    const cars = Object.values(g.cars);
    for (const [r, n] of RINGS) {
      for (let k = 0; k < n; k++) {
        const px = +(x + r * Math.sin((k / n) * Math.PI * 2)).toFixed(2);
        const pz = +(z + r * Math.cos((k / n) * Math.PI * 2)).toFixed(2);
        const py = g.helis.floor(px, pz);
        if (fence.inside(px, pz) && g.free(px, pz) && g.gate.mayStand(p, px, py, pz) && cars.every((c) => Math.hypot(px - c.x, pz - c.z) > 3)) return { x: px, y: py, z: pz };
      }
    }
    return null;
  }

  /**
   * `name` (player `p`) is back in the open world after a duel, with the guns they carried (`c`): where it had them when
   * they stood there on their own feet (a floor of a home they may enter included: join checked that); when they were
   * aloft (a drop, flying, in the air, in a seat, down) on the ground under that place or the nearest open ground to
   * it, else at their usual spawn. Never left hanging in the air, nor over a home they may not enter.
   */
  back(name, p, c) {
    const g = this.hub.main;
    if (g.players.get(name) !== p || !p.state) return; // gone again already
    const now = Date.now();
    const { x, y, z } = p.state;
    const at = c.aloft === false ? { x: +x.toFixed(2), y, z: +z.toFixed(2) } : this.groundNear(g, p, x, z);
    if (at) g.respawn(name, p, now, { spawn: 0, ...at, face: [at.x, at.z + 1] });
    else g.respawn(name, p, now); // nowhere near: the usual spawn (respawn's own pick, never into a home without its right)
    if (c.weapons && c.key === p.key && !g.modes.zombies) {
      p.weapons = new Set(c.weapons);
      g.send(p.ws, { t: 'weapons', list: [...p.weapons] });
    }
  }

  /** The live line: each team's wave (its best in the warm-up, its mark when out), the clock, the winner. */
  view(now = Date.now()) {
    const st = this.state;
    if (!st) return null;
    return {
      kind: st.kind, phase: st.phase, ...(st.first > 1 ? { first: st.first } : {}),
      ms: st.phase === 'done' ? Math.max(0, st.doneAt + this.resultMs - now) : Number.isFinite(st.until) ? Math.max(0, st.until - now) : 0,
      sides: st.order.map((t) => {
        const s = st.sides[t];
        const m = s.out ?? markOf(s.z);
        const row = { team: t, wave: m.wave, beaten: m.beaten, best: Math.max(s.best.wave, m.wave), out: !!s.out, players: s.game.players.size };
        if (st.kind !== 'rooms') return row;
        // Rooms: every zombie the room beat; in the break after it was caught the wave behind it, at the end its best.
        const mark = this.markFor(s);
        return { ...row, wave: st.phase === 'done' ? mark.wave : Math.max(m.wave, s.z?.horde.wave ?? 0), beaten: mark.beaten };
      }),
      ...(st.winner ? { winner: st.winner } : {}),
      ...(st.phase === 'done' && st.awards?.length ? { awards: st.awards } : {}),
    };
  }

  /** The line to every page in both rooms and the open world, when it changed (or every RESEND_MS). */
  send(now, force = false) {
    const st = this.state;
    if (!st) return;
    const v = this.view(now);
    const key = JSON.stringify({ ...v, ms: 0 });
    if (!force && key === st.sent && now - st.sentAt < RESEND_MS) return;
    st.sent = key;
    st.sentAt = now;
    for (const g of this.hub.games()) g.broadcast({ t: 'duel', duel: v });
  }

  /** Four times a second: the moves, the clock, a room whose game went (everyone gone), the final's mark, the line. */
  tick(now) {
    const st = this.state;
    const passed = Math.max(0, now - (this.tickAt ?? now));
    this.tickAt = now;
    if (!st) return;
    if (st.phase === 'done') {
      if (now >= st.doneAt + this.resultMs) this.close();
      return;
    }
    this.pull();
    if (this.host?.frozen) { // everyone frozen by the host: the clock waits, as the rooms' own games do (server/modes.mjs hold)
      st.until += passed;
      return this.send(now, now - st.sentAt >= 1000);
    }
    for (const t of st.order) {
      const s = st.sides[t];
      if (s.out || (s.z && s.game.modes.state.z === s.z)) continue;
      // The room's game stopped by itself (everyone in it gone for a while: modes.mjs tick).
      if (st.kind === 'final' && s.z) this.out(s, markOf(s.z), now);
      else if (st.kind === 'rooms' && s.z && s.game.players.size) {
        s.best = best(s.best, markOf(s.z));
        this.again(s, markOf(s.z), now);
      } else if (st.kind === 'warmup' && s.game.players.size) {
        s.best = best(s.best, markOf(s.z));
        this.run(s, now);
      }
      if (!this.state || st.phase !== 'playing') return;
    }
    if (st.minutes && now >= st.until) return this.end(this.rank(), now);
    if (st.kind === 'rooms' && !st.warned && st.minutes > 1 && st.until - now <= this.minute) {
      st.warned = true;
      for (const g of this.games()) g.modes.say('One minute left. The best wave counts.', 'roomsMinute', {});
    }
    this.check(now);
    if (st.phase === 'playing') this.send(now);
  }
}

const cap = (t) => t[0].toUpperCase() + t.slice(1);
/** 'r2' -> 2: a room by its number, as everyone calls it. */
const roomNumber = (id) => ROOM_SIDES.indexOf(id) + 1;
