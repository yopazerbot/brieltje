// The track in the woods (trail.mjs, trailLine.mjs, terrain.mjs): its shape, its way among the trees, one ground for all.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { makeTerrain } from './terrain.mjs';
import { earthLift, ON_LOOP, ON_SIDE, QUAD_STAND, START_DECK, startDeck, trailAt, trailLift, trailLine } from './trail.mjs';

const json = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const terrain = makeTerrain(json('./terrain.json'));
const LINES = [['loop', trailLine('loop')], ['side', trailLine('side')]];
const beside = (line, s, t) => {
  const [x, z, dx, dz] = line.at(s);
  return [x - dz * t, z + dx * t];
};

test('the loop is 600 to 900 m and closed; the bikes\' own line leaves it and comes back to it', () => {
  const [loop, side] = LINES.map(([, l]) => l);
  assert.ok(loop.closed && loop.long > 600 && loop.long < 900, `${loop.long} m`);
  const [a, b] = [loop.at(0), loop.at(loop.long - 1e-3)];
  assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.1);
  for (const s of [0, side.long]) {
    const [x, z] = side.at(s);
    let near = Infinity;
    for (let u = 0; u < loop.long; u += 0.5) near = Math.min(near, Math.hypot(loop.at(u)[0] - x, loop.at(u)[1] - z));
    assert.ok(near < 1.2, `an end of it lies ${near.toFixed(2)} m from the loop's middle`);
  }
});

test('nothing of it lies outside the quick box, and beside it the ground is the relief\'s own', () => {
  // The box in trail.mjs is a quick no for the whole village: whatever the lift gives there has to be 0 at its edges.
  for (let x = -404; x <= -268; x += 0.5) for (const z of [-122, 32]) assert.equal(trailLift(x, z), 0, `${x}, ${z}`);
  for (let z = -122; z <= 32; z += 0.5) for (const x of [-404, -268]) assert.equal(trailLift(x, z), 0, `${x}, ${z}`);
  for (const [x, z] of [[0, 0], [-68, 488], [532, -771], [-500, -40]]) {
    assert.equal(trailLift(x, z), 0);
    assert.equal(terrain.height(x, z), terrain.bare(x, z));
    assert.equal(trailAt(x, z), null);
  }
});

test('every half metre of both lines: a height, never under the lawn, no step but where there is a deck\'s end', () => {
  for (const [name, line] of LINES) {
    for (let s = 0; s < line.long; s += 0.5) {
      for (const t of [-line.half, -line.half / 2, 0, line.half / 2, line.half]) {
        const [x, z] = beside(line, s, t);
        const up = trailLift(x, z);
        assert.ok(up >= 0 && up < 3, `${name} ${s} ${t}: ${up}`);
        assert.ok(earthLift(x, z) <= up + 1e-9, `${name} ${s} ${t}: its earth over its planks`);
        assert.equal(terrain.height(x, z), terrain.bare(x, z) + up);
        assert.ok(trailAt(x, z)?.on, `${name} ${s} ${t}: not on it`);
      }
    }
  }
  // Along the loop's middle nothing is steeper than a bike climbs (world/mtb.ts: 0.62), planks and all.
  const loop = LINES[0][1];
  for (let s = 0; s < loop.long; s += 0.1) {
    const [a, b] = [loop.at(s), loop.at(s + 0.6)];
    const rise = (trailLift(b[0], b[1]) - trailLift(a[0], a[1])) / 0.6;
    assert.ok(Math.abs(rise) < 0.7, `${rise.toFixed(2)} at ${s.toFixed(1)} m`);
  }
});

test('no tree stands where it is ridden, and none of the village\'s walls or fences', () => {
  const shell = json('../src/data/house_shell.json');
  const village = json('../src/data/village.json');
  let near = 0;
  for (const t of [...shell.surroundings.trees, ...village.trees]) {
    const at = trailAt(t.x, t.z);
    if (!at) continue;
    near++;
    assert.equal(at.on, null, `a trunk at ${t.x}, ${t.z}: ${JSON.stringify(at)}`);
  }
  assert.ok(near > 10, `only ${near} trees near it: was the data read?`);
  for (const p of [...shell.surroundings.prisms, ...village.prisms]) {
    const [x, z] = p.p[0][0];
    if (x < -404 || x > -268 || z < -122 || z > 32 || (p.y1 ?? 0) - (p.y0 ?? 0) < 0.3) continue;
    for (const [px, pz] of p.p[0]) assert.ok(!trailAt(px, pz)?.on, `${p.m} ${p.n ?? ''} at ${px}, ${pz}`);
  }
});

test('what is on it follows on from what came before, and the drop, the planks and the log are the bikes\' alone', () => {
  const length = (f) => (f.to ? f.to - f.s : f.kind === 'roll' ? f.n * f.every : f.kind === 'dip' ? f.long : f.kind === 'deck' || f.kind === 'log' ? 2 * f.ramp + f.long : f.kind === 'drop' ? f.up + f.long : f.up + f.top + f.down);
  for (const list of [ON_LOOP, ON_SIDE]) {
    for (let i = 1; i < list.length; i++) {
      assert.ok(list[i].s >= list[i - 1].s, `${list[i].kind} at ${list[i].s}`);
      if (list[i].kind !== 'bank' && list[i - 1].kind !== 'bank') assert.ok(list[i].s >= list[i - 1].s + length(list[i - 1]) - 0.01, `${list[i].kind} at ${list[i].s} begins before the ${list[i - 1].kind} ends`);
    }
  }
  assert.deepEqual(ON_LOOP.filter((f) => f.kind === 'drop' || f.kind === 'log'), []);
  assert.ok(ON_LOOP.filter((f) => f.kind === 'table').length >= 3);
});

test('the mountain bikes stand in the rack on the start\'s deck, on its planks', () => {
  const { bikes } = json('./bike.json');
  const mine = Object.entries(bikes).filter(([, k]) => k.kind === 'mtb');
  assert.equal(mine.length, 4);
  const d = startDeck();
  for (const [id, k] of mine) {
    const [ox, oz] = [k.park.x - d.x, k.park.z - d.z];
    assert.ok(Math.abs(ox * d.dx + oz * d.dz) < START_DECK.long / 2 - 0.3, id);
    assert.ok(Math.abs(-ox * d.dz + oz * d.dx) < START_DECK.wide / 2, id);
    assert.ok(Math.abs(k.park.y - (-0.1 + terrain.height(k.park.x, k.park.z))) < 0.01, `${id} stands at ${k.park.y}`);
    assert.equal(k.maxSpeed, 13.5);
  }
});

test('the quads stand on their own place beside the start, one spot each, off the track', () => {
  const cars = Object.values(json('./car.json').cars).filter((c) => c.quad);
  assert.equal(cars.length, QUAD_STAND.at.length);
  cars.forEach((c, i) => {
    assert.ok(Math.hypot(c.park.x - QUAD_STAND.at[i][0], c.park.z - QUAD_STAND.at[i][1]) < 0.05, `${c.name} on its spot`);
    assert.ok(Math.abs(c.park.yaw - QUAD_STAND.yaw) < 0.01);
    assert.equal(trailAt(c.park.x, c.park.z)?.on ?? null, null, `${c.name} off the track`);
  });
});
