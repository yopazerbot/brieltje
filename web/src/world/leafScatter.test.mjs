import test from 'node:test';
import assert from 'node:assert/strict';

// Leaves over the hand-made houses' ivy, hedges and shrubs (world/leafScatter.ts).
const { scatter } = await import('./leafScatter.ts');

/** An upright face 4 m wide and 2.5 m high at z = 0, looking to +z, in squares of half a metre; and strips 10 cm deep at its sides. */
function wall() {
  const xyz = [];
  const index = [];
  const quad = (...p) => {
    const at = xyz.length / 3;
    xyz.push(...p.flat());
    index.push(at, at + 1, at + 2, at, at + 2, at + 3);
  };
  for (let x = 0; x < 4; x += 0.5) for (let y = 0; y < 2.5; y += 0.5) quad([x, y, 0], [x + 0.5, y, 0], [x + 0.5, y + 0.5, 0], [x, y + 0.5, 0]);
  quad([4, 0, 0], [4, 0, -0.1], [4, 2.5, -0.1], [4, 2.5, 0]);
  quad([0, 0, 0], [0, 0, -0.1], [4, 0, -0.1], [4, 0, 0]); // its underside
  return [xyz, index];
}
const spots = (s) => Array.from({ length: s.length / 6 }, (_, i) => s.slice(i * 6, i * 6 + 6));

test('the leaves cover the face evenly, none on top of another', () => {
  const [xyz, index] = wall();
  const all = spots(scatter(xyz, index, 0.2));
  const face = all.filter((p) => p[5] > 0.9);
  assert.ok(face.length > 130 && face.length < 260, `${face.length} spots on 10 m2`);
  for (const p of all) for (const q of all) if (p !== q) assert.ok(Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) > 0.199);
  for (let x = 0.25; x < 4; x += 0.5) {
    for (let y = 0.25; y < 2.5; y += 0.5) assert.ok(face.some((p) => Math.hypot(p[0] - x, p[1] - y) < 0.3), `bare at ${x}, ${y}`);
  }
});

test('a thin side gets few, an underside none', () => {
  const [xyz, index] = wall();
  const all = spots(scatter(xyz, index, 0.2));
  assert.ok(all.filter((p) => p[3] > 0.9).length < 14);
  assert.equal(all.filter((p) => p[4] < -0.9).length, 0);
});

test('the same surface gives the same leaves', () => {
  const [xyz, index] = wall();
  assert.deepEqual(scatter(xyz, index, 0.2), scatter(xyz, index, 0.2));
});
