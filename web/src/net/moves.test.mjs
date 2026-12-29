// The recordings of people who turn round, set off and stop at a run (net/moves.ts, by tools/moves.py): the file, when one
// begins and on what, and that each follows the player. How the figures look in them: movesPlayed.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import '../../../tools/dev/pose_compare.mjs'; // the game's modules in node

const THREE = await import('three');
const { Brakes, loadMoves, MOVE, Mover, moves, Moves, MOVES_URL, SETTLE, Settle, seesBack, seesOff, setsOff, turnsBack } = await import('./moves.ts');
const { TRY_AGAIN } = await import('../world/keptFile.ts');
const { ownStep, footStep, stopsIn } = await import('../footMove.ts');
const { Track, netClock } = await import('./track.ts');

const bytes = fs.readFileSync(new URL('../../public/models/moves.bin', import.meta.url));
const copy = (upto = bytes.length) => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + upto);
const F = new Moves(copy());
const WALK = 1.4, JOG = 2.45, SPRINT = 3.5, RATES = [30, 60, 144];
/** Numbers that wander, the same every time. */
const dice = (seed) => () => (seed = (seed * 48271) % 2147483647) / 2147483647;

test('the file: small, and for the man and the woman one for either foot, at a jog and at a sprint', () => {
  assert.ok(bytes.length < 180_000, `${bytes.length} bytes`);
  for (const body of [0, 1]) for (const foot of [-1, 1]) {
    for (const kind of ['round', 'start']) for (const pace of [JOG, SPRINT]) assert.equal(F.pick(kind, body, foot, pace)?.pace, pace, `${kind} ${body} ${foot}`);
    assert.ok(F.pick('stop', body, foot, JOG), `a stop ${body} ${foot}`);
  }
  for (const m of F.list) {
    assert.ok(m.still < m.out && m.out < m.n, m.name);
    const way = F.way(m, m.still);
    assert.ok(m.kind === 'stop' ? way < 0 && way > -SETTLE.behind : Math.abs(way) < 0.01, `${m.name}: they turn or set off at its nought, and stand with their hips a little behind it (${way})`);
    for (let f = 1; f < m.n; f++) assert.ok(F.way(m, f) >= F.way(m, f - 1) - 1e-3, `${m.name}: on and on, ${f}`);
    for (const runs of m.feet) runs.forEach(([from, to], k) => assert.ok(to > from && (!k || from > runs[k - 1][1]) && from < m.n, `${m.name}: ${runs}`)); // (it may have stood there since before)
    if (m.kind !== 'stop') assert.ok(m.feet[m.foot > 0 ? 1 : 0].some(([from, to]) => from <= m.still && to > m.still), `${m.name}: the foot they turn or push off on is on the ground`);
  }
});

test('the file: no limb jerks, and a foot on the ground stays there', () => {
  const a = new THREE.Quaternion(), b = new THREE.Quaternion(), was = [0, 0, 0], at = [0, 0, 0];
  for (const m of F.list) {
    for (let j = 0; j < F.bones.length; j++) for (let f = 1; f < m.n; f++) {
      F.turn(m, f - 1, j, a), F.turn(m, f, j, b);
      const by = (a.angleTo(b) * 180) / Math.PI;
      assert.ok(by < (/^Toe/.test(F.bones[j]) ? 80 : 45), `${m.name}: ${F.bones[j]} turns ${by.toFixed(0)} degrees at once, ${f}`); // (toes that leave the ground flick)
    }
    if (m.kind === 'stop') continue; // (its feet are not used)
    for (let i = 0; i < 2; i++) for (const [from, to] of m.feet[i]) for (let f = Math.max(1, from + 1); f <= Math.min(m.n - 1, to); f++) {
      F.foot(m, f - 1, i, was), F.foot(m, f, i, at);
      const by = Math.hypot(at[0] - was[0], at[2] - was[2]);
      assert.ok(by < 0.025 && at[1] < 0.16, `${m.name}: ankle ${i} goes ${(by * 100).toFixed(1)} cm at ${at[1].toFixed(2)} m up, ${f}`); // (over its ball)
    }
  }
});

