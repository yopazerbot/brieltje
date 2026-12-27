// web/leanThree.ts changes lines of three.js in the build. Each line has to be there, as often as said, and what comes out has to
// be a module that still runs; the rules themselves are asked here with made-up materials. node --test web/src/leanThree.test.mjs
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { CHANGES, lean, leanThree } from '../leanThree.ts';

const three = fileURLToPath(new URL('../node_modules/three/build/', import.meta.url));
const source = readFileSync(join(three, 'three.module.js'), 'utf8');

test('every change finds its lines in the three.js that is installed', () => {
  for (const [from, times] of CHANGES) assert.equal(source.split(from).length - 1, times, from.slice(0, 90));
  assert.throws(() => lean(source.replace('doubleSided: material.side === DoubleSide,', '')), /look at web\/leanThree\.ts/);
});

test('the changed three.js loads, and its rules hold', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'lean-three-'));
  try {
    writeFileSync(join(dir, 'three.core.js'), readFileSync(join(three, 'three.core.js'), 'utf8'));
    writeFileSync(join(dir, 'package.json'), '{"type":"module"}');
    writeFileSync(join(dir, 'three.module.js'), `${lean(source)}\nexport { readsColorAlpha, plainPhysical, standardDefines, unpatched, inOrder, isLit };\n`);
    const T = await import(pathToFileURL(join(dir, 'three.module.js')).href);
    const m = new T.MeshStandardMaterial();
    assert.equal(T.readsColorAlpha(m), false);
    assert.equal(T.readsColorAlpha(new T.MeshStandardMaterial({ transparent: true })), true);
    assert.equal(T.readsColorAlpha(new T.MeshStandardMaterial({ userData: { colorAlpha: true } })), true);

    assert.equal(T.plainPhysical(new T.MeshPhysicalMaterial()), true);
    for (const own of [{ clearcoat: 1 }, { sheen: 0.2 }, { transmission: 0.5 }, { ior: 1.45 }, { specularIntensity: 0.5 }]) assert.equal(T.plainPhysical(new T.MeshPhysicalMaterial(own)), false, Object.keys(own)[0]);
    assert.equal(T.plainPhysical(m), false);
    assert.equal(T.unpatched(m), true);
    assert.equal(T.unpatched(Object.assign(new T.MeshStandardMaterial(), { onBeforeCompile() {} })), false);
    assert.equal(T.unpatched(new T.MeshBasicMaterial()), false);
    assert.deepEqual(T.standardDefines(new T.MeshPhysicalMaterial()), new T.MeshStandardMaterial().defines);
    for (const lit of [m, new T.MeshPhysicalMaterial(), new T.MeshLambertMaterial(), new T.ShaderMaterial({ lights: true })]) assert.equal(T.isLit(lit), true, lit.type);
    for (const unlit of [new T.MeshBasicMaterial(), new T.MeshDepthMaterial(), new T.ShaderMaterial(), new T.PointsMaterial()]) assert.equal(T.isLit(unlit), false, unlit.type);
    // A setting switched off and on again comes last in the material: it has to stay the same shader.
    assert.deepEqual(Object.entries(T.inOrder({ STANDARD: '', WALL_SUN: 1, ROOMS: 2 })), [['ROOMS', 2], ['STANDARD', ''], ['WALL_SUN', 1]]);
    assert.equal(T.inOrder(undefined), undefined);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a build that never meets three's own file fails; one that failed already keeps its own error", () => {
  const plugin = leanThree();
  assert.equal(plugin.apply, 'build', 'npm run dev goes without it');
  plugin.buildStart();
  assert.equal(plugin.transform('export {}', join(three, 'three.webgpu.js')), null);
  assert.throws(() => plugin.buildEnd(), /never came by/);
  plugin.buildEnd(new Error('something else'));
  assert.ok(plugin.transform(source, `${join(three, 'three.module.js')}?v=1`).code);
  plugin.buildEnd();
  plugin.buildStart();
  assert.throws(() => plugin.buildEnd(), /never came by/);
});
