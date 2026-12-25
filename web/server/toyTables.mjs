// The games people play together at a fixed place (Yoshi, 24 Dec 2026: "fun but in-theme things to include in the game for
// people to interact with"): the dart boards in the cafés, the pool table and the table football. The server runs each game
// by the rules the page has too (shared/darts.mjs, poolGame.mjs, kicker.mjs) and tells whoever is near how it stands; a page
// only says "I play", "my dart lands there", "I strike the white that way, that hard" or "my hands did this", "I stop".
//
// - Remote forgery (playing at a board from across the village, or from a car): by the server's own position of them they
//   stand within the game's reach, on their own feet, alive, not in the air, and no game mode is on.
// - Score forgery: no page sends a score, or where a ball ends up. It sends where a dart lands, whole millimetres within FAR
//   of the bull, or a shot's way, speed and height in whole numbers within a cue's reach; the server counts the dart, rolls
//   the balls itself, and only when it is that player's turn and everything lies still. Of the table football it sends how far
//   its hands pushed and turned, in whole numbers; the server has the ball, the men and the goals. A changed page can play
//   well, as a good player can: a friendly game with nothing to win.
// - Speed forgery (a rod faster than a hand, moves for frames long gone or far ahead): the server slides and turns a rod no
//   faster than a hand can, whatever the numbers say, plays each frame once, and takes no moves for frames it has played.
// - Flooding: one message per EVERY ms per player and one dart or shot per `pace` ms, on top of the server's limits
//   (server/game.mjs handle); hands at the rods HANDS a second, a few more after a hitch. A refused one costs a look-up and
//   gets no answer. What moves at the table football goes out once a tick, to whoever can see it, and not to a page that is
//   behind (server/backpressure.mjs).
// - CPU use (a shot is worked out step by step, 3 ms on average, 7 for a hard break): only one shot at a time per table, the
//   next one after its balls have come to rest as they are seen, and never more than 40 s of rolling (shared/pool.mjs). The
//   table football runs only while someone plays, at most 24 frames a tick (0.02 ms).
// - Holding a place: who walks off, sits in a car, goes down or leaves the game is out of it at the next tick, and whoever
//   doesn't play for `idle` ms when it is their turn too, so nobody keeps the others waiting.
// - Nothing from a page goes anywhere else: the place is looked up in a map of our own (never an object's prototype), and
//   what is sent on is the server's own state and numbers it has checked.

import { Darts, FAR } from '../shared/darts.mjs';
import { FPS, Kicker, movesOf } from '../shared/kicker.mjs';
import { Pool, shotOf } from '../shared/poolGame.mjs';
import { BOARDS, KICKERS, POOLS, sideAt, throwSpot } from '../shared/toyPlaces.mjs';

/** m around a game who hears of it; ms between a player's messages, and between looks at who has come near. */
const HEAR = 30;
const EVERY = 80;
const LOOK_MS = 500;
/** Hands at the rods: messages a second (a page sends 20), and how many at once after a hitch; m from which the ball is still seen; s without a hand on the rods, with two and alone, and you are out */
const HANDS = 24;
const HITCH = 12;
const SEE = 14;
const STILL = [60, 180];

/**
 * The games. `reach`: m from the place you may be to join and to play, `stay`: to stay in the game; `does`: what a page's
 * message calls a turn of it, one per `pace` ms; `up`: whose turn it is, or null; `idle`: ms they may take over it; `play`:
 * a turn out of a message, checked and played: what everyone hears of it, or null. `runs`: it never stands still (the table
 * football); `enter`: how one joins it, when their name isn't all there is to it; `asleep`: who has left their place.
 */
const KINDS = {
  darts: {
    make: () => new Darts(), reach: 3.2, stay: 5, does: 'dart', pace: 350, up: (g) => g.thrower, idle: () => 60_000,
    play(g, name, m, now) {
      if (!Number.isInteger(m.x) || !Number.isInteger(m.y) || Math.abs(m.x) > FAR || Math.abs(m.y) > FAR) return null;
      return g.throw(name, m.x, m.y, now) ? [name, m.x, m.y] : null;
    },
  },
  pool: {
    // Round the table's middle: its corners are 1.3 m from it, a player at one 0.3 m further. Alone nobody waits for you.
    make: () => new Pool(1 + Math.floor(Math.random() * 1e6)), reach: 2.6, stay: 4, does: 'shot', pace: 400, up: (g) => g.shooter, idle: (g) => (g.players.length > 1 ? 90_000 : 600_000),
    play(g, name, m, now) {
      const s = shotOf(m);
      return s && g.shoot(name, s, now) ? [name, m.x, m.y, m.v, m.top] : null;
    },
  },
  kicker: {
    // From the table's middle to a player at the rods it is 1 m. They get the side they stand on, by the server's own position.
    make: () => new Kicker(1 + Math.floor(Math.random() * 1e6)), reach: 2.4, stay: 3.2, runs: true,
    enter: (g, name, m, side) => g.join(name, m.l, side),
    asleep: (g, q) => g.f - g.stirred[q.side] > STILL[g.players.length > 1 ? 0 : 1] * FPS,
  },
};

