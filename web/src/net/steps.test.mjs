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
const { everyPicture, runSteps } = await import('./steps.ts');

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

test('with every picture: a step that throws costs the others nothing, and is tried again with the next', () => {
  const ran = [];
  const told = [];
  let broken = true;
  const run = everyPicture('round you', [
    ['the road', () => ran.push('road')],
    ['the cats', () => {
      if (broken) throw new Error('boom');
      ran.push('cats');
    }],
    ['the shadow', () => ran.push('shadow')],
  ], (what) => told.push(what));
  run();
  broken = false;
  run();
  assert.deepEqual(ran, ['road', 'shadow', 'road', 'cats', 'shadow']);
  assert.deepEqual(told, ['round you: the cats failed']);
});

test('ten minutes of pictures with two broken steps: each told once', (c) => {
  const raised = [];
  globalThis.reportError = (e) => raised.push(e.message);
  c.after(() => delete globalThis.reportError);
  let drawn = 0;
  const run = everyPicture('round you', [
    ['the dogs', () => undefined.legs],
    ['the smoke', () => { throw new Error(`puff ${drawn}`); }],
    ['the picture', () => drawn++],
  ]);
  for (let i = 0; i < 36000; i++) run();
  assert.equal(drawn, 36000);
  assert.deepEqual(raised.map((m) => m.split(':').slice(0, 2).join(':')), ['round you: the dogs failed', 'round you: the smoke failed']);
});
