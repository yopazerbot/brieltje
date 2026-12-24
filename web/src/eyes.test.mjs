import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

// As the bundler does: a module without its ending.
registerHooks({
  resolve(specifier, context, next) {
    if (/^\.\.?\//.test(specifier) && !/\.(m?js|ts|json)$/.test(specifier)) specifier += '.ts';
    return next(specifier, context);
  },
});
const { eyesFor, meanStops } = await import('./eyes.ts');

const WIDE = 24;
const HIGH = 14;
/** A view read back: `at(x, y)` gives a dot's brightness in stops, or null for the sky. */
const view = (at) => {
  const px = new Uint8Array(WIDE * HIGH * 4);
  for (let y = 0; y < HIGH; y++)
    for (let x = 0; x < WIDE; x++) {
      const s = at(x, y);
      const i = (y * WIDE + x) * 4;
      px[i] = s === null ? 0 : Math.round(((s + 11) / 19) * 255);
      px[i + 1] = s === null ? 0 : 255;
    }
  return px;
};

test('an ordinary view keeps the brightness it was tuned with', () => assert.equal(eyesFor(0), 1));

test('a dark view comes up and a bright one goes down, only part of the way and within limits', () => {
  assert.ok(eyesFor(-0.6) > 1.1 && eyesFor(-0.6) < 1.5);
  assert.ok(eyesFor(0.4) < 0.95 && eyesFor(0.4) > 0.8);
  assert.equal(eyesFor(-9), 1.4);
  assert.equal(eyesFor(9), 0.82);
});

test('at night the lamps hardly pull it about', () => {
  assert.ok(Math.abs(eyesFor(-9, 1) - 1) < 0.1);
  assert.ok(Math.abs(eyesFor(9, 1) - 1) < 0.05);
});

test('the sky does not count, and with nothing but sky there is nothing to go by', () => {
  assert.equal(meanStops(view(() => null)), null);
  const half = meanStops(view((x, y) => (y < HIGH / 2 ? null : -3)));
  assert.ok(Math.abs(half + 3) < 0.1, `${half}`);
});

test('what you look at weighs more than what stands at the edge', () => {
  // The same bright patch, 10 by 6 dots, in the middle and in a corner.
  const middle = meanStops(view((x, y) => (Math.abs(x - 11.5) < 5 && Math.abs(y - 6.5) < 3 ? -1 : -4)));
  const corner = meanStops(view((x, y) => (x < 10 && y < 6 ? -1 : -4)));
  assert.ok(middle > corner + 0.3, `${middle} ${corner}`);
});
