import test from 'node:test';
import assert from 'node:assert/strict';
import { runSteps } from './steps.ts';

test('every step runs, in order, even after one throws', () => {
  const ran = [];
  const logged = [];
  const failed = runSteps('welcome', [
    ['a', () => ran.push('a')],
    ['b', () => {
      throw new Error('boom');
    }],
    ['c', () => ran.push('c')],
  ], (...args) => logged.push(args));
  assert.deepEqual(ran, ['a', 'c']);
  assert.deepEqual(failed, ['b']);
  assert.equal(logged.length, 1);
  assert.equal(logged[0][0], 'welcome: b failed');
  assert.equal(logged[0][1].message, 'boom');
});

test('no failures: nothing logged', () => {
  const logged = [];
  assert.deepEqual(runSteps('x', [['a', () => {}]], (...a) => logged.push(a)), []);
  assert.equal(logged.length, 0);
});
