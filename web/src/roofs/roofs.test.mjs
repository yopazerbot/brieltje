import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { Balance, BALANCE, DECK, HANG, PACE, WayRope } from './rope.ts';
import { PACE as CLIMB, WayLadder } from './ladder.ts';
import { asRope, SLIDE, WAITS, WayCable } from './cable.ts';
import { course, Ledge, PULL } from './ledge.ts';

/** The ladders and ropes over the roofs round the church: how a ladder is climbed, how a rope hangs, and the balance on it. */

const data = JSON.parse(readFileSync(new URL('../../shared/roofways.json', import.meta.url)));
const RUN = 4.55; // m/s, server/game.mjs RUN_SPEED: nobody goes faster on foot
const RISE = 3; // m/s, FOOT_RISE.rate

test('a ladder: taken at its foot facing it, climbed rung by rung, left on the floor it leads to', () => {
  for (const spec of data.ladders) {
    const l = new WayLadder(spec);
    const foot = l.at(0);
    const p = { x: foot.x, z: foot.z, feet: foot.feet, yaw: l.yaw, vx: 0, vz: 0 };
    assert.equal(l.grab(p, 1), 0, spec.id);
    assert.equal(l.grab({ ...p, yaw: l.yaw + Math.PI }, 1), null, 'not with your back to it');
    assert.equal(l.grab({ ...p, feet: p.feet + 1.5 }, 1), null, 'not from the air beside it');
    let s = 0;
    let rungs = 0;
    let end = null;
    let time = 0;
    let was = l.at(0);
    while (!end && time < 30) {
      const step = l.step(s, CLIMB.fast, 1 / 60);
      ({ s, end } = step);
      rungs += step.rungs;
      time += 1 / 60;
      const at = l.at(s);
      const across = Math.hypot(at.x - was.x, at.z - was.z) * 60;
      assert.ok(across <= RUN && (at.feet - was.feet) * 60 <= RISE, `${spec.id}: ${across.toFixed(2)} m/s across, ${((at.feet - was.feet) * 60).toFixed(2)} up`);
      was = at;
    }
    assert.equal(end, 'top');
    assert.ok(Math.abs(rungs - spec.rise / spec.rung) <= 1.01, `${spec.id}: ${rungs} rungs`);
    const top = l.at(l.length);
    assert.deepEqual([top.x, top.feet, top.z].map((v) => +v.toFixed(3)), spec.exit);
  }
});

test('a ladder: walking out over its top takes you down it, and others are seen on it all the way', () => {
  for (const spec of data.ladders) {
    const l = new WayLadder(spec);
    const [a, b] = [l.at(l.length), l.at(l.rails)];
    const far = Math.hypot(b.x - a.x, b.z - a.z);
    const out = { x: a.x, z: a.z, feet: a.feet, yaw: l.yaw + Math.PI, vx: ((b.x - a.x) / far) * 1.5, vz: ((b.z - a.z) / far) * 1.5 };
    const s = l.grab(out, 1);
    assert.ok(s !== null && s > l.rails, spec.id);
    assert.equal(l.grab({ ...out, vx: -out.vx, vz: -out.vz }, 1), null, 'not walking away from it');
    for (let k = 0.05; k < 0.9; k += 0.05) {
      const at = l.at(l.length * k);
      const hold = l.other(at.x, at.z, at.feet);
      assert.ok(hold && hold.rails, `${spec.id} at ${k.toFixed(2)}`);
      assert.ok(Math.abs(hold.up - (l.length * k > l.rails ? spec.rise : at.feet - spec.foot[1])) < 0.08);
    }
    assert.equal(l.other(a.x + 1.5, a.z, a.feet), null);
  }
});

