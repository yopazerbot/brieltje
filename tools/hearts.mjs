// Where the hearts to find can lie (shared/hearts.mjs; Yoshi, 25 Dec 2026: "there should be some health up hearts across the
// map to incentivize people to wander around"): from WANTS, picked by hand off the beaten path, to web/shared/hearts.json,
// the list the server and the page read.
//
//   node tools/hearts.mjs [--url http://localhost:5200/] [--port 9943] [--only id,id] [--dry]
//
// Needs a page with window.briel (the dev server, or a build made with NODE_ENV=development): the drawn roofs and what
// stands about are only there. Each want settles on the nearest spot, at most `within` m from where it was picked, that
//
// - keeps the rules below (`rules`: no private home or its garden, not the school, no road, the market free, room between
//   them ...), which shared/hearts.test.mjs holds the finished list to as well;
// - has a level floor of a body's width all round, on the ground or on a drawn roof, headroom, and nothing drawn at chest
//   height where the heart hangs (a hedge's leaves, a branch);
// - can be walked to: from there out to a street or the open fields by the page's own walls (world/collision.ts), as
//   tools/dev/reach.mjs does; up on a roof from where the ladders, ropes and ledges of shared/roofways.json, the church's
//   stair or the Sparrenhof's stairs bring you, over steps, ledges and gaps one can take.
//
// A want that finds none is told and left out. No two of the finished list depend on the order in WANTS but through the
// distance between them: the first one keeps its spot.
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { ARENAS } from '../web/shared/arenas.mjs';
import { makeBounds } from '../web/shared/bounds.mjs';
import { homeAt } from '../web/shared/homes.mjs';
import { PORTALS } from '../web/shared/portals.mjs';
import { STALL_SPOTS } from '../web/shared/stall.mjs';
import { makeTerrain } from '../web/shared/terrain.mjs';
import { noShoot } from '../web/shared/zones.mjs';
import { CHALETS, TABLES } from '../web/src/world/christmasMarketPlan.ts';

const OUT = new URL('../web/shared/hearts.json', import.meta.url);

/**
 * How a place may lie (m). `side`: from the edge of a carriageway or footpath, at least and at most (0: anywhere off it).
 * `house`: from any building, `within`: how far from where it was picked. `apart`: from the next heart. `kerb`: with a
 * building within BUILT m it may be no further than this from the road's edge: what lies behind that is somebody's.
 *
 * - `verge`: beside a street or a lane, between two plots or along a field;
 * - `path`: on or beside a footpath or a loose lane;
 * - `open`: out in the fields, a wood, a farm track, far from any house;
 * - `public`: a place that is everybody's: the church square, a café's terrace, the football club;
 * - `roof`: up on a roof or a deck one can climb.
 */
export const HOW = {
  verge: { side: [0.4, 4.5], house: 8, within: 14, apart: 30, kerb: 1.6 },
  path: { side: [-3, 3.5], house: 6, within: 14, apart: 35, kerb: 1.6 },
  open: { side: [0.6, Infinity], house: 35, within: 14, apart: 35 },
  public: { side: [0.5, Infinity], house: 0.7, within: 6, apart: 16 },
  roof: { side: [-Infinity, Infinity], house: 0, within: 5, apart: 10 },
};

const BUILT = 25;

/** m that stay free round what else one comes for or appears at */
const CLEAR = { gnome: 4, weapon: 3, portal: 3.2, arrival: 5, stall: 4, spawn: 8, market: 2.5, home: 14, school: 2, edge: 4 };

