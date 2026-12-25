// The small lamps a home's window mirrors one by one (homePanes.ts).
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';

registerHooks({
  resolve(specifier, context, next) {
    if (/^\.\.?\//.test(specifier) && !/\.(m?js|ts|json)$/.test(specifier)) specifier += '.ts';
    return next(specifier, context);
  },
});
const { shining } = await import('./homePanes.ts');

test('each room has its own small lamps, in its own axes', () => {
  // A home turned a quarter: along its front lies -z, into it lies -x; its corner 5 from the middle.
  const head = { corner: [5, 5], u: [0, -1], d: [-1, 0], rooms: ['a', 'b', 'c'], shine: [[2, 1, 2.6, 4, -0.03], [0, 4, 1.9, 3, 0.034], [2, 0, 2.6, 4, -0.03]] };
  const { lamps, of } = shining(head);
  assert.deepEqual(of.map((v) => [v.x, v.y]), [[0, 1], [0, 0], [1, 3]]);
  assert.deepEqual(lamps[0].toArray().map((v) => Math.round(v * 1000) / 1000), [2, 1.9, 1, 0.034]);
  assert.deepEqual(lamps.slice(1).map((l) => Math.round(l.z)), [4, 5]);
});

test('a file from before the lamps were in it mirrors as it did', () => {
  assert.deepEqual(shining({ corner: [0, 0], u: [1, 0], d: [0, 1], rooms: ['a'] }).lamps, []);
});
