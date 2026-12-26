// The games people play together at a fixed place (Yoshi, 24 Dec 2026: "fun but in-theme things to include in the game for
// people to interact with"): the dart boards in the cafés, the pool table, the table football, the drums and the keyboard on
// the stage of the Sparrenhof, the switch for the party beside it and its dance floor. The server runs each game by the rules
// the page has too (shared/darts.mjs, poolGame.mjs, kicker.mjs, party.mjs, danceFloor.mjs) and tells whoever is near how it stands; a page only says "I
// play", "my dart lands there", "I strike the white that way, that hard" or "my hands did this", "I stop". Of an instrument
// it passes on what is played (shared/band.mjs), nothing else.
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
// - Noise for others (flooding with sounds): only whoever the server has at the instrument, and is there by its own position
//   of them, is heard; `sounds` a second, about what two hands and two feet can do, and WORDS messages. Which drum or key, how
//   hard and how long since the last one are whole numbers within their range, or nothing of the message goes on; no page can
//   send a sound itself, only name one that every page has. How loud it gets for whoever hears it is their own page's affair,
//   capped there whatever comes in, and a key that is never let go of ends there by itself (src/toys/bandSound.ts, keys.ts).
// - A light that flashes (dangerous for some), or a party switched on and off to plague others: the switch says on or off, no
//   more, and turns once in PULL_MS whoever pulls it (shared/party.mjs); every page fades its light in and out over seconds.
//   The party ends by itself, and at once when a game mode starts; anyone in the hall can end it.
// - Position forgery (a dancer somewhere else, a guest called through a wall): a page says "I dance, number 3" and nothing of
//   where. The server takes the player's own place as it has it, picks the guest who comes and the spot they come to, on
//   the open floor only. Who walks a step away, or a party that ends, ends the dance; DANCERS at once, a new dance twice a
//   second at most. The guests who are up for the party are no target (server/game.mjs villagersHit).
// - The hidden party in the church (shared/churchParty.mjs) goes by the same rules, with three of its own. Position forgery:
//   by the server's own position whoever pulls stands behind the altar, not only near it. Griefing and noise for others: it
//   ends when nobody has been in the church for a minute by the server's own list, and a page can't say who is greeted.
//   Broken access control: only the host page keeps it shut (server/host.mjs `churchParty`, the admin's session); a page
//   that asks meanwhile is told so once a second at most, and nobody else hears of it.
// - Holding a place: who walks off, sits in a car, goes down or leaves the game is out of it at the next tick, and whoever
//   doesn't play for `idle` ms when it is their turn too, so nobody keeps the others waiting. A game that is won stands for
//   half a minute; when none of its players asks for another by then, they are out of it and the place is free.
// - The café's regular (shared/regular.mjs), who plays against whoever is alone at a board or the pool table: the server has
//   them throw and strike, by its own dice, and a page can only say that it would rather play alone or have them back (`do:
//   'regular'` with on 0 or 1, taken from the one player in that game, twice a second at most). So nobody can have them miss
//   (parameter tampering), play for them (forgery: their name is none a player can have) or have the server work out more
//   than one shot of theirs every few seconds (CPU use). They never keep a place: whoever comes gets theirs, and they are
//   out of the game with the last player. There is nothing to win from them.
// - Nothing from a page goes anywhere else: the place is looked up in a map of our own (never an object's prototype), and
//   what is sent on is the server's own state and numbers it has checked.

import { playedOf, Seat, SOUNDS as ATONCE } from '../shared/band.mjs';
import { behindAltar, CHURCH_AT, CHURCH_FLOOR, CHURCH_HEARD, CHURCH_SWITCH, ChurchParty, inChurch } from '../shared/churchParty.mjs';
import { DanceFloor } from '../shared/danceFloor.mjs';
import { Darts, FAR } from '../shared/darts.mjs';
import { FPS, Kicker, movesOf } from '../shared/kicker.mjs';
import { Party } from '../shared/party.mjs';
import { ALL, DOOR, FLOOR } from '../shared/partyGuests.mjs';
import { Pool, shotOf } from '../shared/poolGame.mjs';
import { Regular, REGULAR } from '../shared/regular.mjs';
import { BOARDS, DRUMS, KEYBOARDS, KICKERS, POOLS, sideAt, SWITCHES, throwSpot } from '../shared/toyPlaces.mjs';

