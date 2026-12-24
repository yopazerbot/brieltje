// The weight of the camera behind you, the knocks to the view and the gun's climb (src/camWeight.ts): how far each goes,
// how soon it is gone, and what it never does (a step to the side, a move with the setting off, a turn of the aim).
import test from 'node:test';
import assert from 'node:assert/strict';
import { CamWeight, Climb, RISE_S, WEIGHT, power } from './camWeight.ts';
import { footStep } from './footMove.ts';
import WEAPONS from '../shared/weapons.json' with { type: 'json' };

const DEG = Math.PI / 180;
const DT = 1 / 60;
const KEYS = ['up', 'back', 'pitch', 'yaw', 'roll', 'fov'];
const afoot = (over = {}) => ({ behind: 1, vx: 0, vz: 0, yaw: 0, grounded: true, hips: 1, aim: 0, scoped: false, room: 1, ...over });
/** `frames` of 1/60 s, the feed made from the frame's number; what came out of each. */
function run(cam, frames, feed) {
  const outs = [];
  for (let i = 0; i < frames; i++) {
    cam.step(DT, feed(i));
    outs.push({ ...cam.out });
  }
  return outs;
}
/** A runner's speed as it builds up and stops on foot (footMove.ts), straight on (yaw 0 looks to -z). */
function runner(sprintFrames) {
  const v = { x: 0, z: 0 };
  return (i) => {
    footStep(v, 0, i < sprintFrames ? -3.5 : 0, DT, 1);
    return afoot({ vx: v.x, vz: v.z });
  };
}
const most = (outs, k) => outs.reduce((a, o) => (Math.abs(o[k]) > Math.abs(a) ? o[k] : a), 0);

test('Camera movement Off is still: a sprint, a landing, a shot, a blow and a blast move nothing', () => {
  const cam = new CamWeight();
  cam.strength = 0;
  const go = runner(60);
  const outs = run(cam, 120, (i) => {
    if (i === 20) cam.land(8);
    if (i === 25) cam.shot(0.05, 1);
    if (i === 30) cam.blow(-1, 1, 1);
    if (i === 35) cam.quake(1);
    return { ...go(i), hips: 1 + 0.05 * Math.sin(i) };
  });
  for (const o of outs) for (const k of KEYS) assert.equal(o[k] + 0, 0);
});

test('setting off it falls back, stopping it comes up, and at an even run it hangs still', () => {
  const cam = new CamWeight();
  const outs = run(cam, 260, runner(130)).map((o) => o.back);
  const start = Math.max(...outs.slice(0, 60));
  assert.ok(start > 0.15 && start <= WEIGHT.drag.back + 1e-9, `back ${(start * 100).toFixed(1)} cm at a sprint's start`);
  assert.ok(Math.abs(outs[125]) < 0.005, `at an even run ${(outs[125] * 100).toFixed(2)} cm`);
  const stop = Math.min(...outs.slice(130, 200));
  assert.ok(stop < -0.12 && stop >= -WEIGHT.drag.near - 1e-9, `up ${(stop * 100).toFixed(1)} cm at a stop`);
  assert.ok(Math.abs(outs.at(-1)) < 0.003, 'and it settles');
  // No step longer than a centimetre and a half in a frame: it glides.
  for (let i = 1; i < outs.length; i++) assert.ok(Math.abs(outs[i] - outs[i - 1]) < 0.015, `frame ${i}`);
});

test('turning the view on the run is not felt, and sideways it never moves', () => {
  const cam = new CamWeight();
  run(cam, 200, () => afoot({ vz: -3 }));
  const outs = run(cam, 60, (i) => afoot({ vz: -3, yaw: i * 0.1 }));
  for (const o of outs) assert.ok(Math.abs(o.back) < 1e-3 && Math.abs(o.roll) < 1e-6);
  const side = run(new CamWeight(), 60, () => afoot({ vx: 2.5 }));
  for (const o of side) assert.ok(Math.abs(o.back) < 1e-9, 'a sidestep: nothing back or ahead');
  assert.ok(!('side' in side[0]), 'there is no sideways at all');
});