test('a rope hangs between its ends, gives most halfway, and springs back', () => {
  for (const spec of data.ropes) {
    const r = new WayRope(spec);
    assert.ok(Math.abs(r.y(0) - spec.a[1]) < 1e-9 && Math.abs(r.y(1) - spec.b[1]) < 1e-9);
    const empty = r.y(0.5);
    assert.ok(Math.abs(r.chord(0.5) - empty - spec.sag) < 1e-9);
    const load = { u: 0.5, w: 1, dip: r.give(0.5), lat: 0 };
    r.loads.push(load);
    assert.ok(Math.abs(r.y(0.5) - r.under(0.5)) < 1e-9, 'one person on it: as high as `under` says');
    assert.ok(r.y(0.5) < empty, 'lower under someone');
    if (spec.kind === 'bridge') {
      const h = r.hand(0.5, 1, { x: 0, y: 0, z: 0 });
      assert.ok(h.y - r.y(0.5) > 0.95 && h.y - r.y(0.5) < 1.35, `the hand rope at ${(h.y - r.y(0.5)).toFixed(2)} m over the feet`);
    }
    r.loads.pop();
    r.kick(1, 0.4);
    let time = 0;
    while (r.sway(1 / 60, 0) && time < 60) time += 1 / 60;
    assert.ok(time > 0.5 && time < 25, `${spec.id} moves on for ${time.toFixed(1)} s`);
  }
});

test('a rope runs under the feet of whoever else is on it, two of them too', () => {
  const r = new WayRope(data.ropes[0]);
  const loads = [{ u: 0.35, w: 1, dip: 0, lat: 0 }, { u: 0.6, w: 1, dip: 0, lat: 0 }];
  r.loads.push(...loads);
  const want = [[r.under(0.35) - 0.05, 0.1], [r.under(0.6) + 0.1, -0.12]];
  for (let i = 0; i < 120; i++) loads.forEach((l, k) => r.fit(l, want[k][0], want[k][1], 0.2));
  loads.forEach((l, k) => {
    assert.ok(Math.abs(r.y(l.u) - want[k][0]) < 0.02, `height ${r.y(l.u)} for ${want[k][0]}`);
    assert.ok(Math.abs(r.aside(l.u) - want[k][1]) < 0.02);
  });
});

/** A person who sees which way they lean and pushes back a little late, not always. */
function cross(length, pace, seed, skill = 1) {
  const b = new Balance(seed);
  let d = 0;
  let push = 0;
  let next = 0;
  for (let t = 0; t < 120; t += 1 / 60) {
    if (t >= next) {
      const lean = b.a + b.v * 0.35;
      push = Math.abs(lean) > 0.07 ? -Math.sign(lean) * skill : 0;
      next = t + 0.22; // how long it takes to see it and press
    }
    if (b.step(1 / 60, d, d / length, push)) return null;
    d += pace / 60;
    if (d >= length) return t;
  }
  return null;
}

test('the balance: whoever pushes back gets across, whoever does nothing loses it, nobody stays', () => {
  let over = 0;
  let nothing = 0;
  for (let i = 0; i < 60; i++) {
    if (cross(8, PACE.single, i * 1.7) !== null) over++;
    if (cross(8, PACE.single, i * 1.7, 0) === null) nothing++;
  }
  assert.ok(over >= 54, `${over} of 60 across with the keys`);
  assert.ok(nothing >= 36, `${nothing} of 60 lose it without`);
  let longest = 0;
  for (let i = 0; i < 20; i++) {
    const b = new Balance(i * 3.1);
    let t = 0;
    let push = 0;
    let next = 0;
    while (t < 300) {
      if (t >= next) {
        const lean = b.a + b.v * 0.35;
        push = Math.abs(lean) > 0.07 ? -Math.sign(lean) : 0;
        next = t + 0.22;
      }
      if (b.step(1 / 60, 4, 0.5, push)) break;
      t += 1 / 60;
    }
    longest = Math.max(longest, t);
  }
  assert.ok(longest < 60, `standing still at most ${longest.toFixed(0)} s`);
  assert.ok(BALANCE.lost < 0.7);
});

test('nobody is faster on a rope than on foot, and a rope over the lane leaves room for a bus', () => {
  assert.ok(Math.max(...Object.values(PACE)) < RUN);
  const street = data.ropes.find((r) => r.id === 'street');
  const r = new WayRope(street);
  r.loads.push({ u: 0.5, w: 1, dip: r.give(0.5) * 2, lat: 0 }); // two people on one spot
  for (let u = 0.1; u <= 0.9; u += 0.05) assert.ok(r.y(u) - 4.8 > 5, `${(r.y(u) - 4.8).toFixed(1)} m over the street`);
  assert.ok(HANG > 1.9 && HANG < 2.15 && DECK > 0.2);
});

