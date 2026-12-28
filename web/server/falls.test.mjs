import assert from 'node:assert/strict';
import test from 'node:test';
import { Game } from './game.mjs';
import { homeAt } from '../shared/homes.mjs';
import { DROP, dropStep } from '../shared/parachute.mjs';
import { noShoot } from '../shared/zones.mjs';

// Falling from a height (server/falls.mjs), from what a page sends and nothing else: its positions, at its own pace, over
// the real server's checks. What it costs, on what it lands, who is spared, and how it goes at nothing.

const G = 9.81;

function setup() {
  let clock = 1_960_000_000_000;
  Date.now = () => clock;
  const game = new Game({ session: () => null, store: { addStats: async () => {}, setMeta: async () => {} }, log: () => {} }, []);
  for (const t of game.timers) clearInterval(t);
  const sent = new Map();
  const told = [];
  game.broadcast = (m) => told.push(structuredClone(m));
  game.broadcastFrom = (m) => told.push(structuredClone(m));
  game.send = (ws, m) => sent.get(ws.name)?.push(structuredClone(m));
  const { height, base } = game.falls.env;
  const ground = (x, z) => base + height(x, z);
  const env = game.bikeHits.env;
  // Open ground, 12 m round it: no block the server knows, no home, no school.
  let open = null;
  for (let x = env.area.x0 + 20; x < env.area.x1 - 20 && !open; x += 13) {
    for (let z = env.area.z0 + 20; z < env.area.z1 - 20 && !open; z += 13) {
      if (env.map.inside(x, z) && !homeAt(x, z, ground(x, z) + 1) && !noShoot(x, z) && env.solids.boxFree(x, z, 0, 12, 12, ground(x, z) - 2, ground(x, z) + 30)) open = { x, z };
    }
  }
  assert.ok(open, 'open ground somewhere');
  const player = (name, over = {}) => {
    const p = {
      ws: { name, readyState: 1, OPEN: 1, send: () => {} }, key: `k-${name}`, role: 'player', alive: true, protectedUntil: 0, drop: null, warp: 0, stamp: 0, ctGap: null, ctAt: 0,
      state: { x: open.x, y: ground(open.x, open.z), z: open.z, yaw: 0, pitch: 0, armed: true, flying: false, w: 'rifle', c: false },
      weapons: new Set(['pistol', 'rifle']), nades: [0, 0], thrown: [], window: clock, msgs: 0, states: 0, others: 0, budget: 0.5, vbudget: 0.5, movedAt: clock,
      hp: 100, score: { kills: 0, deaths: 0, points: 0 }, proto: 2, ...over,
    };
    sent.set(name, []);
    game.players.set(name, p);
    return p;
  };
  const send = (name, p, m) => {
    p.window = clock;
    p.msgs = p.states = p.others = 0;
    game.handle(name, p, JSON.stringify(m));
  };
  let page = 5000; // the page's own clock
  /** One position of theirs, `ms` after the one before, as their page sends it. */
  const at = (name, p, x, y, z, more = {}, ms = 50) => {
    clock += ms;
    page += ms;
    send(name, p, { t: 'state', x, y: Math.round(y * 100) / 100, z, yaw: 0, pitch: 0, armed: true, w: 'rifle', ct: Math.round(page), ...more });
  };
  /**
   * `name` stands `m` m over `y` at (x, z), goes over the edge and falls, a position every `ms`; then stands there for a
   * moment. `more(i)`: what else the i-th message says.
   */
  const fall = (name, p, m, { x = open.x, z = open.z, y = ground(x, z), ms = 50, more = () => ({}), before = () => {} } = {}) => {
    Object.assign(p.state, { x, y: y + m, z });
    Object.assign(p, { budget: 2, vbudget: 8, movedAt: clock });
    p.fallWatch?.reset();
    let i = 0;
    for (; i < 5; i++) at(name, p, x, y + m, z, more(i), ms);
    let v = 0, h = m;
    while (h > 0) {
      for (let t = 0; t < ms; t += 5) {
        v = Math.min(15.5, v + G * 0.005);
        h = Math.max(0, h - v * 0.005);
      }
      before(i, h);
      at(name, p, x, y + h, z, more(i++), ms);
    }
    for (let k = 0; k < 5; k++) at(name, p, x, y, z, more(i++), ms);
  };
  return { game, sent, told, player, send, at, fall, open, ground, env, now: () => clock, wait: (ms) => ((clock += ms), (page += ms)) };
}

