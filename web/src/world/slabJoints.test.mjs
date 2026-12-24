import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

// The joints between a concrete lane's slabs, from its outline alone (world/slabJoints.ts).
const { slabJoints } = await import('./slabJoints.ts');
const long = ([a, b]) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const mid = ([a, b]) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];

test('a straight lane gets a joint every five metres, square across it, whichever way its outline runs', () => {
  const lane = [[0, 0], [60, 0], [60, 4], [0, 4]];
  for (const ring of [lane, [...lane].reverse()]) {
    const joints = slabJoints(ring);
    assert.ok(joints.length >= 11 && joints.length <= 12, `${joints.length} joints in 60 m`);
    for (const j of joints) assert.ok(Math.abs(long(j) - 4) < 1e-6 && Math.abs(j[0][0] - j[1][0]) < 1e-6);
  }
});

test('none across a wide junction or in a sliver', () => {
  assert.equal(slabJoints([[0, 0], [20, 0], [20, 15], [0, 15]]).length, 0);
  assert.equal(slabJoints([[0, 0], [50, 0], [50, 1.2], [0, 1.2]]).length, 0);
});

test('the lanes in the data: joints inside them, none closer than five metres', () => {
  const { fills } = JSON.parse(fs.readFileSync(new URL('../data/roadDetail.json', import.meta.url), 'utf8'));
  let lanes = 0;
  for (const f of fills.filter((g) => g.m === 'road')) {
    const ring = Array.from({ length: f.r[0].length / 2 }, (_, i) => [f.r[0][2 * i], f.r[0][2 * i + 1]]);
    const joints = slabJoints(ring);
    if (joints.length > 5) lanes++;
    joints.forEach((j, i) => {
      assert.ok(long(j) >= 2.2 && long(j) <= 9);
      for (const k of joints.slice(i + 1)) assert.ok(Math.hypot(mid(j)[0] - mid(k)[0], mid(j)[1] - mid(k)[1]) > 4.99);
    });
  }
  assert.ok(lanes >= 2, `${lanes} lanes with joints`);
});
