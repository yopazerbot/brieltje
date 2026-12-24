// Cars on the drives round our home (web/src/data/roads.json, `parked`). tools/roads.py parks them in the outer village
// streets only, from 540 m out: nearer by, where players are most of the time, every drive stood empty.
//
//   node tools/drive_cars.mjs [--dry]
//
// Adds them at the end of the list, so that every other car keeps its number (shared/streetCars.mjs), and says how many
// are its own in `near`. Run again, it takes its own away first: run it after tools/roads.py, or after the village's
// data changed. web/src/world/parkedCars.test.mjs checks the result.
//
// A drive is paving a car can get to: over paving from the road, or a short stretch of grass before it, with nothing in
// the way (so not a terrace behind a house). About three in four have a car, one in six of the big ones two. It stands on the paving some way in, clear of walls, hedges, fences, trees, front doors, the villagers' walks and the traffic, on ground that is nearly flat.
// The server's own test for a car's room decides (shared/parking.mjs). Which car stands where is made up from the place.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { boxDistance, boxesOverlap, boxPoints, clearOfPortals, makeSolids } from '../web/shared/parking.mjs';
import { CAR_REACH, PORTALS } from '../web/shared/portals.mjs';
import { solidBlocks } from '../web/shared/solidBlocks.mjs';
import { STREET_KINDS, STREET_ORDER } from '../web/shared/streetCars.mjs';
import { makeTerrain } from '../web/shared/terrain.mjs';

const WEB = new URL('../web/', import.meta.url);
const ROADS = new URL('src/data/roads.json', WEB);
const read = (file) => JSON.parse(readFileSync(new URL(file, WEB), 'utf8'));

const HOME = [4.45, -3]; // our plot's middle, as in tools/roads.py
/** m from it: not on our own street, up to where tools/roads.py takes over */
const FROM = 120;
const TO = 540;
/** The share of drives with a car, and of the big ones with a second */
const SHARE = 0.74;
const TWO = 0.17;
/** Of ten cars: hatchbacks, estates, vans; and the paints as tools/roads.py has them */
const KIND_SHARE = [50, 40, 10];
const PAINT_SHARE = [18, 17, 14, 12, 9, 9, 6, 4, 6, 5];
/** m kept free: before and behind a car, beside it; a car's middle to the road: at least, at most, best; a door's way out */
const ENDS = 0.5;
const SIDES = 0.45;
const ROAD = [4, 44, 10];
const GRASS = 4;
const DOOR = 1.4;
/** m of difference in the ground under a car, at most: it stands level */
const SLOPE = 0.22;

const hashed = (...v) => createHash('sha1').update(v.map((x) => (typeof x === 'number' ? x.toFixed(1) : x)).join(',')).digest().readUInt32BE(0) / 2 ** 32;
const pick = (share, r) => {
  let t = r * share.reduce((a, b) => a + b, 0);
  const i = share.findIndex((s) => (t -= s) < 0);
  return i < 0 ? share.length - 1 : i;
};
const inside = (x, z, ring) => {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i], [xj, zj] = ring[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) hit = !hit;
  }
  return hit;
};
const area = (ring) => Math.abs(ring.reduce((a, [x, z], i) => { const [u, w] = ring[(i + 1) % ring.length]; return a + x * w - u * z; }, 0)) / 2;
const middle = (ring) => [0, 1].map((k) => ring.reduce((a, p) => a + p[k], 0) / ring.length);

/** Outlines by the 16 m square they touch: which hold a point. */
class Ground {
  constructor(rings) {
    this.grid = new Map();
    for (const p of rings) {
      const xs = p[0].map((q) => q[0]), zs = p[0].map((q) => q[1]);
      for (let i = Math.floor(Math.min(...xs) / 16); i <= Math.floor(Math.max(...xs) / 16); i++) {
        for (let j = Math.floor(Math.min(...zs) / 16); j <= Math.floor(Math.max(...zs) / 16); j++) {
          const k = `${i},${j}`;
          if (!this.grid.has(k)) this.grid.set(k, []);
          this.grid.get(k).push(p);
        }
      }
    }
  }
  has(x, z) {
    return (this.grid.get(`${Math.floor(x / 16)},${Math.floor(z / 16)}`) ?? []).some((p) => p.reduce((hit, ring) => (inside(x, z, ring) ? !hit : hit), false));
  }
}

const village = read('src/data/village.json');
const shell = read('src/data/house_shell.json');
const roads = read('src/data/roads.json');
const villagers = read('src/data/villagers.json');
const terrain = makeTerrain(read('shared/terrain.json'));
const prisms = [...solidBlocks(village.prisms, village.walls), ...solidBlocks(shell.surroundings?.prisms), ...Object.values(read('src/data/homestreet.json').clusters).flatMap((c) => c.blocks ?? [])];
const solids = makeSolids(prisms, (x, z) => terrain.height(x, z));
const flat = (p) => p.d !== undefined && p.y1 < 0.3;
const drives = prisms.filter((p) => flat(p) && /^(pave_|concrete$|gravel$)/.test(p.m));
const paving = new Ground(drives.map((p) => p.p));
const road = new Ground(prisms.filter((p) => p.m === 'road').map((p) => p.p));