test('its back to a wall it does not fall into it, and it may still come nearer', () => {
  const cam = new CamWeight();
  const outs = run(cam, 200, (i) => ({ ...runnerAt(i), room: 0 }));
  function runnerAt(i) {
    return afoot({ vz: i < 80 ? -3.5 : 0 });
  }
  assert.ok(outs.every((o) => o.back <= 0));
  assert.ok(Math.min(...outs.map((o) => o.back)) < -0.04);
});

test('a landing: a jump gives 5 to 9 cm and is over in 0.4 s, a high fall more, never past 16 cm', () => {
  const jump = new CamWeight();
  jump.land(Math.sqrt(2 * 9.81 * 0.5));
  const outs = run(jump, 60, () => afoot());
  const low = Math.min(...outs.map((o) => o.up));
  assert.ok(low < -0.05 && low > -0.09, `${(low * 100).toFixed(1)} cm`);
  const nod = Math.min(...outs.map((o) => o.pitch)) / DEG;
  assert.ok(nod < -0.8 && nod > -1.5, `${nod.toFixed(2)} degrees`);
  assert.ok(outs.slice(24).every((o) => Math.abs(o.up) < 0.2 * -low), 'over in 0.4 s');
  const at = outs.findIndex((o) => o.up === low);
  assert.ok(at >= 2 && at <= 7, `deepest after ${at + 1} frames`);
  const fall = new CamWeight();
  fall.land(14);
  const deep = Math.min(...run(fall, 60, () => afoot()).map((o) => o.up));
  assert.ok(deep < -0.1 && deep >= -WEIGHT.land.dipMost - 0.005, `${(deep * 100).toFixed(1)} cm`);
});

test('on the run it rides a third of your bounce; standing it only breathes, deeper after a long sprint', () => {
  const cam = new CamWeight();
  const bounce = (i) => 1 + 0.04 * Math.sin(i * DT * Math.PI * 2 * 3);
  const running = run(cam, 240, (i) => afoot({ vz: -3.5, hips: bounce(i) })).slice(120);
  const swing = Math.max(...running.map((o) => o.up)) - Math.min(...running.map((o) => o.up));
  assert.ok(swing > 0.02 && swing < 0.035, `${(swing * 100).toFixed(1)} cm up and down`);
  // The hips lowered in a crouch or a landing are no bounce: never past the most.
  const deep = run(new CamWeight(), 40, (i) => afoot({ vz: -3.5, hips: i < 20 ? 1 : 0.5 }));
  assert.ok(deep.every((o) => Math.abs(o.up) <= WEIGHT.bounce.most + WEIGHT.breath.tired.up));
  const still = run(new CamWeight(), 600, (i) => afoot({ hips: bounce(i) })).slice(60).map((o) => o.up);
  assert.ok(Math.max(...still) > 0.003 && Math.max(...still) < 0.0045, 'a breath, not the bounce');
  const spent = new CamWeight();
  run(spent, 700, () => afoot({ vz: -3.5 }));
  const panting = run(spent, 160, () => afoot()).slice(40).map((o) => o.up);
  assert.ok(Math.max(...panting) > 0.005, `${(Math.max(...panting) * 1000).toFixed(1)} mm out of breath`);
});

test('a sprint widens the view, eased; walking and jogging do not', () => {
  const cam = new CamWeight();
  const outs = run(cam, 90, () => afoot({ vz: -3.5 })).map((o) => o.fov);
  assert.ok(Math.abs(outs.at(-1) - WEIGHT.run.fov) < 1e-3);
  assert.ok(outs[5] < WEIGHT.run.fov * 0.3 && outs.every((v, i) => !i || v >= outs[i - 1] - 1e-12), 'in steadily');
  assert.ok(run(new CamWeight(), 90, () => afoot({ vz: -2.45 })).every((o) => o.fov === 0));
});

