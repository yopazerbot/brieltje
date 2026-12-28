// A bike against walls, fences and trees (world/bikeWalls.ts, bike.ts), without a page: along a wall it touches at a slant,
// losing what it had towards it, never through it and never with a jump; a jolt and a stop head-on; and always a way out.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CITY, DT, MOUNTAIN, on, plain } from './bikeTestBed.mjs';

const { WALL } = await import('./bikeWalls.ts');
const DEG = 180 / Math.PI, [L, W] = [0.9, 0.3];
/** The four corners of a bike's box. */
const corners = (x, z, yaw, l = L, w = W) => [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([a, b]) => [x - Math.sin(yaw) * l * a + Math.cos(yaw) * w * b, z - Math.cos(yaw) * l * a - Math.sin(yaw) * w * b]);
/** A wall ahead, along x at z = -10, everything beyond it solid. */
const wall = (extra = () => true) => ({ ...plain(), boxFree: (x, z, yaw, l, w) => corners(x, z, yaw, l, w).every(([, c]) => c > -10) && extra(x, z, yaw, l, w) });

/** Towards the wall at `slant` rad off straight at it, at `v` m/s; `steer(t, k)`. */
function into(id, slant, v, secs, input = () => ({ throttle: 1 }), world = wall(), side = 1) {
  const { bikes, k, ride } = on(id, world), rows = [];
  Object.assign(k, { yaw: side * slant, speed: v, z: -10 + L * Math.abs(Math.cos(slant)) + W * Math.abs(Math.sin(slant)) + 0.02 + 0.3 * v * Math.abs(Math.cos(slant)) });
  for (let t = 0; t < secs; t += DT) {
    const was = [k.x, k.z, k.yaw], hit = ride(input(t, k));
    rows.push({ t, x: k.x, z: k.z, yaw: k.yaw, v: k.speed, hit, gone: Math.hypot(k.x - was[0], k.z - was[1]), turned: Math.abs(Math.atan2(Math.sin(k.yaw - was[2]), Math.cos(k.yaw - was[2]))), scrapes: k.scrapes, bend: k.bend, over: k.body.over, back: k.wheels ? k.wheels.y[1] : k.springs.comp[1], front: k.springs?.comp[0] });
  }
  return { rows, k, bikes, ride };
}

test('at a slant it goes on along the wall, with the speed it had along it', () => {
  for (const id of [CITY, MOUNTAIN]) for (const side of [1, -1]) for (const off of [12, 25, 40, 50]) for (const kmh of [12, 25, 40]) {
    const v = kmh / 3.6, { rows } = into(id, (90 - off) / DEG, v, 1.6, () => ({}), wall(), side), met = rows.findIndex((r) => r.hit > 0);
    assert.ok(met > 0, `${id} ${off} degrees at ${kmh}: it touches`);
    const after = rows[Math.min(rows.length - 1, met + 20)], kept = after.v / rows[met - 1].v, share = Math.cos(off / DEG);
    assert.ok(kept > share - 0.3 && kept < share + 0.09, `${id} ${off} degrees at ${kmh}: ${kept.toFixed(2)} of its speed left, ${share.toFixed(2)} along the wall`);
    assert.ok(Math.abs(Math.abs(after.yaw) - Math.PI / 2) * DEG < (kmh < 20 ? 24 : 8), `${id} ${off} at ${kmh}: ${((Math.abs(after.yaw) - Math.PI / 2) * DEG).toFixed(0)} degrees off along it`);
    assert.ok(rows[met].hit <= v * Math.sin((off + 14) / DEG) + 0.1, 'as hard as it went towards it, no harder');
  }
});

test('never through the wall, and never faster or further than it rides', () => {
  let seed = 5;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const id of [CITY, MOUNTAIN]) for (let n = 0; n < 12; n++) {
    let keys = {}, next = 0;
    const { rows } = into(id, (rnd() - 0.5) * 3, 3 + rnd() * 8, 12, (t) => { if (t >= next) (next = t + 0.2 + rnd()), (keys = { throttle: rnd() > 0.2 ? 1 : 0, sprint: rnd() > 0.5, steer: Math.round(rnd() * 2 - 1), brake: rnd() > 0.9 ? 1 : 0 }); return keys; });
    for (const r of rows) {
      assert.ok(corners(r.x, r.z, r.yaw).every(([, z]) => z > -10.001), `${id}: through it at ${r.t.toFixed(2)} s`);
      assert.ok(r.gone < 12.5 * DT * 1.05 && r.turned * DEG < 9, `${id}: ${r.gone.toFixed(2)} m and ${(r.turned * DEG).toFixed(1)} degrees in a frame`);
    }
  }
});

