// The camera's way from one seat to the next (src/viewGlide.ts): it moves instead of cutting, and cuts where it should.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Euler, Quaternion, Vector3 } from 'three';
import { eased, GLIDE, ViewGlide } from './viewGlide.ts';

const DT = 1 / 60;
const turn = (yaw, pitch) => new Quaternion().setFromEuler(new Euler(pitch, yaw, 0, 'YXZ'));
const FOOT = { at: new Vector3(2, 1.9, 0), turn: turn(Math.PI / 2, -0.1) };
const CAR = { at: new Vector3(0, 2.9, 6.5), turn: turn(0, -0.22) };
/** On foot for a few frames, then in `seat` for `s` seconds: where the camera is each frame. */
function getIn({ seat = 'car', on = true, open = () => true, there = CAR, s = 1, moving = 0 } = {}) {
  const g = new ViewGlide();
  const cam = { position: new Vector3(), quaternion: new Quaternion() };
  const put = (p, dz = 0) => (cam.position.copy(p.at).add(new Vector3(0, 0, dz)), cam.quaternion.copy(p.turn));
  for (let i = 0; i < 5; i++) { put(FOOT); g.step(cam, DT, 'foot', on, open); }
  const way = [];
  for (let i = 0; i < s / DT; i++) {
    put(there, -moving * i * DT);
    const want = cam.position.clone();
    g.step(cam, DT, seat, on, open);
    way.push({ at: cam.position.clone(), turn: cam.quaternion.clone(), left: cam.position.distanceTo(want) });
  }
  return way;
}

test('the way is off at once, half done in a fifth of a second, and ends where it should', () => {
  assert.equal(eased(0), 0);
  assert.equal(eased(1), 1);
  assert.ok(Math.abs(eased(0.2 / GLIDE.time) - 0.5) < 0.05, `${eased(0.2 / GLIDE.time)}`);
  for (let u = 0; u < 1; u += 0.01) assert.ok(eased(u + 0.01) >= eased(u));
});

test('into a car the camera never jumps: under a metre and five degrees a frame, and no roll on the way', () => {
  const way = getIn();
  const all = FOOT.at.distanceTo(CAR.at);
  let was = FOOT;
  for (const f of way) {
    assert.ok(f.at.distanceTo(was.at) < all * 0.06, `${f.at.distanceTo(was.at)} of ${all}`);
    assert.ok(f.turn.angleTo(was.turn) < 0.09, `${f.turn.angleTo(was.turn)}`); // 90 degrees in all
    was = f;
    assert.ok(Math.abs(new Euler().setFromQuaternion(f.turn, 'YXZ').z) < 0.02);
  }
  assert.ok(way[0].at.distanceTo(FOOT.at) < 0.1);
  assert.equal(way.at(-1).left, 0);
  assert.ok(way[13].turn.angleTo(CAR.turn) < 0.75 && way.at(-1).turn.angleTo(CAR.turn) < 1e-6);
});

test('into the helicopter, its camera 18 m off, it takes a little longer and still never jumps', () => {
  const way = getIn({ seat: 'heli', there: { at: new Vector3(0, 11, 15.5), turn: turn(0, -0.6) }, s: 1.4 });
  let was = FOOT.at;
  for (const f of way) {
    assert.ok(f.at.distanceTo(was) < 0.9, `${f.at.distanceTo(was)}`);
    was = f.at;
  }
  assert.ok(way[48].left > 0.01 && way.at(-1).left === 0);
});

test('driving off at once it catches the car up', () => {
  const way = getIn({ moving: 6 });
  assert.ok(way[20].left < 6 && way.at(-1).left === 0);
});

test('it cuts through a wall, to somewhere else, with no seat, and with the setting off', () => {
  for (const o of [{ open: () => false }, { there: { at: new Vector3(80, 3, 0), turn: CAR.turn } }, { seat: '' }, { on: false }]) {
    assert.equal(getIn(o)[0].left, 0, JSON.stringify(o));
  }
});
