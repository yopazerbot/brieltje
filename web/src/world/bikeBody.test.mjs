// A rider's body on the bike (world/bikeBody.ts, bike.ts), without a page: the outer pedal down and the inner knee out through
// a bend, the head level and looking round it, level pedals on a roll, forward under the brakes, low down a fast hill, off the
// saddle up a steep one; smooth, and the same on another player's page.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CITY, DT, MOUNTAIN, on, plain, watched } from './bikeTestBed.mjs';

const { BODY } = await import('./bikeBody.ts');
const DEG = 180 / Math.PI;
/** How low each foot's pedal is (-1 at the top .. 1 at the bottom), left then right: the right one is ahead at 0, the cranks fall as they go forward. */
const lows = (k) => [-Math.sin(-k.crank), Math.sin(-k.crank)];
/** `secs` of a ride at `v` m/s, held there; `input(t)`: the keys. Every frame's rider. */
function ridden(id, v, secs, input, world = plain(), hold = true) {
  const { bikes, k, ride } = on(id, world), rows = [];
  k.speed = v;
  for (let t = 0; t < secs; t += DT) {
    if (hold) k.speed = v;
    ride(input(t));
    const seat = bikes.seatOf(k);
    rows.push({ t, x: k.x, z: k.z, yaw: k.yaw, v: k.speed, bend: k.bend, legs: k.pedalling, lows: lows(k), out: [...k.body.out], head: [...k.body.head], over: k.body.over, up: k.effort.up, body: -seat.roll, climbs: k.body.climbs });
  }
  return rows;
}

test('through a bend the legs stop, the outer pedal goes down and the inner knee comes out, either way', () => {
  for (const id of [CITY, MOUNTAIN]) for (const way of [1, -1]) {
    const at = ridden(id, 6.9, 1.6, (t) => ({ throttle: 1, steer: t > 0.4 ? way : 0 })).at(-1), outer = at.bend > 0 ? 0 : 1, inner = 1 - outer;
    assert.ok(Math.abs(at.bend) * DEG > 28, `it leans ${(at.bend * DEG).toFixed(0)}`);
    assert.ok(!at.legs && at.lows[outer] > 0.9, `${id}: the outer pedal ${at.lows[outer].toFixed(2)} down`);
    assert.ok(at.out[inner] > 0.2 && at.out[outer] === 0, `${id}: the knees ${at.out.map((v) => v.toFixed(2))}`);
  }
});

test('the bike leans more than its rider, whose head stays near level and looks round the bend', () => {
  for (const [id, share] of [[CITY, BODY.leans[0]], [MOUNTAIN, BODY.leans[1]]]) for (const way of [1, -1]) {
    const at = ridden(id, 6.9, 1.6, (t) => ({ throttle: 1, steer: t > 0.4 ? way : 0 })).at(-1);
    assert.ok(Math.abs(at.body / at.bend - share) < 0.02, `${id}: ${(at.body / at.bend).toFixed(2)}`);
    const head = at.body + at.head[1];
    assert.ok(Math.abs(head) * DEG < 13 && Math.sign(head) === Math.sign(at.bend), `${id}: its head ${(head * DEG).toFixed(0)} degrees over`);
    assert.ok(-Math.sign(at.bend) * at.head[0] * DEG > 12, `${id}: looks ${(at.head[0] * DEG).toFixed(0)} degrees to the left`);
  }
});

test('straight on, pedalling, nothing of it: upright on the saddle, looking ahead', () => {
  const at = ridden(CITY, 6.5, 3, () => ({ throttle: 1 }), plain(), false).at(-1);
  assert.ok(at.legs && Math.abs(at.over) < 0.02 && at.up === 0);
  assert.deepEqual([...at.out, Math.round(at.head[0] * 100), Math.round(at.head[1] * 100)].map(Math.abs), [0, 0, 0, 0]);
});

test('rolling the pedals come level, and never turn further than a third for it', () => {
  for (const id of [CITY, MOUNTAIN]) for (const stop of [1, 1.13, 1.27, 1.4]) {
    const { k, ride } = on(id);
    k.speed = 6;
    for (let t = 0; t < stop; t += DT) ride({ throttle: 1 });
    const from = k.crank;
    for (let t = 0; t < 1; t += DT) ride({});
    assert.ok(Math.abs(Math.sin(k.crank)) < 0.05, `${id}: ${(Math.asin(Math.sin(k.crank)) * DEG).toFixed(0)} degrees off level`);
    assert.ok(Math.abs(k.crank - from) < 2.1);
  }
});

