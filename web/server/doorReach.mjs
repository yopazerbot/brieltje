// Whether a door a page says it swung (`door`, server/game.mjs) is within reach of its player, where the server has them.
// A page takes hold of a leaf from 2.6 m, from the eye (src/world/doors.ts REACH). Before (24 Dec 2026) the server asked only
// whether the door exists, whether its home is yours to open and how quick you are: a page could slam any public door of the
// map from anywhere, or shut one in front of players a village away (attack class: broken access control, a missing check of
// the sender's place; server/paneReach.mjs is the same for windows).

/** m: how far from the eye a page takes hold of a leaf (src/world/doors.ts) */
export const DOOR_REACH = 2.6;
/** m: on top of it, for the server's place of a player lagging a little behind the page's: more than half a second's run. */
export const DOOR_SLACK = 3;
/** m: the eye over the feet (src/player.ts) */
const EYE = 1.65;

/**
 * Door id -> its leaves, each { x, z, r, y0, y1 } in the game's coordinates: a circle round the leaf's end `a` (its hinge),
 * as wide as the leaf ever comes: its width, and how far it slides. `frame` ({ o, a, floor }): the home's own, when the
 * doors are given in it (as src/world/walkIn.ts turns them). Added to `spots`.
 */
export function doorSpots(doors, frame = null, spots = new Map()) {
  const c = Math.cos(frame?.a ?? 0);
  const s = Math.sin(frame?.a ?? 0);
  const [ox, oz] = frame?.o ?? [0, 0];
  const up = frame?.floor ?? 0;
  for (const d of doors) {
    spots.set(d.id, d.panels.map(({ a, b, slide = [0, 0], offset = 0 }) => ({
      x: ox + a[0] * c + a[1] * s,
      z: oz - a[0] * s + a[1] * c,
      r: Math.hypot(b[0] - a[0], b[1] - a[1]) + Math.hypot(slide[0], slide[1]) + Math.abs(offset),
      y0: d.y0 + up,
      y1: d.y1 + up,
    })));
  }
  return spots;
}

/** Whether someone whose feet are at (x, y, z) is near enough to swing door `id`; false for a door that has no place. */
export function doorWithin(spots, id, x, y, z) {
  const far = DOOR_REACH + DOOR_SLACK;
  const eye = y + EYE;
  return (spots.get(id) ?? []).some((l) => Math.hypot(x - l.x, z - l.z) <= l.r + far && eye >= l.y0 - far && eye <= l.y1 + far);
}
