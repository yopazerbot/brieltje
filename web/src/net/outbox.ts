/**
 * What the page sends while its connection is slow (src/net/client.ts send), as logic without a socket so
 * node can test it (outbox.test.mjs).
 *
 * A WebSocket never refuses a message: what the network can't take yet waits in the browser
 * (`bufferedAmount`), and arrives late, in order. On weak Wi-Fi that queue grows, and everything in it
 * arrives seconds late: the player's own moves, and shots that hit someone where they stood long ago.
 * So, while more than CONGESTED_BYTES wait:
 *
 * - 'latest': the player's state (`state`, twenty a second: place, aim, the gun) is held, not queued.
 *   A newer one replaces it, and only the newest goes out once the queue drains. The server keeps
 *   the last one anyway, and every state holds the whole picture.
 * - 'lossy': the reports of a shot and of a hit (`shot`, `hit`, `vhit`, `zhit`, `sphit`, `clownhit`)
 *   are dropped. Late, they would show a shot that is long over, or hit someone where they no longer
 *   stand. The server decides every hit anyway; a dropped one simply didn't land.
 * - 'keep': everything else waits in the queue as before, because the server needs each one once:
 *   chat, joining and leaving a game, mode and team answers, doors, glass, getting in or out of a
 *   car, horse, bike or helicopter, grenades, rockets and other throws, pickups, revives, furniture,
 *   the ping's answer (`pong`), and any type not named here.
 */

/** Bytes waiting in the browser above which the connection counts as congested */
export const CONGESTED_BYTES = 4096;

export type SendKind = 'latest' | 'lossy' | 'keep';

const LATEST = new Set(['state']);
const LOSSY = new Set(['shot', 'hit', 'vhit', 'zhit', 'zpop', 'sphit', 'clownhit']);

/** How a message of type `t` is treated while the connection is congested. */
export function sendKind(t: unknown): SendKind {
  return typeof t !== 'string' ? 'keep' : LATEST.has(t) ? 'latest' : LOSSY.has(t) ? 'lossy' : 'keep';
}

/** The page's outgoing messages for one connection: what goes, what waits for the drain, what is dropped. */
export class Outbox {
  /** The newest state held back while congested (its text), sent once the queue drains */
  held: string | null = null;
  /** How many reports were dropped, and states replaced before they went out */
  dropped = 0;

  /**
   * Message `text` of type `t` with `buffered` bytes waiting: the texts to send now, in order (none when it
   * was held or dropped). A message the server needs takes a held state along before it, so the server
   * never gets the two the other way round (a state from inside the car after getting out).
   */
  offer(t: unknown, text: string, buffered: number): string[] {
    const kind = sendKind(t);
    if (kind === 'latest') {
      if (buffered <= CONGESTED_BYTES) {
        this.held = null; // this one is newer
        return [text];
      }
      if (this.held !== null) this.dropped++;
      this.held = text;
      return [];
    }
    if (kind === 'lossy') {
      if (buffered <= CONGESTED_BYTES) return [text];
      this.dropped++;
      return [];
    }
    const held = this.held;
    this.held = null;
    return held === null ? [text] : [held, text];
  }

  /** The held state to send now that `buffered` bytes wait, or null (none held, or still congested). */
  drain(buffered: number): string | null {
    if (this.held === null || buffered > CONGESTED_BYTES) return null;
    const text = this.held;
    this.held = null;
    return text;
  }

  /** A new connection: nothing of the old one is sent on it. */
  clear(): void {
    this.held = null;
  }
}
