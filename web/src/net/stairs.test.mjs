// Feet on stairs (net/stairs.ts): the risers found where they are, strides of whole treads, landings with the foot on its tread.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Level, STAIR, Stairs, brought, foothold, footOver, onGround, swungOn, swungUp } from './stairs.ts';

/** A flight along -z: `n` risers of `rise` m, `going` m apart, the first at z = -from. */
const flight = (rise, going, n, from = 0.5) => (x, z) => rise * Math.min(n, Math.max(0, Math.floor((-z - from) / going) + 1));
const looked = (ground, at = 0, far = 1.5) => {
  const s = new Stairs();
  s.look(0, -at, 0, -1, ground(0, -at), far, ground);
  return s;
};

test('it finds the risers, going up and going down', () => {
  for (const [rise, going] of [[0.175, 0.28], [0.2, 0.24], [0.17, 0.3], [-0.175, 0.28], [-0.2, 0.24]]) {
    const s = looked(flight(rise, going, 14), 0);
    assert.ok(Math.abs(s.going - going) < 0.012, `${going}: ${s.going}`);
    assert.ok(Math.abs(s.rise - rise) < 1e-6);
    s.at.forEach((r, i) => assert.ok(Math.abs(r - (0.5 + going * i)) < 0.01));
  }
});

test('in the middle of a flight it knows the steps behind too', () => {
  const g = flight(0.175, 0.28, 14);
  const s = looked(g, 2);
  assert.ok(s.at[0] < 0 && s.at.length > 5);
  for (let d = -0.45; d < 1.4; d += 0.05) if (s.at.every((r) => Math.abs(r - d) > 0.012)) assert.ok(Math.abs(s.h(d) - g(0, -2 - d)) < 1e-6, `${d}`);
});

test('flat ground, a slope and a wall are no stairs', () => {
  assert.equal(looked(() => 0).at.length, 0);
  for (const steep of [0.36, 0.7, 1.2]) assert.equal(looked((x, z) => -z * steep).at.length, 0);
  assert.equal(looked((x, z) => (z < -0.6 ? 1.2 : 0)).at.length, 0);
});

test('on a rope over a roof the steps far below are no stairs, and back on the floor it finds the next flight', () => {
  const roof = (x, z) => (z < -0.4 ? -6.8 : -7), s = new Stairs();
  s.look(0, 0, 0, -1, 0, 1.5, roof);
  assert.equal(s.at.length, 0);
  const g = flight(0.175, 0.28, 14);
  s.look(0, 0, 0, -1, 0, 1.5, g);
  assert.ok(s.at.length > 2);
  s.look(0, -0.3, 0, -1, 0, 1.5, roof); // from the stairs onto the rope
  assert.equal(s.at.length, 0);
});

test('it looks again only after some way or a turn, and straight on only at the new end', () => {
  let n = 0;
  const g = flight(0.175, 0.28, 14);
  const s = new Stairs();
  const ground = (x, z) => (n++, g(x, z));
  s.look(0, 0, 0, -1, 0, 1.2, ground);
  const first = n;
  assert.ok(first < 80, `${first} looks`); // (8 for each riser: does it stand askew to the others)
  for (let d = 0; d < STAIR.again - 0.01; d += 0.02) s.look(0, -d, 0, -1, 0, 1.2, ground);
  assert.equal(n, first);
  for (let d = STAIR.again; d < 4; d += 0.07) s.look(0, -d, 0, -1, g(0, -d), 1.2, ground);
  assert.ok((n - first) / 15 < 26, `${(n - first) / 15} looks each time`);
  // What it knows then is what a look from there finds.
  const at = -s.s(0, 0); // where it looked last
  const fresh = looked(g, at, 1.2);
  assert.equal(s.at.length, fresh.at.length);
  s.at.forEach((r, i) => assert.ok(Math.abs(r - fresh.at[i]) < 0.02, `${r} ${fresh.at[i]}`));
  for (let d = -0.4; d < 1.2; d += 0.05) if (s.at.every((r) => Math.abs(r - d) > 0.02)) assert.ok(Math.abs(s.h(d) - g(0, -at - d)) < 1e-6, `${d}`);
  n = 0;
  s.look(0, -at, 0.3, -0.954, g(0, -at), 1.2, ground);
  assert.ok(n > 20);
});

