// How a bike takes a bend (world/bikeLean.ts, bike.ts), without a page: the lean comes first and the path after it, as much
// lean as the bend asks at that speed, wide and calm at a sprint and sharp at a walking pace, the same at every number of
// pictures a second; and someone else's bike leans with the bend it is drawn in, from its place alone.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Bikes, CITY, DT, MOUNTAIN, on, plain } from './bikeTestBed.mjs';

const { BEND, leanFor, lock, sharpest } = await import('./bikeLean.ts');
const { netClock } = await import('../net/track.ts');
const G = 9.81, DEG = 180 / Math.PI;
const turned = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

/** Held at `kmh` with the keys as `steer(t)` says: each frame's lean (rad, + right) and turn (rad/s, + right). */
function bend(id, kmh, steer, secs = 3, dt = DT) {
  const { k, ride } = on(id, plain(), dt), v = kmh / 3.6, rows = [];
  k.lean = k.bend = k.over = 0;
  for (let t = 0; t < secs; t += dt) {
    k.speed = v;
    const was = k.yaw;
    ride({ steer: steer(t) });
    rows.push({ t, lean: k.lean, turn: turned(k.yaw, was) / dt, bars: k.steer, yaw: k.yaw, x: k.x, z: k.z });
  }
  return { k, v, rows, last: rows.at(-1) };
}
/** s until `what` is past `share` of what it ends up at. */
const till = ({ rows, last }, what, share) => rows.find((r) => Math.abs(r[what]) > share * Math.abs(last[what])).t;

test('the lean leads: half over before half the turn is there, and the bars first go a touch the other way', () => {
  for (const id of [CITY, MOUNTAIN]) for (const kmh of [15, 25, 40]) {
    const b = bend(id, kmh, () => 1);
    const [lean, turn] = [till(b, 'lean', 0.5), till(b, 'turn', 0.5)];
    assert.ok(turn - lean > 0.025, `${id} at ${kmh} km/h: half the lean after ${lean.toFixed(2)} s, half the turn after ${turn.toFixed(2)} s`);
    assert.ok(till(b, 'turn', 0.9) < 0.5, `and the bend is there in half a second: ${till(b, 'turn', 0.9).toFixed(2)} s`);
    const first = Math.max(...b.rows.slice(0, 12).map((r) => r.bars)) * DEG, then = b.last.bars * DEG;
    assert.ok(then < -2 && first > 0 && first < 4, `the bars ${first.toFixed(1)} degrees left, then ${(-then).toFixed(1)} right`);
  }
});

test('it leans as far as the bend and the speed ask, tan(lean) = speed x turn / g, and no further than its kind goes', () => {
  for (const [id, most] of [[CITY, 36], [MOUNTAIN, 46]]) for (const kmh of [15, 25, 35, 45]) {
    const { v, last } = bend(id, kmh, () => 1);
    assert.ok(Math.abs(Math.tan(last.lean) - (v * last.turn) / G) < 0.02, `${id} at ${kmh}: lean ${(last.lean * DEG).toFixed(1)}`);
    assert.ok(last.lean * DEG < most, `${(last.lean * DEG).toFixed(1)} degrees`);
  }
});

test('sharp round a gate, 7 m round at 25 km/h, wide and calm at a sprint', () => {
  const round = (id, kmh) => { const { v, last } = bend(id, kmh, () => 1); return v / last.turn; };
  for (const [id, r8, r25, r40] of [[CITY, 2.7, 7, 17.6], [MOUNTAIN, 2.9, 7.5, 13.3]]) {
    for (const [kmh, r] of [[8, r8], [25, r25], [40, r40]]) assert.ok(Math.abs(round(id, kmh) - r) < 0.35, `${id} at ${kmh} km/h: ${round(id, kmh).toFixed(1)} m`);
    let before = 0;
    for (let kmh = 8; kmh <= 48; kmh += 4) { const r = round(id, kmh); assert.ok(r > before, `faster is wider: ${kmh} km/h ${r.toFixed(1)} m`); before = r; }
  }
});

test('a tap on a key is a nudge, no twitch: less of one the faster it goes', () => {
  const tap = (kmh, s) => { const { rows, last } = bend(CITY, kmh, (t) => (t < s ? 1 : 0)); return [-last.yaw * DEG, Math.max(...rows.map((r) => r.turn)) * DEG]; };
  const [slow, fast] = [tap(25, 0.1), tap(40, 0.1)];
  assert.ok(slow[0] < 6 && fast[0] < 4 && fast[0] > 1.5, `25 km/h ${slow[0].toFixed(1)} degrees, 40 km/h ${fast[0].toFixed(1)}`);
  assert.ok(fast[1] < 13, `never faster than ${fast[1].toFixed(0)} degrees a second (it was 20)`);
});

test('let go, it comes upright by itself, never past it; from side to side without a wobble', () => {
  for (const id of [CITY, MOUNTAIN]) for (const kmh of [10, 25, 40]) {
    const { rows } = bend(id, kmh, (t) => (t < 1.5 ? 1 : 0), 4);
    const after = rows.filter((r) => r.t > 1.5);
    assert.ok(Math.min(...after.map((r) => r.lean)) > -0.002 && Math.min(...after.map((r) => r.turn)) > -0.004, `${id} at ${kmh}: not past upright`);
    assert.ok(after.find((r) => r.t > 2.2).lean * DEG < 2.5, `${id} at ${kmh}: upright again in 0.7 s`);
    for (let i = 1; i < after.length; i++) assert.ok(after[i].lean <= after[i - 1].lean + 1e-6, 'all the way');
  }
});

