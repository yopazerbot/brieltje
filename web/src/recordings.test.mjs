import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks } from 'node:module';

// As the bundler does: a module without its ending, and json as a module.
registerHooks({
  resolve(specifier, context, next) {
    if (/^\.\.?\//.test(specifier) && !/\.(m?js|ts|json)$/.test(specifier)) specifier += '.ts';
    return next(specifier, context);
  },
  load(url, context, next) {
    if (!url.endsWith('.json')) return next(url, context);
    return { format: 'module', source: `export default ${fs.readFileSync(new URL(url), 'utf8')}`, shortCircuit: true };
  },
});
const { another, mix, shiftOf } = await import('./recordings.ts');
const table = JSON.parse(fs.readFileSync(new URL('./data/recordings.json', import.meta.url)));

test('a decoder\'s silence in front is found from the first loud sample', () => {
  const rate = 1000;
  const data = new Float32Array(2000);
  data[125] = 0.5; // the table says 0.1 s: 25 ms late
  assert.ok(Math.abs(shiftOf(data, rate, 0.1) - 0.025) < 1e-6);
  assert.equal(shiftOf(new Float32Array(2000), rate, 0.1), 0); // nothing loud there: nothing moved
});

test('never the same take twice running, and all of them come by', () => {
  const seen = new Set();
  let before = -1;
  for (let i = 0; i < 200; i++) {
    const k = another('test', 3);
    assert.ok(k >= 0 && k < 3 && k !== before);
    seen.add((before = k));
  }
  assert.equal(seen.size, 3);
});

test('close by mostly the close takes, far off only the distant ones', () => {
  assert.ok(mix(0).near === 1 && mix(0).far < 0.5);
  assert.ok(mix(45).near < 1e-9 && mix(300).far === 1);
  assert.ok(mix(10).near > mix(30).near && mix(10).far < mix(30).far);
});

test('the table: every gun and floor has its takes, none over another, and the files stay small', () => {
  for (const g of ['pistol', 'rifle', 'shotgun', 'sniper']) for (const k of ['near', 'far']) assert.equal(table.shots.takes[`${g} ${k}`].length, 2);
  for (const f of ['earth', 'stone']) assert.equal(table.steps.takes[f].length, 6);
  for (const bank of ['steps', 'shots']) {
    const all = Object.values(table[bank].takes).flat().sort((a, b) => a[0] - b[0]);
    for (let i = 1; i < all.length; i++) assert.ok(all[i][0] >= all[i - 1][0] + all[i - 1][1]);
    assert.ok(fs.statSync(new URL(`./sounds/${bank}.mp3`, import.meta.url)).size < 260 * 1024);
  }
});