/** `at`: [x, z] or [x, z, y] (up on something). `by`: a start it is near, for whoever comes in there (HEARTS.easy). */
export const WANTS = [
  // Round the church square, on foot: the ones a new player meets first.
  { id: 'square-east', how: 'public', at: [543.5, -757.5], by: 'church' },
  { id: 'bus-stop', how: 'public', at: [541.9, -777.5], by: 'church' },
  { id: 'church-lane', how: 'public', at: [543.5, -735], by: 'church' },
  { id: 'church-back', how: 'public', at: [518.5, -731.5], by: 'church' },
  { id: 'cafe-yard', how: 'public', at: [536, -706], by: 'church' },
  { id: 'school-shelter', how: 'public', at: [495, -787] },
  // Up on its roofs, by the ladders, ropes and ledges.
  { id: 'long-roof', how: 'roof', at: [500.5, -766, 11.5] },
  { id: 'bridge-south', how: 'roof', at: [513, -790, 13.8] },
  { id: 'rope-end', how: 'roof', at: [547.5, -781.5, 14.6] },
  { id: 'hall-roof', how: 'roof', at: [576, -766, 12.71] },
  { id: 'corner-roof', how: 'roof', at: [556, -752, 15] },
  { id: 'garage-roof', how: 'roof', at: [554, -738, 9.56] },
  { id: 'church-walk', how: 'roof', at: [519, -746, 18.59] },
  { id: 'tower-deck', how: 'roof', at: [535, -735, 21.9] },
  { id: 'scaffold', how: 'roof', at: [522.5, -779.7, 9.84] },
  // The little streets and footpaths behind the square.
  { id: 'koster-1', how: 'path', at: [549, -820] },
  { id: 'koster-2', how: 'path', at: [556, -887] },
  { id: 'pastorij', how: 'path', at: [462, -752] },
  { id: 'pastorij-south', how: 'path', at: [443, -690] },
  // The Sparrenhof and its wood.
  { id: 'terrace', how: 'public', at: [671, 961], by: 'sparrenhof' },
  { id: 'trampoline', how: 'public', at: [641, 973], by: 'sparrenhof' },
  { id: 'pines-west', how: 'open', at: [612, 930] },
  { id: 'pines-north', how: 'open', at: [640, 1012] },
  { id: 'beekbos', how: 'verge', at: [588, 1004] },
  // Briel: the lanes round the two houses, along the fields.
  { id: 'lane-corner', how: 'verge', at: [33, 32], by: 'house' },
  { id: 'lane-bend', how: 'verge', at: [25, 96], by: 'house' },
  { id: 'lane-north', how: 'verge', at: [55, -4], by: 'house' },
  { id: 'lane-west', how: 'verge', at: [-34, 51], by: 'house' },
  { id: 'briel-south', how: 'verge', at: [13, 218] },
  { id: 'briel-east', how: 'verge', at: [200, 236] },
  { id: 'briel-north', how: 'verge', at: [114, -315] },
  { id: 'ring-east', how: 'verge', at: [405, -321] },
  // Footpaths and tracks through the fields.
  { id: 'moeywee-1', how: 'path', at: [-11, 319] },
  { id: 'moeywee-2', how: 'path', at: [-39, 438] },
  { id: 'moeywee-3', how: 'path', at: [-58, 533] },
  { id: 'kouter-1', how: 'path', at: [205, -384] },
  { id: 'kouter-2', how: 'path', at: [270, -520] },
  { id: 'processie', how: 'path', at: [321, -798] },
  { id: 'meulewegel', how: 'path', at: [1357, -370] },
  { id: 'kapelleweg', how: 'path', at: [1500, -340] },
  { id: 'brook-wood', how: 'open', at: [-203, 395] },
  { id: 'west-track', how: 'open', at: [-245, 426] },
  { id: 'north-track', how: 'open', at: [-311.7, -178.4] },
  { id: 'far-track', how: 'open', at: [-440, -101] },
  // Lanes and the ends of streets.
  { id: 'breden', how: 'verge', at: [-193, -480] },
  { id: 'breden-east', how: 'verge', at: [122, -589] },
  { id: 'binneveld', how: 'verge', at: [386, -1091] },
  { id: 'binneveld-west', how: 'verge', at: [202, -1096] },
  { id: 'diepe', how: 'verge', at: [13, -700] },
  { id: 'pontweg', how: 'verge', at: [1080, -700] },
  { id: 'walle', how: 'verge', at: [500, 124] },
  { id: 'zandput', how: 'verge', at: [-624, -205] },
  { id: 'serskamp', how: 'verge', at: [-676, -277] },
  { id: 'kapellenhoek-end', how: 'verge', at: [627, 99] },
  { id: 'glorieux', how: 'verge', at: [593, -1050] },
  { id: 'molenhoek-verge', how: 'verge', at: [749, -724] },
  { id: 'molenhoek-side', how: 'verge', at: [781, -719] },
  { id: 'molenhoek-mid', how: 'verge', at: [1053, -577] },
  { id: 'molenhoek-mid-2', how: 'verge', at: [1085, -548] },
  { id: 'molenhoek-last', how: 'verge', at: [1524, -360] },
  { id: 'molenhoek-end', how: 'verge', at: [1948, -330] },
  { id: 'lane-1194', how: 'verge', at: [1194, -454] },
  { id: 'blekte-1', how: 'verge', at: [1282, 318] },
  { id: 'blekte-2', how: 'verge', at: [1755, 255] },
  { id: 'blekte-3', how: 'verge', at: [631, 488] },
  // The football club.
  { id: 'pitch-side', how: 'public', at: [-397, -1193] },
  { id: 'pitch-brook', how: 'open', at: [-350, -1290] },
  { id: 'field-shelter', how: 'verge', at: [-31.6, -1118.9] },
];

