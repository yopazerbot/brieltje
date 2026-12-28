import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';

// The solver as the game runs it (world/rigid.ts has no imports).
const source = readFileSync(new URL('./rigid.ts', import.meta.url), 'utf8').replaceAll('export ', '');
const { RigidBody, Pole, rotate, leanQuat, axisAngle, stepTogether } = new Function(stripTypeScriptTypes(source) + '\nreturn { RigidBody, Pole, rotate, leanQuat, axisAngle, stepTogether };')();

/** Flat ground at 0, and optionally a wall along x = wallX (the solid side beyond it). */
const flat = (wallX = Infinity) => ({
  ground: () => 0,
  wall: (a, b, r) => (b[0] + r > wallX ? [-1, 0] : null),
});

/** A wheelie bin: 12 kg, 0.58 x 1.0 x 0.72 m, its corners round its middle. */
const BIN = (() => {
  const half = [0.29, 0.5, 0.36];
  const points = [];
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) points.push([x * half[0], y * half[1], z * half[2]]);
  return { mass: 12, half, points, bounce: 0.25, friction: 0.6, radius: 0.3 };
})();

const run = (body, world, seconds) => {
  for (let t = 0; t < seconds; t += 1 / 60) body.step(1 / 60, world);
};
const lowest = (body) => Math.min(...body.spec.points.map((c) => body.p[1] + rotate(body.q, c)[1]));
const upY = (body) => rotate(body.q, [0, 1, 0])[1];

test('a dropped bin lands, settles on its bottom and goes to sleep', () => {
  const b = new RigidBody(BIN, [0, 2, 0], [0, 0, 0, 1]);
  run(b, flat(), 4);
  assert.ok(b.asleep, 'asleep');
  assert.ok(Math.abs(lowest(b)) < 0.02, `resting on the ground (${lowest(b)})`);
  assert.ok(upY(b) > 0.99, 'still upright');
  assert.ok(b.knock > 3, 'it knocked on landing');
});

test('a bin tipped past its balance falls over and lies still on its side', () => {
  const b = new RigidBody(BIN, [0, 0.55, 0], axisAngle(0, 0, 1, 0.7));
  run(b, flat(), 6);
  assert.ok(b.asleep, 'asleep');
  assert.ok(Math.abs(upY(b)) < 0.1, `on its side (up.y ${upY(b)})`);
  assert.ok(lowest(b) > -0.03 && lowest(b) < 0.02, 'on the ground, not in it');
  for (const x of [...b.p, ...b.q]) assert.ok(Number.isFinite(x), 'finite');
});

test('a bin pushed along the ground slides, tumbles and stops by friction', () => {
  const b = new RigidBody(BIN, [0, 0.5, 0], [0, 0, 0, 1]);
  b.impulse([12 * 8, 12 * 1.5, 0], [-0.1, 0.35, 0]); // a bumper at 8 m/s, low on its side
  run(b, flat(), 8);
  assert.ok(b.asleep, 'asleep');
  assert.ok(b.p[0] > 1 && b.p[0] < 15, `went some way (${b.p[0]} m)`);
  assert.ok(Math.abs(b.p[2]) < 1.5, 'roughly straight on');
  assert.ok(lowest(b) > -0.03, 'not sunk into the ground');
});

test('a wall stops it and sends it back a little', () => {
  const b = new RigidBody(BIN, [0, 0.5, 0], [0, 0, 0, 1]);
  b.impulse([12 * 6, 0, 0], [0, 0, 0]);
  run(b, flat(1.5), 5);
  assert.ok(b.p[0] + BIN.radius <= 1.5 + 1e-6, `kept out of the wall (${b.p[0]})`);
});

test('a pole wobbles back from a small push and stays bent after a hard one', () => {
  const spec = { hz: 2.2, damping: 0.12, yield: 0.12, maxBend: 1.3 };
  const p = new Pole(spec);
  p.push(1, 0, 0.6); // walked into
  for (let t = 0; t < 6; t += 1 / 60) p.step(1 / 60);
  assert.ok(p.asleep, 'still again');
  assert.ok(Math.hypot(...p.bend) < 0.02, `no lasting bend (${p.bend})`);

  p.push(0, 1, 14); // a car
  let most = 0;
  for (let t = 0; t < 6; t += 1 / 60) {
    p.step(1 / 60);
    most = Math.max(most, Math.hypot(...p.lean));
  }
  assert.ok(p.asleep, 'still again');
  assert.ok(p.bend[1] > 0.5, `bent over towards the push (${p.bend})`);
  assert.ok(Math.hypot(...p.bend) <= spec.maxBend + 1e-9, 'no further than flat');
  assert.ok(most <= spec.maxBend + spec.yield + 1e-9, 'never through the ground');
});

