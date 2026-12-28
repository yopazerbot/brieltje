// How a bike rides (world/bike.ts, bikeRider.ts), without a page: the sprint on Shift, on the flat, on a hill, on soft
// ground and round the track in the woods; what its rider does at one; and that someone else's is seen from how their
// bike moves alone. With the real bikes and the real ground of the track.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks, stripTypeScriptTypes } from 'node:module';

registerHooks({
  resolve(specifier, context, next) {
    if (/^\.\.?\//.test(specifier) && !/\.(m?js|ts|json)$/.test(specifier)) specifier += '.ts';
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url.endsWith('.json')) return { format: 'module', source: `export default ${fs.readFileSync(new URL(url), 'utf8')}`, shortCircuit: true };
    if (url.endsWith('.ts')) return { format: 'module', source: stripTypeScriptTypes(fs.readFileSync(new URL(url), 'utf8'), { mode: 'transform' }), shortCircuit: true };
    return next(url, context);
  },
});
const nothing = () => new Proxy(function () {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'then' ? undefined : nothing()), set: () => true, apply: nothing, construct: nothing });
Object.assign(globalThis, { window: globalThis, self: globalThis, document: nothing(), location: { search: '', pathname: '/' }, addEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }), localStorage: { getItem: () => null, setItem() {} } });
const { Bikes, pedalCap } = await import('./bike.ts');
const { EFFORT, Effort, gearAt, hard } = await import('./bikeRider.ts');
const { sound } = await import('../sound.ts');
sound.context = () => null;
Object.assign(Bikes.prototype, { fetchModel() {} }); // (no page, no models)
const { makeTerrain } = await import('../../shared/terrain.mjs');
const { trailAt, trailLine } = await import('../../shared/trail.mjs');
const { guided, LAND_TO, LANDING, LIP, onRun, PLATFORM, raisedAt, runWay } = await import('../../shared/bigRamp.mjs');
const BIKES = JSON.parse(fs.readFileSync(new URL('../../shared/bike.json', import.meta.url), 'utf8'));
const terrain = makeTerrain(JSON.parse(fs.readFileSync(new URL('../../shared/terrain.json', import.meta.url), 'utf8')));

const DT = 1 / 60, CITY = 'house', MOUNTAIN = 'track1';
const plain = (slope = 0, mat = 'road') => ({ groundAt: (x, z) => ({ y: -z * slope, mat }), boxFree: () => true, boxInBounds: () => true, setMoving() {}, bounds: null, touching: () => null, led: () => null, onRamp: () => false });
/** The track in the woods and the big ramp over it, as world/collision.ts has them. */
const woods = {
  ...plain(),
  groundAt(x, z, feet = 1e9, up = 0) {
    const spot = trailAt(x, z), g = { y: terrain.height(x, z), mat: 'forest', name: 'Garden' };
    if (spot?.on) Object.assign(g, { name: 'Trail', mat: spot.on === 'planks' ? 'old_wood' : spot.on === 'mud' ? 'mud' : 'track_damp' });
    const wood = raisedAt(x, z);
    if (wood && wood.y <= feet + up && wood.y > g.y) Object.assign(g, { y: wood.y, name: 'Trail', mat: 'old_wood' });
    return g;
  },
  led: guided,
  onRamp: (x, z, y) => { const w = raisedAt(x, z); return !!w && y > w.y - 0.6 && y < w.y + 1.6; },
};
/** You on bike `id`, at the origin with its nose to -z; `ride(input)`: one frame. */
function on(id, world = plain(), dt = DT) {
  const bikes = new Bikes(world, [], () => null);
  bikes.villageReady();
  const k = bikes.byId.get(id);
  Object.assign(k, { x: 0, z: 0, y: 0, yaw: 0, speed: 0, rider: 'me' });
  bikes.mounted = id;
  k.springs?.rest();
  return { bikes, k, ride: (input) => { const hit = bikes.ride(dt, { throttle: 0, brake: 0, steer: 0, sprint: false, ...input }, []); bikes.feel(k, dt, true); return hit; } };
}
/** Flat out for 20 s: the speed at the end, and the seconds to each of `marks` (km/h). */
function flatOut(id, input, world = plain(), marks = []) {
  const { k, ride } = on(id, world), to = {};
  for (let t = 0; t < 20; t += DT) {
    ride({ throttle: 1, ...input });
    for (const m of marks) if (!to[m] && k.speed * 3.6 >= m) to[m] = t;
  }
  return { kmh: k.speed * 3.6, to };
}
const near = (a, b, d, what) => assert.ok(Math.abs(a - b) <= d, `${what}: ${a.toFixed(2)}, not ${b} (${d} either side)`);

