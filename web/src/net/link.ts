/**
 * How the page keeps its connection to the server alive (src/net/client.ts), as logic without a socket
 * so node can test it (link.test.mjs).
 *
 * - The watchdog: the server sends something several times a second (the ticks, a full state at least
 *   once a second, a ping every 2 s), so a few seconds of silence means the connection hangs: Wi-Fi
 *   that dropped without a goodbye, a cable pulled. After UNSTABLE_MS the page says so in a small line;
 *   after DEAD_MS it gives the socket up and connects again. The same clock gives up a socket that
 *   doesn't open within DEAD_MS.
 * - A hidden tab never counts: the browser slows its timers (to once a minute after a while) and may
 *   freeze the page, so the silence it sees is its own. While hidden, and after a long gap between two
 *   checks (a frozen or throttled page, a long hitch while loading), the clock starts again.
 * - The retries: quick at first, never more than RETRY_MAX_MS apart, and each a random part shorter, so
 *   thirty pages that lost the server at the same moment don't all knock again at the same moment.
 *   After FAST_TRIES sockets in a row that never opened (a server down for longer, or a session that
 *   ended: the browser only sees a refused connection, never the server's 403), the waits grow up to
 *   RETRY_SLOW_MS. Only a good connection starts the count again (Backoff): its welcome arrived, or it
 *   stayed open STEADY_MS. A socket that opens and closes at once counts on.
 * - A full house (4003): the socket opens and closes at once, so it would never count as refused and
 *   would knock every half second. It waits FULL_MIN_MS to FULL_MAX_MS, at random.
 */

/** Silence (ms) before the page says the connection is unstable */
export const UNSTABLE_MS = 3000;
/** Silence (ms) before the page gives the socket up and connects again; also the longest wait for a socket to open */
export const DEAD_MS = 8000;
/** How often the watchdog looks (ms) */
export const CHECK_MS = 500;
/** A gap this long between two checks means the page itself stood still (frozen, throttled, a long hitch) */
export const GAP_MS = 2000;
/** The longest wait between two tries to connect (ms), for the first FAST_TRIES */
export const RETRY_MAX_MS = 3000;
/** Tries at the quick pace before the waits grow (about 15 s of trying) */
export const FAST_TRIES = 8;
/** The longest wait between two tries after that (ms) */
export const RETRY_SLOW_MS = 20000;
/** The wait before knocking again at a full house (ms): from FULL_MIN_MS to FULL_MAX_MS */
export const FULL_MIN_MS = 2000;
export const FULL_MAX_MS = 5000;

export type LinkState = 'ok' | 'unstable' | 'dead';

/**
 * The wait before try number `attempt` (0 the first after a loss): doubling from 500 ms up to RETRY_MAX_MS; from try
 * FAST_TRIES on, doubling again from there up to RETRY_SLOW_MS. Each 0 to 50 % shorter at random.
 */
export function retryDelay(attempt: number, rand: () => number = Math.random): number {
  const a = Math.max(0, Math.min(attempt, 40));
  const base = a < FAST_TRIES ? Math.min(RETRY_MAX_MS, 500 * 2 ** a) : Math.min(RETRY_SLOW_MS, RETRY_MAX_MS * 2 ** (a - FAST_TRIES + 1));
  return Math.round(base * (1 - rand() / 2));
}

/** The wait before knocking again at a full house (4003): FULL_MIN_MS to FULL_MAX_MS, at random. */
export function fullDelay(rand: () => number = Math.random): number {
  return Math.round(FULL_MIN_MS + rand() * (FULL_MAX_MS - FULL_MIN_MS));
}

/** The clock of silence on one socket. */
export class Watchdog {
  private heardAt = 0;
  private checkedAt = 0;

  /** A new socket, or a message on it: the silence starts again. */
  heard(now: number): void {
    this.heardAt = now;
    this.checkedAt = now;
  }

  /** The tab shown again: its silence while hidden doesn't count. */
  resume(now: number): void {
    this.heardAt = Math.max(this.heardAt, now);
    this.checkedAt = now;
  }

  /** How the connection is doing at `now`; `hidden`: the tab is hidden (it then always is 'ok'). */
  check(now: number, hidden: boolean): LinkState {
    const gap = now - this.checkedAt;
    this.checkedAt = now;
    if (hidden || gap > GAP_MS) {
      this.heardAt = Math.max(this.heardAt, now);
      return 'ok';
    }
    const silent = now - this.heardAt;
    return silent >= DEAD_MS ? 'dead' : silent >= UNSTABLE_MS ? 'unstable' : 'ok';
  }
}

/** A socket open this long (ms) counts as a good connection, even before its welcome. */
export const STEADY_MS = 5000;
/** Instant reconnects in a row (a room gone or full, a move into the duel) before they wait like any other retry. */
export const INSTANT_MAX = 3;

/**
 * The count of tries behind retryDelay. Only a good connection starts it again: one whose welcome arrived, or that
 * stayed open STEADY_MS. A socket that opens and closes at once (a server that takes the socket, then drops it) counts
 * on, so the waits still grow. The same count limits the instant reconnects to INSTANT_MAX in a row.
 */
export class Backoff {
  private attempt = 0;
  private instants = 0;
  private openedAt = -1;
  private good = false;

  /** The socket opened at `now`. */
  opened(now: number): void {
    this.openedAt = now;
    this.good = false;
  }

  /** The server's welcome arrived: a good connection. */
  welcomed(): void {
    this.good = true;
  }

  /** The socket closed (or was given up) at `now`: a good connection starts the count again. */
  closed(now: number): void {
    if (this.good || (this.openedAt >= 0 && now - this.openedAt >= STEADY_MS)) this.reset();
    this.openedAt = -1;
    this.good = false;
  }

  /** The wait (ms) before the next try. */
  next(rand: () => number = Math.random): number {
    return retryDelay(this.attempt++, rand);
  }

  /** May this close reconnect at once? False after INSTANT_MAX in a row: wait with next() instead. */
  instant(): boolean {
    if (this.instants >= INSTANT_MAX) return false;
    this.instants++;
    return true;
  }

  /** A fresh start (a move the page chose itself). */
  reset(): void {
    this.attempt = 0;
    this.instants = 0;
  }
}
