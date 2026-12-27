// tools/dev/pose_compare.mjs holds two versions of the figures' pose (swat.ts) against each other, to the last digit, before
// anything in there is moved about. Here only whether it still works: the same text twice is identical, and one line that
// comes a line too early is found. (The whole of it, against the live version: node tools/dev/pose_compare.mjs, some 25 s.)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { compare, order, scenes, STATES, told, version } from '../../../tools/dev/pose_compare.mjs';

const text = fs.readFileSync(new URL('./swat.ts', import.meta.url), 'utf8');
const walks = scenes().filter((s) => s.name.startsWith('walk'));
const zero = scenes().filter((s) => s.name.startsWith('zero step'));

test('every state comes after every other one, each change once', () => {
  const n = Object.keys(STATES).length, row = order(n), seen = new Set(row.map((a, i) => `${a} ${row[(i + 1) % row.length]}`));
  assert.equal(row.length, n * n);
  assert.equal(seen.size, n * n);
  const played = new Set(walks.flatMap((s) => s.plan.slice(1).map((b, i) => `${s.plan[i]}, ${b}`)));
  assert.ok(played.size >= n * n - 1, `${played.size} of the ${n * n} changes are in the walks`);
});

test('the figures of one and the same swat.ts are identical, and a line that comes too early is found', async () => {
  const mine = await version(text), twin = await version(text);
  for (const scene of [walks[0], walks[1]]) {
    const r = compare(mine, twin, scene);
    assert.ok(r.frames > 500, `${scene.name} is ${r.frames} frames`);
    assert.equal(r.first, null, `${scene.name}: ${told(r)}`);
    assert.deepEqual(r.lost, [null, null], 'every bone has a place');
  }
  // `right` from the way ahead of a picture ago: a slip that no single pose shows.
  const swapped = text.replace(/^( +fwd\.set\(0, 0, 1\)\.applyQuaternion\(legsQ\).*\n)( +right\.crossVectors\(fwd, UP\)\.normalize\(\);\n)/m, '$2$1');
  assert.notEqual(swapped, text, 'the two lines are still there one after the other (else: choose two others)');
  const r = compare(mine, await version(swapped), walks[0]);
  assert.ok(r.first, 'the swapped line is found');
});

test('pictures without a time step in the middle of any state: every bone keeps a place', async () => {
  const mine = await version(text);
  assert.ok(new Set(zero.flatMap((s) => s.plan)).size > 28, 'nearly every state is in it');
  for (const scene of zero) assert.deepEqual(compare(mine, mine, scene).lost, [null, null], scene.name);
});
