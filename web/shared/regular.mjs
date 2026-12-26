// The café's regular, who comes to play against whoever is alone at a dart board or the pool table: where they aim, how
// well they do it, and when. The server plays them when players are together (server/toyTables.mjs), the page when you play
// without it (web/src/toys/): by the same rules, with dice of their own, so no page ever says what they throw. They are a
// player in the game like any other (shared/darts.mjs, poolGame.mjs), under a name nobody else can have.
//
// They are about as good as you: after each game they won a little less so, after each one they lost a little better, and
// within a game too whoever is far ahead gets it a little harder. Never perfect, never on purpose beside it.

import { middleOf } from './darts.mjs';
import { FASTEST, HALF, HOLES, R } from './pool.mjs';
import { TOP, WAY } from './poolGame.mjs';
import { REGULAR } from './toyPlaces.mjs';

export { REGULAR };
/** How well they play (0 to 1) the first time, and how much that moves after a game they won and one they lost. */
export const FIRST = { darts: 0.42, pool: 0.34 };
const STEP = [-0.14, 0.1];
/** mm a dart lands from where it was meant, and rad a shot goes aside, on the worst and the best day (one sigma). */
const DART = [58, 8];
const SHOT = [0.1, 0.004];
/** ms until their first dart of a turn (they walk up to the line), between two darts, and until a shot (they walk round the table and look); so much more at most, by their dice. */
const WALK = 1500;
const NEXT = 1300;
const LOOK = 4000;
const MORE = 900;

const between = ([a, b], k) => a * (b / a) ** Math.max(0, Math.min(1, k));

/** Where a dart is best aimed with `left` to go: the treble 20 while there is a lot, then a number that ends it or leaves one that will. */
export function aimAt(left) {
  if (left > 60) return middleOf(20, 3);
  if (left > 40) return middleOf(left - 40 > 20 ? 20 : left - 40, 1);
  if (left <= 20) return middleOf(left, 1);
  return left % 2 ? middleOf(left - 20, 1) : middleOf(left / 2, 2);
}

/** Whether the way from `a` to `b` is free of every ball but `not`, with `room` m on both sides of it. */
function open(balls, a, b, room, not) {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const l2 = dx * dx + dy * dy || 1e-9;
  return balls.every((q, i) => {
    if (!i || !q.on || i === not) return true;
    const t = Math.max(0, Math.min(1, ((q.x - a[0]) * dx + (q.y - a[1]) * dy) / l2));
    return Math.hypot(a[0] + dx * t - q.x, a[1] + dy * t - q.y) > room;
  });
}

/**
 * The shot they see on the table: { x, y (1 long), v (m/s), ease (0: a shot in the dark) }. By the balls alone, so every
 * page knows where they go and stand before the server has them strike.
 */
export function shotAt(balls) {
  const w = [balls[0].x, balls[0].y];
  const on = balls.map((b, i) => [b, i]).filter(([b, i]) => i && b.on);
  if (!on.length) return { x: 1, y: 0, v: 1, ease: 0 };
  // Still in the rack: hard into the middle of it.
  const [mx, my] = [on.reduce((s, [b]) => s + b.x, 0) / on.length, on.reduce((s, [b]) => s + b.y, 0) / on.length];
  const wide = Math.max(...on.map(([b]) => Math.hypot(b.x - mx, b.y - my)));
  if (on.length > 9 && wide < 0.2) {
    const l = Math.hypot(mx - w[0], my - w[1]) || 1;
    return { x: (mx - w[0]) / l, y: (my - w[1]) / l, v: FASTEST * 0.72, ease: 0.5 };
  }
  let best = null;
  for (const [b, i] of on) for (const [hx, hy] of HOLES) {
    // Into the pocket's mouth: from the field a middle one is only open so far aside.
    const side = Math.abs(hx) < 0.1;
    const to = [hx * (side ? 1 : 0.985), hy * (side ? 0.97 : 0.985)];
    const [ux, uy] = [to[0] - b.x, to[1] - b.y];
    const d = Math.hypot(ux, uy);
    if (d < 1e-3 || (side && Math.abs(uy) / d < 0.62)) continue;
    // Where the white has to be as it meets the ball, and how thick it takes it.
    const g = [b.x - (ux / d) * 2 * R, b.y - (uy / d) * 2 * R];
    if (Math.abs(g[0]) > HALF[0] - R || Math.abs(g[1]) > HALF[1] - R) continue;
    const [gx, gy] = [g[0] - w[0], g[1] - w[1]];
    const far = Math.hypot(gx, gy);
    const full = far < 1e-3 ? 0 : (gx * ux + gy * uy) / (far * d);
    if (full < 0.28 || !open(balls, w, g, 2 * R - 0.002, i) || !open(balls, [b.x, b.y], to, 2 * R - 0.004, i)) continue;
    // How far aside the cue may send it and still pot it: less with the way, and the thinner it takes the ball.
    const ease = (full * (side ? 0.75 : 1)) / ((far + 0.12) * (d + 0.12));
    if (!best || ease > best.ease) best = { x: gx / far, y: gy / far, v: Math.min(FASTEST * 0.5, (0.9 + 1.5 * (d + far * full)) / Math.max(0.45, full)), ease };
  }
  if (best) return best;
  // Nothing to be had: onto the nearest ball it can see, softly.
  const seen = on.map(([b, i]) => ({ b, i, d: Math.hypot(b.x - w[0], b.y - w[1]) })).sort((p, q) => p.d - q.d);
  const { b, d } = seen.find(({ b, i }) => open(balls, w, [b.x, b.y], 2 * R, i)) ?? seen[0];
  return { x: (b.x - w[0]) / d, y: (b.y - w[1]) / d, v: 1.9, ease: 0 };
}