test('nothing to 3 m, then 11 for every metre; the page is told its health and that it was a fall', () => {
  const s = setup();
  for (const [m, hp] of [[1.5, 100], [2.9, 100], [5, 78], [6, 67], [9, 34], [11.5, 6]]) {
    const p = s.player('ann');
    s.fall('ann', p, m);
    assert.ok(Math.abs(p.hp - hp) <= 1, `${m} m leaves ${p.hp}`);
    const word = s.sent.get('ann').filter((q) => q.t === 'hurt');
    assert.deepEqual(word, hp < 100 ? [{ t: 'hurt', hp: p.hp, by: 'a fall' }] : []);
    assert.equal(p.hurtAt, undefined, 'no fight');
  }
  assert.equal(s.told.length, 0, 'nobody else hears of it');
});

test('at nothing: beaten, by a fall, nobody scores, back after three seconds', () => {
  const s = setup();
  const p = s.player('ann');
  const bob = s.player('bob');
  s.fall('ann', p, 14);
  assert.equal(p.alive, false);
  assert.equal(p.hp, 0);
  assert.deepEqual(s.told.filter((m) => m.t === 'kill'), [{ t: 'kill', killer: 'a fall', victim: 'ann', head: false, w: 'fall' }]);
  assert.equal(p.score.deaths, 1);
  assert.deepEqual(bob.score, { kills: 0, deaths: 0, points: 0 });
  assert.ok(p.respawnAt > s.now() && p.respawnAt <= s.now() + 3000);
  assert.equal(s.game.inFight(p, s.now()), false, 'no fight: once back they may travel, drive and jump at once');

  const cat = s.player('cat');
  const hit = (cat.hurtAt = s.now()); // shot a moment before
  s.fall('cat', cat, 14);
  assert.equal(cat.alive, false);
  assert.equal(cat.hurtAt, hit, 'a fight before it goes on as long as it would have');
  assert.ok(s.game.inFight(cat, s.now()));
});

test('the same with few messages, and with messages that all come at once after a silence', () => {
  const s = setup();
  for (const ms of [100, 200]) {
    const p = s.player('ann');
    s.fall('ann', p, 6, { ms });
    assert.ok(Math.abs(p.hp - 67) <= 4, `one in ${ms} ms: ${p.hp}`);
  }
  // The page went on at its own pace, the network held everything back for 400 ms.
  const p = s.player('ann');
  const real = s.game.handle.bind(s.game);
  const held = [];
  let hold = false;
  s.game.handle = (...a) => (hold ? held.push(a) : real(...a));
  s.fall('ann', p, 8, { before: (i, h) => {
    if (h < 6 && h > 3) hold = true;
    else if (hold) {
      hold = false;
      for (const a of held.splice(0)) real(...a);
    }
  } });
  assert.ok(Math.abs(p.hp - 45) <= 2, `held back: ${p.hp}`);
});

test('down the stairs, down a roof, down a ladder, at any pace of messages: nothing', () => {
  const s = setup();
  const g = s.ground(s.open.x, s.open.z);
  for (const [name, y] of [['stairs', (d) => Math.floor(d / 0.25) * 0.18], ['a roof', (d) => d], ['a steep roof', (d) => d * 1.6]]) {
    for (const ms of [50, 100, 200, 400]) {
      const p = s.player('ann');
      Object.assign(p.state, { y: g + 12 });
      p.vbudget = 8;
      for (let d = 0; y(d) < 12; d += (4.4 * ms) / 1000) s.at('ann', p, s.open.x + d, g + 12 - y(d), s.open.z, {}, ms);
      for (let k = 0; k < 5; k++) s.at('ann', p, p.state.x, p.state.y, p.state.z, {}, ms);
      assert.equal(p.hp, 100, `${name}, every ${ms} ms`);
    }
  }
});

