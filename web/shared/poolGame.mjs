// Who plays at the pool table in the church café, whose shot it is and how the balls lie (web/src/toys/pool.ts on the page,
// server/toyTables.mjs on the server; the balls themselves: pool.mjs). Alone: all fifteen down in as few shots as you can.
// With two: whoever pots one goes on, and whoever has WIN of them has won, or the most when the table is empty before that. The
// white down: one shot more alone, the other one's shot with two, and what went down with it counts for nobody.

import { BALLS, FASTEST, play, rack, spot } from './pool.mjs';

export const SEATS = 2;
/** With two: more than half of the balls, and you have won */
export const WIN = Math.floor(BALLS / 2) + 1;
/** ms between a shot's last ball lying still and the next shot */
export const AFTER = 500;
/** After a game: ms until one more can be asked for, and until the table is free again when nobody does. */
export const AGAIN_MS = 1200;
export const OVER_MS = 30_000;
/** What a page sends of a shot, in whole numbers: the way (x, y) at most this long, the speed in cm/s, how high it is struck in hundredths */
export const WAY = 10_000;
export const FULL = Math.round(FASTEST * 100);
export const TOP = 100;
/** From this long on (s) the slow rolling out is shown that much faster: nobody likes to wait for it */
const QUICK = [3.5, 2.2];

/** How long (s) a shot is under way on the screen when its balls have rolled for `t`; and the other way round. */
export const shown = (t) => (t < QUICK[0] ? t : QUICK[0] + (t - QUICK[0]) / QUICK[1]);
export const rolled = (s) => (s < QUICK[0] ? s : QUICK[0] + (s - QUICK[0]) * QUICK[1]);

/** A shot out of a message, as shared/pool.mjs plays it; null when it isn't one. */
export function shotOf(m) {
  const { x, y, v, top } = m;
  if (![x, y, v, top].every(Number.isInteger)) return null;
  if (Math.abs(x) > WAY || Math.abs(y) > WAY || x * x + y * y < 1000 || v < 1 || v > FULL || Math.abs(top) > TOP) return null;
  return { x: x / WAY, y: y / WAY, v: v / 100, top: top / TOP };
}

export class Pool {
  constructor(seed = 1) {
    /** { name, shots (this game), balls (potted), won (games) } in the order they shoot */
    this.players = [];
    this.turn = 0;
    this.seed = seed;
    /** How the balls lie, or will when the shot under way is over: { x, y, on }, the white first */
    this.balls = rack(seed);
    /** Until when (ms) nobody shoots: the balls roll; 0: shoot */
    this.until = 0;
    /** What the last shot did: how many went down, whether the white did */
    this.potted = 0;
    this.scratch = false;
    /** It is over: who won ('' : as many each) */
    this.over = false;
    this.winner = '';
  }

  find(name) {
    return this.players.find((p) => p.name === name) ?? null;
  }

  /** Whose shot it is, or null while nobody may. */
  get shooter() {
    return this.until ? null : (this.players[this.turn]?.name ?? null);
  }

  /** Balls still on the table, without the white. */
  get left() {
    return this.balls.reduce((n, b, i) => n + (i && b.on ? 1 : 0), 0);
  }

  /** Someone comes to play: with one there already the balls are racked anew for the two of them. False when it is full. */
  join(name) {
    if (this.find(name)) return true;
    if (this.players.length >= SEATS) return false;
    this.players.push({ name, shots: 0, balls: 0, won: 0 });
    this.fresh(0);
    return true;
  }

  /** Someone goes: the other one plays on, with the table as it lies. */
  leave(name) {
    const i = this.players.findIndex((p) => p.name === name);
    if (i < 0) return false;
    this.players.splice(i, 1);
    this.turn = 0;
    if (!this.players.length) {
      this.fresh(0);
      this.until = 0;
    }
    return true;
  }

  /** One of them wants another game, once this one is over: whoever didn't have the last shot begins. */
  again(name, now) {
    if (!this.over || !this.find(name) || now < this.until - OVER_MS + AGAIN_MS) return false;
    this.fresh(this.turn + 1);
    return true;
  }

  /** The balls racked for a new game; `turn`: who begins. */
  fresh(turn) {
    for (const p of this.players) Object.assign(p, { shots: 0, balls: 0 });
    this.seed = (this.seed * 16807) % 2147483647 || 1;
    Object.assign(this, { turn: this.players.length ? turn % this.players.length : 0, balls: rack(this.seed), until: 0, potted: 0, scratch: false, over: false, winner: '' });
  }

  /** The shot `s` (shotOf) of `name` at `now` (ms). What it did ({ down, t }), or null when it isn't theirs to play. */
  shoot(name, s, now) {
    if (!s || this.shooter !== name) return null;
    const p = this.players[this.turn];
    const did = play(this.balls, s);
    this.balls = did.balls;
    this.scratch = did.down.includes(0);
    this.potted = did.down.length - (this.scratch ? 1 : 0);
    p.shots += this.scratch ? 2 : 1;
    const alone = this.players.length === 1;
    if (alone || !this.scratch) p.balls += this.potted;
    if (this.scratch) {
      const [x, y] = spot(this.balls);
      this.balls[0] = { x, y, on: true };
    }
    const most = Math.max(...this.players.map((q) => q.balls));
    this.over = !this.left || (!alone && most >= WIN);
    if (this.over) {
      const best = this.players.filter((q) => q.balls === most);
      this.winner = best.length === 1 ? best[0].name : '';
      if (best.length === 1) best[0].won++;
    } else if (!alone && (this.scratch || !this.potted)) this.turn = (this.turn + 1) % this.players.length;
    this.until = now + shown(did.t) * 1000 + (this.over ? OVER_MS : AFTER);
    return did;
  }

  /** Every now and then: the balls lie still; or a game that is over and nobody goes on after leaves the table free. True when it did. */
  step(now) {
    if (!this.until || now < this.until || !this.players.length) return false;
    if (this.over) {
      this.players = [];
      this.fresh(0);
    }
    this.until = 0;
    return true;
  }

  /** What the pages are told: small, whole. */
  state() {
    return {
      p: this.players.map((p) => [p.name, p.shots, p.balls, p.won]), t: this.turn, u: this.until ? 1 : 0, n: this.potted, f: this.scratch ? 1 : 0, o: this.over ? 1 : 0, w: this.winner,
      b: this.balls.map((b) => (b.on ? [Math.round(b.x * 1e5), Math.round(b.y * 1e5)] : 0)),
    };
  }

  /** The same out of a message; null when it isn't one. */
  static read(s) {
    if (!s || !Array.isArray(s.p) || !Array.isArray(s.b) || s.b.length !== BALLS + 1) return null;
    const g = new Pool();
    g.players = s.p.slice(0, SEATS).map(([name, shots, balls, won]) => ({ name: String(name), shots: Number(shots) || 0, balls: Number(balls) || 0, won: Number(won) || 0 }));
    g.balls = s.b.map((b) => (Array.isArray(b) ? { x: (Number(b[0]) || 0) / 1e5, y: (Number(b[1]) || 0) / 1e5, on: true } : { x: 0, y: 0, on: false }));
    Object.assign(g, { turn: Number(s.t) || 0, until: s.u ? Infinity : 0, potted: Number(s.n) || 0, scratch: !!s.f, over: !!s.o, winner: String(s.w ?? '') });
    return g;
  }
}
