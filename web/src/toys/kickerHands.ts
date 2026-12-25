import { ALOFT, GOAL, holds, Mind, OWN, R, RODS, WIDE, type KickerTable } from '../../shared/kicker.mjs';

/**
 * Your hands at the table football (toys/kicker.ts): what looking round, the walking keys and the fire key make of the two
 * rods you hold. The fire key does what a practised player's hands do by themselves. The hand with the ball kicks: held, his
 * men lean over a ball that comes and stop it, then go back for the kick; the one with the ball at his feet comes in behind
 * it, a little to the side that sends it past the other's men, and when it lies behind him he steps over it first. The other
 * hand goes along with yours and drifts back to where it guards, or lifts its men out of the way of your own shot. Getting a
 * man to the ball, when to let go and how hard is yours.
 */

/** m a rod slides for each rad you look up or down, m/s with the walking keys; rad it turns for each rad you look aside, rad/s with the keys; and how far (rad) */
const SLIDES = [0.55, 1.1] as const;
const TURNS = [7, 20] as const;
const FAR = 1.6;
/** 1/s the men swing back down when you leave them be; rad/s they go up for your own ball and down to guard */
const DOWN = 11;
const LIFT = 14;
/** The fire key: held the men go back (rad, at rad/s); let go they come through as far as `to`, no slower than `least` and no faster than `most` (rad/s), that after `full` s; s they stay up then */
const KICK = { back: 1.1, up: 9, to: 1.25, least: 17, most: 36, full: 0.8, stay: 0.09 } as const;
/** A ball that comes at him faster than this (m/s) from nearer than this (m) he catches first: his foot leans over it (rad) */
const CATCH = { comes: -0.35, near: 0.3, lean: -0.14 } as const;
/** A ball at a man's feet: m before him and behind him that he reaches it, m beside him that he still goes to it, and how fast (m/s); it must roll slower than `slow` (m/s) for him to step over it. As he kicks your own slide counts for so much (he follows the ball) */
const FEET = { before: 0.085, behind: -0.078, under: 0.012, aside: 0.06, goes: 1.2, slow: 0.6, kicks: 0.25 } as const;
/** Stepping over it: m beside it, m/s sliding, rad back at rad/s */
const STEP = { aside: 0.046, slides: 1.7, back: 1.3, up: 18 } as const;
/** The hand without the ball: m/s it drifts to where it guards, and how near is there (m); a keeper goes this much of the way after the ball, no further than m beside his goal's middle */
const GUARD = { goes: 0.4, near: 0.008, after: 0.6, most: GOAL + 0.01 } as const;
/** s between two looks at which way is open; m/s from which your own ball comes from behind, and s your men stay up for it; s without you after which your hands do nothing by themselves */
const LOOK = 0.12;
const OWN_BALL = [0.5, 0.35] as const;
const AWAY = 20;

const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));
const toward = (v: number, to: number, by: number): number => (Math.abs(to - v) <= by ? to : v + Math.sign(to - v) * by);
const smooth = (k: number): number => (k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k));

/** What you did in a frame: how far you looked aside (to the right) and up (rad), the walking keys, the fire key, the aim key. */
export interface Doing {
  right: number;
  up: number;
  x: number;
  y: number;
  fire: boolean;
  still: boolean;
}
/** The ball as the man nearest to it on one of your rods has it, as you see the table: m before him, m beside him, how fast, whether he gets to it; how far his rod still slides either way */
interface Ball {
  dx: number;
  dy: number;
  v: number;
  feet: boolean;
  room: [number, number];
}

export class Hands {
  /** m each hand (left, right) went towards you since that was last played */
  readonly push: [number, number] = [0, 0];
  /** rad each hand's rod is turned: more is feet to the other's goal */
  readonly turns: [number, number] = [0, 0];
  /** How often you have kicked */
  kicks = 0;
  /** The key was down before you came: it kicks once you let go of it and press again */
  private was = true;
  /** Turned by looking aside, both hands */
  private aside = 0;
  /** The hand with the ball (0 left, 1 right): s it has been held back, rad/s it kicks at, s its men have stayed up */
  private hand = 0;
  private wound = 0;
  private kick = 0;
  private stay = 0;
  /** Stepping over the ball: 0 not, 1 beside it, 2 back over it, 3 in behind it, 4 there; to which side, for how long (s); let go meanwhile */
  private over = 0;
  private side = 1;
  private at = 0;
  private go = false;
  /** Which way is open (rad off straight ahead), and s until the next look */
  private way = 0;
  private look = 0;
  /** s each hand's men still stay up for your own ball */
  private readonly lifted: [number, number] = [0, 0];
  /** s since you last did anything */
  private idle = 0;
  private readonly eye = new Mind(1, 1 + Math.floor(Math.random() * 1e6));

