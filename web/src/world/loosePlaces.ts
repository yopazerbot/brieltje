/**
 * Where the small loose things stand (world/looseThings.ts draws them, world/looseProps.ts moves them): numbers only, no
 * imports, so the node tests can hold them against the doors, the starts, the timed routes, the traffic's lanes and the
 * villagers' ways (world/loosePlaces.test.mjs).
 *
 * Made up, not what anyone has: crates of empties by the back doors of the cafés, the hall and the football canteen, cones
 * and buckets round the scaffold on the square and round a mended patch of road, scooters and balls at the school, a
 * few straw bales by the riding ring, and by one letterbox in STREET_EVERY along the streets a ball, a scooter, a bucket
 * with a watering can, or pots of heather. They stop nobody; even so none stands in a doorway or on a lane.
 */

export type ThingKind = 'crate' | 'cone' | 'bucket' | 'can' | 'pot' | 'ball' | 'scooter' | 'chair' | 'bale' | 'tin';

export interface Thing {
  kind: ThingKind;
  x: number;
  z: number;
  /** Its front +z turned by this */
  yaw: number;
  /** Metres over the ground at its foot: on another one */
  up?: number;
  /** Where the ground is looked up for it, if not under it: under the lowest of its pile, so that they fit together */
  footX?: number;
  footZ?: number;
  lean?: number;
  color?: string;
  pile?: number;
}

/** A spot: its middle, and the way its front (+z) faces. What stands there is given in its frame: x along it, z out of it. */
interface Spot { x: number; z: number; yaw: number }

const [RED, YELLOW, BLUE, GREEN, BROWN] = ['#a81d15', '#dba114', '#1d4c93', '#1d6a3c', '#6b3c1f'];
const [BLACK, ZINC] = ['#25272a', '#a9afb2'];
const WHITE = '#ffffff';

const CRATE_H = 0.28;
const BALE_H = 0.355;

const put = (s: Spot, x: number, z: number): [number, number] => [s.x + x * Math.cos(s.yaw) + z * Math.sin(s.yaw), s.z - x * Math.sin(s.yaw) + z * Math.cos(s.yaw)];

let piles = 0;

/** A stack of crates against the wall behind the spot, bottom one first; each a little askew on the one under it. */
function stack(s: Spot, x: number, colors: string[]): Thing[] {
  const pile = ++piles;
  const [fx, fz] = put(s, x, 0.17);
  return colors.map((color, k) => {
    const turn = (((k * 7 + pile * 5) % 9) - 4) * 0.012;
    const [px, pz] = put(s, x + (((k * 5 + pile * 3) % 7) - 3) * 0.003, 0.17 + ((k * 3 + pile) % 5) * 0.003);
    return { kind: 'crate', x: px, z: pz, footX: fx, footZ: fz, yaw: s.yaw + turn, up: k * CRATE_H, color, pile };
  });
}

const one = (s: Spot, kind: ThingKind, x: number, z: number, turn = 0, color?: string, lean?: number): Thing => {
  const [px, pz] = put(s, x, z);
  return { kind, x: px, z: pz, yaw: s.yaw + turn, color, lean };
};

/** The back wall of the café beside the church, under its lean-to: z out of the wall, x along it to the street (the door is at x -1.85 to -0.9). */
const KEET_BACK: Spot = { x: 536.17, z: -711.36, yaw: -1.7021 };
/** The side wall of the corner café, between its side door and the garage. */
const CORNER_SIDE: Spot = { x: 550.45, z: -751.0, yaw: -1.7403 };
/** The hall's low wing on its court, under the small high window: x along the wall to the street. */
const HALL_SIDE: Spot = { x: 500.92, z: -817.18, yaw: -1.8163 };
/** The school's yard: x along the long block from the street, z into it (world/schoolYard.ts LONG). */
const SCHOOL: Spot = { x: 475.4, z: -796.68, yaw: 1.4279 };
/** The Sparrenhof's back wall on its yard, beside the back door. */
const SPAR_BACK: Spot = { x: 682.31, z: 956.2, yaw: 1.489 };
/** The end wall of the football ground's canteen, on the car park. */
const CANTEEN: Spot = { x: -296.62, z: -1183.2, yaw: Math.PI / 2 };
/** Behind the stalls of the Christmas market. */
const STALLS: Spot = { x: 516.5, z: -763.2, yaw: -Math.PI / 2 };
/** The meadow beside the main house, its far end: its front to the street. */
const MEADOW: Spot = { x: 18.5, z: -11, yaw: 0.06 };
const MAP: Spot = { x: 0, z: 0, yaw: 0 };