/** What stands about: [x, z, m kept free round it] */
const things = [
  ...village.trees.map((t) => [t.x, t.z, 1]), ...roads.boxes.map(([x, z]) => [x, z, 0.5]), ...roads.signs.map(([x, z]) => [x, z, 0.5]),
  ...roads.plates.map(([x, z]) => [x, z, 0.5]), ...roads.bikes.map(([x, z]) => [x, z, 1]), ...roads.stops.map(([x, z]) => [x, z, 4]),
  ...(village.poles ?? []).map((p) => [p.x, p.z, 0.5]), ...(village.posts ?? []).map(([x, z]) => [x, z, 0.3]),
  ...Object.values(read('shared/bike.json').bikes).map((b) => [(b.park ?? b).x, (b.park ?? b).z, 1.2]),
];
const trunks = village.trees.map((t) => [t.x, t.z]);
for (const file of ['spawns', 'pickups']) for (const q of read(`shared/${file}.json`)) things.push([q.x, q.z, 1.5]);
for (const q of read('shared/gnomes.json').gnomes) things.push([q.x, q.z, 1]);
// The way out of a front door: a point before it, clear of the car.
for (const o of village.openings) if (o.k === 'd') things.push([(o.a[0] + o.b[0]) / 2 + o.n[0] * 0.8, (o.a[1] + o.b[1]) / 2 + o.n[1] * 0.8, DOOR - 0.6]);
for (const m of Object.values(read('src/data/modelDoors.json').models)) {
  for (const [ax, az, bx, bz, nx, nz, k] of m.doors.flat()) if (k === 'd') things.push([(ax + bx) / 2 + nx * 0.8, (az + bz) / 2 + nz * 0.8, DOOR - 0.6]);
}
/** Lines something goes along: [points x, z, x, z…, m from the car to the line] */
const lines = [
  ...villagers.walks.map((p) => [p, 0.4]), ...villagers.bikes.map((p) => [p, 0.5]), ...roads.routes.flatMap((r) => r.legs.map((l) => [l.p, 1.3])),
  ...read('shared/horses.json').herd.map((h) => [[...h.loop, h.loop[0]].flat(), 1.5]),
];
const along = []; // the lines as points half a metre apart
for (const [p, keep] of lines) {
  for (let i = 0; i + 3 < p.length; i += 2) {
    const n = Math.max(1, Math.ceil(Math.hypot(p[i + 2] - p[i], p[i + 3] - p[i + 1]) / 0.5));
    for (let k = 0; k <= n; k++) along.push([p[i] + ((p[i + 2] - p[i]) * k) / n, p[i + 1] + ((p[i + 3] - p[i + 1]) * k) / n, keep]);
  }
}
const near = (list, x, z, r) => list.filter((t) => Math.abs(t[0] - x) < r && Math.abs(t[1] - z) < r);

const own = roads.near ?? 0;
const kept = roads.parked.slice(0, roads.parked.length - own);
const size = (k) => { const s = STREET_KINDS[STREET_ORDER[k]]; return { halfL: s.length / 2, halfW: s.width / 2 }; };
const cars = [
  ...kept.map(([x, z, yaw, k]) => ({ x, z, yaw, ...size(k) })),
  ...Object.values(read('shared/car.json').cars).map((c) => ({ x: c.park.x, z: c.park.z, yaw: c.park.yaw, halfL: 2.4, halfW: 1 })),
];

/**
 * m to drive to the nearest road from every spot (cells of 1 m) a car can reach: over paving, or over the grass between
 * a drive and the road, which counts GRASS times, so that nobody parks behind a house by way of its lawn.
 */
const ways = new Map();
{
  const free = (i, j) => {
    const y = terrain.height(i, j);
    return solids.boxFree(i, j, 0, 1, 1, y + 0.25, y + 1.6) && !trunks.some(([x, z]) => Math.abs(x - i) < 1.3 && Math.abs(z - j) < 1.3);
  };
  const buckets = Array.from({ length: ROAD[1] + 1 }, () => []);
  for (let i = Math.floor(HOME[0] - TO - 40); i <= HOME[0] + TO + 40; i++) {
    for (let j = Math.floor(HOME[1] - TO - 40); j <= HOME[1] + TO + 40; j++) if (road.has(i, j)) buckets[0].push([i, j, 0]);
  }
  for (const [i, j] of buckets[0]) ways.set(`${i},${j}`, { cost: 0, m: 0 });
  for (let cost = 0; cost < buckets.length; cost++) {
    for (const [i, j, m] of buckets[cost]) {
      if (ways.get(`${i},${j}`).cost < cost) continue;
      for (const [a, b] of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]]) {
        const to = cost + (paving.has(a, b) ? 1 : GRASS);
        const key = `${a},${b}`;
        const was = ways.get(key);
        if (to > ROAD[1] || (was && was.cost <= to) || (!was && !free(a, b))) continue;
        ways.set(key, { cost: to, m: m + 1 });
        buckets[to].push([a, b, m + 1]);
      }
    }
  }
}
const wayOut = (x, z) => ways.get(`${Math.round(x)},${Math.round(z)}`)?.m ?? null;

