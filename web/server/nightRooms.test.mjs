// Zombies in rooms (server/nightRooms.mjs, server/duel.mjs kind 'rooms'): how many rooms and who goes where, everyone
// moved in by the host alone, a caught room going on two waves back, somebody late in the smallest room, the clock, the
// winner and the evening's points, and never more rooms than the server allows. Run: node --test server/nightRooms.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { Game } from './game.mjs';
import { MAX_ROOMS, Rooms } from './rooms.mjs';
import { headStart, RESULT_MS } from './duel.mjs';
import { againAt, BACK_WAVES, dealRooms, LATE_WAVE, ROOM_FULL, ROOM_SIDES, ROOMS_MINUTES, roomsFor, sizesOf } from './nightRooms.mjs';
import { dice } from './duel.mjs';

const real = Date.now;

function setup() {
  let clock = 1_800_000_000_000;
  Date.now = () => clock;
  const auth = {
    logged: [], sessions: new Map(),
    log(event, _req, extra) { this.logged.push({ event, ...extra }); },
    addressOf: () => '192.0.2.1', session: () => null,
    store: { saveZombieRun: async () => true, addStats: async () => {}, setMeta: async () => {} },
  };
  const quiet = (g) => {
    for (const t of g.timers) clearInterval(t);
    return g;
  };
  const main = quiet(new Game(auth));
  const made = [];
  const rooms = new Rooms(main, (room) => {
    const g = quiet(new Game(auth, undefined, room));
    g.zombieRun = () => {};
    made.push(g);
    return g;
  });
  clearInterval(rooms.duel.timer);
  const sockets = new Map();
  const join = (game, name, role = 'player', more = {}) => {
    const on = {};
    const ws = { name, got: [], closed: null, readyState: 1, OPEN: 1, send: (d) => ws.got.push(JSON.parse(d)), on: (e, f) => (on[e] = f), close: (code) => { ws.closed ??= code; ws.readyState = 3; } };
    game.join(ws, { username: name, role, key: `k-${name}`, ...more }, { headers: {}, socket: {}, url: '/ws?v=2' });
    sockets.set(name, () => on.close?.());
    const p = game.players.get(name);
    p.state.armed = true; // fights
    return p;
  };
  const leave = (name) => sockets.get(name)?.();
  /** `names` (and the host, when `admin`) in the open world, then the rooms begin and everyone moved goes where the server sends them. */
  const begin = (names, e = {}, admin = false) => {
    for (const n of names) join(main, n);
    if (admin) join(main, 'yoshi', 'admin');
    assert.deepEqual(rooms.duel.start({ kind: 'rooms', place: 'sparrenhof', rooms: null, minutes: null, ...e }, 'yoshi'), { ok: true });
    for (const [n, p] of [...main.players]) {
      if (p.ws.closed === null) continue;
      assert.equal(p.ws.closed, 4006, `${n} is moved out of the open world`);
      leave(n);
      join(rooms.duel.route({ username: n, role: p.role, key: `k-${n}` }), n, p.role);
    }
    return rooms.duel.state;
  };
  const tick = (ms = 250) => {
    clock += ms;
    rooms.duel.tick(clock);
  };
  const stop = () => {
    Date.now = real;
    for (const g of [main, ...made]) g.close();
  };
  return { auth, main, rooms, made, join, leave, begin, tick, stop, now: () => clock, set: (t) => (clock = t) };
}

const people = (n) => Array.from({ length: n }, (_, i) => `p${String(i + 1).padStart(2, '0')}`);
/** Everyone who fights in room `s` down, as zombies would leave them. */
const wipe = (env, s) => {
  for (const [n, p] of s.game.players) if (p.alive) s.game.npcDamage(n, p, p.hp, env.now(), 'a zombie');
  s.z.tick(env.now(), 50);
};
/** Room `s` at wave `wave` with `beaten` zombies beaten (by its first player). */
const at = (s, wave, beaten = 0) => {
  s.z.horde.wave = wave;
  s.z.horde.phase = 'wave';
  s.z.horde.toSpawn = 50;
  s.z.horde.beaten = { [[...s.game.players.keys()][0]]: beaten };
};
const said = (g, code) => [...g.players.values()].map((p) => p.ws.got.filter((m) => m.t === 'system' && m.code === code).at(-1)).filter(Boolean);
const settle = () => new Promise((r) => setImmediate(() => setImmediate(r)));

