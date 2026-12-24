// Where in the cafés there is something to play (tools/toy_seats.py writes them out of the cafés' own data): for the page and
// for the server, which checks that whoever plays stands there.
import PLACES from './toy_places.json' with { type: 'json' };

/** m from a dart board's face to the line you throw from, and from the line to the middle of whoever stands at it. */
export const LINE = 2.37;
export const STAND = 0.2;

/** The dart boards: the bull's middle on the face, the way someone looks who looks at it (a camera's yaw), the floor. */
export const BOARDS = PLACES.boards;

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