/** Three bales in a row with a fourth across them, and empty tins along the top. */
function gallery(s: Spot): Thing[] {
  const pile = ++piles;
  const [footX, footZ] = put(s, 0, 0);
  const on = (kind: ThingKind, x: number, z: number, up: number, turn = 0): Thing => ({ ...one(s, kind, x, z, turn), footX, footZ, up, pile });
  return [
    on('bale', -0.93, 0, 0, 0.02), on('bale', 0, 0.01, 0, -0.015), on('bale', 0.93, 0, 0, 0.03),
    on('bale', 0.02, -0.02, BALE_H, 0.05),
    ...[-0.3, -0.02, 0.27].map((x, i) => on('tin', x, 0.03 - (i % 2) * 0.05, 2 * BALE_H, i)),
    ...[-1.2, -0.95, -0.68, 0.72, 0.98, 1.22].map((x, i) => on('tin', x, (i % 3) * 0.05 - 0.04, BALE_H, i * 1.3)),
  ];
}

/** All of it but what stands along the streets. `market`: the Christmas market is on the square. */
export function layOut(market: boolean): Thing[] {
  piles = 0;
  const bales = ++piles;
  const [bx, bz] = [-75.5, 386.0];
  return [
    // The café beside the church
    ...stack(KEET_BACK, 0.35, [RED, RED, YELLOW, RED]), ...stack(KEET_BACK, 0.8, [YELLOW, YELLOW, BROWN]), ...stack(KEET_BACK, 1.25, [GREEN, RED]),
    one(KEET_BACK, 'crate', 0.75, 0.8, 0.5, BLUE), one(KEET_BACK, 'bucket', -2.75, 0.3, 0, ZINC),
    // The corner café
    ...stack(CORNER_SIDE, -0.35, [BROWN, YELLOW, YELLOW]), ...stack(CORNER_SIDE, 0.1, [RED, RED]),
    // The hall beside the school
    ...stack(HALL_SIDE, 0.0, [BLUE, BLUE, RED, BLUE]), ...stack(HALL_SIDE, -0.45, [RED, YELLOW, YELLOW]), one(HALL_SIDE, 'crate', -1.05, 0.3, -0.3, GREEN),
    // The Sparrenhof
    ...stack(SPAR_BACK, 0.1, [YELLOW, YELLOW, RED, RED]), ...stack(SPAR_BACK, 0.55, [BROWN, BROWN, GREEN]), ...stack(SPAR_BACK, 1.0, [RED]), one(SPAR_BACK, 'bucket', 1.55, 0.3, 0, BLACK),
    one(MAP, 'pot', 654.95, 952.3, 0.3), one(MAP, 'pot', 654.75, 955.95, 1.4), one(MAP, 'ball', 648.3, 964.4, 0, RED),
    // The football ground's car park: the canteen's empties, three balls by the gate, cones round the mended patch
    ...stack(CANTEEN, 0, [RED, YELLOW, RED]), ...stack(CANTEEN, -0.45, [BLUE, BLUE]),
    one(MAP, 'ball', -295.4, -1194.9, 0.4, WHITE), one(MAP, 'ball', -294.7, -1194.2, 1.9, WHITE), one(MAP, 'ball', -295.9, -1193.8, 3.2, YELLOW),
    ...[[-281.9, -1189.5], [-279.4, -1189.7], [-276.9, -1189.4], [-276.8, -1187.8], [-279.3, -1187.7], [-281.8, -1187.9]].map(([x, z], i) => one(MAP, 'cone', x, z, i * 0.7)),
    // The scaffold on the church square: its cones, and what the masons left
    ...[[518.7, -777.9], [521.1, -777.5], [523.6, -777.5]].map(([x, z], i) => one(MAP, 'cone', x, z, i * 0.9 + 0.2)),
    one(MAP, 'bucket', 519.6, -778.5, 0.4, BLACK), one(MAP, 'bucket', 519.95, -778.25, 1.7, BLACK), one(MAP, 'bucket', 524.1, -778.1, 2.6, ZINC),
    // Behind the market's stalls while it stands
    ...(market ? [...stack(STALLS, 0, [BROWN, RED, RED]), ...stack(STALLS, 0.46, [RED, BROWN]), ...stack(STALLS, -4.4, [YELLOW, GREEN])] : []),
    // The school: scooters under the painted wall of the shed, balls that got out of their cage
    ...['#b8402f', '#2f6fa8', '#d9a62e', '#4d8f52'].map((c, k) => one(SCHOOL, 'scooter', 31.45, -17 + k * 0.42, Math.PI + (k % 2 ? 0.05 : -0.04), c, -0.13)),
    one(SCHOOL, 'ball', 30.4, -13.3, 0.3, RED), one(SCHOOL, 'ball', 30.75, -14.9, 1.4, WHITE), one(SCHOOL, 'ball', 28.6, -12.5, 2.2, YELLOW), one(SCHOOL, 'ball', 24.6, -13.6, 0.9, BLUE),
    // The street before the main house: cones on the verge by a patch of new asphalt, off the traffic's lane; the lawns
    ...[[-10.0, 15.95], [-7.9, 16.0], [-5.8, 15.95]].map(([x, z], i) => one(MAP, 'cone', x, z, i * 1.1)),
    one(MAP, 'ball', 7.4, -9.6, 0.5, RED), one(MAP, 'ball', 2.3, -12.6, 2.4, WHITE), one(MAP, 'ball', 95.6, 200.6, 1.1, WHITE), one(MAP, 'ball', 97.4, 197.2, 0.2, BLUE),
    ...[[90.3, 168.7], [91.4, 168.9], [92.6, 170.8], [91.6, 171.1]].map(([x, z], i) => one(MAP, 'cone', x, z, i * 0.8)),
    ...gallery(MEADOW),
    // By the judge's hut of the riding ring
    ...[[0, 0, 0], [-0.5, 0.13, 0], [-0.24, 0.06, BALE_H]].map(([dx, dz, up], i) => ({ kind: 'bale', x: bx + dx, z: bz + dz, footX: bx, footZ: bz, up, yaw: 1.33 + i * 0.05, pile: bales }) as Thing),
    one(MAP, 'bucket', -73.9, 381.9, 0, BLACK), one(MAP, 'bucket', -72.8, 375.9, 1, ZINC),
  ];
}

