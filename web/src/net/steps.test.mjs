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
const { runSteps } = await import('./steps.ts');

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

test('left to itself it tells of a step that throws (src/tellFault.ts): once a visit, however often the steps run', (c) => {
  const raised = [];
  globalThis.reportError = (e) => raised.push(e.message);
  c.after(() => delete globalThis.reportError);
  for (let i = 0; i < 5; i++) runSteps('welcome', [['cats', () => { throw new TypeError('no'); }]]);
  assert.deepEqual(raised, ['welcome: cats failed: TypeError: no']);
});