test('another file, or one cut short, is refused', () => {
  const other = copy();
  new Uint8Array(other)[0] ^= 1;
  assert.throws(() => new Moves(other), /not that file/);
  assert.throws(() => new Moves(new ArrayBuffer(4)), /not that file/);
  assert.throws(() => new Moves(copy(bytes.length - (bytes.length & 1) - 400)), /cut short/);
  // One in the middle of the list that says it is further on than the file goes.
  const n = new DataView(other).getUint32(4, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(copy(), 8, n)));
  head.moves[3].at = 1e6;
  const text = new TextEncoder().encode(JSON.stringify(head).padEnd(n + 8 - (n % 2))), far = new Uint8Array(8 + text.length + bytes.length - 8 - n);
  far.set(bytes.subarray(0, 8)), far.set(text, 8), far.set(bytes.subarray(8 + n), 8 + text.length);
  new DataView(far.buffer).setUint32(4, text.length, true);
  assert.throws(() => new Moves(far.buffer), /cut short/);
});

test('no net as it is asked for, or a server that starts again: it comes in as soon as there is, asked for once at a time', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let at = 1000, asked = 0, got = null;
  t.mock.method(performance, 'now', () => at);
  t.mock.method(globalThis, 'fetch', async (url) => {
    assert.equal(url, MOVES_URL);
    if (++asked === 1) throw new TypeError('Failed to fetch');
    return asked === 2 ? new Response('', { status: 503 }) : new Response(copy());
  });
  const passes = async (ms) => {
    (at += ms), t.mock.timers.tick(ms);
    for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r));
  };
  for (let i = 0; i < 2; i++) void loadMoves(() => true).then((m) => (got = m));
  await passes(0);
  assert.ok(asked === 1 && !moves(), 'it fails');
  await passes(TRY_AGAIN + 1);
  assert.ok(asked === 2 && !moves(), 'and again');
  await passes(TRY_AGAIN + 1);
  assert.ok(asked === 3 && got?.list.length === F.list.length && moves() === got, 'and is in');
  await loadMoves(() => true), await passes(3 * TRY_AGAIN);
  assert.equal(asked, 3, 'once');
});

test('on Low it is not fetched, on a later try neither; it comes in once they play on a higher setting', async (t) => {
  const fresh = await import('./moves.ts?low'); // (a page of its own: the file is in here by now)
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let at = 1000, asked = 0, low = false;
  t.mock.method(performance, 'now', () => at);
  t.mock.method(globalThis, 'fetch', async () => (++asked === 1 ? new Response('', { status: 503 }) : new Response(copy())));
  const passes = async (ms) => {
    (at += ms), t.mock.timers.tick(ms);
    for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r));
  };
  void fresh.loadMoves(() => !low);
  await passes(0);
  low = true; // (29 Dec 2026: who went over to Low after a try that failed still got it half a minute later)
  for (let i = 0; i < 4; i++) await passes(TRY_AGAIN + 1);
  assert.ok(asked === 1 && !fresh.moves(), `asked for ${asked} times`);
  low = false;
  await passes(TRY_AGAIN + 1);
  assert.ok(asked === 2 && fresh.moves()?.list.length === F.list.length, 'and is in');
});

test('your own: turning right round at a run, and setting off at one; not at a walk, not aside, not once under way', () => {
  const way = (x, z) => ({ x, z });
  for (const v of [JOG, SPRINT]) {
    assert.ok(turnsBack(0, v, way(0, -v)) && turnsBack(0, v, way(0.3 * v, -0.95 * v)));
    for (const w of [way(v, 0), way(0, v), way(v * 0.7, -v * 0.7), way(0, 0), null, undefined]) assert.ok(!turnsBack(0, v, w), JSON.stringify(w));
    assert.ok(setsOff(0, 0.3, way(0, v)));
    assert.ok(!setsOff(0, 0, way(0, v)) && !setsOff(0, 1.2, way(0, v)) && !setsOff(0.3, 0, way(0, v)) && !setsOff(0, 0.3, null));
  }
  assert.ok(!turnsBack(0, WALK, way(0, -WALK)) && !setsOff(0, 0.3, way(0, WALK)));
  // Faster than these people ran, by a walking speed of one's own: the strides do that.
  assert.ok(!turnsBack(0, 6.5, way(0, -6.5)) && !turnsBack(0, 3, way(0, -6.5)) && !setsOff(0, 0.3, way(0, 6.5)));
});