/** Of the letterboxes along the streets one in so many has something by it. */
const STREET_EVERY = 4;
/** Not by these: before a door, or where the villagers walk (world/loosePlaces.test.mjs says which) */
const NOT_BY = [30, 182];
const KIDS = ['#b8402f', '#2f6fa8', '#d9a62e', '#7b4fa0', '#e0e0dd'];

/**
 * By some letterboxes (x, z, their slot's turn to the street; web/src/data/roads.json), a step into the garden: a ball, a
 * scooter, a bucket and a watering can, or two pots of heather. `free`: whether there is room for one there.
 */
export function streetThings(boxes: readonly (readonly number[])[], free: (t: Thing) => boolean): Thing[] {
  const out: Thing[] = [];
  boxes.forEach(([x, z, yaw], i) => {
    if (i % STREET_EVERY !== 2 || NOT_BY.includes(i)) return;
    const s: Spot = { x, z, yaw };
    const roll = (i * 2654435761) >>> 0;
    const side = roll % 2 ? 1 : -1;
    const tint = KIDS[(roll >>> 3) % KIDS.length];
    const turn = ((roll >>> 5) % 628) / 100;
    const what: Thing[] = [
      () => [one(s, 'ball', side * 1.7, -0.9, turn, tint)],
      () => [one(s, 'pot', side * 0.55, -0.12, turn), one(s, 'pot', side * 0.9, -0.2, turn + 2)],
      () => [one(s, 'scooter', side * 1.3, -0.75, turn, tint, 0.12)],
      () => [one(s, 'bucket', side * 0.75, -0.45, turn, roll & 64 ? BLACK : ZINC), one(s, 'can', side * 1.15, -0.55, turn, roll & 128 ? GREEN : ZINC)],
      () => [one(s, 'pot', side * 0.6, -0.15, turn), one(s, 'can', side * 1.0, -0.4, turn, GREEN)],
    ][(roll >>> 9) % 5]();
    out.push(...what.filter(free));
  });
  return out;
}