export class ToyTables {
  /** `game`: the game's players, onFoot, modes and send (server/game.mjs). */
  constructor(game) {
    this.game = game;
    this.tables = new Map();
    const add = (id, kind, x, z, floor) => this.tables.set(id, { id, kind, x, z, floor, game: kind.make(), told: new WeakSet(), look: 0, moved: 0 });
    for (const b of BOARDS) add(b.id, KINDS.darts, ...throwSpot(b), b.floor);
    for (const b of POOLS) add(b.id, KINDS.pool, b.x, b.z, b.floor);
    for (const b of KICKERS) {
      add(b.id, KINDS.kicker, b.x, b.z, b.floor);
      this.tables.get(b.id).yaw = b.yaw;
    }
  }

  /** On their own feet and free to play. */
  free(name, p) {
    const s = p.state;
    return !!s && p.alive && !s.flying && !s.chute && this.game.onFoot(name) && !this.game.modes?.active;
  }

  near(p, e, reach) {
    const s = p.state;
    return !!s && Math.hypot(s.x - e.x, s.z - e.z) < reach && Math.abs(s.y - e.floor) < 1.2;
  }

  /** A page's message `m`: { at: which place, do: 'join' | 'leave' | 'dart' with x, y | 'shot' with x, y, v, top | 'rods' with f, v }. True when it did something. */
  hear(name, p, m, now) {
    const e = typeof m.at === 'string' ? this.tables.get(m.at) : null;
    if (e?.kind.runs && m.do === 'rods') return this.rods(e, name, p, m, now);
    if (!e || now < (p.toyAt ?? 0)) return false;
    p.toyAt = now + EVERY;
    if (m.do === 'leave') {
      if (!e.game.leave(name)) return false;
      e.moved = now;
      this.tell(e);
      return true;
    }
    const { kind } = e;
    if (!this.free(name, p) || !this.near(p, e, kind.reach)) return false;
    if (m.do === 'join') {
      if (e.game.find(name)) this.game.send(p.ws, this.state(e)); // joined twice: how it stands
      else if (!(kind.enter ? kind.enter(e.game, name, m, sideAt(e, p.state.x, p.state.z)) : e.game.join(name))) return false;
      else {
        e.moved = now;
        this.tell(e);
      }
      return true;
    }
    if (!kind.play || m.do !== kind.does || now < (p.playAt ?? 0)) return false;
    const did = kind.play(e.game, name, m, now);
    if (!did) return false;
    p.playAt = now + kind.pace;
    e.moved = now;
    this.tell(e, did);
    return true;
  }

  /** What a player's hands did at the table football. Where they are is not looked up each time: who isn't at the table is out of the game at the next tick. */
  rods(e, name, p, m, now) {
    if (!e.game.find(name)) return false;
    const h = (p.hands ??= { n: HITCH, at: now });
    h.n = Math.min(HITCH, h.n + (Math.max(0, now - h.at) * HANDS) / 1000);
    h.at = now;
    if (h.n < 1) return false;
    h.n--;
    const moves = movesOf(m);
    return !!moves && e.game.hear(name, moves);
  }

  /** Every tick: who has gone is out, the darts come out of the board or the balls lie still, the table football's ball rolls on, and who comes near hears how it stands. */
  tick(now) {
    for (const e of this.tables.values()) {
      if (e.game.players.length) {
        let changed = false;
        for (const q of [...e.game.players]) {
          const p = this.game.players.get(q.name);
          const asleep = e.kind.asleep ? e.kind.asleep(e.game, q) : e.kind.up(e.game) === q.name && now - e.moved > e.kind.idle(e.game);
          if (!p || asleep || !this.free(q.name, p) || !this.near(p, e, e.kind.stay)) changed = e.game.leave(q.name) || changed;
        }
        const went = e.game.step(now);
        if (changed || (went && !e.kind.runs)) {
          e.moved = now;
          this.tell(e);
        }
        if (went && e.kind.runs) this.shows(e);
      }
      if (now < e.look || !e.game.players.length) continue;
      e.look = now + LOOK_MS;
      for (const p of this.game.players.values()) {
        const here = this.near(p, { ...e, floor: p.state?.y ?? 0 }, HEAR);
        if (here && !e.told.has(p)) {
          e.told.add(p);
          this.game.send(p.ws, this.state(e));
        } else if (!here) e.told.delete(p);
      }
    }
  }

  /** All that moves at the table football, to whoever can see it. */
  shows(e) {
    const msg = { t: 'toy', at: e.id, k: e.game.shot() };
    for (const p of this.game.players.values()) if (!p.behind && this.near(p, { ...e, floor: p.state?.y ?? 0 }, SEE)) this.game.send(p.ws, msg);
  }

  state(e, did) {
    return { t: 'toy', at: e.id, s: e.game.state(), ...(did ? { e: did } : {}) };
  }

  /** How it stands, to everyone near; `did`: the turn just played. */
  tell(e, did) {
    const msg = this.state(e, did);
    for (const p of this.game.players.values()) {
      if (!this.near(p, { ...e, floor: p.state?.y ?? 0 }, HEAR)) continue;
      e.told.add(p);
      this.game.send(p.ws, msg);
    }
  }
}