test('rooms: as few as hold everyone with at most eight in each, two at least, four at most, none for two people', () => {
  assert.equal(ROOM_SIDES.length, MAX_ROOMS, 'never more than the server allows');
  assert.deepEqual([4, 8, 16, 17, 24, 25, 30, 32].map((n) => roomsFor(n)), [2, 2, 2, 3, 3, 4, 4, 4]);
  assert.deepEqual([0, 1, 2, 3].map((n) => roomsFor(n)), [0, 0, 0, 0], 'too few people');
  assert.equal(roomsFor(30, 2), 4, 'two rooms of fifteen are refused: four');
  assert.equal(roomsFor(12, 4), 4);
  assert.equal(roomsFor(5, 4), 2, 'nobody alone in a room');
  assert.equal(roomsFor(40), 4, 'past 32 people the rooms take a ninth and a tenth: nobody is left out');
  for (let n = 4; n <= 32; n++) for (const asked of [null, 2, 3, 4]) {
    const sizes = sizesOf(n, roomsFor(n, asked));
    assert.equal(sizes.reduce((a, b) => a + b, 0), n);
    assert.ok(Math.max(...sizes) <= ROOM_FULL && Math.min(...sizes) >= 2, `${n} people, asked ${asked}: ${sizes}`);
  }
});

test('the deal: everyone once, rooms within one of each other, the points spread, at random without points', () => {
  const list = people(30).map((name, i) => ({ name, points: 30 - i }));
  const sides = ROOM_SIDES;
  const deal = dealRooms(list, sides, dice(7));
  assert.equal(deal.size, 30);
  const sum = Object.fromEntries(sides.map((s) => [s, 0])), size = { ...sum };
  for (const p of list) (sum[deal.get(p.name)] += p.points), size[deal.get(p.name)]++;
  assert.ok(Math.max(...Object.values(size)) - Math.min(...Object.values(size)) <= 1, JSON.stringify(size));
  // 465 points over 30 people: 15.5 each. A room with one person more has their points more.
  for (const s of sides) assert.ok(Math.abs(sum[s] - size[s] * 15.5) <= 16, `${s}: ${sum[s]} points for ${size[s]}`);
  // The four best are in four rooms, and the best is not always in the first.
  assert.equal(new Set(['p01', 'p02', 'p03', 'p04'].map((n) => deal.get(n))).size, 4);
  const first = new Set(), mates = new Set();
  for (let seed = 1; seed < 40; seed++) {
    const d = dealRooms(list.map((p) => ({ ...p, points: 0 })), sides, dice(seed));
    first.add(d.get('p01'));
    mates.add([...d].filter(([, s]) => s === d.get('p01')).map(([n]) => n).sort().join());
  }
  assert.equal(first.size, 4);
  assert.ok(mates.size > 30, 'level: another group nearly every time');
});

