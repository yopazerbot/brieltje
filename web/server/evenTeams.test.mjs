// The one swap that evens tonight's two teams (server/evenTeams.mjs, server/host.mjs even): how strong somebody is, which
// two are named and when nobody is, the server's own counts and clock behind it, the host's button and nobody else's, and
// the evening's copy. Run: node --test server/evenTeams.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { Game } from './game.mjs';
import { ASSIST, EVEN_SHARE, Form, KNOWN_MIN, PRIOR_MIN } from './evenTeams.mjs';
import { EVENING_KEY, EveningKeeper } from './hostKeep.mjs';
import { dealRooms } from './nightRooms.mjs';

const MIN = 60_000;
const near = (a, b, d = 1e-9) => assert.ok(Math.abs(a - b) <= d, `${a} is not ${b}`);
/** A form with everyone's tags in ten minutes of play. */
const form = (tags, minutes = 10) => new Form(Object.assign(Object.create(null), Object.fromEntries(Object.entries(tags).map(([n, t]) => [n, { tags: t, assists: 0, ms: minutes * MIN }]))));

test('how strong somebody is: tags and half the assists a minute, with two minutes of the average added', () => {
  const f = new Form();
  f.rows.ann = { tags: 20, assists: 4, ms: 10 * MIN };
  f.rows.bob = { tags: 2, assists: 0, ms: 10 * MIN };
  near(f.mean, (20 + ASSIST * 4 + 2) / 20);
  near(f.rate('ann'), (22 + PRIOR_MIN * f.mean) / (10 + PRIOR_MIN));
  near(f.rate('zoe'), f.mean, 1e-9); // nobody knows them: an average player
  // Two lucky tags in half a minute make nobody the best of the evening.
  f.rows.cid = { tags: 2, assists: 0, ms: MIN / 2 };
  assert.ok(f.rate('cid') < f.rate('ann'), 'four a minute in half a minute is not better than two a minute in ten');
  assert.equal(f.known('cid'), false);
  assert.equal(f.known('ann'), true);
  assert.equal(new Form().mean, 0, 'nothing played: no division by nothing');
});

test('the swap named leaves the least between the teams, and is the two least strong when others do as well', () => {
  // One good player more in blue: a good one of blue for an average one of red.
  const f = form({ b1: 30, b2: 30, b3: 10, b4: 2, r1: 30, r2: 10, r3: 10, r4: 2 });
  const a = f.advice(['b1', 'b2', 'b3', 'b4'], ['r1', 'r2', 'r3', 'r4']);
  // Blue is 20 up: ten more in the one that goes than in the one that comes. b3 (10) for r4 (2) leaves the least.
  assert.deepEqual(a.swap, ['b3', 'r4']);
  assert.ok(Math.abs(a.after[0] - a.after[1]) < Math.abs(a.sums[0] - a.sums[1]) / 2, JSON.stringify(a));
  near(a.sums[0] + a.sums[1], a.after[0] + a.after[1], 0.21); // nobody goes missing
  // The other way round it is the same swap.
  const b = f.advice(['r1', 'r2', 'r3', 'r4'], ['b1', 'b2', 'b3', 'b4']);
  assert.deepEqual(b.swap, ['r4', 'b3']);
  // Two pairs that do exactly as well: the two least strong change places.
  const g = form({ b1: 40, b2: 20, r1: 30, r2: 10 });
  assert.deepEqual(g.advice(['b1', 'b2'], ['r1', 'r2']).swap, ['b2', 'r2']);
});

