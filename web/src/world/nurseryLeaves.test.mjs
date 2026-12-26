import assert from 'node:assert/strict';
import test from 'node:test';
import { inLeaf } from './nurseryLeaves.ts';

/** A whip of 2.4 m: a stem and three shoots, as thin triangles. */
const whip = () => {
  const tris = [[[0, 0, 0], [0.02, 0, 0], [0, 2.4, 0]]];
  for (const y of [1.1, 1.5, 1.9]) tris.push([[0, y, 0], [0.01, y, 0], [0.3, y + 0.3, 0.1]]);
  const position = new Float32Array(tris.flat(2));
  return { position, color: new Float32Array(position.length).fill(0.1), thin: new Float32Array(position.length / 3).fill(1), index: Uint32Array.from({ length: position.length / 3 }, (_, i) => i) };
};

test('a bare whip gets green leaves along its shoots, none at its foot', () => {
  const bare = whip();
  for (const level of [0, 1, 2]) {
    const s = inLeaf('Whip1', level, bare);
    const from = bare.position.length / 3;
    const n = s.position.length / 3;
    assert.ok(n > from + 40, `level ${level}: ${n - from} corners`);
    assert.equal(s.color.length, s.position.length);
    assert.equal(s.thin.length, n);
    assert.ok(Math.max(...s.index) < n);
    for (let i = from; i < n; i++) {
      assert.ok(s.position[i * 3 + 1] > 0.55, 'a leaf near the foot');
      assert.ok(s.color[i * 3 + 1] > s.color[i * 3] && s.color[i * 3] > s.color[i * 3 + 2], 'not green');
      assert.equal(s.thin[i], 0);
    }
    assert.deepEqual([...s.position.slice(0, from * 3)], [...bare.position]);
  }
});

test('fewer leaves on the levels further off, and the same ones every time', () => {
  const n = [0, 1, 2].map((l) => inLeaf('Dogwood', l, whip()).index.length);
  assert.ok(n[0] > 2 * n[1] && n[1] > 2 * n[2]);
  assert.deepEqual([...inLeaf('Rose', 1, whip()).position], [...inLeaf('Rose', 1, whip()).position]);
});

test('beech turns green, its bark stays; evergreens stay as they are', () => {
  const s = whip();
  s.color.set([0.24, 0.12, 0.04], 0); // a dry leaf
  s.color.set([0.09, 0.08, 0.07], 3); // bark
  const green = inLeaf('Hedge', 0, s);
  assert.ok(green.color[1] > green.color[0]);
  assert.deepEqual([...green.color.slice(3, 6)], [...s.color.slice(3, 6)]);
  const box = whip();
  assert.equal(inLeaf('BoxBall', 0, box), box);
});
