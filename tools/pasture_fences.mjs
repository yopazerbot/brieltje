// Fences round the pastures with a herd (web/src/data/village.json): weathered posts with three wires, and a gate where
// the farmer comes in. The cows and sheep (tools/countryside.py, tools/village_herds.py) stood in open grass.
//
//   node tools/pasture_fences.mjs [--dry], then node tools/tidy_fences.mjs
//
// Its own blocks carry `w` (1 the wires, 2 a gate: world/surroundings.ts draws them so) and its posts a fourth number
// (1 wood, 2 concrete); run again, it takes those away first. Run it after the village's data or the herds changed.
// web/src/world/pastureFences.test.mjs checks the result.
//
// A fence follows its meadow's edge, a little way in, in straight stretches. It is low, so you hop over it, a car goes
// through it and the server knows it, like any garden fence (`fence`). It stops short of roads, tracks, paving, water,
// houses, trees and the villagers' walks, where another fence or hedge already runs along it, and it stays away from the
// portals, the Zombies places, the teams' bases and the landing pads. Which meadow is fenced where is made up.
import { readFileSync, writeFileSync } from 'node:fs';
import { ARENAS } from '../web/shared/arenas.mjs';
import { ASSAULT_FIELDS } from '../web/shared/assaultFields.mjs';
import { FIELDS } from '../web/shared/flagFields.mjs';
import { makeSolids } from '../web/shared/parking.mjs';
import { PORTALS } from '../web/shared/portals.mjs';
import { makeTerrain } from '../web/shared/terrain.mjs';

const WEB = new URL('../web/', import.meta.url);
const VILLAGE = new URL('src/data/village.json', WEB);
const read = (file) => JSON.parse(readFileSync(new URL(file, WEB), 'utf8'));

/** m: how far in from the meadow's edge; a post every; the top wire; half its thickness as a block */
const IN = 0.9;
const POST = 3.6;
const TOP = 1.1;
const HALF = 0.02;
/** m: a shorter stretch isn't worth its posts; a gate's width; the longest block (a wire follows the ground) */
const SHORT = 6;
const GATE = 3.6;
const LONGEST = 24;
/** m kept free: from a road, track or paving; from water; from walls and other fences; from a tree's trunk, a walk;
 *  from the next pasture's fence */
const WAY = 1.2;
const WATER = 1.5;
const WALL = 1.1;
const TRUNK = 0.7;
const WALK = 1.2;
const BESIDE = 3;

const inside = (x, z, ring) => {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i], [xj, zj] = ring[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) hit = !hit;
  }
  return hit;
};
const areaOf = (ring) => ring.reduce((a, [x, z], i) => { const [u, w] = ring[(i + 1) % ring.length]; return a + x * w - u * z; }, 0) / 2;
const toLine = (x, z, [ax, az], [bx, bz]) => {
  const l = (bx - ax) ** 2 + (bz - az) ** 2;
  const t = l ? Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / l)) : 0;
  return Math.hypot(x - ax - (bx - ax) * t, z - az - (bz - az) * t);
};

/** The outline with only the corners that matter (`off` m): a farmer's fence runs straight between corner posts. */
export function straighten(ring, off = 2) {
  const keep = (list) => {
    if (list.length < 3) return list;
    let far = 0, at = 0;
    for (let i = 1; i < list.length - 1; i++) {
      const d = toLine(...list[i], list[0], list.at(-1));
      if (d > far) [far, at] = [d, i];
    }
    return far <= off ? [list[0], list.at(-1)] : [...keep(list.slice(0, at + 1)).slice(0, -1), ...keep(list.slice(at))];
  };
  // From its two furthest corners, so that neither goes.
  let a = 0, b = 1, best = 0;
  ring.forEach((p, i) => ring.forEach((q, j) => { const d = Math.hypot(p[0] - q[0], p[1] - q[1]); if (d > best) [a, b, best] = [Math.min(i, j), Math.max(i, j), d]; }));
  return [...keep(ring.slice(a, b + 1)).slice(0, -1), ...keep([...ring.slice(b), ...ring.slice(0, a + 1)]).slice(0, -1)];
}

