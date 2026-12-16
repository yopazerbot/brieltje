import test from 'node:test';
import assert from 'node:assert/strict';
import { apart, bodyOf, collide, CRASH, energy, massOf, resting, slide, touch, velocityAt } from './carCrash.mjs';

const SPEC = {
  hatch: { model: 'proc:street-hatch', length: 4.25, width: 1.79, height: 1.46 },
  estate: { model: 'proc:street-estate', length: 4.69, width: 1.83, height: 1.47 },
  van: { model: 'proc:street-van', length: 5.53, width: 2, height: 2.5 },
  tesla: { model: '/models/model-y.glb', length: 4.79, width: 1.92, height: 1.62 },
};
const open = () => true;
const body = (k, x, z, yaw = 0, vx = 0, vz = 0, w = 0) => bodyOf(SPEC[k], { x, z, yaw }, vx, vz, w);
/** Everything the pair has: its push along x and z, and its turn about the middle of the plan. */
const sum = (...l) => l.reduce((t, b) => [t[0] + b.m * b.vx, t[1] + b.m * b.vz, t[2] + b.I * b.w + b.m * (b.z * b.vx - b.x * b.vz)], [0, 0, 0]);
let seed = 7;
const rnd = (a, b) => a + (b - a) * ((seed = (seed * 16807) % 2147483647) / 2147483647);

test('weights: a van weighs more than an estate, that more than a small car', () => {
  assert.ok(massOf(SPEC.van) > massOf(SPEC.estate) && massOf(SPEC.estate) > massOf(SPEC.hatch));
  assert.equal(massOf(SPEC.tesla), 1950);
  assert.ok(massOf({ model: 'x', length: 4, width: 2, height: 1.5 }) > 800);
  assert.ok(massOf({ model: 'constructor', length: 4, width: 2, height: 1.5 }) > 800);
});

test('touch: apart, overlapping, and within a gap; the way out points from b to a', () => {
  const a = body('hatch', 0, 0), b = body('hatch', 0, -5);
  assert.equal(touch(a, b), null);
  const near = touch(a, b, 1);
  assert.ok(near && near.depth < 0 && near.depth > -1);
  b.z = -4;
  const c = touch(a, b);
  assert.ok(Math.abs(c.depth - 0.25) < 1e-9 && Math.abs(c.nz - 1) < 1e-9 && Math.abs(c.x) < 1e-6);
  assert.ok(Math.abs(c.z + 2.1) < 0.2, `${c.z}`);
});

test('touch gives mirrored answers whichever car is asked first', () => {
  for (let i = 0; i < 400; i++) {
    const a = body('hatch', rnd(-3, 3), rnd(-3, 3), rnd(-3, 3)), b = body('van', 0, 0, rnd(-3, 3));
    const c = touch(a, b), d = touch(b, a);
    assert.equal(!!c, !!d);
    if (c) assert.ok(Math.abs(c.depth - d.depth) < 0.0021);
  }
});

test('a crash keeps the pair\'s momentum and turn, and never adds energy (5000 at random)', () => {
  const kinds = Object.keys(SPEC);
  let met = 0;
  for (let i = 0; i < 5000; i++) {
    const a = body(kinds[i % 4], rnd(-4, 4), rnd(-4, 4), rnd(-3.2, 3.2), rnd(-50, 50), rnd(-50, 50), rnd(-1, 1));
    const b = body(kinds[(i >> 2) % 4], 0, 0, rnd(-3.2, 3.2), rnd(-20, 20), rnd(-20, 20), rnd(-1, 1));
    const c = touch(a, b);
    if (!c) continue;
    const was = sum(a, b), e = energy(a) + energy(b);
    const { speed } = collide(a, b, c);
    if (!speed) continue;
    met++;
    const is = sum(a, b);
    assert.ok(Math.abs(is[0] - was[0]) < 1e-5 && Math.abs(is[1] - was[1]) < 1e-5);
    if (Math.abs(a.w) < CRASH.spin && Math.abs(b.w) < CRASH.spin) assert.ok(Math.abs(is[2] - was[2]) < 1e-3, `${is[2]} ${was[2]}`);
    assert.ok(energy(a) + energy(b) <= e + 1e-6);
    // And they no longer close where they touch.
    const [p, q] = [velocityAt(a, c.x, c.z), velocityAt(b, c.x, c.z)];
    if (Math.abs(a.w) < CRASH.spin && Math.abs(b.w) < CRASH.spin) assert.ok((p[0] - q[0]) * c.nx + (p[1] - q[1]) * c.nz > -1e-6);
  }
  assert.ok(met > 1000, `${met}`);
});