test('everyone is moved into a room, the host too, unless they said not; each is told which room and with whom', async () => {
  const env = setup();
  try {
    const st = env.begin(people(17), {}, true);
    assert.deepEqual(st.order, ['r1', 'r2', 'r3']);
    assert.equal(st.minutes, ROOMS_MINUTES);
    assert.equal(st.arena.id, 'sparrenhof');
    assert.deepEqual(st.order.map((t) => st.sides[t].game.players.size), [6, 6, 6]);
    assert.ok(st.order.some((t) => st.sides[t].game.players.has('yoshi')));
    assert.equal(env.main.players.size, 0);
    assert.equal(new Set(st.order.map((t) => st.sides[t].z.horde.until)).size, 1, 'the first waves come together');
    await settle();
    for (const t of st.order) {
      const g = st.sides[t].game;
      for (const [n, p] of g.players) {
        const line = p.ws.got.find((m) => m.code === 'roomsYours');
        assert.equal(line.args.r, ROOM_SIDES.indexOf(t) + 1);
        assert.equal(line.args.list, [...g.players.keys()].filter((x) => x !== n).sort().join(', '));
      }
    }
    // Between two players of a room nobody is an enemy, and a page starts, stops or chooses nothing.
    const g = st.sides.r1.game;
    const [a, b] = [...g.players.keys()];
    assert.ok(g.modes.friends(a, b));
    g.receive(a, g.players.get(a), JSON.stringify({ t: 'mode', kind: 'free' }));
    assert.equal(g.modes.state.kind, 'zombies');
  } finally {
    env.stop();
  }
  const two = setup();
  try {
    const st = two.begin(people(6), { host: false, rooms: 3 }, true);
    assert.deepEqual(st.order.map((t) => st.sides[t].game.players.size), [2, 2, 2]);
    assert.ok(two.main.players.has('yoshi'), 'the host stays in the village');
    assert.equal(two.rooms.duel.route({ username: 'yoshi', role: 'admin', key: 'k' }), null, 'and comes back there after a reload');
  } finally {
    two.stop();
  }
});

test('mixed by the evening\'s points: the four with the most are in four rooms', () => {
  for (let k = 0; k < 6; k++) {
    const env = setup();
    try {
      const names = people(28);
      for (const [i, n] of names.entries()) env.main.host.scores[n] = { points: i < 4 ? 20 - i : 3, wins: 0, played: 3 };
      const st = env.begin(names);
      assert.equal(new Set(names.slice(0, 4).map((n) => st.members.get(n))).size, 4);
    } finally {
      env.stop();
    }
  }
});

test('a room that is caught goes on at once two waves back with a rifle and coins; its best wave and all it beat count', () => {
  const env = setup();
  try {
    const st = env.begin(people(8));
    const s = st.sides.r1;
    env.set(st.sides.r1.z.horde.until + 10);
    at(s, 9, 40);
    wipe(env, s);
    assert.equal(st.phase, 'playing', 'the others play on');
    assert.equal(s.runs, 2);
    assert.equal(s.z.horde.first, 9 - BACK_WAVES);
    assert.equal(s.z.horde.phase, 'break');
    assert.ok(s.z.horde.until - env.now() <= 25_000, 'nobody waits longer than a break');
    const coins = headStart(7, 4);
    assert.ok(coins > 0);
    for (const [n, p] of s.game.players) {
      assert.ok(p.alive && p.hp === 100, `${n} is up`);
      assert.deepEqual([...p.weapons].sort(), ['pistol', 'rifle']);
      assert.equal(s.z.stall.of(n), coins);
    }
    assert.deepEqual(said(s.game, 'roomsAgain')[0].args, { n: 9, w: 7, k: coins });
    assert.equal(said(st.sides.r2.game, 'roomsAgain').length, 0, 'told to their own room');
    // The line: the wave behind it now, the best, and every zombie beaten.
    const row = () => env.rooms.duel.view().sides[0];
    assert.deepEqual([row().wave, row().best, row().beaten], [6, 9, 40]);
    at(s, 8, 12);
    assert.deepEqual([row().wave, row().best, row().beaten], [8, 9, 52]);
    assert.deepEqual(env.rooms.duel.markFor(s), { wave: 9, beaten: 52 });
    // A room of beginners caught early: wave 1 again, with the rifle.
    at(st.sides.r2, 2, 3);
    wipe(env, st.sides.r2);
    assert.equal(st.sides.r2.z.horde.first, 1);
    assert.ok([...st.sides.r2.game.players.values()].every((p) => p.weapons.has('rifle')));
    assert.equal(againAt(1), 1);
  } finally {
    env.stop();
  }
});