test('a stride is a whole number of treads, one or two walking, no more than a leg can take running', () => {
  const s = looked(flight(0.175, 0.28, 14));
  for (const [step, pace, n] of [[0.54, 0.7, 1], [0.74, 1.4, 2], [0.93, 2.45, 3], [1.23, 3.5, 4]]) assert.ok(Math.abs(s.fit(step, pace) / s.going - n) < 0.01, `${pace} m/s: ${s.fit(step, pace) / s.going}`);
  assert.equal(looked(() => 0).fit(0.74, 1.4), 0.74);
});

test('a foot comes down on one tread: its toes clear of the riser, going down its heel', () => {
  const { front, back } = footOver(1);
  const up = looked(flight(0.175, 0.28, 14));
  const down = looked(flight(-0.175, 0.28, 14));
  for (let d = 0; d < 1.2; d += 0.03) {
    const a = up.place(d, front, back);
    assert.ok(Math.abs(a - d) <= STAIR.shift, `moved ${a - d}`);
    assert.ok(up.h(a + front) - up.h(a + (front - back) / 2) < 1e-6, 'toes no higher than the tread under the middle of the foot');
    for (const r of up.at) assert.ok(!(a + front > r + 1e-9 && a < r - 0.03), `toes in the riser at ${r}: ${a}`);
    const b = down.place(d, front, back);
    for (const r of down.at) assert.ok(!(b - back < r - 1e-9 && b > r), `heel in the riser at ${r}: ${b}`);
  }
});

test('each foot takes as many treads, and what is a little further off does not change that', () => {
  const s = looked(flight(0.175, 0.28, 30), 0, 6);
  const { front, back } = footOver(1);
  const mid = (front - back) / 2;
  const tread = (d) => s.at.filter((r) => r <= d).length;
  const step = s.fit(0.93, 2.45); // three treads
  let on = s.place(0.6, front, back);
  let lands = 0.6;
  for (let i = 0; i < 4; i++) {
    lands += step + [0.08, -0.09, 0.07, -0.08][i];
    const next = s.place(lands, front, back, on + mid);
    assert.equal(tread(next + mid) - tread(on + mid), 3, `step ${i}`);
    on = next;
  }
});

test('the way of a foot in the air: over every tread, without a jump', () => {
  for (const rise of [0.175, -0.175]) {
    const s = looked(flight(rise, 0.28, 14));
    let most = 0;
    for (let d = 0; d < 1.4; d += 0.01) {
      assert.ok(s.line(d) >= s.h(d) - 1e-9, `${d}`);
      most = Math.max(most, Math.abs(s.line(d + 0.01) - s.line(d)));
    }
    assert.ok(most < 0.01 * (0.175 / 0.28) * 1.1, `${most}`);
  }
});

test('the first riser up in front of the toes', () => {
  const up = looked(flight(0.175, 0.28, 14));
  assert.ok(Math.abs(up.wall(0.3, 1) - 0.5) < 0.01);
  assert.ok(Number.isNaN(up.wall(0.52, 0.7)));
  assert.ok(Number.isNaN(looked(flight(-0.175, 0.28, 14)).wall(0, 1.4)));
});

test('the hips go up in a line: no jump, at the flight\'s own slope', () => {
  const s = looked(flight(0.175, 0.28, 14));
  let most = 0;
  for (let d = 0; d < 1.4; d += 0.01) most = Math.max(most, s.ramp(d + 0.01) - s.ramp(d));
  assert.ok(most / 0.01 < (0.175 / 0.28) * 1.08, `${most / 0.01}`);
  assert.ok(Math.abs(s.steep(1) - 0.625) < 0.04);
});

