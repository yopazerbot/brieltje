// Part 2 of a game night, for sixteen and older (server/part2.mjs): off when the server starts, set by the host page alone,
// in the host's own games alone, and gone with the first child-friendly game. Run: node --test server/part2.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import { Game } from './game.mjs';
import { Rooms } from './rooms.mjs';
import { eveningOf, restore } from './hostKeep.mjs';
import { calmed, Part2, shown, TICKS } from './part2.mjs';

const ALL = Object.fromEntries(TICKS.map((t) => [t, true]));

/** The switch on and every tick with it. */
function full() {
  const p = new Part2();
  assert.deepEqual(p.set({ on: true }), { ok: true });
  for (const tick of TICKS) assert.deepEqual(p.set({ tick, value: true }), { ok: true });
  return p;
}

test('off at the start, every tick too; only true and false and the five names are taken', () => {
  const p = new Part2();
  assert.deepEqual(p.view(), { on: false, horror: false, hardcore: false, awards: false, beach: false, blood: false });
  assert.equal(p.forGame('zombies', false), null, 'nothing for any game');
  assert.equal(p.set({ tick: 'blood', value: true }).code, 'part2Off', 'no tick while the switch is off');
  for (const bad of [undefined, null, {}, { on: 1 }, { on: 'true' }, { on: null }, { on: true, tick: 'blood', value: true }, { tick: 'gore', value: true }, { value: true }]) assert.equal(p.set(bad).code, 'badValue', JSON.stringify(bad));
  assert.equal(p.on, false);
  p.set({ on: true });
  assert.deepEqual(p.view(), { on: true, horror: false, hardcore: false, awards: false, beach: false, blood: false }, 'on: nothing by itself');
  for (const tick of ['__proto__', 'constructor', 'toString', 'on', '', 7, ['blood']]) assert.equal(p.set({ tick, value: true }).code, 'badValue', String(tick));
  for (const value of [1, 'true', null, undefined, {}]) assert.equal(p.set({ tick: 'blood', value }).code, 'badValue', String(value));
  assert.deepEqual(p.view(), { on: true, horror: false, hardcore: false, awards: false, beach: false, blood: false }, 'nothing got in');
  assert.equal({}.value, undefined);
});

test('switched off and on again: every tick is off again', () => {
  const p = full();
  assert.deepEqual(p.view(), { on: true, ...ALL });
  p.set({ on: true });
  assert.equal(p.ticks.blood, true, 'on while on changes nothing');
  p.set({ on: false });
  p.set({ on: true });
  assert.deepEqual(p.view(), { on: true, horror: false, hardcore: false, awards: false, beach: false, blood: false });
});

test('a tick counts in its own games only, and a child-friendly game ends Part 2', () => {
  const p = full();
  for (const kind of ['zombies', 'duel', 'rooms']) assert.deepEqual(p.forGame(kind, false), { horror: true, awards: true, beach: true, blood: true }, kind);
  for (const kind of ['teams', 'flag', 'assault']) assert.deepEqual(p.forGame(kind, false), { hardcore: true, awards: true, blood: true }, kind);
  for (const kind of ['hide', 'tag', 'treasure', 'free', 'constructor']) assert.equal(p.forGame(kind, false), null, kind);
  assert.equal(p.forGame('zombies', true), null, 'paint: none of it');
  assert.equal(p.on, false, 'and the switch is off from then on');
  assert.equal(p.forGame('zombies', false), null);
});

test('what the pages are told, and what is left of a game when the host switches Part 2 off', () => {
  assert.deepEqual(shown(null), {});
  assert.deepEqual(shown({ hardcore: true, awards: true, blood: true }), { hardcore: true, blood: true }, 'the awards come with the result');
  assert.deepEqual(shown({ blood: 1, horror: 'yes' }), {}, 'only a real true');
  assert.deepEqual(calmed({ horror: true, hardcore: true, awards: true, beach: true, blood: true }), { hardcore: true, awards: true });
  assert.equal(calmed({ horror: true, blood: true }), null);
  assert.equal(calmed(null), null);
});