test('a sprint: 40 km/h on a city bike and 44 on a mountain bike, there in seconds; pedalling along stays as it was', () => {
  for (const [id, along, top, soon, quick] of [[CITY, 25, 40, 2.4, 6], [MOUNTAIN, 28, 44, 2, 6]]) {
    const walk = flatOut(id, {}, plain(), [24]), race = flatOut(id, { sprint: true }, plain(), [25, top - 0.5]);
    near(walk.kmh, along, 0.6, `${id} pedalling`);
    near(race.kmh, top, 0.6, `${id} at a sprint`);
    assert.ok(race.to[25] < soon && walk.to[24] > 2 * race.to[25], `25 km/h in ${race.to[25].toFixed(1)} s, pedalling 24 in ${walk.to[24].toFixed(1)} s`);
    assert.ok(race.to[top - 0.5] < quick, `its top in ${race.to[top - 0.5].toFixed(1)} s`);
  }
});

test('a sprint on a hill and on soft ground: slower up it and through grass, faster down, never past the most', () => {
  for (const [id, most] of [[CITY, BIKES.maxSpeed], [MOUNTAIN, 13.5]]) {
    const at = (slope, mat, sprint = true) => flatOut(id, { sprint }, plain(slope, mat)).kmh;
    assert.ok(at(0.05) < at(0.02) && at(0.02) < at(0) && at(0) < at(-0.02));
    assert.ok(at(0.05) > at(0.05, 'road', false) * 1.4, 'uphill it helps as much');
    assert.ok(at(-0.1) <= most * 3.6 + 0.2, `${at(-0.1).toFixed(1)} km/h down a hill`);
    assert.ok(at(0, 'grass') < at(0, 'gravel') && at(0, 'gravel') < at(0));
    assert.ok(at(0, 'grass') > at(0, 'grass', false) * 1.1, 'over grass a sprint is still one');
  }
});

test('the key does nothing by itself: standing, braking, rolling, walking back and in the air', () => {
  for (const id of [CITY, MOUNTAIN]) {
    const { k, ride } = on(id);
    for (let i = 0; i < 60; i++) ride({ sprint: true });
    assert.equal(k.speed, 0);
    k.speed = 8;
    for (let i = 0; i < 30; i++) ride({ sprint: true, throttle: 1, brake: 1 });
    assert.ok(k.speed < 6.5 && !k.sprints);
    k.speed = 0;
    for (let i = 0; i < 90; i++) ride({ sprint: true, brake: 1 });
    near(k.speed, -1, 0.05, 'walked back');
    assert.equal(k.effort.up, 0);
  }
  const { bikes, k, ride } = on(MOUNTAIN);
  ride({ throttle: 1 });
  k.speed = 9;
  bikes.hop();
  for (let i = 0; i < 20; i++) ride({ sprint: true, throttle: 1 });
  assert.ok(k.springs.air > 0.05 && !k.sprints, 'no pushing in the air');
});

test('let go: it rolls out to its pace, legs turning, and its rider sits down', () => {
  for (const id of [CITY, MOUNTAIN]) {
    const { k, ride } = on(id);
    for (let i = 0; i < 480; i++) ride({ throttle: 1, sprint: true });
    assert.ok(k.effort.up > 0.98);
    const from = k.speed, before = k.crank;
    for (let i = 0; i < 60; i++) ride({ throttle: 1 });
    assert.ok(k.effort.up < 0.02, `sits after a second: ${k.effort.up.toFixed(3)}`);
    assert.ok(k.speed > from * 0.9 && k.speed < from, 'no brake');
    assert.ok(before - k.crank > 6, 'the pedals go round with it');
  }
});

test('at a sprint the bike swings away from the foot that pushes, the hips over that foot, the same at 30 and at 144 pictures a second', () => {
  const most = [];
  for (const dt of [1 / 30, 1 / 60, 1 / 144]) {
    const { k, ride } = on(CITY, plain(), dt);
    let right = 0, left = 0, up = 0;
    for (let t = 0; t < 8; t += dt) {
      ride({ throttle: 1, sprint: true });
      const p = -k.crank, e = k.effort;
      if (t < 5) continue;
      if (Math.cos(p) > 0.9) assert.ok(e.rock < 0 && e.side > 0, 'the right pedal ahead: the bike to the left, the hips to the right');
      if (Math.cos(p) < -0.9) assert.ok(e.rock > 0 && e.side < 0);
      right = Math.max(right, e.rock);
      left = Math.min(left, e.rock);
      up = Math.max(up, e.up);
    }
    near(right, -left, 0.02, 'as far to one side as to the other');
    assert.ok(right > 0.11 && right < 0.2, `${right.toFixed(3)} rad`);
    assert.ok(up <= 1.0001);
    most.push(right);
  }
  assert.ok(Math.max(...most) - Math.min(...most) < 0.02, most.join(' '));
  // Leaning into a bend it keeps still, and a foot on the ground is no sprint.
  const e = new Effort();
  for (let i = 0; i < 120; i++) e.feel(DT, true, -i * 0.2, 12, EFFORT.bend, 0);
  assert.ok(Math.abs(e.rock) < 1e-3 && e.up > 0.99);
  for (let i = 0; i < 120; i++) e.feel(DT, true, 0, 0, 0, 1);
  assert.ok(e.up < 0.01);
});