test('the hips go up in a line wherever the stair is looked at anew: never a tread more or less in one picture', () => {
  // (29 Dec 2026: a riser is found to within some mm, and one right under them as they looked was counted twice or left out:
  // on up to one flight in ten, the live game's as well, the whole body went a tread, 18 to 23 cm, up or down in one picture.)
  for (const up of [1, -1]) for (const pace of [1.4, 2.45, 3.5]) for (const hz of [30, 60, 144]) {
    const g = flight(0.175 * up, 0.25, 14, 1);
    let leaps = 0;
    for (let i = 0; i < 60; i++) {
      const s = new Stairs();
      let was = NaN;
      for (let d = (i * 0.61803) % 0.25; d < 5; d += pace / hz) {
        s.look(0, -d, 0, -1, g(0, -d), 1.2, g, 0);
        const y = s.ramp(s.s(0, -d));
        if (Math.abs(y - was) > 0.09 + (pace / hz) * 0.7) leaps++;
        was = y;
      }
    }
    assert.equal(leaps, 0, `${up > 0 ? 'up' : 'down'} at ${pace} m/s, ${hz} pictures a second: ${leaps} leaps on 60 flights`);
  }
});

test('which way a stair goes on: straight on as it was looked along, round a bend turned with it', () => {
  const at = { x: 0, z: 0 }, way = { x: 0, z: 0 };
  for (const bend of [0, 0.8, -0.8]) {
    const s = new Stairs();
    s.look(0, 0, 0, -1, 0, 1.5, flight(0.175, 0.28, 14), bend);
    for (const d of [0.1, 0.5, 1]) {
      s.spot(d, at);
      const { x, z } = at;
      s.spot(d + 0.01, at);
      s.way(d, way);
      assert.ok(Math.abs(Math.hypot(way.x, way.z) - 1) < 1e-9);
      assert.ok((way.x * (at.x - x) + way.z * (at.z - z)) / 0.01 > 0.999, `bend ${bend}, ${d} m on`);
    }
  }
});

test('a foot rises early going up and comes down late going down', () => {
  assert.ok(swungUp(0.4, true) > 0.65 && swungUp(1, true) === 1);
  assert.ok(swungUp(0.4, false) < 0.1 && swungUp(1, false) === 1);
});

test('a foot is on the ground over half its stride walking, less the faster it runs', () => {
  assert.ok(onGround(false, 1.4) > 0.5);
  assert.ok(onGround(true, 2.45) < 0.5 && onGround(true, 3.5) < onGround(true, 2.45) && onGround(true, 9) >= 0.3);
  assert.ok(swungOn(0) === 1 && Math.abs(swungOn(1)) < 1e-9 && Math.abs(swungOn(0.5) - 0.5) < 1e-9);
  for (let u = 0; u < 1; u += 0.05) assert.ok(swungOn(u + 0.05) <= swungOn(u));
});

