// The fair-weather clouds (src/world/clouds.ts): how often a tile of their map is painted, and in what size, for each preset.
import test from 'node:test';
import assert from 'node:assert/strict';
import '../../../tools/dev/pose_compare.mjs'; // the game's modules in node

const THREE = await import('three');
const { Clouds } = await import('./clouds.ts');

/** The clouds past their noise, with a chip that only counts; `run` runs so many frames on a preset. */
function clouds() {
  let drawn = 0;
  const fake = { autoClear: true, getRenderTarget: () => null, setRenderTarget() {}, render: () => drawn++ };
  const c = new Clouds(fake), shown = [];
  c.making = null;
  const sky = { noFair: () => shown.push(null), setFair: (a, b, k) => shown.push([a.image.width, k]) };
  const light = { sun: new THREE.Color(), sky: new THREE.Color(), dir: new THREE.Vector3(0, 1, 0) };
  return {
    shown,
    run(care, frames, amount = 1) {
      const from = drawn;
      shown.length = 0;
      for (let i = 0; i < frames; i++) c.update(1 / 60, sky, care, amount, light);
      return drawn - from;
    },
  };
}

test('Low: two maps at once, then a tile every fourth frame, and no jump from one map to the next', () => {
  const c = clouds();
  assert.equal(c.run('low', 128), 128, 'the first two maps, a tile a frame');
  assert.equal(c.run('low', 400), 100);
  for (let i = 1; i < c.shown.length; i++) {
    const step = c.shown[i][1] - c.shown[i - 1][1];
    assert.ok(Math.abs(step - 1 / 256) < 1e-6 || Math.abs(step + 255 / 256) < 1e-6, `frame ${i}: from ${c.shown[i - 1][1]} to ${c.shown[i][1]}`);
  }
});

test("down to Low from Medium: Medium's maps stay in the sky", () => {
  const c = clouds();
  c.run('medium', 200);
  assert.equal(c.run('low', 40), 10);
  assert.ok(c.shown.every((s) => s?.[0] === 1024), 'never an empty sky in between');
});

test('nothing is painted under a grey sky', () => {
  const c = clouds();
  c.run('low', 200);
  assert.equal(c.run('low', 50, 0), 0);
  assert.ok(c.shown.every((s) => s === null));
});