test('a cable: it takes who walks out under it, gathers speed, slows down and sets you on your feet', () => {
  for (const spec of data.cables) {
    const c = new WayCable(spec, new WayRope(asRope(spec)));
    const start = c.at(-0.3);
    const [wx, wz] = c.rope.way;
    assert.ok(c.takes(start.x, start.z, spec.deck, wx * 1.4, wz * 1.4));
    assert.ok(!c.takes(start.x, start.z, spec.deck, -wx * 1.4, -wz * 1.4), 'not when you walk away from it');
    assert.ok(!c.takes(start.x, start.z, spec.deck, 0, 0), 'not while you stand there and look');
    for (const dt of [1 / 144, 1 / 60, 1 / 20]) {
      let [d, v, time, most] = [WAITS, 0.6, 0, 0];
      let last = c.feet(d);
      while (d < spec.end && time < 30) {
        [d, v] = c.step(d, v, dt);
        time += dt;
        most = Math.max(most, v);
        const y = c.feet(d);
        assert.ok(y < last + 1e-6, 'down all the way');
        last = y;
        if (d > 0.5 && d < spec.end - 1) assert.ok(Math.abs(c.other(c.at(d).x, c.at(d).z, y) - d) < 1e-6, 'and others see you on it');
      }
      assert.ok(time > 3.5 && time < 9, `${time.toFixed(1)} s down`);
      assert.ok(most > RUN && most < 6.5, `at most ${most.toFixed(1)} m/s`);
      assert.ok(v < SLIDE.off + 0.6, `${v.toFixed(1)} m/s as you come off`);
    }
    assert.equal(c.other(start.x, start.z, spec.deck), null, 'nobody hangs from it who stands on its floor');
    const end = c.at(spec.end - 0.5);
    assert.equal(c.other(end.x, end.z, spec.ground), null, 'nor who walks by below');
  }
});

test('an edge to pull yourself up on: only from under it and facing it, up over its rim and onto the floor behind', () => {
  for (const spec of data.ledges) {
    const l = new Ledge(spec);
    const mid = l.length / 2;
    const from = l.at(0, 0, mid);
    assert.ok(Math.abs(from.feet - spec.feet) < 1e-9);
    assert.ok(l.top - spec.feet > 1.6 && l.top - spec.feet < 2.4, `${spec.id}: ${(l.top - spec.feet).toFixed(2)} m, as high as you can reach`);
    assert.ok(l.reach(from.x, from.z, from.feet, l.yaw), spec.id);
    assert.equal(l.reach(from.x, from.z, from.feet, l.yaw + Math.PI), false, 'not with your back to it');
    assert.equal(l.reach(from.x, from.z, from.feet - 0.6, l.yaw), false, 'not from lower down');
    assert.equal(l.reach(from.x - spec.in[0], from.z - spec.in[1], from.feet, l.yaw), false, 'not from a step away');
    let was = from;
    let most = [0, 0];
    for (let t = 1 / 60; t < PULL.time + 1 / 60; t += 1 / 60) {
      const { up, over } = course(Math.min(1, t / PULL.time));
      const at = l.at(up, over, mid);
      most = [Math.max(most[0], Math.hypot(at.x - was.x, at.z - was.z) * 60), Math.max(most[1], (at.feet - was.feet) * 60)];
      if (up > 0.1 && over < 0.85 && at.feet > spec.feet + 0.3) {
        const seen = l.other(at.x, at.z, at.feet);
        assert.ok(seen && Math.abs(seen.over - over) < 0.02 && (over > 0 || Math.abs(seen.up - up) < 0.02), `${spec.id}: seen by others at ${t.toFixed(2)} s`);
      }
      was = at;
    }
    assert.ok(most[0] < RUN && most[1] < 6, `${spec.id}: ${most.map((v) => v.toFixed(2))} m/s`);
    assert.ok(Math.abs(was.feet - spec.floor) < 0.03, `${spec.id}: ends at ${was.feet.toFixed(2)}, its floor is at ${spec.floor}`);
    assert.equal(l.other(from.x, from.z, spec.feet), null, 'standing under it is nothing yet');
  }
});
