import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

// data/modelDoors.json (tools/model_doors.mjs): our models' doors, for the front gardens (world/villagePlots.ts). A model
// built anew or added since the file was written fails here: run `node tools/model_doors.mjs` again.
const { loadModel, leavesOf, modelNames } = await import('../../../tools/model_doors.mjs');
const doors = JSON.parse(fs.readFileSync(new URL('../data/modelDoors.json', import.meta.url), 'utf8')).models;
const names = modelNames();

test('every house model and street model is in modelDoors.json, as it is now', () => {
  for (const name of names) {
    assert.ok(doors[name], `${name} is not in modelDoors.json: run node tools/model_doors.mjs`);
    assert.equal(doors[name].hash, loadModel(name).hash, `${name} changed since modelDoors.json was written: run node tools/model_doors.mjs`);
  }
});

test('every door and garage leaf of a hand-made house has its span', () => {
  let leaves = 0;
  for (const name of names.filter((n) => n.startsWith('vh_'))) {
    const spans = doors[name].doors.flat();
    for (const l of leavesOf(loadModel(name))) {
      leaves++;
      const [mx, mz] = [(l.a[0] + l.b[0]) / 2, (l.a[1] + l.b[1]) / 2];
      assert.ok(spans.some(([ax, az, bx, bz]) => Math.hypot((ax + bx) / 2 - mx, (az + bz) / 2 - mz) < 0.3), `${name}: a ${l.k === 'g' ? 'garage door' : 'door'} at (${mx.toFixed(1)}, ${mz.toFixed(1)}) has no span`);
    }
  }
  assert.ok(leaves > 100, `${leaves} leaves`);
});
