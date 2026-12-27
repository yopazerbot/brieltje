// Up the church's tower to the landing deck and back down again, on foot: the page's own player and collision
// (src/player.ts, world/collision.ts) among the church's blocks (shared/church.json), walking and sprinting, at a high and
// at a low frame rate. On 25 Dec 2026 the way down ended six steps over the floor: the head met the loft's floor.
// Run: node --test src/churchWalk.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import * as THREE from 'three';
import { RUN_FACTOR } from '../shared/pace.mjs';
import { DROP, dropStep, roomToOpen } from '../shared/parachute.mjs';
import { makeChurch } from '../shared/church.mjs';
import { makeTerrain } from '../shared/terrain.mjs';
import { guided, raisedAt } from '../shared/bigRamp.mjs';
import { trailAt } from '../shared/trail.mjs';
import { ViewMotion } from './viewMotion.ts';
import * as FOOT from './footMove.ts';

function load(file, deps, names) {
  const src = readFileSync(new URL(file, import.meta.url), 'utf8')
    .replace(/^import[^;]*;\s*$/gm, '')
    .replace(/^export (?=(class|function|const|interface|type) )/gm, '');
  const code = stripTypeScriptTypes(src, { mode: 'transform' });
  return new Function(...Object.keys(deps), `${code}\nreturn { ${names.join(', ')} };`)(...Object.values(deps));
}
const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const terrain = makeTerrain(read('../shared/terrain.json'));
const { RoofField, climb } = load('./world/roofField.ts', {}, ['RoofField', 'climb']);
const { World } = load('./world/collision.ts', { terrain, trailAt, guided, raisedAt, RoofField, climb }, ['World']);
const { Player } = load('./player.ts', { THREE, RUN_FACTOR, DROP, dropStep, roomToOpen, FLOAT: 1.35, wetGround: () => null, ViewMotion, ...FOOT }, ['Player']);

const NONE = { moveX: 0, moveY: 0, lookX: 0, lookY: 0, mouseX: 0, mouseY: 0, sprint: false, jumpPressed: false, jumpHeld: false, downHeld: false };
const camera = new THREE.PerspectiveCamera();
const data = read('../shared/church.json');
const base = read('./data/house_shell.json').ground;
const church = makeChurch(data, base + terrain.height(...data.origin));
const world = new World(church.prisms, base);
const HEAD = 1.8; // m: the player's height (src/player.ts)
/** What a player may rise on foot (server/game.mjs FOOT_RISE): so many metres a second, and so many saved up. */
const RISE = { rate: 3, store: 5 };

/** A place in the church's own axes (tools/church_plan.py): along it towards the choir, across it to the north. */
const at = ([u, n]) => church.point([u, n, 0]);
const steps = data.anchors.stairs;
// Round the frame the bells hang in, out onto the roof walk and along it to the deck.
const ROUND = [[-16.9, 1.5], [-14.45, 1.5], [-14.4, 0]];
const UP = [[-19.2, 0.1], [-16.2, 0], [-12.4, -0.2], [-12.9, -1.55], [-14.1, -1.5], ...steps, ...ROUND, [-12.6, 0], [-3, 0], [6.7, -1.3]];

test('every step of the stairs has 2 m free over it', () => {
  for (const [u, n, y] of steps) {
    const { x, z } = at([u, n]);
    const top = world.groundAt(x, z, church.floor - 0.3 + y, 0.05).y;
    const over = world.ceilingAbove(x, z, 0.12, top + 0.5, top + 2);
    assert.equal(over, null, `${(over - top).toFixed(2)} m over the step at ${u.toFixed(2)}, ${n.toFixed(2)}`);
  }
});

for (const [name, dt, sprint] of [['walking', 1 / 60, false], ['sprinting', 1 / 60, true], ['walking, 12 frames a second', 1 / 12, false], ['sprinting, 20 frames a second', 1 / 20, true]]) {
  test(`up the tower to the deck and back down, ${name}`, () => {
    const from = at([-21, 0.3]);
    const p = new Player(world, { x: from.x, z: from.z, yaw: 0 });
    p.canFly = false;
    p.feet = world.groundAt(from.x, from.z, church.floor + 0.4, 0).y;
    let saved = RISE.store;
    const walk = (route, way) => {
      for (const [i, q] of route.entries()) {
        const { x, z } = at(q);
        let left = 9 / dt;
        while (Math.hypot(x - p.x, z - p.z) > 0.24) {
          assert.ok(left-- > 0, `${way}: stuck at ${JSON.stringify(church.local?.(p) ?? [p.x.toFixed(2), p.z.toFixed(2)])}, ${(p.feet - church.floor).toFixed(2)} m over the floor, on the way to point ${i} (${q.map((v) => v.toFixed(2))})`);
          p.yaw = Math.atan2(p.x - x, p.z - z);
          const was = p.feet;
          p.update(dt, { ...NONE, moveY: 1, sprint: sprint && Math.hypot(x - p.x, z - p.z) > 0.3 }, camera);
          saved = Math.min(RISE.store, saved + RISE.rate * dt) - Math.max(0, p.feet - was);
          assert.ok(saved > 0, `${way}: faster up than the server lets a player go`);
          assert.equal(world.ceilingAbove(p.x, p.z, 0.1, p.feet + 1, p.feet + HEAD), null, `${way}: the head in a floor, ${(p.feet - church.floor).toFixed(2)} m up`);
        }
      }
    };
    walk(UP, 'up');
    assert.ok(Math.abs(p.feet - (church.floor + 12.4)) < 0.1, `on the deck: ${(p.feet - church.floor).toFixed(2)}`);
    walk([...UP].reverse(), 'down');
    assert.ok(p.feet < church.floor + 0.2, 'down in the porch again');
  });
}
