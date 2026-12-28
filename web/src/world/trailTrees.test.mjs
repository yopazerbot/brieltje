// No tree reaches into the way of the riders on the track in the woods and its big ramp, as Medium and up draws the trees
// and as Low does (tools/trail_trees.mjs puts them clear): limbs went over the platform, across the run at a rider's head
// and up through the boardwalk. And the ramp still stands among the trees.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { climbLine, climbTop, HALF_CLIMB, LANDING, landTop, LIP, onRun, PLATFORM, runTop } from '../../shared/bigRamp.mjs';
import { makeTerrain } from '../../shared/terrain.mjs';
import { trailLine } from '../../shared/trail.mjs';
import { inRing, nearTrack, reaches, roomAt, shellReaches, woodsOf } from '../../../tools/trail_trees.mjs';

const read = (f) => JSON.parse(readFileSync(new URL(`../data/${f}`, import.meta.url), 'utf8'));
const shell = read('house_shell.json');
const sets = [read('village.json'), shell.surroundings];
const woods = woodsOf(sets.flatMap((d) => d.prisms));
const wooded = (t) => woods.some((ring) => inRing(t.x, t.z, ring));
const trees = sets.flatMap((d) => d.trees).filter(nearTrack);
const GROUND = shell.ground;
const terrain = makeTerrain(JSON.parse(readFileSync(new URL('../../shared/terrain.json', import.meta.url), 'utf8')));

test('no limb, twig, leaf or trunk comes into a rider\'s way', () => {
  assert.ok(trees.length > 150, `${trees.length} trees near the track`);
  assert.deepEqual(trees.map((t) => [t.x, t.z, reaches(t, wooded(t))]).filter(([, , it]) => it), []);
});

test('nor does a crown as Low draws it', () => {
  assert.deepEqual(trees.map((t) => [t.x, t.z, shellReaches(t)]).filter(([, , it]) => it), []);
});

test('that way is where one rides: over the wood, in the flight, on the landing and round the loop, and nowhere else', () => {
  const at = ([x, z], y) => roomAt(x, GROUND + y, z, GROUND);
  const climb = climbLine();
  for (let s = 20; s < climb.long; s += 7) for (const up of [0.1, 1, 1.8, 2.8]) assert.ok(at(climb.at(s), climbTop(s) + up), `the boardwalk, ${s} m along it, ${up} m up`);
  for (let u = 0.5; u < LIP; u += 3) for (const up of [0.1, 1.8, 2.8]) assert.ok(at(onRun(u), runTop(u) + up), `the run at ${u} m`);
  assert.equal(at(onRun(LIP + 6), runTop(LIP) + 1.5), 'the flight');
  const [land, loop] = [onRun(LIP + LANDING.at + 5), trailLine('loop').at(200)];
  assert.equal(at(land, terrain.bare(...land) + landTop(5) + 0.5), 'the flight');
  assert.equal(at(loop, terrain.height(loop[0], loop[1]) + 1.5), 'the loop');
  assert.equal(at(loop, terrain.height(loop[0], loop[1]) + 6), null);
  const [x, z, dx, dz] = climb.at(50);
  assert.equal(at([x - dz * (HALF_CLIMB + 1), z + dx * (HALF_CLIMB + 1)], climbTop(50) + 1), null);
  assert.equal(at(onRun(PLATFORM.long / 2), PLATFORM.y + 4), null);
});

test('a tree that does stand in it is found', () => {
  const t = trees.find((o) => o.h === 25 && wooded(o));
  const [x, z] = onRun(PLATFORM.long / 2, PLATFORM.half + 0.6);
  assert.ok(reaches({ ...t, x, z }, true));
  assert.ok(shellReaches({ ...t, x, z }, 1));
});

test('the ramp stands among the trees still', () => {
  const [x, z] = onRun(PLATFORM.long / 2);
  const near = trees.filter((t) => Math.hypot(t.x - x, t.z - z) < 11);
  assert.ok(near.length >= 5, `${near.length} trees within 11 m of the platform`);
});