/** Two bodies a frame at a time until b rests; a runs on without tyres. */
function crash(a, b, seconds = 10) {
  let first = null;
  for (let i = 0; i < seconds * 120; i++) {
    a.x += a.vx / 120;
    a.z += a.vz / 120;
    a.yaw += a.w / 120;
    const c = touch(a, b);
    if (c) {
      const hit = collide(a, b, c);
      first ??= { hit, a: { ...a }, b: { ...b } };
      apart(a, b, c, open);
    }
    slide(b, 1 / 120, open);
  }
  return first;
}

test('rammed from behind at 36 km/h: it shoots forward, the other loses the matching speed', () => {
  const a = body('tesla', 0, 6, 0, 0, -10), b = body('hatch', 0, 0);
  const f = crash(a, b);
  assert.ok(Math.abs(f.hit.speed - 10) < 1e-9);
  assert.ok(Math.abs((10 + f.a.vz) * a.m + f.b.vz * b.m) < 1e-6, 'what one lost, the other got');
  assert.ok(f.b.vz < -6 && f.a.vz > -6.5 && f.a.vz < 0);
  assert.ok(resting(b) && b.z < -4 && b.z > -20, `${b.z}`);
  assert.ok(Math.abs(b.x) < 0.2);
});

test('a van moves less than a small car, and takes more speed', () => {
  const run = (k) => {
    const a = body('estate', 0, 7, 0, 0, -10), b = body(k, 0, 0);
    const f = crash(a, b);
    return { moved: -b.z, kept: -f.a.vz };
  };
  const [van, hatch] = [run('van'), run('hatch')];
  assert.ok(van.moved < hatch.moved * 0.75, `${van.moved} ${hatch.moved}`);
  assert.ok(van.kept < hatch.kept);
});

test('spin: hit on its back right corner from behind it turns left, on the left to the right; side on at the nose too', () => {
  for (const s of [1, -1]) {
    const a = body('tesla', 1.3 * s, 6, 0, 0, -12), b = body('hatch', 0, 0);
    const f = crash(a, b);
    assert.ok(f.b.w * s > 0.3, `${s} ${f.b.w}`);
    assert.ok(f.a.w * s > 0, 'the one that hits turns the same way round');
    // From its right, at the nose or the tail: pushed left, the nose goes left (yaw grows), the tail the other way.
    const c = body('tesla', 5, -1.5 * s, Math.PI / 2, -12, 0), d = body('hatch', 0, 0);
    assert.ok(crash(c, d).b.w * s > 0.5);
  }
});

test('a touch at walking pace only nudges it', () => {
  const b = body('hatch', 0, 0);
  const a = body('tesla', 0, 5, 0, 0, -1);
  a.vz = -1;
  const c0 = touch(a, b, 1);
  collide(a, b, c0);
  slide(b, 0.5, open);
  for (let i = 0; i < 20; i++) slide(b, 0.5, open);
  assert.ok(resting(b) && b.z < -0.02 && b.z > -0.5, `${b.z}`);
});

