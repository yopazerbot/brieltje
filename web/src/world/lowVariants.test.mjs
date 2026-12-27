// Low's shaders asked for in play (warmShaders.ts lowVariants): each once, a few at a time, what is shown first, and the preset
// back after each portion. node --test web/src/world/lowVariants.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { test } from 'node:test';
import * as THREE from 'three';
import { AskedOnce, kindOf, lightOf } from './askedOnce.ts';

const text = stripTypeScriptTypes(readFileSync(new URL('./warmShaders.ts', import.meta.url), 'utf8')).replace(/^import .*$/gm, '').replace(/^export /gm, '');
const { lowVariants } = new Function('THREE', 'AskedOnce', 'kindOf', 'lightOf', `${text}\nreturn { lowVariants };`)(THREE, AskedOnce, kindOf, lightOf);

/** A renderer that notes what it is asked for, and on which preset; each thing takes it `ms`. */
function made(ms, drawn = []) {
  const seen = { asked: [], low: false, turns: 0 };
  const renderer = {
    properties: { get: (m) => (drawn.includes(m) ? { programs: new Map([['a', 1]]) } : {}) },
    getRenderTarget: () => null, getActiveCubeFace: () => 0, getActiveMipmapLevel: () => 0, setRenderTarget() {},
    compile(part) {
      part.traverse((o) => {
        assert.equal(seen.low, true, 'asked for on Low');
        seen.asked.push(o.name);
        for (const t = performance.now(); performance.now() - t < ms;);
      });
    },
  };
  const low = (on) => {
    assert.notEqual(on, seen.low);
    seen.low = on;
    seen.turns++;
  };
  return { seen, renderer, low };
}
const thing = (name, mat = new THREE.MeshStandardMaterial(), visible = true) => Object.assign(new THREE.Mesh(new THREE.BoxGeometry(), mat), { name, visible });

test('what is shown comes first, then what was drawn before and is hidden; what never was drawn is left alone', () => {
  const [shared, was, never] = [1, 2, 3].map(() => new THREE.MeshStandardMaterial());
  const scene = new THREE.Scene().add(thing('simple tree', was, false), thing('a', shared), thing('b', shared), thing('unborn', never, false), thing('c'));
  const { seen, renderer, low } = made(0, [was]);
  const more = lowVariants(renderer, scene, new THREE.PerspectiveCamera(), low);
  while (more());
  assert.deepEqual(seen.asked, ['a', 'c', 'simple tree']);
  assert.equal(seen.low, false);
});

test('a slow chip gets a few at a time, and the preset is back in between', () => {
  const scene = new THREE.Scene().add(...Array.from({ length: 6 }, (_, i) => thing(`${i}`)));
  const { seen, renderer, low } = made(25);
  const more = lowVariants(renderer, scene, new THREE.PerspectiveCamera(), low);
  assert.equal(more(), true);
  assert.equal(seen.low, false);
  assert.ok(seen.asked.length >= 1 && seen.asked.length <= 2, `${seen.asked.length} in the first portion`);
  let calls = 1;
  while (more()) calls++;
  assert.ok(calls >= 2);
  assert.deepEqual(seen.asked, ['0', '1', '2', '3', '4', '5']);
  assert.equal(seen.turns, 2 * (calls + 1));
});

test('an empty scene is done at once', () => {
  const { seen, renderer, low } = made(0);
  assert.equal(lowVariants(renderer, new THREE.Scene(), new THREE.PerspectiveCamera(), low)(), false);
  assert.deepEqual([seen.asked.length, seen.low], [0, false]);
});
