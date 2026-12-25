import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { ownBlocks, solidBlocks } from '../../shared/solidBlocks.mjs';
import { makeTerrain } from '../../shared/terrain.mjs';

// What you bump into is what you see: the blocks a body, a car, the zombies and the server meet (data/village.json and,
// for the first street, data/house_shell.json and data/homestreet.json, through shared/solidBlocks.mjs) against the houses as our models draw them
// (drawnWalls.json here: written by tools/match_walls.py from the models themselves, never loaded by the game).
// After a change to a house's model or to the blocks: run that tool, then tools/tidy_fences.mjs and tools/drive_cars.mjs.
const read = (file) => JSON.parse(fs.readFileSync(new URL(file, import.meta.url), 'utf8'));
const { houses: DRAWN, hedges: HEDGES } = read('./drawnWalls.json'); // { model: [[outline, yard, ...], ...] }, { model: [[x, z], ...] }: points in its hedges and bushes
const village = read('../data/village.json');
const shell = read('../data/house_shell.json');
const STREET = Object.values(read('../data/homestreet.json').clusters).flatMap((c) => c.blocks ?? []);
const terrain = makeTerrain(read('../../shared/terrain.json'));
const doors = read('../data/modelDoors.json').models;

const inRing = (x, z, ring) => {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i], [xj, zj] = ring[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) hit = !hit;
  }
  return hit;
};
const inRings = (x, z, rings) => rings.reduce((hit, ring) => (inRing(x, z, ring) ? !hit : hit), false);
const toRing = (x, z, ring) => {
  let best = Infinity;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, az] = ring[j], dx = ring[i][0] - ax, dz = ring[i][1] - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    best = Math.min(best, Math.hypot(x - ax - t * dx, z - az - t * dz));
  }
  return best;
};
const bounds = (ring) => [Math.min(...ring.map((q) => q[0])), Math.min(...ring.map((q) => q[1])), Math.max(...ring.map((q) => q[0])), Math.max(...ring.map((q) => q[1]))];

/** Things with a box, by the 16 m squares they touch (a metre and a half round them too). */
class Squares {
  constructor(things) {
    this.grid = new Map();
    for (const t of things) {
      const [x0, z0, x1, z1] = t.box;
      for (let i = Math.floor(x0 / 16 - 0.1); i <= Math.floor(x1 / 16 + 0.1); i++) {
        for (let j = Math.floor(z0 / 16 - 0.1); j <= Math.floor(z1 / 16 + 0.1); j++) {
          const k = i * 4096 + j;
          if (!this.grid.has(k)) this.grid.set(k, []);
          this.grid.get(k).push(t);
        }
      }
    }
  }
  at(x, z) {
    return this.grid.get(Math.floor(x / 16) * 4096 + Math.floor(z / 16)) ?? [];
  }
}

/** The blocks that stop a walker (their top higher than a step over the ground, their foot under a head). */
const stops = [];
for (const [set, prisms] of [['village', solidBlocks(village.prisms, village.walls)], ['ring', solidBlocks(shell.surroundings.prisms)], ['street', STREET]]) {
  prisms.forEach((p, i) => {
    if (p.p[0].length < 3) return;
    const box = bounds(p.p[0]);
    const ground = shell.ground + (p.d === undefined ? terrain.height((box[0] + box[2]) / 2, (box[1] + box[3]) / 2) : 0);
    const foot = p.y0 - ground, top = p.y1 - ground;
    if (top > 0.5 && foot < 1.78) stops.push({ what: `${set} ${i} ${p.m}`, wall: set === 'village' && i >= village.prisms.length, p, box, top });
  });
}
const blocks = new Squares(stops);
const houses = Object.entries(DRAWN).flatMap(([name, list]) => list.map((rings) => ({ name, rings, box: bounds(rings[0]) })));
const drawn = new Squares(houses);
/** The blocks at a point, or within `r` of it. */
const at = (x, z, r = 0) => blocks.at(x, z).filter(({ p, box }) => x > box[0] - r && x < box[2] + r && z > box[1] - r && z < box[3] + r && (inRings(x, z, p.p) || (r > 0 && toRing(x, z, p.p[0]) < r)));