export class Regular {
  /** `kind`: 'darts' or 'pool'; `dice`: 0 to 1. */
  constructor(kind, dice = Math.random) {
    this.kind = kind;
    this.dice = dice;
    this.skill = FIRST[kind];
    /** Who they last played against: for somebody else they begin anew */
    this.for = '';
    /** When they throw or strike next (ms); 0: it isn't their turn */
    this.at = 0;
    this.seen = false;
  }

  /** Somebody is alone in `game`: they come. False when nobody is, or there are two. */
  meet(game) {
    const [p] = game.players;
    if (game.players.length !== 1 || p.name === REGULAR) return false;
    if (this.for !== p.name) this.skill = FIRST[this.kind];
    this.for = p.name;
    this.at = 0;
    this.seen = false;
    return game.join(REGULAR);
  }

  /** They go back to where they were: another player comes, or you would rather play alone. False when they weren't there. */
  part(game) {
    this.at = 0;
    return !!game.find(REGULAR) && game.leave(REGULAR);
  }

  /** What is right (a normal spread) by their dice. */
  slip() {
    return Math.sqrt(-2 * Math.log(1 - this.dice() * 0.9995)) * Math.cos(2 * Math.PI * this.dice());
  }

  /**
   * At `now` (ms), often enough: their dart [x, y] or their shot { x, y, v, top } in a page's own whole numbers once it is
   * time for it, else null. It is played with `game.throw` or `shoot` like anybody's.
   */
  act(game, now) {
    const me = game.find(REGULAR), you = game.players.find((p) => p.name !== REGULAR);
    if (!me || !you) return null;
    if (game.winner || game.over) {
      if (!this.seen && game.winner) this.skill = Math.max(0, Math.min(1, this.skill + STEP[game.winner === REGULAR ? 0 : 1]));
      this.seen = true;
      this.at = 0;
      return null;
    }
    this.seen = false;
    const darts = this.kind === 'darts';
    if ((darts ? game.thrower : game.shooter) !== REGULAR) {
      this.at = 0;
      return null;
    }
    if (!this.at) this.at = now + (darts ? (game.stuck.length ? NEXT : WALK) : LOOK) + this.dice() * MORE;
    if (now < this.at) return null;
    this.at = 0;
    // Behind they do their best, ahead they take it easy.
    const lead = darts ? (you.left - me.left) / 301 : (me.balls - you.balls) / 8;
    const k = this.skill - 0.3 * Math.max(-1, Math.min(1, lead));
    if (darts) {
      const off = between(DART, k), [x, y] = aimAt(me.left);
      return [Math.round(x + this.slip() * off), Math.round(y + this.slip() * off)];
    }
    const s = shotAt(game.balls), a = this.slip() * between(SHOT, k), [c, n] = [1 - (a * a) / 2, a];
    return { x: Math.round((s.x * c - s.y * n) * WAY * 0.999), y: Math.round((s.x * n + s.y * c) * WAY * 0.999), v: Math.round(s.v * 100 * (0.95 + this.dice() * 0.1)), top: Math.round((this.dice() - 0.5) * 0.3 * TOP) };
  }
}