test('somebody late comes into the smallest room, the one furthest behind when level; the same room after a reload', () => {
  const env = setup();
  try {
    const st = env.begin(people(10));
    env.set(st.sides.r1.z.horde.until + 10);
    at(st.sides.r1, 6, 30);
    at(st.sides.r2, 5, 30);
    const late = (n, role = 'guest', more = {}) => {
      const g = env.rooms.duel.route({ username: n, role, key: `k-${n}` });
      return { g, side: g?.room.duel ?? null, p: g ? env.join(g, n, role, more) : null };
    };
    const a = late('laat1', 'guest', { device: 'browser-a' });
    assert.equal(a.side, 'r2', 'level at five: the room behind');
    assert.ok(a.p.weapons.has('rifle'), 'with a rifle');
    assert.equal(st.sides.r2.z.stall.of('laat1'), headStart(5, 6));
    assert.equal(late('laat2').side, 'r1', 'now the smaller one');
    // Three at once, their pages not there yet: they count for the room they were sent to.
    const sent = ['x1', 'x2', 'x3', 'x4'].map((n) => env.rooms.duel.route({ username: n, role: 'guest', key: n }).room.duel);
    assert.equal(sent.filter((t) => t === 'r1').length, 2);
    // Gone and back: the same room, the rifle, and no coins again; nor under another name in the same browser.
    st.sides.r2.z.stall.forget('laat1');
    env.leave('laat1');
    const again = late('laat1', 'guest', { device: 'browser-a' });
    assert.equal(again.side, 'r2');
    assert.ok(again.p.weapons.has('rifle'));
    assert.equal(st.sides.r2.z.stall.of('laat1'), 0);
    env.leave('laat1');
    for (const t of ['r1', 'r2']) at(st.sides[t], 7, 1);
    const other = late('nieuw', 'guest', { device: 'browser-a' });
    if (other.side === 'r2') assert.equal(st.sides.r2.z.stall.of('nieuw'), 0, 'the same browser under a new name: no coins');
    // While the waves are low a latecomer starts as everyone did.
    for (const t of ['r1', 'r2']) at(st.sides[t], LATE_WAVE - 1, 1);
    const early = late('vroeg');
    assert.deepEqual([...early.p.weapons], ['pistol']);
  } finally {
    env.stop();
  }
});

test('the clock ends it: the highest wave wins, then the most zombies; points as the duel gives them; everyone back', () => {
  const env = setup();
  try {
    const names = people(12);
    const st = env.begin(names, { minutes: 5, rooms: 3 });
    env.set(st.sides.r1.z.horde.until + 10);
    at(st.sides.r1, 6, 30);
    at(st.sides.r2, 7, 20);
    at(st.sides.r3, 7, 33);
    env.set(st.until - 59_000);
    env.tick(0);
    assert.equal(said(st.sides.r1.game, 'roomsMinute').length, 4, 'one minute left, said once');
    env.tick();
    assert.equal(st.sides.r1.game.players.values().next().value.ws.got.filter((m) => m.code === 'roomsMinute').length, 1);
    env.set(st.until);
    env.tick(0);
    assert.equal(st.phase, 'done');
    assert.equal(st.winner, 'r3');
    assert.deepEqual(said(st.sides.r1.game, 'roomsWon')[0].args, { r: 3, a: 7, k: 33 });
    const points = env.main.host.scores;
    for (const n of names) assert.equal(points[n].points, 1 + 2 + (st.members.get(n) === 'r3' ? 3 : 0), n);
    assert.equal(env.main.host.history.at(-1).kind, 'rooms');
    assert.equal(env.main.host.history.at(-1).winners.length, 4);
    assert.equal(env.rooms.duel.route({ username: 'nieuw', role: 'guest', key: 'n' }), null, 'nobody new into a room that closes');
    env.tick(RESULT_MS);
    assert.equal(env.rooms.duel.on, false);
    assert.equal(env.rooms.games().length, 1);
  } finally {
    env.stop();
  }
});

