// The host's freeze ("Everyone looks up front") holds the games too, not only the players: the zombies stand still and
// bite nobody, no wave comes, the clocks of the games and of the Zombies duel stand, and a held player's page can't shoot,
// take, place, tag or help either. Let go, everything goes on where it was. A room's game asks the open world's host
// (Game.lan). The host moves about and plays on: they are never held.
// Run: node --test server/freeze.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { Game } from './game.mjs';
import { Rooms } from './rooms.mjs';

const real = Date.now;
const TICK = 50;
/** The messages a test reads; the rest (twenty snapshots a second) is not kept. */
const KEPT = /^\{"t":"(mode|travel)"/;

function setup() {
  let clock = 1_800_000_000_000;
  Date.now = () => clock;
  const auth = {
    log() {}, addressOf: () => '192.0.2.1', session: () => null, kick: async () => {},
    store: { saveZombieRun: async () => true, addStats: async () => {}, setMeta: async () => {} },
  };
  const quiet = (g) => {
    for (const x of g.timers) clearInterval(x);
    return g;
  };
  const main = quiet(new Game(auth));
  const made = [];
  const rooms = new Rooms(main, (room) => {
    const g = quiet(new Game(auth, undefined, room));
    made.push(g);
    return g;
  });
  clearInterval(rooms.duel.timer);
  const pages = new Map();
  const join = (game, name, role = 'player') => {
    const on = {};
    const ws = {
      name, got: [], readyState: 1, OPEN: 1, bufferedAmount: 0,
      send: (d) => void (KEPT.test(d) && ws.got.push(JSON.parse(d))), on: (e, f) => (on[e] = f), ping() {}, terminate() {},
      close: (code) => {
        if (ws.readyState === 3) return;
        ws.readyState = 3;
        ws.closed = code;
        on.close?.();
      },
    };
    game.join(ws, { username: name, role, key: `k-${name}` }, { headers: {}, socket: {}, url: '/ws?v=2' });
    pages.set(name, ws);
    return ws;
  };
  /** `ms` of the server's ticks, in every game and the duel (`step`: ms between two of them). */
  const run = (ms, step = TICK) => {
    for (let t = 0; t < ms; t += step) {
      clock += step;
      for (const g of [main, ...made]) if (!g.closed) g.tick();
      if (step >= 250 || t % 250 === 0) rooms.duel.tick(clock);
    }
  };
  const freeze = (on) => {
    main.host.actions = [];
    assert.deepEqual(main.host.act('admin', { op: 'freeze', on }), { ok: true });
  };
  /** A page's message, never counted as a flood. */
  const say = (g, name, m) => {
    const p = g.players.get(name);
    Object.assign(p, { window: clock, msgs: 0, states: 0, others: 0 });
    g.handle(name, p, JSON.stringify(m));
  };
  const arm = (g, ...names) => {
    for (const n of names) {
      const p = g.players.get(n);
      Object.assign(p, { alive: true, protectedUntil: 0, drop: null });
      Object.assign(p.state, { armed: true, w: 'pistol' });
    }
  };
  const room = (...names) => {
    const r = rooms.create({ username: names[0], role: 'player' }, 'house');
    assert.ok(r.room, JSON.stringify(r));
    const g = rooms.rooms.get(r.room.id).game;
    for (const n of names) join(g, n);
    say(g, names[0], { t: 'mode', kind: 'zombies' });
    assert.equal(g.modes.state.kind, 'zombies');
    arm(g, ...names);
    return g;
  };
  const stop = () => {
    Date.now = real;
    for (const g of [main, ...made]) {
      try {
        g.close();
      } catch {
        // closed already
      }
    }
  };
  return { main, rooms, pages, join, run, freeze, say, arm, room, stop, now: () => clock };
}

const scene = (fn) => () => {
  const s = setup();
  try {
    fn(s);
  } finally {
    s.stop();
  }
};
const places = (g) => [...g.modes.state.z.horde.zombies.values()].map((z) => [z.id, z.x, z.y, z.z, z.hp]);
/** The room's game brought to its first wave with zombies out. */
const wave = (s, g) => {
  for (let i = 0; i < 60 && !(g.modes.state.z.horde.zombies.size >= 2); i++) s.run(1000);
  assert.ok(g.modes.state.z.horde.zombies.size >= 2, 'zombies are out');
};

test('the break before a wave stands still while everyone is frozen, in a players\' room too, and goes on from there', scene((s) => {
  const g = s.room('eva', 'fay');
  const h = g.modes.state.z.horde;
  s.run(1000);
  const left = h.until - s.now();
  assert.ok(left > 2000, 'a break to wait out');
  s.freeze(true);
  s.run(left + 60_000, 250);
  assert.equal(h.wave, 0, 'no wave came during the freeze');
  assert.equal(h.phase, 'break');
  assert.ok(Math.abs(h.until - s.now() - left) <= TICK, `the clock stands at ${left} ms (${h.until - s.now()})`);
  assert.ok(Math.abs(g.modes.view(s.now()).ms - left) <= TICK, 'and the pages are told so');
  const told = s.pages.get('eva').got.filter((m) => m.t === 'mode').at(-1);
  assert.ok(Math.abs(told.mode.ms - left) <= 1100, 'the bar on a page is kept at it');
  s.freeze(false);
  s.run(left - 500);
  assert.equal(h.wave, 0, 'the rest of the break is still waited out');
  s.run(1000);
  assert.equal(h.wave, 1);
}));

test('zombies stand still and bite nobody during the freeze; let go they come on', scene((s) => {
  const g = s.room('eva', 'fay');
  wave(s, g);
  const z = [...g.modes.state.z.horde.zombies.values()].find((q) => q.act === 'walk');
  const eva = g.players.get('eva');
  // One right in front of a player: it would bite within a second.
  Object.assign(eva.state, { x: z.x + 0.6, y: z.y, z: z.z });
  Object.assign(g.players.get('fay').state, { x: z.x + 0.6, y: z.y, z: z.z + 0.3 });
  eva.hp = 100;
  s.freeze(true);
  const before = places(g);
  s.run(20_000);
  assert.deepEqual(places(g), before, 'not a step, and no other one came out');
  assert.equal(eva.hp, 100, 'nobody is bitten');
  assert.ok([...g.modes.state.z.horde.zombies.values()].every((q) => q.speed === 0), 'and the pages see them stand');
  s.freeze(false);
  s.run(3000);
  assert.ok(eva.hp < 100 || g.players.get('fay').hp < 100, 'let go: they bite again');
}));

test('a stone in the air when everyone is frozen hits nobody afterwards', scene((s) => {
  const g = s.room('eva');
  wave(s, g);
  const h = g.modes.state.z.horde;
  h.stones.set(1, { n: 1, z: 1, name: 'eva', at: s.now(), x: 0, y: 1, z: 0, vx: 0, vy: 0, vz: 0, end: 5, t: 0, m: 0, glass: -1, damage: 10 });
  s.freeze(true);
  s.run(1000);
  assert.equal(h.stones.size, 0);
}));

test('a revive waits: the helper has to stay for the rest of it after the freeze', scene((s) => {
  const g = s.room('eva', 'fay');
  wave(s, g);
  const z = g.modes.state.z;
  const fay = g.players.get('fay');
  Object.assign(fay.state, { ...g.players.get('eva').state });
  g.npcDamage('fay', fay, 1000, s.now(), 'a zombie');
  assert.ok(z.down.has('fay'));
  g.players.get('eva').protectedUntil = 0;
  s.say(g, 'eva', { t: 'revive', name: 'fay', on: true });
  assert.ok(z.helping.has('eva'));
  const since = z.helping.get('eva').since;
  s.freeze(true);
  s.run(10_000);
  assert.ok(z.down.has('fay'), 'not up by standing frozen beside them');
  assert.ok(z.helping.get('eva').since >= since + 9900);
  // Letting go is heard while frozen; helping is not begun.
  s.say(g, 'eva', { t: 'revive', name: 'fay', on: false });
  assert.equal(z.helping.size, 0, 'let go');
  s.run(500);
  s.say(g, 'eva', { t: 'revive', name: 'fay', on: true });
  assert.equal(z.helping.size, 0, 'held: no help begun');
}));

test('a held player\'s page takes, places, hits and buys nothing; the host, who is never held, does', scene((s) => {
  const g = s.room('eva', 'fay');
  s.join(g, 'admin', 'admin');
  s.arm(g, 'admin');
  wave(s, g);
  const z = g.modes.state.z;
  const seen = [];
  for (const k of ['hit', 'take', 'buy', 'place', 'stakes', 'turret']) z[k] = (name) => seen.push(`${name} ${k}`);
  const all = (n) => {
    for (const t of ['zhit', 'zitem', 'zbuy', 'claymore', 'stakes', 'turret']) s.say(g, n, { t });
  };
  all('eva');
  assert.equal(seen.length, 6, 'free: each reaches its check');
  s.freeze(true);
  seen.length = 0;
  all('eva');
  assert.deepEqual(seen, [], 'held: none does');
  all('admin');
  assert.equal(seen.length, 6, 'the host is not held');
}));

test('in the open world a held player takes no weapon, knocks no cat or clown over, tags nobody, and goes on no trip', scene((s) => {
  const g = s.main;
  for (const n of ['ann', 'bob']) s.join(g, n);
  s.join(g, 'admin', 'admin');
  const seen = [];
  g.modes.tag = (n) => seen.push(`${n} tag`);
  g.modes.coin = (n) => seen.push(`${n} coin`);
  g.catInReach = (p) => (seen.push('cat'), false);
  s.arm(g, 'ann');
  const ann = g.players.get('ann');
  ann.stirred = true;
  const say = () => {
    ann.nextCat = 0;
    s.say(g, 'ann', { t: 'tag', target: 'bob' });
    s.say(g, 'ann', { t: 'coin', i: 0 });
    s.say(g, 'ann', { t: 'cat', i: 0, w: 'pistol' });
  };
  s.freeze(true);
  say();
  assert.deepEqual(seen, []);
  const at = { ...ann.state };
  s.say(g, 'ann', { t: 'travel', to: 'church', via: 'chat' });
  s.say(g, 'ann', { t: 'chute' });
  assert.deepEqual([ann.state.x, ann.state.y, ann.state.z], [at.x, at.y, at.z], 'neither /location nor /parachute from the chat');
  assert.equal(s.pages.get('ann').got.filter((m) => m.t === 'travel' && m.ok === false).length, 1, 'their page is told no');
  s.freeze(false);
  say();
  assert.ok(seen.includes('ann tag') && seen.includes('ann coin') && seen.includes('cat'));
  s.run(1000);
  s.say(g, 'ann', { t: 'travel', to: 'church', via: 'chat' });
  assert.notEqual(ann.state.x, at.x, 'let go: the trip is made');
}));

for (const [kind, phase] of [['hide', 'hiding'], ['tag', 'playing'], ['treasure', 'playing'], ['teams', 'playing'], ['flag', 'playing']]) {
  test(`${kind}: the clock stands during the freeze and goes on after it`, scene((s) => {
    const g = s.main;
    for (const n of ['ann', 'bob', 'cid', 'dee']) s.join(g, n);
    s.join(g, 'admin', 'admin');
    s.say(g, 'admin', { t: 'mode', kind });
    const st = g.modes.state;
    assert.equal(st.kind, kind);
    s.run(1000);
    assert.equal(st.phase, phase);
    const left = st.until - s.now();
    const times = { ...st.times };
    s.freeze(true);
    s.run(left + 30_000, 500);
    assert.ok(g.modes.state === st, 'the same game is on');
    assert.equal(st.phase, phase, 'nothing began or ended');
    assert.ok(Math.abs(st.until - s.now() - left) <= TICK);
    assert.deepEqual({ ...st.times }, times, 'nobody is it for longer');
    s.freeze(false);
    s.run(1000);
    assert.ok(Math.abs(st.until - s.now() - (left - 1000)) <= 2 * TICK, 'it runs again');
  }));
}

test('Steal the flag: a flag on the ground waits for its way home too', scene((s) => {
  const g = s.main;
  for (const n of ['ann', 'bob', 'cid', 'dee']) s.join(g, n);
  s.join(g, 'admin', 'admin');
  s.say(g, 'admin', { t: 'mode', kind: 'flag' });
  const f = g.modes.state.f;
  Object.assign(f.flags.blue, { at: 'ground', since: s.now(), out: s.now(), by: null });
  f.flags.blue.x += 30;
  s.freeze(true);
  s.run(60_000, 250);
  assert.equal(f.flags.blue.at, 'ground');
  assert.ok(s.now() - f.flags.blue.since <= 500, 'its time on the ground stood');
}));

test('the Zombies duel\'s clock and both its rooms stand', scene((s) => {
  const h = s.main.host;
  for (const n of ['ann', 'bob', 'cid', 'dee']) s.join(s.main, n);
  s.join(s.main, 'admin', 'admin');
  h.teamCount = 2;
  Object.assign(h.teams, { ann: 0, bob: 0, cid: 1, dee: 1 });
  assert.deepEqual(s.rooms.duel.start({ duel: 'warmup', minutes: 10 }, 'admin'), { ok: true });
  for (const n of ['ann', 'bob', 'cid', 'dee']) s.join(s.rooms.duel.route({ username: n, role: 'player', key: `k-${n}` }), n);
  const st = s.rooms.duel.state;
  const [blue, red] = s.rooms.duel.games();
  s.run(1000);
  const left = st.until - s.now();
  s.freeze(true);
  s.run(11 * 60_000, 1000);
  assert.equal(st.phase, 'playing', 'not over by the clock');
  assert.ok(Math.abs(st.until - s.now() - left) <= 1000, 'the duel\'s clock stood');
  assert.equal(blue.modes.state.z.horde.wave, 0);
  assert.ok(Math.abs(blue.modes.state.z.horde.until - red.modes.state.z.horde.until) <= TICK, 'both rooms still begin together');
}));

test('the strongmen leave a frozen player alone, and a rock in the air is gone', scene((s) => {
  const g = s.main;
  s.join(g, 'ann');
  s.join(g, 'admin', 'admin');
  s.arm(g, 'ann');
  const ann = g.players.get('ann');
  Object.assign(ann.state, { x: 150, z: 150 });
  g.clowns.set(1, g.character(1, 151, 0, 150, 'strongman'));
  s.freeze(true);
  g.rocks.push({ id: 1, to: { ...ann.state }, at: s.now() + 500, home: null });
  ann.hp = 100;
  s.run(1000);
  assert.equal(ann.hp, 100, 'the rock lands on nobody');
  s.run(15_000);
  assert.deepEqual([ann.hp, ann.score.deaths], [100, 0], 'nor does the strongman beside them hurt them');
  assert.equal(g.rocks.length, 0);
}));