test('nobody is named when the teams are even, when no swap helps enough, or when little is known', () => {
  const even = form({ b1: 20, b2: 10, r1: 19, r2: 11 }).advice(['b1', 'b2'], ['r1', 'r2']);
  assert.equal(even.swap, null);
  assert.equal(even.after, null);
  assert.ok(Math.abs(even.sums[0] - even.sums[1]) <= EVEN_SHARE * (even.sums[0] + even.sums[1]) + 0.1);
  // Everyone of blue is better than everyone of red by the same: one swap brings it no closer than half.
  const far = form({ b1: 20, b2: 20, b3: 20, r1: 10, r2: 10, r3: 10 }).advice(['b1', 'b2', 'b3'], ['r1', 'r2', 'r3']);
  assert.ok(far.swap, 'three to a team: one swap takes two thirds of it');
  const alone = form({ b1: 30, r1: 5 }).advice(['b1'], ['r1']);
  assert.equal(alone.swap, null, 'one against one: a swap only turns it round');
  // Too little play to name anyone; an empty team; nobody.
  assert.equal(form({ b1: 5, r1: 0 }, KNOWN_MIN - 1).advice(['b1'], ['r1']), null);
  const f = form({ b1: 30, b2: 5, r1: 5, r2: 5 });
  f.rows.b1.ms = 2 * MIN;
  assert.ok(!f.advice(['b1', 'b2'], ['r1', 'r2'])?.swap?.includes('b1'), 'two minutes: counted, not named');
  assert.equal(f.advice(['b1'], []), null);
  assert.equal(new Form().advice(['a'], ['b']), null);
  assert.equal(form({ a: 0, b: 0 }).advice(['a'], ['b']), null, 'nobody tagged anyone');
});

function setup(names) {
  let clock = 1_800_000_000_000;
  const real = Date.now;
  Date.now = () => clock;
  const meta = new Map();
  const store = { addStats: async () => {}, setMeta: async (k, v) => void meta.set(k, v), getMeta: async (k) => meta.get(k) ?? null, addCar: async () => 1, deleteCar: async () => {} };
  const game = new Game({ session: () => null, store, log: () => {}, addressOf: () => '127.0.0.1' }, [], null);
  for (const t of game.timers) clearInterval(t);
  const out = [];
  game.broadcast = (m) => out.push(structuredClone(m));
  game.broadcastThing = () => {};
  game.send = () => {};
  game.stampState = () => {};
  const gone = new Map();
  const join = (name, role = 'player') => {
    const ws = { name, readyState: 1, OPEN: 1, send() {}, on: (e, f) => e === 'close' && gone.set(name, f), close: () => {} };
    game.join(ws, { username: name, role, key: `k-${name}` }, { headers: {}, socket: {} });
  };
  const leave = (name) => gone.get(name)();
  for (const n of names) join(n);
  const step = (ms) => {
    for (let left = ms; left > 0; left -= 500) {
      clock += Math.min(500, left);
      game.modes.tick(clock, Math.min(500, left));
    }
  };
  const tag = (a, b) => {
    const t = game.players.get(b);
    t.alive = true;
    t.hp = 100;
    game.damage(a, game.players.get(a), b, t, 500, false, 'rifle', clock);
  };
  const act = (b) => {
    clock += 200; // ten a second at most
    return game.host.act('yoshi', b);
  };
  return { game, host: game.host, out, join, leave, step, tag, act, store, meta, now: () => clock, at: (ms) => (clock += ms), stop: () => (Date.now = real) };
}

/** Two teams of three, a team deathmatch of four minutes in which blue's first tags eight times and red's first once. */
function played(env) {
  const { game, host, step, tag, act } = env;
  act({ op: 'teams', count: 2 });
  const names = Object.keys(host.teams).sort();
  names.forEach((n, i) => (host.teams[n] = i % 2));
  const blue = names.filter((n) => host.teams[n] === 0);
  const red = names.filter((n) => host.teams[n] === 1);
  game.modes.start('teams', 'yoshi', 'house', { minutes: 4, goal: 100 });
  step(MIN);
  for (let i = 0; i < 8; i++) tag(blue[0], red[i % 3]);
  for (let i = 0; i < 6; i++) tag(blue[1], red[i % 3]);
  tag(blue[2], red[0]);
  for (let i = 0; i < 4; i++) tag(red[0], blue[i % 3]);
  tag(red[1], blue[0]);
  assert.equal(host.even(), null, 'nothing while the game is on');
  step(3 * MIN + 1000);
  assert.equal(game.modes.state.phase, 'done');
  return { blue, red };
}

