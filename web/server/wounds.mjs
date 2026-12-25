// Who hurt whom a moment ago, for two things in the games between teams, both the server's own count (game.mjs damage):
//
// - An assist: someone else brings down a player you took ASSIST.least health or more from in the last ASSIST.ms: some
//   points of your own (never the team's score, never a kill). In every fight between players, not only the teams' games.
// - Mending: in a team game (the teams game, Steal the flag, Attack and defend) health comes back slowly once you are out of
//   the fight, MEND.after ms after you were last hurt or last hit someone, to MEND.to and no further: the first-aid boxes
//   and a fresh start keep their worth. Not in Zombies and not in free play.
//
// Nothing here comes from a page: the hits are the ones the server already accepted, the clock is the server's. Attack
// classes: damage and score forgery (no message feeds it), score farming between friends (an assist needs a real kill by
// a third player, and pays half of one), healing abuse (no healing while hurt or hitting, a cap, never for the downed).

export const ASSIST = Object.freeze({ least: 30, ms: 10_000, points: 50 });
export const MEND = Object.freeze({ after: 6000, to: 70, per: 8, tellMs: 250 });

export class Wounds {
  constructor() {
    /** The wounded player's own object -> Map(attacker's name -> { key, amount, at }): gone with them */
    this.of = new WeakMap();
  }

  /** `name` (player `by`) took `amount` health from `target`. */
  hit(target, name, by, amount, now) {
    if (!target || !by || target === by || !(amount > 0)) return;
    let list = this.of.get(target);
    if (!list) this.of.set(target, (list = new Map()));
    const w = list.get(name);
    if (w && w.key === by.key && now - w.at <= ASSIST.ms) {
      w.amount += amount;
      w.at = now;
    } else list.set(name, { key: by.key, amount, at: now });
  }

  /**
   * `target` was brought down by `killer`: the names that helped, and the wounds are closed. `players`: who is here now
   * (name -> player): only the same session under a name counts, not someone new who took it.
   */
  helpers(target, killer, players, now) {
    const list = this.of.get(target);
    this.of.delete(target);
    if (!list) return [];
    return [...list].filter(([n, w]) => n !== killer && w.amount >= ASSIST.least && now - w.at <= ASSIST.ms && players.get(n)?.key === w.key).map(([n]) => n);
  }

  /** Back up, or whole again: nobody's work counts any more. */
  forget(target) {
    this.of.delete(target);
  }
}

/**
 * One tick of `dt` ms for player `p` in a team game: their health a little up when they are out of the fight, to `to`. True
 * when their page is to be told (a few times a second, and at the end). The part of a point waits in `p.mend`.
 */
export function mend(p, dt, now, to = MEND.to) {
  const quiet = Math.max(p.hurtAt ?? 0, p.hitAt ?? 0, p.fellAt ?? 0); // a fall's as well (server/falls.mjs)
  if (!p.alive || p.guard || !(p.hp > 0) || p.hp >= to || now - quiet < MEND.after) {
    p.mend = 0;
    return false;
  }
  p.mend = (p.mend ?? 0) + (MEND.per * dt) / 1000;
  const whole = Math.floor(p.mend);
  if (whole < 1) return false;
  p.mend -= whole;
  p.hp = Math.min(to, p.hp + whole);
  if (p.hp < to && now - (p.mendTold ?? 0) < MEND.tellMs) return false;
  p.mendTold = now;
  return true;
}
