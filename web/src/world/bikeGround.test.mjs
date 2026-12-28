// What the ground does to a bike (world/bikeGround.ts, bike.ts), without a page: its pace, its bends and its stops on
// asphalt, clinkers, gravel, grass, in the rain and in the snow; the back wheel that steps out on loose ground or under a
// hard stop, never more than a slide; and that another player's page sees it from how the bike moves alone.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CITY, DT, MOUNTAIN, on, plain, watched } from './bikeTestBed.mjs';

const { mood } = await import('./mood.ts');
const { skidMarks } = await import('./skidMarks.ts');
const DEG = 180 / Math.PI, BOTH = [CITY, MOUNTAIN];
const turned = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
let laid = [];
skidMarks.lay = (...mark) => laid.push(mark);

/** `f` in this weather. */
function weather({ wet = 0, snow = 0 }, f) {
  Object.assign(mood, { wet, snow });
  try { return f(); } finally { Object.assign(mood, { wet: 0, snow: 0 }); }
}
/** The top speed (km/h) pedalling 25 s on `mat`. */
function pace(id, mat, sprint = false) {
  const { k, ride } = on(id, plain(0, mat));
  for (let t = 0; t < 25; t += DT) ride({ throttle: 1, sprint });
  return k.speed * 3.6;
}
/** Braking from `kmh` to a stand: how far (m), how long (s), and what the back wheel did. */
function stop(id, mat, kmh, input = {}) {
  const { k, ride } = on(id, plain(0, mat)), rows = [];
  ride({});
  k.speed = kmh / 3.6;
  let far = 0, t = 0, locked = 0, out = 0, slips = 0;
  for (; k.speed > 0.05 && t < 20; t += DT) {
    ride({ brake: 1, ...input });
    far += k.speed * DT;
    if (k.tail.locked) locked += DT;
    out = Math.max(out, Math.abs(k.tail.out));
    slips = Math.max(slips, k.tail.slips);
    rows.push({ t, x: k.x, z: k.z, yaw: k.yaw });
  }
  return { far, t, locked, out, slips, yaw: k.yaw, rows };
}
/** The keys held into a bend at `kmh`, held at that speed: its radius (m) and how far the back wheel is out (rad). */
function bend(id, mat, kmh, steer = () => 1, secs = 3) {
  const { k, ride } = on(id, plain(0, mat)), v = kmh / 3.6, rows = [];
  ride({});
  for (let t = 0; t < secs; t += DT) {
    k.speed = v;
    const was = k.yaw - k.tail.out;
    ride({ steer: steer(t) });
    rows.push({ t, x: k.x, z: k.z, yaw: k.yaw, out: k.tail.out, turn: turned(k.yaw - k.tail.out, was) / DT, bars: k.steer, slips: k.tail.slips });
  }
  return { k, rows, last: rows.at(-1), radius: v / rows.at(-1).turn };
}

test('grass and gravel are slower going, a mountain bike minds them less; the road as before', () => {
  assert.ok(Math.abs(pace(CITY, 'road') - 25) < 0.4 && Math.abs(pace(MOUNTAIN, 'road') - 28) < 0.4);
  const [grass, gravel] = [pace(CITY, 'grass'), pace(CITY, 'gravel')];
  assert.ok(grass > 20 && grass < 22.5, `on grass ${grass.toFixed(1)} km/h`);
  assert.ok(gravel > grass + 0.8 && gravel < 24.5, `on gravel ${gravel.toFixed(1)}`);
  assert.ok(pace(MOUNTAIN, 'grass') > 25 && pace(MOUNTAIN, 'gravel') > 27);
  assert.ok(pace(CITY, 'grass', true) > grass + 5, 'and a sprint is a sprint there too');
});