function setup(t, { rooms = false } = {}) {
  let clock = 1_800_000_000_000;
  Date.now = () => clock;
  const store = { addStats: async () => {}, setMeta: async () => {}, getMeta: async () => null, addCar: async () => 1, deleteCar: async () => {}, saveZombieRun: async () => true };
  const auth = { session: () => null, store, log: () => {}, addressOf: () => '192.0.2.1' };
  const quiet = (g) => {
    for (const x of g.timers) clearInterval(x);
    g.zombieRun = () => {};
    return g;
  };
  const game = quiet(new Game(auth, [], null));
  const hub = rooms ? new Rooms(game, (room) => quiet(new Game(auth, undefined, room))) : null;
  if (hub) clearInterval(hub.duel.timer);
  const join = (name, role = 'player') => {
    const ws = { name, readyState: 1, OPEN: 1, send() {}, on: () => {}, close: () => {} };
    game.join(ws, { username: name, role, key: `k-${name}` }, { headers: {}, socket: {} });
    game.players.get(name).state.armed = true;
    return game.players.get(name);
  };
  for (const n of ['ann', 'bob', 'cid', 'dee']) join(n);
  join('admin', 'admin');
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const host = game.host;
  const act = (b) => {
    host.actions = [];
    return host.act('admin', b);
  };
  const wait = (ms) => {
    clock += ms;
    t.mock.timers.tick(ms);
  };
  const part2 = (...ticks) => {
    assert.deepEqual(act({ op: 'part2', on: true }), { ok: true });
    for (const tick of ticks) assert.deepEqual(act({ op: 'part2', tick, value: true }), { ok: true });
  };
  return { game, host, hub, act, wait, part2, auth };
}
const flagsOf = (v) => Object.fromEntries(Object.entries(v).filter(([k]) => TICKS.includes(k)));

test('the host starts a game: it has the ticks that count in it, to its end; the next one asks again', (t) => {
  const s = setup(t);
  s.part2('blood', 'hardcore', 'beach');
  assert.deepEqual(s.act({ op: 'start', kind: 'teams', minutes: 5, look: 'real' }), { ok: true });
  s.wait(10_000);
  assert.deepEqual(flagsOf(s.game.modes.view()), { blood: true, hardcore: true }, 'every page is told; the horde\'s looks are no part of a team game');
  assert.deepEqual(s.host.view().part2.now, ['hardcore', 'blood'], 'and the host page');
  assert.deepEqual(s.act({ op: 'part2', tick: 'blood', value: false }), { ok: true });
  assert.deepEqual(flagsOf(s.game.modes.view()), { blood: true, hardcore: true }, 'a tick changed now is for the next game');
  s.act({ op: 'stop' });
  assert.deepEqual(flagsOf(s.game.modes.view()), {}, 'free play has nothing of it');
  s.act({ op: 'start', kind: 'teams', minutes: 5, look: 'real' });
  s.wait(10_000);
  assert.deepEqual(flagsOf(s.game.modes.view()), { hardcore: true });
});

test('switched off while a game is played: what people see goes at once, the game\'s own rules stay', (t) => {
  const s = setup(t);
  s.part2('blood', 'hardcore');
  s.act({ op: 'start', kind: 'teams', minutes: 5, look: 'real' });
  s.wait(10_000);
  assert.deepEqual(s.act({ op: 'part2', on: false }), { ok: true });
  assert.deepEqual(flagsOf(s.game.modes.view()), { hardcore: true });
});