/** m around a game who hears of it; ms between a player's messages, and between looks at who has come near. */
const HEAR = 30;
const EVERY = 80;
const LOOK_MS = 500;
/** Hands at the rods: messages a second (a page sends 20), and how many at once after a hitch; m from which the ball is still seen; s without a hand on the rods, with two and alone, and you are out */
const HANDS = 24;
const HITCH = 12;
const SEE = 14;
const STILL = [60, 180];
/** At an instrument: messages a second (a page sends 11), with how many at once after a hitch; s without a sound, and the place is free again */
const WORDS = [14, 8];
const SILENT = 180;

/**
 * The games. `reach`: m from the place you may be to join and to play, `stay`: to stay in the game; `does`: what a page's
 * message calls a turn of it, one per `pace` ms; `up`: whose turn it is, or null; `idle`: ms they may take over it; `play`:
 * a turn out of a message, checked and played: what everyone hears of it, or null. `runs`: it never stands still (the table
 * football); `enter`: how one joins it, when their name isn't all there is to it; `asleep`: who has left their place.
 * `regular`: somebody of the café plays against whoever is alone (shared/regular.mjs), and how their turn goes: what
 * everyone hears of it.
 * `again`: ms after which who is near hears once more how it stands. `rests`: nobody plays, but it goes on for whoever comes near; `heard`: m around it who hears of it, when that isn't HEAR.
 * `from`: whether somebody at (x, z) can get at it from there; `shut`: the host keeps it shut.
 * `notes`: an instrument, and which (shared/band.mjs playedOf); `sits`: m from its middle to be heard; `sounds`: how many a
 * second, and at once after a hitch.
 */