/** The outline `by` m further in: each side moved, its corners where the moved sides meet. */
export function inset(ring, by) {
  const s = Math.sign(areaOf(ring));
  const n = ring.length;
  const sides = ring.map((p, i) => {
    const q = ring[(i + 1) % n];
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
    const u = [(q[0] - p[0]) / l, (q[1] - p[1]) / l];
    return { u, p: [p[0] - u[1] * by * s, p[1] + u[0] * by * s] };
  });
  return sides.map((b, i) => {
    const a = sides[(i + n - 1) % n];
    const cross = a.u[0] * b.u[1] - a.u[1] * b.u[0];
    if (Math.abs(cross) < 0.1) return b.p;
    const t = ((b.p[0] - a.p[0]) * b.u[1] - (b.p[1] - a.p[1]) * b.u[0]) / cross;
    return [a.p[0] + a.u[0] * t, a.p[1] + a.u[1] * t];
  });
}

/** The smallest rectangle round the points, `by` m wider on every side. */
export function paddock(spots, by) {
  let best = null;
  for (let k = 0; k < 90; k++) {
    const [c, s] = [Math.cos((k * Math.PI) / 180), Math.sin((k * Math.PI) / 180)];
    const a = spots.map(([x, z]) => x * c + z * s), b = spots.map(([x, z]) => z * c - x * s);
    const [a0, a1, b0, b1] = [Math.min(...a) - by, Math.max(...a) + by, Math.min(...b) - by, Math.max(...b) + by];
    if (!best || (a1 - a0) * (b1 - b0) < best.size) best = { size: (a1 - a0) * (b1 - b0), ring: [[a0, b0], [a1, b0], [a1, b1], [a0, b1]].map(([u, v]) => [u * c - v * s, u * s + v * c]) };
  }
  return best.ring;
}

const village = JSON.parse(readFileSync(VILLAGE, 'utf8'));
const was = village.prisms.filter((p) => p.w).length;
village.prisms = village.prisms.filter((p) => !p.w);
village.posts = village.posts.filter((p) => p.length < 4);
const shell = read('src/data/house_shell.json').surroundings;
const roads = read('src/data/roads.json');
const people = read('src/data/villagers.json');
const terrain = makeTerrain(read('shared/terrain.json'));
const prisms = [...village.prisms, ...shell.prisms, ...Object.values(read('src/data/homestreet.json').clusters).flatMap((c) => c.blocks ?? [])];
const solids = makeSolids(prisms, (x, z) => terrain.height(x, z));