test('a hedge and bales of straw take a half, deep water and a swimming pool all of it', () => {
  const s = setup();
  const spot = (want) => s.game.falls.env.prisms.filter((p) => want(p.m)).map((p) => {
    const r = p.p[0];
    const x = r.reduce((a, v) => a + v[0], 0) / r.length, z = r.reduce((a, v) => a + v[1], 0) / r.length;
    return { x, z, y: p.y1 + (p.d ? s.game.falls.env.height(x, z) : 0), share: s.game.falls.share({ x, z, y: p.y1 + (p.d ? s.game.falls.env.height(x, z) : 0) }) };
  }).find((q) => q.share < 1 && s.env.map.inside(q.x, q.z) && !homeAt(q.x, q.z, q.y + 0.5) && !homeAt(q.x, q.z, q.y + 9) && !noShoot(q.x, q.z));
  for (const [m, hp] of [['nb_hedge', 67], ['hedge', 67], ['pool_water', 100]]) {
    const q = spot((n) => n === m);
    assert.ok(q, `${m} somewhere`);
    const p = s.player('ann');
    s.fall('ann', p, 9, q);
    assert.ok(Math.abs(p.hp - hp) <= 1, `${m}: ${p.hp}`);
  }
  // Down in the pool, where the water is shallow and where you float.
  const pool = spot((n) => n === 'pool_water');
  for (const [deep, share] of [[0.1, 0], [0.4, 0], [1.1, 0], [1.8, 0]]) assert.equal(s.game.falls.share({ ...pool, y: pool.y - deep }), share, `${deep} m under its edge`);
  assert.equal(s.game.falls.share({ ...pool, y: pool.y + 0.5 }), 1, 'over it: no water');
  // Afloat in a pond: 1.8 m under its bank; on the bottom of a ditch 1 m under it.
  for (const [deep, hp] of [[1.8, 100], [1, 34]]) {
    const p = s.player('ann');
    s.fall('ann', p, 9, { y: s.ground(s.open.x, s.open.z) - deep });
    assert.ok(Math.abs(p.hp - hp) <= 1, `${deep} m under the ground's height: ${p.hp}`);
  }
});

test('only who fights: exploring costs nothing, putting the gun away in the air does not help', () => {
  const s = setup();
  const p = s.player('ann');
  s.fall('ann', p, 9, { more: () => ({ armed: false }) });
  assert.equal(p.hp, 100);
  s.fall('ann', p, 9, { more: (i) => ({ armed: i < 12 }) });
  assert.ok(Math.abs(p.hp - 34) <= 1, `holstered on the way: ${p.hp}`);
});

test('just back, on the school grounds, in a party game, after the round, held by the host: spared', () => {
  const s = setup();
  const safe = s.player('ann', { protectedUntil: s.now() + 60_000 });
  s.fall('ann', safe, 9);
  assert.equal(safe.hp, 100, 'spawn protection');
  const calm = s.game.calm;
  s.game.calm = () => true;
  const pupil = s.player('ann');
  s.fall('ann', pupil, 9);
  assert.equal(pupil.hp, 100, 'the school grounds');
  s.game.calm = calm;
  for (const state of [{ kind: 'hide', phase: 'seeking', until: Infinity, players: new Set(), seekers: new Set() }, { kind: 'teams', phase: 'done', until: Infinity, teams: {}, score: {} }]) {
    s.game.modes.state = state;
    const p = s.player('ann');
    s.fall('ann', p, 9);
    assert.equal(p.hp, 100, `${state.kind}, ${state.phase}`);
  }
  s.game.modes.state = { kind: 'free' };
  s.game.roundOver = { winner: 'bob', until: Infinity };
  const p = s.player('ann');
  s.fall('ann', p, 9);
  assert.equal(p.hp, 100, 'the round is over');
});

