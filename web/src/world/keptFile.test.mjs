// A model that couldn't be fetched is asked for again (world/keptFile.ts), a while later and once for everyone.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { test } from 'node:test';

registerHooks({
  resolve: (s, ctx, next) => next(/^\.\.?\//.test(s) && !/\.\w+$/.test(s) ? `${s}.ts` : s, ctx),
  load: (url, ctx, next) => {
    if (!/\.(ts|json)$/.test(url)) return next(url, ctx);
    const text = readFileSync(new URL(url), 'utf8');
    return { format: 'module', shortCircuit: true, source: url.endsWith('.ts') ? stripTypeScriptTypes(text, { mode: 'transform' }).replaceAll('import.meta.env', '({ DEV: true })') : `export default ${text}` };
  },
});
const nothing = () => new Proxy(function () {}, {
  get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'then' ? undefined : k === 'width' || k === 'height' ? 1 : nothing()), set: () => true, apply: nothing, construct: nothing,
});
Object.assign(globalThis, { window: globalThis, document: nothing(), location: { search: '', pathname: '/', href: 'http://game/' }, addEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }), localStorage: { getItem: () => null, setItem() {} } });
const { keptFile, TRY_AGAIN, twice } = await import('./keptFile.ts');
const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
const { Sinterklaas } = await import('./sinterklaas.ts');
const { SintMaarten } = await import('./sintmaarten.ts');

/** A clock of our own: performance.now() and setTimeout. */
function clock(t) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let at = 1000;
  t.mock.method(performance, 'now', () => at);
  return async (ms) => {
    at += ms;
    t.mock.timers.tick(ms);
    for (let i = 0; i < 8; i++) await Promise.resolve();
  };
}
/** A file that fails `n` times first. */
function failing(n) {
  const f = keptFile(async () => {
    if (++f.asked <= n) throw new Error('no connection');
    return { model: f.asked };
  });
  return Object.assign(f, { asked: 0 });
}

test('fetched once, for however many ask', async (t) => {
  const go = clock(t);
  const f = failing(0);
  const [a, b, c] = await Promise.all([f.now(), f.when(), f.now()]);
  await go(TRY_AGAIN * 3);
  assert.ok(a === b && b === c && (await f.now()) === a);
  assert.equal(f.asked, 1);
});

test('after a failure, no new try at once, and one try for everyone after the wait', async (t) => {
  const go = clock(t);
  const f = failing(1);
  await assert.rejects(f.now());
  for (let frame = 0; frame < 20; frame++) await assert.rejects(f.now());
  assert.equal(f.asked, 1);
  await go(TRY_AGAIN);
  const [a, b] = await Promise.all([f.now(), f.now()]);
  assert.ok(a === b);
  assert.equal(f.asked, 2);
});

test('who waits for it gets it when it comes, without asking again', async (t) => {
  const go = clock(t);
  const f = failing(2);
  const got = [];
  void f.when().then((m) => got.push(m));
  void f.when().then((m) => got.push(m));
  await go(0);
  for (const [tries, there] of [[2, 0], [3, 2]]) {
    await go(TRY_AGAIN - 1000);
    assert.equal(f.asked, tries - 1);
    await go(1000);
    assert.deepEqual([f.asked, got.length], [tries, there]);
  }
  assert.ok(got[0] === got[1]);
});

for (const [name, make] of [['Sinterklaas', () => new Sinterklaas({}, () => 0)], ['Sint-Maarten', () => new SintMaarten({}, () => 0)]]) {
  test(`${name}, asked for each frame, waits after a failure`, async (t) => {
    const go = clock(t);
    const asked = [];
    t.mock.method(GLTFLoader.prototype, 'loadAsync', async (url) => { asked.push(url); throw new Error('no connection'); });
    const his = () => asked.filter((u) => !u.endsWith('horse.glb')).length; // (the horse is the herd's too)
    const s = make();
    for (let frame = 0; frame < 50; frame++) { s.setActive(true, false); await go(16); }
    assert.equal(his(), 1);
    for (let second = 0; second < 40; second++) { s.setActive(true, false); await go(1000); }
    assert.equal(his(), 2);
  });
}

test('what is built one time at the start is asked for once more, and no more than that', async () => {
  let asked = 0;
  assert.equal(await twice(async () => (++asked < 2 ? Promise.reject(new Error('lost')) : 'the model'), 1), 'the model');
  assert.equal(asked, 2);
  asked = 0;
  await assert.rejects(twice(async () => { throw new Error(`lost ${++asked}`); }, 1), /lost 2/);
  asked = 0;
  assert.equal(await twice(async () => ++asked, 1), 1);
});