  fresh(): void {
    this.kicks = this.aside = this.wound = this.kick = this.stay = this.over = this.look = this.idle = 0;
    this.push.fill(0);
    this.turns.fill(0);
    this.lifted.fill(0);
    this.was = true;
    this.go = false;
  }

  step(dt: number, d: Doing, w: KickerTable, side: 0 | 1): void {
    if (!d.fire) this.was = false;
    const fire = d.fire && !this.was;
    this.idle = fire || d.right || d.up || d.x || d.y ? 0 : this.idle + dt;
    const balls = [this.ball(w, side, 0), this.ball(w, side, 1)];
    if (!this.over && !this.wound && this.kick <= 0) this.hand = this.takes(balls, w, side);
    const j = this.hand, b = balls[j];
    // Both hands go along with yours; towards you is more.
    const own = -d.up * SLIDES[0] - d.y * SLIDES[1] * dt;
    this.push[1 - j] += own;
    if (!this.over) this.push[j] += own * (this.kick > 0 ? FEET.kicks : 1);
    this.aside = clamp(this.aside + d.right * TURNS[0] + d.x * TURNS[1] * dt, -FAR, FAR);
    if (!d.still && Math.abs(d.right) < 1e-4 && Math.abs(d.x) < 0.1) this.aside *= Math.exp(-dt * DOWN);
    this.guard(dt, 1 - j, balls[1 - j], w, side);
    if (this.over) {
      if (!fire) this.go = true;
      if (this.steps(dt, b) || !this.go) return this.other(dt, w, side); // behind it, his foot up: until you let go
      this.over = 0;
      this.go = false;
      this.wound = Math.max(this.wound, 1e-3);
    } else if (fire) {
      this.kick = 0;
      if (b?.feet && b.dx < FEET.under && b.v < FEET.slow) {
        this.over = 1;
        this.at = 0;
        this.go = false;
        this.side = b.dy - STEP.aside < -b.room[0] ? 1 : b.dy + STEP.aside > b.room[1] ? -1 : b.dy > 0 ? -1 : 1;
        this.steps(dt, b);
        return this.other(dt, w, side);
      }
      if (b?.feet && b.dx > FEET.under) this.aims(dt, b, w, side);
      this.wound += dt;
      const catches = !!b && b.dx > 0 && b.dx < CATCH.near && w.b[2] * (side ? -1 : 1) < CATCH.comes;
      this.turns[j] = toward(this.turns[j], catches ? CATCH.lean : -KICK.back, (catches ? 2 : 1) * KICK.up * dt);
      return this.other(dt, w, side);
    }
    if (this.wound > 0) {
      this.kick = KICK.least + (KICK.most - KICK.least) * smooth(this.wound / KICK.full);
      this.wound = this.stay = this.look = 0;
      this.kicks++;
    }
    if (this.kick > 0) {
      if (b?.feet && b.dx > 0 && !this.stay) this.aims(dt, b, w, side);
      const a = (this.turns[j] = toward(this.turns[j], KICK.to, this.kick * dt));
      if (a >= KICK.to && (this.stay += dt) > KICK.stay) {
        this.kick = 0;
        this.aside = a; // and down again from there
      }
      return this.other(dt, w, side);
    }
    for (const k of [0, 1]) this.rest(dt, k, w, side);
  }

  /** A hand that has nothing to kick: turned as you look aside, or up for your own ball that comes from behind. */
  private rest(dt: number, j: number, w: KickerTable, side: 0 | 1): void {
    const gap = this.gap(w, side, j);
    const vx = w.b[2] * (side ? -1 : 1);
    this.lifted[j] = w.on && gap < -0.02 && vx > OWN_BALL[0] ? OWN_BALL[1] : gap > 0.04 ? 0 : Math.max(0, this.lifted[j] - dt);
    const up = this.lifted[j] > 0 && Math.abs(this.aside) < 0.15 && this.idle < AWAY;
    this.turns[j] = up ? toward(this.turns[j], ALOFT, LIFT * dt) : toward(this.turns[j], this.aside, 45 * dt);
  }

  /** The hand beside the one that kicks: its men guard, or make way when the ball is still to come past them. */
  private other(dt: number, w: KickerTable, side: 0 | 1): void {
    const j = 1 - this.hand;
    this.turns[j] = toward(this.turns[j], w.on && this.gap(w, side, j) < -0.01 ? ALOFT : 0, LIFT * dt);
  }

