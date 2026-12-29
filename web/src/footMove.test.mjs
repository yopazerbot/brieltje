// How your speed on foot follows the keys (src/footMove.ts): the build-up, the stop, turning, and never faster than
// the pace the keys ask for (the server's bound on running, server/game.mjs RUN_SPEED, is never in reach).
import test from 'node:test';
import assert from 'node:assert/strict';
import { OVER, SIDE, footStep, overWay, ownStep, roundsIn, sprintShare, stopsIn } from './footMove.ts';

const WALK = 1.4;
const SPRINT = 3.5;
/** Frames of `dt` until `done(v)`, going for (tx, tz); returns [seconds, metres along x, v]. */
function until(v, tx, tz, dt, done, scale = 1) {
  let t = 0;
  let d = 0;
  for (let i = 0; i < 10000 && !done(v); i++) {
    footStep(v, tx, tz, dt, scale);
    t += dt;
    d += v.x * dt;
  }
  return [t, d, v];
}

test('the build-up: walking pace in 0.2 s, a sprint from standing in 0.4 s, at any frame rate', () => {
  for (const hz of [30, 60, 144]) {
    const dt = 1 / hz;
    const [walk] = until({ x: 0, z: 0 }, WALK, 0, dt, (v) => v.x >= WALK - 1e-9);
    assert.ok(Math.abs(walk - 0.2) <= dt + 1e-9, `walking pace at ${hz} Hz in ${walk.toFixed(3)} s`);
    const [run] = until({ x: 0, z: 0 }, SPRINT, 0, dt, (v) => v.x >= SPRINT - 1e-9);
    assert.ok(Math.abs(run - 0.4) <= dt + 1e-9, `a sprint at ${hz} Hz in ${run.toFixed(3)} s`);
  }
});

test('a stop is quicker than a start and ends at exactly nought: nobody slides', () => {
  const dt = 1 / 60;
  const [fromWalk, walkDist] = until({ x: WALK, z: 0 }, 0, 0, dt, (v) => v.x === 0 && v.z === 0);
  assert.ok(Math.abs(fromWalk - 0.15) <= dt + 1e-9, `from walking in ${fromWalk.toFixed(3)} s`);
  assert.ok(walkDist < 0.12, `from walking within ${walkDist.toFixed(3)} m`);
  const [fromSprint, sprintDist] = until({ x: SPRINT, z: 0 }, 0, 0, dt, (v) => v.x === 0 && v.z === 0);
  assert.ok(Math.abs(fromSprint - 0.3) <= dt + 1e-9, `from a sprint in ${fromSprint.toFixed(3)} s`);
  assert.ok(sprintDist > 0.4 && sprintDist < 0.5, `from a sprint within ${sprintDist.toFixed(3)} m`);
  // How far that is, known as the key comes up (the feet are set down there: net/swat.ts HALT).
  for (const speed of [WALK, 2.45, SPRINT]) {
    const [, dist] = until({ x: speed, z: 0 }, 0, 0, 0.001, (v) => v.x === 0 && v.z === 0);
    assert.ok(Math.abs(stopsIn(speed) - dist) < 0.005, `${speed}: ${stopsIn(speed).toFixed(3)} for ${dist.toFixed(3)} m`);
  }
  assert.equal(stopsIn(0), 0);
  // Standing, nothing moves.
  const still = { x: 0, z: 0 };
  for (let i = 0; i < 600; i++) footStep(still, 0, 0, dt, 1);
  assert.deepEqual(still, { x: 0, z: 0 });
});

test('turning at walking pace stays crisp; left to right and back is as quick as it was', () => {
  const dt = 1 / 60;
  // Right to left at walking pace: today's (a rate of 12 per second) took 0.31 s to 95 %.
  const [flip] = until({ x: WALK, z: 0 }, -WALK, 0, dt, (v) => v.x <= -0.95 * WALK);
  assert.ok(flip < 0.36, `right to left in ${flip.toFixed(3)} s`);
  // A quarter turn: the old way's speed is gone in a stop's time, the new one there in a start's.
  const [quarter, , q] = until({ x: WALK, z: 0 }, 0, WALK, dt, (v) => v.x === 0 && v.z >= WALK - 1e-9);
  assert.ok(quarter <= 0.2 + dt, `a quarter turn in ${quarter.toFixed(3)} s`);
  assert.equal(q.x, 0);
  // Turning the view a little each frame at walking pace (a mouse sweep of 180 degrees a second): the speed keeps up.
  const v = { x: 0, z: -WALK };
  let worst = 0;
  for (let i = 0; i < 120; i++) {
    const a = (i * Math.PI) / 60;
    footStep(v, -Math.sin(a) * WALK, -Math.cos(a) * WALK, dt, 1);
    const lag = Math.acos(Math.max(-1, Math.min(1, (v.x * -Math.sin(a) + v.z * -Math.cos(a)) / Math.hypot(v.x, v.z))));
    worst = Math.max(worst, lag);
  }
  assert.ok(worst < (6 * Math.PI) / 180, `the way you go lags the view by at most ${((worst * 180) / Math.PI).toFixed(1)} degrees`);
});

