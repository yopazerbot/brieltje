// Smoke from the village's chimneys (world/stoves.ts). Run: node --test src/world/stoves.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { burning, modelChimneys, stoveOf, stovesLit } from './stoves.ts';

const tops = [];
for (let x = 0; x < 600; x += 12) for (let z = 0; z < 600; z += 15) tops.push(x + 0.3, 8, z + 0.7);

test('none in summer, a few on a winter day, most in the evening', () => {
  assert.equal(stovesLit(0, 0, 0, 0), 0);
  assert.equal(stovesLit(0, 0, 1, 1), 0);
  assert.ok(stovesLit(1, 0, 0, 0) > 0.3 && stovesLit(1, 0, 0, 0) < 0.5);
  assert.equal(stovesLit(1, 0, 1, 0), 1);
  assert.ok(stovesLit(0, 1, 0, 0) > 0.3, 'snow is cold in any month');
});

test('about one chimney in three burns at the most, and those of the day burn in the evening too', () => {
  const lit = (l) => tops.filter((_, i) => i % 3 === 0 && stoveOf(tops[i], tops[i + 2]) < 0.36 * l).length / (tops.length / 3);
  assert.ok(lit(1) > 0.3 && lit(1) < 0.42, String(lit(1)));
  assert.ok(lit(0.4) > 0.09 && lit(0.4) < 0.2, String(lit(0.4)));
});

test('the nearest ones, never more than the draw holds', () => {
  const { at, far } = burning(tops, 300, 300, 1);
  assert.equal(at.length, 24);
  for (const c of at) assert.ok(Math.hypot(tops[3 * c] - 300, tops[3 * c + 2] - 300) <= far);
  assert.equal(burning(tops, 300, 300, 0).at.length, 0);
  assert.equal(burning(tops, 5000, 300, 1).at.length, 0);
});

test('a hand-made house: the chimney over its roof, and none where nothing stands over it', () => {
  const part = (name, x, y, z, w, h, d) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d));
    m.name = name;
    m.position.set(x, y + h / 2, z);
    return m;
  };
  const house = (...parts) => {
    const g = new THREE.Group();
    g.userData.landmark = 'vh_test';
    g.position.set(100, 10, 50);
    g.add(...parts);
    return g;
  };
  const found = [];
  modelChimneys([house(part('vh_brick', 0, 0, 0, 8, 5, 9), part('vh_roof', 0, 5, 0, 8, 3, 9), part('vh_stone', 2, 7, 1, 0.6, 2, 0.6))], found);
  assert.deepEqual(found.map((v) => Math.round(v * 100) / 100), [102, 19, 51]);
  modelChimneys([house(part('vh_brick', 0, 0, 0, 8, 5, 9), part('vh_roof', 0, 5, 0, 8, 3, 9))], found);
  assert.equal(found.length, 3);
});
