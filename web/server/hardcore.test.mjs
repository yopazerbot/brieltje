// Hardcore rules (server/part2.mjs, one tick of the evening's part for sixteen and older): hits on one's own side count,
// everyone has 60 health, no names above heads. All of it the server's. Run: node --test server/hardcore.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import { Game } from './game.mjs';
import { ASSIST, MEND } from './wounds.mjs';
import { HARDCORE } from './part2.mjs';

const FULL = HARDCORE.health;

function setup(kind = 'teams', part2 = Object.freeze({ hardcore: true }), place = kind === 'flag' ? 'compact' : undefined) {
  let clock = 1_800_000_000_000;
  Date.now = () => clock;
  const stats = [];
  const store = { addStats: async (n, s) => void stats.push([n, s]), setMeta: async () => {}, getMeta: async () => null, addCar: async () => 1, deleteCar: async () => {} };
  const game = new Game({ session: () => null, store, log: () => {}, addressOf: () => '127.0.0.1' }, [], null);
  for (const t of game.timers) clearInterval(t);
  const sent = new Map();
  const all = [];
  game.broadcast = (m) => all.push(structuredClone(m));
  game.broadcastFrom = (m) => all.push(structuredClone(m));
  game.send = (ws, m) => sent.get(ws?.name)?.push(structuredClone(m));
  const join = (n) => {
    sent.set(n, []);
    game.join({ name: n, readyState: 1, OPEN: 1, send() {}, on() {}, close() {} }, { username: n, role: 'player', key: `k-${n}` }, { headers: {}, socket: {} });
  };
  for (const n of ['ann', 'bob', 'cid', 'dee', 'eve', 'fay']) join(n);
  if (kind) game.modes.start(kind, 'admin', place, { part2 });
  const ready = () => {
    for (const [, p] of game.players) Object.assign(p.state, { armed: true, w: 'rifle' }), (p.protectedUntil = 0);
  };
  ready();
  const s = { game, sent, all, stats, join, ready, p: (n) => game.players.get(n), at: (ms) => (clock += ms), now: () => clock };
  const teams = game.modes.state.teams ?? {};
  const [one, two] = [...new Set(Object.values(teams))];
  s.us = Object.keys(teams).filter((n) => teams[n] === one && !s.p(n)?.guard);
  s.them = Object.keys(teams).filter((n) => teams[n] === two && !s.p(n)?.guard);
  s.hurt = (a, b, amount) => game.damage(a, s.p(a), b, s.p(b), amount, false, 'rifle', clock);
  s.up = (n) => game.respawn(n, s.p(n), clock);
  s.told = (n, t) => sent.get(n).filter((m) => m.t === t);
  return s;
}

test('everyone starts, comes back and joins with 60 health, and is told; no names above heads for anybody', () => {
  const s = setup();
  for (const [n, p] of s.game.players) assert.equal(p.hp, FULL, n);
  for (const n of s.us) assert.ok(s.all.some((m) => m.t === 'respawn' && m.name === n && m.hp === FULL) || s.told(n, 'respawn').some((m) => m.hp === FULL), `${n} told`);
  s.join('gus');
  assert.equal(s.p('gus').hp, FULL);
  assert.equal(s.game.modes.view().hardcore, true);
  assert.equal(s.game.shownRules().names, false);
  assert.equal(s.game.rules.names, true, 'the stored house rule stays as it is');
  s.game.modes.start('free', 'admin');
  assert.equal(s.game.shownRules().names, true, 'back after the game');
  s.up('ann');
  assert.equal(s.p('ann').hp, 100);
});

test('without the tick nothing is different: 100 health, names, and nothing done to one\'s own side', () => {
  for (const part2 of [null, {}, Object.freeze({ awards: true, blood: true }), { hardcore: 1 }, { hardcore: 'true' }]) {
    const s = setup('teams', part2);
    const [a, b] = s.us;
    assert.equal(s.p(a).hp, 100);
    assert.equal(s.game.modes.hardcore, false);
    assert.equal(s.game.shownRules().names, true);
    assert.equal(s.game.modes.spares(a, b), true);
    assert.equal('hardcore' in JSON.parse(JSON.stringify(s.game.modes.view())), false);
  }
});

test('a shot at somebody of your own side counts, and nobody scores by it', () => {
  const s = setup();
  const [a, b] = s.us;
  assert.equal(s.game.modes.spares(a, b), false);
  s.hurt(a, b, 25);
  assert.equal(s.p(b).hp, FULL - 25);
  s.stats.length = 0;
  s.hurt(a, b, 60);
  assert.equal(s.p(b).alive, false);
  const teams = s.game.modes.state.teams;
  assert.deepEqual([s.p(a).score.kills, s.p(a).score.points, s.p(b).score.deaths], [0, 0, 0]);
  assert.equal(s.game.modes.state.score[teams[a]], 0);
  assert.deepEqual(s.stats, [], 'nothing on anybody\'s record');
  const kill = s.all.filter((m) => m.t === 'kill').at(-1);
  assert.deepEqual([kill.killer, kill.victim, kill.own], [a, b, 1]);
  assert.deepEqual({ ...s.game.modes.ownOf(a) }, { hits: 2, downs: 1, got: 0 });
  assert.deepEqual({ ...s.game.modes.ownOf(b) }, { hits: 0, downs: 0, got: 2 });
});

