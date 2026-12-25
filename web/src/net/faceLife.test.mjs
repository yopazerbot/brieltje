import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import * as THREE from 'three';
import { addLife, blinkAt, breathAt, live, waysOf } from './faceLife.ts';

test('a blink shuts within a tenth of a second and is over after three', () => {
  assert.equal(blinkAt(0), 0);
  assert.equal(blinkAt(0.09), 1);
  assert.ok(blinkAt(0.05) > blinkAt(0.24), 'it opens slower than it shuts');
  for (const t of [-1, 0.31, 9]) assert.equal(blinkAt(t), 0);
});

test('a breath ends where the next one begins', () => {
  assert.equal(breathAt(0), 0);
  assert.equal(breathAt(1), 0);
  assert.equal(breathAt(0.41), 1);
});

test('who only stands there blinks, breathes and looks about, no further than a face goes', (t) => {
  let ms = 0;
  t.mock.method(performance, 'now', () => ms);
  const m = {}, { uHow: { value: how }, uGaze: { value: gaze } } = live(m);
  let blinks = 0, was = 0, [least, most] = [1, 0], aside = 0;
  for (; ms < 120_000; ms += 1000 / 60) {
    m.onBeforeRender();
    if (how.x > 0.5 && was <= 0.5) blinks++;
    was = how.x;
    [least, most] = [Math.min(least, gaze.w), Math.max(most, gaze.w)];
    aside = Math.max(aside, Math.abs(gaze.x));
    for (const x of [...how, gaze.z, gaze.w]) assert.ok(x >= 0 && x <= 1, `${x}`);
    assert.ok(Math.abs(gaze.x) < 0.5 && gaze.y > -0.36 && gaze.y < 0.26, 'as far as eyes go in a head');
  }
  assert.ok(blinks > 14 && blinks < 90, `${blinks} blinks in two minutes`);
  assert.ok(least < 0.05 && most > 0.95, 'whole breaths');
  assert.ok(aside > 0.1, 'it looked away once at least');
  ms += 3_600_000; // the page was away for an hour: it goes on, no leap
  m.onBeforeRender();
  assert.ok([...how, ...gaze].every((x) => Number.isFinite(x) && Math.abs(x) <= 1));
});

const bytes = (rows) => new THREE.BufferAttribute(new Uint8Array(rows.flat()), 4, true);
const bones = ['Hips', 'Torso', 'UpperArmL', 'UpperLegL', 'Head'];
const figure = (at, bone) => ({
  attributes: {
    position: new THREE.BufferAttribute(new Float32Array(at.flat()), 3),
    skinIndex: new THREE.BufferAttribute(new Uint8Array(bone.flatMap((b) => [bones.indexOf(b), 0, 0, 0])), 4),
    skinWeight: new THREE.BufferAttribute(new Float32Array(bone.flatMap(() => [1, 0, 0, 0])), 4),
    cLimb: bytes(at.map(() => [9, 9, 9, 9])),
    cJoint: bytes(at.map(() => [7, 7, 7, 0])),
  },
});
const row = (a, i) => [...a.array.subarray(i * 4, i * 4 + 4)];

test('the numbers of a face come to its own points, and the others keep their folds', () => {
  for (const Numbers of [Uint16Array, Uint32Array]) { // four bytes a number in a file of over 65,535 points
    const geo = figure([[0, 1, 0], [0, 1.6, 0.1], [0, 1.7, 0.1], [0, 1.65, 0.1]], ['Hips', 'Head', 'Head', 'Head']);
    const file = new Uint8Array([...new Uint8Array(new Numbers([3, 1]).buffer), 2, 10, 20, 30, 40, 50, 60, 4, 11, 21, 31, 41, 51, 61]);
    addLife(geo, waysOf(file.buffer, 2), [], bones, (b) => bones.indexOf(b));
    const { cLimb, cJoint } = geo.attributes;
    assert.deepEqual([row(cLimb, 3), row(cJoint, 3)], [[10, 20, 30, 40], [50, 60, 0, 2]]);
    assert.deepEqual([row(cLimb, 1), row(cJoint, 1)], [[11, 21, 31, 41], [51, 61, 0, 4]]);
    for (const i of [0, 2]) assert.deepEqual([row(cLimb, i), row(cJoint, i)], [[9, 9, 9, 9], [7, 7, 7, 0]]);
  }
});

test('whoever makes figures from a file takes their faces out of it first', () => {
  const src = new URL('../', import.meta.url);
  const makers = readdirSync(src, { recursive: true }).filter((f) => f.endsWith('.ts')).map((f) => [f, readFileSync(new URL(f.replaceAll('\\', '/'), src), 'utf8')]).filter(([, text]) => text.includes('crowdGeometry('));
  assert.ok(makers.length >= 5, 'the villagers, the zombies, the players, the police and Santa');
  for (const [f, text] of makers) assert.match(text, /\.loadAsync\([^)]*\)\.then\(withHair\)/, f);
});

test('a breath takes the chest out and the shoulders up, and leaves the legs alone', () => {
  const joints = Array.from({ length: 14 }, () => [0, 0, 0]);
  [joints[0], joints[12], joints[13]] = [[0.18, 1.4, 0], [0.16, 1.3, 0], [0, 1.05, 0]];
  const geo = figure([[0, 1.25, 0.12], [0.3, 1.2, 0], [0.1, 0.5, 0.08], [0, 1.25, -0.12]], ['Torso', 'UpperArmL', 'UpperLegL', 'Torso']);
  addLife(geo, undefined, joints, bones, (b) => bones.indexOf(b));
  const [chest, arm, leg, back] = [0, 1, 2, 3].map((i) => { const w = geo.attributes.cJoint.getW(i) * 255; return w < 16 ? [0, 0] : [Math.floor(w / 16 + 1e-6) - 1, Math.round(w) % 16]; });
  assert.ok(chest[0] > 10 && chest[1] > 4, `chest ${chest}`);
  assert.deepEqual([arm[0], arm[1]], [0, 15], 'an arm goes up with its shoulder');
  assert.deepEqual(leg, [0, 0]);
  assert.ok(back[0] === 0 && back[1] > 4, `back ${back}`);
});