test('never faster than the larger of where you were and where the keys go (so never past the top pace)', () => {
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let n = 0; n < 20000; n++) {
    const v = { x: (rnd() - 0.5) * 7, z: (rnd() - 0.5) * 7 };
    const a = rnd() * 2 * Math.PI;
    const want = rnd() * SPRINT;
    const was = Math.hypot(v.x, v.z);
    const dt = [1 / 144, 1 / 60, 1 / 30, 0.25][n % 4];
    footStep(v, Math.cos(a) * want, Math.sin(a) * want, dt, 1, n % 3 === 0);
    assert.ok(Math.hypot(v.x, v.z) <= Math.max(want, was) + 1e-9);
  }
});

test('in the air: the speed kept, a quarter of the steering, a standing jump still nudged onto a ledge', () => {
  const dt = 1 / 60;
  const AIRTIME = 0.633; // s in a jump of 0.5 m (player.ts JUMP_HEIGHT)
  const frames = Math.round(AIRTIME / dt);
  // No keys: the speed you left the ground with, all the way.
  const v = { x: SPRINT, z: 0 };
  for (let i = 0; i < frames; i++) footStep(v, 0, 0, dt, 1, true);
  assert.deepEqual(v, { x: SPRINT, z: 0 });
  // A running jump, the view turned a quarter round at once: the way you go turns far less than the view.
  const turn = { x: SPRINT, z: 0 };
  for (let i = 0; i < frames; i++) footStep(turn, 0, SPRINT, dt, 1, true);
  const turned = (Math.atan2(turn.z, turn.x) * 180) / Math.PI;
  assert.ok(turned > 30 && turned < 60, `a running jump turned ${turned.toFixed(1)} degrees of 90`);
  // On the ground the same turn is done in that time.
  const ground = { x: SPRINT, z: 0 };
  for (let i = 0; i < frames; i++) footStep(ground, 0, SPRINT, dt, 1, false);
  assert.ok(ground.x === 0 && ground.z > 0.95 * SPRINT);
  // A standing jump with the walk key down: forward far enough to land on a ledge in front of you.
  const stand = { x: 0, z: 0 };
  let d = 0;
  for (let i = 0; i < frames; i++) {
    footStep(stand, WALK, 0, dt, 1, true);
    d += stand.x * dt;
  }
  assert.ok(d > 0.25 && d < 0.6, `a standing jump goes ${d.toFixed(3)} m forward`);
});

test('the full sprint only within 45 degrees of ahead, 70 % of it sideways and backwards, smooth on a stick', () => {
  const pace = (x, y) => 1.4 * (1 + 1.5 * sprintShare(x, y));
  assert.equal(pace(0, 1), SPRINT);
  assert.equal(pace(1, 1), SPRINT, 'forward and right on the keys: a full sprint');
  assert.equal(pace(-0.7, 0.7), SPRINT);
  for (const [x, y] of [[1, 0], [-1, 0], [0, -1], [0.7, -0.7], [-0.3, -1]]) assert.ok(Math.abs(pace(x, y) - 0.7 * SPRINT) < 1e-9, `${x}, ${y}`);
  // The stick's tilt doesn't change the share (half tilt is half of the pace that way); no step anywhere round it.
  assert.equal(sprintShare(0.2, 0.2), sprintShare(1, 1));
  let last = sprintShare(0, 1);
  for (let a = 0; a <= Math.PI; a += 0.001) {
    const s = sprintShare(Math.sin(a), Math.cos(a));
    assert.ok(s <= last + 1e-12 && last - s < 0.002, `smooth and never more further round (${a.toFixed(3)} rad)`);
    last = s;
  }
  // Mid-way round (67.5 degrees) half of the way down.
  assert.ok(Math.abs(sprintShare(Math.sin((3 * Math.PI) / 8), Math.cos((3 * Math.PI) / 8)) - (1 + SIDE) / 2) < 1e-6);
  assert.equal(sprintShare(0, 0), 1);
});

