// Where in the cafés there is something to play (tools/toy_seats.py writes them out of the cafés' own data): for the page and
// for the server, which checks that whoever plays stands there.
import PLACES from './toy_places.json' with { type: 'json' };

/** m from a dart board's face to the line you throw from, and from the line to the middle of whoever stands at it. */
export const LINE = 2.37;
export const STAND = 0.2;

/** The dart boards: the bull's middle on the face, the way someone looks who looks at it (a camera's yaw), the floor. */
export const BOARDS = PLACES.boards;
/** The pool tables: the bed's middle, how it is turned (its length along x at 0), the floor, the cloth's height over it. */
export const POOLS = PLACES.pools;
/** m from a pool table's middle, along it and across, where its outer edge is. */
export const POOL_EDGE = [1.12, 0.635];

/** m from (x, z) to the edge of pool table `b`; 0 over it. */
export function toPool(b, x, z) {
  const c = Math.cos(b.yaw), s = Math.sin(b.yaw);
  const u = Math.max(0, Math.abs((x - b.x) * c - (z - b.z) * s) - POOL_EDGE[0]);
  const v = Math.max(0, Math.abs((x - b.x) * s + (z - b.z) * c) - POOL_EDGE[1]);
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
