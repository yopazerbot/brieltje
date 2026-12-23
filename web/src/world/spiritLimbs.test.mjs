import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Gait, Spring, STEPS, STRETCH, reachBend } from './spiritLimbs.ts';

const frame = { root: new THREE.Vector3(-0.8, -0.2, 0.1), dir: new THREE.Vector3(-1, 0, 0), up: new THREE.Vector3(0, 1, 0), side: new THREE.Vector3(0, 0, -1), length: 7 };
const sm = (x, a, b) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** The shader's sum (world/spiritSkin.ts TENDRIL_BEND), without its waves. */
function tip(f, p, curl) {
  const out = f.root.clone();
  for (let k = 0; k < STEPS; k++) {
    const s = (k + 0.5) / STEPS;
    const al = p.a0 + p.a1 * s + curl * sm(s, 0.55, 1);
    out.addScaledVector(f.dir, (Math.cos(al) * Math.cos(p.b0) * f.length * p.stretch) / STEPS);
    out.addScaledVector(f.up, (-Math.sin(al) * f.length * p.stretch) / STEPS);
    out.addScaledVector(f.side, (Math.cos(al) * Math.sin(p.b0) * f.length * p.stretch) / STEPS);
  }
  return out;
}

test('a limb puts its tip on a point within its reach, arched, whatever its curl', () => {
  for (const curl of [-0.8, 0, 0.6]) {
    for (const at of [[-4.5, -3.8, 0], [-5.5, -3.6, 2], [-3.4, -3.8, -1.5], [-7, -3.7, 1]]) {
      const target = new THREE.Vector3(...at);
      const p = reachBend(frame, target, curl, 0.25, { a0: 0, a1: 0, b0: 0, stretch: 1 });
      assert.ok(tip(frame, p, curl).distanceTo(target) < 0.03, `curl ${curl}, ${at}: ${tip(frame, p, curl).distanceTo(target).toFixed(3)} m off`);
      assert.ok(p.a1 >= 0.25 && p.stretch >= STRETCH.min && p.stretch <= STRETCH.max);
    }
  }
});

test('out of its reach it stretches as far as it gives, no further', () => {
  const p = reachBend(frame, new THREE.Vector3(-40, 0, 0), 0, 0.25, { a0: 0, a1: 0, b0: 0, stretch: 1 });
  assert.equal(p.stretch, STRETCH.max);
});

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

test('a spring: pushed it passes its middle, settles, and a slow frame does not blow it up', () => {
  const s = new Spring(42, 6.5);
  s.speed = 4;
  let least = 0;
  for (let i = 0; i < 300; i++) least = Math.min(least, s.step(0, 1 / 60));
  assert.ok(least < -0.01 && Math.abs(s.v) < 0.001);
  s.speed = 8;
  for (let i = 0; i < 100; i++) assert.ok(Math.abs(s.step(0, 0.1)) < 3);
});
