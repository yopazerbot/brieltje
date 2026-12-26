// The film tool's own sums: the camera's way, the page's clock, the sound's desk and what a film says of the game night.
//   node --test "tools/dev/film/*.test.mjs"
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { ownClock } from './clock.mjs';
import { facts } from './facts.mjs';
import { leaps } from './jumps.mjs';
import { aim, cameraWay, curve, eased, fovOf, moments, motion, onLens, rising, strewn, track } from './path.mjs';
import * as sound from './sound.mjs';

const near = (a, b, by, what) => assert.ok(Math.abs(a - b) <= by, `${what ?? ''} ${a} is not ${b} (within ${by})`);
const WALK = [{ at: [0, 1.6, 0], look: [0, 2, -10], lens: 28 }, { at: [1.5, 1.8, -3], look: [0, 3, -12] }, { at: [0, 2.2, -7], look: [4, 4, -14], lens: 35 }];

test('a lens gives its own angle along the longer side, whichever way the picture stands', () => {
  near(fovOf(24, 1080, 1920), 73.74, 0.01);
  near(fovOf(24, 1920, 1080), 45.75, 0.01);
  near(fovOf(35, 1000, 1000), 54.43, 0.01);
});

test('a picture that is not like its neighbours is found, also in a quick shot, and a shot that only quickens has none', () => {
  const steps = (v) => v.map((by, i) => [i / 30, by]);
  assert.deepEqual(leaps(steps([0.4, 0.5, 0.4, 3, 0.5, 0.4, 0.5])).map(([, by]) => by), [3]);
  assert.deepEqual(leaps(steps([13, 14, 14, 53.6, 48.5, 15, 15, 15])).map(([, by]) => by), [53.6, 48.5]);
  assert.deepEqual(leaps(steps([0, 0, 0.1, 0.4, 1, 2, 3, 4, 5, 6, 6, 5, 3, 1, 0.3, 0])), []);
  assert.deepEqual(leaps(steps([0.2, 9])), []); // too short to say
});

test('aim is the way the game looks: yaw 0 along -z, up is up', () => {
  near(aim([0, 0, 0], [0, 0, -5]).yaw, 0, 1e-9);
  near(aim([0, 0, 0], [-5, 0, 0]).yaw, Math.PI / 2, 1e-9);
  near(aim([0, 0, 0], [0, 5, -5]).pitch, Math.PI / 4, 1e-9);
});

test('the curve goes through its points, and its slope and bend do not leap at them', () => {
  const f = curve([0, 1, 3, 4], [[0, 0], [2, 1], [3, -1], [0, 0]]);
  for (const [u, p] of [[0, [0, 0]], [1, [2, 1]], [3, [3, -1]], [4, [0, 0]]]) f(u).forEach((v, i) => near(v, p[i], 1e-9));
  const h = 1e-4, d = (u) => (f(u + h)[0] - f(u - h)[0]) / (2 * h), dd = (u) => (f(u + h)[0] - 2 * f(u)[0] + f(u - h)[0]) / (h * h);
  for (const u of [1, 3]) near(d(u - 2 * h), d(u + 2 * h), 5e-3), near(dd(u - 3 * h), dd(u + 3 * h), 0.05);
});

test('a rising line never goes back between its points', () => {
  const f = rising([0, 1, 2, 3], [0, 0.1, 5, 5.1]);
  let was = -1;
  for (let x = 0; x <= 3.001; x += 0.01) assert.ok(f(x) >= was - 1e-9), (was = f(x));
  near(f(2), 5, 1e-9);
});

test('setting off and stopping: it starts and ends still, and gets all the way', () => {
  const f = eased(0.3, 0.3);
  near(f(0), 0, 1e-9), near(f(1), 1, 1e-9), near(f(0.5), 0.5, 1e-6);
  assert.ok(f(0.01) < 0.001 && 1 - f(0.99) < 0.001);
  const even = eased(0, 0);
  near(even(0.25), 0.25, 1e-9);
});

