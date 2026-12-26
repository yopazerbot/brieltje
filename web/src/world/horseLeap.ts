/**
 * A horse over a jump (world/horses.ts has one for each): where it is in it, and what its body does. As on film of real
 * ones: the last stride comes together, neck up and quarters lowered; the forehand rises off the ground while both hind
 * legs come under it side by side and push; over the top the back is round, neck and head stretched ahead and down, the
 * knees up; then one foreleg lands, the other past it, the neck comes up again, the hind legs come down close behind and
 * it canters on. world/horseGait.ts has the legs' part, by the seconds this keeps.
 *
 * It works for any horse on the page: one you ride (its jump is known, world/jumpRide.ts), one somebody else rides (only
 * its height comes in, a fence near by says the rest), and a plain jump over a hedge.
 */

const TAU = Math.PI * 2;
const clamp = (x: number, a: number, b: number): number => Math.min(b, Math.max(a, x));
const part = (x: number): number => x - Math.floor(x);
const ease = (a: number, b: number, x: number): number => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const along = (t: number, k: readonly (readonly [number, number])[]): number => {
  if (t <= k[0][0]) return k[0][1];
  for (let i = 1; i < k.length; i++) if (t <= k[i][0]) return k[i - 1][1] + (k[i][1] - k[i - 1][1]) * ease(k[i - 1][0], k[i][0], t);
  return k[k.length - 1][1];
};

/** Where in its stride (0..1) it takes off, so that its hind legs come down for it, and where it is as it lands (past a whole one). */
const OFF_AT = 0.84;
const LAND_AT = 1.28;
/** A plain jump, over anything (shared/horses.json jump). */
const PLAIN = { rise: 1.5, time: 0.9 };
const AFTER = 0.55; // s its body still shows it once it has landed
const NEAR = 1.5; // s before the take-off its strides begin to fit

export interface Leap {
  /** 0: no jump; 1: on its way to one; 2: in the air; 3: just landed */
  mode: 0 | 1 | 2 | 3;
  /** s since the take-off (before it negative), and since the landing (before it negative) */
  off: number;
  land: number;
  /** How far through the air it is (0..1), how high the jump goes (m) and how long it takes (s) */
  f: number;
  rise: number;
  time: number;
  /** The whole body's tip (rad, nose down), the quarters' and the chest's own (rad), the neck's (rad, down), and how far it sinks on its legs (m) */
  pitch: number;
  hips: number;
  chest: number;
  nod: number;
  sink: number;
  /** How far its legs hang in a poor jump (m) */
  slack: number;
}

export class HorseLeap implements Leap {
  mode: 0 | 1 | 2 | 3 = 0;
  off = -9;
  land = -9;
  f = 0;
  rise = PLAIN.rise;
  time = PLAIN.time;
  pitch = 0;
  hips = 0;
  chest = 0;
  nod = 0;
  sink = 0;
  slack = 0;
  /** How far its rider folds forward from the hip over it (0..1; a little under 0: sat back, as it stops hard) */
  fold = 0;
  private from = 0; // where in its stride it was as it took off
  private to = 0;
  private turns = 0; // whole strides before it
  private was = 0;
  private balk = 0;
  private next: { rise: number; time: number } | null = null; // the jump that fits the fence it is coming to