test('the cranks: a low gear away, a high one at speed, never faster than legs go', () => {
  for (const id of [CITY, MOUNTAIN]) for (const sprint of [false, true]) {
    const { k, ride } = on(id);
    let was = 0, most = 0;
    for (let i = 0; i < 600; i++) {
      ride({ throttle: 1, sprint });
      if (i > 5) most = Math.max(most, (was - k.crank) / DT);
      was = k.crank;
    }
    const rpm = (most * 60) / (2 * Math.PI);
    assert.ok(rpm > (sprint ? 100 : 60) && rpm < 125, `${id}: ${rpm.toFixed(0)} turns a minute`);
  }
  assert.ok(gearAt([2, 3], 0) === 2 && gearAt([2, 3], 20) === 3 && gearAt([2, 3], 6) > gearAt([2, 3], 4));
});

test("someone else's sprint is read from how their bike goes: at once, over bumps too, and never in who pedals along", () => {
  // What the others' bikes know: where they were, a tenth of a second behind, eased as bike.ts update does.
  const seen = (id, world, press) => {
    const me = on(id, world), them = on(id, world), said = [];
    const { k } = them;
    k.shown = true;
    for (let i = 0; i < 900; i++) {
      const input = press(i * DT);
      me.ride(input);
      const v = Math.hypot(me.k.x - k.x, me.k.z - k.z) / DT * (input.brake ? -1 : 1);
      k.speed += (Math.max(-1, Math.min(k.kind.max * 1.3, i ? v : 0)) - k.speed) * (1 - Math.exp(-DT * 8));
      Object.assign(k, { x: me.k.x, y: me.k.y, z: me.k.z, yaw: me.k.yaw });
      them.bikes.feel(k, DT, false);
      said.push([k.sprints, me.k.sprints, k.effort.up]);
    }
    return said;
  };
  for (const id of [CITY, MOUNTAIN]) {
    for (const slope of [0, 0.03, 0.06, -0.03, -0.08]) {
      const rolls = plain(slope), alone = seen(id, rolls, () => ({ throttle: 1 }));
      assert.ok(!alone.some(([s]) => s), `${id}, slope ${slope}: pedalling along is no sprint`);
      const race = seen(id, rolls, (t) => ({ throttle: 1, sprint: t > 3 && t < 7 }));
      const from = race.findIndex(([, mine]) => mine), read = race.findIndex(([s]) => s);
      if (slope > -0.05) assert.ok(read >= from && read - from < 0.55 / DT, `${id}, slope ${slope}: seen after ${((read - from) * DT).toFixed(2)} s`);
      assert.ok(!race.slice(Math.round(8.6 / DT)).some(([s]) => s), `${id}, slope ${slope}: and over once it is`);
    }
    // Over a road that goes up and down under the wheels.
    const bumpy = { ...plain(), groundAt: (x, z) => ({ y: 0.12 * Math.sin(z / 2.3) + 0.05 * Math.sin(z / 0.9), mat: 'road' }) };
    const along = seen(id, bumpy, () => ({ throttle: 1 }));
    assert.ok(along.filter(([s]) => s).length < 20, `${id}: bumps are no sprint (${along.filter(([s]) => s).length} frames)`);
  }
  assert.equal(hard({ v: 12, legs: 0, cap: 9, pulls: 0.4 }, false), false, 'rolling down a hill');
  assert.equal(hard({ v: 11, legs: 0.48, cap: pedalCap(0), pulls: 0.4 }, false), true, 'as fast on the flat, and that takes legs');
});

