// Down under a parachute with its brake held (back): that key steered the canopy, so it is no step back on the ground until it is
// let go of and pressed again (player.ts braking). The glide is run out ahead and comes to a stand. (28 Dec 2026: every braked
// landing ended in a turn on the spot and a walk back towards the camera.)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks, stripTypeScriptTypes } from 'node:module';

registerHooks({
  resolve(specifier, context, next) {
    if (/^\.\.?\//.test(specifier) && !/\.(m?js|ts|json)$/.test(specifier)) specifier += '.ts';
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url.endsWith('.json')) return { format: 'module', source: `export default ${fs.readFileSync(new URL(url), 'utf8')}`, shortCircuit: true };
    if (url.endsWith('.ts')) return { format: 'module', source: stripTypeScriptTypes(fs.readFileSync(new URL(url), 'utf8'), { mode: 'transform' }), shortCircuit: true };
    return next(url, context);
  },
});
const nothing = () => new Proxy(function () {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'then' ? undefined : k === 'width' || k === 'height' ? 1 : nothing()), set: () => true, apply: nothing, construct: nothing });
Object.assign(globalThis, { window: globalThis, self: globalThis, document: nothing(), location: { search: '', pathname: '/', href: 'http://game/' }, addEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }) });
const THREE = await import('three');
const { Player } = await import('./player.ts');
const { World } = await import('./world/collision.ts');

const NONE = { moveX: 0, moveY: 0, lookX: 0, lookY: 0, mouseX: 0, mouseY: 0, sprint: false, jumpPressed: false, jumpHeld: false, downHeld: false };
const DT = 1 / 60, X = -351, Z = -1230; // an open field
/** Down from 60 m, canopy open at once, `keys(p, t)` held (t: s since the touchdown, or null in the air); how far on it went from there, a picture each. */
function land(keys, secs) {
  const p = new Player(new World([], 0), { x: X, z: Z, yaw: 0 }), camera = new THREE.PerspectiveCamera(), way = [];
  p.place(X, Z, p.ground.y + 60, 0, 0);
  p.startDrop();
  let from = null;
  for (let i = 0; i < 60 * 60 && way.length < secs * 60; i++) {
    const input = { ...NONE, jumpPressed: i === 5, ...keys(p, from === null ? null : way.length * DT) };
    p.braking(input);
    p.update(DT, input, camera);
    if (p.chute === null) way.push((from ??= p.z) - p.z);
  }
  assert.ok(from !== null, 'it came down');
  return way;
}

test('braked down to the ground and held on: a few steps on, a stand, and not back', () => {
  const way = land(() => ({ moveY: -1 }), 4);
  assert.ok(way.every((d, i) => i === 0 || d >= way[i - 1] - 1e-6), 'never back');
  assert.ok(way.at(-1) > 0.5 && way.at(-1) < 3, `${way.at(-1).toFixed(2)} m on`);
  assert.ok(way.at(-1) - way.at(-60) < 0.01, 'and stands');
});

test('let go of and pressed again it is a step back as ever, and any other key works at once', () => {
  const back = land((p, t) => ({ moveY: t === null || t < 1.5 || t > 1.7 ? -1 : 0 }), 4);
  assert.ok(back.at(-1) < back[95] - 1, `back ${(back[95] - back.at(-1)).toFixed(2)} m`);
  const on = land((p, t) => ({ moveY: t === null ? -1 : 1 }), 2);
  assert.ok(on.at(-1) > 3, `on ${on.at(-1).toFixed(2)} m`);
  const walked = land((p, t) => (t === null ? {} : { moveY: -1 }), 2);
  assert.ok(walked.at(-1) < -2, 'not braking before: back at once');
});
