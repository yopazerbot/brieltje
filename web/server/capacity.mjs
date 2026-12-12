// How many may play: as many as the server carries (Yoshi, 12 Dec 2026: "don't put hard cap at 32 players. I want to
// allow as many as the server can handle"). Until then a fresh server let 32 in and refused the 33rd; now nobody sets a
// number unless the admin wants one, and a newcomer waits only when the server is near its limit:
//
// - Busy: the event loop (everything the game does, on one core) was busy more than LOOP_BUSY of the last WINDOW_MS, or a
//   tick (20 a second, server/game.mjs) took more than TICK_BUSY_MS on average then. Under FLOOR players the load never
//   refuses anyone: as many as that always played, and a moment's spike (a start, a bake) mustn't keep the next one out.
// - A ceiling, CEILING players, where the admin set no number: past it the ticks alone (every player's moves go to every
//   other one, so the bytes grow with the square) are more than a venue's Wi-Fi or a phone's connection should carry.
// - The admin's own number (the host page, the in-game menu), when set, is the limit instead of the ceiling: lower or
//   higher. The load still applies to it.
//
// Those already in are never put out for the load: this is asked only for a newcomer (game.mjs full, auth.mjs join). The
// admin always gets in. Someone who left in the last BACK_MS (a reload, a phone that slept, a dropped Wi-Fi, a move from
// the open world into a room or the duel and back: each closes one connection and opens another) is no newcomer: they
// pass the load and the ceiling, only the admin's number holds for them. Measured with tools/dev/crowd.mjs and tools/dev/crowdpage.mjs (DECISIONS.md, 12 Dec 2026).

import { performance } from 'node:perf_hooks';

export const CAPACITY = {
  /** Players in the open world when the admin set no number */
  ceiling: 200,
  /** Below this many the load never refuses a newcomer (the old fixed limit: always carried) */
  floor: 32,
  /** The event loop's busy share over the window past which newcomers wait */
  loopBusy: 0.6,
  /** A tick's average time over the window past which newcomers wait (ms; its budget is 50) */
  tickBusyMs: 25,
  /** The window the load is judged over (ms), in steps of everyMs */
  windowMs: 5000,
  everyMs: 1000,
  /** How long a name that left keeps its way back past the load and the ceiling (ms) */
  backMs: 120_000,
  /** The most names remembered at once (the oldest forgotten first): a bound on memory, far above any evening */
  backMost: 5000,
};

export class Capacity {
  /**
   * `elu`: performance.eventLoopUtilization (a stand-in in the tests); `timer`: false in the tests, which call sample()
   * themselves.
   */
  constructor({ opts = CAPACITY, elu = (a) => performance.eventLoopUtilization(a), timer = true } = {}) {
    this.opts = opts;
    this.elu = elu;
    this.last = elu();
    this.cur = { n: 0, sum: 0 };
    this.slots = []; // the last seconds: { loop, n, sum }
    this.back = new Map(); // name -> when it left (Date.now ms), oldest first
    if (timer) setInterval(() => this.sample(), opts.everyMs).unref();
  }

  /** A game's tick took `ms`. */
  tick(ms) {
    this.cur.n++;
    this.cur.sum += ms;
  }

  /** A second gone: its loop share and its ticks into the window. */
  sample() {
    const d = this.elu(this.last);
    this.last = this.elu();
    this.slots.push({ loop: d.utilization, n: this.cur.n, sum: this.cur.sum });
    while (this.slots.length > Math.round(this.opts.windowMs / this.opts.everyMs)) this.slots.shift();
    this.cur = { n: 0, sum: 0 };
  }

  /** The load over the window: the loop's busy share (0 to 1) and a tick's average time (ms). */
  load() {
    const s = this.slots;
    const n = s.reduce((t, x) => t + x.n, 0);
    return {
      loop: s.length ? s.reduce((t, x) => t + x.loop, 0) / s.length : 0,
      tickMs: n ? s.reduce((t, x) => t + x.sum, 0) / n : 0,
    };
  }

  /** Near its limit: the loop or the ticks past their marks. */
  busy() {
    const l = this.load();
    return l.loop > this.opts.loopBusy || l.tickMs > this.opts.tickBusyMs;
  }

  /** `name` left a game (the open world, a room, the duel) at `now`: on its way back it is no newcomer. */
  left(name, now = Date.now()) {
    this.back.delete(name);
    this.back.set(name, now);
    for (const [n, at] of this.back) {
      if (this.back.size <= this.opts.backMost && now - at <= this.opts.backMs) break; // oldest first: the rest are newer
      this.back.delete(n);
    }
  }

  /** Did `name` leave within the last backMs? */
  returning(name, now = Date.now()) {
    const at = this.back.get(name);
    return at !== undefined && now - at <= this.opts.backMs;
  }

  /**
   * Is there no place for one more, with `count` playing? `max`: the admin's number, or 0 for none (then the ceiling).
   * `name`: who asks; one who left a moment ago (returning) passes the load only: never the ceiling nor the admin's
   * number, so leaving and coming back in a batch can't push past them (a flood's brake).
   * 'number': the admin's number or the ceiling reached; 'busy': the server near its limit; null: come in.
   */
  refuses(count, max, name = null, now = Date.now()) {
    if (max && count >= max) return 'number';
    if (!max && count >= this.opts.ceiling) return 'number';
    if (name !== null && this.returning(name, now)) return null;
    if (count >= this.opts.floor && this.busy()) return 'busy';
    return null;
  }
}

export const capacity = new Capacity();
