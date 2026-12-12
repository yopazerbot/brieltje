import { BAUBLES } from '../shared/baubles.mjs';

/**
 * The Christmas tree's baubles in a game (shared/baubles.mjs): which are broken, and until when. A page that shot one
 * (or caught some in its own blast) says `{ t: 'bauble', i: [numbers] }`; this checks it and tells everyone
 * `{ t: 'bauble', i, by }`. When their time is up they are whole again: `{ t: 'bauble', whole }`. A page that joins
 * gets the broken ones in its welcome (`baubles`).
 *
 * Scenery only: a bauble hurts nobody and opens nothing, so the worst a forged message can do is break baubles that
 * come back by themselves. Still it is held to what a real shot could do: numbers that are a bauble, from a player
 * who is alive, armed, out of the school grounds and the drop, on foot, within a gun's reach of the tree, who fired a
 * shot, a rocket or a grenade in the last seconds (the server saw it), at most one message per GAP; none while the
 * tree is down (Steal the flag) or in the paint look (paintball leaves them whole).
 */
export class Baubles {
  constructor() {
    /** bauble number -> when it is whole again (ms) */
    this.broken = new Map();
  }

  /** The broken ones, for a welcome. */
  list() {
    return [...this.broken.keys()];
  }

  /**
   * A page's message. `game`: the Game (its calm, inCar, modes, shownRules, broadcast). Returns the numbers broken
   * now (for the tests), or null when the message is turned down.
   */
  take(game, name, player, m, now) {
    const ids = m.i;
    if (!Array.isArray(ids) || ids.length < 1 || ids.length > BAUBLES.count) return null;
    if (!ids.every((i) => Number.isInteger(i) && i >= 0 && i < BAUBLES.count)) return null;
    if (!player.alive || !player.state?.armed || game.calm(player) || game.inCar(name)) return null;
    if (game.modes?.state?.kind === 'flag' || game.shownRules().paintball) return null;
    if (now < (player.nextBauble || 0)) return null;
    const s = player.state;
    if (Math.hypot(s.x - BAUBLES.tree.x, s.z - BAUBLES.tree.z) > BAUBLES.reach) return null;
    if (!firedLately(player, now)) return null;
    player.nextBauble = now + BAUBLES.gapMs;
    const fresh = [...new Set(ids)].filter((i) => !this.broken.has(i));
    if (!fresh.length) return [];
    for (const i of fresh) this.broken.set(i, now + BAUBLES.respawnMs);
    game.broadcast({ t: 'bauble', i: fresh, by: name });
    return fresh;
  }

  /** Each tick: the ones whose time is up are whole again, for everyone. */
  tick(game, now) {
    if (!this.broken.size) return;
    const whole = [];
    for (const [i, until] of this.broken) if (now >= until) whole.push(i);
    if (!whole.length) return;
    for (const i of whole) this.broken.delete(i);
    game.broadcast({ t: 'bauble', whole });
  }
}

/**
 * Whether the player fired lately, as the server saw it: a shot (its `shot` message sets nextShot to the moment after
 * it, a few seconds' leeway for the sniper's bullet in flight), a rocket (nextRocket: one load on), or a grenade of
 * theirs still to go off (thrown: the page breaks what its blast caught before it says `boom`).
 */
function firedLately(player, now) {
  if ((player.nextShot || 0) > now - 3000) return true;
  if ((player.nextRocket || 0) > now - 8000) return true;
  return (player.thrown ?? []).some((g) => now - g.at < 10_000);
}
