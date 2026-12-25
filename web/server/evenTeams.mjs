// One swap that evens tonight's two teams (25 Dec 2026, on the review of the game night; Yoshi: "Do what u think us best
// for game night"). One good player more on a team wins it three team games in four (tools/dev/match_sim.mjs), and nobody
// in the hall can tell who that is. After a team game the host page names two players, one of each team, who should change
// places; the host does it with one button or leaves it (server/host.mjs `even`). Only the admin moves people, as ever.
//
// - How strong somebody is: their tags and half of their assists (an assist is worth half a tag in points too), a minute
//   of the team games they played tonight. Being tagged says little: everyone is tagged about once a minute, whoever they
//   are. Somebody who hardly played yet counts for the most part as an average player (PRIOR_MIN).
// - The swap named is the one that takes away most of what stays of the difference between the two teams' sums (AGAIN);
//   level, of the two least strong. None when the teams are within EVEN_SHARE of each other, when no swap halves the
//   difference, or for somebody who played less than KNOWN_MIN minutes.
// - Every count is the server's own (its tags and assists, its clock). The names go to the host page alone, never to the
//   players' pages or the hall screen: nobody's name stands on a screen as the weak one.

/** What an assist counts for beside a tag */
export const ASSIST = 0.5;
/** Minutes of an average player's play added to everyone's own: a few lucky minutes make nobody the best of the evening */
export const PRIOR_MIN = 2;
/** The least time in team games tonight before somebody is named, minutes */
export const KNOWN_MIN = 3;
/**
 * How much of the difference in one game comes back in the next with the same teams: the rest is luck, and a team that is
 * ahead has everyone in it tag more. In the simulator 73 % with 8 players, 83 % with 16 and all of it with 30; aiming the
 * swap at all of it turned the teams round twice as often (tools/dev/match_swap.mjs).
 */
export const AGAIN = 0.8;
/** Teams whose sums differ by no more than this share of both together are even: the luck of one game is as much */
export const EVEN_SHARE = 0.06;

const MIN = 60_000;
/** A table keyed by player names without the keys every object has (a player may be called "constructor"). */
const table = () => Object.create(null);
const round = (v) => Math.round(v * 10) / 10;

/** What everyone did in tonight's team games: name -> { tags, assists, ms }. Kept with the evening (server/hostKeep.mjs). */
export class Form {
  constructor(rows = table()) {
    this.rows = rows;
  }

  /** Each tick of a team game being played (server/modes.mjs): who is here for it (no guards), counted a second at a time in its state `s`. */
  time(s, players, now) {
    if (s.timedAt !== undefined && now - s.timedAt < 1000) return;
    const passed = now - (s.timedAt ?? now);
    s.timedAt = now;
    s.here ??= new Map();
    for (const name of Object.keys(s.teams)) {
      const p = players.get(name);
      if (p && !p.guard) s.here.set(name, (s.here.get(name) ?? 0) + passed);
    }
  }

  /** The team game with state `s` is over: everyone who was here for it gets their time and `counts` ([{ name, tags, helps }]). */
  over(s, counts) {
    const did = new Map(counts.map((c) => [c.name, c]));
    for (const [name, ms] of s.here ?? []) {
      if (ms <= 0) continue;
      const r = (this.rows[name] ??= { tags: 0, assists: 0, ms: 0 });
      r.tags += did.get(name)?.tags ?? 0;
      r.assists += did.get(name)?.helps ?? 0;
      r.ms += ms;
    }
    s.here = new Map(); // counted once
  }

  /** Whether `name` played team games long enough tonight to say something of them. */
  known(name) {
    return (this.rows[name]?.ms ?? 0) >= KNOWN_MIN * MIN;
  }

  /** The average of everyone tonight, tags and assists a minute. */
  get mean() {
    let n = 0;
    let ms = 0;
    for (const r of Object.values(this.rows)) {
      n += r.tags + ASSIST * r.assists;
      ms += r.ms;
    }
    return ms ? (n / ms) * MIN : 0;
  }

  /** How strong `name` is: tags and half the assists a minute, the average's for somebody without any play tonight. */
  rate(name, mean = this.mean) {
    const r = this.rows[name];
    if (!r) return mean;
    return (r.tags + ASSIST * r.assists + PRIOR_MIN * mean) / (r.ms / MIN + PRIOR_MIN);
  }

  /**
   * What the host page says about the teams `a` and `b` (lists of names): { sums: [a's, b's], swap: [one of a, one of b] or
   * null, after: the sums then, or null }. Null: nothing is known of anyone, or a team is empty. No one's own rate is in it.
   */
  advice(a, b) {
    if (!a.length || !b.length || ![...a, ...b].some((n) => this.known(n))) return null;
    const { mean } = this;
    const [us, them] = [a, b].map((names) => names.map((name) => ({ name, rate: this.rate(name, mean), known: this.known(name) })));
    const [x, y] = [us, them].map((l) => l.reduce((s, p) => s + p.rate, 0));
    if (!(x + y > 0)) return null;
    const said = { sums: [round(x), round(y)], swap: null, after: null };
    if (Math.abs(x - y) <= EVEN_SHARE * (x + y)) return said;
    const gap = AGAIN * (x - y);
    let best = null;
    for (const p of us) {
      for (const q of p.known ? them : []) {
        if (!q.known) continue;
        const left = Math.abs(gap - 2 * (p.rate - q.rate));
        // Level to a tenth: the two least strong, so the best of the evening stay where they are when others do as well.
        if (!best || round(left) < round(best.left) || (round(left) === round(best.left) && p.rate + q.rate < best.p.rate + best.q.rate)) best = { p, q, left };
      }
    }
    if (!best || best.left > Math.abs(gap) / 2) return said;
    const d = best.p.rate - best.q.rate;
    return { ...said, swap: [best.p.name, best.q.name], after: [round(x - d), round(y + d)] };
  }
}