test('a foot to stand on: on one tread, clear of the riser, whichever way it points', () => {
  const treads = flight(0.175, 0.28, 14);
  const kerb = (x) => (x > 0.3 ? 0.12 : 0); // along z: the feet point along it, and to it
  const heights = (ground, x, z, a) => {
    const y = ground(x + Math.sin(a) * 0.05, z + Math.cos(a) * 0.05);
    const at = (ahead, side) => ground(x + Math.sin(a) * ahead + Math.cos(a) * side, z + Math.cos(a) * ahead - Math.sin(a) * side) - y;
    return { up: Math.max(at(-0.07, 0), at(0.21, 0), at(0.12, 0.055), at(0.12, -0.055)), middle: at(0, 0) };
  };
  for (const [ground, turns] of [[treads, [Math.PI, 0, Math.PI / 2, 2.8]], [kerb, [0, 0.35, Math.PI / 2, -Math.PI / 2, Math.PI]]]) {
    for (const a of turns) {
      for (let d = 0; d < 0.6; d += 0.03) {
        const [x, z] = ground === kerb ? [d, 0] : [0, -1.5 - d];
        const out = { x: 0, z: 0 };
        foothold(x, z, Math.sin(a), Math.cos(a), ground(x, z), ground, out);
        const h = heights(ground, x + out.x, z + out.z, a);
        assert.ok(h.up < 0.01, `${ground === kerb ? 'kerb' : 'stairs'} ${a.toFixed(2)} at ${d.toFixed(2)}: ${h.up.toFixed(2)} m into the step`);
        assert.ok(h.middle > -0.01, 'the ankle over its own tread');
        assert.ok(Math.hypot(out.x, out.z) <= STAIR.shift + 0.02);
      }
    }
  }
  const out = { x: 1, z: 1 };
  for (const ground of [() => 3, (x, z) => x * 0.3 - z * 0.1]) {
    foothold(1, 2, 0, 1, ground(1, 2), ground, out);
    assert.ok(Math.hypot(out.x, out.z) < 1e-9, 'nothing on the flat or on a slope');
  }
});

test('the hips: standing they go there smoothly, moving as asked', () => {
  const level = new Level();
  const dt = 1 / 60;
  let y = 0;
  for (let i = 0; i < 30; i++) y = level.to(i * 0.01, false, dt); // up a flight at 0.6 m/s
  assert.ok(Math.abs(y - 0.29) < 1e-9);
  // Stopped, the feet ask for 17 cm lower: no faster than a body goes down, and there within half a second.
  let was = y;
  let fastest = 0;
  for (let i = 0; i < 30; i++) (y = level.to(0.12, true, dt)), (fastest = Math.max(fastest, Math.abs(y - was) / dt)), (was = y);
  assert.ok(fastest < 1.2 && Math.abs(y - 0.12) < 0.01, `${fastest} ${y}`);
  // On again before it is there: what was left fades.
  level.to(0.3, true, dt);
  const on = level.to(0.3, false, dt);
  assert.ok(on < 0.2);
  for (let i = 0; i < 40; i++) y = level.to(0.3, false, dt);
  assert.ok(Math.abs(y - 0.3) < 0.001);
  assert.equal(level.to(5, true, dt), 5); // put somewhere else: there at once
});

test('the hips: setting off again they go on from the speed they had', () => {
  for (const hz of [30, 60, 144]) {
    const level = new Level(), dt = 1 / hz, at = [];
    for (let i = 0; i < hz; i++) level.to(0.3, true, dt);
    for (let t = 0; t < 0.1; t += dt) at.push(level.to(0, true, dt)); // down onto a lower tread, and halfway there
    const on = at.length;
    for (let t = 0; t < 0.6; t += dt) at.push(level.to(at[0] - 0.25 + Math.min(1.2 * t, 0.2), false, dt)); // on again, up the next ones
    let jerk = 0;
    for (let i = on; i < on + 0.1 * hz; i++) jerk = Math.max(jerk, Math.abs(at[i] - 2 * at[i - 1] + at[i - 2]) * hz);
    assert.ok(jerk < 1, `${hz}/s: their speed changes by ${jerk.toFixed(2)} m/s at once`);
    assert.ok(Math.abs(at.at(-1) - (at[0] - 0.05)) < 0.01, 'and there they are');
  }
});

test('a landing is brought to its tread in the course of the swing, also when the stride stands still', () => {
  for (const u of [0, 0.3, 0.92, 0.95, 1]) assert.equal(brought(0, u), 0, `standing still at ${u}`); // (it was 0 / 0)
  for (const by of [0.01, 0.03, 0.09]) {
    let left = 1;
    for (let u = by; u <= 1; u += by) {
      const part = brought(by, u);
      assert.ok(part >= 0 && part <= 1, `${by} ${u}: ${part}`);
      left *= 1 - part;
    }
    assert.ok(left < 0.02, `there before it lands: ${left}`);
  }
});

