import assert from 'node:assert/strict';
import test from 'node:test';
import { Game } from './game.mjs';

// A rocket in flight when a game starts (game.mjs rocket, epoch): its blast checked only that no round was over, so a
// rocket fired just before the host's game began hurt players in the new game. Now it lands only in the game or round it
// was fired in, and never while shooting is off (a party game, the host's freeze).

function setup() {
  const game = new Game({ session: () => null, store: { addStats: async () => {}, setMeta: async () => {} }, log: () => {} }, []);
  for (const t of game.timers) clearInterval(t);
  game.broadcast = () => {};
  game.send = () => {};
  const blasts = [];
  game.blast = (name, at, w) => blasts.push({ name, w });
  const car = game.cars.tesla; // open ground by the car (as holsterFight.test.mjs)
  const p = {
    ws: { name: 'ann' }, key: 'k-ann', role: 'admin', alive: true, protectedUntil: 0, drop: null, warp: 0, stamp: 0, nextHit: 0,
    state: { x: car.x, y: car.y, z: car.z + 4, yaw: 0, pitch: 0, armed: true, flying: false, w: 'bazooka', c: false },
    weapons: new Set(['pistol', 'bazooka']), nades: [0, 0], thrown: [], hp: 100, score: { kills: 0, deaths: 0, points: 0 }, proto: 2,
  };
  game.players.set('ann', p);
  // A target 3.2 m away: the rocket flies 0.1 s (32 m/s).
  const fire = () => {
    p.nextRocket = 0;
    game.rocket('ann', p, { tx: p.state.x + 3.2, ty: p.state.y + 1.5, tz: p.state.z }, Date.now());
  };
  return { game, p, blasts, fire, flight: () => new Promise((r) => setTimeout(r, 200)) };
}

test('a rocket lands as before when nothing changed while it flew', async () => {
  const s = setup();
  s.fire();
  await s.flight();
  assert.equal(s.blasts.length, 1);
});

test('a new round or a game started while it flew: it lands in nothing', async () => {
  const s = setup();
  s.fire();
  s.game.newRound(null);
  await s.flight();
  assert.equal(s.blasts.length, 0, 'a new round');
  s.fire();
  s.game.modes.begin('teams', 'ann'); // the host's or the admin's game starts
  await s.flight();
  assert.equal(s.blasts.length, 0, 'a game started');
});

test('the host froze everyone while it flew: it lands in nothing', async () => {
  const s = setup();
  s.p.role = 'guest';
  s.fire();
  s.game.host.frozen = { text: '' };
  await s.flight();
  assert.equal(s.blasts.length, 0);
  s.game.host.frozen = null;
  s.fire();
  await s.flight();
  assert.equal(s.blasts.length, 1, 'unfrozen: as before');
});