test('after a team game the host page has the swap; the host does it once, and only as it stands', () => {
  const env = setup(['ann', 'bob', 'cid', 'dee', 'eva', 'fay']);
  try {
    const { host, act, out, now } = env;
    assert.equal(host.even(), null, 'no team game yet');
    const { blue, red } = played(env);
    const row = host.form.rows[blue[0]];
    assert.equal(row.tags, 8);
    near(row.ms, 4 * MIN, 1500);
    const e = host.even();
    assert.ok(e.sums[0] > e.sums[1], JSON.stringify(e));
    const [p, q] = e.swap;
    assert.ok(blue.includes(p) && red.includes(q));
    assert.deepEqual(host.view().even, e, "in the host page's view");
    assert.ok(!JSON.stringify(out).includes('"swap"') && !('even' in host.board()), 'not told to any page, and not on the hall screen');
    // What the page may send: the two as named, and yes or no.
    const teams = { ...host.teams };
    for (const b of [{ go: 'yes' }, { go: 1 }, {}, { go: [true] }]) assert.equal(act({ op: 'even', a: p, b: q, ...b }).code, 'badValue');
    for (const b of [{ a: q, b: p }, { a: p }, { a: p, b: 'nobody' }, { a: [p], b: q }, { a: '__proto__', b: 'constructor' }]) assert.equal(act({ op: 'even', go: true, ...b }).code, 'evenOld');
    assert.deepEqual({ ...host.teams }, teams, 'nobody moved');
    assert.ok(host.even(), 'and it still stands');
    // Done: both change places, every page has the teams, and it is not said again.
    out.length = 0;
    assert.deepEqual(act({ op: 'even', go: true, a: p, b: q }), { ok: true });
    assert.equal(host.teams[p], 1);
    assert.equal(host.teams[q], 0);
    const told = out.filter((m) => m.t === 'eveningteams').at(-1);
    assert.equal(told.teams[p], 'red');
    assert.equal(told.teams[q], 'blue');
    assert.equal(host.even(), null);
    assert.equal(act({ op: 'even', go: true, a: p, b: q }).code, 'evenOld', 'a second click changes nothing');
    assert.equal(host.teams[p], 1);
    assert.ok(now());
  } finally {
    env.stop();
  }
});

test('left alone it stays away until the next team game; somebody gone, or moved by hand, makes it another one', () => {
  const env = setup(['ann', 'bob', 'cid', 'dee', 'eva', 'fay']);
  try {
    const { host, act, leave } = env;
    const { blue, red } = played(env);
    const first = host.even().swap;
    // Moved by hand since: worked out for the teams as they are now, and the old pair is refused.
    host.teams[first[0]] = 1;
    assert.equal(act({ op: 'even', go: true, a: first[0], b: first[1] }).code, 'evenOld');
    host.teams[first[0]] = 0;
    leave(first[1]);
    assert.notEqual(host.even()?.swap?.[1], first[1], 'never somebody who left');
    env.join(first[1]);
    assert.deepEqual(act({ op: 'even', go: false }), { ok: true });
    assert.equal(host.even(), null);
    played(env);
    assert.ok(host.even(), 'asked again after the next one');
    near(host.form.rows[blue[0]].ms, 8 * MIN, 3000);
    // Not with one team, or three; and a new evening knows nothing.
    host.teamCount = 3;
    assert.equal(host.even(), null);
    host.teamCount = 2;
    assert.ok(host.even());
    assert.deepEqual(act({ op: 'reset' }), { ok: true });
    assert.deepEqual({ ...host.form.rows }, {});
    assert.equal(host.even(), null);
    assert.ok(red.length);
  } finally {
    env.stop();
  }
});

