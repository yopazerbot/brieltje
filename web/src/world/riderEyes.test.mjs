// Riding from your own eyes (riderEyes.ts): what comes into the picture, and a head that stays calm over bumps.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { RiderEyes, SPOTS, STEADY, Tremble, TREMBLE } from './riderEyes.ts';

const DT = 1 / 60;
const AHEAD = { yaw: 0, tilt: 0 };
const at = (y = 1, more = {}) => ({ x: 0, y, z: 0, yaw: 0, pitch: 0, roll: 0, ...more });
const HALF_VIEW = 36; // degrees from the middle of the picture to its lower edge, on foot
/** Degrees a place lies under the middle of the picture (at yaw 0, level). */
const under = (camera, p) => {
  const v = p.clone().sub(camera.position).applyQuaternion(camera.quaternion.clone().invert());
  return THREE.MathUtils.radToDeg(Math.atan2(-v.y, -v.z));
};
/** The two grips from where the hips are, sitting still. */
const grips = (s, hips, pitch = 0) => {
  const [behind, over] = s.seat, c = Math.cos(pitch), n = Math.sin(pitch);
  return [-0.3, 0.3].map((x) => new THREE.Vector3(x, hips.y - (over * c - behind * n), hips.z - (behind * c + over * n)));
};

for (const [name, s] of Object.entries(SPOTS)) {
  if (name === 'horse') continue; // (its reins are in hands that go with the neck)
  test(`${name}: the grips are in the picture and low in it, uphill and down too`, () => {
    for (const pitch of [0, 0.35, -0.35]) {
      const eyes = new RiderEyes(), camera = new THREE.PerspectiveCamera();
      const hips = at(1, { pitch });
      for (let i = 0; i < 120; i++) eyes.place(camera, DT, hips, AHEAD, s, false);
      const g = grips(s, hips, pitch)[0].setX(0);
      const deg = under(camera, g);
      assert.ok(deg < HALF_VIEW * s.wide && deg > 14, `${name} at ${pitch}: ${deg.toFixed(1)} degrees under the middle`);
      assert.ok(g.distanceTo(camera.position) > 0.3, 'nothing near enough to be cut by the camera');
    }
  });
}

test('a bump shakes what you ride, not your view; a slope lifts both', () => {
  const eyes = new RiderEyes(), camera = new THREE.PerspectiveCamera();
  let most = 0;
  for (let i = 0; i < 240; i++) {
    eyes.place(camera, DT, at(1 + 0.03 * Math.sin(i * DT * 2 * Math.PI * 7), { pitch: 0.12 * Math.sin(i * DT * 2 * Math.PI * 7) }), AHEAD, SPOTS.mtb, false);
    if (i > 60) most = Math.max(most, Math.abs(camera.rotation.x + SPOTS.mtb.down));
  }
  assert.ok(most < 0.12 * 0.2, `the view nods ${most.toFixed(3)} of 0.12`);
  const climb = new RiderEyes();
  for (let i = 0; i < 240; i++) climb.place(camera, DT, at(1 + i * DT * 2.5), AHEAD, SPOTS.mtb, false);
  assert.ok(Math.abs(camera.position.y - (1 + 239 * DT * 2.5 + SPOTS.mtb.up)) < 0.02, 'at 2.5 m/s up it keeps up');
});

test('it never stays further behind than it may, and a teleport is no ride', () => {
  for (const calm of [false, true]) {
    const eyes = new RiderEyes(), camera = new THREE.PerspectiveCamera(), most = (calm ? STEADY.calm : STEADY).most;
    eyes.place(camera, DT, at(1), AHEAD, SPOTS.bike, calm);
    eyes.place(camera, DT, at(1.4), AHEAD, SPOTS.bike, calm);
    assert.ok(Math.abs(camera.position.y - 1.4 - SPOTS.bike.up) <= most + 0.03);
    eyes.place(camera, DT, at(30), AHEAD, SPOTS.bike, calm);
    assert.ok(Math.abs(camera.position.y - 30 - SPOTS.bike.up) < 0.03, 'there at once');
  }
});

test('Camera movement Off: the horizon stays level in a bend', () => {
  const camera = new THREE.PerspectiveCamera();
  const lean = (calm) => {
    const eyes = new RiderEyes();
    for (let i = 0; i < 90; i++) eyes.place(camera, DT, at(1, { roll: 0.5 }), AHEAD, SPOTS.quad, calm);
    return Math.abs(camera.rotation.z);
  };
  assert.equal(lean(true), 0);
  assert.ok(lean(false) > 0.15);
});