/** Outlines and points by the 16 m square they touch. */
class Cells {
  constructor() { this.grid = new Map(); }
  put(v, x0, z0, x1, z1) {
    for (let i = Math.floor(x0 / 16); i <= Math.floor(x1 / 16); i++) for (let j = Math.floor(z0 / 16); j <= Math.floor(z1 / 16); j++) {
      const k = `${i},${j}`;
      if (!this.grid.has(k)) this.grid.set(k, []);
      this.grid.get(k).push(v);
    }
  }
  at(x, z) { return this.grid.get(`${Math.floor(x / 16)},${Math.floor(z / 16)}`) ?? []; }
}
const ground = new Cells();
for (const p of prisms) {
  const keep = /^(road|track|pave_|gravel|concrete)/.test(p.m) && p.y1 < 0.3 ? WAY : /water/.test(p.m) ? WATER : /^(field_|forest)/.test(p.m) ? 0.1 : 0;
  if (!keep) continue;
  const xs = p.p[0].map((q) => q[0]), zs = p.p[0].map((q) => q[1]);
  ground.put({ rings: p.p, keep, way: /^(road|track)/.test(p.m) }, Math.min(...xs) - 3, Math.min(...zs) - 3, Math.max(...xs) + 3, Math.max(...zs) + 3);
}
for (const d of [...(village.dips ?? []), ...(read('src/data/house_shell.json').dips ?? [])]) {
  if (!d.rim) continue;
  const rings = [d.rim];
  const xs = rings[0].map((q) => q[0]), zs = rings[0].map((q) => q[1]);
  ground.put({ rings, keep: WATER }, Math.min(...xs) - 3, Math.min(...zs) - 3, Math.max(...xs) + 3, Math.max(...zs) + 3);
}
/** m from (x, z) to an outline: 0 inside it. */
const toRings = (x, z, rings) => (rings.reduce((hit, r) => (inside(x, z, r) ? !hit : hit), false) ? 0 : Math.min(...rings.map((r) => Math.min(...r.map((p, i) => toLine(x, z, p, r[(i + 1) % r.length]))))));
const points = new Cells();
const point = (x, z, r) => points.put([x, z, r], x - r, z - r, x + r, z + r);
for (const t of [...village.trees, ...shell.trees]) point(t.x, t.z, TRUNK);
for (const [x, z] of [...roads.boxes, ...roads.signs, ...roads.plates, ...roads.parked]) point(x, z, 3);
for (const l of [...people.walks, ...people.bikes, ...roads.routes.flatMap((r) => r.legs.map((g) => g.p)), ...read('shared/horses.json').herd.map((h) => [...h.loop, h.loop[0]].flat())]) {
  for (let i = 0; i + 3 < l.length; i += 2) {
    const n = Math.max(1, Math.ceil(Math.hypot(l[i + 2] - l[i], l[i + 3] - l[i + 1])));
    for (let k = 0; k <= n; k++) point(l[i] + ((l[i + 2] - l[i]) * k) / n, l[i + 1] + ((l[i + 3] - l[i + 1]) * k) / n, WALK);
  }
}
const herds = [...read('src/data/countryside.json').herds, ...read('src/data/village_herds.json').herds];
// Each animal's walk from spot to spot, for the next herd's fence.
const loops = herds.flatMap((h) => h.animals.map((q) => [...q.spots, q.spots[0]].flatMap(([x, z]) => [x, z])));
for (const l of loops) {
  for (let i = 0; i + 3 < l.length; i += 2) {
    const n = Math.max(1, Math.ceil(Math.hypot(l[i + 2] - l[i], l[i + 3] - l[i + 1])));
    for (let k = 0; k <= n; k++) point(l[i] + ((l[i + 2] - l[i]) * k) / n, l[i + 1] + ((l[i + 3] - l[i + 1]) * k) / n, 1.4);
  }
}
/** Where people start, fly in or fight: no fence within these (m) */
const quiet = [
  ...PORTALS.map((p) => [p.x, p.z, 12]), ...ARENAS.map((a) => [...(a.center ?? a.home), (a.radius ?? 90) + 15]),
  ...read('shared/heli.json').pads.map((p) => [p.x, p.z, 25]), ...read('shared/spawns.json').map((p) => [p.x, p.z, 8]), ...read('shared/pickups.json').map((p) => [p.x, p.z, 4]),
  ...[...Object.values(FIELDS), ...Object.values(ASSAULT_FIELDS)].flatMap((f) => Object.values(f.bases ?? {}).flatMap((b) => (b?.stand ? [[b.stand[0], b.stand[1], 45]] : []))),
];

function free(x, z) {
  if (quiet.some(([a, b, r]) => Math.hypot(a - x, b - z) < r)) return false;
  if (ground.at(x, z).some((g) => toRings(x, z, g.rings) < g.keep)) return false;
  if (points.at(x, z).some(([a, b, r]) => Math.hypot(a - x, b - z) < r)) return false;
  const y = terrain.height(x, z);
  return solids.boxFree(x, z, 0, WALL, WALL, y + 0.2, y + 1.2);
}