test('Steal the flag and Attack and defend count too; a computer guard is nobody', () => {
  const env = setup(['ann', 'bob', 'cid', 'dee']);
  try {
    const { game, host, act, step, tag } = env;
    act({ op: 'teams', count: 2 });
    ['ann', 'bob', 'cid', 'dee'].forEach((n, i) => (host.teams[n] = i % 2));
    for (const [i, place] of ['compact', 'assault'].entries()) {
      game.modes.start('flag', 'yoshi', place, place === 'assault' ? { minutes: 2, defend: 'blue' } : { minutes: 4 });
      step(30_000);
      const guard = { guard: true, alive: true, score: {}, ws: { readyState: 3 } };
      game.players.set('guard 1', guard);
      game.modes.state.teams['guard 1'] = 'blue';
      for (let k = 0; k < 3; k++) tag('ann', 'bob');
      step(2000);
      game.players.delete('guard 1');
      delete game.modes.state.teams['guard 1'];
      assert.equal(host.even(), null);
      step(8 * MIN);
      assert.equal(game.modes.state.kind, 'free');
      assert.equal(host.form.rows.ann.tags, 3 * (i + 1), place);
      assert.ok(host.form.rows.dee.ms > 3.8 * MIN * (i + 1), `${place} ${host.form.rows.dee.ms}`);
      assert.ok(!host.form.rows['guard 1']);
      assert.ok(host.even(), place);
    }
  } finally {
    env.stop();
  }
});

test('a reload counts the time played, not the time since; somebody late only theirs; a game the host stops counts for nothing', () => {
  const env = setup(['ann', 'bob', 'cid', 'dee']);
  try {
    const { game, host, act, step, join, leave } = env;
    act({ op: 'teams', count: 2 });
    game.modes.start('teams', 'yoshi', 'house', { minutes: 5, goal: 100 });
    step(2 * MIN);
    leave('ann');
    step(MIN);
    join('ann');
    join('late');
    step(2 * MIN + 1000);
    near(host.form.rows.bob.ms, 5 * MIN, 1500);
    near(host.form.rows.ann.ms, 4 * MIN, 2500);
    near(host.form.rows.late.ms, 2 * MIN, 1500);
    env.at(30_000);
    step(1000);
    game.modes.start('teams', 'yoshi', 'house', { minutes: 5, goal: 100 });
    step(3 * MIN);
    act({ op: 'stop' });
    near(host.form.rows.bob.ms, 5 * MIN, 1500);
  } finally {
    env.stop();
  }
});

test('it comes back with the evening after a restart; a damaged copy gives nothing', async () => {
  const env = setup(['ann', 'bob', 'cid', 'dee', 'eva', 'fay']);
  try {
    const { host, store, meta, now } = env;
    played(env);
    const keeper = new EveningKeeper(host, store, now);
    keeper.check();
    await new Promise((r) => setImmediate(r));
    keeper.stop();
    const again = async (change = (e) => e) => {
      const row = JSON.parse(meta.get(EVENING_KEY));
      change(row.evening);
      const g = new Game({ session: () => null, store: { ...store, getMeta: async () => JSON.stringify(row) }, log: () => {}, addressOf: () => '127.0.0.1' }, [], null);
      for (const t of g.timers) clearInterval(t);
      const k = new EveningKeeper(g.host, { ...store, getMeta: async () => JSON.stringify(row) }, now);
      await k.load();
      k.stop();
      return g.host;
    };
    const b = await again();
    assert.deepEqual({ ...b.form.rows }, { ...host.form.rows });
    assert.equal(b.evenDue, true);
    const c = await again((e) => (e.form = { ann: { tags: -5, assists: 'x', ms: 1e999 }, bob: null, cid: 7 }));
    assert.deepEqual({ ...c.form.rows }, { ann: { tags: 0, assists: 0, ms: 0 } });
    const d = await again((e) => (delete e.form, delete e.evenDue)); // a row from before this
    assert.deepEqual({ ...d.form.rows }, {});
    assert.equal(d.evenDue, false);
  } finally {
    env.stop();
  }
});

test('Zombies in rooms deals those with the same points by what they did in the team games', () => {
  const people = Array.from({ length: 8 }, (_, i) => ({ name: `p${i}`, points: 4, rate: i < 2 ? 3 : 0.5 }));
  for (let i = 0; i < 40; i++) {
    const to = dealRooms(people, ['r1', 'r2']);
    assert.notEqual(to.get('p0'), to.get('p1'), 'the two good ones never together');
  }
});