test('stopping: from 25 km/h in about five metres on a dry road, a little longer on loose or wet ground, never ice', () => {
  for (const [id, m25, m40] of [[CITY, 5.4, 13], [MOUNTAIN, 4.2, 10.2]]) {
    const dry = stop(id, 'road', 25).far, fast = stop(id, 'road', 40).far;
    assert.ok(Math.abs(dry - m25) < 0.4 && Math.abs(fast - m40) < 0.6, `${id}: ${dry.toFixed(1)} m from 25 km/h, ${fast.toFixed(1)} from 40`);
    for (const [mat, sky] of [['gravel', {}], ['grass', {}], ['klinker', {}], ['road', { wet: 1 }], ['grass', { wet: 1 }], ['gravel', { wet: 1 }], ['road', { snow: 1 }], ['grass', { snow: 1 }]]) {
      const far = weather(sky, () => stop(id, mat, 25).far);
      assert.ok(far >= dry - 0.05 && far < dry * 1.45, `${id} on ${mat} ${JSON.stringify(sky)}: ${far.toFixed(1)} m, dry road ${dry.toFixed(1)}`);
    }
  }
});

test('the brakes come on as a hand closes, not as a switch', () => {
  const { k, ride } = on(CITY), slows = [];
  k.speed = 7;
  for (let i = 0; i < 30; i++) { const was = k.speed; ride({ brake: 1 }); slows.push((was - k.speed) / DT); }
  assert.ok(slows[0] < 1.6 && slows[5] > 2.8 && Math.max(...slows) > 4.4, `${slows[0].toFixed(1)}, ${slows[5].toFixed(1)}, ${Math.max(...slows).toFixed(1)} m/s2`);
});

test('a bend holds on every ground: a quarter wider on gravel, by half at most (a lawn in the snow)', () => {
  for (const id of BOTH) for (const kmh of [25, 40]) {
    const dry = bend(id, 'road', kmh).radius;
    for (const [mat, sky] of [['klinker', {}], ['gravel', {}], ['grass', {}], ['road', { wet: 1 }], ['gravel', { wet: 1 }], ['road', { snow: 1 }], ['grass', { snow: 1 }]]) {
      const r = weather(sky, () => bend(id, mat, kmh).radius);
      assert.ok(r > dry * 0.97 && r < dry * 1.52, `${id} at ${kmh} on ${mat} ${JSON.stringify(sky)}: ${r.toFixed(1)} m round, dry ${dry.toFixed(1)}`);
    }
  }
});

test('too fast into a bend on gravel the back wheel steps out, the bars against it, and comes back by itself', () => {
  for (const id of BOTH) {
    const { rows } = bend(id, 'gravel', 32, (t) => (t < 1.6 ? 1 : 0), 3.2);
    const held = rows.filter((r) => r.t > 1.2 && r.t < 1.6), most = Math.max(...rows.map((r) => Math.abs(r.out)));
    assert.ok(held.every((r) => r.out < -0.08) && most < 0.2, `${id}: its nose ${(most * DEG).toFixed(0)} degrees past the way it goes, into the bend`);
    assert.ok(held.at(-1).slips > 0.5, 'scrubbing');
    const road = bend(id, 'road', 32).last;
    assert.ok(held.at(-1).bars > road.bars + 0.05, 'the bars held against it');
    assert.ok(Math.max(...held.map((r) => r.turn)) - Math.min(...held.map((r) => r.turn)) < 0.03, 'and the way it goes as steady as on the road');
    assert.ok(Math.abs(rows.find((r) => r.t > 2.3).out) < 0.01, 'gone 0.7 s after');
    assert.equal(Math.max(...bend(id, 'road', 40).rows.map((r) => Math.abs(r.out))), 0, 'never on a dry road');
    assert.ok(Math.max(...bend(id, 'gravel', 13).rows.map((r) => Math.abs(r.out))) < 0.01, 'nor at a gentle pace');
  }
});