test('the brakes throw them forward a little, pulling away back; a mountain bike\'s fork dives', () => {
  const over = (v, input) => ridden(CITY, v, 0.6, input, plain(), false).map((r) => r.over);
  const brakes = Math.max(...over(7, () => ({ brake: 1 }))), pulls = Math.min(...over(0, () => ({ throttle: 1, sprint: true })));
  assert.ok(brakes * DEG > 5 && brakes * DEG < 12, `${(brakes * DEG).toFixed(1)} forward`);
  assert.ok(pulls * DEG < -1.5 && pulls * DEG > -6, `${(pulls * DEG).toFixed(1)} back`);
  const { k, ride } = on(MOUNTAIN);
  k.speed = 8;
  for (let t = 0; t < 0.5; t += DT) ride({});
  const still = [...k.springs.comp];
  for (let t = 0; t < 0.5; t += DT) ride({ brake: 1 });
  assert.ok(k.springs.comp[0] - still[0] > 0.025 && k.springs.comp[1] < still[1], `the fork ${((k.springs.comp[0] - still[0]) * 100).toFixed(1)} cm in, the back ${((k.springs.comp[1] - still[1]) * 100).toFixed(1)}`);
});

test('down a fast hill they get low; up a steep one off the saddle, and sit down again on the flat', () => {
  const low = ridden(CITY, 11, 2, () => ({}), plain(-0.08)).at(-1).over, sits = ridden(CITY, 6, 2, () => ({}), plain(-0.03)).at(-1).over;
  assert.ok(low * DEG > 14 && low * DEG < 24 && sits * DEG < 2, `${(low * DEG).toFixed(0)} and ${(sits * DEG).toFixed(0)}`);
  const hill = { ...plain(), groundAt: (_x, z) => ({ y: z > -15 ? 0 : z > -40 ? (-15 - z) * 0.1 : 2.5, mat: 'road' }) };
  const rows = ridden(CITY, 4, 24, () => ({ throttle: 1 }), hill, false), on = rows.filter((r) => r.z < -20 && r.z > -39), after = rows.filter((r) => r.z < -52);
  assert.ok(on.length && on.at(-1).up > 0.95, 'off the saddle up it');
  assert.ok(after.length && after.at(-1).up < 0.02, 'and back on it');
  const turns = rows.filter((r, i) => i && r.climbs !== rows[i - 1].climbs).length;
  assert.equal(turns, 2, 'once up, once down');
});

test('nothing of it jumps, whatever the keys do', () => {
  let seed = 11;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const id of [CITY, MOUNTAIN]) {
    let keys = {}, next = 0;
    const rows = ridden(id, 5, 40, (t) => { if (t >= next) (next = t + 0.15 + rnd() * 1.2), (keys = { throttle: rnd() > 0.3 ? 1 : 0, brake: rnd() > 0.85 ? 1 : 0, steer: Math.round(rnd() * 2 - 1), sprint: rnd() > 0.6 }); return keys; }, plain(), false);
    const most = { out: 0, turn: 0, head: 0, body: 0, over: 0 };
    for (let i = 1; i < rows.length; i++) {
      const [a, b] = [rows[i - 1], rows[i]];
      most.out = Math.max(most.out, Math.abs(a.out[0] - b.out[0]) / DT, Math.abs(a.out[1] - b.out[1]) / DT);
      most.turn = Math.max(most.turn, (Math.abs(a.head[0] - b.head[0]) / DT) * DEG);
      most.body = Math.max(most.body, (Math.abs(a.body - b.body) / DT) * DEG);
      most.head = Math.max(most.head, (Math.abs(a.body + a.head[1] - b.body - b.head[1]) / DT) * DEG);
      most.over = Math.max(most.over, (Math.abs(a.over - b.over) / DT) * DEG);
    }
    assert.ok(most.out < 2.6 && most.turn < 140 && most.head < most.body * 0.4 && most.over < 55, `${id}: ${JSON.stringify(most)}`);
  }
});

test("another player's page has the same rider", () => {
  for (const id of [CITY, MOUNTAIN]) {
    const rows = ridden(id, 6.9, 3.4, (t) => ({ throttle: t < 2.4 ? 1 : 0, brake: t > 2.6 ? 1 : 0, steer: t > 0.6 && t < 2 ? 1 : 0 }), plain(), false), seen = [];
    watched(id, rows, (k, i) => seen.push({ i, lows: lows(k), out: [...k.body.out], head: [...k.body.head], over: k.body.over }));
    const at = (t) => seen.find((s) => s.i * DT >= t), bend = at(1.9), own = rows[bend.i];
    assert.ok(bend.lows[0] > 0.75 && bend.out[1] > 0.15 && bend.out[0] === 0, `${id}: the outer pedal ${bend.lows[0].toFixed(2)} down, the inner knee ${bend.out[1].toFixed(2)} out`);
    assert.ok(Math.abs(bend.head[0] - own.head[0]) * DEG < 9, `${id}: the head ${((bend.head[0] - own.head[0]) * DEG).toFixed(0)} degrees off yours`);
    assert.ok(Math.max(...seen.map((s) => s.over)) * DEG > 3.5, `${id}: forward under the brakes`);
  }
});
