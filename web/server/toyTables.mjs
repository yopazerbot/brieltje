// The games people play together at a fixed place (Yoshi, 24 Dec 2026: "fun but in-theme things to include in the game for
// people to interact with"): the dart boards in the cafés. The server runs each game by the rules the page has too
// (shared/darts.mjs) and tells whoever is near how it stands; a page only says "I play", "my dart lands there", "I stop".
//
// - Remote forgery (playing at a board from across the village, or from a car): by the server's own position of them they
//   stand within REACH of its line, on their own feet, alive, not in the air, and no game mode is on.
// - Score forgery: no page sends a score. It sends where a dart lands, whole millimetres within FAR of the bull; the server
//   counts it, only when it is that player's throw. A changed page can throw well, as a good player can: a friendly game
//   with nothing to win.
// - Flooding: one message per EVERY ms per player and one dart per DART_MS, on top of the server's limits
//   (server/game.mjs handle). A refused one costs a look-up and gets no answer.
// - Holding a board: who walks off, sits in a car, goes down or leaves the game is out of it at the next tick, and whoever
//   doesn't throw for IDLE_MS when it is their turn too, so nobody keeps the others waiting.
// - Nothing from a page goes anywhere else: the place is looked up in a map of our own (never an object's prototype), and
//   what is sent on is the server's own state.

import { Darts, FAR } from '../shared/darts.mjs';
import { BOARDS, throwSpot } from '../shared/toyPlaces.mjs';

/** m from the line you may be to join and to throw, and to stay in the game; m around who hears of it. */
const REACH = 3.2;
const STAY = 5;
const HEAR = 30;
const EVERY = 80;
const DART_MS = 350;
const IDLE_MS = 60_000;
/** ms between looks at who has come near. */
const LOOK_MS = 500;

export class ToyTables {
  /** `game`: the game's players, onFoot, modes and send (server/game.mjs). */
  constructor(game) {
    this.game = game;
    this.tables = new Map();
    for (const b of BOARDS) {
      const [x, z] = throwSpot(b);
      this.tables.set(b.id, { id: b.id, x, z, floor: b.floor, game: new Darts(), told: new WeakSet(), look: 0, moved: 0 });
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

  /** A page's message `m`: { at: which place, do: 'join' | 'dart' | 'leave', x, y }. True when it did something. */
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
    if (!this.free(name, p) || !this.near(p, e, REACH)) return false;
    if (m.do === 'join') {
      if (e.game.find(name)) this.game.send(p.ws, this.state(e)); // joined twice: how it stands
      else if (!e.game.join(name)) return false;
      else {
        e.moved = now;
        this.tell(e);
      }
      return true;
    }
    if (m.do !== 'dart' || now < (p.dartAt ?? 0)) return false;
    if (!Number.isInteger(m.x) || !Number.isInteger(m.y) || Math.abs(m.x) > FAR || Math.abs(m.y) > FAR) return false;
    if (!e.game.throw(name, m.x, m.y, now)) return false;
    p.dartAt = now + DART_MS;
    e.moved = now;
    this.tell(e, [name, m.x, m.y]);
    return true;
  }

  /** Every tick: who has gone is out, the darts come out of the board, and who comes near hears how it stands. */
  tick(now) {
    for (const e of this.tables.values()) {
      if (e.game.players.length) {
        let changed = false;
        for (const q of [...e.game.players]) {
          const p = this.game.players.get(q.name);
          const asleep = e.game.thrower === q.name && now - e.moved > IDLE_MS;
          if (!p || asleep || !this.free(q.name, p) || !this.near(p, e, STAY)) changed = e.game.leave(q.name) || changed;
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

  state(e, dart) {
    return { t: 'toy', at: e.id, s: e.game.state(), ...(dart ? { e: dart } : {}) };
  }

  /** How it stands, to everyone near; `dart`: the one just thrown. */
  tell(e, dart) {
    const msg = this.state(e, dart);
    for (const p of this.game.players.values()) {
      if (!this.near(p, { ...e, floor: p.state?.y ?? 0 }, HEAR)) continue;
      e.told.add(p);
      this.game.send(p.ws, msg);
    }
  }
}
