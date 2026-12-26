// Darts: the board's measures, what a dart counts, and a game of 301 at one board, alone or in turns (web/src/toys/, the
// boards of the cafés). The server runs it when players are together (server/toyTables.mjs), the page when you play
// without it, so both count the same. All in millimetres from the bull's middle: x to the right as you look at the
// board, y up.

/** The segments clockwise from the top. */
export const ORDER = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
/** The rings' edges (mm) and the board's own. */
export const RINGS = { bull: 6.35, outer: 15.9, treble: [99, 107], double: [162, 170], edge: 225.5 };
/** What you count down from, and the darts of a turn. */
export const START = 301;
export const DARTS = 3;
/** mm: as far off as a dart may land and still be a throw at the board. */
export const FAR = 700;
/** Players in turns at one board. */
export const SEATS = 2;
/** ms from a turn's last dart until the darts are out and the next one throws. */
export const PULL_MS = 3700;
/** After a won game: ms until one more can be asked for, and until the board is free again when nobody does. */
export const AGAIN_MS = 1200;
export const OVER_MS = 30_000;
/** The turns a player's row on the slate goes back */
export const CHALK = 6;

/** What a dart at (x, y) counts: its number (0 beside the segments, 25 the bull), how often, and the points. */
export function scoreAt(x, y) {
  const r = Math.hypot(x, y);
  if (r <= RINGS.bull) return { n: 25, times: 2, points: 50 };
  if (r <= RINGS.outer) return { n: 25, times: 1, points: 25 };
  if (r > RINGS.double[1]) return { n: 0, times: 0, points: 0 };
  const turn = Math.atan2(x, y) / (Math.PI / 10); // clockwise from the top, in segments
  const n = ORDER[(Math.round(turn) + 20) % 20];
  const times = r > RINGS.double[0] ? 2 : r > RINGS.treble[0] && r <= RINGS.treble[1] ? 3 : 1;
  return { n, times, points: n * times };
}

/** The middle of a segment's ring: `times` 1 (the broad outer field), 2 or 3; 25 the bull. */
export function middleOf(n, times = 1) {
  if (n === 25) return [0, 0];
  const a = (ORDER.indexOf(n) * Math.PI) / 10;
  const r = times === 3 ? (RINGS.treble[0] + RINGS.treble[1]) / 2 : times === 2 ? (RINGS.double[0] + RINGS.double[1]) / 2 : (RINGS.treble[1] + RINGS.double[0]) / 2;
  return [Math.sin(a) * r, Math.cos(a) * r];
}

/**
 * A game at one board: 301 down to exactly 0, three darts a turn; more than you have left and the turn doesn't count.
 * `players`: who plays, in the order they throw.
 */
export class Darts {
  constructor() {
    /** { name, left, from (left as this turn began), thrown (darts this game), won (games), chalk: what was left after each of the last CHALK turns } */
    this.players = [];
    this.turn = 0;
    /** This turn's darts on the board: [x, y] */
    this.stuck = [];
    /** Until when (ms) nobody throws: the darts are looked at and pulled out; 0: throw */
    this.until = 0;
    /** This turn went over what was left; and who has won, until the next game starts */
    this.bust = false;
    this.winner = '';
  }

  find(name) {
    return this.players.find((p) => p.name === name) ?? null;
  }

  /** Whose throw it is, or null while nobody may. */
  get thrower() {
    return this.until ? null : (this.players[this.turn]?.name ?? null);
  }

  /** Someone comes to play: with one there already it starts anew, both from 301. False when it is full. */
  join(name) {
    if (this.find(name)) return true;
    if (this.players.length >= SEATS) return false;
    this.players.push({ name, left: START, from: START, thrown: 0, won: 0, chalk: [] });
    this.fresh(0);
    return true;
  }

  /** Someone goes: the other one plays on alone from where they were. */
  leave(name) {
    const i = this.players.findIndex((p) => p.name === name);
    if (i < 0) return false;
    const theirs = i === this.turn;
    this.players.splice(i, 1);
    if (!this.players.length) {
      this.empty();
      return true;
    }
    if (theirs && !this.winner) {
      this.turn = 0;
      this.begin();
    } else this.turn = 0;
    return true;
  }

  /** Nobody plays. */
  empty() {
    Object.assign(this, { players: [], turn: 0, stuck: [], until: 0, bust: false, winner: '' });
  }

  /** One of them wants another game, once this one is won: the one who didn't win it begins. */
  again(name, now) {
    if (!this.winner || !this.find(name) || now < this.until - OVER_MS + AGAIN_MS) return false;
    this.fresh(this.turn + 1);
    return true;
  }

  /** A new game for who is there; `turn`: who begins. */
  fresh(turn) {
    for (const p of this.players) Object.assign(p, { left: START, from: START, thrown: 0, chalk: [] });
    this.turn = turn % this.players.length;
    this.winner = '';
    this.begin();
  }

  begin() {
    const p = this.players[this.turn];
    p.from = p.left;
    Object.assign(this, { stuck: [], until: 0, bust: false });
  }

  /** A dart lands at (x, y) at `now` (ms): what it counted, or null when it isn't their throw. */
  throw(name, x, y, now) {
    if (this.thrower !== name) return null;
    const p = this.players[this.turn];
    const hit = scoreAt(x, y);
    this.stuck.push([x, y]);
    p.thrown++;
    if (hit.points > p.left) {
      p.left = p.from;
      this.bust = true;
    } else p.left -= hit.points;
    if (p.left === 0) {
      p.won++;
      this.winner = name;
    }
    if (this.bust || this.winner || this.stuck.length >= DARTS) {
      p.chalk = [...p.chalk, p.left].slice(-CHALK);
      this.until = now + (this.winner ? OVER_MS : PULL_MS);
    }
    return hit;
  }

  /** Every now and then: the darts come out and the next one throws; or a won game that nobody goes on after is over for all. True when it did. */
  step(now) {
    if (!this.until || now < this.until || !this.players.length) return false;
    if (this.winner) this.empty();
    else {
      this.turn = (this.turn + 1) % this.players.length;
      this.begin();
    }
    return true;
  }

  /** What the pages are told: small, whole. */
  state() {
    return {
      p: this.players.map((p) => [p.name, p.left, p.from, p.thrown, p.won, p.chalk]),
      t: this.turn, d: this.stuck, u: this.until ? 1 : 0, b: this.bust ? 1 : 0, w: this.winner,
    };
  }

  /** The same out of a message; false when it isn't one. */
  static read(s) {
    const g = new Darts();
    if (!s || !Array.isArray(s.p) || !Array.isArray(s.d)) return null;
    g.players = s.p.slice(0, SEATS).map(([name, left, from, thrown, won, chalk]) => ({ name: String(name), left, from, thrown, won, chalk: Array.isArray(chalk) ? chalk.slice(-CHALK) : [] }));
    Object.assign(g, { turn: Number(s.t) || 0, stuck: s.d.slice(0, DARTS), until: s.u ? Infinity : 0, bust: !!s.b, winner: String(s.w ?? '') });
    return g;
  }
}