test('the rates follow the walking speed and the admin\'s turbo: the same times at any pace', () => {
  const dt = 1 / 60;
  const [t] = until({ x: 0, z: 0 }, WALK * 15, 0, dt, (v) => v.x >= WALK * 15 - 1e-9, 15);
  assert.ok(Math.abs(t - 0.2) <= dt + 1e-9, `turbo walking pace in ${t.toFixed(3)} s`);
});

/** `ownStep` for `secs` from `v`, going for (tx, tz): the speeds after each picture, and how far they got (m). */
function own(v, tx, tz, secs, hz = 60) {
  const speeds = [];
  let d = 0;
  for (let i = 0; i < Math.round(secs * hz); i++) {
    ownStep(v, tx, tz, 1 / hz, 1);
    speeds.push(Math.hypot(v.x, v.z));
    d += speeds.at(-1) / hz;
  }
  return { speeds, d };
}
const JOG = 2.45;

test('seen from behind a body has weight: off within a step or two, to a stand in one long step, the same at any frame rate', () => {
  for (const hz of [30, 60, 144]) {
    const at = (speeds, secs) => speeds[Math.round(secs * hz) - 1];
    const jog = own({ x: 0, z: 0 }, JOG, 0, 1, hz).speeds, sprint = own({ x: 0, z: 0 }, SPRINT, 0, 1, hz).speeds, walk = own({ x: 0, z: 0 }, WALK, 0, 1, hz).speeds;
    assert.ok(at(jog, 0.1) > 0.35 && at(jog, 0.1) < 0.7, `${hz} Hz: a jog after 0.1 s ${at(jog, 0.1).toFixed(2)} m/s`);
    assert.ok(at(jog, 0.4) > 0.85 * JOG && at(jog, 0.6) > 0.97 * JOG, `${hz} Hz: ${at(jog, 0.4).toFixed(2)} after 0.4 s, ${at(jog, 0.6).toFixed(2)} after 0.6 s`);
    assert.ok(at(sprint, 0.6) > 0.95 * SPRINT, `${hz} Hz: a sprint after 0.6 s ${at(sprint, 0.6).toFixed(2)} m/s`);
    assert.ok(at(walk, 0.5) > 0.97 * WALK, `${hz} Hz: a walk after 0.5 s ${at(walk, 0.5).toFixed(2)} m/s`);
    for (const l of [jog, sprint, walk]) assert.ok(l.every((v, i) => !i || v >= l[i - 1] - 1e-9), 'faster and faster, or as fast');
    for (const [speed, secs, far] of [[WALK, 0.25, 0.16], [JOG, 0.39, 0.42], [SPRINT, 0.5, 0.74]]) {
      const { speeds, d } = own({ x: speed, z: 0 }, 0, 0, 1, hz), stood = (speeds.findIndex((v) => v === 0) + 1) / hz;
      assert.ok(Math.abs(stood - secs) < 0.04, `${hz} Hz: from ${speed} m/s to a stand in ${stood.toFixed(2)} s`);
      assert.ok(Math.abs(d - far) < 0.06, `${hz} Hz: from ${speed} m/s to a stand in ${d.toFixed(2)} m`);
    }
  }
  for (const speed of [WALK, JOG, SPRINT]) {
    const { d } = own({ x: speed, z: 0 }, 0, 0, 1, 2000);
    assert.ok(Math.abs(stopsIn(speed, true) - d) < 0.005, `${speed}: ${stopsIn(speed, true).toFixed(3)} for ${d.toFixed(3)} m`);
  }
});

test('seen from behind they run round a corner in a bend, without stopping; turning right round they stop first', () => {
  for (const pace of [JOG, SPRINT]) for (const deg of [30, 60, 90, 120]) {
    const a = (deg * Math.PI) / 180, v = { x: pace, z: 0 }, tx = Math.cos(a) * pace, tz = Math.sin(a) * pace;
    let least = pace, secs = 0;
    for (; secs < 1.5 && Math.hypot(v.x - tx, v.z - tz) > 0.05 * pace; secs += 1 / 60) {
      const was = Math.atan2(v.z, v.x);
      ownStep(v, tx, tz, 1 / 60, 1);
      least = Math.min(least, Math.hypot(v.x, v.z));
      const turned = Math.atan2(v.z, v.x) - was;
      assert.ok(turned > -1e-9 && turned < 0.2, `${deg} degrees at ${pace} m/s: ${turned.toFixed(3)} rad in one picture`);
    }
    assert.ok(least > 0.6 * pace, `${deg} degrees at ${pace} m/s: down to ${least.toFixed(2)} m/s`);
    assert.ok(secs < 0.75, `${deg} degrees at ${pace} m/s: ${secs.toFixed(2)} s`);
  }
  const { speeds } = own({ x: JOG, z: 0 }, -JOG, 0, 1);
  assert.ok(Math.min(...speeds) < 0.4 && speeds.at(-1) > 0.97 * JOG, 'right round: slowed to nought and off again');
});