test('put somewhere on the way down it starts anew; after flying and out of a helicopter the way down is free', () => {
  const s = setup();
  let p = s.player('ann');
  s.fall('ann', p, 9, { before: (i, h) => h < 6 && h > 5 && s.game.moved(p) });
  assert.ok(p.hp >= 67, `from where they were put: ${p.hp}`);
  s.game.rules.flying = true;
  p = s.player('ann');
  s.fall('ann', p, 9, { more: (i) => ({ flying: i < 5 }) });
  assert.equal(p.hp, 100, 'let go of flying');
  s.fall('ann', p, 6);
  assert.ok(Math.abs(p.hp - 67) <= 1, `the next one counts: ${p.hp}`);
  s.game.rules.flying = false;
  p = s.player('ann');
  s.fall('ann', p, 6, { more: () => ({ flying: true }) });
  assert.ok(Math.abs(p.hp - 67) <= 1, `a page that says it flies, where nobody may: ${p.hp}`);
  const of = s.game.helis.of.bind(s.game.helis);
  let aboard = true;
  s.game.helis.of = (n) => (aboard && n === 'ann' ? { id: 'heli', seats: [null, 'ann'], x: s.open.x, y: s.ground(s.open.x, s.open.z) + 9, z: s.open.z } : of(n));
  p = s.player('ann');
  s.fall('ann', p, 9, { before: () => (aboard = false) });
  assert.equal(p.hp, 100, 'out of a helicopter');
});

test('in a parachute, on a horse, in a car: no fall; the admin walking extremely fast neither, on foot as anyone', () => {
  const s = setup();
  let p = s.player('ann');
  const now = s.now();
  p.drop = { from: now, until: now + 60_000, top: 1e9, rise: 1, markY: 1e9, markAt: now + 1e6, low: 0 };
  s.fall('ann', p, 12, { more: () => ({ pc: 1 }) });
  assert.equal(p.hp, 100, 'a drop');
  for (const seat of ['carOf', 'horseOf']) {
    const was = s.game[seat];
    s.game[seat] = (n) => (n === 'ann' ? { id: 'x', driver: null, rider: 'bob', x: s.open.x, y: 0, z: s.open.z, seats: [] } : null);
    s.game.carSeats.pin = s.game.horseRide.pin = () => {};
    p = s.player('ann');
    s.fall('ann', p, 12);
    assert.equal(p.hp, 100, seat);
    s.game[seat] = was;
  }
  p = s.player('ann', { role: 'admin' });
  s.fall('ann', p, 6);
  assert.ok(Math.abs(p.hp - 67) <= 1, `the admin: ${p.hp}`);
  p = s.player('ann', { role: 'admin' });
  let x = s.open.x;
  const at = s.game.handle.bind(s.game);
  s.game.handle = (n, q, raw) => {
    const m = JSON.parse(raw);
    m.x = x += 2.5; // 50 m/s across
    at(n, q, JSON.stringify(m));
  };
  s.fall('ann', p, 6);
  assert.equal(p.hp, 100, 'extremely fast');
});

test('a team game mends nobody for six seconds after a fall', async () => {
  const { mend } = await import('./wounds.mjs');
  const s = setup();
  const p = s.player('ann');
  s.fall('ann', p, 8);
  const hp = p.hp;
  for (let t = 0; t < 5500; t += 50) mend(p, 50, p.fellAt + t);
  assert.equal(p.hp, hp);
  for (let t = 6000; t < 8000; t += 50) mend(p, 50, p.fellAt + t);
  assert.ok(p.hp > hp);
});

test('in Zombies: down, where they fell, until they are helped up', () => {
  const s = setup();
  const p = s.player('ann');
  const downed = [];
  s.game.modes.state = { kind: 'zombies', phase: 'fight', z: { downed: (n) => downed.push(n), fell: new Map(), players: new Set(['ann']) } };
  s.fall('ann', p, 14);
  assert.deepEqual(downed, ['ann']);
  assert.equal(p.respawnAt, Infinity);
  assert.equal(s.told.find((m) => m.t === 'kill').w, 'fall');
});