test('level at the top: those rooms win together; every room level: nobody does', () => {
  const env = setup();
  try {
    const st = env.begin(people(12), { rooms: 3 });
    at(st.sides.r1, 7, 20);
    at(st.sides.r2, 7, 20);
    at(st.sides.r3, 5, 90);
    env.rooms.duel.stop('yoshi');
    assert.equal(st.winner, 'draw');
    assert.deepEqual(said(st.sides.r3.game, 'roomsShare')[0].args, { list: '1, 2', a: 7, k: 20 });
    assert.equal(env.main.host.history.at(-1).winners.length, 8);
  } finally {
    env.stop();
  }
  const two = setup();
  try {
    const st = two.begin(people(8));
    two.rooms.duel.stop('yoshi');
    assert.equal(st.winner, 'draw');
    assert.equal(two.main.host.history.at(-1).winners.length, 0);
    assert.ok(Object.values(two.main.host.scores).every((s) => s.points === 1), 'a point for playing');
  } finally {
    two.stop();
  }
});

test('only through the host: four people at least, one game at a time, and what a host page may ask is checked', () => {
  const env = setup();
  try {
    const h = env.main.host;
    const e = (x) => h.entry({ kind: 'rooms', ...x });
    assert.deepEqual(e({}), { kind: 'rooms', place: 'sparrenhof', rooms: null, minutes: null, goal: null, look: null });
    assert.deepEqual(e({ place: 'molenhoek', rooms: 3, minutes: 15, look: 'paint', host: false }), { kind: 'rooms', place: 'molenhoek', rooms: 3, minutes: 15, goal: null, look: 'paint', host: false });
    for (const bad of [{ rooms: 1 }, { rooms: 5 }, { rooms: 2.5 }, { rooms: '3' }, { rooms: [2] }, { minutes: 0 }, { minutes: 31 }, { minutes: 'x' }, { place: 'nowhere' }, { place: 'constructor' }, { place: 7 }, { host: 'no' }, { host: 1 }, { look: 'gore' }]) assert.equal(e(bad), null, JSON.stringify(bad));
    assert.deepEqual(h.entry(JSON.parse(JSON.stringify(e({ rooms: 2, host: false })))), e({ rooms: 2, host: false }), 'kept over a restart as it was (server/hostKeep.mjs)');
    for (const n of people(3)) env.join(env.main, n);
    assert.equal(h.act('yoshi', { op: 'start', kind: 'rooms' }).code, 'roomsFew');
    assert.equal(h.countdown, null);
    env.join(env.main, 'p04');
    assert.deepEqual(h.act('yoshi', { op: 'start', kind: 'rooms' }), { ok: true });
    assert.equal(h.countdown.kind, 'rooms');
    h.callOff();
    assert.deepEqual(env.rooms.duel.start(h.entry({ kind: 'rooms' }), 'yoshi'), { ok: true });
    assert.equal(h.act('yoshi', { op: 'start', kind: 'rooms' }).code, 'roomsOn');
    assert.equal(h.act('yoshi', { op: 'start', kind: 'duel', duel: 'warmup' }).code, 'duelOn');
  } finally {
    env.stop();
  }
});

test("never more rooms than the server allows: the players' own close first and none opens beside them", () => {
  const env = setup();
  try {
    const h = env.main.host;
    for (const n of people(MAX_ROOMS)) env.rooms.create({ username: n, role: 'player' }, 'church');
    assert.equal(env.rooms.list().rooms.length, MAX_ROOMS);
    assert.equal(env.rooms.create({ username: 'zoe', role: 'player' }, 'church').code, 'roomsFull');
    h.gather('yoshi', false); // what the countdown does three seconds before the start
    assert.equal(env.rooms.list().rooms.length, 0);
    env.begin(people(32));
    assert.equal(env.rooms.games().length, 1 + MAX_ROOMS);
    assert.equal(env.rooms.create({ username: 'zoe', role: 'player' }, 'church').code, 'hostPlaying');
    assert.equal(env.rooms.list().rooms.length, 0, 'not in the list');
    // A thirty-third: into a room, not left out.
    assert.ok(env.rooms.duel.route({ username: 'zoe', role: 'player', key: 'z' }));
    // The next game of the host: the rooms end and close.
    h.gather('yoshi', false);
    assert.equal(env.rooms.games().length, 1);
    assert.equal(env.rooms.duel.on, false);
  } finally {
    env.stop();
  }
});