test('turning right round at a run they brake over a step or two, as people do, and how far that takes is known beforehand', () => {
  for (const pace of [2, JOG, 3, SPRINT]) for (const hz of [30, 60, 144]) {
    const v = { x: pace, z: 0 }, dt = 1 / hz, { far, secs } = roundsIn(pace);
    let d = 0, t = 0;
    for (; v.x > 0 && t < 1; t += dt) {
      const was = v.x;
      ownStep(v, -pace, 0, dt, 1);
      d += ((was + Math.max(0, v.x)) / 2) * dt;
      assert.ok(Math.abs(v.z) < 1e-9, 'straight on: no bend');
    }
    assert.ok(Math.abs(t - secs) <= dt + 1 / 120, `${pace} m/s at ${hz}/s: ${t.toFixed(3)} s, said ${secs.toFixed(3)}`);
    assert.ok(Math.abs(d - far) < 0.02, `${pace} m/s at ${hz}/s: ${d.toFixed(3)} m, said ${far.toFixed(3)}`);
  }
  // Recordings of people take 0.6 to 0.8 s for all of it; a game's figure has to answer sooner.
  assert.ok(roundsIn(JOG).secs > 0.2 && roundsIn(SPRINT).secs < 0.33 && roundsIn(SPRINT).far < 0.55 && roundsIn(0).far === 0);
});

test('with weight, too, never faster than the larger of where you were and where the keys go; in the air as before', () => {
  let seed = 11;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let n = 0; n < 20000; n++) {
    const v = { x: (rnd() - 0.5) * 7, z: (rnd() - 0.5) * 7 }, was = Math.hypot(v.x, v.z), a = rnd() * 2 * Math.PI, want = rnd() < 0.1 ? 0 : rnd() * SPRINT, dt = [1 / 144, 1 / 60, 1 / 30, 0.05][n % 4];
    const tx = Math.cos(a) * want, tz = Math.sin(a) * want, w = { ...v }, air = n % 5 === 0;
    ownStep(v, tx, tz, dt, 1, air);
    assert.ok(Number.isFinite(v.x) && Number.isFinite(v.z));
    assert.ok(Math.hypot(v.x, v.z) <= Math.max(was, want) + 1e-6, `${Math.hypot(v.x, v.z)} from ${was} for ${want}`);
    if (air) {
      footStep(w, tx, tz, dt, 1, true);
      assert.deepEqual(v, w);
    }
  }
});

test('over a fence: up over its top before the body is at it, down past it, within the server\'s pace, at any height and speed', () => {
  for (const speed of [0, 1.4, 2.5, 3.5, 4.4]) for (const rise of [0.6, 0.8, 1, 1.3]) for (const thick of [0.05, 0.3, 0.5]) for (const near of [0.3, 0.6, 0.9, 1.1]) {
    if (near > 0.61 && speed < 3) continue; // from close by, unless you run at it (player.ts VAULT)
    for (const room of [9, 0.6, 0.3, 0.1]) { // how much there is beyond it for the body
    const most = overWay({ near, far: near + thick, rise, speed }).land;
    const way = overWay({ near, far: near + thick, rise, speed, land: Math.min(most, near + thick + OVER.body + room) });
    const what = `${speed} m/s at ${rise} m high, ${thick} m thick, ${near} m off, ${room} m of room`;
    assert.ok(way.land >= near + thick + OVER.body + 0.1 - 1e-9, `${what}: clear of it`);
    assert.ok(way.time < 1.05, `${what}: ${way.time.toFixed(2)} s`);
    let was = way.at(0);
    assert.ok(Math.abs(was.along) < 1e-9 && Math.abs(was.up) < 1e-9);
    for (let t = 1 / 60; t < way.time; t += 1 / 60) {
      const now = way.at(t);
      const on = (now.along - was.along) * 60;
      assert.ok(on >= -1e-9 && on < 4.55, `${what}: ${on.toFixed(2)} m/s along`);
      assert.ok(Math.abs(now.up - was.up) * 60 < 6.5, `${what}: ${((now.up - was.up) * 60).toFixed(2)} m/s up`);
      if (now.along > near - OVER.body + 0.001 && now.along < near + thick + OVER.body) assert.ok(now.up > rise - 0.5, `${what}: ${(rise - now.up).toFixed(2)} m under the top over it`);
      was = now;
    }
    const end = way.at(way.time + 1);
    assert.ok(Math.abs(end.along - way.land) < 1e-9 && Math.abs(end.up) < 1e-9);
    }
  }
});
