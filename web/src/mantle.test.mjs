// Up onto a ledge (src/player.ts MANTLE): a jump facing an edge too high to jump onto but within reach pulls you up onto
// it; one too high, or with no room to stand up there, is an ordinary jump. The page's own player and collision on the
// game's terrain, with one block in front of you.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import * as THREE from 'three';
import { DROP, dropStep } from '../shared/parachute.mjs';
import { makeTerrain } from '../shared/terrain.mjs';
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
const { World } = load('./world/collision.ts', { terrain, RoofField, climb }, ['World']);
const { Player } = load('./player.ts', { THREE, DROP, dropStep, FLOAT: 1.35, wetGround: () => null, ViewMotion, ...FOOT }, ['Player']);

const NONE = { moveX: 0, moveY: 0, lookX: 0, lookY: 0, mouseX: 0, mouseY: 0, sprint: false, jumpPressed: false, jumpHeld: false, downHeld: false };
const PRESS = { ...NONE, jumpPressed: true, jumpHeld: true };
const DT = 1 / 60;
const camera = new THREE.PerspectiveCamera();
const box = (x0, z0, x1, z1, y0, y1) => ({ m: 'concrete', y0, y1, p: [[[x0, z0], [x1, z0], [x1, z1], [x0, z1]]] });

/** Standing at (0, 14) looking at -z, a block 0.4 m ahead `high` m over the feet; `more`: other blocks (given the feet). */
function before(high, more = () => []) {
  const ground = new Player(new World([], 0), { x: 0, z: 14, yaw: 0 });
  for (let i = 0; i < 30; i++) ground.update(DT, NONE, camera);
  const g = ground.feet;
  const p = new Player(new World([box(-2, 11, 2, 13.6, g - 1, g + high), ...more(g)], 0), { x: 0, z: 14, yaw: 0 });
  p.canFly = false;
  for (let i = 0; i < 30; i++) p.update(DT, NONE, camera);
  return { p, g };
}
const run = (p, s) => { for (let i = 0; i < s / DT; i++) p.update(DT, NONE, camera); };

test('a jump at a 1.2 m ledge pulls you up onto it, within the server budget for going up on foot', () => {
  const { p, g } = before(1.2);
  let top = 0;
  let was = p.feet;
  p.update(DT, PRESS, camera);
  assert.ok(p.climbing, 'climbing');
  for (let i = 0; i < 60; i++) {
    p.update(DT, NONE, camera);
    top = Math.max(top, (p.feet - was) / DT);
    was = p.feet;
  }
  assert.ok(!p.climbing, 'done within a second');
  assert.ok(Math.abs(p.feet - (g + 1.2)) < 0.03, `on the top: ${p.feet - g}`);
  assert.ok(p.z < 13.6 - 0.2, `on it, not at its edge: z ${p.z}`);
  assert.ok(top < 16, 'never faster up than a fall (game.mjs MAX_SPEED)');
  run(p, 0.5);
  assert.ok(Math.abs(p.feet - (g + 1.2)) < 0.03, 'and stays there');
});

test('a ledge too high is an ordinary jump, and you stay below', () => {
  const { p, g } = before(2.2);
  p.update(DT, PRESS, camera);
  assert.ok(!p.climbing);
  assert.ok(p.vy > 0, 'a jump');
  run(p, 1.5);
  assert.ok(p.feet < g + 0.1);
});

test('no room to stand up there (a ceiling 1 m over the top): no climb', () => {
  const { p } = before(1.2, (g) => [box(-2, 11, 2, 13.6, g + 2.2, g + 2.6)]);
  p.update(DT, PRESS, camera);
  assert.ok(!p.climbing);
});

test('a low step is still walked or jumped, never climbed', () => {
  const { p } = before(0.4);
  p.update(DT, PRESS, camera);
  assert.ok(!p.climbing);
});

/** Standing at (0, 14) looking at -z, a fence 0.1 m thick 0.4 m ahead, `high` m over the feet, of `mat`; `more` as before. */
function fence(high, mat = 'wood', more = () => []) {
  const ground = new Player(new World([], 0), { x: 0, z: 14, yaw: 0 });
  for (let i = 0; i < 30; i++) ground.update(DT, NONE, camera);
  const g = ground.feet;
  const p = new Player(new World([{ ...box(-3, 13.5, 3, 13.6, g - 1, g + high), m: mat }, ...more(g)], 0), { x: 0, z: 14, yaw: 0 });
  p.canFly = false;
  for (let i = 0; i < 30; i++) p.update(DT, NONE, camera);
  return { p, g };
}