const CELL = 0.5; // m
function* cells([x0, z0, x1, z1]) {
  for (let i = Math.floor(x0 / CELL); i * CELL < x1; i++) for (let j = Math.floor(z0 / CELL); j * CELL < z1; j++) yield [i, j, (i + 0.5) * CELL, (j + 0.5) * CELL];
}
const say = (list) => list.sort((a, b) => b[0] - a[0]).slice(0, 8).map(([m2, name, x, z]) => `${name}: ${m2} m2 at (${x.toFixed(0)}, ${z.toFixed(0)})`).join('; ');
const RUN = 'run tools/match_walls.py, tools/tidy_fences.mjs and tools/drive_cars.mjs';

/** Blocks that a model stands for: at least a third of the block lies within the drawn houses; what of it lies outside them. */
const out = new Map();
for (const s of stops) {
  if (s.wall || s.p.d !== undefined || s.top < 0.75 || !/^(nb_|concrete)/.test(s.p.m)) continue;
  let within = 0;
  const off = [];
  for (const [, , x, z] of cells(s.box)) {
    if (!inRings(x, z, s.p.p)) continue;
    // A yard inside a house counts as the house: closed round, nobody walks into its walls.
    if (drawn.at(x, z).some((h) => inRing(x, z, h.rings[0]) || toRing(x, z, h.rings[0]) < 0.3)) within++;
    else off.push([x, z]);
  }
  if (within > 0.3 * (within + off.length)) out.set(s, off);
}

test(`every house model has its drawn outline here (else ${RUN})`, () => {
  const missing = village.landmarks.map((l) => l.name).filter((name) => name.startsWith('vh_') && !DRAWN[name]);
  assert.deepEqual(missing, []);
  assert.ok(houses.length > 250, `${houses.length} houses`);
});

test(`no drawn house you walk into (else ${RUN})`, () => {
  const hollow = [];
  for (const { name, rings, box } of houses) {
    // From outside in, over what no block fills: the cells a walker gets to.
    const open = new Map();
    const next = [];
    for (const [i, j, x, z] of cells([box[0] - 1, box[1] - 1, box[2] + 1, box[3] + 1])) {
      if (at(x, z).length) continue;
      const deep = inRings(x, z, rings) && rings.every((ring) => toRing(x, z, ring) > 0.3);
      open.set(`${i},${j}`, { deep, x, z });
      if (!deep && !inRing(x, z, rings[0])) next.push([i, j]);
    }
    const seen = new Set(next.map(String));
    let n = 0, place = null;
    while (next.length) {
      const [i, j] = next.pop();
      for (const [a, b] of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]]) {
        const k = `${a},${b}`, cell = open.get(k);
        if (!cell || seen.has(k)) continue;
        seen.add(k);
        next.push([a, b]);
        if (cell.deep) (n += 1), (place ??= cell);
      }
    }
    if (n) hollow.push([n * CELL * CELL, name, place.x, place.z]);
  }
  assert.ok(hollow.every(([m2]) => m2 < 2) && hollow.reduce((sum, [m2]) => sum + m2, 0) < 5, say(hollow));
});

test(`no wall nobody sees: a house's blocks end where its drawn walls do (else ${RUN})`, () => {
  const list = [...out].filter(([, off]) => off.length).map(([s, off]) => [off.length * CELL * CELL, s.what, ...off[0]]);
  assert.ok(list.every(([m2]) => m2 < 2) && list.reduce((sum, [m2]) => sum + m2, 0) < 5, say(list));
});