test('half the stick is half the bend, held as steady as a rail', () => {
  const [half, full] = [bend(CITY, 25, () => 0.5), bend(CITY, 25, () => 1)];
  assert.ok(Math.abs(half.last.turn / full.last.turn - 0.5) < 0.01);
  const late = half.rows.slice(-60).map((r) => r.lean);
  assert.ok(Math.max(...late) - Math.min(...late) < 1e-3);
});

test('the same way at 30, 60 and 144 pictures a second', () => {
  const ends = [30, 60, 144].map((hz) => bend(CITY, 30, (t) => (t < 1.2 ? 1 : t < 2.4 ? -1 : 0), 4, 1 / hz).last);
  for (const e of ends) assert.ok(Math.hypot(e.x - ends[1].x, e.z - ends[1].z) < 0.9 && Math.abs(turned(e.yaw, ends[1].yaw)) < 0.03, `${Math.hypot(e.x - ends[1].x, e.z - ends[1].z).toFixed(2)} m apart after 33 m`);
});

test('walking it back turns the other way, standing it is walked round', () => {
  const { k, ride } = on(CITY);
  for (let i = 0; i < 60; i++) ride({ steer: 1 });
  assert.ok(k.yaw < -1 && Math.hypot(k.x, k.z) < 0.01, 'round to the right on the spot');
  const b = on(CITY);
  for (let i = 0; i < 180; i++) b.ride({ brake: 1, steer: 1 });
  assert.ok(b.k.speed < -0.9 && b.k.yaw > 0.5, 'back, its nose to the left');
});

test('a bank on the outside of a bend has it turn in sharper, one on the inside does not', () => {
  assert.ok(sharpest(10, 1.2, 0.8, 1, 0.5) > 1.6 * sharpest(10, 1.2, 0.8));
  assert.ok(sharpest(12, 1.2, 0.8, 0.8) < sharpest(12, 1.2, 0.8), 'and what the ground does not hold it does not give');
  assert.ok(lock(0) === BEND.lock && lock(11) < 0.1);
  assert.equal(leanFor(0, 1), 0);
});

test("someone else's bike leans with the bend as it is drawn, from its place alone, smooth between two states", () => {
  for (const [kmh, steer] of [[25, (t) => (t > 1 && t < 3 ? 1 : 0)], [40, (t) => (t > 1 && t < 3 ? -1 : 0)], [25, (t) => (t < 1 ? 0 : Math.floor((t - 1) / 0.7) % 2 ? -1 : 1)]]) {
    const { rows } = bend(CITY, kmh, steer, 5);
    // Their page: a state every 50 ms, rounded as the server sends it, there 35 ms later, drawn 110 ms behind (net/track.ts).
    const page = new Bikes(plain(), [], () => null), k = page.byId.get(CITY), states = [], drawn = [];
    page.villageReady();
    page.setAll([{ id: CITY, x: 0, y: 0, z: 0, yaw: 0, rider: 'ann' }], 'bob', true);
    k.shown = true;
    let sent = -Infinity;
    for (const r of rows) {
      const ms = r.t * 1000;
      if (ms - sent >= 49.9) states.push({ at: (sent = ms), s: { id: CITY, age: 0, x: +r.x.toFixed(2), y: 0, z: +r.z.toFixed(2), yaw: +Math.atan2(Math.sin(r.yaw), Math.cos(r.yaw)).toFixed(3), rider: 'ann', lie: 0 } });
      while (states.length && states[0].at + 35 <= ms) { const { at, s } = states.shift(); netClock.st = at; page.receive([s], at, 'bob'); }
      if (!k.track.at(ms - 110, k.pose)) continue;
      const [x, y, z, yaw] = k.pose, v = ((x - k.x) * -Math.sin(yaw) + (z - k.z) * -Math.cos(yaw)) / DT;
      k.speed += (v - k.speed) * (1 - Math.exp(-DT * 8));
      Object.assign(k, { x, y, z, yaw });
      page.feel(k, DT, false);
      drawn.push([rows[Math.max(0, Math.round((ms - 110) / 1000 / DT))].lean, k.lean]);
    }
    const off = drawn.slice(40).reduce((m, [a, b]) => m + Math.abs(a - b), 0) / (drawn.length - 40) * DEG;
    assert.ok(off < 4.5, `${kmh} km/h: ${off.toFixed(1)} degrees off on average (a bend of ${Math.max(...rows.map((r) => Math.abs(r.lean * DEG))).toFixed(0)})`);
    const jerks = drawn.slice(40).map(([, b], i, l) => (i > 1 ? Math.abs(b - 2 * l[i - 1][1] + l[i - 2][1]) * DEG : 0));
    assert.ok(Math.max(...jerks) < 2, `smooth: ${Math.max(...jerks).toFixed(2)}`);
  }
});