test('the camera is where its keys say, keeps one pace and never jerks', () => {
  const way = cameraWay({ keys: WALK, seconds: 6 });
  const a = way.at(0), b = way.at(6);
  near(a.x, 0, 0.02), near(a.z, 0, 0.02), near(b.z, -7, 0.02), near(a.lens, 28, 0.2), near(b.lens, 35, 0.2);
  const speeds = [];
  for (let t = 0.2; t < 5.8; t += 0.1) {
    const p = way.at(t), q = way.at(t + 0.01);
    speeds.push(Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z) / 0.01);
  }
  assert.ok(Math.max(...speeds) / Math.min(...speeds) < 1.9, `${Math.min(...speeds)} to ${Math.max(...speeds)} m/s`);
  assert.deepEqual(motion(way).trouble, []);
});

test('with seconds on its keys the camera is there then', () => {
  const way = cameraWay({ keys: [{ ...WALK[0] }, { ...WALK[1], t: 4 }, { ...WALK[2] }], seconds: 6, soft: 0.1 });
  const p = way.at(4);
  near(p.x, 1.5, 0.06), near(p.z, -3, 0.12);
  assert.throws(() => cameraWay({ keys: [{ ...WALK[0], t: 2 }, { ...WALK[1], t: 1 }], seconds: 3 }), /rise/);
});

test('turning past half a turn goes the short way', () => {
  const way = cameraWay({ keys: [{ at: [0, 1, 0], yaw: 3.0 }, { at: [0, 1, 0], yaw: 3.4 }], seconds: 4 });
  near(way.at(4).yaw - way.at(0).yaw, 0.4, 0.01);
});

test('one key is a camera that stands still, but for a hand', () => {
  const still = cameraWay({ keys: [WALK[0]], seconds: 2 }), hand = cameraWay({ keys: [WALK[0]], seconds: 2, sway: 0.01 });
  near(still.at(0).x, still.at(1.7).x, 1e-12);
  assert.ok(Math.abs(hand.at(0).x - hand.at(1.7).x) > 1e-4 && Math.abs(hand.at(1.7).x) < 0.012);
});

test('a way that is not calm is said so', () => {
  const m = motion(cameraWay({ keys: [{ at: [0, 1, 0], look: [0, 1, -5] }, { at: [0, 1, -20], look: [9, 1, -20] }], seconds: 4 }));
  assert.deepEqual(m.trouble.map((t) => t.what).sort(), ['speed', 'turn', 'turnGain'].filter((k) => m[k] > { speed: 1.6, turn: 26, turnGain: 34 }[k]).sort());
  assert.ok(m.trouble.some((t) => t.what === 'speed'));
});

test('a number over the shot: held, eased, held', () => {
  assert.equal(track(2, 5), 2);
  const line = [[1, 1], [2, 3]];
  assert.equal(track(line, 0), 1), assert.equal(track(line, 1.5), 2), assert.equal(track(line, 9), 3);
});

test('the moments of a picture lie in the part of it the shutter is open, evenly; those of the next come after', () => {
  const a = moments(10, 60, 8, 0.5), b = moments(11, 60, 8, 0.5);
  assert.equal(a.length, 8);
  assert.ok(a[0] > 10 / 60 && a[7] < 10.5 / 60 && b[0] > a[7]);
  near(a[4] - a[3], a[1] - a[0], 1e-12);
});

test('the places within a pixel and on the lens are strewn evenly and none comes twice', () => {
  const px = Array.from({ length: 8 }, (_, k) => strewn(k));
  assert.ok(px.every(([x, y]) => Math.abs(x) <= 0.5 && Math.abs(y) <= 0.5));
  near(px.reduce((s, [x]) => s + x, 0) / 8, 0, 0.08);
  for (const n of [8, 16, 32, 48]) {
    const on = Array.from({ length: n }, (_, k) => onLens(k, n));
    assert.equal(new Set(on.map((p) => p.map((v) => v.toFixed(4)).join())).size, n);
    assert.ok(on.every(([x, y]) => Math.hypot(x, y) <= 1));
    near(on.reduce((s, [x]) => s + x, 0) / n, 0, 0.12), near(on.reduce((s, [, y]) => s + y, 0) / n, 0, 0.12);
  }
});

