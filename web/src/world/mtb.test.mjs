// The mountain bike's springs, its flight and its rider (mtb.ts).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { makeTerrain } from '../../shared/terrain.mjs';
import { trailLine } from '../../shared/trail.mjs';
import { readFileSync } from 'node:fs';
import { MTB, MTB_PARTS, shockAt, Springs, swingTurn } from './mtb.ts';

const terrain = makeTerrain(JSON.parse(readFileSync(new URL('../../shared/terrain.json', import.meta.url), 'utf8')));
const loop = trailLine('loop');

/** Along the loop at `v` m/s from `s0`, the bike's own 60 frames a second in short steps: the flights and the hardest landing. */
function fly(s0, s1, v) {
  const k = new Springs();
  const ground = (s) => { const [x, z] = loop.at(s); return terrain.height(x, z); };
  let s = s0, y = ground(s), flights = [], air = 0, land = 0, high = 0;
  k.rest();
  while (s < s1) {
    for (let i = 0; i < 4; i++) {
      s += v / 240;
      const line = (ground(s + 0.6) + ground(s - 0.6)) / 2;
      y = k.rise(y, line, (ground(s + 0.6) - ground(s - 0.6)) / 1.2, v, 1 / 240);
      high = Math.max(high, y - line);
    }
    if (k.air > 0) air = Math.max(air, k.air);
    else if (air) flights.push(air), (air = 0);
    land = Math.max(land, k.landed);
    k.landed = 0;
    k.feel(1 / 60, y, [ground(s + 0.6), ground(s - 0.6)], v, true, false, true, 0);
    for (const i of [0, 1]) assert.ok(k.comp[i] >= 0 && k.comp[i] <= 0.14 + 1e-9, `spring ${i}: ${k.comp[i]}`);
    for (const n of [k.hipY, k.hipBack, k.bow, k.sink, k.nod, k.give]) assert.ok(Number.isFinite(n));
    assert.ok(k.hipY + k.give > 0.65 && k.hipY + k.give < 1.3, `hips at ${(k.hipY + k.give).toFixed(2)}`);
  }
  return { flights: flights.filter((t) => t > 0.08), land, high };
}

test('the big table: rolled over slowly with both wheels down, a real jump when it is taken fast', () => {
  const slow = fly(255, 290, 3.5);
  assert.ok(slow.high < 0.06 && slow.flights.every((t) => t < 0.2), JSON.stringify(slow)); // its wheels skim the edge
  assert.ok(slow.land < 1.5, JSON.stringify(slow));
  const fast = fly(255, 290, 9);
  assert.ok(fast.flights.some((t) => t > 0.3), JSON.stringify(fast));
  assert.ok(fast.high > 0.15 && fast.high < 1.6, `${fast.high} m`);
  assert.ok(fast.land < 6, `lands at ${fast.land} m/s`);
});

test('a hop: about a quarter of a metre up, once per press', () => {
  const k = new Springs();
  k.rest();
  let y = 0, top = 0, t = 0, down = 0;
  k.hop();
  for (let i = 0; i < 240; i++) {
    y = k.rise(y, 0, 0, 5, 1 / 240);
    k.hop(); // held down: nothing more in the air
    top = Math.max(top, y);
    if (y > 0) t += 1 / 240;
    else if (t && !down) down = i / 240;
  }
  assert.ok(top > 0.2 && top < 0.4, `${top} m`);
  assert.ok(down > 0.35 && down < 0.8, `${down} s`);
});

test('its moving parts: every name the tool makes, and a shock that gets shorter as the wheel comes up', () => {
  assert.equal(new Set(MTB_PARTS).size, 13);
  assert.ok(MTB.max > MTB.pedal && MTB.slope > 0.5);
  const m = { pivot: new THREE.Vector3(0, 0.4, 0.05), shockA: new THREE.Vector3(0, 0.62, -0.1), shockB: new THREE.Vector3(0, 0.55, 0.1), arm: new THREE.Vector3(0, -0.03, 0.42) };
  assert.ok(Math.abs(swingTurn(m, 0)) < 1e-9 && swingTurn(m, 0.1) > 0.15);
  const at = shockAt(m, 0.05, new THREE.Matrix4());
  assert.ok(at.elements.every(Number.isFinite));
});
