// The admin changes the house rules (game.mjs setRules, saveRules): everyone is told at once, the store gets them in the
// order they were changed, and a write that fails is logged and told to the admin. Run: node --test server/rulesSave.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { Game } from './game.mjs';

function setup() {
  const writes = []; // each write on its way: { value, done, fail }
  const store = {
    addStats: async () => {},
    setMeta: (k, value) => (k === 'rules' ? new Promise((done, no) => writes.push({ value: JSON.parse(value), done, fail: () => no(new Error('the connection was lost')) })) : Promise.resolve()),
  };
  const game = new Game({ session: () => null, log() {}, store }, []);
  for (const t of game.timers) clearInterval(t);
  const told = [];
  for (const [name, role] of [['boss', 'admin'], ['ann', 'player']]) {
    game.players.set(name, { ws: { name, readyState: 1, OPEN: 1 }, role, key: `k-${name}`, alive: true, state: null });
  }
  game.send = (ws, m) => told.push({ to: ws.name, ...m });
  game.broadcast = (m) => told.push({ to: '*', ...m });
  return { game, writes, told, codes: (to) => told.filter((m) => m.to === to && m.t === 'system').map((m) => m.code) };
}
const turn = () => new Promise((r) => setImmediate(r));

test('everyone is told at once, before the store has answered', async () => {
  const s = setup();
  const saving = s.game.setRules({ flying: false }, 'boss');
  assert.equal(s.told.find((m) => m.t === 'rules')?.rules.flying, false);
  assert.deepEqual(s.codes('*'), ['rules']);
  await turn();
  s.writes[0].done();
  await saving;
});

test('two changes shortly after each other: written one after the other, the last one last', async () => {
  const s = setup();
  const both = [s.game.setRules({ flying: false }, 'boss'), s.game.setRules({ flying: true, portals: false }, 'boss')];
  await turn();
  assert.equal(s.writes.length, 1, 'the second waits for the first');
  s.writes[0].done();
  await turn();
  assert.equal(s.writes.length, 2);
  s.writes[1].done();
  await Promise.all(both);
  assert.equal(s.writes.at(-1).value.flying, true);
  assert.equal(s.writes.at(-1).value.portals, false);
});

test('a write that fails: logged, the admin told, the rule holds, and the next change is written as usual', async (t) => {
  const s = setup();
  const said = [];
  t.mock.method(console, 'error', (line) => said.push(line));
  const first = s.game.setRules({ flying: false }, 'boss');
  await turn();
  s.writes[0].fail();
  await first; // no error for the caller to lose
  assert.match(said.join('\n'), /rules_not_saved/);
  assert.deepEqual(s.codes('boss'), ['rulesNotSaved']);
  assert.deepEqual(s.codes('ann'), [], 'nobody else');
  assert.equal(s.game.rules.flying, false, 'as everyone was told');
  const second = s.game.setRules({ portals: false }, 'boss');
  await turn();
  s.writes[1].done();
  await second;
  assert.deepEqual([s.writes[1].value.flying, s.writes[1].value.portals], [false, false], 'with the change that was lost');
  // Changed from the host page while not in the game: the log alone.
  const third = s.game.setRules({ maxPlayers: 12 }, 'elsewhere');
  await turn();
  s.writes[2].fail();
  await third;
  assert.equal(s.codes('boss').length, 1);
});
