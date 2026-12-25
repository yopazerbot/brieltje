import { CHURCH_LIFE, fromHand } from '../shared/churchLife.mjs';

/**
 * The candles on the stand in the village church and the rope that rings its smaller bell, in one game
 * (shared/churchLife.mjs). A page says `{ t: 'candle', i }` to light one and `{ t: 'rope' }` when it pulls; this checks it
 * and tells everyone the same (`candle` with how long it still burns, `rope`). Burnt out: `{ t: 'candle', out: [numbers] }`.
 * A page that joins gets the burning ones in its welcome.
 *
 * Neither hurts anyone or opens anything. What a forged or repeated message could do is make noise on every page (the rope)
 * and send everybody messages: broken access control (a missing check of the sender's place) and flooding. So:
 * - a candle is a whole number on the stand that isn't burning yet; so a full stand takes none, whoever asks;
 * - both only from a player who is alive, on their own feet, not held by the host or the police, and within reach of the
 *   stand or the rope where the server has them (never where the page says);
 * - one candle in `candleMs` a player; the bell once in `ropeMs` for everyone together, however many pull.
 * No name goes out with either: it would tell where someone stands.
 */
export class ChurchLife {
  /** `anchors`: the church's (shared/church.mjs makeChurch): the stand's and the rope's places in the game. */
  constructor(anchors) {
    this.anchors = anchors;
    /** candle number -> when it is burnt out (ms) */
    this.burning = new Map();
    /** When the bell may ring again (ms) */
    this.restUntil = 0;
  }

  /** The burning ones with the ms they still have, for a welcome. */
  list(now) {
    return [...this.burning].filter(([, until]) => until > now).map(([i, until]) => [i, until - now]);
  }

  /** Whether this player may do something with their hands at `spot` now. */
  within(game, name, player, spot) {
    const s = player.state;
    if (!spot || !s || !player.alive || !game.onFoot(name) || game.lan?.holds(player) || game.police?.holds(player)) return false;
    return fromHand(spot, s.x, s.y, s.z) <= CHURCH_LIFE.reach + CHURCH_LIFE.slack;
  }

  /** A page's message; true when it was taken (for the tests). */
  take(game, name, player, m, now) {
    if (m.t === 'candle') {
      const { i } = m;
      if (!Number.isInteger(i) || i < 0 || i >= CHURCH_LIFE.candles || (this.burning.get(i) ?? 0) > now) return false;
      if (now < (player.nextCandle || 0) || !this.within(game, name, player, this.anchors.stand)) return false;
      player.nextCandle = now + CHURCH_LIFE.candleMs;
      this.burning.set(i, now + CHURCH_LIFE.burnMs);
      game.broadcast({ t: 'candle', i, ms: CHURCH_LIFE.burnMs });
      return true;
    }
    if (m.t !== 'rope' || now < this.restUntil || !this.within(game, name, player, this.anchors.rope)) return false;
    this.restUntil = now + CHURCH_LIFE.ropeMs;
    game.broadcast({ t: 'rope' });
    return true;
  }

  /** Each tick: the burnt-out ones go dark, for everyone. */
  tick(game, now) {
    if (!this.burning.size) return;
    const out = [];
    for (const [i, until] of this.burning) if (now >= until) out.push(i);
    if (!out.length) return;
    for (const i of out) this.burning.delete(i);
    game.broadcast({ t: 'candle', out });
  }
}