test('leanQuat tilts the top towards the lean', () => {
  const top = rotate(leanQuat(0.3, 0), [0, 1, 0]);
  assert.ok(top[0] > 0.29 && top[0] < 0.3, `towards +x (${top})`);
  assert.ok(Math.abs(top[2]) < 1e-9);
  const top2 = rotate(leanQuat(0, -0.5), [0, 1, 0]);
  assert.ok(top2[2] < -0.47, `towards -z (${top2})`);
});

// Bodies among themselves (bump, stepTogether), as looseProps.ts steps those near each other.
const box = (mass, w, h, d, more = {}) => ({ mass, half: [w / 2, h / 2, d / 2], points: [-1, 1].flatMap((x) => [-1, 1].flatMap((y) => [-1, 1].map((z) => [(x * w) / 2, (y * h) / 2, (z * d) / 2]))), bounce: 0.2, friction: 0.5, radius: Math.min(w, d) / 2, ...more });
const CRATE = box(9, 0.4, 0.28, 0.3);
const BALL = { ...box(0.45, 0.22, 0.22, 0.22, { bounce: 0.6, friction: 0.7 }), ball: 0.11 };
const together = (bodies, world, seconds, each = () => {}) => {
  const [first, second] = [[], []];
  bodies.forEach((a, i) => bodies.slice(i + 1).forEach((b) => (first.push(a), second.push(b))));
  const hard = [];
  let most = 0;
  for (let t = 0; t < seconds; t += 1 / 60) {
    stepTogether(bodies.filter((b) => !b.asleep), first, second, hard, 1 / 60, world);
    most = Math.max(most, ...hard);
    each(t);
  }
  return most;
};
const stack = (n, x = 0) => Array.from({ length: n }, (_, k) => new RigidBody(CRATE, [x, 0.14 + k * 0.28, 0], axisAngle(0, 1, 0, k * 0.05)));

test('a stack of four crates stands still and goes to sleep where it was put', () => {
  const s = stack(4);
  together(s, flat(), 3);
  s.forEach((b, k) => {
    assert.ok(b.asleep, `crate ${k} asleep`);
    assert.ok(Math.hypot(b.p[0], b.p[2]) < 0.03, `crate ${k} not crept off (${b.p})`);
    assert.ok(Math.abs(b.p[1] - (0.14 + k * 0.28)) < 0.01, `crate ${k} at its height (${b.p[1]})`);
    assert.ok(upY(b) > 0.999, `crate ${k} level`);
  });
});

test('a stack struck low comes down: every crate ends on the ground or on another, and all sleep', () => {
  const s = stack(4);
  s[0].impulse([9 * 7, 9, 0], [-0.2, 0.2, 0.05]);
  together(s, flat(), 9);
  for (const b of s) {
    assert.ok(b.asleep, 'asleep');
    assert.ok(lowest(b) > -0.03, `not sunk in (${lowest(b)})`);
    assert.ok(b.p[1] < 0.6, `down (${b.p[1]})`);
  }
  for (const [i, a] of s.entries()) for (const b of s.slice(i + 1)) assert.ok(Math.hypot(a.p[0] - b.p[0], a.p[1] - b.p[1], a.p[2] - b.p[2]) > 0.22, 'none inside another');
});

test('a bin shoved into a bin moves it, and gives up speed for it', () => {
  const a = new RigidBody(BIN, [0, 0.5, 0], [0, 0, 0, 1]);
  const b = new RigidBody(BIN, [1.2, 0.5, 0.1], [0, 0, 0, 1]);
  b.asleep = true;
  const alone = new RigidBody(BIN, [0, 0.5, 0], [0, 0, 0, 1]);
  for (const o of [a, alone]) o.impulse([12 * 5, 0, 0], [0, 0.35, 0]);
  const met = together([a, b], flat(), 6);
  run(alone, flat(), 6);
  assert.ok(met > 2, `they met (${met} m/s)`);
  assert.ok(b.p[0] > 1.35, `the second went on (${b.p[0]})`);
  assert.ok(a.p[0] < alone.p[0] - 0.2, `the first stopped short (${a.p[0]} against ${alone.p[0]})`);
  assert.ok(a.asleep && b.asleep, 'both asleep');
  assert.ok(Math.hypot(a.p[0] - b.p[0], a.p[2] - b.p[2]) > 0.5, 'side by side');
});

test('one that may not wake stands like a wall', () => {
  const b = new RigidBody(BIN, [1.2, 0.5, 0], [0, 0, 0, 1]);
  b.asleep = true;
  b.rouse = () => false;
  const a = new RigidBody(CRATE, [0, 0.14, 0], [0, 0, 0, 1]);
  a.impulse([9 * 6, 0, 0], [0, 0.14, 0]);
  together([a, b], flat(), 4);
  assert.deepEqual([...b.p], [1.2, 0.5, 0]);
  assert.ok(a.p[0] < 0.8, `stopped before it (${a.p[0]})`);
});

