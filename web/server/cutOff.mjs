// Ending a connection from our side, one way for every reason (replaced, kicked, session ended, room closed, moved to a
// room, too many messages, no room in the house). WebSocket's close() only asks: the other side has to answer, and until it
// does (the library waits 30 s) the socket stays open and what it sends still arrives. An honest page answers at once; one
// that doesn't kept playing for that half minute after a kick, or beside the connection that took its place (use of an
// ended session). So the connection is deaf from that moment (`ended`, Game.receive), and cut off soon.

/** ms an ended connection has to answer before the socket is ended without it. */
export const CUT_MS = 1000;
const CLOSED = 3; // WebSocket.CLOSED

/**
 * Ends the connection of `p` (a player, a watch view, or { ws } of one that never came in) with close code `code`. Once:
 * a second call does nothing. A flag game's guard or an officer has a stand-in that is closed already: nothing to wait for.
 */
export function cutOff(p, code, why) {
  if (p.ended) return;
  p.ended = true;
  const { ws } = p;
  try {
    ws.close(code, why);
  } catch {
    // no longer there: cut off below
  }
  if (ws.readyState === CLOSED) return;
  setTimeout(() => ws.readyState !== CLOSED && ws.terminate?.(), CUT_MS).unref?.();
}