/** A car of kind `k` on the paving at (x, z): the place, or null. */
function fits(x, z, yaw, k, round) {
  const { halfL, halfW } = size(k);
  const box = { x, z, yaw, halfL, halfW };
  const at = boxPoints(x, z, yaw, halfL, halfW, 0.6, 0.2); // a tyre by the edge, the bumper just over it
  if (!at.every(([px, pz]) => paving.has(px, pz) && !road.has(px, pz))) return null;
  const heights = at.map(([px, pz]) => terrain.height(px, pz));
  if (Math.max(...heights) - Math.min(...heights) > SLOPE) return null;
  const y = terrain.height(x, z);
  if (!solids.boxFree(x, z, yaw, halfL + ENDS, halfW + SIDES, y + 0.25, y + 2.2)) return null;
  if (round.things.some(([tx, tz, keep]) => boxDistance(box, tx, tz) < keep) || round.along.some(([tx, tz, keep]) => boxDistance(box, tx, tz) < keep)) return null;
  if (cars.some((c) => Math.hypot(c.x - x, c.z - z) < 9 && boxesOverlap(box, c, 0.9))) return null;
  if (!clearOfPortals({ ...box, halfL: halfL + 3, halfW: halfW + 3 }, PORTALS, CAR_REACH)) return null;
  return box;
}

const added = [];
let looked = 0;
for (const p of drives) {
  const ring = p.p[0];
  const [mx, mz] = middle(ring);
  const d = Math.hypot(mx - HOME[0], mz - HOME[1]);
  if (d < FROM || d >= TO || area(ring) < 14) continue;
  looked++;
  const r = hashed('drive', mx, mz);
  if (r >= SHARE) continue;
  // The drive's own directions: along its longest side, and across it.
  let long = 0, turn = 0;
  ring.forEach(([x, z], i) => {
    const [u, w] = ring[(i + 1) % ring.length];
    const l = Math.hypot(u - x, w - z);
    if (l > long) [long, turn] = [l, Math.atan2(-(u - x), -(w - z))];
  });
  const xs = ring.map((q) => q[0]), zs = ring.map((q) => q[1]);
  const reach = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs)) / 2 + 8;
  const round = { things: near(things, (Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...zs) + Math.max(...zs)) / 2, reach), along: near(along, (Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...zs) + Math.max(...zs)) / 2, reach) };
  for (let n = 0; n < (area(ring) > 60 && r < TWO ? 2 : 1); n++) {
    const kind = pick(KIND_SHARE, hashed('kind', mx, mz, n));
    let best = null;
    for (const k of kind ? [kind, 0] : [0]) {
      for (let x = Math.min(...xs); x <= Math.max(...xs); x += 0.5) {
        for (let z = Math.min(...zs); z <= Math.max(...zs); z += 0.5) {
          for (const yaw of [turn, turn + Math.PI / 2]) {
            const box = fits(x, z, yaw, k, round);
            if (!box) continue;
            const s = wayOut(x, z);
            if (s === null || s < ROAD[0]) continue;
            // Along the drive rather than across it, some way in.
            const off = Math.abs(s - ROAD[2]) + (yaw === turn ? 0 : 3);
            if (!best || off < best.off) best = { ...box, off, k };
          }
        }
      }
      if (best) break;
    }
    if (!best) break;
    // Its nose to the house, now and then to the road: reversed in.
    const ahead = [1, -1].map((way) => wayOut(best.x - Math.sin(best.yaw) * 4 * way, best.z - Math.cos(best.yaw) * 4 * way) ?? 99);
    const nose = best.yaw + (ahead[0] < ahead[1] ? Math.PI : 0) + (hashed('nose', best.x, best.z) < 0.28 ? Math.PI : 0);
    const yaw = Math.atan2(Math.sin(nose), Math.cos(nose));
    cars.push(best);
    added.push([+best.x.toFixed(2), +best.z.toFixed(2), +yaw.toFixed(3), best.k, pick(PAINT_SHARE, hashed('paint', best.x, best.z))]);
  }
}
console.log(`${looked} yards and drives between ${FROM} and ${TO} m, ${added.length} cars on them (was ${own}); ${kept.length} others stay as they are`);
if (!process.argv.includes('--dry')) {
  const { near: _, parked: __, ...rest } = roads;
  const out = {};
  for (const k of Object.keys(roads)) if (k !== 'near') out[k] = k === 'parked' ? [...kept, ...added] : rest[k];
  out.near = added.length;
  writeFileSync(ROADS, JSON.stringify(out));
}