/** Flat out round one of the track's lines, steering and braking as tools/dev/trail_ride.mjs does. */
function track(name, from, sprint) {
  const l = trailLine(name), n = Math.ceil(l.long * 2), pts = Array.from({ length: n }, (_, i) => [...l.at(i / 2).slice(0, 2), l.bank(i / 2)]);
  const at = (d) => pts[l.closed ? ((Math.round(d * 2) % n) + n) % n : Math.max(0, Math.min(n - 1, Math.round(d * 2)))];
  const { k, ride } = on(MOUNTAIN, woods), a = at(from), b = at(from + 0.5);
  Object.assign(k, { x: a[0], z: a[1], y: terrain.height(a[0], a[1]), yaw: Math.atan2(-(b[0] - a[0]), -(b[1] - a[1])) });
  k.springs.rest();
  const long = l.closed ? l.long : l.long - 3 - from;
  let s = from, went = 0, t = 0, off = 0, hardest = 0, hit = 0;
  for (; went < long && t < 200; t += DT) {
    const v = k.speed;
    let best = Infinity, on = s;
    for (let d = -2; d <= 6; d += 0.5) { const p = at(s + d), e = Math.hypot(p[0] - k.x, p[1] - k.z); if (e < best) [best, on] = [e, s + d]; }
    const ahead = 1.6 + 0.42 * Math.max(1, v), p = at(on + ahead), q = at(on + ahead + 0.5), w = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, out = p[2] * 0.6;
    const want = Math.atan2(-(p[0] - ((q[1] - p[1]) / w) * out - k.x), -(p[1] + ((q[0] - p[0]) / w) * out - k.z)), turn = Math.atan2(Math.sin(want - k.yaw), Math.cos(want - k.yaw));
    let limit = Infinity;
    for (let d = 3; d <= Math.max(9, (v * v) / 9 + 6); d += 3) {
      const [e, f, g] = [at(on + d), at(on + d + 3), at(on + d + 6)];
      let bend = Math.atan2(g[0] - f[0], g[1] - f[1]) - Math.atan2(f[0] - e[0], f[1] - e[1]);
      bend = Math.abs(Math.atan2(Math.sin(bend), Math.cos(bend))) / 3 / (1 + Math.abs(f[2]));
      limit = Math.min(limit, Math.sqrt(8.5 / Math.max(bend, 0.01) + 7 * Math.max(0, d - 3)));
    }
    went += on - s;
    s = l.closed ? on % l.long : on;
    off = Math.max(off, best);
    const bump = ride({ steer: Math.max(-1, Math.min(1, -turn * 2.6)), throttle: v < limit ? 1 : 0, brake: v > limit + 1 ? 0.7 : 0, sprint });
    hardest = Math.max(hardest, k.springs.landed);
    if (bump > k.springs.landed * 0.5 + 0.01) hit = Math.max(hit, bump);
  }
  return { t, off, hardest, hit, round: went >= long };
}

test('the track in the woods with the key held all the way: round it sooner, over everything on it and into nothing', (t) => {
  for (const [name, from, wide] of [['loop', 0, 2.3], ['side', 1, 0.6], ['back', 1, 1]]) {
    const along = track(name, from, false), race = track(name, from, true);
    t.diagnostic(`${name}: ${along.t.toFixed(1)} s pedalling, ${race.t.toFixed(1)} s with the sprint; ${race.off.toFixed(2)} m off its middle at most, landing at ${race.hardest.toFixed(1)} m/s`);
    assert.ok(along.round && race.round, `${name}: all the way`);
    assert.ok(race.t < along.t * 0.93, `${name}: ${race.t.toFixed(1)} s against ${along.t.toFixed(1)}`);
    assert.equal(race.hit, 0, `${name}: ran into something at ${race.hit.toFixed(1)} m/s`);
    assert.ok(race.off < wide, `${name}: ${race.off.toFixed(2)} m off its middle`);
    assert.ok(race.hardest < 5.2, `${name}: down at ${race.hardest.toFixed(1)} m/s`);
  }
});

test('the big ramp with the key held: over the lip and down on its landing, a hop on the lip included', (t) => {
  const [dx, dz] = runWay(), P = onRun(0), along = (x, z) => (x - P[0]) * dx + (z - P[1]) * dz;
  for (const [v, hop] of [[0, false], [6, false], [8.6, false], [0, true], [8.6, true]]) {
    const { bikes, k, ride } = on(MOUNTAIN, woods), a = onRun(1);
    Object.assign(k, { x: a[0], z: a[1], y: PLATFORM.y + 0.3, yaw: Math.atan2(-dx, -dz), speed: v });
    k.y = woods.groundAt(k.x, k.z, k.y, 0.6).y;
    k.springs.rest();
    let most = 0;
    for (let i = 0; i < 1500 && !bikes.flew; i++) {
      const u = along(k.x, k.z);
      if (hop && u > LIP - 1.1 && u < LIP - 0.6) bikes.hop();
      ride({ throttle: 1, sprint: true });
      most = Math.max(most, k.speed);
    }
    const down = along(k.x, k.z);
    t.diagnostic(`from ${v} m/s${hop ? ', a hop on the lip' : ''}: ${bikes.flew.toFixed(1)} m through the air, down ${(down - LIP).toFixed(1)} m past the lip, at most ${(most * 3.6).toFixed(0)} km/h`);
    assert.ok(down > LIP + LANDING.at && down < LAND_TO, `down at ${down.toFixed(1)}`);
    assert.ok(most <= 14.001, `${most.toFixed(2)} m/s`);
  }
});
