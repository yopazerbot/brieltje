// The server's safety net (Yoshi, 12 Dec 2026: "make sure that when multiple people play at once, they all stay in sync,
// especially as we plan for the LAN party. This needs to be super stable."). A mistake in a timer's callback (the game's
// tick, a countdown, a rocket's flight) or in a socket's close used to end the whole process: everyone dropped, the
// evening's state gone. Each such callback now runs through guard(): an error is logged as one JSON line, like the
// server's other log events, and the server carries on. The same error from the same place is logged at most once every
// EVERY_MS (with how many were left out since), so a tick that throws twenty times a second can't flood the log.
// Every error is counted on the host's server panel (server/monitor.mjs faults).

import { monitor } from './monitor.mjs';

const EVERY_MS = 10_000;
const KEEP = 200; // places remembered for the rate limit at most (the oldest go)
const last = new Map(); // what -> { at, skipped }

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

/** `fn()` now, guarded the same way (a step of the tick). */
export function safely(what, fn) {
  try {
    return fn();
  } catch (e) {
    fault(what, e);
    return undefined;
  }
}

/** For the tests: the rate limit forgotten. */
export function resetFaults() {
  last.clear();
}