/**
 * Another player as a page knows them: how they go by the keys (`wish(t)`, m/s ahead, or aside and ahead), a state of it every 50 ms, in whole
 * centimetres and milliseconds and by a clock that comes a few of those off (server/game.mjs stampState), drawn a moment
 * behind. `see` for every picture: how they are drawn, how fast by the last two pictures and evened out, and what is known of
 * them beyond that.
 */
function seen(wish, see, { hz = 60, secs = 3, own = true, random = dice(7) } = {}) {
  netClock.reset();
  const track = new Track([false, false], 5, [0, 1]), v = { x: 0, z: 0 }, at = [0, 0], out = [0, 0], newest = [0, 0], way = [0, 0], dt = 1 / hz;
  let next = random() * 50, quickest = 1e5, was = null, went = 0, going = 0;
  for (let i = 0; i < secs * hz; i++) {
    const t = i * dt, now = 1e5 + t * 1000, wants = [wish(t)].flat();
    (own ? ownStep : footStep)(v, wants.length > 1 ? wants[0] : 0, wants.at(-1), dt, 1);
    (at[0] += v.x * dt), (at[1] += v.z * dt);
    if (t * 1000 >= next) {
      next += 50;
      if (random() < 0.03) quickest = now;
      const sent = now - 40, age = Math.max(0, Math.round(sent - Math.round(sent - 6 + (now - quickest) * 0.002)));
      netClock.tick(sent, now), track.push(sent - age, at.map((x) => +x.toFixed(2)), null);
    }
    netClock.frame(now);
    if (!track.at(netClock.time, out)) continue;
    const [vx, vz] = was === null ? [0, 0] : [(out[0] - was[0]) / dt, (out[1] - was[1]) / dt];
    (was = [...out]), (went += (Math.hypot(vx, vz) - went) * (1 - Math.exp(-10 * dt)));
    going = went < 0.6 ? 0 : going + dt; // (how long ago they stood: net/swat.ts LOCK.still)
    see({ t, dt, x: out[0], z: out[1], vx, vz, went, going, next: track.next(newest, way) ? { x: way[0], z: way[1], far: Math.hypot(newest[0] - out[0], newest[1] - out[1]) } : null });
  }
}

test('another player sets off: a jog and a sprint show in time, a walk never seems one, whatever the line does to it', () => {
  const random = dice(11);
  for (const hz of [30, 60, 75, 144]) for (const own of [true, false]) {
    const found = { [WALK]: 0, [JOG]: 0, [SPRINT]: 0 };
    for (let n = 0; n < 40; n++) for (const pace of [WALK, JOG, SPRINT]) {
      const from = 0.6 + random() * 0.2;
      let off = false;
      seen((t) => (t < from ? 0 : pace), ({ vz, going, next }) => { off ||= !!next && going < MOVE.under && seesOff(0, vz, next); }, { hz, own, random, secs: 1.6 });
      found[pace] += off;
    }
    assert.equal(found[WALK], 0, `${hz}/s: ${found[WALK]} of 40 walks`);
    for (const pace of [JOG, SPRINT]) assert.ok(found[pace] >= 39, `${hz}/s ${own ? '' : 'in their own eyes'}: ${found[pace]} of 40 at ${pace}`);
  }
});

test('another player turns round: seen by what they lose and the way they face, to that side; not when they stop or bend', () => {
  for (const v of [JOG, SPRINT]) for (const side of [1, -1]) {
    assert.equal(seesBack(0, -v, 0, { x: 0, z: -v + 0.9, yaw: side * 0.6 }), side, 'braking, and facing about');
    assert.equal(seesBack(0, -v, 0, { x: 0, z: 0.6, yaw: side * 2.4 }), side, 'on their way back');
    assert.equal(seesBack(0, -v, 0, { x: 0, z: -v + 0.9, yaw: side * 0.05 }), 0, 'coming to a stand');
    assert.equal(seesBack(0, -v, 0, { x: -side * v * Math.sin(0.5), z: -v * Math.cos(0.5), yaw: side * 0.5 }), 0, 'round a bend');
    assert.equal(seesBack(0, -v, 0, { x: 0, z: -v, yaw: side * 0.9 }), 0, 'looking aside');
    assert.equal(seesBack(0, -v, side * 0.6, { x: 0, z: -v + 0.9, yaw: side * 0.1 }), 0, 'just round, and coming to a stand: still coming round to the way they go');
    assert.equal(seesBack(0, -v, side * 0.6, { x: 0, z: -v + 0.9, yaw: side * 1.2 }), side, 'just round, and round again');
    assert.equal(seesBack(0, -WALK, 0, { x: 0, z: 0.5, yaw: side * 2 }, 1.9), side, 'with the heaviest gun: at a walk by the time it shows, not before');
  }
  assert.equal(seesBack(0, -WALK, 0, { x: 0, z: 0.5, yaw: 2 }, WALK), 0, 'a walk');
  assert.equal(seesBack(0, 0, 0, { x: 0, z: 0.5, yaw: 2 }, 1.9), 0, 'standing');
});

