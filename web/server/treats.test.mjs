// What players carry from the Christmas market (server/treats.mjs): who may take it, from where, how often, what is left of it.
import assert from 'node:assert/strict';
import test from 'node:test';
import { CHALETS } from '../shared/christmasMarket.mjs';
import { atStall, BEFORE, TREATS } from '../shared/marketPeople.mjs';
import { readTreat } from '../shared/treats.mjs';
import { playerFields, readPlayer } from '../shared/wire.mjs';
import { ARMS, Treats } from './treats.mjs';

const MARKET = Date.UTC(2026, 11, 26, 14), AFTER = Date.UTC(2027, 0, 5, 14);
function setUp(stall = 0) {
  const [x, z] = atStall(CHALETS[stall], 0.2, BEFORE);
  const p = { alive: true, state: { x, z, y: 4.9, yaw: 0, pitch: 0 } };
  const game = { players: new Map([['ann', p]]), modes: { active: false }, driving: false, onFoot() { return !this.driving; } };
  const treats = new Treats(game, () => 4.88);
  return { p, game, treats, say: (m, now) => treats.hear('ann', p, { t: 'treat', ...m }, now) };
}

test('you take a mug at its counter, sip it empty and put it down; the others see each of it', () => {
  const { p, say } = setUp();
  let now = MARKET;
  assert.ok(say({ do: 'take', at: 1 }, now));
  const seen = () => readTreat(readPlayer(['ann', 0, ...playerFields(p.state, true, false, 0)]).tr);
  assert.deepEqual(seen(), { item: 1, left: TREATS[1].n });
  for (let left = TREATS[1].n - 1; left >= 0; left--) {
    assert.ok(say({ do: 'sip' }, (now += 1500)));
    assert.deepEqual(seen(), { item: 1, left });
  }
  assert.equal(say({ do: 'sip' }, (now += 1500)), false, 'an empty mug stays empty');
  assert.deepEqual(seen(), { item: 1, left: 0 }, 'and in the hand');
  assert.ok(say({ do: 'down' }, (now += 1500)));
  assert.equal(seen(), null);
  assert.equal(playerFields(p.state, true, false, 0).length, 7, 'nothing held: as short as before');
});

test('each thing only at its own counter, at the square\'s height, while the market stands', () => {
  for (let item = 1; item < TREATS.length; item++) {
    for (let stall = 0; stall < CHALETS.length; stall++) assert.equal(setUp(stall).say({ do: 'take', at: item }, MARKET), TREATS[item].stall === stall);
  }
  const at = (change, now = MARKET) => {
    const s = setUp();
    change(s);
    return s.say({ do: 'take', at: 1 }, now);
  };
  assert.equal(at(() => {}), true);
  assert.equal(at(() => {}, AFTER), false, 'after 4 January');
  assert.equal(at(({ p }) => (p.state.x += 6)), false, 'from across the square');
  assert.equal(at(({ p }) => (p.state.y += 3)), false, 'from the roof');
  assert.equal(at(({ p }) => (p.state.y = NaN)), false);
  assert.equal(at(({ p }) => (p.alive = false)), false);
  assert.equal(at(({ p }) => (p.state.flying = true)), false);
  assert.equal(at(({ p }) => (p.state.chute = true)), false);
  assert.equal(at(({ p }) => (p.state = null)), false);
  assert.equal(at(({ game }) => (game.driving = true)), false);
  assert.equal(at(({ game }) => (game.modes.active = true)), false);
});

test('nothing else of a message is read, and nothing that is not there can be held', () => {
  for (const m of [{ do: 'take', at: 0 }, { do: 'take', at: 6 }, { do: 'take', at: 1.5 }, { do: 'take', at: '1' }, { do: 'take', at: -1 }, { do: 'take', at: 1e9 }, { do: 'take' }, { do: 'sip' }, { do: 'down' }, { do: 'eat' }, { do: 7 }, {}, { do: 'take', at: '__proto__' }]) {
    const { p, say } = setUp();
    assert.equal(say(m, MARKET), false, JSON.stringify(m));
    assert.equal(p.treat ?? null, null);
  }
  const { p, say } = setUp();
  say({ do: 'take', at: 1, left: 99, tr: 63 }, MARKET);
  assert.equal(p.treat.left, TREATS[1].n, 'how much is in it is the server\'s to say');
});

test('no faster than a hand can', () => {
  const { p, say } = setUp();
  assert.ok(say({ do: 'take', at: 1 }, MARKET));
  assert.equal(say({ do: 'sip' }, MARKET + 50), false, 'too soon after the last message');
  assert.ok(say({ do: 'sip' }, MARKET + 300));
  assert.equal(say({ do: 'sip' }, MARKET + 700), false, 'still at the last sip');
  assert.equal(p.treat.left, TREATS[1].n - 1);
});

test('it is gone in a car, in the air, when they go down, in a game, and with the market', () => {
  const ends = [({ game }) => (game.driving = true), ({ p }) => (p.state.flying = true), ({ p }) => (p.state.chute = true), ({ p }) => (p.alive = false), ({ game }) => (game.modes.active = true), ({ p }) => (p.drop = {})];
  for (const end of ends) {
    const s = setUp();
    s.say({ do: 'take', at: 1 }, MARKET);
    s.treats.tick(MARKET + 100);
    assert.ok(s.p.treat, 'still there');
    end(s);
    s.treats.tick(MARKET + 200);
    assert.equal(s.p.treat, null, String(end));
    assert.equal(s.p.state.tr, 0);
  }
  const s = setUp();
  s.say({ do: 'take', at: 1 }, MARKET);
  s.treats.tick(AFTER);
  assert.equal(s.p.treat, null);
  assert.ok(ARMS.has('shot') && ARMS.has('hit') && ARMS.has('nade'), 'whoever shoots has put it down (game.mjs handle)');
});
