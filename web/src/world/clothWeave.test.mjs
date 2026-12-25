import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { FINE, FINE_LEAN, FINE_SIZE, finePixels } from '../net/figureFine.ts';
import { CLOTHS, WORN, weaveFrag } from './clothWeave.ts';

const layout = readFileSync(new URL('../../../tools/crowd_layout.py', import.meta.url), 'utf8');

test('a garment is as many metres wide here as where its picture is laid out, or its threads would be another size', () => {
  const layers = { jeans: +/^JEANS = (\d+)/m.exec(layout)[1] };
  for (const [, name, layer] of layout.matchAll(/"(\w+)": \((\d+), "\w+", _\w+\)/g)) layers[name] = +layer;
  const places = layout.slice(layout.indexOf('PLACES = {'), layout.indexOf('SKINS = {'));
  const found = [...places.matchAll(/^ {4}"(\w+)": \(([\d.]+),/gm)];
  assert.equal(found.length, 7);
  for (const [, name, metres] of found) assert.equal(WORN[layers[name]][0], +metres, name);
});

test('threads are finer than a millimetre, stitches than six', () => {
  const across = { twill: 48, plain: 32, knit: 8 };
  for (const [name, c] of Object.entries(CLOTHS)) {
    const mm = (c.wide * 1000) / across[c.threads];
    assert.ok(mm > 0.25 && mm < (c.threads === 'knit' ? 6 : 0.8), `${name}: ${mm} mm`);
  }
});

test('from afar a cloth keeps its colour: as much of it lies high as low', () => {
  const px = finePixels(), n = FINE_SIZE * FINE_SIZE;
  for (const name of ['twill', 'plain', 'knit', 'yarn']) {
    let sum = 0;
    for (let i = 0; i < n; i++) sum += px[(FINE[name] * n + i) * 4 + 3] / 255 / n;
    assert.ok(Math.abs(sum - 0.5) < 0.01, `${name}: ${sum}`);
  }
});

test('the shader knows every cloth and every picture', () => {
  const code = weaveFrag(FINE, FINE_LEAN);
  const count = Object.keys(CLOTHS).length;
  assert.equal(code.match(/vec4 WEAVE\[(\d+)\]/)[1], String(count));
  assert.equal(code.match(/ivec3 WEAVE_OF\[(\d+)\]/)[1], String(WORN.length));
  const used = [...code.match(/WEAVE_OF\[\d+\] = (.*);/)[1].matchAll(/ivec3\(([^)]*)\)/g)].map((m) => m[1].split(', ').map(Number));
  assert.equal(used.length, WORN.length);
  assert.ok(used.flat().every((k) => k >= -1 && k < count));
  assert.ok(!/NaN|undefined/.test(code));
});