test('another player comes to a stand: known as they brake, and where; a slower run, a bend and an aim are none', () => {
  const random = dice(5);
  for (const hz of [30, 60, 144]) for (const pace of [JOG, SPRINT]) {
    let late = 0, off = 0;
    for (let n = 0; n < 12; n++) {
      const until = 1.4 + random() * 0.2, brakes = new Brakes();
      let first = null, lost = 0, left = Infinity, guess = 0, end = 0;
      seen((t) => (t < until ? pace : 0), (s) => {
        if (!s.next) return;
        brakes.step(s.dt, { x: 0, z: s.z, vx: 0, vz: s.vz }, s.next, false, s.went);
        if (brakes.at && first === null) (first = s.t), (left = s.vz), (guess = brakes.at.z);
        if (first !== null && !brakes.at && Math.abs(s.vz) > 0.3) lost++;
        end = s.z;
      }, { hz, random, secs: 2.4 });
      assert.ok(first !== null, `${hz}/s ${pace}: seen`);
      assert.equal(lost, 0, `${hz}/s ${pace}: held to the end`);
      late = Math.max(late, first - until);
      off = Math.max(off, Math.abs(guess - end));
      assert.ok(left > 0.6 * pace, `${hz}/s ${pace}: drawn at ${left.toFixed(2)} m/s still`);
    }
    assert.ok(late < 0.25, `${hz}/s ${pace}: ${late.toFixed(3)} s after they let go of the key`); // (they are drawn 0.1 s behind; a sprint may yet become a jog)
    assert.ok(off < 0.12, `${hz}/s ${pace}: at once ${(off * 100).toFixed(1)} cm off where they will stand`);
  }
  const none = {
    'a sprint, then a jog': [(t) => (t < 1.5 ? SPRINT : JOG), false], 'a jog, then an aimed walk': [(t) => (t < 1.5 ? JOG : 1.84), true], 'a jog': [() => JOG, false], 'a sprint': [() => SPRINT, false],
    'right angles at a jog': [(t) => (Math.floor(t / 0.9) % 2 ? [JOG, 0] : [0, JOG]), false], 'right angles at a sprint': [(t) => (Math.floor(t / 0.9) % 2 ? [-SPRINT, 0] : [0, SPRINT]), false],
  };
  for (const [what, [wish, aims]] of Object.entries(none)) for (const hz of [30, 60, 144]) for (let n = 0; n < 12; n++) {
    const brakes = new Brakes();
    let long = 0;
    seen(wish, (s) => { if (s.next) brakes.step(s.dt, s, s.next, aims, s.went), (long += brakes.at ? s.dt : 0); }, { hz, random, secs: 2.6 });
    assert.equal(long, 0, `${what}, ${hz}/s: ${long.toFixed(2)} s`);
  }
  // Creeping on after a run, a stick barely pushed: that is no standing still.
  for (const slow of [0.44, 0.6, 0.85]) for (const hz of [30, 60, 144]) for (let n = 0; n < 6; n++) {
    const brakes = new Brakes();
    let still = 0;
    seen((t) => (t < 1.5 ? JOG : slow), (s) => { if (s.next) brakes.step(s.dt, s, s.next, false, s.went), (still += brakes.at && s.t > 2.3 ? s.dt : 0); }, { hz, random, secs: 3.2 });
    assert.ok(still < 0.1, `on at ${slow} m/s, ${hz}/s: taken for a stand for ${still.toFixed(2)} s`);
  }
});