test('a page with a clock of its own makes nothing grow here, and falls as anyone after it', () => {
  // Resource exhaustion (a history bounded by the client's clock): thousandths of a ms, one ms, no number at all, back and forth.
  const s = setup();
  const g = s.ground(s.open.x, s.open.z);
  for (const [what, ct] of Object.entries({
    'a thousandth of a ms': (k) => 9000 + k * 0.001, 'one ms': (k) => 9000 + k, 'the same always': () => 9000, 'back and forth': (k) => 9000 + (k % 2) * 60,
    'no number': (k) => ['9000', null, {}, [k], true][k % 5], 'far too much': (k) => 1e300 + k,
  })) {
    const p = s.player('ann');
    let most = 0;
    for (let k = 0; k < 4000; k++) {
      s.at('ann', p, s.open.x, g + 2 + (k % 3) * 0.05, s.open.z, { ct: ct(k) }, 34); // 30 a second: all the server takes
      most = Math.max(most, p.fallWatch.s.length);
    }
    assert.ok(most <= 256, `${what}: ${most} kept`);
    assert.equal(p.hp, 100, what);
    s.fall('ann', p, 9);
    assert.ok(Math.abs(p.hp - 34) <= 1, `${what}, then a fall of 9 m: ${p.hp}`);
  }
  // Without a clock the server's own times it.
  const q = s.player('bob');
  s.fall('bob', q, 9, { more: () => ({ ct: 'soon' }) });
  assert.ok(Math.abs(q.hp - 34) <= 1, `${q.hp}`);
});

test('nothing a page says on its way down takes anything off: how it lands, that it hangs from a parachute, that it lost nothing', () => {
  const s = setup();
  const g = s.ground(s.open.x, s.open.z);
  const cost = (more) => {
    const p = s.player('ann');
    let left = 9;
    s.fall('ann', p, 9, { before: (_i, h) => (left = h), more: () => more(left) });
    return 100 - p.hp;
  };
  for (const [what, more] of Object.entries({
    'nothing of it': () => ({}),
    'crouched just before the ground, a landing roll': (h) => ({ c: h < 3.4 }),
    'crouched as it lands': (h) => ({ c: h === 0 }),
    'crouched all the way': () => ({ c: true }),
    'rolled, softly, from one metre up': () => ({ rolled: true, roll: 1, soft: 0, height: 1, fall: 0 }),
    'a health of its own': () => ({ hp: 100, x: 50, extra: 50, health: 100 }),
    'a parachute the server knows nothing of': () => ({ pc: true, po: true, chute: true, open: true }),
    'in a car, on a bike, on a horse': () => ({ d: true, bk: true, s: 0.5, seat: 1 }),
    'its gun away': (h) => ({ armed: h > 5 }),
  })) assert.ok(Math.abs(cost(more) - 66) <= 1, `${what}: ${cost(more)}`);
  s.game.rules.flying = false;
  assert.ok(Math.abs(cost((h) => ({ flying: h > 1 })) - 66) <= 1, 'that it flies, where nobody may');
  // Down slowly, as a changed page could: spared, and nothing gained by it.
  const q = s.player('bob');
  Object.assign(q.state, { y: g + 9 });
  for (let y = 9; y >= 0; y -= 0.1) s.at('bob', q, s.open.x, g + y, s.open.z);
  assert.equal(q.hp, 100);
});

/** `ann` goes off a roof `high` m up and pulls the cord once she has fallen `at` m; then down as `sink` m/s says. */
function base(s, { high = 16, at = 0.8, x = s.open.x, z = s.open.z, prepare = () => {}, sink = 4, ms = 50, still = false, p = s.player('ann') } = {}) {
  const y = s.ground(x, z);
  Object.assign(p.state, { x, y: y + high, z });
  Object.assign(p, { budget: 2, vbudget: 8, movedAt: s.now() });
  p.fallWatch?.reset();
  for (let i = 0; i < 5; i++) s.at('ann', p, x, y + high, z, {}, ms);
  let v = 0, h = high;
  while (h > high - at && !still) {
    for (let t = 0; t < ms; t += 5) h -= (v += G * 0.005) * 0.005;
    s.at('ann', p, x, y + h, z, {}, ms);
  }
  prepare(p);
  const drop = p.drop;
  s.send('ann', p, { t: 'chute', air: true });
  const told = s.sent.get('ann').filter((m) => m.t === 'chute');
  const open = !!p.drop && p.drop !== drop;
  /** On down to the ground, under it or without. */
  const down = () => {
    for (; h > 0; ) {
      for (let t = 0; t < ms; t += 5) h = Math.max(0, h - (v = open ? sink : Math.min(15.5, v + G * 0.005)) * 0.005);
      s.at('ann', p, x, y + h, z, open ? { pc: 1, po: 1 } : {}, ms);
    }
    for (let k = 0; k < 30; k++) s.at('ann', p, x, y, z, {}, ms);
  };
  return { p, told, open, down, y };
}