/** A window as far as the clock needs one, on a real time of its own that the test moves. */
function page() {
  let real = 1000, id = 0;
  const later = new Map(), frames = [];
  const win = {
    Math: { random: Math.random }, Date, reportError: (e) => win.said.push(e.message), said: [],
    performance: { now: () => real },
    setTimeout: (f, ms) => (later.set(++id, { f, at: real + ms }), id),
    clearTimeout: (k) => later.delete(k),
    requestAnimationFrame: (f) => frames.push(f),
  };
  const pass = (ms) => {
    for (const end = real + ms; real < end; ) {
      real = Math.min(end, real + 10);
      for (const [k, w] of [...later]) if (w.at <= real && later.delete(k)) w.f();
      for (const f of frames.splice(0)) f(real);
    }
  };
  return { win, pass };
}

test("the page's clock runs with the real one until it is held; then only our steps move it", () => {
  const { win, pass } = page();
  const clock = ownClock(win, { day: '2027-02-20T14:00:00' });
  const seen = [];
  win.requestAnimationFrame(function again(t) {
    seen.push(t);
    win.requestAnimationFrame(again);
  });
  pass(100);
  assert.ok(seen.length >= 9, `${seen.length} pictures`);
  near(new win.Date().getTime(), new Date('2027-02-20T14:00:00').getTime() + 100, 12);
  assert.equal(new win.Date(2020, 0, 1).getTime(), new Date(2020, 0, 1).getTime());
  assert.ok(new win.Date() instanceof Date);
  clock.hold();
  const at = win.performance.now(), n = seen.length;
  pass(500);
  assert.equal(win.performance.now(), at);
  assert.equal(seen.length, n);
  clock.to(at + 16);
  assert.equal(seen.length, n + 1);
  assert.equal(seen.at(-1), at + 16);
  clock.go();
  pass(50);
  near(win.performance.now(), at + 66, 11);
  assert.ok(seen.length > n + 3);
});

test('timers go off in their order at their own time, a stopped one never, and one that fails stops no other', () => {
  const { win, pass } = page();
  const clock = ownClock(win);
  clock.hold();
  const said = [], at = clock.now();
  win.setTimeout(() => said.push(['b', clock.now() - at]), 30);
  win.setTimeout(() => said.push(['a', clock.now() - at]), 10);
  win.setTimeout(() => { throw new Error('mine'); }, 20);
  const off = win.setTimeout(() => said.push('never'), 15);
  win.clearTimeout(off);
  let ticks = 0;
  const every = win.setInterval(() => ++ticks === 3 && win.clearInterval(every), 10);
  pass(200);
  assert.equal(said.length, 0);
  clock.to(at + 100);
  assert.deepEqual(said, [['a', 10], ['b', 30]]);
  assert.equal(ticks, 3);
  assert.deepEqual(win.said, ['mine']);
  // A timer that is due when the clock runs again goes off by itself.
  win.setTimeout(() => said.push('later'), 40);
  clock.go();
  pass(60);
  assert.equal(said.at(-1), 'later');
});

test('a loop of timers without a wait does not hang a step', () => {
  const { win } = page();
  const clock = ownClock(win);
  clock.hold();
  let n = 0;
  const loop = () => (n++, win.setTimeout(loop, 0));
  loop();
  clock.to(clock.now() + 16);
  assert.ok(n > 10 && n < 40, `${n} times`);
});

test("chance is the same each time from the same seed, and the page's own again after", () => {
  const { win } = page();
  const clock = ownClock(win), own = win.Math.random;
  const take = () => (clock.seed(5), Array.from({ length: 4 }, () => win.Math.random()));
  const a = take(), b = take();
  assert.deepEqual(a, b);
  assert.ok(a.every((v) => v >= 0 && v < 1) && new Set(a).size === 4);
  clock.seed(null);
  assert.equal(win.Math.random, own);
});

test('loudness is told as the standard has it: a full tone of 997 Hz on both sides is 0 LUFS, on one side 3 less', () => {
  const tone = Float32Array.from({ length: sound.SR * 2 }, (_, i) => Math.sin((2 * Math.PI * 997 * i) / sound.SR)), none = new Float32Array(tone.length);
  near(sound.loudness(tone, tone), 0, 0.1), near(sound.loudness(tone, none), -3.01, 0.1);
  near(sound.loudness(tone.map((v) => v / 10), none), -23.01, 0.1);
  assert.equal(sound.loudness(none, none), -Infinity);
});

