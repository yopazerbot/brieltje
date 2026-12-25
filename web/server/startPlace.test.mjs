// The start (game.mjs spawn, homeDrop, starting): the start place picked on the start screen and the drop onto it, for
// whoever is only coming in, however long their PC loads; never a trip for somebody who has begun to play.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HOME_DROP } from '../shared/parachute.mjs';
import { Game } from './game.mjs';

const realNow = Date.now;
test.afterEach(() => (Date.now = realNow));

/** The game itself with one player just in, and their page: `wait` lets it send its states (three a second, as while it loads). */
function loading() {
  let clock = 1_800_000_000_000;
  Date.now = () => clock;
  const store = { addStats: async () => {}, setMeta: async () => {}, getMeta: async () => null, addCar: async () => 1, deleteCar: async () => {} };
  const game = new Game({ session: () => null, store, log: () => {} }, [], null);
  for (const t of game.timers) clearInterval(t);
  game.auth = { ...game.auth, store, session: () => null, log: () => {}, addressOf: () => '127.0.0.1' };
  const sent = [];
  game.broadcast = game.broadcastThing = game.stampState = () => {};
  game.send = (ws, m) => ws.name === 'ann' && sent.push(structuredClone(m));
  game.rules.parachute = game.rules.portals = true;
  const join = (name) => game.join({ name, readyState: 1, OPEN: 1, send() {}, on() {}, close() {} }, { username: name, role: 'player', key: name }, { headers: {}, socket: {} });
  join('ann');
  const p = game.players.get('ann');
  const msg = (m) => {
    Object.assign(p, { window: clock, msgs: 0, states: 0, others: 0 });
    game.handle('ann', p, JSON.stringify(m));
  };
  const state = (dx = 0) => msg({ t: 'state', x: p.joinedAt.x + dx, y: p.state.y, z: p.joinedAt.z, yaw: 0, pitch: 0, armed: false, w: 'pistol' });
  const wait = (ms, dx = 0) => {
    for (const end = clock + ms; clock < end; ) {
      clock += 300;
      state(dx);
    }
  };
  const starts = () => sent.filter((m) => m.t === 'spawn');
  return { game, p, join, msg, wait, starts, now: () => clock };
}

for (const to of ['church', 'home']) {
  test(`five minutes of loading without a step: still by parachute (${to}), once`, () => {
    const s = loading();
    s.wait(300_000, 0.04); // the figure settles on the ground by a few centimetres
    s.msg({ t: 'spawn', to });
    assert.equal(s.starts().length, 1);
    assert.equal(s.starts()[0].ok, true);
    assert.equal(s.starts()[0].drop, 1);
    assert.equal(s.game.dropping(s.p, s.now()), true);
    s.msg({ t: 'spawn', to: 'church' });
    s.msg({ t: 'spawn', to: 'home' });
    assert.equal(s.starts().length, 1, 'never a second one');
  });

  test(`who has walked has begun: in the first minute and a half they may still start (${to}), later not, back where they joined or not`, () => {
    const early = loading();
    early.wait(3000, 3);
    early.wait(3000);
    early.msg({ t: 'spawn', to });
    assert.equal(early.starts()[0]?.ok, true, 'in time');

    for (const back of [true, false]) {
      const s = loading();
      s.wait(3000, 3);
      s.wait(300_000, back ? 0 : 3);
      const at = { x: s.p.state.x, z: s.p.state.z };
      s.msg({ t: 'spawn', to });
      assert.ok(s.starts().every((m) => !m.ok), 'no trip');
      assert.ok(!s.p.drop, 'not in the air');
      assert.deepEqual({ x: s.p.state.x, z: s.p.state.z }, at, 'they stay where they are');
    }
  });
}

test('a long wait is no way out of a fight, into a game with teams, or past the portals being off', () => {
  const cases = {
    fight: (s) => (s.p.hurtAt = s.now()),
    teams: (s) => (s.join('bob'), s.game.modes.start('teams', 'admin')),
    portals: (s) => (s.game.rules.portals = false),
  };
  for (const [what, before] of Object.entries(cases)) {
    const s = loading();
    s.wait(200_000);
    before(s);
    s.msg({ t: 'spawn', to: 'church' });
    assert.ok(s.starts().length === 1 && !s.starts()[0].ok, what);
    assert.ok(!s.p.drop, what);
  }
});

test('the house drop lands where everybody joins', () => {
  const s = loading();
  assert.deepEqual([s.p.joinedAt.x, s.p.joinedAt.z], [HOME_DROP.x, HOME_DROP.z]);
});