const KINDS = {
  darts: {
    make: () => new Darts(), reach: 3.2, stay: 5, does: 'dart', pace: 350, up: (g) => g.thrower, idle: () => 60_000,
    play(g, name, m, now) {
      if (!Number.isInteger(m.x) || !Number.isInteger(m.y) || Math.abs(m.x) > FAR || Math.abs(m.y) > FAR) return null;
      return g.throw(name, m.x, m.y, now) ? [name, m.x, m.y] : null;
    },
    regular: 'darts', turn: (g, a, now) => (g.throw(REGULAR, a[0], a[1], now) ? [REGULAR, ...a] : null),
  },
  pool: {
    // Round the table's middle: its corners are 1.3 m from it, a player at one 0.3 m further. Alone nobody waits for you.
    make: () => new Pool(1 + Math.floor(Math.random() * 1e6)), reach: 2.6, stay: 4, does: 'shot', pace: 400, up: (g) => g.shooter, idle: (g) => (g.players.length > 1 ? 90_000 : 600_000),
    play(g, name, m, now) {
      const s = shotOf(m);
      return s && g.shoot(name, s, now) ? [name, m.x, m.y, m.v, m.top] : null;
    },
    regular: 'pool', turn: (g, a, now) => (g.shoot(REGULAR, shotOf(a), now) ? [REGULAR, a.x, a.y, a.v, a.top] : null),
  },
  kicker: {
    // From the table's middle to a player at the rods it is 1 m. They get the side they stand on, by the server's own position.
    make: () => new Kicker(1 + Math.floor(Math.random() * 1e6)), reach: 2.4, stay: 3.2, runs: true,
    enter: (g, name, m, side) => g.join(name, m.l, side),
    asleep: (g, q) => g.f - g.stirred[q.side] > STILL[g.players.length > 1 ? 0 : 1] * FPS,
  },
  drums: {
    // From the middle of the kit to the stool it is 0.5 m, to where one walks up to it 1.3 at most.
    make: () => new Seat('drums'), reach: 2.6, stay: 3.2, notes: 'drums', sits: 1.4, sounds: [26, 3 * ATONCE], // (a page plays at most 24)
    enter: (g, name, m, side, now) => g.join(name, now),
    asleep: (g, q, now) => now - g.last > SILENT * 1000,
  },
  keys: {
    // Behind it one stands 0.56 m from its middle. A key goes down and up again: two for each (a page sends at most 30).
    make: () => new Seat('keys'), reach: 2.6, stay: 3.2, notes: 'keys', sits: 1.4, sounds: [34, 4 * ATONCE],
    enter: (g, name, m, side, now) => g.join(name, now),
    asleep: (g, q, now) => now - g.last > SILENT * 1000,
  },
  party: {
    // From the switch on the wall to whoever pulls it: an arm's length and a step. Nobody stays at it.
    make: () => new Party(), reach: 1.6, does: 'party', pace: 1000,
    play: (g, name, m, now) => ((m.on === 0 || m.on === 1) && g.pull(m.on === 1, now) ? [name] : null),
    rests: (g, now) => g.awake(now),
  },
  dance: {
    // The hall's floor, for as long as the party is on. They dance where the server has them; a step away from there is walking off.
    make: () => new DanceFloor(null), reach: FLOOR.r, stay: FLOOR.r + 1, does: 'dance', pace: 450,
    enter: (g, name, m, side, now, s) => g.join(name, m.d, s, now),
    play: (g, name, m, now) => (g.dance(name, m.d, now) ? [name] : null),
    asleep: (g, q, now, s) => Math.hypot(s.x - q.x, s.z - q.z) > 1.3,
  },
};
KINDS.church = {
  // (a page that was busy for a second as it began would stay that far behind the others: it dances with them again)
  ...KINDS.party, make: () => new ChurchParty(), heard: CHURCH_HEARD, again: 4000,
  from: (x, z) => behindAltar(x, z, 0.35),
  shut: (game) => game.host?.churchShut === true,
};
KINDS.churchDance = { ...KINDS.dance, make: () => new DanceFloor(null, CHURCH_FLOOR.free), reach: CHURCH_FLOOR.r, stay: CHURCH_FLOOR.r + 1 };

/** Takes `cost` out of `p`'s bucket `key`, which fills up by `rate` a second to `most`; false when there isn't that much in it. */
function pours(p, key, [rate, most], cost, now) {
  const b = (p[key] ??= { n: most, at: now });
  b.n = Math.min(most, b.n + (Math.max(0, now - b.at) * rate) / 1000);
  b.at = now;
  if (b.n < cost) return false;
  b.n -= cost;
  return true;
}

export class ToyTables {
  /** `game`: the game's players, onFoot, modes and send (server/game.mjs). */
  constructor(game) {
    this.game = game;
    this.tables = new Map();
    const add = (id, kind, x, z, floor) => this.tables.set(id, { id, kind, x, z, floor, game: kind.make(), regular: kind.regular ? new Regular(kind.regular) : null, told: new WeakSet(), look: 0, moved: 0 });
    for (const b of BOARDS) add(b.id, KINDS.darts, ...throwSpot(b), b.floor);
    for (const b of POOLS) add(b.id, KINDS.pool, b.x, b.z, b.floor);
    for (const b of KICKERS) {
      add(b.id, KINDS.kicker, b.x, b.z, b.floor);
      this.tables.get(b.id).yaw = b.yaw;
    }
    for (const b of DRUMS) add(b.id, KINDS.drums, b.x, b.z, b.floor);
    for (const b of KEYBOARDS) add(b.id, KINDS.keys, b.x, b.z, b.floor);
    for (const b of SWITCHES) add(b.id, KINDS.party, b.x, b.z, b.floor);
    this.party = this.tables.get(SWITCHES[0].id).game;
    add(FLOOR.id, KINDS.dance, FLOOR.x, FLOOR.z, FLOOR.floor);
    this.tables.get(FLOOR.id).game.guests = this.party.guests;
    add(CHURCH_SWITCH.id, KINDS.church, CHURCH_SWITCH.x, CHURCH_SWITCH.z, CHURCH_SWITCH.floor);
    const church = this.tables.get(CHURCH_SWITCH.id).game;
    church.inside = () => this.inChurch();
    add(CHURCH_FLOOR.id, KINDS.churchDance, CHURCH_FLOOR.x, CHURCH_FLOOR.z, CHURCH_FLOOR.floor);
    this.tables.get(CHURCH_FLOOR.id).game.guests = { get on() { return church.dances; } };
  }

