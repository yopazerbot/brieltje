// Where in the cafés there is something to play (tools/toy_seats.py writes them out of the cafés' own data): for the page and
// for the server, which checks that whoever plays stands there.
import PLACES from './toy_places.json' with { type: 'json' };

/** m from a dart board's face to the line you throw from, and from the line to the middle of whoever stands at it. */
export const LINE = 2.37;
export const STAND = 0.2;
/** The name the café's regular (shared/regular.mjs) has in a game: letters, digits, _ and - are all a player's name can have (server/accounts.mjs). */
export const REGULAR = '*';

/** The dart boards: the bull's middle on the face, the way someone looks who looks at it (a camera's yaw), the floor. */
export const BOARDS = PLACES.boards;
/** The pool tables: the bed's middle, how it is turned (its length along x at 0), the floor, the cloth's height over it. */
export const POOLS = PLACES.pools;
/** m from a pool table's middle, along it and across, where its outer edge is. */
export const POOL_EDGE = [1.12, 0.635];

/** The tables for table football: the middle, how they are turned (at 0 the red goal at -x, red's side at +z), the floor. */
export const KICKERS = PLACES.kickers;
/** m from such a table's middle, along it and across, where its edge is, with its rods' handles. */
export const KICKER_EDGE = [0.73, 0.6];
/** The side of table `b` someone at (x, z) stands on: 0 red's, 1 blue's. */
export const sideAt = (b, x, z) => ((x - b.x) * Math.sin(b.yaw) + (z - b.z) * Math.cos(b.yaw) < 0 ? 1 : 0);

/** On the stage of the Sparrenhof's party hall: the drums and the keyboard, their middles, the way whoever plays looks (a camera's yaw), the stage's floor. */
export const DRUMS = PLACES.drums;
export const KEYBOARDS = PLACES.keyboard;
/** m from the middle, along and across, where their edges are. */
export const DRUMS_EDGE = [0.75, 0.55];
export const KEYS_EDGE = [0.6, 0.18];

/** The switch for the party in that hall: its middle on the wall, the way someone looks who stands before it, the floor. */
export const SWITCHES = PLACES.switches;

/** m from (x, z) to the edge (`edge`: how far from the middle, along and across) of table `b`; 0 over it. */
export function toTable(b, edge, x, z) {
  const c = Math.cos(b.yaw), s = Math.sin(b.yaw);
  const u = Math.max(0, Math.abs((x - b.x) * c - (z - b.z) * s) - edge[0]);
  const v = Math.max(0, Math.abs((x - b.x) * s + (z - b.z) * c) - edge[1]);
  return Math.sqrt(u * u + v * v);
}

/** The way someone looks at `yaw`, and to their right, on the plan. */
export const ahead = (yaw) => [-Math.sin(yaw), -Math.cos(yaw)];
export const right = (yaw) => [Math.cos(yaw), -Math.sin(yaw)];

/** Where whoever throws stands before board `b`; `back` and `side` (m, to the right) from there. */
export function throwSpot(b, back = 0, side = 0) {
  const [fx, fz] = ahead(b.yaw);
  const [rx, rz] = right(b.yaw);
  const d = LINE + STAND + back;
  return [b.x - fx * d + rx * side, b.z - fz * d + rz * side];
}
