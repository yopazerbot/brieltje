// The gutters: their stones lie in whole rows along the kerb, lean to it, and are told from everything else by their texture
// coordinate, which the ground's shader reads (world/groundShade.ts). Run: node --test src/world/gutter.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { AT_KERB, gutterRows, gutterUv, leanGutters, ROW, START } from './gutter.ts';

const read = (file) => readFileSync(new URL(file, import.meta.url), 'utf8');
const TILE = JSON.parse(read('../../public/textures/sizes.json')).street_pavers;

test('the shift is a whole number of pictures, and the shader looks for it where nothing else comes', () => {
  const whole = (v) => assert.ok(Math.abs(v - Math.round(v)) < 1e-9, String(v)) ?? Math.round(v);
  const pictures = whole(START / TILE);
  const inPicture = whole(TILE / ROW);
  const shader = read('./groundShade.ts').match(/vMapUv\.y > (\d+)\.0\) gsGutter = .*vMapUv\.y - (\d+)\.0\) \* (\d+)\.0/);
  assert.ok(shader, 'the shader reads the gutter from its texture coordinate');
  const [from, start, rows] = shader.slice(1).map(Number);
  assert.equal(start, pictures);
  assert.equal(rows, inPicture);
  assert.ok(from < start - 1);
  // The pavements' own second coordinate is the metres along their street.
  for (const { s0, p } of JSON.parse(read('../data/roadDetail.json')).runs) {
    let s = s0;
    for (let i = 2; i < p.length; i += 2) s += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]);
    assert.ok(s / TILE < from * 0.8, `a street of ${s.toFixed(0)} m`);
  }
});

test('whole rows, the last one always at the kerb', () => {
  for (const [w, n] of [[0.3, 3], [0.32, 3], [0.45, 4], [0.1, 2]]) {
    assert.equal(gutterRows(w), n);
    const [, v0] = gutterUv(12, 0, n);
    const [, v1] = gutterUv(12, 1, n);
    assert.ok(Math.abs((v1 - v0) / ROW - n) < 1e-9);
    assert.ok(Math.abs((v1 - START) / ROW - AT_KERB) < 1e-9);
  }
  assert.ok(gutterUv(0, 1, 4, true)[1] < 1, 'a row of stones beside a road without a kerb is no gutter');
});

test('it leans to the kerb on both sides of a street, and the pavement beside it does not', () => {
  // A quad 2 m along x and 0.3 m across z, the kerb at +z or at -z; and one with the pavement's plain coordinates.
  for (const side of [1, -1]) {
    const pos = [0, 0, 0, 2, 0, 0, 2, 0, 0.3 * side, 0, 0, 0.3 * side, 0, 0, 1, 2, 0, 1, 2, 0, 2];
    const at = (s, to) => gutterUv(s, to, 3);
    const uv = [...at(0, 0), ...at(2, 0), ...at(2, 1), ...at(0, 1), 1, 0, 1, 2, 2, 2];
    const n = {};
    leanGutters(pos, uv, [0, 1, 2, 0, 2, 3, 4, 5, 6], (i, x, y, z) => { n[i] = [x, y, z]; });
    for (const i of [0, 1, 2, 3]) {
      assert.ok(Math.abs(n[i][0]) < 1e-6 && n[i][2] * side > 0.03 && n[i][2] * side < 0.1 && n[i][1] > 0.99, String(n[i]));
      assert.ok(Math.abs(Math.hypot(...n[i]) - 1) < 1e-9);
    }
    assert.ok(n[2][2] * side > n[1][2] * side, 'more at the kerb');
    assert.ok(!n[4] && !n[5] && !n[6]);
  }
});