/** The feet of someone in the middle of a stride, as net/swat.ts hands them over: the left one ahead on the ground, the right one behind in the air (or the other way about). */
function feet(at, yaw, left) {
  const turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw + Math.PI), bone = new THREE.Quaternion().setFromEuler(new THREE.Euler(2.1, 0, 0)); // (the foot's bone points down and ahead)
  return [1, -1].map((side) => {
    const stands = (side > 0) === left, place = new THREE.Vector3(side * 0.09, stands ? 0.1 : 0.3, stands ? 0.2 : -0.35).applyQuaternion(turn);
    const d = { at: place.add(new THREE.Vector3(at.x, 0, at.z)), q: turn.clone().multiply(bone), ball: new THREE.Vector3(0, 0.13, 0), low: [0.076, 0.009], stands, flat: stands };
    return { ...d, at0: d.at.clone(), q0: d.q.clone() };
  });
}
/** Yourself on foot, seen from behind: along +z at `speed` and then as `wish(t)` says (m/s, in the world), with the recording that fits from the first picture on. */
function played(kind, wish, { speed = 0, hz = 60, secs = 2, body = 0, foot = 1, free = () => true } = {}) {
  const mover = new Mover(F), v = { x: 0, z: speed }, at = { x: 0, z: 0 }, dt = 1 / hz, rows = [], yaw = kind === 'round' ? Math.PI : Math.atan2(-wish(0).x, -wish(0).z);
  let m = null;
  for (let i = 0; i < secs * hz; i++) {
    const t = i * dt, w = wish(t);
    ownStep(v, w.x, w.z, dt, 1);
    (at.x += v.x * dt), (at.z += v.z * dt);
    const goes = { x: at.x, z: at.z, vx: v.x, vz: v.z, free: free(t), wish: w }, far = Math.hypot(w.x, w.z);
    if (!m && (kind === 'round' ? turnsBack : setsOff)(v.x, v.z, w)) {
      m = F.pick(kind, body, foot, Math.max(speed, far));
      mover.begin(m, w.x / far, w.z / far, goes, yaw, 0, feet(at, yaw, kind === 'start' ? foot > 0 : foot < 0), dt);
    }
    if (m) mover.step(dt, goes);
    rows.push({
      t, ...at, v: Math.hypot(v.x, v.z), vz: v.z, m: mover.m, f: mover.f, w: mover.w, on: mover.on, broken: mover.broken, yaw: mover.yaw,
      feet: mover.feet.map((x) => ({ down: x.down, lands: x.lands, at: x.at.clone(), q: x.q.clone(), ball: x.ball.clone().applyQuaternion(x.q).add(x.at) })),
    });
  }
  return rows;
}
const straight = (z) => () => ({ x: 0, z });
/** A weight that is in or out after `secs` at the soonest never changes its pace harder than that takes. */
function soft(weights, hz, secs, what) {
  const a = 4 / secs ** 2;
  for (let i = 2; i < weights.length; i++) {
    const by = Math.abs(weights[i] - 2 * weights[i - 1] + weights[i - 2]) * hz;
    assert.ok(by < a / hz + 0.01 * a, `${what}: its weight jerks (${by.toFixed(2)}) at ${(i / hz).toFixed(3)} s`);
  }
}

test('turning round: all in it as you brake, at its middle as you turn, over a step or two later, at any frame rate', () => {
  for (const hz of RATES) for (const speed of [JOG, SPRINT]) for (const body of [0, 1]) for (const foot of [-1, 1]) {
    const what = `${hz}/s ${speed} m/s, ${body} ${foot}`, rows = played('round', straight(-speed), { speed, hz, body, foot });
    const { m } = rows[0], turn = rows.findIndex((r) => r.vz <= 0), end = rows.findIndex((r) => !r.on);
    assert.ok(m, what);
    assert.ok(rows[turn].w > 0.95, `${what}: ${rows[turn].w.toFixed(2)} of it as they turn`);
    assert.ok(Math.abs(rows[turn].f - m.still) < 2.5, `${what}: frame ${rows[turn].f.toFixed(1)} of ${m.still}`);
    assert.ok(!rows[end].broken && rows[end].t > 0.6 && rows[end].t < 1.15, `${what}: over after ${rows[end].t.toFixed(2)} s`);
    assert.ok(rows.at(-1).m === null && rows.at(-1).w === 0, `${what}: out of it`);
    // It comes in and goes out without a jerk, and the legs come round without whirling.
    soft(rows.map((r) => r.w), hz, MOVE.in, what);
    for (let i = 1; i < end; i++) assert.ok((Math.abs(rows[i].yaw - rows[i - 1].yaw) * hz) < 26, `${what}: the legs turn ${((rows[i].yaw - rows[i - 1].yaw) * hz).toFixed(0)} rad/s at ${rows[i].t.toFixed(2)} s`);
  }
});

