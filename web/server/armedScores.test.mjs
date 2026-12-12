import assert from 'node:assert/strict';
import test from 'node:test';
import { Game } from './game.mjs';

// The scoreboard's "armed" mark (game.mjs armedScores): every draw or holster sent the whole score list to every page at
// once, so a page flipping 30 times a second sent 30 lists a second to everyone. Now at most four a second for all
// players together; a flip held back goes with the next tick, so the list the pages end with is always the last state.

function setup() {
  let clock = 1_800_000_000_000;
  Date.now = () => clock;
  const game = new Game({ session: () => null, store: { addStats: async () => {}, setMeta: async () => {} }, log: () => {} }, []);
  for (const t of game.timers) clearInterval(t);
  const lists = [];
  game.broadcast = (m) => m.t === 'scores' && lists.push(structuredClone(m.list));
  game.send = () => {};
  game.snapshot = () => {};
  game.stampState = () => {};
  const car = game.cars.tesla; // open ground by the car (as holsterFight.test.mjs)
  const player = (name, dx) => {
    const p = {
      ws: { name }, key: `k-${name}`, role: 'player', alive: true, protectedUntil: 0, drop: null, warp: 0, stamp: 0, nextHit: 0,
      state: { x: car.x + dx, y: car.y, z: car.z + 4, yaw: 0, pitch: 0, armed: false, flying: false, w: 'pistol', c: false },
      weapons: new Set(['pistol']), nades: [0, 0], thrown: [], window: clock, msgs: 0, states: 0, others: 0, budget: 0.5, vbudget: 0.5, movedAt: clock,
      hp: 100, score: { kills: 0, deaths: 0, points: 0 }, proto: 2,
    };
    game.players.set(name, p);
    return p;
  };
  const state = (p, armed, ms) => {
    clock += ms;
    p.window = clock;
    p.msgs = p.states = p.others = 0;
    const s = p.state;
    game.handle(p.ws.name, p, JSON.stringify({ t: 'state', x: s.x, y: s.y, z: s.z, yaw: 0, pitch: 0, armed, w: 'pistol' }));
  };
  return { game, lists, player, state, wait: (ms) => (clock += ms) };
}

test('a page flipping 30 times a second: at most four lists a second, and the last one has the last state', () => {
  const s = setup();
  const ann = s.player('ann', 0);
  s.player('bob', 3);
  for (let i = 0; i < 30; i++) {
    s.state(ann, i % 2 === 0, 33); // drawn, holstered, drawn... ending holstered (i = 29)
    s.game.tick();
  }
  assert.ok(s.lists.length <= 5, `${s.lists.length} lists in a second`);
  s.wait(300);
  s.game.tick(); // the one held back
  const last = s.lists.at(-1).find((e) => e.name === 'ann');
  assert.equal(last.armed, false, 'the pages end with the state as it is');
  assert.equal(s.game.scoresDue, false, 'nothing left waiting');
});

test('one draw after a quiet while is told at once', () => {
  const s = setup();
  const ann = s.player('ann', 0);
  s.state(ann, true, 1000);
  assert.equal(s.lists.length, 1);
  assert.equal(s.lists[0].find((e) => e.name === 'ann').armed, true);
});