test('it leans into a long bend on the run only, half a degree at most', () => {
  const bend = (v, rate) => (i) => afoot({ vx: -v * Math.sin(i * DT * rate), vz: -v * Math.cos(i * DT * rate), yaw: i * DT * rate });
  const left = run(new CamWeight(), 120, bend(3.5, 1.5)).at(-1).roll / DEG;
  assert.ok(left > 0.2 && left <= WEIGHT.lean.most + 1e-9, `${left.toFixed(2)} degrees to the left in a bend to the left`);
  const right = run(new CamWeight(), 120, bend(3.5, -1.5)).at(-1).roll / DEG;
  assert.ok(Math.abs(right + left) < 1e-6);
  assert.ok(Math.abs(run(new CamWeight(), 120, bend(1.4, 1.5)).at(-1).roll) < 1e-9, 'walking: none');
});

test('a shot pushes it by the gun, is gone within a quarter second, and held fire does not pile up', () => {
  const peak = (w) => {
    const cam = new CamWeight();
    cam.shot(WEAPONS[w].kick, 1);
    return run(cam, 30, () => afoot());
  };
  const [rifle, pistol, shotgun] = ['rifle', 'pistol', 'shotgun'].map((w) => most(peak(w), 'back'));
  assert.ok(rifle > 0.01 && rifle < pistol && pistol < shotgun && shotgun < 0.05, `${[rifle, pistol, shotgun].map((v) => (v * 100).toFixed(1))} cm`);
  const outs = peak('shotgun');
  assert.ok(outs.findIndex((o) => o.back === shotgun) <= 3, 'at its furthest within 4 frames');
  assert.ok(Math.abs(outs[14].back) < 0.05 * shotgun && Math.abs(outs[14].roll) < 0.1 * DEG, 'gone after a quarter second');
  assert.ok(most(outs, 'fov') > 0.015 && Math.abs(most(outs, 'roll')) < 0.7 * DEG);
  const held = new CamWeight();
  const burst = run(held, 180, (i) => {
    if (i % 6 === 0) held.shot(WEAPONS.rifle.kick, 1);
    return afoot();
  });
  assert.ok(most(burst, 'back') < 1.5 * rifle, `${(most(burst, 'back') * 100).toFixed(1)} cm held`);
  // Through a scope the picture is the scope's (ui/scope.ts): nothing here.
  const scoped = new CamWeight();
  scoped.shot(WEAPONS.sniper.kick, 1);
  assert.equal(most(run(scoped, 20, () => afoot({ scoped: true, aim: 1 })), 'back'), 0);
  assert.ok(power(0.12) <= 1.3 && power(0) === 0);
});

test('a blow throws the view back from the front and over from the side, harder the harder', () => {
  const hit = (ahead, right, hard) => {
    const cam = new CamWeight();
    cam.blow(ahead, right, hard);
    return run(cam, 40, () => afoot());
  };
  assert.ok(most(hit(-1, 0, 1), 'pitch') > 1 * DEG, 'from the front: up');
  assert.ok(most(hit(0, 1, 1), 'roll') < -0.9 * DEG, 'pushed to the right: over to the right');
  assert.ok(Math.abs(most(hit(-1, 0, 0.2), 'pitch')) < 0.3 * DEG, 'a light one hardly');
  assert.ok(Math.abs(hit(-1, 0, 1).at(-1).pitch) < 0.02 * DEG);
});

test('a blast shakes and dies away; the hardest counts; a view that shakes itself is left to it', () => {
  const cam = new CamWeight();
  cam.quake(0.4);
  cam.quake(1);
  cam.quake(0.2);
  assert.equal(cam.shake, 1);
  const outs = run(cam, 120, () => null);
  assert.ok(Math.abs(most(outs, 'pitch')) > 0.6 * DEG && Math.abs(most(outs, 'pitch')) < 1.4 * DEG);
  assert.ok(Math.abs(most(outs.slice(60), 'pitch')) < 0.04 * DEG, 'gone after a second');
  const own = new CamWeight();
  own.quake(1);
  own.step(DT, null, false);
  for (const k of KEYS) assert.equal(own.out[k] + 0, 0);
  assert.ok(own.shake < 1 && own.shake > 0.9);
});

