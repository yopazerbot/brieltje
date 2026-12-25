import assert from 'node:assert/strict';
import test from 'node:test';
import { HANG, Hang, HEFT, Heft, KILOS, LIFE, PULL, Pulls } from './armWeight.ts';

// Arms and long guns have weight (net/armWeight.ts): they stay behind, swing on, and come back to where they belong.

/** `go(t)`: how fast it goes (m/s: x, z, up) and which way it faces, for `secs` s at `fps`: every frame of a right and a left arm and of a gun. */
function ride(go, { secs = 3, fps = 60, kilos = 1, idle = 0, fore = 0.6 } = {}) {
  const pulls = new Pulls(), right = new Hang(1), left = new Hang(-1), gun = new Heft(), rows = [];
  for (let i = 0; i <= secs * fps; i++) {
    const t = i / fps, { x = 0, z = 0, up = 0, yaw = 0 } = go(t);
    pulls.step(1 / fps, x, z, up, yaw);
    right.step(1 / fps, pulls, 0.1, fore, idle, t, 0.7);
    left.step(1 / fps, pulls, 0.1, fore, idle, t, 0.7);
    gun.step(1 / fps, pulls, kilos);
    rows.push({ t, R: { along: right.along, out: right.out, elbow: right.elbow }, L: { along: left.along, out: left.out, elbow: left.elbow }, gun: { round: gun.round, tip: gun.tip, roll: gun.roll, up: gun.up, aside: gun.aside } });
  }
  return rows;
}
const most = (rows, of) => Math.max(...rows.map(of)), least = (rows, of) => Math.min(...rows.map(of));
const between = (rows, a, b) => rows.filter((r) => r.t >= a && r.t <= b);
/** From 0 to 3.5 m/s ahead (-z, facing yaw 0) in 0.15 s at t 0.5, and to a stand again at t 2 */
const run = (t) => ({ z: -3.5 * Math.max(0, Math.min(1, (t - 0.5) / 0.15, 1 - (t - 2) / 0.15)) });

test('setting off the arms stay behind, stopping they swing on, and each time a little past their place and back', () => {
  const rows = ride(run, { secs: 5 });
  for (const q of ['R', 'L']) {
    assert.ok(least(between(rows, 0.5, 0.9), (r) => r[q].along) < -0.15, 'behind');
    assert.ok(most(between(rows, 0.9, 1.6), (r) => r[q].along) > 0.02, 'past their place');
    assert.ok(most(between(rows, 2, 2.5), (r) => r[q].along) > 0.15, 'on as it stops');
    assert.ok(Math.abs(rows.at(-1)[q].along) < 0.005, 'and at rest');
  }
  assert.ok(least(between(rows, 0.5, 0.9), (r) => r.gun.tip) < -0.05 && most(between(rows, 2, 2.5), (r) => r.gun.tip) > 0.05, 'the muzzle down, then up');
});

test('turning to the left the right arm trails back and the left one ahead, both go out, and the gun points where it was', () => {
  const rows = ride((t) => ({ yaw: 4 * Math.max(0, Math.min(0.8, t - 0.5)) }), { secs: 5 }), turns = between(rows, 0.6, 1.3);
  assert.ok(least(turns, (r) => r.R.along) < -0.1 && most(turns, (r) => r.L.along) > 0.1);
  assert.ok(most(turns, (r) => r.R.out) > 0.02 && most(turns, (r) => r.L.out) > 0.02);
  assert.ok(least(turns, (r) => r.gun.round) < -0.1, 'behind to the right');
  for (const v of Object.values({ ...rows.at(-1).R, ...rows.at(-1).gun })) assert.ok(Math.abs(v) < 0.005);
});