test('it comes to rest from any push, sooner sideways than along, and the tyres never speed it up', () => {
  const far = (vx, vz, w) => {
    const b = body('estate', 0, 0, 0, vx, vz, w);
    let e = energy(b);
    for (let i = 0; i < 60 * 12 && !resting(b); i++) {
      slide(b, 1 / 60, open);
      assert.ok(energy(b) <= e + 1e-6);
      e = energy(b);
    }
    assert.ok(resting(b), `${vx} ${vz} ${w}`);
    assert.deepEqual([b.vx, b.vz, b.w], [0, 0, 0]);
    return Math.hypot(b.x, b.z);
  };
  const [along, across] = [far(0, -8, 0), far(8, 0, 0)];
  assert.ok(along > across * 1.4 && along < 14 && across > 3, `${along} ${across}`);
  for (let i = 0; i < 100; i++) far(rnd(-25, 25), rnd(-25, 25), rnd(-6, 6));
});

test('the same slide at 20 and at 60 frames a second ends in the same place', () => {
  const end = (dt) => {
    const b = body('hatch', 0, 0, 0.4, 5, -7, 2.5);
    for (let t = 0; t < 8; t += dt) slide(b, dt, open);
    return b;
  };
  const [p, q] = [end(0.05), end(1 / 60)];
  assert.ok(Math.hypot(p.x - q.x, p.z - q.z) < 0.05 && Math.abs(p.yaw - q.yaw) < 0.03, `${JSON.stringify([p, q])}`);
});

/** A wall across z from -10 to -10.1 (10 cm), as boxes against boxes. */
const wallFree = (x, z, yaw, hl, hw) => !touch({ x, z, yaw, hl, hw }, { x: 0, z: -10.05, yaw: 0, hl: 0.05, hw: 200 });

test('no tunnelling: at top speed, in slow frames, a 10 cm wall still stops it', () => {
  for (const v of [5, 20, 56, 90]) {
    for (const yaw of [0, 0.5, 1.57, 2.3]) {
      const b = body('hatch', 0, 0, yaw, 3, -v, 1);
      let hardest = 0;
      for (let i = 0; i < 60; i++) {
        hardest = Math.max(hardest, slide(b, 0.2, wallFree)?.speed ?? 0);
        assert.ok(b.z > -10 && wallFree(b.x, b.z, b.yaw, b.hl, b.hw), `${v} ${yaw} ${b.z}`);
      }
      assert.ok(resting(b));
      if (v > 10) assert.ok(hardest > 3);
    }
  }
});

test('a wall it meets at an angle turns it along itself and never speeds it up', () => {
  const b = body('hatch', 0, -5, 1.1, -9, -5);
  let e = energy(b);
  for (let i = 0; i < 400; i++) {
    slide(b, 1 / 60, wallFree);
    assert.ok(energy(b) <= e * 1.02 + 1e-6, `${energy(b)} ${e}`);
    e = energy(b);
  }
  assert.ok(b.x < -5, 'it went on along the wall');
  assert.ok(resting(b) && b.yaw > 1.2, `its nose came round off the wall: ${b.yaw}`);
});

test('pushed against a wall it stays put: the two are never in each other for good', () => {
  const b = body('hatch', 0, -7.8), a = body('tesla', 0, -2, 0, 0, -6);
  for (let i = 0; i < 600; i++) {
    a.vz = Math.max(-6, a.vz - 4 / 120); // its driver keeps the throttle down
    a.x += a.vx / 120;
    a.z += a.vz / 120;
    const c = touch(a, b);
    if (c) {
      collide(a, b, c);
      apart(a, b, c, (o, x, z) => wallFree(x, z, o.yaw, o.hl, o.hw));
    }
    slide(b, 1 / 120, wallFree);
    assert.ok(wallFree(b.x, b.z, b.yaw, b.hl, b.hw));
    assert.ok((touch(a, b)?.depth ?? 0) < 0.06, `${i} ${touch(a, b)?.depth}`);
  }
  assert.ok(Math.abs(a.vz) < 0.5 || a.z - b.z > 3);
});