test('a parachute pulled on the way down: a drop from where the server has them, which costs nothing', () => {
  for (const ms of [50, 100, 150]) {
    const s = setup();
    const { p, told, open, down } = base(s, { ms });
    assert.deepEqual([open, told], [true, []], `one in ${ms} ms: a yes goes without a word`);
    assert.ok(s.game.dropping(p, s.now()) && p.drop.jump);
    down();
    assert.deepEqual([p.hp, p.drop, p.alive], [100, null, true]);
    // The next way down is a fall again.
    s.fall('ann', p, 6);
    assert.ok(Math.abs(p.hp - 67) <= 1, `${p.hp}`);
  }
});

test('the real canopy, steered any way, at any pace of messages: never a fall', () => {
  let seed = 7;
  const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const s = setup();
  let looked = 0;
  const { falls } = s.game;
  const land = falls.land.bind(falls);
  falls.land = (...a) => (looked++, land(...a));
  for (let run = 0; run < 1100; run++) {
    const p = s.player('ann');
    const high = 13.5 + 40 * rnd() * rnd(), at = 0.5 + 9 * rnd() * rnd();
    const ms = [50, 75, 100, 150][run % 4], roof = run % 2 ? 0 : (high - 11) * rnd(); // some come down on something only their page knows
    const { open, y } = base(s, { p, high: high + at, at, ms });
    assert.equal(open, true, `${run}`);
    const st = { t: 0, open: null, vx: 0, vz: 0, vy: -Math.min(DROP.jumpSink, Math.sqrt(2 * G * at)), air: p.state.y - y - roof, openAfter: 0, openSoon: 0 };
    let input = {};
    while (st.air > 0) {
      if (rnd() < 0.08) input = { moveX: rnd() * 2 - 1, moveY: rnd() < 0.5 ? 1 : -1, dive: rnd() < 0.3 };
      for (let t = 0; t < ms && st.air > 0; t += 1000 / 60) {
        dropStep(st, input, 0, 1 / 60);
        st.air += st.vy / 60;
        st.t += 1 / 60;
      }
      s.at('ann', p, s.open.x, y + roof + Math.max(0, st.air), s.open.z, { pc: 1, po: 1 }, rnd() < 0.1 ? ms * 3 : ms);
    }
    for (let k = 0; k < 30; k++) s.at('ann', p, s.open.x, y + roof, s.open.z, {}, ms);
    assert.deepEqual([p.hp, p.drop], [100, null], `${run}, every ${ms} ms`);
    s.wait(20_000);
  }
  assert.ok(looked > 3, `${looked} of them came down in a curve like a fall's`);
});

