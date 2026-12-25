// The games people play together at a fixed place (Yoshi, 24 Dec 2026: "fun but in-theme things to include in the game for
// people to interact with"): the dart boards in the cafés and the pool table. The server runs each game by the rules the
// page has too (shared/darts.mjs, shared/poolGame.mjs) and tells whoever is near how it stands; a page only says "I play",
// "my dart lands there" or "I strike the white that way, that hard", "I stop".
//
// - Remote forgery (playing at a board from across the village, or from a car): by the server's own position of them they
//   stand within the game's reach, on their own feet, alive, not in the air, and no game mode is on.
// - Score forgery: no page sends a score, or where a ball ends up. It sends where a dart lands, whole millimetres within FAR
//   of the bull, or a shot's way, speed and height in whole numbers within a cue's reach; the server counts the dart, rolls
//   the balls itself, and only when it is that player's turn and everything lies still. A changed page can play well, as a
//   good player can: a friendly game with nothing to win.
// - Flooding: one message per EVERY ms per player and one dart or shot per `pace` ms, on top of the server's limits
//   (server/game.mjs handle). A refused one costs a look-up and gets no answer.
// - CPU use (a shot is worked out step by step, 3 ms on average, 7 for a hard break): only one shot at a time per table, the
//   next one after its balls have come to rest as they are seen, and never more than 40 s of rolling (shared/pool.mjs).
// - Holding a place: who walks off, sits in a car, goes down or leaves the game is out of it at the next tick, and whoever
//   doesn't play for `idle` ms when it is their turn too, so nobody keeps the others waiting.
// - Nothing from a page goes anywhere else: the place is looked up in a map of our own (never an object's prototype), and
//   what is sent on is the server's own state and numbers it has checked.

import { Darts, FAR } from '../shared/darts.mjs';
import { Pool, shotOf } from '../shared/poolGame.mjs';
import { BOARDS, POOLS, throwSpot } from '../shared/toyPlaces.mjs';

/** m around a game who hears of it; ms between a player's messages, and between looks at who has come near. */
const HEAR = 30;
const EVERY = 80;
const LOOK_MS = 500;

/**
 * The games. `reach`: m from the place you may be to join and to play, `stay`: to stay in the game; `does`: what a page's
 * message calls a turn of it, one per `pace` ms; `up`: whose turn it is, or null; `idle`: ms they may take over it; `play`:
 * a turn out of a message, checked and played: what everyone hears of it, or null.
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
};

export class ToyTables {
  /** `game`: the game's players, onFoot, modes and send (server/game.mjs). */
  constructor(game) {
    this.game = game;
    this.tables = new Map();
    const add = (id, kind, x, z, floor) => this.tables.set(id, { id, kind, x, z, floor, game: kind.make(), told: new WeakSet(), look: 0, moved: 0 });
    for (const b of BOARDS) add(b.id, KINDS.darts, ...throwSpot(b), b.floor);
    for (const b of POOLS) add(b.id, KINDS.pool, b.x, b.z, b.floor);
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

  /** A page's message `m`: { at: which place, do: 'join' | 'leave' | 'dart' with x, y | 'shot' with x, y, v, top }. True when it did something. */
  hear(name, p, m, now) {
    const e = typeof m.at === 'string' ? this.tables.get(m.at) : null;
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
      else if (!e.game.join(name)) return false;
      else {
        e.moved = now;
        this.tell(e);
      }
      return true;
    }
    if (m.do !== kind.does || now < (p.playAt ?? 0)) return false;
    const did = kind.play(e.game, name, m, now);
    if (!did) return false;
    p.playAt = now + kind.pace;
    e.moved = now;
    this.tell(e, did);
    return true;
  }

  /** Every tick: who has gone is out, the darts come out of the board or the balls lie still, and who comes near hears how it stands. */
  tick(now) {
    for (const e of this.tables.values()) {
      if (e.game.players.length) {
        let changed = false;
        for (const q of [...e.game.players]) {
          const p = this.game.players.get(q.name);
          const asleep = e.kind.up(e.game) === q.name && now - e.moved > e.kind.idle(e.game);
          if (!p || asleep || !this.free(q.name, p) || !this.near(p, e, e.kind.stay)) changed = e.game.leave(q.name) || changed;
        }
        if (e.game.step(now)) changed = true;
        if (changed) {
          e.moved = now;
          this.tell(e);
        }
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