// The meadow of each herd: the smallest outline that holds nearly all its spots.
const street = JSON.parse(readFileSync(new URL('../data/street.json', import.meta.url), 'utf8'));
const meadows = [...village.grass.meadows, ...shell.grass.meadows ?? [], ...street.meadows, ...street.lawns].map((m) => m.p[0]).filter((r) => r?.length > 3 && Math.abs(areaOf(r)) > 900);
const r3 = (v) => Math.round(v * 1000) / 1000;
const done = new Set();
const rings = []; // the fences' lines
const laid = []; // and what of them stands: [from, to]
const blocks = [];
const posts = [];
let gates = 0;
let metres = 0;
let without = 0;
for (const herd of herds) {
  const spots = herd.animals.flatMap((a) => a.spots.map(([x, z]) => [x, z]));
  const holds = meadows.filter((r) => spots.filter(([x, z]) => inside(x, z, r)).length > spots.length * 0.9).sort((a, b) => Math.abs(areaOf(a)) - Math.abs(areaOf(b)));
  const near = (l) => spots.some(([x, z]) => !inside(x, z, l) || l.some((p, i) => toLine(x, z, p, l[(i + 1) % l.length]) < 1.2));
  let line = holds.filter((r) => !done.has(r)).map((r) => [r, inset(straighten(r), IN)]).find(([, l]) => Math.abs(areaOf(l)) > 600 && !near(l));
  if (line) {
    done.add(line[0]);
    line = line[1];
  } else {
    // No outline that fits: a paddock of four sides round the spots where its animals graze.
    without++;
    line = paddock(spots, 4);
    if (rings.some((l) => spots.some(([x, z]) => inside(x, z, l)))) continue; // it shares a meadow that has its fence
  }
  rings.push(line);
  const others = [...laid]; // two meadows side by side share one fence
  // Each side's free stretches.
  const runs = [];
  line.forEach((p, i) => {
    const q = line[(i + 1) % line.length];
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const u = [(q[0] - p[0]) / len, (q[1] - p[1]) / len];
    let from = null;
    const n = Math.max(1, Math.ceil(len / 0.4));
    for (let k = 0; k <= n + 1; k++) {
      const s = (len * k) / n;
      const at = [p[0] + u[0] * s, p[1] + u[1] * s];
      const ok = k <= n && free(...at) && !others.some(([a, b]) => toLine(...at, a, b) < BESIDE);
      if (ok && from === null) from = s;
      if (!ok && from !== null) {
        const to = (len * (k - 1)) / n;
        if (to - from >= SHORT) runs.push({ p, u, from, to });
        from = null;
      }
    }
  });
  // The gate: where the fence comes nearest to a road or a track, at least a post from a corner.
  let gate = null;
  for (const r of runs) {
    for (let s = r.from + POST; s + GATE + POST <= r.to; s += 1) {
      const [x, z] = [r.p[0] + r.u[0] * (s + GATE / 2), r.p[1] + r.u[1] * (s + GATE / 2)];
      const d = Math.min(60, ...prisms.filter((p) => /^(road|track)$/.test(p.m) && Math.abs(p.p[0][0][0] - x) < 200 && Math.abs(p.p[0][0][1] - z) < 200).map((p) => toRings(x, z, p.p)));
      if (!gate || d < gate.d) gate = { d, r, s };
    }
  }
  const slab = (r, a, b, w) => {
    const at = (s, h) => [r3(r.p[0] + r.u[0] * s - r.u[1] * h), r3(r.p[1] + r.u[1] * s + r.u[0] * h)];
    blocks.push({ m: 'fence', y0: -0.15, y1: TOP + (w === 2 ? 0.05 : 0), p: [[at(a, HALF), at(b, HALF), at(b, -HALF), at(a, -HALF)]], d: 8, w });
  };
  const kind = rings.length % 5 === 0 ? 2 : 1; // one kind of post to a pasture: wood, or old concrete round one in five
  const stretch = (r, a, b) => {
    metres += b - a;
    laid.push([a, b].map((s) => [r.p[0] + r.u[0] * s, r.p[1] + r.u[1] * s]));
    const parts = Math.max(1, Math.ceil((b - a) / LONGEST));
    for (let k = 0; k < parts; k++) slab(r, a + ((b - a) * k) / parts, a + ((b - a) * (k + 1)) / parts, 1);
    const n = Math.max(1, Math.round((b - a) / POST));
    for (let k = 0; k <= n; k++) posts.push([r3(r.p[0] + r.u[0] * (a + ((b - a) * k) / n)), r3(r.p[1] + r.u[1] * (a + ((b - a) * k) / n)), TOP + 0.2, kind]);
  };
  for (const r of runs) {
    if (gate?.r !== r) { stretch(r, r.from, r.to); continue; }
    stretch(r, r.from, gate.s);
    slab(r, gate.s, gate.s + GATE, 2);
    gates++;
    stretch(r, gate.s + GATE, r.to);
  }
}
// One post where two stretches meet in a corner.
const seen = new Set();
const single = posts.filter(([x, z]) => { const k = `${Math.round(x * 4)},${Math.round(z * 4)}`; return !seen.has(k) && seen.add(k); });
village.prisms.push(...blocks);
village.posts.push(...single);
console.log(`${rings.length} pastures (${without} herds had no outline of a meadow that fits), ${Math.round(metres)} m of fence in ${blocks.length} blocks (was ${was}), ${single.length} posts, ${gates} gates`);
if (!process.argv.includes('--dry')) writeFileSync(VILLAGE, JSON.stringify(village));
