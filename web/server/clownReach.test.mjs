import assert from 'node:assert/strict';
import test from 'node:test';
import { CAT_SLACK } from '../shared/cats.mjs';
import { Game, SHOT_REACH } from './game.mjs';

// A clown or a strongman a page says it hit (game.mjs clownInReach): only within a shot's reach of where the server has the
// shooter, or, a plain clown, within the radius of the blast the server set off for them; and never from the school grounds.
// Before, one anywhere on the map went down (hit forgery).

function setup() {
  let clock = 1_800_000_000_000;
  Date.now = () => clock;
  const game = new Game({ session: () => null, store: { addStats: async () => {}, setMeta: async () => {} }, log: () => {} }, []);
  for (const t of game.timers) clearInterval(t);
  const told = [];
  game.broadcast = (m) => told.push(structuredClone(m));
  game.send = () => {};
  const p = {
    ws: { name: 'ann' }, key: 'k-ann', role: 'player', alive: true, protectedUntil: 0, drop: null, warp: 0, stamp: 0,
    state: { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, armed: true, flying: false, w: 'rifle', c: false },
    weapons: new Set(['pistol', 'rifle']), nades: [0, 0], thrown: [], window: clock, msgs: 0, states: 0, others: 0, budget: 0.5, vbudget: 0.5, movedAt: clock,
    hp: 100, score: { kills: 0, deaths: 0, points: 0 }, proto: 2,
  };
  game.players.set('ann', p);
  game.clowns.clear();
  const add = (id, kind) => game.clowns.set(id, game.character(id, 20, 0, 30, kind)).get(id);
  const clown = add(1, 'clown');
  const strongman = add(2, 'strongman');
  const ground = strongman.brain.y;
  /** ann stands `d` metres east of them (`up` higher) and says she hit `id` with `w`. */
  const from = (d, id, w = 'rifle', up = 0) => {
    clock += 5000;
    Object.assign(p.state, { x: 20 + d, y: ground + up, z: 30 });
    Object.assign(p, { window: clock, msgs: 0, others: 0, nextCat: 0, nextBrute: 0 });
    game.handle('ann', p, JSON.stringify({ t: 'clownhit', id, w }));
  };
  return { game, p, told, clown, strongman, from, now: () => clock, downs: () => told.filter((m) => m.t === 'clownhit').length };
}

test('a plain clown falls to a shot from within reach, never from across the map or high over him', () => {
  const s = setup();
  s.from(500, 1);
  s.from(SHOT_REACH + CAT_SLACK + 1, 1);
  s.from(0, 1, 'rifle', SHOT_REACH + CAT_SLACK + 1);
  assert.equal(s.downs(), 0);
  assert.equal(s.clown.until, 0, 'he stands');
  s.from(SHOT_REACH - 5, 1); // as far as a page's shot goes
  assert.equal(s.downs(), 1);
  assert.ok(s.clown.until > s.now());
});

test('caught in a blast: within its radius of the one the server set off for this player, a moment ago', () => {
  const s = setup();
  s.from(500, 1, 'grenade');
  assert.equal(s.downs(), 0, 'no blast of theirs: a claim');
  s.p.lastBlast = { x: 22, y: 0, z: 30, at: s.now() + 5000, w: 'bazooka' };
  s.from(500, 1, 'grenade');
  assert.equal(s.downs(), 0, 'another weapon than the blast\'s');
  s.p.lastBlast.at = s.now() + 1000;
  s.from(500, 1, 'bazooka');
  assert.equal(s.downs(), 0, 'too long ago');
  s.p.lastBlast.at = s.now() + 5000;
  s.from(500, 1, 'bazooka');
  assert.equal(s.downs(), 1, 'a rocket\'s own blast, far from who fired it');
});

test('a strongman loses health from within reach only', () => {
  const s = setup();
  const { hp } = s.strongman.brain;
  s.from(500, 2);
  assert.equal(s.strongman.brain.hp, hp, 'not from across the map');
  s.p.lastBlast = { x: 22, y: 0, z: 30, at: s.now() + 5000, w: 'bazooka' };
  s.from(500, 2);
  assert.equal(s.strongman.brain.hp, hp, 'nor by a blast near him: the server works those out itself');
  s.from(60, 2);
  assert.ok(s.strongman.brain.hp < hp);
});

test('nobody shoots a clown from the school grounds, nor out of a drop', () => {
  const s = setup();
  s.game.calm = () => true;
  s.from(10, 1);
  assert.equal(s.downs(), 0);
  delete s.game.calm;
  s.from(10, 1);
  assert.equal(s.downs(), 1);
});
