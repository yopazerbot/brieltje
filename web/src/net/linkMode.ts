/**
 * Alone, together, or together with the connection down (main.ts `link`), as logic without a socket so node can test
 * it (linkMode.test.mjs).
 *
 * - 'alone': never joined, or chose to play alone. The page decides everything itself: its pickups, its strongmen's
 *   blows, the village police, its furniture, getting into a car.
 * - 'live': the connection is open. The server decides, and the page asks it.
 * - 'down': joined, but the connection is gone and the page is connecting again (src/net/client.ts: 8 s to notice a
 *   silent socket, then tries up to 20 s apart). Nothing the server decides happens: no car, horse or bike is mounted,
 *   no pickup taken, no furniture placed, no hit decided here, and the simulations of playing alone don't start. Before,
 *   `!net.connected` read as alone, so a Wi-Fi hiccup at a game night ran the alone path, and the welcome afterwards
 *   undid it: the player saw a snap back and lost what they did. The top of the screen says it reconnects (net.lost).
 */
export type Link = 'alone' | 'live' | 'down';

/**
 * `joined`: the page plays together (an account picked for it, or a watch view); `open`: its socket is open. An open
 * socket is always 'live' (the server's word comes in), even before `joined` says so.
 */
export function linkMode(joined: boolean, open: boolean): Link {
  if (open) return 'live';
  return joined ? 'down' : 'alone';
}
