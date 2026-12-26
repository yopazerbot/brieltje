import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Gait, Spring } from './spiritLimbs.ts';

test('walking: its feet stand still in the world between steps, never two neighbours in the air, and keep up', () => {
  const g = new Gait([2, 3, 4, 5, 6]);
  const body = new THREE.Vector3();
  const lead = new THREE.Vector3(2.5, 0, 0);
  const home = (arm, out) => out.set(body.x + 4 * Math.cos(arm * 1.257), 0, 4 * Math.sin(arm * 1.257));
  let planted = 0;
  const dt = 1 / 60;
  for (let i = 0; i < 60 * 12; i++) {
    const before = g.feet.map((f) => ({ t: f.t, at: f.at.clone() }));
    g.step(dt, home, lead, true, () => planted++);
    if (i > 0) body.x += 2.5 * dt;
    g.feet.forEach((f, k) => {
      if (i > 0 && before[k].t === 1 && f.t === 1) assert.ok(f.at.distanceTo(before[k].at) < 1e-9, 'a standing foot slid');
      if (f.t < 1) assert.ok(g.feet[(k + 1) % 5].t === 1 && g.feet[(k + 4) % 5].t === 1, 'two neighbours in the air');
      const h = home(f.arm, new THREE.Vector3());
      assert.ok(Math.hypot(h.x - f.at.x, h.z - f.at.z) < 3.3, 'left behind');
    });
  }
  assert.ok(planted > 25, `${planted} steps in 12 s`);
});

test('standing still it shifts its feet now and then; carried off, they are under it at once', () => {
  const g = new Gait([2, 3, 4, 5, 6]);
  let x = 0;
  let planted = 0;
  const home = (arm, out) => out.set(x + arm, 0, 0);
  for (let i = 0; i < 60 * 15; i++) g.step(1 / 60, home, new THREE.Vector3(), true, () => planted++);
  assert.ok(planted >= 5 && planted < 20, `${planted}`);
  x = 60;
  for (let i = 0; i < 60; i++) g.step(1 / 60, home, new THREE.Vector3(), true);
  for (const f of g.feet) assert.ok(Math.abs(f.at.x - (60 + f.arm)) < 0.5);
});

test('before a step the weight goes off that foot, for as long as it asks; torn along, there is no time for it', () => {
  const how = { time: 0.6, far: 0.8, torn: 2.6, lift: 0.5, restless: 99, wait: 0.24 };
  const g = new Gait([0, 1, 2, 3], how);
  let x = 0;
  const home = (arm, out) => out.set(x + (arm % 2) * 2, 0, arm);
  g.step(1 / 60, home, new THREE.Vector3(), false);
  x = 1;
  let waited = 0;
  while (g.lifted === 0 && waited < 60) {
    g.step(1 / 60, home, new THREE.Vector3(), false);
    waited++;
  }
  assert.ok(Math.abs(waited / 60 - 0.24) < 0.05, `${(waited / 60).toFixed(2)} s before it lifts`);
  const h = new Gait([0, 1, 2, 3], how);
  x = 0;
  h.step(1 / 60, home, new THREE.Vector3(), false);
  x = 3;
  h.step(1 / 60, home, new THREE.Vector3(), false);
  assert.ok(h.lifted > 0, 'at once');
});

test('a spring: pushed it passes its middle, settles, and a slow frame does not blow it up', () => {
  const s = new Spring(42, 6.5);
  s.speed = 4;
  let least = 0;
  for (let i = 0; i < 300; i++) least = Math.min(least, s.step(0, 1 / 60));
  assert.ok(least < -0.01 && Math.abs(s.v) < 0.001);
  s.speed = 8;
  for (let i = 0; i < 100; i++) assert.ok(Math.abs(s.step(0, 0.1)) < 3);
});
