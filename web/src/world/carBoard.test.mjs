import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { boarded, doorOf, inSwing, seatCopy } from './carBoard.ts';

// A seat as world/carPeople.ts makes it: the car's nose to -z, the driver on the left, the passenger on the right.
const seatOf = (passenger) => {
  const x = passenger ? 0.36 : -0.36;
  const tilt = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.36);
  const r = new THREE.Vector3(0, -0.8, 0).applyQuaternion(tilt).add(new THREE.Vector3(x, 0.41, 0.2));
  const feet = [new THREE.Vector3(x - 0.12, 0.36, -0.62), new THREE.Vector3(x + 0.12, 0.36, -0.62)];
  const hands = [new THREE.Vector3(x - 0.18, 0.9, -0.3), new THREE.Vector3(x + 0.18, 0.9, -0.3)];
  return { x, y: 0.41, z: 0.2, root: { x: r.x, y: r.y, z: r.z }, quat: tilt, yaw: -Math.PI, pitch: -0.36, tagUp: passenger ? 1 : 0, car: { feet, hands, head: 0 } };
};
const from = (passenger, out, along) => new THREE.Vector3((passenger ? 1 : -1) * (0.36 + out), 0, along);

/** The whole way in, `n` pictures: the hips, both feet. */
const way = (passenger, start, n = 48) => {
  const seat = seatOf(passenger), out = seatCopy(seat), list = [];
  for (let i = 0; i <= n; i++) {
    boarded(out, seat, start, i / n);
    const hips = [0, 1].map((q) => new THREE.Vector3(q ? 0.09 : -0.09, 0.82, 0).applyQuaternion(out.quat).add(out.root));
    list.push({ root: new THREE.Vector3().copy(out.root), hips, feet: out.car.feet.map((f) => f.clone()) });
  }
  return { seat, list };
};

test('it begins where one stood, both feet on the ground, and ends in the seat', () => {
  for (const passenger of [false, true]) for (const [o, a] of [[0.78, -0.5], [1.4, 0.8], [2.2, 0]]) {
    const start = from(passenger, o, a), { seat, list } = way(passenger, start);
    assert.ok(list[0].root.distanceTo(start) < 1e-6);
    for (const f of list[0].feet) assert.ok(Math.abs(f.y - 0.08) < 1e-6 && Math.abs(Math.hypot(f.x - start.x, f.z - start.z) - 0.12) < 1e-6);
    assert.ok(list.at(-1).root.distanceTo(seat.root) < 1e-6);
    list.at(-1).feet.forEach((f, q) => assert.ok(f.distanceTo(seat.car.feet[q]) < 1e-6));
  }
});

test('from up to two metres off no leg is pulled longer than it is', () => {
  for (const passenger of [false, true]) for (const [o, a] of [[0.85, 0], [1.2, 0], [1.4, 0.8], [1.4, -1], [1.6, 1.2], [2.2, 0]]) {
    for (const s of way(passenger, from(passenger, o, a)).list) for (const q of [0, 1]) assert.ok(s.hips[q].distanceTo(s.feet[q]) < 0.95, `${o} out, ${a} along: ${s.hips[q].distanceTo(s.feet[q]).toFixed(2)} m`);
  }
});

test('nothing jumps on the way, and standing at the door already no step is taken to it', () => {
  for (const passenger of [false, true]) {
    for (const [o, a] of [[0.78, -0.55], [1.4, 0.8], [2.2, 0]]) {
      const { list } = way(passenger, from(passenger, o, a), 480);
      for (let i = 1; i < list.length; i++) for (const q of [0, 1]) assert.ok(list[i].feet[q].distanceTo(list[i - 1].feet[q]) < 0.03);
    }
    const seat = seatOf(passenger), door = doorOf(seat, 0), out = seatCopy(seat);
    for (let w = 0; w <= 0.3; w += 0.05) for (const f of boarded(out, seat, door, w).car.feet) assert.ok(f.y < 0.08 + 1e-6);
  }
});

test('the door of the driver waits for whoever stands where it swings', () => {
  // The spot one gets out on (world/car.ts exitSpot): 0.45 m from the car's side, 0.3 m ahead of its middle, the hinges some 0.8 to 1.3 m ahead of it.
  for (const hinge of [0.8, 1.05, 1.3]) assert.equal(inSwing(hinge - 0.3, 0.45), true);
  assert.equal(inSwing(1.6, 0.45), false, 'a step or two back along the car');
  assert.equal(inSwing(0.6, 1.5), false, 'a step or two away from it');
  assert.equal(inSwing(-0.5, 0.45), false, 'by the front wheel');
  assert.equal(inSwing(0.6, -2.4), false, 'on the other side of the car');
});