test('a child-friendly game switches Part 2 off, by its look or by the house rule', async (t) => {
  const s = setup(t);
  s.part2('blood', 'hardcore');
  s.act({ op: 'start', kind: 'teams', minutes: 5, look: 'paint' });
  assert.equal(s.host.view().part2.on, false, 'as the countdown begins: the host sees it');
  s.wait(10_000);
  assert.deepEqual(flagsOf(s.game.modes.view()), {});
  // The house rule child-friendly, the game without a look: the same.
  s.part2('blood', 'hardcore');
  await s.game.setRules({ paintball: true }, 'admin');
  s.act({ op: 'start', kind: 'teams', minutes: 5 });
  s.wait(10_000);
  assert.equal(s.host.view().part2.on, false);
  assert.deepEqual(flagsOf(s.game.modes.view()), {});
  // Turned child-friendly during the countdown: what counts is how the game begins.
  await s.game.setRules({ paintball: false }, 'admin');
  s.part2('blood');
  s.act({ op: 'start', kind: 'teams', minutes: 5 });
  await s.game.setRules({ paintball: true }, 'admin');
  s.wait(10_000);
  assert.deepEqual(flagsOf(s.game.modes.view()), {});
});

test('no page can add it: a game from the menu has none of it, whatever its message says, and no message sets the switch', (t) => {
  const s = setup(t);
  s.part2(...TICKS);
  const say = (name, m) => s.game.handle(name, s.game.players.get(name), JSON.stringify(m));
  say('admin', { t: 'mode', kind: 'zombies', part2: ALL, ...ALL, place: 'house' });
  assert.equal(s.game.modes.state.kind, 'zombies', 'the admin\'s own menu starts it');
  assert.deepEqual(flagsOf(s.game.modes.view()), {}, 'without anything of Part 2: that is the host page\'s');
  say('admin', { t: 'mode', kind: 'free' });
  s.act({ op: 'part2', on: false });
  for (const name of ['ann', 'admin']) for (const m of [{ t: 'part2', on: true }, { t: 'mode', kind: 'teams', part2: ALL }, { t: 'rules', rules: { part2: true, blood: true } }, { t: 'state', part2: ALL, blood: true }]) say(name, m);
  assert.deepEqual(s.host.view().part2, { on: false, horror: false, hardcore: false, awards: false, beach: false, blood: false, now: [] });
  assert.deepEqual(flagsOf(s.game.modes.view()), {});
});

test('never kept over a restart, and a new evening switches it off', (t) => {
  const s = setup(t);
  s.part2('blood');
  const kept = JSON.parse(JSON.stringify(eveningOf(s.host)));
  assert.equal(JSON.stringify(kept).includes('part2'), false);
  const fresh = new Game(s.auth, [], null);
  for (const x of fresh.timers) clearInterval(x);
  restore(fresh.host, { ...kept, part2: { on: true, ticks: ALL } }); // even a row somebody wrote it into
  assert.equal(fresh.host.view().part2.on, false);
  s.act({ op: 'reset' });
  assert.equal(s.host.view().part2.on, false);
});

test('the Zombies rooms have it as long as they are open, and lose it at once when the host switches it off', (t) => {
  const s = setup(t, { rooms: true });
  s.part2('horror', 'blood', 'beach', 'hardcore');
  assert.deepEqual(s.act({ op: 'start', kind: 'rooms', look: 'real' }), { ok: true });
  s.wait(10_000);
  const games = s.hub.duel.games();
  assert.equal(games.length, 2);
  for (const g of games) assert.deepEqual(flagsOf(g.modes.view()), { horror: true, blood: true, beach: true });
  // A room that is caught begins again: with the same.
  const side = s.hub.duel.state.sides.r1;
  s.hub.duel.run(side, Date.now());
  assert.deepEqual(flagsOf(side.game.modes.view()), { horror: true, blood: true, beach: true });
  s.act({ op: 'part2', on: false });
  for (const g of games) assert.deepEqual(flagsOf(g.modes.view()), {}, 'off: at once in every room');
  s.hub.duel.run(side, Date.now());
  assert.deepEqual(flagsOf(side.game.modes.view()), {}, 'and it stays away when a room begins again');
});
