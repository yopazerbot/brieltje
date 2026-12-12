// The server's safety net (Yoshi, 12 Dec 2026: "make sure that when multiple people play at once, they all stay in sync,
// especially as we plan for the LAN party. This needs to be super stable."). A mistake in a timer's callback (the game's
// tick, a countdown, a rocket's flight) or in a socket's close used to end the whole process: everyone dropped, the
// evening's state gone. Each such callback now runs through guard(): an error is logged as one JSON line, like the
// server's other log events, and the server carries on. The same error from the same place is logged at most once every
// EVERY_MS (with how many were left out since), so a tick that throws twenty times a second can't flood the log.
// Every error is counted on the host's server panel (server/monitor.mjs faults).
//
// An error that comes back every time (a tick that throws twenty times a second) is no longer only logged: a place that
// failed without one success in between for STUCK_MS gets its way out (safely's `stuck`), once per such run. The game's
// round break that can't end is ended (game.mjs tick.round); a tick that can't be sent to anyone ends the process
// (wedged): every page froze while the pings still came, so none would reconnect. The platform starts the server again
// (Docker's restart: on-failure at a LAN night, Railway's restart on failure); the evening is kept (server/hostKeep.mjs)
// and the sessions are stored, so the pages connect again to where they were.

import { monitor } from './monitor.mjs';

const EVERY_MS = 10_000;
/** A place that failed this long without one success in between is stuck: its way out is taken (safely). */
export const STUCK_MS = 10_000;
const KEEP = 200; // places remembered for the rate limit at most (the oldest go)
const last = new Map(); // what -> { at, skipped }
/** A run of failures holds only while the calls come: a gap this long (ms) with no call starts it again (safely). */
export const GAP_MS = 2000;
// Owner (a game: each Zombies room is one of its own) -> what -> { since, at }: when its unbroken run of failures began, and
// its last failure. Per owner: a healthy room's success must not wipe a broken room's run of the same name.
let runs = new WeakMap();
const ANY = {}; // the owner when none is given
let onWedged = null; // what ends the process when the tick itself is stuck (server.mjs)

/** The first few lines of an error's stack under its message, short: where it happened, for the log. */
function stackOf(e) {
  const lines = typeof e?.stack === 'string' ? e.stack.split('\n').slice(1, 5).map((l) => l.trim().slice(0, 200)) : [];
  return lines.length ? lines : undefined;
}

/**
 * Something failed at `what` (a short name of the place: 'tick', 'close', 'rocket'...): counted, and logged unless the same
 * place was logged in the last EVERY_MS. `extra`: a few more fields for the line (a player's name).
 */
export function fault(what, e, extra = {}, now = Date.now()) {
  monitor.fault();
  const seen = last.get(what);
  if (seen && now - seen.at < EVERY_MS) {
    seen.skipped++;
    return;
  }
  last.delete(what);
  last.set(what, { at: now, skipped: 0 });
  while (last.size > KEEP) last.delete(last.keys().next().value);
  const line = { event: 'fault', what, ...extra, error: String(e?.message ?? e).slice(0, 300), stack: stackOf(e), ...(seen?.skipped ? { skipped: seen.skipped } : {}) };
  try {
    console.error(JSON.stringify(line));
  } catch {
    // a log that can't be written is no reason to stop
  }
}

/** `fn`, run so that an error in it is logged (fault) and never thrown on: for timers and socket events. */
export function guard(what, fn) {
  return function guarded(...args) {
    try {
      return fn.apply(this, args);
    } catch (e) {
      fault(what, e);
      return undefined;
    }
  };
}

/**
 * `fn()` now, guarded the same way (a step of the tick). `stuck`: the way out when `what` (of `owner`: a game) has failed
 * call after call for STUCK_MS, without one success and without a gap of GAP_MS between two calls; called once (logged as
 * 'stuck'), then a new run of failures starts the clock again. Two single faults an hour apart are never a run.
 */
export function safely(what, fn, stuck = null, now = Date.now(), owner = ANY) {
  try {
    const r = fn();
    if (stuck) runs.get(owner)?.delete(what);
    return r;
  } catch (e) {
    fault(what, e, {}, now);
    if (!stuck) return undefined;
    let mine = runs.get(owner);
    if (!mine) runs.set(owner, (mine = new Map()));
    const run = mine.get(what);
    if (!run || now - run.at > GAP_MS) mine.set(what, { since: now, at: now });
    else if (now - run.since < STUCK_MS) run.at = now;
    else {
      const since = run.since;
      mine.delete(what);
      try {
        console.error(JSON.stringify({ event: 'stuck', what, forS: Math.round((now - since) / 1000) }));
      } catch {
        // as in fault
      }
      try {
        stuck();
      } catch (e2) {
        fault(`${what}.stuck`, e2, {}, now);
      }
    }
    return undefined;
  }
}

/** What ends the process when the tick itself is stuck (server.mjs: the evening written, then exit). Null: only logged. */
export function setWedged(fn) {
  onWedged = fn;
}

/**
 * Started less than this long ago (s), a stuck tick doesn't end the process: it stays up, frozen, and says so. A fault that
 * comes back at once after each start would otherwise restart it again and again, and Railway gives up after 10 restarts
 * (its default "on failure" policy): the whole site would stay down. Docker would loop without end.
 */
export const EXIT_AFTER_S = 300;

/**
 * The tick of a game can't be sent to anyone, again and again: the process ends so the platform starts it again (see the
 * top), unless it started less than EXIT_AFTER_S ago (`upS`). Whether it was told to end.
 */
export function wedged(what, upS = process.uptime()) {
  const exit = !!onWedged && upS >= EXIT_AFTER_S;
  try {
    console.error(JSON.stringify({ event: 'wedged', what, exit, upS: Math.round(upS) }));
  } catch {
    // as in fault
  }
  if (exit) onWedged(what);
  return exit;
}

/** For the tests: the rate limit forgotten. */
export function resetFaults() {
  last.clear();
  runs = new WeakMap();
}
