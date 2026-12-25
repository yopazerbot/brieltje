// The way from a front door to the road, on foot, past the cars parked there: for tools/drive_cars.mjs, which parks them,
// and web/src/world/parkedCars.test.mjs, which checks them.
import { boxDistance, boxesOverlap } from '../web/shared/parking.mjs';

/** m: half a body with a little to spare, a step of the search, and from this far off one is out in the open */
const BODY = 0.3;
const STEP = 0.3;
const OPEN = 24;
/** m before a door that stay free of a car, and how far beside the door's middle */
const BEFORE = [0.5, 1, 1.5];
const BESIDE = 0.7;
/** m before a garage door that opens */
const DRIVE_IN = 2.6;

const inRing = (x, z, ring) => {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i], [xj, zj] = ring[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) hit = !hit;
  }
  return hit;
};
const toRing = (x, z, ring) => Math.min(...ring.map(([ax, az], i) => {
  const [bx, bz] = ring[(i + 1) % ring.length], dx = bx - ax, dz = bz - az;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(x - ax - t * dx, z - az - t * dz);
}));

/**
 * The front doors one can see, [x, z, the way out x, z]: the map data's (village.json, house_shell.json), but not of a
 * house a model of ours stands for (`drawn`: world/drawnWalls.json), and those models' own (`models`: modelDoors.json).
 */
export function frontDoors({ village, shell, models, drawn, height }) {
  const outlines = Object.values(drawn.houses).flat().map(([ring]) => ({ ring, x: ring[0][0], z: ring[0][1], r: Math.max(...ring.map(([x, z]) => Math.hypot(x - ring[0][0], z - ring[0][1]))) + 1 }));
  const modelled = (x, z) => outlines.some((o) => Math.hypot(o.x - x, o.z - z) < o.r && (inRing(x, z, o.ring) || toRing(x, z, o.ring) < 0.8));
  const doors = Object.values(models.models).flatMap((m) => m.doors.flat()).filter((d) => d[6] === 'd').map(([ax, az, bx, bz, nx, nz]) => [(ax + bx) / 2, (az + bz) / 2, nx, nz]);
  for (const o of [...village.openings, ...(shell.surroundings.openings ?? [])]) {
    const x = (o.a[0] + o.b[0]) / 2, z = (o.a[1] + o.b[1]) / 2;
    if (o.k === 'd' && !o.shed && o.y[0] < height(x, z) + 1.5 && !modelled(x, z)) doors.push([x, z, o.n[0], o.n[1]]); // not a balcony's
  }
  return doors;
}

/** Whether a car (x, z, yaw, halfL, halfW) stands right before a door. */
export const beforeDoor = ([x, z, nx, nz], car) => BEFORE.some((d) => boxDistance(car, x + nx * d, z + nz * d) < BESIDE);

/**
 * What stays free of a car before the garage doors that open: a box ({ x, z, yaw, halfL, halfW }) before each. `shells`: the homes'
 * one can enter (web/src/data/*_shell.json); a garage door is a leaf that lifts.
 */
export const garageWays = (shells) => shells.flatMap(({ frame, centre, doors }) => doors.flatMap((d) => d.panels.filter((p) => p.lift).map(({ a, b }) => {
  const [cos, sin] = [Math.cos(frame.a), Math.sin(frame.a)];
  const [[ax, az], [bx, bz]] = [a, b].map(([x, z]) => [frame.o[0] + x * cos + z * sin, frame.o[1] - x * sin + z * cos]);
  const [x, z, wide] = [(ax + bx) / 2, (az + bz) / 2, Math.hypot(bx - ax, bz - az)];
  let [nx, nz] = [(bz - az) / wide, (ax - bx) / wide]; // out: away from the home's middle
  if (nx * (x - centre[0]) + nz * (z - centre[1]) < 0) [nx, nz] = [-nx, -nz];
  return { x: x + (nx * DRIVE_IN) / 2, z: z + (nz * DRIVE_IN) / 2, yaw: Math.atan2(-nx, -nz), halfL: DRIVE_IN / 2, halfW: wide / 2 };
})));

/** Whether a car stands in the way of one of them. */
export const beforeGarage = (ways, car) => ways.some((w) => boxesOverlap(w, car));

/**
 * Whether one can walk from a door to the road, or 24 m off into the open, with those cars there. `solids`:
 * shared/parking.mjs makeSolids; `road(x, z)`: on a road. Null when the door has no free ground before it at all.
 */
export function wayOut([x, z, nx, nz], cars, { solids, height, road }) {
  const near = cars.filter((c) => Math.hypot(c.x - x, c.z - z) < OPEN + 4);
  const free = (px, pz) => {
    const y = height(px, pz) - 0.1;
    return !near.some((c) => boxDistance(c, px, pz) < BODY) && solids.boxFree(px, pz, 0, BODY, BODY, y + 0.55, y + 1.75);
  };
  const off = [0.5, 0.7, 0.9, 1.2].find((d) => free(x + nx * d, z + nz * d));
  if (off === undefined) return null;
  const [sx, sz] = [x + nx * off, z + nz * off];
  const seen = new Set([0]);
  const queue = [[0, 0]];
  for (let q = 0; q < queue.length; q++) {
    const [i, j] = queue[q];
    for (const [a, b] of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]]) {
      const k = a * 5003 + b;
      if (seen.has(k)) continue;
      seen.add(k);
      const px = sx + a * STEP, pz = sz + b * STEP;
      if (!free(px, pz)) continue;
      if (road(px, pz) || Math.hypot(px - x, pz - z) > OPEN) return true;
      queue.push([a, b]);
    }
  }
  return false;
}