test('over a 1 m fence: hands on it, over and down on the far side, at no more than a sprint along', () => {
  const { p, g } = fence(1.0);
  p.update(DT, PRESS, camera);
  assert.ok(p.climbing, 'vaulting');
  let fastest = 0;
  let was = { x: p.x, z: p.z };
  for (let i = 0; i < 60; i++) {
    p.update(DT, NONE, camera);
    fastest = Math.max(fastest, Math.hypot(p.x - was.x, p.z - was.z) / DT);
    was = { x: p.x, z: p.z };
  }
  assert.ok(!p.climbing, 'done within a second');
  assert.ok(p.z < 13.5 - 0.25, `past it: z ${p.z}`);
  assert.ok(Math.abs(p.feet - p.ground.y) < 0.02 && Math.abs(p.feet - g) < 0.2, `on the ground beyond: ${p.feet - g}`);
  assert.ok(fastest < 1.4 * 2.5 * 1.3, `along within the server's pace on foot (game.mjs RUN_SPEED): ${fastest.toFixed(2)} m/s`);
});

test('a run goes on over the fence: pressed from close by or a metre off, never still, never a jolt, and on at a run', () => {
  for (const [high, off] of [[1, 0.45], [1, 0.9], [1, 1.1], [0.7, 0.8], [1.3, 0.8]]) {
    const { p, g } = fence(high);
    const heard = [];
    Object.assign(p, { z: 20, onClimb: (mat) => heard.push(`hands on ${mat}`), onLand: (speed) => heard.push(`down at ${speed.toFixed(1)}`) });
    const RUN = { ...NONE, moveY: 1, sprint: true };
    while (p.z > 13.6 + off) p.update(DT, RUN, camera);
    const pace = Math.hypot(p.velocity.x, p.velocity.z);
    p.update(DT, { ...RUN, jumpPressed: true, jumpHeld: true }, camera);
    assert.ok(p.climbing, `${high} m high, pressed ${off} m from it`);
    let was = { z: p.z, y: p.feet };
    let slowest = 9, fastest = 0, jolt = 0, t = 0;
    while (p.climbing && t++ < 90) {
      p.update(DT, RUN, camera);
      const on = (was.z - p.z) / DT;
      slowest = Math.min(slowest, on);
      fastest = Math.max(fastest, on);
      jolt = Math.max(jolt, Math.abs(p.feet - was.y));
      // While the body is over the fence the feet are high enough for it not to be a wall (STEP_UP).
      if (p.climbing && p.z - 0.25 < 13.6 && p.z + 0.25 > 13.5) assert.ok(p.feet > g + high - 0.5, `${(p.feet - g).toFixed(2)} m up over a ${high} m fence`);
      was = { z: p.z, y: p.feet };
    }
    const what = `${high} m high, pressed ${off} m from it`;
    assert.ok(t * DT < 0.8, `${what}: ${(t * DT).toFixed(2)} s`);
    assert.ok(slowest > 0.6, `${what}: slowest ${slowest.toFixed(2)} m/s`);
    assert.ok(fastest < 4.55, `${what}: within the server's pace on foot: ${fastest.toFixed(2)} m/s`);
    assert.ok(jolt < 0.11, `${what}: at most ${jolt.toFixed(3)} m up or down in a frame`);
    assert.ok(p.z < 13.5 - 0.25 && Math.abs(p.feet - g) < 0.2, `${what}: down beyond it`);
    assert.ok(Math.hypot(p.velocity.x, p.velocity.z) > pace * 0.8, `${what}: on at a run: ${Math.hypot(p.velocity.x, p.velocity.z).toFixed(2)} of ${pace.toFixed(2)} m/s`);
    assert.equal(heard.length, 2, heard.join(', '));
  }
});

test('with little room beyond it a run comes down short', () => {
  const { p, g } = fence(1.0, 'wood', (y) => [box(-3, 12.0, 3, 12.55, y - 1, y + 2.5)]);
  p.z = 16;
  const RUN = { ...NONE, moveY: 1, sprint: true };
  while (p.z > 14.3) p.update(DT, RUN, camera);
  p.update(DT, { ...RUN, jumpPressed: true, jumpHeld: true }, camera);
  assert.ok(p.climbing);
  while (p.climbing) p.update(DT, NONE, camera);
  assert.ok(p.z > 12.55 + 0.24 && p.z < 13.25 && Math.abs(p.feet - g) < 0.2, `z ${p.z}`);
});

test('no vault where you could not land: something standing just past the fence', () => {
  const { p } = fence(1.0, 'wood', (g) => [box(-3, 12.8, 3, 13.35, g - 1, g + 2.5)]);
  p.update(DT, PRESS, camera);
  assert.ok(!p.climbing);
});

test('no vault over a hedge, nor over a fence too high for it', () => {
  for (const [high, mat] of [[1.0, 'hedge'], [1.5, 'wood']]) {
    const { p, g } = fence(high, mat);
    p.update(DT, PRESS, camera);
    assert.ok(!p.climbing, `${mat} ${high}`);
    run(p, 1.5);
    assert.ok(p.z > 13.6, `still on this side: ${mat} ${high}`);
    assert.ok(p.feet < g + 0.1);
  }
});