/** In a vehicle for `s` seconds on a road that shakes so; what came out of each frame. */
function drive(s, road, { strength = 1, inside = false, each = () => {} } = {}) {
  const cam = new CamWeight();
  cam.strength = strength;
  const outs = [];
  for (let i = 0; i < s * 60; i++) {
    cam.road = typeof road === 'function' ? road(i) : road;
    each(cam, i);
    cam.step(DT, null, !inside);
    outs.push({ ...cam.out });
  }
  return outs;
}
const rms = (outs, k) => Math.sqrt(outs.reduce((a, o) => a + o[k] * o[k], 0) / outs.length);

test('a rough road shakes the view in a vehicle, millimetres of it; a smooth one hardly; from inside less; Off not at all', () => {
  const rough = drive(4, { hard: 1, rate: 8 }), smooth = drive(4, { hard: 0.08, rate: 11 });
  assert.ok(Math.abs(most(rough, 'up')) <= WEIGHT.road.up + 1e-9 && rms(rough, 'up') > 0.003, `${rms(rough, 'up')}`);
  assert.ok(Math.abs(most(rough, 'pitch')) <= WEIGHT.road.pitch * DEG + 1e-9);
  assert.ok(rms(smooth, 'up') < rms(rough, 'up') * 0.12);
  assert.ok(rms(drive(4, { hard: 1, rate: 8 }, { inside: true }), 'pitch') < rms(rough, 'pitch') * 0.5);
  assert.equal(most(drive(2, { hard: 1, rate: 8 }, { strength: 0 }), 'up'), 0);
  assert.equal(most(rough, 'yaw'), 0);
  // No jump from one frame to the next: under a third of a hundredth of a metre.
  for (let i = 1; i < rough.length; i++) assert.ok(Math.abs(rough[i].up - rough[i - 1].up) < 0.0066);
});

test('off the ground, and out of the vehicle, the road is gone within half a second', () => {
  const outs = drive(3, (i) => (i < 90 ? { hard: 1, rate: 8 } : null));
  assert.ok(Math.abs(most(outs.slice(90 + 45), 'up')) < 0.0003);
  assert.equal(outs.at(-1).up, 0);
});

test('a joint in the slabs: one nod of a tenth of a degree, gone in a quarter of a second; the skids on the ground four times that at most', () => {
  const one = drive(1, null, { each: (c, i) => i === 10 && c.joint(1) });
  assert.ok(Math.abs(most(one, 'pitch')) > 0.06 * DEG && Math.abs(most(one, 'pitch')) < 0.1 * DEG);
  assert.ok(most(one, 'up') < -0.003 && most(one, 'up') > -0.0055);
  assert.ok(Math.abs(most(one.slice(27), 'up')) < 0.0008);
  const down = drive(1, null, { each: (c, i) => i === 10 && c.joint(9) });
  assert.ok(most(down, 'up') > -0.022);
});

test('the climb of a shot: all of it, over about three frames, before the next one leaves', () => {
  for (const dt of [1 / 30, 1 / 60, 1 / 144, 1 / 240]) {
    const c = new Climb();
    c.add(0.02, -0.004);
    let pitch = 0;
    let yaw = 0;
    let t = 0;
    let first = 0;
    while (t < RISE_S + dt) {
      const turn = c.take(dt);
      if (!t) first = turn.pitch;
      pitch += turn.pitch;
      yaw += turn.yaw;
      t += dt;
    }
    assert.ok(Math.abs(pitch - 0.02) < 1e-12 && Math.abs(yaw + 0.004) < 1e-12, `all of it at ${Math.round(1 / dt)} a second`);
    if (dt === 1 / 60) assert.ok(first > 0.5 * 0.02 && first < 0.65 * 0.02, 'the most of it at once, not all');
    assert.deepEqual(c.take(dt), { pitch: 0, yaw: 0 });
  }
  const fastest = Math.min(...Object.values(WEAPONS).map((w) => w.delay));
  assert.ok(RISE_S <= fastest / 2, 'the next shot leaves with the aim it had');
  const c = new Climb();
  c.add(1, 1);
  c.clear();
  assert.deepEqual(c.take(1), { pitch: 0, yaw: 0 });
});