test('setting off: at your pace from the first picture, and over once the strides can take over', () => {
  for (const hz of RATES) for (const pace of [JOG, SPRINT]) for (const body of [0, 1]) for (const foot of [-1, 1]) {
    const what = `${hz}/s ${pace} m/s, ${body} ${foot}`, rows = played('start', straight(pace), { hz, body, foot });
    const { m } = rows[1], end = rows.findIndex((r, i) => i > 1 && !r.on);
    assert.ok(m, what);
    // As far on as that person was, that far on: within some centimetres.
    for (const r of rows.slice(1, end)) if (r.t > 0.25) assert.ok(Math.abs(F.way(m, r.f) - r.z) < 0.12, `${what}: ${((F.way(m, r.f) - r.z) * 100).toFixed(0)} cm from that person at ${r.t.toFixed(2)} s`);
    assert.ok(!rows[end].broken && rows[end].t > 0.5 && rows[end].t < 1.15, `${what}: over after ${rows[end].t.toFixed(2)} s`);
    // A foot in the air as it begins comes down in no less time than a quick step takes (it had half of that as long as it began too slowly).
    const air = foot > 0 ? 1 : 0, long = rows.find((r) => r.feet[air].lands).t - rows.find((r) => r.m).t + 1 / hz;
    assert.ok(long > MOVE.step * 0.75, `${what}: down in ${long.toFixed(3)} s`);
  }
});

test('its feet: on the ground they stay where they came down, and none leaps on its way', () => {
  for (const hz of RATES) for (const [kind, wish, speed] of [['round', straight(-JOG), JOG], ['round', straight(-SPRINT), SPRINT], ['start', straight(JOG), 0], ['start', straight(SPRINT), 0]]) for (const foot of [-1, 1]) {
    const rows = played(kind, wish, { speed, hz, foot }).filter((r) => r.on);
    for (let k = 0; k < 2; k++) for (let i = 2; i < rows.length; i++) {
      const [a, b, c] = [rows[i - 2], rows[i - 1], rows[i]].map((r) => r.feet[k]), what = `${kind} at ${hz}/s, foot ${foot}: the ${k ? 'right' : 'left'} one at ${rows[i].t.toFixed(3)} s`;
      if (b.down && c.down) assert.ok(Math.hypot(b.ball.x - c.ball.x, b.ball.z - c.ball.z) < 1e-3, `${what} slides`);
      const leap = (a.at.clone().addScaledVector(b.at, -2).add(c.at).length() * 100 * hz) / 60;
      assert.ok(leap < 14, `${what} leaps ${leap.toFixed(1)} cm`);
      assert.ok(c.at.y > 0.02 && c.at.y < 0.75, `${what} is ${c.at.y.toFixed(2)} m up`);
    }
  }
});

test('a foot flat on the ground as another one begins lies there as it was drawn, toes and all', () => {
  const at = { x: 0, z: 0 }, goes = { x: 0, z: 0, vx: 0, vz: 0.5, free: true, wish: { x: 0, z: SPRINT } };
  let lay = 0;
  for (const m of F.list) for (const then of F.list) {
    if (m.kind === 'stop' || then.kind === 'stop' || m.body || then.body) continue;
    const mover = new Mover(F), drawn = () => feet(at, 0, true).map((d) => ({ ...d, stands: true, flat: true }));
    mover.begin(m, 0, 1, goes, 0, 0, drawn(), 1 / 60);
    for (let i = 0; i < 24; i++) mover.step(1 / 60, { ...goes, vz: 2, z: i / 30 });
    mover.begin(then, 0, 1, goes, 0, 0, drawn(), 1 / 60);
    mover.feet.forEach((f, i) => f.down && f.holds && (lay++, assert.equal(mover.toes(i), 0, `${m.name}, then ${then.name}: foot ${i}`)));
  }
  assert.ok(lay > 20, `${lay} feet`);
});

