// Zombies in rooms for the players of tools/dev/match_sim.mjs: an evening's people dealt over two to four rooms
// (server/nightRooms.mjs, the deal the server uses), each room played on the server's own Zombies game with the server's
// own rules for a room that is caught (server/duel.mjs again: two waves back with a rifle and coins). The rooms never
// touch each other, so each is a match of its own; the same waves come in all of them, as on the night.
//
//   cd web && node ../tools/dev/match_sim.mjs --mode rooms --players 30 --minutes 20 --seeds 12 [--rooms 4]
//        [--place sparrenhof] [--deal even|random]  (even: who plays well is known, as after a few games; random: nobody is)
//
// What it says beside what a group in Zombies gets (match_zombies.mjs): each evening's rooms with their best waves, how
// far apart they end, how often a room was caught and whether it got past its mark again, and the longest a player waits.
import { dice } from './match_world.mjs';
import { ZombieMode } from './match_zombies.mjs';

/** An evening's people over its rooms: a list of kinds a room. */
export async function dealt(world, cfg, seed) {
  const { dealRooms, ROOM_SIDES, roomsFor } = await world.from('server/nightRooms.mjs');
  const [b, a] = cfg.mix;
  const n = cfg.players;
  const good = { beginner: 0, average: 1, good: 2 };
  const people = Array.from({ length: n }, (_, i) => (i < Math.round(n * b) ? 'beginner' : i < Math.round(n * (b + a)) ? 'average' : 'good'))
    .map((kind, i) => ({ name: `p${i}`, kind, points: cfg.deal === 'random' ? 0 : good[kind] }));
  const order = ROOM_SIDES.slice(0, roomsFor(n, cfg.rooms || null));
  const to = dealRooms(people, order, dice(seed * 31 + 7));
  return order.map((id) => people.filter((p) => to.get(p.name) === id).map((p) => p.kind));
}

export class RoomMode extends ZombieMode {
  start() {
    const { game, cfg, clock, duelRules: { Duel, GATHER_MS } } = this.m;
    const now = clock.now();
    const side = { team: 'r1', game, z: null, runs: 0, best: { wave: 0, beaten: 0 }, before: 0, out: null, outAt: 0, players: new Set() };
    // The server's own duel with this one room in it: no pages to move, no other rooms to tell.
    const duel = (this.duel = Object.create(Duel.prototype));
    this.side = side;
    this.sum = {};
    this.runs = [];
    this.until = now + GATHER_MS + (cfg.minutes ?? 20) * 60_000;
    Object.assign(duel, {
      hub: { main: game, games: () => [game], duel }, carried: new Map(), minute: 60_000,
      state: {
        kind: 'rooms', minutes: cfg.minutes ?? 20, look: cfg.look, by: 'host', arena: this.m.arenaOf(cfg.place), seed: cfg.evening, started: now, until: this.until, first: 1, from: null,
        phase: 'playing', doneAt: 0, winner: null, order: ['r1'], members: new Map(), sides: { r1: side }, sent: '', sentAt: 0, host: true, coming: new Map(), warned: false,
      },
      run: (s, at, until = null, from = null) => {
        const mark = s.z ? { wave: s.z.horde.reached, best: s.best.wave } : null;
        if (mark) this.keep();
        Duel.prototype.run.call(duel, s, at, until, from);
        this.runs.push({ at: (at - this.m.start) / 1000, from: from?.wave ?? 1, after: mark?.wave ?? 0, best: mark?.best ?? 0, passed: null });
        this.z = s.z;
        this.watch();
      },
    });
    duel.run(side, now);
    const pts = this.m.bots.map((b) => b.p.state);
    this.home = [pts.reduce((s, p) => s + p.x, 0) / pts.length, pts.reduce((s, p) => s + p.z, 0) / pts.length];
  }
  /** The run that ends: its counts a player, before the next one starts at nothing. */
  keep() {
    const { z } = this;
    for (const b of this.m.bots) {
      const s = (this.sum[b.name] ??= { beaten: 0, downs: 0, helps: 0 });
      s.beaten += z.horde.beaten[b.name] ?? 0;
      s.downs += z.downs[b.name] ?? 0;
      s.helps += z.helps[b.name] ?? 0;
    }
    this.w = null;
    this.targets.clear();
    this.up = [];
  }
  over() {
    return this.m.clock.now() >= this.until;
  }
  event(e, now) {
    super.event(e, now);
    // A wave past the best the room had when it was caught: it got further again.
    const run = this.runs.at(-1);
    if (e.type === 'wave' && run && run.passed === null && run.after && e.wave > run.best) run.passed = (now - this.m.start) / 1000 - run.at;
    if (e.type === 'wave') this.bests ??= [];
    if (e.type === 'wave') this.bests.push([(now - this.m.start) / 1000, e.wave]);
  }
  result() {
    const r = super.result();
    const mark = this.duel.markFor(this.side);
    r.zombies.players.forEach((p, i) => {
      const s = this.sum[this.m.bots[i].name];
      if (s) (p.beaten += s.beaten), (p.downs += s.downs), (p.helps += s.helps);
    });
    this.m.bots.forEach((b, i) => (b.stats.tags = r.zombies.players[i].beaten));
    const by = (min) => Math.max(0, ...(this.bests ?? []).filter(([s]) => s <= min * 60).map(([, w]) => w));
    Object.assign(r.zombies, { caught: this.runs.length > 1, best: mark.wave, all: mark.beaten, runs: this.runs.slice(1), by: { 10: by(10), 15: by(15), 20: by(20) } });
    r.score = [mark.wave, 0];
    return r;
  }
}