test('on a winding stair the line bends along: the treads as far apart as they are, a place found back where it was put', () => {
  // The church's: treads of 0.245 rad round a middle 1.17 m to their left, 14.8 cm each.
  const r = 1.17, each = 0.245;
  const round = (x, z) => 0.148 * Math.min(20, Math.max(0, Math.floor(Math.atan2(-z, x + r) / each) + 1));
  const s = new Stairs(), a = 3.4 * each;
  s.look(r * Math.cos(a) - r, -r * Math.sin(a), -Math.sin(a), -Math.cos(a), round(r * Math.cos(a) - r, -r * Math.sin(a)), 1.4, round, 1 / r);
  const ahead = s.at.filter((q) => q > 0 && q < 1.4);
  assert.ok(ahead.length >= 4);
  ahead.forEach((q, i) => assert.ok(Math.abs(q - (0.6 + i) * each * r) < 0.02, `tread ${i} at ${q.toFixed(3)} m`));
  assert.ok(Math.abs(s.going - each * r) < 0.01 && Math.abs(s.rise - 0.148) < 1e-6);
  for (const q of [-0.4, 0.3, 1.2]) {
    const at = { x: 0, z: 0 };
    s.spot(q, at);
    assert.ok(Math.abs(s.s(at.x, at.z) - q) < 1e-9);
    assert.ok(Math.abs(Math.hypot(at.x + r, at.z) - r) < 1e-9, 'on the way they walk');
  }
  const looks = s.looks;
  const on = a + 0.2 / r;
  s.look(r * Math.cos(on) - r, -r * Math.sin(on), -Math.sin(on), -Math.cos(on), 0.6, 1.2, round, 1 / r);
  assert.equal(s.looks, looks, 'walking on round the bend it is the same line');
  s.look(0, 1, 0, -1, 0, 1.2, round, 0.05);
  assert.equal(s.s(0, 0), 1, 'as good as straight on: a straight line');
});

/** The church's stair, from (0, 0) on round a middle 1.17 m to the left (or the right), `way` up or down; straight on before it. */
const R = 1.17, EACH = 0.245;
const winds = (side = 1, way = 1) => (x, z) => {
  const a = Math.atan2(-z, side * x + R);
  return way * 0.148 * Math.min(20, Math.max(0, Math.floor((a < -1.4 ? a + 2 * Math.PI : a) / EACH) + 1));
};

test('a winding stair shows how it winds before they turn: from its first riser on, as far round as it goes', () => {
  for (const side of [1, -1]) for (const way of [1, -1]) {
    const s = new Stairs(), ground = winds(side, way);
    s.look(0, 0.5, 0, -1, 0, 1.4, ground); // half a metre before it, their way still straight
    const ahead = s.at.filter((q) => q > 0 && q < 1.4);
    ahead.forEach((q, i) => assert.ok(Math.abs(q - 0.5 - i * EACH * R) < 0.015, `side ${side} way ${way}: tread ${i} at ${q.toFixed(3)} m`));
    assert.ok(ahead.length >= 4);
    const at = { x: 0, z: 0 };
    s.spot(0.4, at);
    assert.ok(Math.abs(at.x) < 1e-9 && Math.abs(at.z - 0.1) < 1e-9, 'straight on up to it');
    s.spot(1.4, at);
    assert.ok(Math.abs(Math.hypot(side * at.x + R, at.z) - R) < 0.02, `side ${side} way ${way}: ${(Math.hypot(side * at.x + R, at.z) - R).toFixed(3)} m beside the way round`);
    // On it, looking from there: the same.
    for (let a = 0.4; a < 3; a += 0.31) {
      const x = side * (R * Math.cos(a) - R), z = -R * Math.sin(a);
      s.look(x, z, side * -Math.sin(a), -Math.cos(a), ground(x, z), 1.4, ground);
      s.spot(s.s(x, z) + 1, at);
      assert.ok(Math.abs(Math.hypot(side * at.x + R, at.z) - R) < 0.03, `${a.toFixed(2)} rad on: ${(Math.hypot(side * at.x + R, at.z) - R).toFixed(3)} m beside it`);
    }
  }
  // On a straight flight one who turns quickly is on no winding stair: it is not looked for again each frame.
  const turning = new Stairs(), straight = flight(0.175, 0.28, 14, 0.3);
  for (let f = 0, z = 0; f < 30; f++, z -= 0.04) turning.look(0, z, 0, -1, straight(0, z), 1.4, straight, 1);
  assert.ok(turning.looks <= 2, `${turning.looks} times in half a second`);
  // Going askew over a straight flight is no winding stair.
  const s = new Stairs(), at = { x: 0, z: 0 };
  s.look(0, 0, Math.sin(0.5), -Math.cos(0.5), 0, 1.4, flight(0.175, 0.28, 14, 0.3));
  s.spot(1, at);
  assert.ok(Math.abs(at.x - Math.sin(0.5)) < 1e-9);
});

