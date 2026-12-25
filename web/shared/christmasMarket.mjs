/**
 * Where the small Christmas market on the church square stands (src/world/christmasMarket.ts builds it): four wooden
 * chalets in a row along the long house's gable on the square's west side, their counters to the tree, three standing
 * tables between them and the tree, and two bins. The page draws them and makes them solid; the
 * server's officers walk round them (server/police.mjs). When it stands: shared/calendar.mjs. Who is there:
 * shared/marketPeople.mjs. A test checks the spots (src/world/christmasMarket.test.mjs).
 *
 * The square is mostly spoken for: the cars' way through it (the traffic's lanes, web/src/data/roads.json), the
 * parking bays in front of the church and in the column by the shop, the tree, Sinterklaas's (and after him Santa's)
 * loop east of the tree, the bike rack and the portal by the street, the bus stop, the notice board. The open paving
 * west of the tree, between the long house and the tree, is the one stretch clear of all of them: the market fills it.
 * Sint-Maarten rides there in his week in November, three weeks before the market comes (src/world/season.ts), so the
 * two never meet.
 */

/** A chalet's size (m): along its front, front to back, and how far its counter reaches out of the front. */
export const CHALET = { w: 2.2, d: 2.0, counter: 0.22 };

const EAST = Math.PI / 2;

/**
 * The chalets, south to north along the long house's gable, facing the tree (east): the middle of the front wall on the
 * ground, and the way the front faces (it looks along (sin face, cos face)).
 */
export const CHALETS = [
  { x: 518.6, z: -762.1, face: EAST, goods: 'choco' },
  { x: 518.6, z: -764.5, face: EAST, goods: 'waffles' },
  { x: 518.6, z: -766.9, face: EAST, goods: 'smoutebollen' },
  { x: 518.6, z: -769.3, face: EAST, goods: 'decorations' },
];

/** The standing tables between the counters and the tree: middle and the cover's widest radius. */
export const TABLES = [
  { x: 521.8, z: -763.5 },
  { x: 523.7, z: -765.9 },
  { x: 522.3, z: -768.0 },
];
export const TABLE_R = 0.42;

/** The bins, one by the south end of the row and one between the tables and the tree, and how wide round they are. */
export const BINS = [
  { x: 519.0, z: -760.45 },
  { x: 524.6, z: -767.7 },
];
export const BIN_R = 0.25;

/** A chalet's outline on the plan (its walls and its counter), corners in order. */
export function chaletRing(c) {
  const fx = Math.sin(c.face);
  const fz = Math.cos(c.face);
  // Across the front: the front turned a quarter.
  const ax = fz;
  const az = -fx;
  const half = CHALET.w / 2 + 0.02;
  const corners = [
    [-half, CHALET.counter],
    [half, CHALET.counter],
    [half, -CHALET.d - 0.02],
    [-half, -CHALET.d - 0.02],
  ];
  return corners.map(([u, v]) => [c.x + ax * u + fx * v, c.z + az * u + fz * v]);
}

/** A table's outline on the plan: an octagon round its cover; and a bin's. */
export function tableRing(t, r = TABLE_R) {
  const ring = [];
  for (let i = 0; i < 8; i++) ring.push([t.x + Math.sin((i / 8) * Math.PI * 2) * r, t.z + Math.cos((i / 8) * Math.PI * 2) * r]);
  return ring;
}
export const binRing = (b) => tableRing(b, BIN_R);

/** The row of chalets as one box on the plan (they all face the same way, square to the map). */
const ROW = CHALETS.map(chaletRing).flat().reduce(
  (b, [x, z]) => ({ x0: Math.min(b.x0, x), x1: Math.max(b.x1, x), z0: Math.min(b.z0, z), z1: Math.max(b.z1, z) }),
  { x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity },
);

/** Whether (x, z) lies in the row of chalets (the hand's breadth between two of them too), in a table or a bin, `room` m round them included. */
export function inMarket(x, z, room = 0) {
  if (x > ROW.x0 - room && x < ROW.x1 + room && z > ROW.z0 - room && z < ROW.z1 + room) return true;
  return TABLES.some((t) => Math.hypot(x - t.x, z - t.z) < TABLE_R + room) || BINS.some((b) => Math.hypot(x - b.x, z - b.z) < BIN_R + room);
}

/** Whether (x, z) lies behind the chalets, in the gap between their backs and the long house's gable: no place to stand about. */
export function behindMarket(x, z) {
  return x > ROW.x0 - 3 && x <= ROW.x0 && z > ROW.z0 - 0.5 && z < ROW.z1 + 0.5;
}