/** The evenings together: `ms` a match a room, each with its evening's seed (`evening`) and room number. */
export function roomsSummary(ms) {
  const mean = (a) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : NaN);
  const evenings = [...new Set(ms.map((m) => m.evening))].map((e) => ms.filter((m) => m.evening === e).sort((a, b) => a.room - b.room));
  const passes = (a, b) => a.best > b.best || (a.best === b.best && a.all > b.all);
  const runs = ms.flatMap((m) => m.zombies.runs);
  // A room caught in the last two minutes has no time left to get past anything: not counted.
  const timed = ms.flatMap((m) => m.zombies.runs.filter((r) => r.at < m.zombies.s - 120));
  const back = timed.filter((r) => r.passed !== null).map((r) => r.passed);
  return {
    evenings: evenings.length, rooms: mean(evenings.map((e) => e.length)),
    best: evenings.map((e) => e.map((m) => m.zombies.best)), beaten: evenings.map((e) => e.map((m) => m.zombies.all)),
    apart: mean(evenings.map((e) => Math.max(...e.map((m) => m.zombies.best)) - Math.min(...e.map((m) => m.zombies.best)))),
    level: evenings.filter((e) => e.filter((m) => !e.some((x) => passes(x.zombies, m.zombies))).length > 1).length,
    // How sure the winner was: the room ahead after 10 minutes is the one that wins (its share of the evenings).
    early: mean(evenings.map((e) => {
      const half = e.reduce((a, b) => (b.zombies.by[10] > a.zombies.by[10] ? b : a));
      return e.every((x) => !passes(x.zombies, half.zombies)) ? 1 : 0;
    })),
    wave: { 10: mean(ms.map((m) => m.zombies.by[10])), 15: mean(ms.map((m) => m.zombies.by[15])), 20: mean(ms.map((m) => m.zombies.by[20])) },
    caught: runs.length / ms.length, rarely: ms.filter((m) => !m.zombies.runs.length).length / ms.length, first: mean(ms.filter((m) => m.zombies.runs.length).map((m) => m.zombies.runs[0].at)) / 60,
    again: timed.length ? back.length / timed.length : NaN, againS: mean(back), caughtAt: ms.map((m) => m.zombies.runs.map((r) => [r.after, r.from, Math.round(r.at), r.passed === null ? null : Math.round(r.passed)])),
  };
}

export function printRooms(r) {
  const n = (v, d = 1) => (Number.isFinite(v) ? v.toFixed(d) : '-');
  const p = (v) => (Number.isFinite(v) ? `${Math.round(v * 100)}%` : '-');
  console.log(`  rooms: best wave after 10, 15, 20 min ${n(r.wave[10])}, ${n(r.wave[15])}, ${n(r.wave[20])}; an evening's rooms end ${n(r.apart)} waves apart, ${r.level} of ${r.evenings} level at the top, ahead after 10 min and wins ${p(r.early)}`);
  console.log(`  caught ${n(r.caught)} times a room (never ${p(r.rarely)}), the first after ${n(r.first)} min; past its best again ${p(r.again)}, after ${n(r.againS, 0)} s`);
  console.log(`  ${r.best.map((e) => e.join(' ')).join(' | ')}`);
}
