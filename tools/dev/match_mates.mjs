// Hardcore rules in tools/dev/match_sim.mjs (--hardcore careful|middle|careless; shared/hardcore.mjs): hits on one's own
// team count, and no opponent is on the map. What that changes in how the scripted players play:
//
// - A bullet that meets a team-mate on its way to the target, or behind it, is claimed for them, as a page would.
// - Somebody who notices a team-mate in the line holds their fire after their reaction time; who does not, shoots on.
//   Noticing is one throw of the dice each time a team-mate comes into the line, not one for each bullet.
// - Without names above heads a team-mate met at a distance is now and then taken for an opponent, until the first hit.
// - Nobody throws a grenade beside a team-mate they noticed.
// - Nobody knows where the others are: they go where they heard a shot.
//
// How careful people are is a guess: no game publishes it. So three levels, to see how much hangs on it.
export const CARE = {
  careful: { notice: { beginner: 0.85, average: 0.95, good: 0.99 }, mistake: { beginner: 0.012, average: 0.005, good: 0.002 } },
  middle: { notice: { beginner: 0.6, average: 0.82, good: 0.95 }, mistake: { beginner: 0.03, average: 0.012, good: 0.004 } },
  careless: { notice: { beginner: 0.3, average: 0.55, good: 0.8 }, mistake: { beginner: 0.075, average: 0.03, good: 0.01 } },
};
/** m: a body's half width, and how far beside the line a team-mate is still minded. */
const HALF = 0.25, BESIDE = 0.75;
/** m from which somebody is no longer known by their face and clothes at once, and how far one looks. */
const KNOWN = 10, SEEN = 60;
/** ms after which somebody in the line, or met, counts as there anew. */
const AGAIN = 1500, MET = 12_000;
/** m and ms: how far a shot is heard, and how long one goes after it. */
const HEARD = 120, FRESH = 5000;

export class Mates {
  constructor(m) {
    this.m = m;
    this.care = CARE[m.cfg.hardcore] ?? CARE.middle;
    this.noises = [];
    this.count = { own: 0, foe: 0, ownDowns: 0, foeDowns: 0, held: 0, mistakes: 0, taken: 0, by: { beginner: 0, average: 0, good: 0 } };
  }

  mates(bot) {
    return this.m.bots.filter((b) => b !== bot && !b.gone && b.side === bot.side && b.p?.alive && b.pos && !b.air);
  }

  /** Who `bot` would shoot at if they saw them: the other team, and a team-mate they take for one. */
  foes(bot, now) {
    const wrong = (bot.wrong ??= new Map());
    for (const [e, until] of wrong) if (now >= until) {
      wrong.delete(e);
      if (bot.target === e) bot.target = null, (bot.engaged = false);
    }
    if (now >= (bot.meetAt ?? 0)) {
      bot.meetAt = now + 500;
      const met = (bot.met ??= new Map());
      for (const e of this.mates(bot)) {
        const dx = e.pos.x - bot.pos.x, dz = e.pos.z - bot.pos.z, d = Math.hypot(dx, dz);
        if (d < KNOWN || d > SEEN) continue;
        const fresh = now - (met.get(e) ?? -1e9) > MET;
        met.set(e, now);
        if (!fresh || bot.rng() >= this.care.mistake[bot.kind]) continue;
        wrong.set(e, now + 2500 + bot.rng() * 2500); // they see who it is in the end, also without a hit
        this.count.mistakes++;
      }
    }
    return wrong.size ? [...this.m.foes(bot), ...wrong.keys()] : this.m.foes(bot);
  }

  /** The team-mates near the line from `bot` to its target at `q`, `d` m off, the nearest first: how far along, how far beside, their feet. */
  line(bot, q, d) {
    const ux = (q[0] - bot.pos.x) / d, uz = (q[2] - bot.pos.z) / d;
    const out = [];
    for (const e of this.mates(bot)) {
      if (e === bot.target) continue;
      const [x, y, z] = e.drawn();
      const dx = x - bot.pos.x, dz = z - bot.pos.z;
      const along = dx * ux + dz * uz, beside = dx * uz - dz * ux;
      if (along > 0.4 && along < 118 && Math.abs(beside) < 0.6 + along * 0.12) out.push({ e, along, beside, y });
    }
    return out.sort((a, b) => a.along - b.along);
  }