test('the desk gives the loudness asked for and nothing over its top; notes have their own numbers', () => {
  const d = sound.desk(3);
  for (let i = 0; i < 6; i++) d.put(i / 2, sound.kick(), { gain: 1.4, hall: 0.2 }), d.beat(i / 2), d.put(i / 2, sound.pad([50, 57, 62], 0.5), { soft: true });
  const [L, R] = d.mix({ lufs: -15, top: -2, fadeOut: 0.05 });
  near(sound.loudness(L, R), -15, 0.6);
  assert.ok(Math.max(...[L, R].map((c) => c.reduce((m, v) => Math.max(m, Math.abs(v)), 0))) <= 10 ** (-2 / 20) + 1e-4);
  assert.deepEqual(['C4', 'A4', 'F#3', 'Bb2', 'B1'].map(sound.note), [60, 69, 54, 46, 35]);
  near(sound.hz(69), 440, 1e-9);
});

test('an echo in a room of one clap is the sound itself, also over its blocks', () => {
  const x = Float32Array.from({ length: 150000 }, (_, i) => Math.sin(i * 0.05) * Math.sin(i * 0.0001)), y = sound.echo(x, Float32Array.from([1, 0, 0, 0.5]));
  for (const i of [0, 3, 65532, 65536, 131070, 149999]) near(y[i], x[i] + 0.5 * (x[i - 3] ?? 0), 1e-4);
});

test('no instrument gives a number that is none, or goes on when it should be over', () => {
  for (const [name, s] of Object.entries({ piano: sound.piano(60, 0.5, 1), string: sound.string(55, 0.6, 1), marimba: sound.marimba(72), bell: sound.bell(69, 0.8, 3), choir: sound.choir([60, 64], 1), pluck: sound.pluck(74), bass: sound.bass(38, 0.5), whoosh: sound.whoosh(), rain: sound.rain(1), chopper: sound.chopper(1), groan: sound.groan(1), fire: sound.fire(1), birds: sound.birds(1) }))
    for (const c of Array.isArray(s) ? s : [s]) {
      assert.ok(c.every(Number.isFinite), name);
      assert.ok(c.reduce((m, v) => Math.max(m, Math.abs(v)), 0) < 2, `${name} is far too loud`);
      if (!/rain|fire|birds/.test(name)) assert.ok(Math.abs(c.at(-1)) < 0.03, `${name} ends with a click: ${c.at(-1)}`);
    }
});

test('the game night: a film says what the sign-up page and the server say, and stops when those two differ', () => {
  const f = facts();
  assert.match(f.date, /^[A-Z][a-z]+dag \d+ [a-z]+ \d{4}$/), assert.match(f.hour, /\d\d:\d\d$/), assert.match(f.place, /^\S+, \S+$/);
  const page = readFileSync(new URL('../../../web/public/inschrijven/index.html', import.meta.url), 'utf8');
  assert.throws(() => facts(page, "DEFAULTS = { place: 'Elders', date: '2027-02-21', doors: '17:00'"), /the server/);
  assert.throws(() => facts('<p>'), /not where it was/);
});

test("the reel's list: every cut has a shot that is long enough for it, on half a beat, with words and sounds inside the film", () => {
  const reel = JSON.parse(readFileSync(new URL('./reel.json', import.meta.url), 'utf8')), shots = new Map(reel.shots.map((s) => [s.name, s]));
  assert.equal(shots.size, reel.shots.length, 'two shots with one name');
  let at = 0;
  for (const c of reel.cuts) {
    const shot = shots.get(c.shot);
    assert.ok(shot, `no shot called ${c.shot}`);
    assert.ok((c.from ?? 0) + c.for * reel.unit <= shot.seconds + 1e-6, `${c.shot} is over before its cut is`);
    assert.ok(cameraWay(shot).at(0) && Number.isInteger(c.for * 2), c.shot);
    at += c.for;
  }
  assert.equal(at % 4, 0, 'the film does not end with a bar');
  for (const w of reel.words) assert.ok(w.at < w.until && w.until <= at + 0.1, `${w.text ?? w.kind} from ${w.at} to ${w.until}`);
  for (const s of reel.sounds) assert.ok(typeof sound[s.sound] === 'function' && s.at < at, `${s.sound} at ${s.at}`);
  for (const s of reel.shots) assert.ok(s.off || reel.cuts.some((c) => c.shot === s.name), `${s.name} is in no cut`);
});
