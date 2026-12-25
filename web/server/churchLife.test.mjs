import assert from 'node:assert/strict';
import test from 'node:test';
import { Game, HELI_REFUSED } from './game.mjs';
import { CHURCH_LIFE } from '../shared/churchLife.mjs';

// The candles and the bell rope in the church (server/churchLife.mjs): what one page does there everyone sees and hears,
// so the server holds it to what someone standing there can do. Each forged message below must change nothing.

function setup() {
  const game = new Game({ session: () => null, store: { addStats: async () => {} } }, []);
  const told = [];
  game.broadcast = (m) => told.push(m);
  game.broadcastHome = (m) => told.push(m);
  game.send = () => {};
  game.stampState = () => {};
  const { stand, rope } = game.churchLife.anchors;
  const player = (name, at) => {
    const now = Date.now();
    const p = {
      ws: { name }, key: `k-${name}`, role: 'player', alive: true, protectedUntil: 0, drop: null, warp: 0, stamp: 0,
      state: { x: at.x, y: at.y - 1, z: at.z, yaw: 0, pitch: 0, armed: false, flying: false, w: 'pistol', c: false },
      weapons: new Set(), nades: [0, 0], window: now, msgs: 0, states: 0, others: 0, budget: 0.5, vbudget: 0.5, movedAt: now,
      hp: 100, score: { kills: 0, deaths: 0, points: 0 }, thrown: [],
    };
    game.players.set(name, p);
    return p;
  };
  const send = (name, p, m) => {
    p.msgs = p.others = 0;
    p.window = Date.now();
    game.handle(name, p, JSON.stringify(m));
  };
  return { game, told, player, send, stand, rope };
}
const of = (told, t) => told.filter((m) => m.t === t);

test('a candle lit burns for everyone, told once, and a page that joins sees it', () => {
  const { game, told, player, send, stand } = setup();
  const anna = player('anna', stand);
  send('anna', anna, { t: 'candle', i: 4 });
  assert.deepEqual(of(told, 'candle'), [{ t: 'candle', i: 4, ms: CHURCH_LIFE.burnMs }], 'no name: it would say who stands where');
  anna.nextCandle = 0;
  send('anna', anna, { t: 'candle', i: 4 });
  assert.equal(of(told, 'candle').length, 1, 'one that burns is not lit again');
  const [[i, ms], ...more] = game.welcome(player('ben', stand), 'ben', '#fff', Date.now()).candles;
  assert.equal(i, 4);
  assert.ok(ms > CHURCH_LIFE.burnMs - 5000 && ms <= CHURCH_LIFE.burnMs);
  assert.equal(more.length, 0);
});

test('what is no candle lights nothing', () => {
  const { game, player, send, stand } = setup();
  const anna = player('anna', stand);
  for (const i of [-1, 1.5, '3', CHURCH_LIFE.candles, 1e9, null, [2], {}, true, undefined]) {
    anna.nextCandle = 0;
    send('anna', anna, { t: 'candle', i });
    assert.equal(game.churchLife.burning.size, 0, JSON.stringify(i));
  }
});

test('candles and the rope only from beside them, alive, on your feet', () => {
  const { game, told, player, send, stand, rope } = setup();
  const anna = player('anna', stand);
  const try_ = (at, change, back) => {
    Object.assign(anna.state, { x: at.x, y: at.y - 1, z: at.z });
    change();
    anna.nextCandle = 0;
    game.churchLife.restUntil = 0;
    told.length = 0;
    send('anna', anna, { t: 'candle', i: 1 });
    send('anna', anna, { t: 'rope' });
    back?.();
    return [...of(told, 'candle'), ...of(told, 'rope')].length;
  };
  assert.equal(try_({ x: stand.x + 20, y: stand.y, z: stand.z }, () => {}), 0, 'from outside the church');
  assert.equal(try_(stand, () => { anna.state.y += 9; }), 0, 'from high above');
  assert.equal(try_(stand, () => { anna.alive = false; }, () => { anna.alive = true; }), 0, 'dead');
  assert.equal(try_(rope, () => { game.onFoot = () => false; }, () => { delete game.onFoot; }), 0, 'from a seat or a saddle');
  assert.equal(try_(rope, () => { game.police = { holds: () => true }; }, () => { game.police = undefined; }), 0, 'held');
  assert.equal(try_(rope, () => { const s = anna.state; anna.state = null; anna.kept = s; }, () => { anna.state = anna.kept; }), 0, 'before its first place');
  assert.equal(try_(rope, () => {}), 1, 'beside the rope: the bell, no candle');
  assert.equal(try_(stand, () => {}), 1, 'beside the stand: a candle, no bell');
});

test('a candle at a time, and the bell once for everyone however many pull', () => {
  const { game, told, player, send, stand, rope } = setup();
  const anna = player('anna', stand);
  for (let i = 0; i < 12; i++) send('anna', anna, { t: 'candle', i });
  assert.equal(game.churchLife.burning.size, 1, 'the rest came too soon');
  const bells = ['b1', 'b2', 'b3'].map((n) => [n, player(n, rope)]);
  for (let k = 0; k < 5; k++) for (const [n, p] of bells) send(n, p, { t: 'rope' });
  assert.equal(of(told, 'rope').length, 1);
  assert.deepEqual(of(told, 'rope')[0], { t: 'rope' }, 'no name');
  game.churchLife.restUntil = Date.now() - 1;
  send('b2', bells[1][1], { t: 'rope' });
  assert.equal(of(told, 'rope').length, 2, 'when it has rung out it rings again');
});

test('burnt-out candles go dark for everyone and can be lit again', () => {
  const { game, told, player, send, stand } = setup();
  const anna = player('anna', stand);
  send('anna', anna, { t: 'candle', i: 7 });
  game.churchLife.tick(game, Date.now() + CHURCH_LIFE.burnMs - 1000);
  assert.equal(told.filter((m) => m.out).length, 0);
  game.churchLife.tick(game, Date.now() + CHURCH_LIFE.burnMs + 1);
  assert.deepEqual(told.at(-1), { t: 'candle', out: [7] });
  assert.deepEqual(game.churchLife.list(Date.now()), []);
  anna.nextCandle = 0;
  send('anna', anna, { t: 'candle', i: 7 });
  assert.equal(game.churchLife.burning.size, 1);
});

test('neither from a helicopter: the server refuses them there with everything else', () => {
  assert.ok(HELI_REFUSED.has('candle') && HELI_REFUSED.has('rope'));
});