  /**
   * One frame. `jump`: its height now (m); `near`: a fence it is on its way to: the seconds until it takes off and the
   * jump that fits; `known`: the jump in progress when this page rides it, and how long it is up; `halting`: it stops before one; `gait`:
   * its stride (rad), as it would go on, and `own`: how many of them it takes a second at that speed. Returns the stride it is in with this (rad).
   */
  step(dt: number, jump: number, v: number, near: { s: number; jump: { rise: number; time: number } } | null, known: { t: number; jump: { rise: number; time: number } } | null, halting: boolean, gait: number, own: number): number {
    const up = known ? true : jump > 0.004;
    if (up && this.mode !== 2) {
      // Off: the fence it was on its way to says how high and how long, or it is a plain jump.
      const j = known?.jump ?? (this.mode === 1 ? this.next : null);
      this.next = null;
      this.rise = j?.rise ?? PLAIN.rise;
      this.time = j?.time ?? PLAIN.time;
      this.mode = 2;
      this.off = this.f = 0;
      this.from = part(gait / TAU);
      this.to = LAND_AT;
      this.turns = Math.floor(gait / TAU);
    } else if (!up && this.mode === 2 && this.f > 0.3) {
      this.mode = 3;
      this.land = 0;
    } else if (!up && this.mode === 2 && this.was <= 0.004 && this.off > 0.2) this.mode = 0;
    if (this.mode === 2) {
      this.off += dt;
      if (known) this.off = known.t;
      let f = this.off / this.time;
      if (!known) {
        // Someone else's: its height says how far it is, best where it changes most.
        this.rise = Math.max(this.rise, jump);
        const h = 0.5 * (1 - Math.sqrt(Math.max(0, 1 - jump / this.rise))), at = jump >= this.was ? h : 1 - h;
        f += (at - f) * 0.6 * Math.abs(1 - 2 * at);
        this.off = Math.max(0, f * this.time);
      }
      this.f = clamp(f, 0, 1);
      this.land = this.off - this.time;
      gait = (this.turns + this.from + (this.to - this.from) * this.f) * TAU;
    } else if (this.mode === 3) {
      this.land += dt;
      if (this.land > AFTER) this.mode = 0;
      else if (near && near.s < 0.35 && near.s > -0.1) this.mode = 1; // the next one is a stride away
    }
    if (this.mode === 0 || this.mode === 1) {
      const on = !!near && near.s < NEAR && near.s > -0.2 && v > 3 && !halting;
      this.mode = on ? 1 : 0;
      this.next = on ? near!.jump : null;
      this.off = on ? -near!.s : -9;
      this.land = -9;
      this.f = 0;
    }
    if (near && near.s > 0.06 && near.s < NEAR && this.mode !== 2 && v > 3 && !halting) {
      // A little longer or shorter strides, so that it comes out right.
      const left = part(OFF_AT - gait / TAU), n = Math.max(0, Math.round(own * near.s - left)), want = (n + left) / near.s;
      gait += (clamp(want / own, 0.7, 1.4) - 1) * own * dt * TAU;
    }
    this.was = jump;
    this.balk += ((halting && v > 0.3 ? 1 : 0) - this.balk) * (1 - Math.exp(-dt * (halting ? 12 : 5)));
    this.body(v);
    return gait;
  }

