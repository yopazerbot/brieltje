import assert from 'node:assert/strict';
import test from 'node:test';
import { Game } from './game.mjs';
import { GOAL_MAX, teamGoal } from './teamGoal.mjs';

// The teams game's kills to win when the host names none (server/teamGoal.mjs, server/host.mjs goalFor).

/** What the leading team had after 8 and after 10 minutes in tools/dev/match_sim.mjs: [players, m between the starts, after 8, after 10]. */
const PLAYED = [[8, 188, 36, 45], [16, 188, 72, 91], [30, 188, 125, 157], [30, 82, 211, 265], [12, 82, 83, 104], [30, 230, 107, 132], [12, 230, 50, 59], [30, 309, 82, 104]];

test('the leading team gets there in the last two minutes of ten, whoever many play and wherever they start', () => {
  for (const [n, m, after8, after10] of PLAYED) {
    const g = teamGoal(n, m);
    assert.ok(g >= after8 * 0.97 && g <= after10 * 1.03, `${n} players, ${m} m apart: ${g} is not between ${after8} and ${after10}`);
    assert.equal(g % 5, 0);
  }
  assert.ok(teamGoal(30, 188) > 100, 'thirty need more than the hundred that was the most a host could ask for');
});

test('more players, more minutes or closer starts never ask for fewer kills; nonsense stays within bounds', () => {
  for (let n = 2; n < 40; n++) assert.ok(teamGoal(n + 1, 188) >= teamGoal(n, 188));
  for (let m = 1; m < 30; m++) assert.ok(teamGoal(20, 188, m + 1) >= teamGoal(20, 188, m));
  for (let d = 40; d < 400; d += 10) assert.ok(teamGoal(20, d + 10) <= teamGoal(20, d));
  for (const bad of [NaN, -1, Infinity, undefined, null, '30', {}]) {
    for (const g of [teamGoal(bad, 188), teamGoal(20, bad), teamGoal(20, 188, bad)]) assert.ok(Number.isInteger(g) && g >= 10 && g <= GOAL_MAX, String(g));
  }
  assert.equal(teamGoal(500, 40, 30), GOAL_MAX);
});

function hosted(t, names) {
  let clock = 1_800_000_000_000;
  const now = Date.now;
  Date.now = () => clock;
  t.after(() => (Date.now = now));
  const store = { addStats: async () => {}, setMeta: async () => {}, getMeta: async () => null, addCar: async () => 1, deleteCar: async () => {} };
  const game = new Game({ session: () => null, store, log: () => {} }, [], null);
  for (const x of game.timers) clearInterval(x);
  game.auth = { ...game.auth, store, session: () => null, log: () => {}, addressOf: () => '127.0.0.1' };
  game.broadcast = game.send = game.stampState = () => {};
  const join = (name, role = 'player') => game.join({ name, readyState: 1, OPEN: 1, send() {}, on: () => {}, close: () => {} }, { username: name, role, key: `k-${name}` }, { headers: {}, socket: {} });
  for (const n of names) join(n);
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const act = (b) => {
    game.host.actions = [];
    return game.host.act('admin', b);
  };
  const start = (e) => {
    assert.deepEqual(act({ op: 'start', kind: 'teams', ...e }), { ok: true });
    clock += 10_000;
    t.mock.timers.tick(10_000);
    assert.equal(game.modes.state.kind, 'teams');
    return game.modes.state.goal;
  };
  return { game, act, start };
}
const people = (n) => Array.from({ length: n }, (_, i) => `p${i}`);

test("a game from the host without a number: by who plays, its starts and its minutes; the host's own number wins", (t) => {
  const { game, act, start } = hosted(t, people(12));
  const usual = start({});
  assert.equal(usual, teamGoal(12, game.host.teamStarts().view.m), 'twelve, the house against the bungalow, ten minutes');
  assert.ok(usual > 25);
  assert.equal(game.host.view().starts.goals[9], usual, 'the same number in the host page');
  assert.ok(start({ blue: 'church', red: 'school' }) > usual, 'closer starts: more kills');
  assert.ok(start({ minutes: 5 }) < usual);
  assert.equal(start({ goal: 130 }), 130, 'a hundred and thirty was dropped before, and 25 played');
  assert.equal(start({ goal: 12 }), 12);
  assert.deepEqual(act({ op: 'stop' }), { ok: true });
});

test('under hardcore rules (Part 2, 16+) fewer: the host page says the number, the game has it, and only then', (t) => {
  const { game, act, start } = hosted(t, people(30));
  const usual = start({ look: 'real' });
  for (const b of [{ on: true }, { tick: 'hardcore', value: true }]) assert.deepEqual(act({ op: 'part2', ...b }), { ok: true });
  const hard = game.host.view().starts.goals[9];
  assert.ok(hard < usual * 0.75 && hard > usual * 0.5, `${hard} for ${usual}`);
  assert.equal(start({ look: 'real' }), hard);
  assert.equal(start({ look: 'real', goal: 130 }), 130, "the host's own number wins");
  assert.equal(start({ look: 'paint' }), usual, 'a child-friendly game has none of it');
  for (let n = 2; n < 60; n++) {
    assert.ok(teamGoal(n + 1, 188, 10, true) >= teamGoal(n, 188, 10, true), String(n));
    assert.ok(teamGoal(n, 188, 10, true) <= teamGoal(n, 188));
  }
  for (const v of [1, 'true', null, undefined, {}]) assert.equal(teamGoal(20, 188, 10, v), teamGoal(20, 188), 'only a real true');
});

test('only whole numbers from 5 to 300 are a goal: anything else counts as none given, and only for the teams game', (t) => {
  const { game } = hosted(t, people(2));
  for (const goal of [4, 301, 25.5, '30', NaN, -5, 1e9, null, {}, [40]]) assert.equal(game.host.entry({ kind: 'teams', goal }).goal, null, String(goal));
  for (const goal of [5, 100, 300]) assert.equal(game.host.entry({ kind: 'teams', goal }).goal, goal);
  assert.equal(game.host.entry({ kind: 'flag', goal: 50 }).goal, null);
});

for (const names of [[], ['ann']]) test(`${names.length} here: no teams game to start yet, and the host page shows no number`, (t) => {
  assert.equal(hosted(t, names).game.host.view().starts.goals, null);
});