test('round a bend a foot beside the way goes round the same middle, the inner one through more of it', () => {
  const s = new Stairs(), ground = winds();
  s.look(0, 0, 0, -1, 0.148, 1.4, ground);
  for (const beside of [-0.09, 0.09]) {
    const at = { x: beside, z: 0 };
    s.go(at, 0.35);
    assert.ok(Math.abs(Math.hypot(at.x + R, at.z) - R - beside) < 0.01, 'as far beside it');
    assert.ok(Math.abs(Math.atan2(-at.z, at.x + R) - 0.35 / R) < 0.01, `${Math.atan2(-at.z, at.x + R)}`);
    assert.ok(Math.abs(s.wide(beside, 0) - R / (R + beside)) < 0.01);
    s.go(at, -0.35);
    assert.ok(Math.hypot(at.x - beside, at.z) < 1e-6, 'and back');
  }
});

test('the place of a landing looked at on the ground itself: on one tread, from anywhere on the winding stair', () => {
  for (const way of [1, -1]) {
    const ground = winds(1, way);
    for (let t = 3.02; t < 9; t += 0.137) for (const r of [R - 0.09, R, R + 0.09]) for (const lag of [0, 0.2, 0.4]) {
      const a = t * EACH, x = r * Math.cos(a) - R, z = -r * Math.sin(a), b = a - lag, fx = -Math.sin(b), fz = -Math.cos(b);
      const s = new Stairs(), a0 = a - 0.5, x0 = R * Math.cos(a0) - R, z0 = -R * Math.sin(a0);
      s.look(x0, z0, -Math.sin(a0), -Math.cos(a0), ground(x0, z0), 1.4, ground);
      const over = footOver(Math.cos(lag)), mid = (over.front - over.back) / 2, at = { x, z };
      const high = s.sure(at, fx, fz, mid, ground(x + fx * mid, z + fz * mid), ground);
      const into = way > 0 ? ground(at.x + fx * 0.195, at.z + fz * 0.195) - high : ground(at.x - fx * 0.065, at.z - fz * 0.065) - high;
      assert.ok(into < 0.01, `way ${way}, from tread ${t.toFixed(2)}, ${r.toFixed(2)} m out, ${lag} rad behind: ${(into * 100).toFixed(1)} cm in a step`);
    }
  }
});

test('a stride keeps its number of treads until another is clearly nearer', () => {
  const s = looked(flight(0.175, 0.28, 14), 2.2, 2);
  assert.equal(Math.round(s.fit(0.6, 1.4) / s.going), 2);
  assert.equal(Math.round(s.fit(0.45, 1.4) / s.going), 2, 'a little shorter: still two');
  assert.equal(Math.round(s.fit(0.3, 1.4) / s.going), 1);
  assert.equal(Math.round(s.fit(0.45, 1.4) / s.going), 1, 'and back: still one');
});
