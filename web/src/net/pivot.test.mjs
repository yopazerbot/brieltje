// Turning round on the run (src/net/pivot.ts): when it begins, on which foot, how long it takes, and what is no such turn.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Pivot, PIVOT } from './pivot.ts';
import { footStep, ownStep } from '../footMove.ts';
import { facing } from '../footView.ts';

const DT = 1 / 60;
/**
 * Someone on foot as the game moves and turns them (footMove.ts, footView.ts), the figure's speed eased as world/footCam.ts
 * gives it: `keys(frame)` the way they want to go (a yaw) or null, at `speed`. The pivot's state after each frame.
 */
function go(frames, keys, speed = 3.5, { phase = 0.1, free = true, own = false, stops = true } = {}) {
  const v = { x: 0, z: 0 };
  const e = { x: 0, z: 0 };
  const spin = { v: 0, to: NaN };
  const pivot = new Pivot();
  let yaw = 0;
  let p = phase;
  const at = { x: 0, z: 0 };
  const out = [];
  for (let i = 0; i < frames; i++) {
    const way = keys(i);
    if (own) ownStep(v, way === null ? 0 : -Math.sin(way) * speed, way === null ? 0 : -Math.cos(way) * speed, DT, 1);
    else footStep(v, way === null ? 0 : -Math.sin(way) * speed, way === null ? 0 : -Math.cos(way) * speed, DT, speed / 1.4);
    at.x += v.x * DT;
    at.z += v.z * DT;
    const k = 1 - Math.exp(-DT * 12);
    e.x += (v.x - e.x) * k;
    e.z += (v.z - e.z) * k;
    yaw = facing(yaw, 0, e.x, e.z, false, DT, spin, way);
    const began = pivot.step(DT, { vx: e.x, vz: e.z, yaw, free, phase: p, stops: stops && way === null });
    p = pivot.on ? pivot.phase : (p + (Math.hypot(e.x, e.z) * DT) / 2.6) % 1;
    out.push({ i, began, on: pivot.on, foot: pivot.foot, w: pivot.weight, done: pivot.done, goes: Math.hypot(e.x, e.z), x: pivot.x, z: pivot.z, round: pivot.round, phase: p, at: { ...at } });
  }
  return out;
}
const back = (at) => (i) => (i < at ? 0 : Math.PI - 0.001);

test('turning right round at a sprint and at a jog: it begins within four frames of the key, once', () => {
  for (const speed of [3.5, 2.45]) {
    const outs = go(140, back(60), speed);
    const began = outs.filter((o) => o.began);
    assert.equal(began.length, 1, `${speed} m/s`);
    assert.ok(began[0].i >= 60 && began[0].i <= 64, `${speed} m/s: frame ${began[0].i - 60} after the key`);
    assert.ok(began[0].z > 0.99, 'the new way is back');
    const last = outs.filter((o) => o.on).at(-1).i;
    assert.ok((last - began[0].i) * DT <= PIVOT.time + DT, 'over in time');
    assert.ok(Math.max(...outs.map((o) => o.w)) > 0.95 && outs.at(-1).w === 0, 'down into it and up again');
  }
});

test('seen from behind they brake softer: it waits until they do, and the foot they turn on is not left behind before they stand', () => {
  for (const speed of [3.5, 2.45]) for (const phase of [0.1, 0.35, 0.6, 0.85]) {
    const outs = go(140, back(60), speed, { own: true, phase }), began = outs.filter((o) => o.began);
    assert.equal(began.length, 1, `${speed} m/s`);
    const { i, goes, at } = began[0];
    assert.ok(goes <= 0.8 * speed + 1e-9 && goes > 0.3 && i <= 72, `${speed} m/s: ${goes.toFixed(2)} m/s, frame ${i - 60} after the key`);
    const on = outs.filter((o) => o.on), furthest = Math.max(...on.map((o) => Math.hypot(o.at.x - at.x, o.at.z - at.z)));
    assert.ok(furthest < PIVOT.reach, `${speed} m/s: ${furthest.toFixed(2)} m on from where it began`);
  }
});

test('nor does a heavy gun keep them from it, that slows their run (weapon.ts WEIGHT)', () => {
  for (const weight of [0.94, 0.87, 0.8]) for (const phase of [0.1, 0.35, 0.6, 0.85]) {
    const outs = go(140, back(60), 2.45 * weight, { own: true, phase });
    assert.equal(outs.filter((o) => o.began).length, 1, `${(2.45 * weight).toFixed(2)} m/s, stride at ${phase}`);
  }
});

