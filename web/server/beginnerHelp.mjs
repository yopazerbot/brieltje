// Help for beginners in Team against team (the host's tick, on by default: server/host.mjs op `beginners`). Two things,
// both decided here from the server's own tags and places:
//
// - BACK NEAR A TEAMMATE. Whoever an opponent tagged comes back near a living teammate instead of at the start: on their
//   own half, no opponent within SAFE_M metres of the teammate or the place, none within SEEN_M metres who could see it.
//   No such place: the team's start, as without the help. For everybody, not only for beginners.
// - SOFTER HITS. Tagged ROW times in a row without a tag of their own, an opponent's hits on them count for SOFT of what
//   they are (never under 1), until their next tag; a vehicle's wreck still takes whoever sat in it. They get one line about
//   it, once a game.
//
// Only in Team against team while it is played: not under hardcore rules, not in Steal the flag, Attack and defend, a room
// or the duel, and nothing of it in free play (server/modes.mjs makes one of these for each game and asks it).
//
// Security. Tampering: no page asks for any of this and no message carries it; the counts are the server's own tags
// (modes.mjs scored) by name, so a page can't raise its own, nor clear them by leaving and coming back. Damage avoidance:
// every check of a hit stays as it was (server/hitCheck.mjs), the softer number comes after them; only a tag by an opponent
// counts for the row and for the place near a teammate (a fall or a teammate's hit doesn't), so each step towards the
// help gives the other side a point, and the first tag ends it. Spawn forgery: the place is picked here, from free ground
// the start places' own checks pass (server/teamStarts.mjs: no home, no water, no car, the map's edge).

/** Tagged this many times in a row without a tag of one's own: the softer hits begin. */
export const ROW = 3;
/** The share of an opponent's hit that counts then. */
export const SOFT = 0.6;
/** m: no opponent nearer than this to the teammate, nor to the place. */
export const SAFE_M = 45;
/** m: an opponent within this who has a free line to the place sees it (a little more than a gun reaches). */
export const SEEN_M = 130;
/** m: at least this far from the teammate, and from anyone. */
const APART = 3;
/** At most this many teammates looked at, the ones furthest on first. */
const MATES = 5;
/** m: a teammate's feet within this of the ground: not on a roof or upstairs (the places are on the ground). */
const LEVEL = 1.6;
const EYE = 1.6;
/** m above the ground: the head and the middle of the one who would stand there. */
const SHOWN = [1.6, 0.9];

const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

export class BeginnerHelp {
  constructor(game) {
    this.game = game;
    /** name -> { row, due, told }: tagged in a row, tagged and not back yet, the line given. One game long. */
    this.rows = new Map();
  }

  /** The host's tick, asked every time: it works at once, both ways. The counting goes on without it. */
  get on() {
    return !this.game.host?.helpOff;
  }

  of(name) {
    let r = this.rows.get(name);
    if (!r) this.rows.set(name, (r = { row: 0, due: false, told: false }));
    return r;
  }

  /** `killer` tagged `victim` of the other side (modes.mjs scored: the server's own tag). */
  tagged(killer, victim) {
    this.of(killer).row = 0;
    const v = this.of(victim);
    v.row++;
    v.due = true;
  }

  /** What an opponent's hit of `amount` takes from `target`. */
  hit(target, amount) {
    if (!this.on || !((this.rows.get(target)?.row ?? 0) >= ROW)) return amount;
    return Math.max(1, Math.round(amount * SOFT));
  }

  /**
   * `name` comes back after being down (`team`; `s` the game's state: starts, teams): a place near a teammate, or null for
   * the team's start. Tells them when the softer hits begin.
   */
  back(name, team, s) {
    const r = this.rows.get(name);
    const due = r?.due;
    if (r) r.due = false; // a fall after this one is no tag
    if (!due || !this.on) return null;
    if (r.row >= ROW && !r.told) {
      r.told = true;
      this.game.send(this.game.players.get(name)?.ws, { t: 'system', text: 'A little help for you', code: 'beginnerHelp' });
    }
    return this.near(name, team, s);
  }

  near(name, team, s) {
    const g = this.game;
    const sight = g.hitCheck?.sight;
    const own = s.starts?.[team];
    const their = s.starts?.[team === 'house' ? 'bungalow' : 'house'];
    if (!sight || !own || !their) return null;
    const half = (q) => flat(q, own) <= flat(q, their);
    const live = [...g.players].filter(([n, o]) => n !== name && o.alive && o.state && !o.guard);
    const foes = live.filter(([n]) => s.teams[n] && s.teams[n] !== team).map(([, o]) => o.state);
    const far = (q) => foes.every((o) => flat(o, q) >= SAFE_M);
    const seen = (q) => foes.some((o) => flat(o, q) <= SEEN_M && SHOWN.some((h) => sight.clear(o.x, o.y + EYE, o.z, q.x, q.y + h, q.z)));
    const mates = live.filter(([n, o]) => s.teams[n] === team && !o.drop && g.onFoot(n) && !g.bikeOf(n) && half(o.state) && far(o.state)
      && Math.abs(o.state.y - g.standAt(o.state.x, o.state.z).y) <= LEVEL).map(([, o]) => o.state).sort((a, b) => flat(a, their) - flat(b, their));
    for (const m of mates.slice(0, MATES)) {
      const ring = g.teamStarts.spread(m.x, g.standAt(m.x, m.z).y, m.z, their).filter((q) => flat(q, m) >= APART && live.every(([, o]) => flat(o.state, q) >= APART) && half(q) && far(q));
      // The first few no opponent sees, and one of them: not everybody on the same stone.
      const good = [];
      for (const q of ring) if (!seen(q) && good.push(q) === 4) break;
      if (!good.length) continue;
      const q = good[Math.floor(Math.random() * good.length)];
      return { spawn: 0, x: q.x, y: q.y, z: q.z, face: q.face, drop: true };
    }
    return null;
  }
}