  /** Whether `bot` holds their fire: a team-mate they noticed stands in the way (`line`), or beside what a rocket or grenade would hit. */
  holds(bot, line, d, now, blast = null) {
    const minds = (bot.minds ??= new Map());
    let hold = false;
    for (const { e, along, beside } of line) {
      if (along > d + 3 || Math.abs(beside) > BESIDE) continue;
      hold = this.minded(bot, minds, e, now) || hold;
    }
    if (blast) for (const e of this.mates(bot)) if (Math.hypot(e.pos.x - blast[0], e.pos.z - blast[1]) < 6) hold = this.minded(bot, minds, e, now) || hold;
    if (hold) {
      this.count.held++;
      bot.still = false; // a step aside, for a free line
    }
    return hold;
  }
  minded(bot, minds, e, now) {
    let s = minds.get(e);
    // There before the first shot: seen while aiming. Come into the line in the middle of a burst: after the reaction time.
    if (!s || now - s.last > AGAIN) minds.set(e, (s = { since: now, seen: bot.rng() < this.care.notice[bot.kind], early: now - (bot.shotAt ?? -1e9) > 600 }));
    s.last = now;
    return s.seen && (s.early || now - s.since >= bot.k.react * 1000);
  }

  /** The first team-mate a bullet meets that goes `side` m beside the target's middle and `up` over its feet, or null. */
  meets(bot, line, q, d, side, up, onTarget) {
    const ey = bot.pos.y + 1.6;
    for (const m of line) {
      if (onTarget && m.along > d) break;
      const y = ey + ((q[1] + up - ey) * m.along) / d - m.y;
      if (Math.abs((side * m.along) / d - m.beside) > HALF || y < 0.05 || y > 1.75) continue;
      if (!this.m.shots.clear(bot.pos.x, ey, bot.pos.z, m.e.pos.x, m.e.pos.y + 1.25, m.e.pos.z)) return null;
      return m.e;
    }
    return null;
  }

  /** The server took a hit of `a` on `b` (`down`: it was their last): counted; somebody taken for an opponent is known now. */
  hit(a, b, down, now) {
    const own = a.side === b.side;
    this.count[own ? 'own' : 'foe']++;
    if (down) this.count[own ? 'ownDowns' : 'foeDowns']++;
    if (!own) return;
    if (down) this.count.by[a.kind]++;
    if (a.wrong?.has(b)) this.count.taken++; // taken for an opponent, not in the way of a shot
    if (a.wrong?.has(b)) a.wrong.set(b, Math.min(a.wrong.get(b), now + 300 + a.rng() * 500));
  }

  /** A shot heard by everybody near. */
  noise(bot, now) {
    this.noises.push({ x: bot.pos.x, z: bot.pos.z, at: now, by: bot });
    if (this.noises.length > 400) this.noises.splice(0, 200);
  }
  /** Where `bot` heard the nearest shot of the last seconds, or null. */
  heard(bot, now) {
    let best = null, bd = HEARD;
    for (let i = this.noises.length - 1; i >= 0 && now - this.noises[i].at < FRESH; i--) {
      const n = this.noises[i];
      const d = n.by === bot ? Infinity : Math.hypot(n.x - bot.pos.x, n.z - bot.pos.z);
      if (d < bd) [best, bd] = [n, d];
    }
    return best;
  }

  result() {
    const own = [...(this.m.game.modes.state.own ?? new Map()).values()];
    return { ...this.count, downs: own.map((r) => r.downs), most: Math.max(0, ...own.map((r) => r.downs)) };
  }
}

/** Over the matches: the share of the hits and of the tags that were on one's own team, and how many players had it turned on themselves. */
export function matesSummary(ms) {
  const list = ms.map((m) => m.mates).filter(Boolean);
  if (!list.length) return undefined;
  const sum = (k) => list.reduce((s, r) => s + r[k], 0);
  return {
    hits: sum('own') / (sum('own') + sum('foe')), downs: sum('ownDowns') / (sum('ownDowns') + sum('foeDowns')), perGame: sum('ownDowns') / list.length, taken: sum('taken') / Math.max(1, sum('own')),
    // How many players a game brought down so many of their own team, or more: from there it turns on themselves (HARDCORE.ownMost)
    from: Object.fromEntries([1, 2, 3, 4].map((n) => [n, list.reduce((s, r) => s + r.downs.filter((d) => d >= n).length, 0) / list.length])),
    mistakes: sum('mistakes') / list.length, by: Object.fromEntries(['beginner', 'average', 'good'].map((k) => [k, list.reduce((s, r) => s + r.by[k], 0) / list.length])), most: Math.max(...list.map((r) => r.most)),
  };
}
