// A jump pressed a moment too early (just before landing) or too late (just after walking off an edge) still jumps
// (src/player.ts JUMP_EARLY, JUMP_LATE); pressed well before or after, it doesn't. The page's own player and collision
// run here on the game's terrain, nothing else in the world.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import * as THREE from 'three';
import { RUN_FACTOR } from '../shared/pace.mjs';
import { DROP, dropStep, roomToOpen } from '../shared/parachute.mjs';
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
const terrain = makeTerrain(JSON.parse(readFileSync(new URL('../shared/terrain.json', import.meta.url), 'utf8')));
const { RoofField, climb } = load('./world/roofField.ts', {}, ['RoofField', 'climb']);
const { World } = load('./world/collision.ts', { terrain, trailAt, guided, raisedAt, RoofField, climb }, ['World']);
const { Player } = load('./player.ts', { THREE, RUN_FACTOR, DROP, dropStep, roomToOpen, FLOAT: 1.35, wetGround: () => null, ViewMotion, ...FOOT }, ['Player']);

const NONE = { moveX: 0, moveY: 0, lookX: 0, lookY: 0, mouseX: 0, mouseY: 0, sprint: false, jumpPressed: false, jumpHeld: false, downHeld: false };
const PRESS = { ...NONE, jumpPressed: true, jumpHeld: true };
const DT = 1 / 60;
const camera = new THREE.PerspectiveCamera();

function standing() {
  const p = new Player(new World([], 0), { x: 0, z: 14, yaw: 0 });
  p.canFly = false;
  for (let i = 0; i < 30; i++) p.update(DT, NONE, camera);
  return p;
}
/** Frames until the feet are back on the ground (at most 3 s). */
function untilDown(p) {
  for (let i = 0; i < 180; i++) {
    if (p.vy === 0 && p.feet <= p.ground.y + 1e-3) return i;
    p.update(DT, NONE, camera);
  }
  return -1;
}

for (const [before, jumps] of [[0.1, true], [0.4, false]]) test(`a jump pressed ${before} s before landing ${jumps ? 'jumps as you land' : 'is lost'}`, () => {
  const p = standing();
  p.update(DT, PRESS, camera);
  assert.ok(p.vy > 0, 'the first jump');
  // Count the frames of the jump, then do it again with the second press `before` s ahead of the landing.
  const q = standing();
  q.update(DT, PRESS, camera);
  const frames = untilDown(q);
  assert.ok(frames > 20, 'a jump lasts a while');
  const pressAt = frames - Math.round(before / DT);
  for (let i = 0; i < pressAt; i++) p.update(DT, NONE, camera);
  p.update(DT, PRESS, camera);
  untilDown(p);
  for (let i = 0; i < 3; i++) p.update(DT, NONE, camera);
  assert.equal(p.vy > 0, jumps);
});

for (const [after, jumps] of [[0.05, true], [0.3, false]]) test(`a jump pressed ${after} s after leaving the ground by a fall ${jumps ? 'still jumps' : 'is lost'}`, () => {
  const p = standing();
  p.feet += 2; // off an edge: falling, not jumping
  for (let i = 0; i < Math.round(after / DT); i++) p.update(DT, NONE, camera);
  assert.ok(p.vy < 0, 'falling');
  p.update(DT, PRESS, camera);
  assert.equal(p.vy > 0, jumps);
});