  /** The hand without the ball drifts to where its men stand between the ball and your goal. */
  private guard(dt: number, j: number, b: Ball | null, w: KickerTable, side: 0 | 1): void {
    if (!b || b.dx < 0.02 || this.idle > AWAY) return;
    const dir = side ? -1 : 1, [vx, vy] = [w.b[2] * dir, w.b[3] * dir];
    let off = b.dy;
    if (w.h[side] === 0 && j === 0) {
      // The keeper: where it will cross his line, else part of the way after it.
      const s = w.s[OWN[side][0]] * dir, y = b.dy + s;
      off = clamp(vx < -0.4 ? y - (vy * b.dx) / vx : y * GUARD.after, -GUARD.most, GUARD.most) - s;
    }
    if (Math.abs(off) > GUARD.near) this.push[j] += clamp(off, -GUARD.goes * dt, GUARD.goes * dt);
  }

  /** m the ball is before (more) or behind the rod in hand `j`, as you see the table */
  private gap(w: KickerTable, side: 0 | 1, j: number): number {
    return (w.b[0] - RODS[OWN[side][2 * w.h[side] + j]].x) * (side ? -1 : 1);
  }

  /** The hand the ball is at, or comes to next. */
  private takes(balls: readonly (Ball | null)[], w: KickerTable, side: 0 | 1): number {
    const [l, r] = balls;
    if (!l || !r) return this.hand;
    if (l.feet !== r.feet) return l.feet ? 0 : 1;
    if (l.feet || w.b[2] * (side ? -1 : 1) > -0.2) return Math.abs(l.dx) < Math.abs(r.dx) ? 0 : 1;
    return r.dx > 0 ? 1 : 0; // it comes: the front one first
  }

  private ball(w: KickerTable, side: 0 | 1, j: number): Ball | null {
    if (!w.on) return null;
    const dir = side ? -1 : 1, k = 2 * w.h[side] + j;
    if (!holds(w, side, k)) return null;
    const i = OWN[side][k], rod = RODS[i];
    const y = w.b[1] * dir, s = w.s[i] * dir, mid = (rod.men - 1) / 2;
    const dx = this.gap(w, side, j);
    const m = rod.men === 1 ? 0 : clamp(Math.round((y - s) / rod.gap + mid), 0, rod.men - 1);
    const dy = y - s - (m - mid) * rod.gap;
    return { dx, dy, v: Math.hypot(w.b[2], w.b[3]), feet: dx < FEET.before && dx > FEET.behind && Math.abs(dy) < FEET.aside, room: [rod.travel + s, rod.travel - s] };
  }

  /** In behind the ball, so that it goes where the way is open: taken with the edge of his foot it goes aside. */
  private aims(dt: number, b: Ball, w: KickerTable, side: 0 | 1): void {
    this.look -= dt;
    if (this.look <= 0) {
      const dir = side ? -1 : 1;
      this.look = LOOK;
      this.way = this.eye.open(w, side, w.b[0] * dir, w.b[1] * dir);
    }
    const edge = this.way ? Math.sign(this.way) * (WIDE + R * Math.min(0.6, Math.abs(this.way))) : 0;
    this.push[this.hand] += clamp(b.dy - edge, -FEET.goes * dt, FEET.goes * dt);
  }

  /** Stepping over the ball, a frame of it: true while he is on his way. */
  private steps(dt: number, b: Ball | null): boolean {
    this.at += dt;
    const j = this.hand;
    if (this.over === 4) {
      this.turns[j] = toward(this.turns[j], -STEP.back, STEP.up * dt);
      return false;
    }
    const gone = !b || b.dx > FEET.before || b.dx < FEET.behind || Math.abs(b.dy) > 2 * STEP.aside;
    if (this.at > 0.6 || gone) {
      // Gone meanwhile, or he can't get there: an ordinary kick.
      this.over = 4;
      this.go ||= gone;
      return false;
    }
    // `dy` is m from him to the ball: beside it is a step off to `side`.
    const off = b.dy + (this.over < 3 ? this.side * STEP.aside : 0);
    this.push[j] += clamp(off, -STEP.slides * dt, STEP.slides * dt);
    this.turns[j] = toward(this.turns[j], this.over === 1 ? 0 : -STEP.back, STEP.up * dt);
    if (this.over === 1 && Math.abs(off) < 0.01) this.over = 2;
    else if (this.over === 2 && this.turns[j] < -1.05) this.over = 3;
    else if (this.over === 3 && Math.abs(off) < 0.008) this.over = 4;
    return this.over !== 4;
  }
}