test('a step and more before every front door of a modelled house is free of blocks nobody sees', () => {
  const shut = [];
  let n = 0;
  for (const [name, m] of Object.entries(doors)) {
    for (const [ax, az, bx, bz, nx, nz, k] of m.doors.flat()) {
      if (k !== 'd') continue;
      const x = (ax + bx) / 2, z = (az + bz) / 2;
      for (const d of [0.5, 0.8, 1.1]) {
        const [px, pz] = [x + nx * d, z + nz * d];
        // Behind a wall that is drawn (its own annex, a neighbour's) or in a yard closed all round: nobody sees that door.
        if (drawn.at(px, pz).some((h) => inRing(px, pz, h.rings[0]))) break;
        const hit = at(px, pz, 0.2);
        const bad = hit.filter((s) => out.has(s) || s.wall);
        if (bad.length) shut.push(`${name}'s door at (${x.toFixed(1)}, ${z.toFixed(1)}): ${bad.map((s) => s.what).join(', ')} ${d} m before it`);
        if (hit.length) break;
        if (d > 1) n++;
      }
    }
  }
  assert.deepEqual(shut, []);
  assert.ok(n > 400, `${n} doors with free ground before them`);
});

test(`no hedge or bush you walk through (else ${RUN})`, () => {
  const all = Object.entries(HEDGES).flatMap(([name, points]) => points.map(([x, z]) => ({ name, x, z })));
  assert.ok(all.length > 200, `${all.length} points in ${Object.keys(HEDGES).length} models`);
  assert.deepEqual(all.filter(({ x, z }) => !at(x, z).length).map(({ name, x, z }) => `${name} (${x}, ${z})`), []);
});

test('a hedge block a house brings itself stands where the house has greenery (else run tools/model_blocks.py), and is solid once', () => {
  const bare = [], twice = [];
  let n = 0;
  const models = new URL('../../public/models/', import.meta.url);
  for (const file of fs.readdirSync(models).filter((f) => /^vh_.*\.glb$/.test(f))) {
    const fd = fs.openSync(new URL(file, models)); // its first part alone: the list of what is in it, with every mesh's bounds
    const head = Buffer.alloc(20);
    fs.readSync(fd, head, 0, 20, 0);
    const text = Buffer.alloc(head.readUInt32LE(12));
    fs.readSync(fd, text, 0, text.length, 20);
    fs.closeSync(fd);
    const doc = JSON.parse(text);
    const root = doc.nodes.find((q) => q.extras?.blocks)?.extras;
    const green = doc.meshes.filter((m) => /hedge|topiary|beech|shrub|ivy/.test(m.name)).map((m) => doc.accessors[m.primitives[0].attributes.POSITION]);
    for (const p of root?.blocks ?? []) {
      if (!/hedge/.test(p.m)) continue;
      n++;
      const [ox, oz] = root.origin;
      const inside = p.p[0].filter(([x, z]) => green.some(({ min, max }) => x > ox + min[0] - 0.6 && x < ox + max[0] + 0.6 && z > oz + min[2] - 0.6 && z < oz + max[2] + 0.6));
      if (inside.length < p.p[0].length) bare.push(`${file}: ${p.m} at (${p.p[0][0]})`);
    }
    // The page takes the house's own block or the wall in the list, never both (main.ts loadVillage).
    const walls = village.walls.filter((w) => w.lm === (root?.landmark ?? file.slice(0, -4)) && /hedge/.test(w.m));
    if (!walls.length || !root) continue;
    const lift = root.blocksOnGround ? shell.ground + terrain.height(...root.origin) : 0;
    for (const p of ownBlocks((root.blocks ?? []).map((q) => ({ ...q, y0: q.y0 + lift, y1: q.y1 + lift })), walls)) {
      const [x, z] = [0, 1].map((k) => p.p[0].reduce((sum, q) => sum + q[k], 0) / p.p[0].length);
      if (/hedge/.test(p.m) && walls.some((w) => inRing(x, z, w.p[0]))) twice.push(`${file}: (${x.toFixed(1)}, ${z.toFixed(1)}) to ${p.y1.toFixed(2)}`);
    }
  }
  assert.ok(n > 50, `${n} hedges`);
  assert.deepEqual(bare, []);
  assert.deepEqual(twice, []);
});
