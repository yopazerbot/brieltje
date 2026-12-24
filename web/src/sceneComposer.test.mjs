import test from 'node:test';
import assert from 'node:assert/strict';
import { SceneComposer } from './sceneComposer.ts';

const renderer = { getPixelRatio: () => 1, getRenderTarget: () => null, setRenderTarget: () => {} };
/** A pass that notes what it reads and draws into. */
const pass = (seen, needsSwap = true) => ({ enabled: true, needsSwap, setSize() {}, render: (_r, write, read) => seen.push([read, write]) });

test('every frame starts in the scene\'s target, and no pass after it draws into it', () => {
  for (const passes of [1, 2, 3, 4]) {
    const c = new SceneComposer(renderer, 8, 6);
    const seen = [];
    c.addPass(pass(seen, false)); // the scene's: it draws into what the others read
    for (let i = 0; i < passes; i++) c.addPass(pass(seen));
    for (let frame = 0; frame < 3; frame++) {
      seen.length = 0;
      c.render(0.016);
      assert.equal(seen[0][0], c.scene, 'the scene is drawn into its own target');
      assert.equal(seen[1][0], c.scene, 'and read from there');
      for (const [read, write] of seen) {
        assert.notEqual(write, c.scene);
        assert.notEqual(read, write);
      }
      for (let i = 2; i < seen.length; i++) assert.equal(seen[i][0], seen[i - 1][1], 'each pass reads what the one before it drew');
    }
  }
});

test('the samples: only the scene has them, made again when they change, and its size follows', () => {
  const c = new SceneComposer(renderer, 8, 6);
  let made = 0;
  c.scene.addEventListener('dispose', () => made++);
  c.samples = 4;
  c.samples = 4;
  assert.equal(made, 1);
  assert.deepEqual([c.scene.samples, c.renderTarget1.samples, c.renderTarget2.samples], [4, 0, 0]);
  c.setPixelRatio(0.5);
  c.setSize(200, 100);
  for (const t of [c.scene, c.renderTarget1, c.renderTarget2]) assert.deepEqual([t.width, t.height], [100, 50]);
  assert.ok(c.scene.depthTexture && !c.renderTarget1.depthTexture && !c.renderTarget2.depthTexture);
});
