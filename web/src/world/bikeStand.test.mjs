import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { pedalTilt, STAND, StandFoot } from './bikeStand.ts';

// A bike that stands rests on its rider's left foot (world/bikeStand.ts): down as it stops, still while it stands, stepping
// along when it is walked back, on its pedal again when it rides on.

const dt = 1 / 60;
/** Rides a bike by the speeds given (m/s, one per frame) from a standstill at the origin, looking down -z. */
function ride(foot, speeds, bike = { x: 0, y: 0, z: 0, yaw: 0 }, was = 0) {
  const rows = [];
  for (const v of speeds) {
    bike.x -= Math.sin(bike.yaw) * v * dt;
    bike.z -= Math.cos(bike.yaw) * v * dt;
    foot.move(dt, v, was, bike, () => 0);
    was = v;
    rows.push({ v, rests: foot.rests, at: foot.at.clone(), z: bike.z, x: bike.x });
  }
  return { rows, bike, was };
}
const brake = (v) => { const l = []; for (; v > 0; v -= 4.5 * dt) l.push(v); return l; };

test('braking to a stand the foot is down within a third of a second, on the left, and stays there', () => {
  const foot = new StandFoot();
  let r = ride(foot, Array(30).fill(4));
  assert.equal(foot.rests, 0, 'riding: on its pedal');
  r = ride(foot, [...brake(4), ...Array(60).fill(0)], r.bike, r.was);
  const still = r.rows.findIndex((q) => q.v <= 0);
  const down = r.rows.findIndex((q) => q.rests === 1);
  assert.ok(down > 0 && (down - still) * dt < 0.33, `down ${((down - still) * dt).toFixed(2)} s after it stands`);
  const [a, b] = [r.rows[down].at, r.rows.at(-1).at];
  assert.ok(a.distanceTo(b) < 1e-9, 'it does not slide');
  assert.ok(b.x < r.bike.x - 0.3 && Math.abs(b.y) < 1e-9, 'left of the bike, on the ground');
});

test('riding on it leaves the ground and is on its pedal again', () => {
  const foot = new StandFoot();
  let r = ride(foot, Array(60).fill(0));
  assert.equal(foot.rests, 1);
  const from = foot.at.clone();
  r = ride(foot, Array.from({ length: 60 }, (_, i) => Math.min(3, i * 2.2 * dt)), r.bike, r.was);
  assert.equal(foot.rests, 0);
  assert.ok(foot.at.distanceTo(from) < 1e-9, 'pushing off from where it stood');
});

test('walked back it steps along beside the bike', () => {
  const foot = new StandFoot();
  let r = ride(foot, Array(60).fill(0));
  r = ride(foot, Array(180).fill(-1), r.bike, r.was);
  let slid = 0, held = 0;
  const rows = r.rows;
  for (let i = 1; i < rows.length; i++) {
    const d = rows[i].at.distanceTo(rows[i - 1].at);
    if (rows[i].at.y < 1e-9 && rows[i - 1].at.y < 1e-9) { slid = Math.max(slid, d); held++; }
    assert.ok(Math.abs(rows[i].at.z - rows[i].z - 0.22) < 0.55, 'never far from the bike');
  }
  assert.ok(slid < 1e-9 && held > 20, `on the ground it holds its place (${held} frames)`);
});

test('the cranks come round backwards only, and the heel is lowest as the foot pushes', () => {
  const foot = new StandFoot();
  ride(foot, Array(60).fill(0));
  let crank = -2;
  for (let i = 0; i < 120; i++) { const by = foot.brings(crank, dt); assert.ok(by >= 0); crank += by; }
  assert.ok(Math.abs(crank - STAND.crank) < 0.02);
  assert.equal(foot.brings(STAND.crank + 0.3, dt), 0, 'nearly there: left as it is');
  assert.ok(pedalTilt(1, 0) < pedalTilt(0, 1) && pedalTilt(0, 1) < pedalTilt(-1, 0));
  const v = new THREE.Vector3(1, 2, 3);
  new StandFoot().blend(v);
  assert.deepEqual(v.toArray(), [1, 2, 3], 'riding: the pedal as it is');
});