test('behind locked doors nobody new takes a place; the host may still move people between tonight\'s teams', () => {
  const env = setup();
  try {
    const h = env.main.host;
    const st = env.begin(people(9));
    assert.deepEqual(h.act('yoshi', { op: 'lock', on: true }), { ok: true });
    const stranger = { username: 'vreemd', role: 'guest', key: 'v', since: env.now() };
    assert.equal(env.rooms.duel.route(stranger), null);
    assert.equal(st.members.has('vreemd'), false);
    const known = { username: 'p01', role: 'player', key: 'k-p01' };
    assert.equal(env.rooms.duel.route(known), st.sides[st.members.get('p01')].game);
    h.act('yoshi', { op: 'lock', on: false });
    h.teamCount = 2;
    env.set(env.now() + 1100);
    assert.deepEqual(h.act('yoshi', { op: 'move', name: 'p01', team: 1 }), { ok: true });
    assert.equal(h.teams.p01, 1);
    assert.equal(st.members.get('p01'), known && env.rooms.duel.sideOf('p01'), 'and stays in their room');
  } finally {
    env.stop();
  }
});

test('the host puts someone in another room: out of theirs and into it, points once; nothing else is taken', () => {
  const env = setup();
  try {
    const h = env.main.host;
    assert.equal(h.act('yoshi', { op: 'room', name: 'p01', side: 'r1' }).code, 'roomsOff');
    const st = env.begin(people(12), { rooms: 3 });
    const from = st.members.get('p01'), to = st.order.find((t) => t !== from);
    for (const side of ['r4', 'blue', '__proto__', 2, null, ['r1'], undefined]) assert.equal(h.act('yoshi', { op: 'room', name: 'p01', side }).code, 'badValue', String(side));
    env.set(env.now() + 1100); // the host's ten a second (server/host.mjs act)
    assert.equal(h.act('yoshi', { op: 'room', name: 'nobody', side: 'r1' }).code, 'notHere');
    assert.deepEqual(h.act('yoshi', { op: 'room', name: 'p01', side: from }), { ok: true });
    assert.equal(st.sides[from].game.players.get('p01').ws.closed, null, 'there already: nothing happens');
    assert.deepEqual(h.act('yoshi', { op: 'room', name: 'p01', side: to }), { ok: true });
    assert.equal(st.sides[from].game.players.get('p01').ws.closed, 4006);
    env.leave('p01');
    const g = env.rooms.duel.route({ username: 'p01', role: 'player', key: 'k-p01' });
    assert.equal(g, st.sides[to].game);
    env.join(g, 'p01');
    env.tick();
    assert.deepEqual([st.sides[from].game.players.size, st.sides[to].game.players.size], [3, 5]);
    // From the open world: the host left out of it, or somebody brought to the host.
    env.join(env.main, 'yoshi', 'admin');
    env.main.players.get('yoshi').state ??= { x: 0, y: 0, z: 0 };
    at(st.sides[to], 5, 10);
    env.rooms.duel.stop('yoshi');
    const s = h.scores.p01;
    assert.deepEqual([s.played, s.wins, s.points], [1, 1, 1 + 3 + 1], 'counted once, with the room they ended in');
  } finally {
    env.stop();
  }
});

test('the host page is told how many it would deal, with and without the host', () => {
  const env = setup();
  try {
    for (const n of people(18)) env.join(env.main, n);
    env.join(env.main, 'yoshi', 'admin');
    const { deal } = env.main.host.view();
    assert.equal(deal.host, true);
    assert.deepEqual(deal.all, { n: 19, sizes: [[7, 6, 6], [7, 6, 6], [7, 6, 6], [5, 5, 5, 4]] });
    assert.deepEqual(deal.rest, { n: 18, sizes: [[6, 6, 6], [6, 6, 6], [6, 6, 6], [5, 5, 4, 4]] });
  } finally {
    env.stop();
  }
});