test('no such turn: setting off, stopping, a bend, a turn to the side, turning on the spot, walking', () => {
  const none = (name, keys, speed, over) => assert.ok(!go(180, keys, speed, over).some((o) => o.began), name);
  none('setting off', () => 0);
  none('a stop', (i) => (i < 60 ? 0 : null));
  none('a long bend', (i) => (i < 40 ? 0 : (i - 40) * 0.04));
  none('to the side', (i) => (i < 60 ? 0 : Math.PI / 2));
  none('a little back', (i) => (i < 60 ? 0 : 1.7));
  none('from standing', (i) => (i < 60 ? null : Math.PI));
  none('walking', back(60), 1.4);
  none('walking, seen from behind', back(60), 1.4, { own: true });
  none('not on its feet', back(60), 3.5, { free: false });
  // A tap back, let go again: the turn began as they stood, half a second on their toes. (Without `stops` it still does.)
  const tap = (i) => (i < 60 ? 0 : i < 63 ? Math.PI - 0.001 : null);
  none('a tap back and nothing more', tap, 2.45, { own: true });
  assert.ok(go(180, tap, 2.45, { own: true, stops: false }).some((o) => o.began), 'the tap is one that would');
});

test('it turns on the foot that bears it or comes down next, and leaves the other one ahead', () => {
  for (let k = 0; k < 20; k++) {
    const outs = go(120, back(60), 3.5, { phase: k / 20 });
    const b = outs.find((o) => o.began);
    const before = outs[b.i - 1].phase;
    const want = before >= 0.28 && before < 0.78 ? 1 : -1;
    assert.equal(b.foot, want, `stride at ${before.toFixed(2)}`);
    const end = outs.filter((o) => o.on).at(-1);
    const to = b.foot > 0 ? PIVOT.right : PIVOT.left;
    // On to the place where it pushes off behind, at most two thirds of a stride on, never backwards.
    const ahead = (((to - before) % 1) + 1) % 1;
    assert.ok(ahead > 0.1 && ahead < 0.7, `${ahead.toFixed(2)} of a stride on`);
    assert.ok(Math.abs(end.phase - to) < 0.06, `ends at ${end.phase.toFixed(2)}, not ${to}`);
    let was = before;
    for (const o of outs.filter((q) => q.on)) {
      const d = (((o.phase - was + 0.5) % 1) + 1) % 1 - 0.5;
      assert.ok(d > -1e-9 && d < 0.075, `a step of ${d.toFixed(3)}`);
      was = o.phase;
    }
  }
});

test('the foot it turns on left too far behind lets go', () => {
  const outs = new Pivot();
  const feed = (vz, yaw) => outs.step(DT, { vx: 0, vz, yaw, free: true, phase: 0.1 });
  for (let i = 0; i < 40; i++) feed(-3.5, 0);
  for (let i = 1; i < 6; i++) feed(-3.5 + i * 0.5, i * 0.08);
  assert.ok(outs.on);
  outs.trails(0.1); // where it came down
  assert.ok(outs.on && outs.done < 0.1);
  for (let i = 6; i < 11; i++) {
    outs.trails(0.4);
    feed(-3.5 + i * 0.5, i * 0.08);
  }
  assert.ok(outs.on && outs.done > 0.4);
  outs.trails(PIVOT.reach);
  assert.ok(!outs.on && outs.done === 1);
});

test('the foot it turns on came down ahead, so it is behind from the start: the stride goes on evenly all the same', () => {
  for (const speed of [3.5, 2.45]) for (const ahead of [0, 0.15, 0.3, 0.45]) {
    const pivot = new Pivot(), v = { x: 0, z: 0 }, e = { x: 0, z: 0 }, spin = { v: 0, to: NaN };
    let yaw = 0, p = 0.3, z = 0, foot = 0, most = 0, frames = 0;
    for (let i = 0; i < 120; i++) {
      const way = back(60)(i);
      footStep(v, -Math.sin(way) * speed, -Math.cos(way) * speed, DT, speed / 1.4);
      z += v.z * DT;
      for (const k of ['x', 'z']) e[k] += (v[k] - e[k]) * (1 - Math.exp(-DT * 12));
      yaw = facing(yaw, 0, e.x, e.z, false, DT, spin, way);
      const was = p;
      if (pivot.step(DT, { vx: e.x, vz: e.z, yaw, free: true, phase: p })) foot = z - ahead;
      p = pivot.on ? pivot.phase : (p + (Math.abs(e.z) * DT) / 2.6) % 1;
      if (pivot.on) {
        frames++;
        most = Math.max(most, ((((p - was + 0.5) % 1) + 1) % 1) - 0.5);
        pivot.trails((z - foot) * pivot.z);
      }
    }
    assert.ok(most > 0 && most < 0.075, speed + ' m/s, the foot ' + ahead + ' m ahead: ' + most.toFixed(3) + ' of a stride in a frame');
    assert.ok(frames > 8, 'over in ' + frames + ' frames');
  }
});
