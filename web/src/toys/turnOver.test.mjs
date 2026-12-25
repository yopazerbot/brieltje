import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Object3D } from 'three';
import { RopeTip } from './turnOver.ts';

const OFF = 1.7; // s: they let go
const ropes = (t) => 0.7 * Math.sin((2 * Math.PI * t) / 2.6);

/** Someone swings and lets go: how far the figure is tipped in each picture. */
function leave(dt) {
  const tip = new RopeTip(), root = new Object3D(), seen = [];
  for (let i = 0; i * dt < OFF + 1.5; i++) {
    const t = i * dt;
    root.rotation.set(0, 1, 0, 'YXZ'); // posed upright, as each picture begins
    tip.tip(root, t < OFF ? ropes(t) : null, dt);
    seen.push([t, root.rotation.x]);
  }
  return seen;
}

test('on a swing a figure hangs as its ropes do', () => {
  for (const [t, a] of leave(1 / 60)) if (t < OFF) assert.ok(Math.abs(a - ropes(t)) < 1e-9, `${a} at ${t}`);
});

test('letting go it swings on and comes upright in the air, not in one picture', () => {
  const seen = leave(1 / 60);
  let most = 0;
  for (let i = 2; i < seen.length; i++) most = Math.max(most, Math.abs(seen[i][1] - 2 * seen[i - 1][1] + seen[i - 2][1]) * 60);
  assert.ok(most < 1.5, `its turning changes by ${most.toFixed(2)} rad/s in a picture`);
  assert.ok(Math.abs(seen.find(([t]) => t > OFF + 0.7)[1]) < 0.02, 'upright');
  assert.equal(seen.at(-1)[1], 0);
});

test('it comes upright as fast at 30 pictures a second as at 120', () => {
  const at = (dt) => leave(dt).find(([t]) => t >= OFF + 0.2)[1];
  assert.ok(Math.abs(at(1 / 30) - at(1 / 120)) < 0.05, `${at(1 / 30)} against ${at(1 / 120)}`);
});
