// What a car's tyres throw up (world/wheelFx.ts): which kind on which ground and in which weather, how much, and nothing far off or on Low.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import * as THREE from 'three';

const code = readFileSync(new URL('./wheelFx.ts', import.meta.url), 'utf8').replace(/^import .*$/gm, '').replace(/^export /gm, '');
const mood = { wet: 0, snow: 0 };
let low = 1; // the light under the trees (world/daylight.ts woodLight)
const PARTICLE = { puff: 0, glow: 1, chip: 2, wisp: 3 };
const WheelFx = new Function('THREE', 'mood', 'PARTICLE', 'windAt', 'woodLight', stripTypeScriptTypes(code, { mode: 'transform' }) + '\nreturn WheelFx;')(THREE, mood, PARTICLE, () => ({ x: 0, z: 0 }), () => low);

/** One second of a car at `speed` m/s on `mat`, its rear tyres sliding `slip`: the puffs thrown. */
function second({ speed = 0, mat = 'asphalt', slip = 0, wet = 0, snow = 0, far = 5, amount = 1 }) {
  Object.assign(mood, { wet, snow });
  WheelFx.amount = amount;
  const out = [];
  const fx = new WheelFx(() => ({ drift: (p, v, c0, c1, set) => out.push({ y: p.y, c: c0.getHexString(), ...set }) }), new THREE.Vector3(far, 0, 0));
  const wheels = [0, 1, 2, 3].map((i) => ({ x: 0, y: 0, z: 0, slip: i > 1 ? slip : 0, mat: mat === 'none' ? undefined : mat })); // none: the bare grass
  const car = {};
  for (let i = 0; i < 60; i++) fx.roll(car, 1 / 60, speed, 0, wheels);
  WheelFx.amount = 1;
  return out;
}

test('driving calmly on dry asphalt throws nothing up; a slide smokes, the harder the more', () => {
  assert.equal(second({ speed: 14 }).length, 0);
  const some = second({ speed: 14, slip: 0.4 }).length;
  const all = second({ speed: 14, slip: 1 }).length;
  assert.ok(some > 10 && all > some && all < 90, `${some}, ${all}`);
});

test('gravel gives dust behind the wheels, more at speed; grass only when the tyres slide', () => {
  const slow = second({ speed: 6, mat: 'gravel' }).length;
  const fast = second({ speed: 20, mat: 'gravel' }).length;
  assert.ok(slow > 3 && fast > slow * 2, `${slow}, ${fast}`);
  assert.equal(second({ speed: 20, mat: 'none' }).length, 0);
  assert.ok(second({ speed: 10, mat: 'none', slip: 1 }).some((s) => s.cell === PARTICLE.chip), 'clods');
});

test('a wet road gives spray and no smoke or dust; snow gives powder', () => {
  assert.equal(second({ speed: 0.5, wet: 1 }).length, 0);
  assert.ok(second({ speed: 18, wet: 1 }).length > 40);
  assert.ok(second({ speed: 18, wet: 1, mat: 'gravel' }).every((s) => s.cell === PARTICLE.chip));
  assert.ok(second({ speed: 18, snow: 1 }).length > 20);
});

test('the track in the woods is damp earth: a thin wide haze, dimmer at dusk, no balls of dust; crumbs of it in rain, powder in snow', () => {
  const woods = second({ speed: 14, mat: 'track_damp' }), farm = second({ speed: 14, mat: 'track' });
  assert.ok(woods.length > 2 && woods.length < farm.length * 0.75, `${woods.length} against ${farm.length}`);
  assert.ok(woods.every((s) => s.alpha <= 0.13 && s.size0 > 0.5 && s.size1 > 2 && s.life < 2.3));
  assert.ok(second({ speed: 14, mat: 'forest', slip: 1 }).every((s) => s.cell === PARTICLE.chip || (s.alpha <= 0.13 && s.c === woods[0].c)), 'the same beside it');
  const light = (hex) => new THREE.Color(`#${hex}`).r;
  low = 0.55;
  assert.ok(light(second({ speed: 14, mat: 'track_damp' })[0].c) < light(woods[0].c) * 0.7, 'as dim as the ground with a low sun');
  low = 1;
  assert.ok(second({ speed: 14, mat: 'track_damp', wet: 1 }).every((s) => s.cell === PARTICLE.chip));
  const snow = second({ speed: 14, mat: 'track_damp', snow: 1 });
  assert.ok(snow.length > 8 && snow.every((s) => s.c === 'f2f5f8'), 'powder, as anywhere');
});

test('nothing far from the eye or on Low, less half way, and every puff knows the ground it fades out on', () => {
  const near = second({ speed: 18, slip: 1 });
  assert.equal(second({ speed: 18, slip: 1, far: 90 }).length, 0);
  assert.equal(second({ speed: 18, slip: 1, amount: 0 }).length, 0);
  assert.ok(second({ speed: 18, slip: 1, far: 60 }).length < near.length / 2);
  assert.ok(near.every((s) => s.ground === 0 && s.alpha <= 0.35 && s.size1 < 3.5));
});