test('nearly head-on it stops with a jolt: the rider forward, the back wheel up or the fork in', () => {
  for (const id of [CITY, MOUNTAIN]) {
    const { rows } = into(id, 0.1, 7, 1.6, () => ({}), wall()), met = rows.findIndex((r) => r.hit > 3), after = rows.slice(met);
    assert.ok(met > 0 && rows[met].v < 0.1, `${id}: ${rows[met]?.v}`);
    assert.ok(Math.max(...after.map((r) => r.over)) * DEG > 5, `${id}: forward ${(Math.max(...after.map((r) => r.over)) * DEG).toFixed(1)} degrees`);
    if (id === CITY) assert.ok(Math.max(...after.map((r) => r.back)) > 0.03 && after.at(-1).back === 0, 'the back wheel up, and down again');
    else assert.ok(Math.max(...after.map((r) => r.front)) > 0.07, `the fork ${Math.max(...after.map((r) => r.front)).toFixed(3)} m in`);
    assert.ok(Math.abs(after.at(-1).over) * DEG < 0.5, 'and at rest again');
  }
  const slow = into(CITY, 0.1, 1.5, 2, () => ({ throttle: 1 }), wall()).rows;
  assert.ok(Math.max(...slow.map((r) => r.over)) * DEG < 5, 'walking up to it, none of that');
});

test('held into the wall it rubs along slowly, and steers away from it whenever you like', () => {
  for (const id of [CITY, MOUNTAIN]) {
    const { rows, k, ride } = into(id, 1.1, 6, 4, () => ({ throttle: 1, steer: 1 })), at = rows.at(-1);
    assert.ok(at.v > 2 && at.v < 6.6 && at.scrapes > 0.1, `${id}: ${at.v.toFixed(1)} m/s, scraping ${at.scrapes.toFixed(2)}`);
    const in0 = rows.findIndex((r) => r.hit > 0.5) + 20;
    assert.ok(rows.slice(in0).every((r) => r.bend * DEG < 13), `${id}: upright, not into the wall: ${Math.max(...rows.slice(in0).map((r) => r.bend * DEG)).toFixed(0)} degrees`);
    for (let t = 0; t < 1.5; t += DT) ride({ throttle: 1, steer: -1 });
    assert.ok(k.z > -9.2 && k.scrapes < 0.05, `${id}: away from it, ${(k.z + 10).toFixed(1)} m`);
  }
});

test('stopped with its nose to a wall, forward and a steer key turn it round and off it goes', () => {
  for (const id of [CITY, MOUNTAIN]) for (const steer of [1, -1]) {
    const { k, ride } = into(id, 0, 6, 1, () => ({}));
    assert.ok(k.speed < 0.1);
    for (let t = 0; t < 4; t += DT) ride({ throttle: 1, steer: t < 1.4 ? steer : 0 });
    assert.ok(Math.hypot(k.x, k.z + 10) > 3 && k.speed > 2, `${id}: ${Math.hypot(k.x, k.z + 10).toFixed(1)} m on, at ${k.speed.toFixed(1)} m/s`);
  }
});

test('in a corner it stops, and is turned and walked out of it', () => {
  const corner = wall((x, z, yaw, l, w) => corners(x, z, yaw, l, w).every(([a]) => a > -3));
  const { rows, k, ride } = into(CITY, 0.8, 6, 2, () => ({ throttle: 1 }), corner);
  assert.ok(rows.at(-1).v < 0.4, `${rows.at(-1).v}`);
  for (let t = 0; t < 3; t += DT) ride({ brake: 1, steer: 0 });
  for (let t = 0; t < 4; t += DT) ride({ throttle: 1, steer: 1 });
  assert.ok(Math.hypot(k.x + 3, k.z + 10) > 4, 'out of it');
});

