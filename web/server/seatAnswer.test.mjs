import assert from 'node:assert/strict';
import test from 'node:test';
import { Game } from './game.mjs';

// The server's answer to a seat asked for (game.mjs tellThing, src/carSeat.ts). A refusal (too far, a wreck, a fight,
// someone on it already) tells the asker the thing as it is, marked `no: 1`, so the page stops waiting at once instead of
// taking it for news of someone else. Getting off a horse or a bike never waits for the 300 ms, as getting out of a car:
// an 'off' the page sent to give back a saddle it never asked for was dropped, and the saddle stayed.

function setup() {
  let clock = 1_800_000_000_000;
  Date.now = () => clock;
  const game = new Game({ session: () => null, store: { addStats: async () => {}, setMeta: async () => {} }, log: () => {} }, []);
  for (const t of game.timers) clearInterval(t);
  const sent = new Map();
  const told = [];
  game.broadcast = (m) => told.push(structuredClone(m));
  game.send = (ws, m) => sent.get(ws.name)?.push(structuredClone(m));
  game.stampState = () => {};
  const player = (name, at) => {
    const p = {
      ws: { name }, key: `k-${name}`, role: 'player', alive: true, protectedUntil: 0, drop: null, warp: 0, stamp: 0, nextHit: 0,
      state: { x: at.x, y: at.y, z: at.z, yaw: 0, pitch: 0, armed: true, flying: false, w: 'pistol', c: false },
      weapons: new Set(['pistol']), nades: [0, 0], thrown: [], window: clock, msgs: 0, states: 0, others: 0, budget: 0.5, vbudget: 0.5, movedAt: clock,
      hp: 100, score: { kills: 0, deaths: 0, points: 0 }, proto: 2,
    };
    sent.set(name, []);
    game.players.set(name, p);
    return p;
  };
  /** A message from `p` with the flood guard let go; `gate`: the vehicles' 300 ms let go too. */
  const send = (p, m, gate = true) => {
    p.window = clock;
    p.msgs = p.states = p.others = 0;
    if (gate) p.nextCar = 0;
    game.handle(p.ws.name, p, JSON.stringify(m));
  };
  const answers = (p, kind) => sent.get(p.ws.name).filter((m) => m.t === kind);
  return { game, sent, told, player, send, answers, at: (ms) => (clock += ms) };
}

test("a car refused (too far, a wreck) answers the asker with no: 1; a seat granted carries none", () => {
  const s = setup();
  const car = s.game.cars.tesla;
  const far = s.player('far', { x: car.x + 30, y: car.y, z: car.z });
  s.send(far, { t: 'car', op: 'in', id: 'tesla' });
  assert.equal(car.driver, null);
  const [no] = s.answers(far, 'car');
  assert.equal(no?.no, 1, 'too far: the no');
  assert.equal(no.car.id, 'tesla');
  const ann = s.player('ann', { x: car.x - 1.5, y: car.y, z: car.z });
  s.send(ann, { t: 'car', op: 'in', id: 'tesla' });
  assert.equal(car.driver, 'ann');
  const granted = s.told.filter((m) => m.t === 'car').at(-1);
  assert.equal(granted?.car.driver, 'ann');
  assert.equal(granted.no, undefined, 'news for everyone is never a no');
  // A wreck: nobody gets in, and the asker hears no.
  s.send(ann, { t: 'car', op: 'out' });
  s.game.vehicleDamage.out = (kind, id) => kind === 'car' && id === 'tesla';
  const bob = s.player('bob', { x: car.x - 1.5, y: car.y, z: car.z });
  s.send(bob, { t: 'car', op: 'in', id: 'tesla' });
  assert.equal(car.driver, null);
  assert.equal(s.answers(bob, 'car').at(-1)?.no, 1, 'a wreck: the no');
});

test('a horse: someone on it already or too far is a no to the asker; off right after on goes through, on again waits', () => {
  const s = setup();
  const horse = s.game.horses[0];
  Object.assign(horse, { parked: true, rider: null });
  const ann = s.player('ann', { x: horse.x + 1, y: 0, z: horse.z });
  const bob = s.player('bob', { x: horse.x - 1, y: 0, z: horse.z });
  const far = s.player('far', { x: horse.x + 40, y: 0, z: horse.z });
  s.send(far, { t: 'horse', op: 'on', i: horse.i });
  assert.equal(horse.rider, null);
  assert.equal(s.answers(far, 'horse').at(-1)?.no, 1, 'too far');
  s.send(ann, { t: 'horse', op: 'on', i: horse.i }, false);
  assert.equal(horse.rider, 'ann');
  s.send(bob, { t: 'horse', op: 'on', i: horse.i });
  assert.equal(horse.rider, 'ann');
  assert.equal(s.answers(bob, 'horse').at(-1)?.no, 1, 'someone on it already');
  // 100 ms after getting on: off never waits.
  s.at(100);
  s.send(ann, { t: 'horse', op: 'off' }, false);
  assert.equal(horse.rider, null, 'off at once');
  s.send(ann, { t: 'horse', op: 'on', i: horse.i }, false);
  assert.equal(horse.rider, null, 'on again within 300 ms of the last on waits');
  // Off from no horse does nothing, however often.
  for (let i = 0; i < 20; i++) s.send(bob, { t: 'horse', op: 'off' }, false);
  assert.equal(s.game.horseOf('bob'), null);
});