test('a ball rolls on, turning as it goes, and stops; a bin sends it back', () => {
  const b = new RigidBody(BALL, [0, 0.11, 0], [0, 0, 0, 1]);
  b.impulse([0.45 * 6, 0, 0], [0, 0.11, 0]);
  let spun = 0;
  for (let t = 0; t < 1; t += 1 / 60) b.step(1 / 60, flat());
  spun = Math.abs(b.w[2]) * 0.11;
  assert.ok(Math.abs(spun - b.v[0]) < 0.3, `it rolls, it doesn't slide (${spun} for ${b.v[0]} m/s)`);
  run(b, flat(), 30);
  assert.ok(b.asleep, 'it stops');
  assert.ok(b.p[0] > 6 && b.p[0] < 60, `some way off (${b.p[0]} m)`);
  assert.ok(Math.abs(b.p[1] - 0.11) < 0.01, 'on the ground');
  const c = new RigidBody(BALL, [0, 0.11, 0], [0, 0, 0, 1]);
  const bin = new RigidBody(BIN, [2, 0.5, 0], [0, 0, 0, 1]);
  bin.asleep = true;
  c.impulse([0.45 * 8, 0, 0], [0, 0.11, 0]);
  together([c, bin], flat(), 2);
  assert.ok(c.p[0] < 1.5, `sent back (${c.p[0]})`);
  assert.ok(bin.p[0] - 2 < 0.2, 'the bin hardly moved');
});

test('two balls: the one struck takes the speed', () => {
  const a = new RigidBody(BALL, [0, 0.11, 0], [0, 0, 0, 1]);
  const b = new RigidBody(BALL, [1, 0.11, 0], [0, 0, 0, 1]);
  a.impulse([0.45 * 4, 0, 0], [0, 0.11, 0]);
  let most = 0;
  together([a, b], flat(), 1, () => { most = Math.max(most, b.v[0] - a.v[0]); });
  assert.ok(most > 1, `the second went off ${most} m/s faster`);
  assert.ok(b.p[0] - a.p[0] > 0.21, 'not in each other');
});

const ring = (r, y, n) => Array.from({ length: n }, (_, i) => [Math.cos((i * 2 * Math.PI) / n) * r, y, Math.sin((i * 2 * Math.PI) / n) * r]);
/** Small ones: an empty tin, a bucket, a traffic cone. */
const SMALL = {
  tin: { mass: 0.09, air: 0.9, half: [0.0425, 0.0575, 0.0425], points: [...ring(0.0425, -0.0575, 6), ...ring(0.0425, 0.0575, 6)], bounce: 0.35, friction: 0.45, radius: 0.08 },
  bucket: { mass: 0.9, air: 0.4, half: [0.153, 0.14, 0.153], points: [...ring(0.11, -0.14, 6), ...ring(0.153, 0.135, 8)], bounce: 0.3, friction: 0.5, radius: 0.15 },
  cone: { mass: 1.8, half: [0.15, 0.13, 0.15], points: [[-0.15, -0.13, -0.15], [0.15, -0.13, -0.15], [-0.15, -0.13, 0.15], [0.15, -0.13, 0.15], ...ring(0.026, 0.37, 4)], bounce: 0.3, friction: 0.7, radius: 0.15 },
};

test('what is round or tapered comes to rest too, wherever it was thrown', () => {
  let seed = 7;
  const roll = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff) * 2 - 1;
  for (const [name, spec] of Object.entries(SMALL)) for (let k = 0; k < 20; k++) {
    const b = new RigidBody(spec, [0, 0.7, 0], [0, 0, 0, 1]);
    b.v = [roll() * 5, roll() * 3, roll() * 5];
    b.w = [roll() * 15, roll() * 15, roll() * 15];
    run(b, flat(), 14);
    assert.ok(b.asleep, `${name}, throw ${k}`);
    assert.ok(Math.hypot(b.p[0], b.p[2]) < 12, `${name} ran off, throw ${k}`);
  }
});

test('a small one struck off its middle does not run off on its spin', () => {
  const b = new RigidBody(SMALL.tin, [0, 0.06, 0], [0, 0, 0, 1]);
  b.impulse([0.09 * 12, 0.09 * 6, 0], [-0.04, 0.1, 0.04]);
  run(b, flat(), 12);
  assert.ok(Math.hypot(...b.w) === 0 && Math.hypot(b.p[0], b.p[2]) < 20, `${Math.hypot(b.p[0], b.p[2]).toFixed(1)} m off`);
});

test('thrown up under a roof it comes back down', () => {
  const b = new RigidBody(BIN, [0, 0.5, 0], [0, 0, 0, 1]);
  const under = { ...flat(), roof: (a, c) => a[1] < 2.4 && c[1] > 2.4 };
  b.v = [0.5, 9, 0];
  let top = 0;
  for (let t = 0; t < 5; t += 1 / 60) {
    b.step(1 / 60, under);
    top = Math.max(top, b.p[1]);
  }
  assert.ok(top > 1.5 && top < 2.4, `up to ${top}`);
  assert.ok(b.asleep && lowest(b) < 0.02);
});
