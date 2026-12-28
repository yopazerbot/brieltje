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

/** Pictures from the press until they are off the ground, with these keys held; `seen`: filmed from behind, going their own way. */
function offAfter(p, keys, seen = true) {
  Object.assign(p, { filmed: seen, ownWay: seen });
  p.update(DT, { ...PRESS, ...keys }, camera);
  for (let i = 1; i < 30; i++) {
    if (p.vy > 0) return i;
    p.update(DT, { ...NONE, ...keys, jumpHeld: true }, camera);
  }
  return -1;
}

test('filmed from behind, a jump from standing goes down into the knees for 0.11 s first; from your own eyes and running it comes at once', () => {
  const p = standing();
  const frames = offAfter(p, {});
  assert.ok(frames >= 6 && frames <= 8, `off the ground ${frames} pictures after the key`);
  assert.equal(p.coils, false);
  assert.equal(offAfter(standing(), {}, false), 1, 'from your own eyes at once');
  const runs = standing();
  Object.assign(runs, { filmed: true, ownWay: true });
  for (let i = 0; i < 60; i++) runs.update(DT, { ...NONE, moveY: 1 }, camera);
  assert.equal(offAfter(runs, { moveY: 1 }), 1, 'running at once');
  // As high as ever, and once.
  let top = 0, up = 0;
  const q = standing(), from = q.feet;
  offAfter(q, {});
  for (let i = 0, was = 0; i < 90; i++) {
    q.update(DT, NONE, camera);
    top = Math.max(top, q.feet - from);
    if (q.vy > 0 && was <= 0) up++;
    was = q.vy;
  }
  assert.ok(top > 0.45 && top < 0.52, `${top.toFixed(2)} m high`);
  assert.ok(up <= 1, 'one jump');
});

test('put somewhere else while the knees bend for a jump: no jump there', () => {
  for (const put of [(p) => p.place(5, 20, p.feet, 0, 0), (p) => (p.startDrop(), p.cutAway())]) {
    const p = standing();
    Object.assign(p, { filmed: true, ownWay: true });
    p.update(DT, PRESS, camera);
    assert.equal(p.coils, true);
    put(p);
    let up = 0;
    for (let i = 0; i < 40; i++) p.update(DT, NONE, camera), (up = Math.max(up, p.vy));
    assert.ok(up <= 0, `off the ground at ${up.toFixed(2)} m/s`);
  }
});

test('filmed from behind a jump reaches as far as from your own eyes, from standing and out of the first steps', () => {
  const far = (seen, sprint, run, turn = 0) => {
    const p = standing(), keys = { moveY: 1, sprint };
    Object.assign(p, { filmed: seen, ownWay: seen });
    for (let i = 0; i < Math.round(run / DT); i++) p.update(DT, { ...NONE, ...keys }, camera);
    if (turn) Object.assign(keys, { moveY: 0, moveX: turn });
    p.update(DT, { ...PRESS, ...keys }, camera);
    for (let i = 0; i < 20 && !(p.vy > 0); i++) p.update(DT, { ...NONE, ...keys }, camera);
    const from = [p.x, p.z], off = Math.hypot(p.vx, p.vz);
    for (let i = 0; i < 90 && !(p.vy === 0 && p.feet <= p.ground.y + 1e-3); i++) p.update(DT, { ...NONE, ...keys }, camera);
    return { over: Math.hypot(p.x - from[0], p.z - from[1]), off };
  };
  for (const sprint of [false, true]) for (const run of [0, 0.1, 0.2, 0.3, 0.45, 1]) {
    const [seen, eyes] = [far(true, sprint, run), far(false, sprint, run)];
    assert.ok(seen.over > eyes.over * 0.9, `${sprint ? 'sprint' : 'jog'} ${run} s: ${seen.over.toFixed(2)} m, from your own eyes ${eyes.over.toFixed(2)}`);
    assert.ok(seen.off <= (sprint ? 3.5 : 2.45) + 1e-6, `never over the pace: ${seen.off}`);
  }
  assert.ok(far(true, false, 1, 1).off <= 2.45 + 1e-6, 'nor to the side out of a run');
});

test('filmed from behind a body has weight as it sets off and stops; from your own eyes and close to an edge it stops as before', () => {
  /** How far they still go (m) after the key is let go of at a jog. */
  const stops = (seen, world) => {
    const p = world ? new Player(world, { x: 0, z: 14, yaw: 0 }) : standing();
    Object.assign(p, { canFly: false, filmed: seen, ownWay: seen });
    for (let i = 0; i < 90; i++) p.update(DT, { ...NONE, moveY: 1 }, camera);
    const [x, z, heavy] = [p.x, p.z, p.heavy];
    for (let i = 0; i < 60; i++) p.update(DT, NONE, camera);
    return { heavy, d: Math.hypot(p.x - x, p.z - z) };
  };
  const seen = stops(true), eyes = stops(false);
  assert.ok(seen.heavy && !eyes.heavy);
  assert.ok(seen.d > eyes.d * 1.3 && seen.d < 0.8, `${seen.d.toFixed(2)} m from behind, ${eyes.d.toFixed(2)} from your own eyes`);
  // The ground gone a metre ahead of where you run, wherever you are: as if along the edge of a roof.
  const edge = new World([], 0), ground = edge.groundAt.bind(edge);
  let p = null;
  edge.groundAt = (x, z, feet, up) => (p && Math.hypot(x - p.x, z - p.z) > 0.5 ? { ...ground(x, z, feet, up), y: feet - 3 } : ground(x, z, feet, up));
  p = new Player(edge, { x: 0, z: 14, yaw: 0 });
  Object.assign(p, { canFly: false, filmed: true, ownWay: true });
  for (let i = 0; i < 60; i++) p.update(DT, { ...NONE, moveY: 1 }, camera);
  assert.equal(p.heavy, false, 'before a drop no weight');
});
