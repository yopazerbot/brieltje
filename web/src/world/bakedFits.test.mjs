import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

/**
 * A model built again by its own tool loses its light layout, and the game then quietly draws it without its baked
 * shade (world/bakedLight.ts): the church square went live like that in November, and nearly again in December 2026.
 */
const at = (path) => new URL(`../../public/${path}`, import.meta.url);
const layout = (model) => {
  const b = fs.readFileSync(at(`models/${model}.glb`));
  const { nodes, meshes } = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString('utf8'));
  return [...new Set([...nodes, ...meshes].map((o) => o.extras?.lmId).filter(Boolean))];
};

for (const file of fs.readdirSync(at('baked')).filter((f) => f.endsWith('.json'))) {
  const model = file.slice(0, -5);
  test(`${model}: its baked light is the one its model was laid out for`, () => {
    const { id } = JSON.parse(fs.readFileSync(at(`baked/${file}`), 'utf8'));
    assert.deepEqual(layout(model), [id], 'bake it again: tools/bake/lightmap_uv.py, then the steps in docs/DETAILS.md');
  });
}