test('no assist for what somebody did to their own side', () => {
  const s = setup();
  const [a, b] = s.us, [v] = s.them;
  s.hurt(a, b, ASSIST.least + 5); // a hits b of the same side
  s.hurt(v, b, 60); // the other side finishes it
  assert.equal(s.p(b).alive, false);
  assert.equal(s.p(v).score.kills, 1);
  assert.equal(s.p(a).score.assists ?? 0, 0);
  assert.equal(s.told(a, 'assist').length, 0);
  const kill = s.all.filter((m) => m.t === 'kill').at(-1);
  assert.equal('own' in kill, false);
});

test('after three of your own side it turns on yourself, for this game only', () => {
  const s = setup();
  const [a, b, c] = s.us;
  for (let i = 0; i < HARDCORE.ownMost; i++) {
    const v = i % 2 ? c : b;
    assert.equal(s.game.modes.turned(a), false, `after ${i}`);
    if (!s.p(v).alive) s.up(v);
    s.p(v).protectedUntil = 0;
    s.hurt(a, v, 60);
    assert.equal(s.p(v).alive, false);
  }
  assert.equal(s.game.modes.turned(a), true);
  assert.deepEqual(s.told(a, 'system').filter((m) => m.code === 'ownTurned').map((m) => m.args), [{ n: HARDCORE.ownMost }]);
  s.up(b);
  s.p(b).protectedUntil = 0;
  s.hurt(a, b, 25);
  assert.equal(s.p(b).hp, FULL, 'b keeps it all');
  assert.equal(s.p(a).hp, FULL - 25, 'a takes it');
  s.hurt(a, b, 60);
  assert.equal(s.p(a).alive, false);
  assert.equal(s.p(b).alive, true);
  assert.equal(s.all.filter((m) => m.t === 'kill').at(-1).w, 'ricochet');
  assert.equal(s.told(a, 'system').filter((m) => m.code === 'ownTurned').length, 1, 'told once');
  const [v] = s.them;
  s.up(a);
  s.p(v).protectedUntil = s.p(a).protectedUntil = 0;
  s.hurt(a, v, 60);
  assert.equal(s.p(v).alive, false, 'the other side takes it as ever');
  assert.equal(s.p(a).score.kills, 1);
  s.game.modes.start('teams', 'admin', undefined, { part2: Object.freeze({ hardcore: true }) });
  assert.equal(s.game.modes.turned(a), false, 'a new game, a clean slate');
});

test('health comes back to 42 of 60, as far as 70 of 100, out of the fight only', () => {
  const s = setup();
  const [a] = s.us;
  s.p(a).hp = 10;
  s.at(MEND.after + 1);
  Object.assign(s.p(a), { hurtAt: 0, hitAt: 0 });
  for (let i = 0; i < 200; i++) {
    s.at(50);
    s.game.tick();
  }
  assert.equal(s.p(a).hp, (MEND.to * FULL) / 100);
});

test('nothing to one\'s own side before and after the game, in the break of Attack and defend, or to a guard', () => {
  const s = setup('flag');
  const [a, b] = s.us;
  assert.equal(s.game.modes.ownSide(a, b), true);
  const guard = [...s.game.players].find(([n, p]) => p.guard && s.game.modes.state.teams[n] === s.game.modes.state.teams[a]);
  if (guard) assert.equal(s.game.modes.ownSide(a, guard[0]), false, 'the own guards');
  s.game.modes.state.phase = 'done';
  assert.equal(s.game.modes.ownSide(a, b), false, 'over');
  assert.equal(s.game.modes.spares(a, b), true);
  const t = setup('flag', Object.freeze({ hardcore: true }), 'assault');
  assert.equal(t.game.modes.ownSide(...t.us), true);
  t.game.modes.state.f.phase = 'break';
  assert.equal(t.game.modes.ownSide(...t.us), false);
});

test('a rocket and a grenade hit one\'s own side as well; cars and traps stay as they were', () => {
  const s = setup();
  const [a, b] = s.us, [v] = s.them;
  assert.equal(s.game.modes.spares(a, b), false, 'the blast asks the same (game.mjs)');
  assert.equal(s.game.modes.friends(a, b), true, 'cars, bikes and traps ask friends: one team');
  assert.equal(s.game.modes.friends(a, v), false);
});

test('Zombies never has it, whatever the flags say', () => {
  const s = setup('zombies', Object.freeze({ hardcore: true }));
  assert.equal(s.game.modes.hardcore, false);
  assert.equal(s.p('ann').hp, 100);
  assert.equal(s.game.modes.spares('ann', 'bob'), true);
});
