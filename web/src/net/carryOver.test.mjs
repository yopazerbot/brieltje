import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { CarryOver, comeRound } from './carryOver.ts';

// Another gun in the hands, or up from low to fire: no leap (net/carryOver.ts).
const UP = new THREE.Vector3(0, 1, 0), X = new THREE.Vector3(1, 0, 0), DT = 1 / 60;
/** A figure walking and turning, holding something first low, from frame 30 on up in front: where it is drawn, in its own frame. */
function hold(secs, fps = 60) {
  const c = new CarryOver(), rows = [], n = Math.round(1.2 * fps);
  for (let i = 0; i < n; i++) {
    const t = i / fps, root = new THREE.Quaternion().setFromAxisAngle(UP, 2 * t), at = new THREE.Vector3(3 * t, 0, -t), up = t >= 0.5;
    if (up && !rows.at(-1).up) c.start(secs);
    c.step(1 / fps);
    const own = new THREE.Quaternion().setFromAxisAngle(X, up ? 0.1 : -1.2), place = new THREE.Vector3(0.1, up ? 1.4 : 0.8, up ? -0.55 : -0.1);
    const q = root.clone().multiply(own), p = place.clone().applyQuaternion(root).add(at);
    c.turn(q, root);
    c.move(p, root, at);
    c.keep(q, p, root, at);
    const back = root.clone().invert();
    rows.push({ t, up, p: p.sub(at).applyQuaternion(back), q: back.multiply(q), place, own });
  }
  return rows;
}

test('it starts where it was and ends in its new place, no faster than the way asks', () => {
  const rows = hold(0.2), way = rows[0].place.distanceTo(rows.at(-1).place);
  let top = 0;
  for (let i = 1; i < rows.length; i++) top = Math.max(top, rows[i].p.distanceTo(rows[i - 1].p) / DT);
  assert.ok(top < (way / 0.2) * 1.55, `${top} m/s over ${way} m`);
  for (const r of rows.filter((r) => r.t < 0.5 || r.t > 0.72)) assert.ok(r.p.distanceTo(r.place) < 1e-9 && r.q.angleTo(r.own) < 1e-6);
});

test('it turns as evenly', () => {
  const rows = hold(0.2);
  for (let i = 1; i < rows.length; i++) assert.ok(rows[i].q.angleTo(rows[i - 1].q) < ((1.3 / 0.2) * 1.55) / 60, `${i}`);
});

test('the same at 30 and 144 frames a second', () => {
  const at = (fps, t) => hold(0.2, fps).find((r) => r.t >= t - 1e-9).p;
  for (const t of [0.6, 0.65]) assert.ok(Math.abs(at(120, t).y - at(60, t).y) < 0.05);
  for (const fps of [30, 144]) assert.ok(hold(0.2, fps).at(-1).p.distanceTo(new THREE.Vector3(0.1, 1.4, -0.55)) < 1e-9);
});

test('begun again halfway it goes on from where it is', () => {
  const c = new CarryOver(), root = new THREE.Quaternion(), at = new THREE.Vector3(), seen = [];
  for (let i = 0; i < 40; i++) {
    if (i === 10 || i === 16) c.start(0.2);
    c.step(DT);
    const q = new THREE.Quaternion(), p = new THREE.Vector3(0, i < 10 ? 0 : i < 16 ? 1 : 0, 0);
    c.turn(q, root), c.move(p, root, at), c.keep(q, p, root, at);
    seen.push(p.y);
  }
  for (let i = 1; i < seen.length; i++) assert.ok(Math.abs(seen[i] - seen[i - 1]) < 0.14, `${i}: ${seen[i - 1]} to ${seen[i]}`);
  assert.equal(seen.at(-1), 0);
});

test('an elbow comes round its arm bit by bit, and gets there', () => {
  const shoulder = new THREE.Vector3(2, 1.4, -1), hand = shoulder.clone().add(new THREE.Vector3(0, 0.05, 0.4)), most = 14 / 60;
  const side = shoulder.clone().add(new THREE.Vector3(0.5, 0.1, 0)), line = hand.clone().sub(shoulder).normalize();
  const bend = (p) => p.clone().addScaledVector(line, -p.dot(line)).normalize(); // the way the elbow points, seen along the arm
  let was = new THREE.Vector3(0.01, -0.28, 0.05), frames = 0, far = bend(was).angleTo(bend(side.clone().sub(shoulder)));
  assert.ok(far > 1.5, 'from under the arm to out at its side');
  while (far > 1e-3 && frames < 60) {
    const pole = side.clone();
    comeRound(shoulder, hand, pole, was, most);
    const now = bend(pole.sub(shoulder));
    assert.ok(now.angleTo(bend(was)) < most + 1e-6, `${now.angleTo(bend(was))} rad in a picture`);
    was = now.multiplyScalar(0.28);
    far = bend(was).angleTo(bend(side.clone().sub(shoulder)));
    frames++;
  }
  assert.ok(frames > 5 && frames < 9, `there after ${frames} pictures`);
});