test('landing they sink: the arms down to the sides, the elbows straighter, the gun lower', () => {
  const rows = ride((t) => ({ up: t < 0.5 ? 0 : t < 1.1 ? 3 - 10 * (t - 0.5) : 0 }), { secs: 4 }), lands = between(rows, 1.1, 1.5), leaves = between(rows, 0.5, 0.7);
  assert.ok(most(lands, (r) => r.gun.up) <= HEFT.most[3] && least(lands, (r) => r.gun.up) < -0.02);
  assert.ok(least(lands, (r) => r.R.elbow) < -0.1 || most(leaves, (r) => -r.R.elbow) > 0.1);
  assert.ok(Math.abs(rows.at(-1).gun.up) < 0.003);
});

test('the same at 30, 60 and 144 frames a second', () => {
  const at = (fps) => ride(run, { secs: 3, fps });
  const a = at(60);
  for (const fps of [30, 144]) {
    const b = at(fps);
    for (const of of [(r) => r.R.along, (r) => r.gun.tip]) for (const pick of [most, least]) assert.ok(Math.abs(pick(a, of) - pick(b, of)) < 0.06, `${fps}: ${pick(a, of).toFixed(3)} against ${pick(b, of).toFixed(3)}`);
  }
});

test('however hard it is pulled, no arm goes further than it may, and never into the body', () => {
  let k = 1;
  const wild = () => ((k = (k * 16807) % 2147483647) / 2147483647) * 2 - 1;
  const rows = ride(() => ({ x: 40 * wild(), z: 40 * wild(), up: 20 * wild(), yaw: 6 * wild() }), { secs: 20, idle: 1 });
  for (const r of rows) {
    for (const q of ['R', 'L']) assert.ok(Math.abs(r[q].along) <= HANG.most[0] && r[q].out <= HANG.most[1] && r[q].out >= -0.05 && Math.abs(r[q].elbow) <= HANG.most[2]);
    for (const [i, n] of ['round', 'tip', 'roll', 'up', 'aside'].entries()) assert.ok(Math.abs(r.gun[n]) <= HEFT.most[i], n);
    for (const v of [...Object.values(r.R), ...Object.values(r.gun)]) assert.ok(Number.isFinite(v));
  }
});

test('put elsewhere, or seen for the first time, nothing pulls', () => {
  const p = new Pulls();
  p.step(1 / 60, 5, 5, 3, 1);
  assert.deepEqual([p.ahead, p.aside, p.up, p.turn], [0, 0, 0, 0]);
  p.step(1 / 60, 5, 100, 3, 1);
  assert.ok(Math.hypot(p.ahead, p.aside) <= (PULL.most / 60 + 0.2) * Math.SQRT2);
  p.afresh();
  p.step(1 / 60, -30, 0, 0, 2);
  assert.deepEqual([p.ahead, p.aside, p.up, p.turn], [0, 0, 0, 0]);
});

test('standing at ease the arms are never quite still, but calm, and not both alike', () => {
  const rows = ride(() => ({}), { secs: 40, idle: 1 }).slice(120);
  for (const q of ['R', 'L']) {
    const span = most(rows, (r) => r[q].along) - least(rows, (r) => r[q].along);
    assert.ok(span > 0.03 && span < 2.4 * LIFE.along, `${span}`);
    assert.ok(Math.max(...rows.slice(1).map((r, i) => Math.abs(r[q].along - rows[i][q].along) * 60)) < 0.15, 'slowly');
  }
  assert.ok(most(rows, (r) => Math.abs(r.R.along - r.L.along)) > 0.03);
  assert.ok(ride(() => ({}), { secs: 5 }).every((r) => r.R.along === 0 && r.L.elbow === 0), 'on the move their stride says it all');
});

test('a heavier gun comes round later', () => {
  const turns = (t) => ({ yaw: 4 * Math.max(0, Math.min(0.8, t - 0.5)) });
  const when = (kilos) => { const rows = ride(turns, { kilos }); const low = least(rows, (r) => r.gun.round); return rows.find((r) => r.gun.round === low).t; };
  assert.ok(when(KILOS.bazooka) > when(KILOS.rifle));
});
