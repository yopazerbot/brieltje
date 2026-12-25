import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { MOUNT_FAST, MOUNT_NEAR, Mounting, mountTime, sideOf } from './horseBoard.ts';

// Getting on a horse and off it (world/horseBoard.ts): the feet and hips on their way, no jump, no leg through the horse.

const dt = 1 / 60;
/** A horse at `x`, `z` facing `yaw`, as world/horses.ts seatAt gives its saddle. */
function saddle(x = 3, z = -2, yaw = 0.7, speed = 0) {
  const p = (a, y, b) => new THREE.Vector3(x + Math.cos(yaw) * a + Math.sin(yaw) * b, y, z - Math.sin(yaw) * a + Math.cos(yaw) * b);
  return { x, y: 1.64, z, yaw, horse: { stirrups: [p(0.325, 0.977, 0.125), p(-0.325, 0.977, 0.125)], gait: 0, trot: 0, gallop: 0, speed, bounce: 0, pitch: 0, roll: 0, jump: 0 } };
}
/** Someone standing `out` m to its left (- its right) and `ahead` of the saddle. */
const by = (s, out, ahead, yaw = 0.3) => ({ x: s.x + Math.cos(s.yaw) * out + Math.sin(s.yaw) * ahead, y: 0, z: s.z - Math.sin(s.yaw) * out + Math.cos(s.yaw) * ahead, yaw });
/** A point in the horse's own frame: out to its left, up, ahead. */
const own = (s, p) => { const x = p.x - s.x, z = p.z - s.z; return [x * Math.cos(s.yaw) - z * Math.sin(s.yaw), p.y, x * Math.sin(s.yaw) + z * Math.cos(s.yaw)]; };
const snap = (m) => [m.at.clone(), m.seat.horse.stirrups[0].clone(), m.seat.horse.stirrups[1].clone()];
/** How far inside the horse's body, about: a barrel 0.27 m to either side, its back at 1.6 m. */
const inside = ([x, y, z]) => (z < -0.8 || z > 0.6 || y > 1.6 || y < 0.8 ? 0 : 0.27 * Math.sqrt(Math.max(0, 1 - ((y - 1.2) / 0.4) ** 2)) - Math.abs(x));

for (const [name, out, ahead] of [['left', 1.1, 0.2], ['right', -1.2, -0.1], ['behind it', 0.05, -1.9]]) {
  test(`on and off, standing ${name}: no jump, no foot through the horse, and in the saddle at the end`, () => {
    const s = saddle(), from = by(s, out, ahead);
    assert.equal(sideOf(s, from), out < -0.15 ? -1 : 1);
    const ride = new Mounting(s, from);
    let was = null, n = 0;
    const step = (m) => {
      const now = snap(m);
      if (was) now.forEach((p, i) => assert.ok(p.distanceTo(was[i]) / dt < (i ? 7.5 : 4), `${i ? 'foot' : 'hips'} at ${(p.distanceTo(was[i]) / dt).toFixed(1)} m/s, frame ${n}`));
      for (const p of now.slice(1)) assert.ok(inside(own(s, p)) < 0.03, `foot ${inside(own(s, p)).toFixed(2)} m in the horse, frame ${n}`);
      was = now;
      n++;
    };
    while (!ride.sits) step(ride.on(dt, s));
    assert.ok(Math.abs(n * dt - mountTime(s, from)) < 0.03);
    const [at, l, r] = snap(ride.on(dt, s));
    assert.ok(at.distanceTo(new THREE.Vector3(s.x, s.y - 0.8, s.z)) < 1e-6);
    assert.ok(l.distanceTo(s.horse.stirrups[0]) < 1e-6 && r.distanceTo(s.horse.stirrups[1]) < 1e-6);
    // Off, to where world/horses.ts puts them: by its left shoulder.
    const stood = by(s, 0.9, 0);
    while (!ride.ends) step(ride.off(dt, stood));
    assert.ok(Math.hypot(was[0].x - stood.x, was[0].z - stood.z) < 0.02 && Math.abs(was[0].y) < 0.02);
  });
}

for (const [name, out] of [['left', 0.9], ['right', -0.9]]) {
  test(`off at the ${name}, as others see it (their place comes there from the horse's, sooner or later), or walking off at once: no leap`, () => {
    // (0.35 s late, a jumpy network, it was taken for walking off: hips 11 m/s, feet 23)
    for (const [walks, late] of [[0, 0.02], [0, 0.12], [0, 0.35], [0, 0.5], [2.4, 0]]) {
      const s = saddle(), ride = new Mounting(s, by(s, 1, 0), true);
      let was = snap(ride.on(dt, s)), n = 0, hips = 0, feet = 0;
      while (!ride.ends && n < 200) {
        const now = snap(ride.off(dt, by(s, out * (walks ? 1 : Math.min(1, Math.max(0, (n * dt - late) / 0.05))) + Math.sign(out) * walks * n * dt, 0), !walks));
        assert.ok(own(s, now[0])[0] * Math.sign(out) > -0.05, `on their own side of the horse all the way: ${own(s, now[0])[0].toFixed(2)} at ${n}`);
        if (n) (hips = Math.max(hips, now[0].distanceTo(was[0]) / dt)), (feet = Math.max(feet, now[1].distanceTo(was[1]) / dt, now[2].distanceTo(was[2]) / dt));
        was = now;
        n++;
      }
      assert.ok(hips < (walks ? 14 : 4) && feet < (walks ? 27 : 9), `${walks} m/s, ${late} s: hips ${hips.toFixed(1)}, feet ${feet.toFixed(1)} m/s`);
      assert.ok(walks ? n * dt < 0.9 : Math.abs(n * dt - late - 0.05 - mountTime(s, by(s, out, 0)) / 1.15) < 0.2, `${walks} m/s, ${late} s: ${(n * dt).toFixed(2)} s`);
    }
  });
}

test('off it their feet go to where they stand now, not back to where they were as they got on', () => {
  const s = saddle(), old = by(s, 1, 0.6), there = by(s, 0.9, 0), p = (x) => new THREE.Vector3(old.x + x, 0, old.z);
  const ride = new Mounting(s, { ...old, feet: [p(-0.1), p(0.1)], hands: [p(-0.2), p(0.2)] }, true);
  let last = snap(ride.on(dt, s));
  for (let n = 0; !ride.ends && n < 200; n++) last = snap(ride.off(dt, there, true)); // others give no feet of their own
  for (const i of [1, 2]) {
    const far = Math.hypot(last[i].x - there.x, last[i].z - there.z);
    assert.ok(far < 0.25, `foot ${i} ${far.toFixed(2)} m from where they stand`);
  }
});

test('seen in the saddle already, or from too far away: there at once; off a galloping horse at once', () => {
  const s = saddle();
  assert.ok(new Mounting(s, by(s, 1, 0), true).sits);
  assert.ok(new Mounting(s, by(s, MOUNT_NEAR + 1, 0)).sits);
  const m = new Mounting(s, by(s, 1, 0), true);
  m.on(dt, saddle(3, -2, 0.7, MOUNT_FAST + 1));
  assert.equal(m.slow, false);
});
