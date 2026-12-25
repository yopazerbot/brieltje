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

test('a shut door and a pane between the camera and you count, however thin, at any height they reach', () => {
  const you = { x: 0, y: 1.7, z: 0 };
  for (let k = 0; k < 60; k++) { // wherever the steps of a sampled line would fall
    const world = new World([block(0, 1 + k * 0.013, 4, 0.02, 2.2)], 0);
    assert.equal(world.crossed(you, { x: 0.3, y: 1.8, z: 2.2 }), true);
    assert.equal(world.crossed(you, { x: 0.3, y: 1.8, z: 0.9 }), false, 'before it');
    assert.equal(world.crossed({ ...you, y: 2.3 }, { x: 0.3, y: 2.5, z: 2.2 }), false, 'over it');
  }
  const leaf = new World([], 0);
  leaf.setMoving('door', [[-0.5, 0.98], [0.5, 0.98], [0.5, 1.02], [-0.5, 1.02]], 0, 2.1);
  assert.equal(leaf.crossed(you, { x: 0, y: 1.8, z: 2.2 }), true);
  assert.equal(leaf.crossed(you, { x: 2, y: 1.8, z: 2.2 }), false, 'past its end');
  leaf.setMoving('door', [[-0.5, 1], [-0.46, 1], [-0.46, 2], [-0.5, 2]], 0, 2.1);
  assert.equal(leaf.crossed(you, { x: 0, y: 1.8, z: 2.2 }), false, 'it stands open');
});