test('a parachute that brakes nothing is none: whoever says they have one and comes down like a stone pays for all of it', () => {
  // `says`: what the page puts in its messages on the way down; onto something `floor` m up that only the pages know (a roof).
  const stone = (says, floor = 0, high = 16, at = 0.8, slope = 0) => {
    const s = setup();
    const { p, y, open } = base(s, { high, at });
    assert.equal(open, true);
    let h = p.state.y - y, v = Math.sqrt(2 * G * at), n = 0;
    while (h > floor) {
      for (let t = 0; t < 50; t += 5) h = Math.max(floor, h - (v = Math.min(15.5, v + G * 0.005)) * 0.005);
      s.at('ann', p, s.open.x, y + h, s.open.z, says(h));
      if (++n === 12) assert.deepEqual([p.drop, s.game.calm(p)], [null, false], 'on the way down already: no parachute, nobody protected');
    }
    for (let k = 0; k < 6; k++) s.at('ann', p, s.open.x, y + floor - (k + 1) * slope, s.open.z, says(floor));
    return { s, p };
  };
  for (const [what, says] of Object.entries({
    'its canopy open all the way': () => ({ pc: 1, po: 1 }), 'only falling': () => ({ pc: 1 }), 'nothing more of it': () => ({}), 'landed long before': (h) => (h > 9 ? { pc: 1, po: 1 } : {}),
  })) {
    const { s, p } = stone(says);
    assert.deepEqual([p.alive, p.hp, p.drop], [false, 0, null], what);
    assert.equal(s.told.filter((m) => m.t === 'kill' && m.victim === 'ann').length, 1, what);
  }
  // Down on a roof half way: what that costs, and none of a parachute's protection after it.
  const { s, p } = stone(() => ({ pc: 1, po: 1 }), 8);
  assert.ok(Math.abs(p.hp - 45) <= 2, `8 m: ${p.hp} left`);
  assert.deepEqual([p.drop, p.protectedUntil], [null, 0]);
  assert.equal(s.game.calm(p), false);
  // Nor does going on down slowly from there make one of it.
  assert.ok(Math.abs(stone(() => ({ pc: 1, po: 1 }), 8, 16, 0.8, 0.1).p.hp - 45) <= 2);
  // Opened a moment before such a roof, for what it cost to be free: it is not.
  const { p: q } = stone(() => ({ pc: 1, po: 1 }), 14, 20, 5.7);
  assert.deepEqual([q.hp, q.drop, q.protectedUntil], [67, null, 0]);
});

test('no parachute: each reason by itself, and the fall counts', () => {
  const cases = [
    ['the rule off', 'chuteOff', (s) => ({ prepare: () => (s.game.rules.parachute = false) })],
    ['hit just now', 'chuteFight', (s) => ({ prepare: (p) => (p.hurtAt = s.now() - 3000) })],
    ['hitting just now', 'chuteFight', (s) => ({ prepare: (p) => (p.hitAt = s.now() - 3000) })],
    ['standing on the roof', 'chuteNotNow', () => ({ still: true })],
    ['too low', 'chuteNotNow', () => ({ high: 12.5 })],
    ['a game on', 'chuteNotNow', (s) => ({ prepare: () => Object.defineProperty(s.game.modes, 'active', { configurable: true, get: () => true }) })],
    ['a game of two sides on', 'chuteNotNow', (s) => ({ prepare: () => Object.defineProperties(s.game.modes, { active: { configurable: true, get: () => true }, flag: { configurable: true, get: () => ({}) } }) })],
    ['beaten', 'chuteNotNow', () => ({ prepare: (p) => (p.alive = false) })],
    ['one just now', 'chuteNotNow', (s) => ({ prepare: (p) => (p.nextBase = s.now() + 1) })],
    ['in a seat', 'chuteNotNow', (s) => ({ prepare: () => (s.game.bikeOf = () => ({ id: 1 })) })],
    ['held by the host', 'chuteNotNow', (s) => ({ prepare: () => Object.defineProperty(s.game, 'lan', { configurable: true, get: () => ({ holds: () => true }) }) })],
    ['held by an officer', 'chuteNotNow', (s) => ({ prepare: () => (s.game.police = { holds: () => true }) })],
  ];
  for (const [why, code, over] of cases) {
    const s = setup();
    const { p, told, open } = base(s, over(s));
    assert.deepEqual([open, told], [false, [{ t: 'chute', ok: false, air: 1, code }]], why);
    assert.equal(p.protectedUntil, 0, `${why}: nobody is protected`);
  }
  const s = setup();
  const { p, down } = base(s, { high: 12.5 });
  down();
  assert.equal(p.hp, 0);
});

test('a second one no sooner than 15 s after the first, and none in a drop', () => {
  const s = setup();
  const first = base(s);
  s.send('ann', first.p, { t: 'chute', air: true });
  assert.deepEqual(s.sent.get('ann').filter((m) => m.t === 'chute'), [], 'in it: nothing more');
  first.down();
  assert.equal(base(s, { p: first.p }).open, false, `${(s.now() % 1e5) / 1000}`);
  s.wait(15_000);
  s.sent.get('ann').length = 0;
  first.p.hp = 100;
  assert.equal(base(s, { p: first.p }).open, true);
});