const read = (path) => JSON.parse(readFileSync(new URL(`../web/${path}`, import.meta.url), 'utf8'));

/** Distance from (x, z) to the segment a-b. */
function toSegment(x, z, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
  return { d: Math.hypot(x - ax - t * dx, z - az - t * dz), t, left: dx * (z - az) - dz * (x - ax) < 0 };
}
function inRing(x, z, ring) {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i], [xj, zj] = ring[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) hit = !hit;
  }
  return hit;
}
/** m from (x, z) to a ring: 0 in it. */
function toRing(x, z, ring) {
  if (inRing(x, z, ring)) return 0;
  let d = Infinity;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) d = Math.min(d, toSegment(x, z, ...ring[j], ...ring[i]).d);
  return d;
}
/** What is near a point, by squares of 32 m: `list` of { box: [x0, z0, x1, z1] }, each found up to `room` m from its box. */
function grid(list, room) {
  const CELL = 32, cells = new Map();
  for (const e of list) {
    const [x0, z0, x1, z1] = e.box;
    for (let i = Math.floor((x0 - room) / CELL); i <= Math.floor((x1 + room) / CELL); i++) {
      for (let j = Math.floor((z0 - room) / CELL); j <= Math.floor((z1 + room) / CELL); j++) {
        const k = `${i},${j}`;
        if (!cells.has(k)) cells.set(k, []);
        cells.get(k).push(e);
      }
    }
  }
  return (x, z) => cells.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`) ?? [];
}
const boxOf = (ring) => [Math.min(...ring.map((p) => p[0])), Math.min(...ring.map((p) => p[1])), Math.max(...ring.map((p) => p[0])), Math.max(...ring.map((p) => p[1]))];

/** What a place must keep to, from the game's own data: `faults(place)` says what is wrong with it alone ([] nothing), `apart(a, b)` whether two are far enough from each other. */
export function rules() {
  const village = read('src/data/village.json'), { surroundings: ring, ground } = read('src/data/house_shell.json');
  const terrain = makeTerrain(read('shared/terrain.json'));
  const buildings = [...village.roofs, ...ring.roofs, ...village.landmarks].map((r) => ({ p: r.p, box: boxOf(r.p) }));
  const housesAt = grid(buildings, 36);
  const roads = [];
  for (const r of read('src/data/roadDetail.json').runs) {
    const foot = /^path|_path$/.test(r.pf), loose = foot || r.pf === 'lane_loose';
    for (let i = 0; i + 1 < r.p.length / 2; i++) {
      const [ax, az, bx, bz] = r.p.slice(2 * i, 2 * i + 4), w = r.w.slice(2 * i, 2 * i + 4);
      const most = Math.max(...w);
      roads.push({ a: [ax, az, bx, bz], w, foot, loose, box: [Math.min(ax, bx) - most, Math.min(az, bz) - most, Math.max(ax, bx) + most, Math.max(az, bz) + most] });
    }
  }
  const roadsAt = grid(roads, 8);
  const min = (a, b) => (b.d < a.d ? b : a);
  // Where the traffic drives, over the squares and junctions too.
  const lanes = read('src/data/roads.json').routes.flatMap((r) => r.legs.flatMap((l) => Array.from({ length: l.p.length / 2 - 1 }, (_, i) => l.p.slice(2 * i, 2 * i + 4))));
  const lanesAt = grid(lanes.map((a) => ({ a, box: [Math.min(a[0], a[2]), Math.min(a[1], a[3]), Math.max(a[0], a[2]), Math.max(a[1], a[3])] })), 8);
  const edge = makeBounds(read('shared/bounds.json').map);
  const gnomes = read('shared/gnomes.json');
  const near = [
    ...[gnomes.golden, ...gnomes.gnomes].map((g) => [g.x, g.z, CLEAR.gnome, 'a gnome']),
    ...read('shared/pickups.json').map((p) => [p.x, p.z, CLEAR.weapon, 'a weapon']),
    ...read('shared/spawns.json').map((p) => [p.x, p.z, CLEAR.spawn, 'a start']),
    ...PORTALS.flatMap((p) => [[p.x, p.z, CLEAR.portal, 'a portal'], [p.out[0], p.out[1], CLEAR.arrival, 'where a portal lets you out']]),
    ...STALL_SPOTS.map(([, x, z]) => [x, z, CLEAR.stall, 'the stall']),
    ...CHALETS.map((c) => [c.x, c.z, CLEAR.market + 1.6, 'the market']), ...TABLES.map((c) => [c.x, c.z, CLEAR.market, 'the market']),
  ];
  const round = (r) => Array.from({ length: 16 }, (_, i) => [r * Math.cos((i * Math.PI) / 8), r * Math.sin((i * Math.PI) / 8)]);

  /** m to the nearest building ([distance]), 36 at most. */
  const house = (x, z) => housesAt(x, z).reduce((d, b) => Math.min(d, toRing(x, z, b.p)), 36);
  /** m outside the nearest carriageway's edge (under 0: on it), and whether it is a footpath or a loose lane. */
  const road = (x, z) => {
    let best = { d: Infinity, foot: false, loose: false };
    for (const r of roadsAt(x, z)) {
      const { d, t, left } = toSegment(x, z, ...r.a);
      const side = left ? 0 : 1;
      const out = d - (r.w[side] + (r.w[side + 2] - r.w[side]) * t);
      if (out < best.d) best = { d: out, foot: r.foot, loose: r.loose };
    }
    // A street that is a model of its own (Molenhoek): 1,7 m each side of where its cars drive.
    if (best.d > 6) for (const l of lanesAt(x, z)) best = min(best, { d: toSegment(x, z, ...l.a).d - 1.7, foot: false, loose: false });
    return best;
  };
  const lane = (x, z) => lanesAt(x, z).reduce((d, l) => Math.min(d, toSegment(x, z, ...l.a).d), 99);

  return {
    house, road, lane,
    faults({ x, z, y, how, roof }) {
      const h = HOW[how], out = [];
      if (!h) return [`no such kind: ${how}`];
      if (!edge.inside(x, z) || edge.depth(x, z) < CLEAR.edge) out.push('at the edge of the map');
      const floor = y ?? ground + terrain.height(x, z);
      if ([[0, 0], ...round(CLEAR.home / 2), ...round(CLEAR.home)].some(([dx, dz]) => [-1, 1, 4].some((up) => homeAt(x + dx, z + dz, floor + up)))) out.push('at a home one opens with a code');
      if ([[0, 0], ...round(CLEAR.school)].some(([dx, dz]) => noShoot(x + dx, z + dz))) out.push('at the school');
      for (const [nx, nz, room, what] of near) if (Math.hypot(nx - x, nz - z) < room) out.push(`at ${what}`);
      if (roof) return out;
      const h0 = house(x, z);
      if (h0 < h.house) out.push(`${h0.toFixed(1)} m from a building, for ${h.house}`);
      const r = road(x, z);
      const least = how === 'path' && !r.loose ? 0.4 : h.side[0];
      const most = h.kerb && h0 < BUILT ? h.kerb : h.side[1];
      if (r.d < least || r.d > most) out.push(`${r.d.toFixed(1)} m from the edge of ${r.foot ? 'a footpath' : 'a road'}, for ${least} to ${most}`);
      if (!r.loose && lane(x, z) < 1.7) out.push('where the traffic drives');
      return out;
    },
    apart(a, b) {
      const d = Math.hypot(a.x - b.x, a.z - b.z);
      return d >= Math.min(HOW[a.how].apart, HOW[b.how].apart);
    },
  };
}

/** The places inside each Zombies arena, for the heart of a wave: a circle, or the ground round the two houses. */
export function arenaPlaces(places) {
  const party = makeBounds(read('shared/bounds.json').party);
  return ARENAS.map((a) => [a.id, places.filter((p) => (a.center ? Math.hypot(p.x - a.center[0], p.z - a.center[1]) < a.radius - 2 : party.inside(p.x, p.z)))]);
}

/** Runs in the page: `window.__hearts(list)`; see the top of this file. */
function inPage() {
  const W = briel.world, R = 0.24, UP = 0.5, H = 1.8, STEP = 0.3;
  const pos = { x: 0, z: 0 };
  const fits = (x, z, y, r = R) => {
    pos.x = x; pos.z = z;
    W.resolve(pos, y, r, UP, H);
    return Math.hypot(pos.x - x, pos.z - z) < 0.02 && !W.roofBlocks(x, z, y, UP, H) && W.ceilingAbove(x, z, r, y + 0.9, y + 2.1) === null;
  };
  const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const EIGHT = Array.from({ length: 8 }, (_, i) => [Math.cos((i * Math.PI) / 4), Math.sin((i * Math.PI) / 4)]);
  const wet = (g) => /water|swim/.test(g.mat ?? '');

  // Out to a street, or 3600 m2 of open ground (tools/dev/reach.mjs).
  const outside = (x0, z0, y0, street) => {
    const seen = new Set(['0,0']), queue = [[0, 0, y0]];
    for (let q = 0; q < queue.length; q++) {
      const [i, j, y] = queue[q], x = x0 + i * STEP, z = z0 + j * STEP;
      if (queue.length * STEP * STEP > 3600) return true;
      if (street(x, z) && Math.abs(y - W.baseAt(x, z)) < 0.5) return true;
      for (const [di, dj] of DIRS) {
        const k = `${i + di},${j + dj}`;
        if (seen.has(k)) continue;
        seen.add(k);
        const nx = x + di * STEP, nz = z + dj * STEP, g = W.groundAt(nx, nz, y, UP);
        if (g.y >= y - 0.9 && !wet(g) && fits(nx, nz, g.y)) queue.push([i + di, j + dj, g.y]);
      }
    }
    return false;
  };

  // Over the roofs, from where the ways bring you: steps, ledges to 1.4 m, drops to 3 m, gaps to 2.1 m.
  const roofs = new Map(); // "i,j" -> the heights one can stand at there
  const cell = (v) => Math.round(v / STEP);
  const spread = (starts) => {
    const queue = [];
    const add = (i, j, y) => {
      const k = `${i},${j}`, had = roofs.get(k) ?? [];
      if (had.some((h) => Math.abs(h - y) < 0.4)) return;
      had.push(y);
      roofs.set(k, had);
      queue.push([i, j, y]);
    };
    for (const [x, y, z] of starts) for (let di = -2; di <= 2; di++) for (let dj = -2; dj <= 2; dj++) {
      const i = cell(x) + di, j = cell(z) + dj, g = W.groundAt(i * STEP, j * STEP, y + 0.3, UP);
      if (Math.abs(g.y - y) < 0.9 && fits(i * STEP, j * STEP, g.y)) add(i, j, g.y);
    }
    for (let q = 0; q < queue.length && queue.length < 60000; q++) {
      const [i, j, y] = queue[q], x = i * STEP, z = j * STEP;
      for (const [di, dj] of DIRS) {
        const nx = x + di * STEP, nz = z + dj * STEP, g = W.groundAt(nx, nz, y, UP);
        const low = g.y - W.baseAt(nx, nz) < 2;
        if (g.y >= y - 0.9 && !low && fits(nx, nz, g.y)) { add(i + di, j + dj, g.y); continue; }
        // No step: up onto a ledge, or over a gap or an edge to what lies beyond.
        for (let n = 1; n <= 7; n++) {
          const ax = x + di * STEP * n, az = z + dj * STEP * n;
          const up = W.groundAt(ax, az, y, 1.4);
          if (up.y - W.baseAt(ax, az) > 2 && up.y > y - 3 && up.y <= y + (n <= 2 ? 1.4 : 0.45) && fits(ax, az, up.y)) { add(i + di * n, j + dj * n, up.y); break; }
          if (!fits(ax, az, y + 0.5)) break;
        }
      }
    }
  };

  const ray = new briel.doors.raycaster.constructor(), Vector3 = ray.ray.origin.constructor; // the page's own three
  const drawn = [];
  const gather = () => {
    if (drawn.length) return;
    briel.three.scene.updateMatrixWorld(true);
    briel.three.scene.traverse((m) => {
      if (m.isMesh && !m.isSkinnedMesh && m.geometry?.attributes.position && !/sky|cloud|water|haze|shadow|snow|glow|heart|rain|fog|mist/i.test(m.name)) drawn.push(m);
    });
  };
  /** Something drawn where a heart hangs: leaves, a branch, a sign. */
  const inTheWay = (x, y, z) => {
    gather();
    const from = new Vector3(x, y + 1.18, z);
    ray.near = 0; ray.far = 0.42;
    for (const [dx, dz] of EIGHT) for (const dy of [-0.5, 0, 0.6]) {
      ray.set(from, new Vector3(dx, dy, dz).normalize());
      const hit = ray.intersectObjects(drawn, false).find((h) => h.object.visible);
      if (hit) return hit.object.name || hit.object.parent?.name || 'something';
    }
    return null;
  };

  window.__roofs = (starts) => { roofs.clear(); spread(starts); return roofs.size; };
  window.__settle = ({ roof, y: want, spots }, streets) => {
    const street = (x, z) => streets.some(([ax, az, bx, bz, w]) => {
      const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
      return Math.hypot(x - ax - t * dx, z - az - t * dz) < w;
    });
    const why = {};
    const no = (w) => void (why[w] = (why[w] ?? 0) + 1);
    let walks = 0;
    for (const [x, z] of spots) {
      const base = W.baseAt(x, z);
      const g = W.groundAt(x, z, want ?? base + 0.3, roof ? 1.2 : UP), y = g.y;
      if (wet(g)) { no('water'); continue; }
      if (roof ? y < base + 2 || Math.abs(y - want) > 4 : Math.abs(y - base) > 0.7) { no(`the floor is ${(y - base).toFixed(1)} m up`); continue; }
      const level = (r, most) => EIGHT.every(([dx, dz]) => Math.abs(W.groundAt(x + dx * r, z + dz * r, y, UP).y - y) < most);
      if (!fits(x, z, y, 0.3) || !EIGHT.every(([dx, dz]) => fits(x + dx * 0.3, z + dz * 0.3, W.groundAt(x + dx * 0.3, z + dz * 0.3, y, UP).y))) { no('no room'); continue; }
      if (!level(0.35, roof ? 0.45 : 0.3)) { no('not level'); continue; }
      const across = inTheWay(x, y, z);
      if (across) { no(`${across} hangs there`); continue; }
      if (roof) {
        const at = roofs.get(`${cell(x)},${cell(z)}`) ?? [];
        if (!at.some((h) => Math.abs(h - y) < 0.4)) { no('no way up there'); continue; }
      } else {
        if (walks++ > 6) { no('no way there (enough tried)'); continue; }
        if (!outside(x, z, y, street)) { no('no way there'); continue; }
      }
      return { x: +x.toFixed(2), y: +y.toFixed(2), z: +z.toFixed(2), on: g.drawn ? 'drawn roof' : `${g.mat ?? 'ground'}` };
    }
    return { why };
  };
  return true;
}

async function main() {
  const { launch, options, startGame } = await import('./dev/cdp.mjs');
  const o = options({ url: 'http://localhost:5200/', port: '9943', only: '', dry: false });
  const only = o.only ? new Set(o.only.split(',')) : null;
  const R = rules();
  const ways = read('shared/roofways.json');
  const cafe = read('shared/sparrenhof.json');
  const starts = [
    ...ways.ladders.map((l) => l.exit), ...ways.ledges.map((l) => [(l.a[0] + l.b[0]) / 2 + l.in[0] * l.go, l.floor, (l.a[2] + l.b[2]) / 2 + l.in[1] * l.go]),
    ...ways.ropes.flatMap((r) => [[r.a[0], r.decks[0], r.a[2]], [r.b[0], r.decks[1], r.b[2]]]),
    [532, 21.9, -735], [519, 18.59, -746], // the church's roof walk and its tower's deck, up the stair inside
    ...(cafe.roofs ?? []).map((r) => [r.at.x, r.at.y, r.at.z]),
  ];
  const streets = [];
  for (const r of read('src/data/roadDetail.json').runs) for (let i = 0; i + 1 < r.p.length / 2; i++) streets.push([...r.p.slice(2 * i, 2 * i + 4), Math.max(...r.w.slice(2 * i, 2 * i + 4)) + 0.6]);

  const b = await launch({ port: Number(o.port), width: 640, height: 400 });
  const done = [], missed = [];
  try {
    await startGame(b, o.url, { village: true });
    await b.sleep(4000);
    await b.evaluate(`(${inPage})()`);
    for (const w of WANTS) {
      if (only && !only.has(w.id)) continue;
      const [x0, z0, y] = w.at, h = HOW[w.how], roof = w.how === 'roof';
      const spots = [[x0, z0]];
      for (let r = 0.5; r <= h.within; r += 0.5) for (let i = 0, n = Math.max(6, Math.round(r * 6)); i < n; i++) spots.push([x0 + r * Math.cos((i / n) * 2 * Math.PI), z0 + r * Math.sin((i / n) * 2 * Math.PI)]);
      const good = [], bad = {};
      for (const [x, z] of spots) {
        const place = { x, z, y, how: w.how, roof };
        const f = R.faults(place);
        if (!f.length && done.some((d) => !R.apart(place, d))) f.push('too near another heart');
        if (f.length) for (const s of f) bad[s.replace(/^[\d.-]+ m/, 'so many m')] = (bad[s.replace(/^[\d.-]+ m/, 'so many m')] ?? 0) + 1;
        else good.push([+x.toFixed(3), +z.toFixed(3)]);
      }
      let got = { why: bad };
      if (good.length) {
        // There first, so its houses' insides, doors and drawn parts are in.
        await b.evaluate(`briel.teleport(${x0}, ${z0}, briel.world.groundAt(${x0}, ${z0}, ${y ?? 'briel.world.baseAt(' + x0 + ',' + z0 + ') + 0.5'}, 0.5).y, 0, 0), 0`, false);
        await b.sleep(1500);
        if (roof) await b.evaluate(`__roofs(${JSON.stringify(starts)})`, false);
        const about = streets.filter(([ax, az, bx, bz]) => toSegment(x0, z0, ax, az, bx, bz).d < 80);
        got = JSON.parse(await b.evaluate(`JSON.stringify(__settle(${JSON.stringify({ roof, y, spots: good })}, ${JSON.stringify(about)}))`, false));
      }
      if (got.why) {
        missed.push(w.id);
        console.log(`-- ${w.id} (${w.how}): none of ${good.length} spots: ${JSON.stringify(got.why)}${good.length ? '' : ' (rules)'}`);
        continue;
      }
      const { on, ...at } = got;
      const place = { id: w.id, how: w.how, ...at, ...(w.by ? { by: w.by } : {}), ...(roof ? { roof: 1 } : {}) };
      done.push(place);
      const r = R.road(at.x, at.z);
      console.log(`ok ${w.id} (${w.how}): ${at.x}, ${at.z}, ${at.y} on ${on}, ${Math.hypot(at.x - x0, at.z - z0).toFixed(1)} m off; house ${R.house(at.x, at.z).toFixed(0)}, road ${Number.isFinite(r.d) ? r.d.toFixed(1) : '-'}`);
    }
  } finally {
    b.close();
  }
  console.log(`${done.length} places, ${missed.length} without one: ${missed.join(', ')}`);
  for (const [id, list] of arenaPlaces(done)) console.log(`  Zombies at ${id}: ${list.length} (${list.map((p) => p.id).join(', ')})`);
  if (o.dry || only) return;
  const line = (p) => `    ${JSON.stringify(p)}`;
  writeFileSync(OUT, `{\n  "_source": "tools/hearts.mjs (its WANTS say what is what); model metres, y the floor under the heart",\n  "places": [\n${done.map(line).join(',\n')}\n  ]\n}\n`);
  console.log(`written: web/shared/hearts.json`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
