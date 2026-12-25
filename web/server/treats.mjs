// What a player carries from the Christmas market: a mug of hot chocolate, a waffle, a bag of smoutebollen, a candle or a
// bauble, taken at its counter on the church square, sipped or eaten on the way, put down again. Nothing costs anything and
// nothing is won with it: the server only keeps what everyone holds, so the others see it (shared/treats.mjs; the last field
// of a player's entry in a tick, shared/wire.mjs), and how much is left of it. A page says "I take that one", "a sip", "I
// put it down".
//
// - Remote forgery (a waffle taken from across the village, from a car, from under a parachute, in a game): by the server's
//   own position of them they stand at that very counter, at the square's height, on their own feet, alive; the market
//   stands (shared/calendar.mjs) and no game mode is on. A room of its own has none (game.mjs ROOM_REFUSED).
// - State forgery (a bottomless mug, a thing that doesn't exist, a number that breaks the others' pages): the message names
//   a whole number out of our own list, nothing else of it is read; the server counts what is left, a sip at a time, and
//   what goes out is its own count. A page reads it back through readTreat, which knows no other things.
// - Flooding: one message per EVERY ms and one sip per SIP ms, on top of the server's limits (game.mjs handle). A refused
//   one costs a look-up and gets no answer; nothing goes out but one number in the tick that is sent anyway.
// - Damage avoidance (nobody shoots who seems to hold a mug): holding one changes nothing of who can be hit; `armed` stays
//   what it was. And no gun and mug together: whoever shoots, throws or hits has put it down (ARMS).
// - Holding on to it for ever: gone as soon as they drive, ride, fly, drop or go down, when a game starts, and with the market.
import { marketAt } from '../shared/calendar.mjs';
import { TREATS } from '../shared/marketPeople.mjs';
import { atCounter, treatCode } from '../shared/treats.mjs';

/** ms between a player's messages, and between two sips or bites. */
const EVERY = 200;
const SIP = 1000;
/** m more round the counter than the page allows (they walk on, their last state is a moment old), and up or down from the square. */
const ROOM = 0.8;
const STEP = 1.2;
/** What takes both hands: whoever sends one of these holds nothing. */
export const ARMS = new Set(['shot', 'hit', 'vhit', 'vil', 'zhit', 'sphit', 'rocket', 'nade', 'boom', 'crack', 'glass', 'bauble', 'gl']);

export class Treats {
  /** `game`: its players, onFoot and modes (server/game.mjs); `ground(x, z)`: the square's height there. */
  constructor(game, ground) {
    this.game = game;
    this.ground = ground;
  }

  /** Whether they may hold something now: on their own feet, alive, in no game, while the market stands. */
  free(name, p, now) {
    const s = p.state;
    return !!s && p.alive && !s.flying && !s.chute && !p.drop && this.game.onFoot(name) && !this.game.modes?.active && marketAt(now);
  }

  /** A page's message `m`: { do: 'take' with at, a number in TREATS | 'sip' | 'down' }. True when it did something. */
  hear(name, p, m, now) {
    if (now < (p.treatAt ?? 0)) return false;
    p.treatAt = now + EVERY;
    if (m.do === 'down') return this.clear(p);
    if (!this.free(name, p, now)) return false;
    const h = p.treat;
    if (m.do === 'sip') {
      if (!h || h.left < 1 || now < h.next) return false;
      h.left--;
      h.next = now + SIP;
    } else if (m.do === 'take') {
      const of = Number.isInteger(m.at) ? TREATS[m.at] : null;
      const s = p.state;
      if (!of || !atCounter(of.stall, s.x, s.z, ROOM) || !(Math.abs(s.y - this.ground(s.x, s.z)) < STEP)) return false;
      p.treat = { item: m.at, left: of.n, next: 0 };
    } else return false;
    this.show(p);
    return true;
  }

  /** Nothing in their hands any more. */
  clear(p) {
    if (!p.treat) return false;
    p.treat = null;
    this.show(p);
    return true;
  }

  /** For the next tick: with their state, which a page that stands still sends no more (shared/wire.mjs playerFields). */
  show(p) {
    if (p.state) p.state.tr = treatCode(p.treat);
  }

  /** Every tick: whoever drives, falls, plays or finds the market gone holds nothing. */
  tick(now) {
    for (const [name, p] of this.game.players) if (p.treat && !this.free(name, p, now)) this.clear(p);
  }
}