test('a hard stop locks the back wheel: a skid with a mark, straight on or swung out with the bars, never a spin', () => {
  for (const id of BOTH) {
    laid = [];
    const s = stop(id, 'road', 28);
    assert.ok(s.locked > 0.5 && s.slips > 0.9, `${id}: locked for ${s.locked.toFixed(2)} s`);
    assert.ok(laid.length > 4 && laid.every((m) => m[7] < 0.1), `${laid.length} strips of a bike's tyre`);
    assert.ok(Math.abs(s.yaw) < 0.06, 'straight on');
    const swung = stop(id, 'road', 28, { steer: 1 });
    assert.ok(swung.out > 0.08 && swung.out < 0.25 && swung.yaw < -0.3 && swung.yaw > -1.6, `swung round by ${(-swung.yaw * DEG).toFixed(0)} degrees, the back wheel out ${(swung.out * DEG).toFixed(0)}`);
    assert.equal(stop(id, 'road', 13).locked, 0, 'not from a slow pace');
    assert.equal(stop(id, 'road', 28, { brake: 0.6 }).locked, 0, 'nor with a gentle hand');
  }
});

test('nothing on the keys loses it, on any ground, in any weather', () => {
  let seed = 7;
  const dice = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const id of BOTH) for (const [mat, sky] of [['road', {}], ['gravel', { wet: 1 }], ['grass', { snow: 1 }], ['road', { snow: 1 }]]) weather(sky, () => {
    const { k, ride } = on(id, plain(0, mat));
    let input = {}, was = 0;
    for (let i = 0; i < 60 * 40; i++) {
      if (i % 20 === 0) input = { throttle: dice() < 0.8 ? 1 : 0, sprint: dice() < 0.6, steer: [-1, 0, 1, dice() * 2 - 1][Math.floor(dice() * 4)], brake: dice() < 0.15 ? 1 : 0 };
      ride(input);
      const turn = Math.abs(turned(was, k.yaw)) / DT;
      was = k.yaw;
      assert.ok(Math.abs(k.tail.out) < 0.32 && turn < 5.2 && Math.abs(k.lean) < 0.9 && Number.isFinite(k.x + k.z + k.speed), `${id} on ${mat}: out ${k.tail.out.toFixed(2)}, turning ${turn.toFixed(1)} rad/s, lean ${k.lean.toFixed(2)}`);
    }
  });
});

test("another player's page sees the slide and the skid from how the bike moves, and none on a dry road", () => {
  const see = (id, rows, mat) => { let out = 0, locked = 0, slips = 0; watched(id, rows, (k, i) => { if (i < 20) return; out = Math.max(out, Math.abs(k.tail.out)); slips = Math.max(slips, k.tail.slips); if (k.tail.locked) locked += DT; }, plain(0, mat)); return { out, locked, slips }; };
  const lead = (rows, v) => { const n = 60, r0 = rows[0]; return [...Array.from({ length: n }, (_, i) => ({ t: i * DT, x: 0, z: r0.z + (n - i) * v * DT, yaw: 0 })), ...rows.map((r) => ({ ...r, t: r.t + n * DT }))]; };
  for (const id of BOTH) {
    const slide = see(id, bend(id, 'gravel', 32, (t) => (t > 1 && t < 2.6 ? 1 : 0), 4).rows, 'gravel');
    assert.ok(slide.out > 0.07 && slide.slips > 0.3, `${id}: the slide on gravel, ${(slide.out * DEG).toFixed(0)} degrees`);
    const road = see(id, bend(id, 'road', 32, (t) => (t > 1 && t < 2.6 ? 1 : 0), 4).rows, 'road');
    assert.ok(road.slips < 0.12 && road.locked === 0, `${id}: none on the road, ${road.slips.toFixed(2)}`);
    const skid = see(id, lead(stop(id, 'road', 28).rows, 28 / 3.6), 'road');
    assert.ok(skid.locked > 0.3, `${id}: the skid, ${skid.locked.toFixed(2)} s`);
  }
});