  private body(v: number): void {
    const { mode, off, land, f } = this;
    const steep = 0.62 * Math.atan2((4 * this.rise) / this.time, Math.max(3, v));
    // How big it is: over something low it is a rounder canter stride.
    const big = clamp(0.45 + 0.6 * this.rise, 0.6, 1.1);
    let pitch = 0, hips = 0, chest = 0, nod = 0, sink = 0, fold = 0;
    if (mode === 1) {
      const g = ease(-0.75, -0.2, off);
      pitch = -0.7 * steep * ease(-0.17, 0.01, off);
      hips = -0.09 * g - 0.16 * ease(-0.24, -0.1, off) + 0.1 * ease(-0.06, 0.02, off);
      chest = -0.05 * g;
      nod = -0.17 * g;
      sink = 0.025 * g + 0.035 * ease(-0.22, -0.1, off);
      fold = 0.4 * ease(-0.16, 0, off) - 0.12 * g * (1 - ease(-0.2, -0.08, off)); // waits, sitting up, then goes with it
    } else if (mode === 2) {
      pitch = steep * along(f, [[0, -0.7], [0.14, -1], [0.5, 0], [0.82, 0.62], [1, 0.42]]);
      hips = big * along(f, [[0, -0.15], [0.18, 0.13], [0.48, -0.2], [0.76, 0.1], [1, -0.12]]);
      chest = big * along(f, [[0, -0.06], [0.2, -0.04], [0.5, 0.15], [0.8, 0.04], [1, -0.05]]);
      nod = big * along(f, [[0, -0.15], [0.2, 0.05], [0.5, 0.4], [0.75, 0.22], [1, -0.12]]);
      sink = along(f, [[0, 0.05], [0.12, 0], [0.92, 0], [1, 0.02]]);
      fold = along(f, [[0, 0.4], [0.24, big], [0.52, 0.95 * big], [0.86, 0.3], [1, 0.16]]);
    } else if (mode === 3) {
      const out = 1 - ease(0.22, AFTER, land);
      pitch = 0.42 * steep * (1 - ease(0, 0.17, land)) - 0.05 * ease(0.05, 0.2, land) * out;
      hips = -0.12 * big - 0.1 * ease(0, 0.14, land);
      hips *= out;
      chest = -0.05 * big * out;
      nod = along(land, [[0, -0.12], [0.1, -0.17], [0.32, 0.06], [AFTER, 0]]);
      sink = along(land, [[0, 0.02], [0.1, 0.06 * big], [0.3, 0.01], [AFTER, 0]]);
      fold = along(land, [[0, 0.16], [0.12, 0.2], [0.36, -0.08], [AFTER, 0]]);
    }
    const b = this.balk; // stopping hard: down behind, head up
    this.pitch = pitch - 0.07 * b;
    this.hips = hips - 0.26 * b;
    this.chest = chest - 0.05 * b;
    this.nod = nod - 0.26 * b;
    this.sink = sink + 0.03 * b;
    this.fold = fold - 0.35 * b;
  }
}

/** What a leg does over a jump, by the seconds of it (world/horseGait.ts foot): null: its own stride's. */
export interface LegTurn {
  /** Drawn up (0..1) */
  air: number;
  /** On the ground until it is up; or the seconds until it is down, `ahead` m further than where it belongs under the body */
  hold: boolean;
  left: number | null;
  ahead: number;
}

const _turn: LegTurn = { air: 0, hold: false, left: null, ahead: 0 };

/** `lead`: the leg that lands last of its pair. */
export function legTurn(q: Leap, fore: boolean, lead: boolean): LegTurn | null {
  const o = _turn;
  o.hold = false;
  o.left = null;
  o.ahead = 0;
  if (q.mode === 0) return null;
  if (fore) {
    const down = lead ? 0.07 : -0.045; // s from the body's landing: its first foreleg meets the ground just before
    if (q.mode === 3 && q.land > 0.3) return null;
    if (q.mode === 1) {
      if (q.off < -0.24) return null;
      o.air = 0.8 * ease(-0.2, 0.0, q.off);
      return o;
    }
    const to = down - q.land;
    if (to < -(lead ? 0.17 : 0.13)) return q.mode === 3 ? null : o;
    if (to <= 0) {
      o.air = 0;
      o.hold = true;
      return o;
    }
    o.air = (q.mode === 3 ? 1 : 0.8 + 0.2 * ease(0, 0.16, q.f)) * ease(0.03, 0.3, to);
    if (to < 0.3) {
      o.left = to;
      o.ahead = lead ? 0.6 : 0.46;
    }
    return o;
  }
  // The hind legs: side by side under it, a moment's push, left behind, drawn up after it, down again in their own time.
  if (q.mode === 3) return null;
  if (q.mode === 1) {
    const to = (lead ? -0.09 : -0.125) - q.off;
    if (to > 0.24) return null;
    o.air = 0;
    if (to > 0) {
      o.left = to;
      o.ahead = lead ? 0.56 : 0.5;
    } else o.hold = true;
    return o;
  }
  const push = (lead ? 0.075 : 0.06) + 0.02 * q.rise;
  if (q.off < push) {
    o.air = 0;
    o.hold = true;
    return o;
  }
  o.air = ease(push - 0.01, push + 0.16, q.off) * (1 - ease(0.84, 1.0, q.f));
  return o;
}