test('a post it only clips knocks it aside and lets it past; one dead ahead stops it', () => {
  // A post of 12 cm, `aside` m to the right of the bike's own line.
  const post = (aside) => ({ ...plain(), boxFree: (x, z, yaw, l, w) => { const [dx, dz] = [aside - x, -6 - z], u = -dx * Math.sin(yaw) - dz * Math.cos(yaw), c = dx * Math.cos(yaw) - dz * Math.sin(yaw); return Math.abs(u) > l + 0.06 || Math.abs(c) > w + 0.06; } });
  for (const id of [CITY, MOUNTAIN]) for (const aside of [0.34, 0.25, 0.14, -0.14, -0.25, -0.34]) {
    const { k, ride } = on(id, post(aside));
    k.speed = 7;
    let hit = 0;
    for (let t = 0; t < 1.4; t += DT) hit = Math.max(hit, ride({ throttle: 1 }));
    assert.ok(k.z < -7 && k.speed > 3 && hit > 0.4 && hit < 4, `${id}, ${aside} m aside: at ${k.z.toFixed(1)}, ${k.speed.toFixed(1)} m/s, hit ${hit.toFixed(1)}`);
    assert.ok(Math.sign(k.x) === -Math.sign(aside) && Math.abs(k.x) < 0.45, `${k.x.toFixed(2)} m aside`);
  }
  const { k, ride } = on(CITY, post(0.02));
  k.speed = 7;
  for (let t = 0; t < 1.4; t += DT) ride({ throttle: 1 });
  assert.ok(k.z > -6 && k.speed < 0.3, 'dead ahead it stops');
});

test('past a tree it brushes, and stops against one straight ahead', () => {
  const past = (aside) => {
    const { bikes, k } = on(CITY), trees = [{ x: aside, z: -6, r: 0.25 }];
    let hit = 0;
    k.speed = 7;
    for (let t = 0; t < 1.6; t += DT) (hit = Math.max(hit, bikes.ride(DT, { throttle: 1, brake: 0, steer: 0, sprint: false }, trees))), bikes.feel(k, DT, true);
    return { k, hit };
  };
  const brush = past(0.5), straight = past(0);
  assert.ok(brush.k.z < -7.5 && brush.k.speed > 3.5, `past it at ${brush.k.speed.toFixed(1)} m/s`);
  assert.ok(straight.k.z > -6 && straight.hit > 5, 'stopped');
  assert.ok(WALL.same < 0.5);
});

test('its nose stays out of a wall it is steered into, however long, forward or walked back', () => {
  for (const id of [CITY, MOUNTAIN]) for (const input of [{ throttle: 1, steer: 1 }, { brake: 1, steer: 1 }, { brake: 1, steer: -1 }]) {
    const { rows } = into(id, 1.45, 2.5, 6, () => input), nose = rows.map((r) => (r.yaw - Math.PI / 2) * DEG);
    assert.ok(rows.every((r) => corners(r.x, r.z, r.yaw).every(([, z]) => z > -10.001)), `${id} ${JSON.stringify(input)}`);
    if (input.throttle) assert.ok(Math.min(...nose.slice(30)) > -12, `${id}: its nose ${Math.min(...nose.slice(30)).toFixed(0)} degrees towards it`);
  }
});

test('it rubs on along a wall without being stopped or slowed again and again', () => {
  for (const id of [CITY, MOUNTAIN]) for (const deg of [4, 12, 25]) {
    const { rows } = into(id, Math.PI / 2 - deg / DEG, 6, 4, () => ({ throttle: 1 })), first = rows.findIndex((r) => r.hit > 0), after = rows.slice(first + 1);
    assert.ok(first > 0 && after.every((r) => r.hit < 1), `${id} at ${deg} degrees: knocked again, ${Math.max(...after.map((r) => r.hit)).toFixed(1)} m/s`);
    assert.ok(after.every((r, i) => i === 0 || r.v > after[i - 1].v - 0.35) && after.at(-1).v > 6, `${id} at ${deg} degrees: ${after.at(-1).v.toFixed(1)} m/s after it`);
  }
});