test('looking down at yourself: your body, your arms and your eyes are where they really are', () => {
  const eyes = new RiderEyes(), camera = new THREE.PerspectiveCamera(), s = SPOTS.quad;
  eyes.place(camera, DT, at(), AHEAD, s, false);
  assert.equal(eyes.bow, 0);
  assert.equal(eyes.leans(0.3, s), s.sits);
  assert.deepEqual(eyes.arms(s), { long: s.arms, low: s.low, free: 1 });
  eyes.place(camera, DT, at(), { yaw: 0, tilt: -1 }, s, false);
  assert.equal(eyes.bow, 1);
  assert.ok(Math.abs(eyes.leans(0.3, s) - 0.3) < 1e-9);
  assert.equal(eyes.arms(s).free, 0);
  assert.ok(Math.abs(camera.position.z + s.near[0]) < 1e-6 && Math.abs(camera.position.y - 1 - s.near[1]) < 1e-6);
  eyes.place(camera, DT, at(), { yaw: 1.9, tilt: -1 }, s, false);
  assert.equal(eyes.bow, 0, 'over your shoulder there is no lap to look at');
});

test('up on the pedals the eyes hardly rise from the bars; looking down the hips are where they are', () => {
  const eyes = new RiderEyes(), s = SPOTS.mtb, sits = at(1);
  const g = grips(s, sits), up = new THREE.Vector3(0, 1.25, 0.1);
  const h = eyes.settle(up.clone(), g, 0, 0, s);
  assert.ok(h.y > 1.0 && h.y < 1.1, `${h.y}`);
  assert.ok(Math.abs(h.z) < 0.05);
  eyes.bow = 1;
  assert.ok(eyes.settle(up.clone(), g, 0, 0, s).distanceTo(up) < 1e-9);
});

for (const kind of ['mtb', 'bike']) test(`thrown up off a ramp, your own chest does not come up at your eyes (${kind})`, () => {
  const eyes = new RiderEyes(), camera = new THREE.PerspectiveCamera(), s = SPOTS[kind];
  // Along the level, then up as the big ramp throws a bike: its hips rise by 6 m/s from one frame to the next.
  let y = 1, nearest = 9, without = 9;
  for (let i = 0; i < 120; i++) {
    const was = y;
    if (i > 60) y += 6 * DT;
    eyes.place(camera, DT, at(was), AHEAD, s, false); // (the eyes have the hips' height of the frame before)
    if (i > 60) nearest = Math.min(nearest, camera.position.y - (y - eyes.keeps(y))), without = Math.min(without, camera.position.y - y);
  }
  assert.ok(without < s.up - 0.15, `it does come nearer by itself: ${without.toFixed(2)} m under them`);
  assert.ok(nearest > s.up - 1e-6, `${nearest.toFixed(2)} m under them, ${s.up} sitting still`);
  // And as it drops away under them it is where it is.
  assert.equal(eyes.keeps(y - 1), 0);
  eyes.place(camera, DT, at(y), { yaw: 0, tilt: -1 }, s, false);
  assert.equal(eyes.keeps(y + 1), 0, 'looking down at yourself: where you really are');
  assert.equal(new RiderEyes().keeps(5), 0, 'before the first frame');
});

test('the mouse up looks up', () => {
  const eyes = new RiderEyes(), camera = new THREE.PerspectiveCamera();
  eyes.place(camera, DT, at(), AHEAD, SPOTS.bike, false);
  const level = camera.rotation.x;
  eyes.place(camera, DT, at(), { yaw: 0, tilt: 0.3 }, SPOTS.bike, false);
  assert.ok(camera.rotation.x > level + 0.29);
});

test('rough ground trembles in the bars, a few millimetres at the grips; with Camera movement Off not at all', () => {
  const shake = new Tremble();
  let turn = 0, up = 0, turns = 0, was = 0;
  for (let i = 0; i < 600; i++) {
    shake.step(DT, { hard: 1, rate: 7 }, 1);
    turn = Math.max(turn, Math.abs(shake.turn));
    up = Math.max(up, Math.abs(shake.up));
    if (Math.sign(shake.turn) !== was) { turns++; was = Math.sign(shake.turn); }
  }
  assert.ok(turn > TREMBLE.turn * 0.5 && turn <= TREMBLE.turn, `${turn} rad`);
  assert.ok(up > 0.001 && up <= TREMBLE.up);
  assert.ok(turns > 60, `${turns} times to and fro in ten seconds`);
  shake.step(DT, { hard: 1, rate: 7 }, 0);
  assert.equal(shake.turn, 0);
  assert.equal(shake.up, 0);
  const still = new Tremble();
  for (let i = 0; i < 60; i++) still.step(DT, null, 1);
  assert.equal(still.turn, 0, 'nor standing still');
});