  /** Who is in the church, by where the server has them: not on its roof, not over it. */
  inChurch() {
    const here = [];
    for (const [name, { state: s, alive }] of this.game.players) if (s && alive && s.y > CHURCH_AT.ground - 1 && s.y < CHURCH_AT.ground + 5 && inChurch(s.x, s.z)) here.push({ name, x: s.x, z: s.z });
    return here;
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

  /** A page's message `m`: { at: which place, do: 'join' (with regular 1: against the café's regular as long as they are alone) | 'leave' | 'regular' with on | 'dart' with x, y | 'shot' with x, y, v, top | 'rods' with f, v | 'notes' with v | 'party' with on | 'dance' with d }. True when it did something. */
  hear(name, p, m, now) {
    const e = typeof m.at === 'string' ? this.tables.get(m.at) : null;
    if (e?.kind.runs && m.do === 'rods') return this.rods(e, name, p, m, now);
    if (e?.kind.notes && m.do === 'notes') return this.notes(e, name, p, m, now);
    if (!e || now < (p.toyAt ?? 0)) return false;
    p.toyAt = now + EVERY;
    if (m.do === 'leave') {
      if (!e.game.leave(name)) return false;
      if (e.regular && !e.game.players.some((q) => q.name !== REGULAR)) e.regular.part(e.game);
      e.moved = now;
      this.tell(e);
      return true;
    }
    const { kind } = e;
    if (!this.free(name, p) || !this.near(p, e, kind.reach)) return false;
    if (m.do === 'regular') {
      // Rather alone, or with the café's regular after all: up to whoever has the game to themselves.
      const { regular, game } = e;
      if (!regular || !game.find(name) || now < (p.regularAt ?? 0) || (m.on !== 0 && m.on !== 1) || !(m.on ? regular.meet(game) : regular.part(game))) return false;
      p.regularAt = now + 500;
      e.moved = now;
      this.tell(e);
      return true;
    }
    if (m.do === 'join') {
      if (e.game.find(name)) {
        // There already: another game once this one is over, and else only how it stands.
        if (e.game.again?.(name, now)) {
          if (m.regular === 1) e.regular?.meet(e.game);
          e.moved = now;
          this.tell(e);
        } else this.game.send(p.ws, this.state(e));
      } else if ((e.regular?.part(e.game), !(kind.enter ? kind.enter(e.game, name, m, sideAt(e, p.state.x, p.state.z), now, p.state) : e.game.join(name)))) return false;
      else {
        // Alone at it: somebody of the café gets up and comes. For another player they make room, above.
        if (m.regular === 1) e.regular?.meet(e.game);
        e.moved = now;
        this.tell(e);
      }
      return true;
    }
    if (!kind.play || m.do !== kind.does || now < (p.playAt ?? 0) || (kind.from && !kind.from(p.state.x, p.state.z))) return false;
    if (kind.shut?.(this.game)) {
      p.playAt = now + kind.pace;
      this.game.send(p.ws, { ...this.state(e), shut: 1 });
      return false;
    }
    const did = kind.play(e.game, name, m, now);
    if (!did) return false;
    p.playAt = now + kind.pace;
    e.moved = now;
    this.tell(e, did);
    return true;
  }

  /** What a player's hands did at the table football. Where they are is not looked up each time: who isn't at the table is out of the game at the next tick. */
  rods(e, name, p, m, now) {
    if (!e.game.find(name) || !pours(p, 'hands', [HANDS, HITCH], 1, now)) return false;
    const moves = movesOf(m);
    return !!moves && e.game.hear(name, moves);
  }

  /** What a player plays on an instrument: on to everyone near but themselves, and not to a page that is behind. */
  notes(e, name, p, m, now) {
    const { kind, game } = e;
    if (!game.find(name) || !pours(p, 'words', WORDS, 1, now)) return false;
    const v = playedOf(m, kind.notes);
    if (!v || !this.near(p, e, kind.sits) || !pours(p, 'sounds', kind.sounds, v.length / 3, now) || !game.play(name, v, now)) return false;
    const msg = { t: 'toy', at: e.id, e: [name, v] };
    for (const q of this.game.players.values()) if (q !== p && !q.behind && this.near(q, { ...e, floor: q.state?.y ?? 0 }, HEAR)) this.game.send(q.ws, msg);
    return true;
  }

  /** Every tick: who has gone is out, the darts come out of the board or the balls lie still, the table football's ball rolls on, and who comes near hears how it stands. */
  tick(now) {
    this.door(now);
    for (const e of this.tables.values()) {
      if (e.game.on && (this.game.modes?.active || e.kind.shut?.(this.game)) && e.game.stop(now)) this.tell(e); // no party while a team game is fought, or when the host wants none
      const rests = e.kind.rests?.(e.game, now);
      if (e.game.players.length || rests) {
        let changed = false;
        for (const q of [...e.game.players]) {
          if (e.regular && q.name === REGULAR) continue;
          const p = this.game.players.get(q.name);
          const asleep = e.kind.asleep ? !p?.state || e.kind.asleep(e.game, q, now, p.state) : e.kind.up(e.game) === q.name && now - e.moved > e.kind.idle(e.game);
          if (!p || asleep || !this.free(q.name, p) || !this.near(p, e, e.kind.stay)) changed = e.game.leave(q.name) || changed;
        }
        if (changed && e.regular && !e.game.players.some((q) => q.name !== REGULAR)) e.regular.part(e.game);
        const turn = e.regular?.act(e.game, now), did = turn && e.kind.turn(e.game, turn, now);
        if (did) {
          e.moved = now;
          this.tell(e, did);
        }
        const went = e.game.step(now);
        if (changed || (went && !e.kind.runs)) {
          e.moved = now;
          this.tell(e);
        }
        if (went && e.kind.runs) this.shows(e);
      }
      if (e.kind.again && e.game.on && now - Math.max(e.moved, e.said ?? 0) >= e.kind.again) {
        e.said = now;
        this.tell(e);
      }
      if (now < e.look || !(e.game.players.length || rests)) continue;
      e.look = now + LOOK_MS;
      for (const p of this.game.players.values()) {
        const here = this.near(p, { ...e, floor: p.state?.y ?? 0 }, e.kind.heard ?? HEAR);
        if (here && !e.told.has(p)) {
          e.told.add(p);
          this.game.send(p.ws, this.state(e));
        } else if (!here) e.told.delete(p);
      }
    }
  }

  /** The guests on their way to the dance floor or back find the hall's door open: when somebody shut it, it opens for them. */
  door(now) {
    const { party, game } = this;
    if (!party.awake(now) || now < (this.doorAt ?? 0)) return;
    this.doorAt = now + 600;
    const ms = party.guests.at(now);
    if (ms > 4000 && ms < ALL && !party.guests.stays(now) && game.doorNow?.(DOOR) === false) game.zombieDoor(DOOR, game.doorDir?.[DOOR] ?? 1);
  }

  /** Whether guest `g` (shared/partyGuests.mjs) is up from table for the party at `now`. */
  isUp(g, now) {
    return this.party.guests.at(now) > g.start * 1000;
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
      if (!this.near(p, { ...e, floor: p.state?.y ?? 0 }, e.kind.heard ?? HEAR)) continue;
      e.told.add(p);
      this.game.send(p.ws, msg);
    }
  }
}