test('they change their mind: out of it at once and softly, whatever they do instead', () => {
  const back = { x: 0, z: -SPRINT }, other = { stop: { x: 0, z: 0 }, 'on again': { x: 0, z: SPRINT }, aside: { x: SPRINT, z: 0 } };
  for (const hz of RATES) for (const [what, then] of Object.entries(other)) for (const at of [0.1, 0.25, 0.4]) {
    const rows = played('round', (t) => (t < at ? back : then), { speed: SPRINT, hz }), first = rows.findIndex((r) => r.t >= at - 1e-9 && r.t > 0);
    assert.ok(rows[first - 1].on && !rows[first].on && rows[first].broken, `${what} after ${at} s, ${hz}/s: at once`);
    const over = rows.findIndex((r) => r.t > at && r.m === null);
    assert.ok(rows[over].t - at < 0.5, `${what} after ${at} s, ${hz}/s: out ${(rows[over].t - at).toFixed(2)} s later`); // (just coming in, it slows down first)
    soft(rows.map((r) => r.w), hz, MOVE.in, `${what} after ${at} s, ${hz}/s`);
  }
  // Off their feet, or something in the way of a start.
  const off = played('round', () => back, { speed: SPRINT, free: (t) => t < 0.2 });
  assert.ok(off.find((r) => r.t >= 0.2).broken);
});

test('coming to a stand: both feet down as you stand, the hips a little behind and up over them after; off again within 0.2 s', () => {
  for (const hz of RATES) for (const speed of [JOG, SPRINT]) for (const body of [0, 1]) for (const foot of [-1, 1]) {
    const what = `${hz}/s ${speed} m/s, ${body} ${foot}`, settle = new Settle(F), m = F.pick('stop', body, foot, speed), v = { x: 0, z: speed }, dt = 1 / hz;
    const to = stopsIn(speed, true), weights = [0];
    let z = 0, stood = null, most = 0;
    for (let i = 0; i < 2 * hz; i++) {
      ownStep(v, 0, 0, dt, 1);
      z += v.z * dt;
      if (!i) settle.begin(m, to - z, v.z);
      settle.step(dt, Math.max(0, to - z), v.z, true);
      if (stood === null && v.z < 0.05) (stood = i * dt), assert.ok(settle.w > 0.95 && Math.abs(settle.f - m.still) < 3, `${what}: frame ${settle.f.toFixed(1)} of ${m.still} as they stand, ${settle.w.toFixed(2)} of it`);
      weights.push(settle.w);
      most = Math.max(most, settle.lag);
    }
    soft(weights, hz, SETTLE.in, what);
    assert.ok(most > 0.02 && most <= SETTLE.behind + 1e-9, `${what}: ${(most * 100).toFixed(0)} cm behind`);
    assert.equal(settle.m, null, `${what}: over`);
    // Off again before it is over; and to a stand after all: on from where it was.
    settle.begin(m, to, speed);
    for (let i = 0; i < 0.2 * hz; i++) settle.step(dt, to / 2, speed / 2, true);
    const { w, f } = settle;
    settle.step(dt, to / 2, speed / 2, false);
    assert.ok(settle.w > w - 0.35 && settle.m, `${what}: softly`);
    settle.step(dt, to / 2, speed / 2, true);
    assert.ok(settle.f > f, `${what}: on from where it was`);
    for (let i = 0; i < Math.ceil((SETTLE.breaks + 0.05) * hz); i++) settle.step(dt, 0.3, speed, false);
    assert.equal(settle.m, null, `${what}: gone`);
  }
});

test('somebody at a table who is no player has no states beyond what is drawn', async () => {
  const { GuestTrack } = await import('./guestTrack.ts');
  netClock.reset();
  const track = new GuestTrack('guest', { x: 1, y: 0, z: 2, yaw: 0, pitch: 0, face: 0, still: true }, [false, false, false, true, true, true], 5), out = [0, 0, 0, 0, 0, 0];
  assert.ok(track.at(1000, out));
  assert.equal(track.next(out, [0, 0]), false);
});
