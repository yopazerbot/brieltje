// A clock of our own for a page, so a film of the game is even at any number of frames a second, however long the PC takes
// over one: performance.now, Date, requestAnimationFrame, the timers and Math.random. film.mjs puts `ownClock` into the page
// before any of its scripts; until it is held the page's time runs as ever (it loads, it starts), and from then on only
// `to(ms)` moves it. What comes from outside the page (files, the workers, the graphics chip) is not on it: it comes when it
// comes, and the film waits. Tests: film.test.mjs.
//
//   clock.hold()      the page's time stands still from here
//   clock.to(ms)      it is `ms` now (clock.now() + what passes): the timers due by then go off in their order, then one frame
//   clock.go()        and runs on by itself again
//   clock.seed(n)     Math.random gives the same numbers from here each time

/** Runs in the page (it is sent there as text, so it uses nothing from outside itself). `day`: what the date is as the page opens. */
export function ownClock(win, { day = null } = {}) {
  const { performance } = win, RealDate = win.Date;
  const realNow = performance.now.bind(performance);
  const later = win.setTimeout.bind(win), never = win.clearTimeout.bind(win), picture = win.requestAnimationFrame.bind(win);
  let held = false, own = 0, behind = 0, id = 1000000;
  const now = () => (held ? own : realNow() - behind);
  const opened = (day === null ? RealDate.now() : new RealDate(day).getTime()) - now();
  Object.defineProperty(performance, 'now', { configurable: true, value: now });
  win.Date = class Date extends RealDate {
    constructor(...a) {
      if (a.length) super(...a);
      else super(opened + now());
    }
    static now() {
      return Math.floor(opened + now());
    }
  };
  const said = (e) => (win.reportError ? win.reportError(e) : console.error(e));

  // Pictures: everything asked for runs once at the next one, with the same time.
  let asked = new Map(), running = new Map();
  win.requestAnimationFrame = (f) => {
    asked.set(++id, f);
    return id;
  };
  win.cancelAnimationFrame = (k) => {
    asked.delete(k);
    running.delete(k);
  };
  const draw = () => {
    running = asked;
    asked = new Map();
    const t = now();
    for (const [k, f] of running) {
      running.delete(k);
      try {
        f(t);
      } catch (e) {
        said(e);
      }
    }
  };
  const pump = () => {
    picture(pump);
    if (!held) draw();
  };
  picture(pump);

  // Timers, all in one list; while the page's time runs by itself each has a real one behind it.
  const timers = new Map();
  const arm = (k, w) => {
    w.real = later(() => {
      w.real = null;
      if (!held && timers.has(k)) fire(k, w);
    }, Math.max(0, w.due - now()));
  };
  const fire = (k, w) => {
    if (w.every) {
      w.due = Math.max(w.due + w.every, now());
      if (!held) arm(k, w);
    } else timers.delete(k);
    try {
      w.f(...w.args);
    } catch (e) {
      said(e);
    }
  };
  const timer = (f, ms, args, again) => {
    const wait = Math.max(1, Number(ms) || 0), k = ++id;
    const w = { f: typeof f === 'function' ? f : () => {}, args, due: now() + wait, every: again ? Math.max(4, wait) : 0, real: null };
    timers.set(k, w);
    if (!held) arm(k, w);
    return k;
  };
  win.setTimeout = (f, ms, ...args) => timer(f, ms, args, false);
  win.setInterval = (f, ms, ...args) => timer(f, ms, args, true);
  win.clearTimeout = win.clearInterval = (k) => {
    const w = timers.get(k);
    if (w?.real) never(w.real);
    timers.delete(k);
  };
  win.requestIdleCallback = (f) => timer(() => f({ didTimeout: false, timeRemaining: () => 12 }), 1, [], false);
  win.cancelIdleCallback = win.clearTimeout;

  const ownRandom = win.Math.random;
  return {
    now,
    /** The real time (ms), whatever the page's does. */
    real: realNow,
    get held() {
      return held;
    },
    hold() {
      if (held) return;
      own = now();
      held = true;
      for (const w of timers.values()) {
        if (w.real) never(w.real);
        w.real = null;
      }
    },
    go() {
      if (!held) return;
      behind = realNow() - own;
      held = false;
      for (const [k, w] of timers) arm(k, w);
    },
    to(t) {
      if (!held) throw new Error('the clock runs by itself: hold() first');
      for (let i = 0; i < 20000; i++) {
        let next = null;
        for (const e of timers) if (e[1].due <= t && (!next || e[1].due < next[1].due)) next = e;
        if (!next) break;
        own = Math.max(own, next[1].due);
        fire(...next);
      }
      own = Math.max(own, t);
      draw();
    },
    /** Real time passes (files, workers, the chip), the page's does not. */
    wait: (ms) => new Promise((r) => later(r, ms)),
    seed(n) {
      let s = n >>> 0;
      win.Math.random = n === null ? ownRandom : () => {
        s = (s + 0x6d2b79f5) >>> 0;
        let x = Math.imul(s ^ (s >>> 15), 1 | s);
        x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
        return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
      };
    },
  };
}
