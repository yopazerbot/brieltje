// Posts and trunks beside the line from the camera to you (src/world/collision.ts narrowBeside): what cuts a picture in two.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';

function load(file, deps, names) {
  const src = readFileSync(new URL(file, import.meta.url), 'utf8').replace(/^import[^;]*;\s*$/gm, '').replace(/^export (?=(class|function|const|interface|type) )/gm, '');
  return new Function(...Object.keys(deps), `${stripTypeScriptTypes(src, { mode: 'transform' })}\nreturn { ${names.join(', ')} };`)(...Object.values(deps));
}
const { RoofField, climb } = load('./roofField.ts', {}, ['RoofField', 'climb']);
const { World } = load('./collision.ts', { terrain: { height: () => 0 }, RoofField, climb }, ['World']);
const block = (x, z, w, d, y1, y0 = 0) => ({ m: 'steel', y0, y1, p: [[[x - w / 2, z - d / 2], [x + w / 2, z - d / 2], [x + w / 2, z + d / 2], [x - w / 2, z + d / 2]]] });
const body = { x: 0, y: 0.5, z: 0 }, camera = { x: 0, y: 1.8, z: 3 };
const beside = (...blocks) => new World(blocks, 0).narrowBeside(body, camera, 0.55);

test('a post close beside the line counts, one further off, behind you or behind the camera not', () => {
  assert.equal(beside(block(0.4, 1.5, 0.1, 0.1, 3)), true);
  assert.equal(beside(block(-0.5, 2.6, 0.1, 0.1, 3)), true);
  assert.equal(beside(block(0.8, 1.5, 0.1, 0.1, 3)), false);
  assert.equal(beside(block(0.1, -0.6, 0.1, 0.1, 3)), false);
  assert.equal(beside(block(0.1, 3.8, 0.1, 0.1, 3)), false);
  assert.equal(beside(), false);
});

test('a wall or a screen seen along its edge does too: it fills one side of the picture', () => {
  assert.equal(beside(block(0.45, 1.5, 0.2, 6, 3)), true);
  assert.equal(beside(block(-0.3, 1, 0.06, 1.2, 3)), true);
});

test('a bollard under the line, a broad wall and what is only right by you do not', () => {
  assert.equal(beside(block(0.3, 2.4, 0.15, 0.15, 0.9)), false);
  assert.equal(beside(block(1.4, 1.5, 2.2, 0.2, 3)), false);
  assert.equal(beside(block(0.2, 0.05, 0.1, 0.1, 3)), false);
});
