// A page that can't keep up (Yoshi, 12 Dec 2026: "There will be a combo of wifi and cable players"). The server wrote
// every tick to every socket whatever was still waiting to go out: on a weak Wi-Fi link the queue grew without end, the
// page fell seconds behind, and the server's memory grew with it. Now, before each tick (server/game.mjs snapshot):
//
// - More than SLOW_BYTES waiting: this page's tick is skipped (the moves it would have carried are stale by the next
//   one anyway). Its one-off messages (a kill, a chat line, a door, a game's start) still go out in order: nothing that
//   changes the state is dropped. Once the queue is under RESUME_BYTES (well under SLOW_BYTES: a full tick at once
//   would fill it again right away, and the page stayed seconds behind for good), its next tick carries everything
//   (`full`), as a page that just joined gets, so every figure, car and zombie is where the server has it.
// - Behind for more than BEHIND_MS without draining, or more than DROP_BYTES waiting (its one-off messages pile up, a
//   page that stopped reading): it can't catch up. The connection is closed (SLOW_CLOSE; the page connects again at once
//   as after any drop, src/net/client.ts) and the page starts again from a fresh welcome.
//
// Both are counted on the host's server panel (server/monitor.mjs slowSkips, slowCloses), and a close is logged.

import { monitor } from './monitor.mjs';

export const SLOW_BYTES = 256 * 1024;
/** Once behind, ticks start again only under this much waiting */
export const RESUME_BYTES = 32 * 1024;
/** Behind this long (ms) without draining: closed, to start fresh */
export const BEHIND_MS = 10_000;
export const DROP_BYTES = 4 * 1024 * 1024;
/** The close code for a page too far behind: any code but 4000 to 4005 makes the page connect again at once. */
export const SLOW_CLOSE = 4008;

/**
 * Whether page `p` ({ ws, full }) gets this tick: 'send', 'skip' (behind: not now) or 'closed' (too far behind, its
 * connection ended). Back under RESUME_BYTES after a skip, its next tick is a full one (`p.full`, `p.resync`).
 */
export function backlog(p, name = '', now = Date.now()) {
  const queued = p.ws.bufferedAmount ?? 0;
  const behindS = p.behind ? now - p.behindSince : 0;
  if (queued > DROP_BYTES || (p.behind && queued > RESUME_BYTES && behindS > BEHIND_MS)) {
    p.behind = false;
    monitor.slowClose();
    console.error(JSON.stringify({ event: 'slow_close', username: name || undefined, queuedKB: Math.round(queued / 1024), behindS: Math.round(behindS / 1000) }));
    try {
      p.ws.close(SLOW_CLOSE, 'Too far behind');
    } finally {
      p.ws.terminate?.(); // the close frame waits behind the queue: the socket ends now, its 'close' frees what it held
    }
    return 'closed';
  }
  if (queued > (p.behind ? RESUME_BYTES : SLOW_BYTES)) {
    if (!p.behind) p.behindSince = now;
    p.behind = true;
    monitor.slowSkip();
    return 'skip';
  }
  if (p.behind) {
    p.behind = false;
    p.full = true; // everything again, as on joining
    p.resync = true; // but it still has the things it had (game.mjs snapshot: what went out of sight meanwhile is named)
  }
  return 'send';
}
