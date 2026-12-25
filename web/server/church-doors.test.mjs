import assert from 'node:assert/strict';
import test from 'node:test';
import { doorPlace, Game } from './game.mjs';
import { homeOfDoor } from '../shared/homes.mjs';
import { arenaOf } from '../shared/arenas.mjs';

// The church's doors on the game server (24 Dec 2026): public, each message held to the same checks as the two cafés'
// (server/keet-doors.test.mjs, server/sparrenhof-doors.test.mjs): only ids that exist, from beside the door
// (server/doorReach.mjs), at a pace.
function setup() {
  const game = new Game({ session: () => null }, []);
  game.homes = { granted: () => false };
  const player = (name, x, z, role = 'guest') => {
    const p = {
      key: `k-${name}`, role, got: [], ws: { readyState: 1, OPEN: 1, send(d) { p.got.push(JSON.parse(d)); } }, alive: true, state: { x, y: 6, z, yaw: 0, pitch: 0, armed: false, flying: false, w: 'pistol' },
      budget: 100, vbudget: 100, movedAt: Date.now(), warp: 0, stamp: 0, weapons: new Set(['pistol']), nades: [], window: Date.now(), msgs: 0, states: 0, others: 0,
    };
    game.players.set(name, p);
    return p;
  };
  const from = (name, p, id, open) => {
    p.nextDoor = 0;
    game.handle(name, p, JSON.stringify({ t: 'door', id, open, dir: 1 }));
  };
  const door = (name, p, id, open) => {
    const by = doorPlace(id);
    if (by) Object.assign(p.state, { x: by.x, y: by.y0, z: by.z });
    from(name, p, id, open);
  };
  return { game, player, door, from };
}
const IDS = ['church-front', 'church-porch', 'church-tower', 'church-sacn', 'church-sacs'];

test('a guest shuts and opens every door of the church, and every other page is told; an id that only looks like one is ignored', () => {
  const { game, player, door } = setup();
  const guest = player('guest', 535, -735);
  const other = player('other', 537, -737, 'player');
  for (const id of IDS) {
    assert.equal(homeOfDoor(id), null, id);
    door('guest', guest, id, false);
    door('guest', guest, id, true);
  }
  assert.deepEqual(other.got.filter((m) => m.t === 'door').map((m) => `${m.id} ${m.open}`), IDS.flatMap((id) => [`${id} false`, `${id} true`]));
  assert.deepEqual(Object.keys(game.doorsFor(other)).sort(), [...IDS].sort(), 'a page that joins later is told their states');
  other.got.length = 0;
  const before = JSON.stringify(game.doors);
  for (const id of ['church-nosuch', 'church-front-x', 'church-', 'church-FRONT', 'church', '__proto__']) door('guest', guest, id, false);
  assert.deepEqual(other.got, []);
  assert.equal(JSON.stringify(game.doors), before);
});

test('from the churchyard only the door beside you swings: not the sacristies\' at the other end, not from the roof', () => {
  const { game, player, from } = setup();
  const front = doorPlace('church-front');
  const p = player('p', front.x, front.z);
  p.state.y = front.y0;
  for (const id of ['church-sacn', 'church-sacs']) from('p', p, id, true);
  assert.deepEqual(Object.keys(game.doors), []);
  p.state.y = front.y0 + 12.4; // the walk on the roof
  from('p', p, 'church-front', false);
  assert.deepEqual(Object.keys(game.doors), []);
  p.state.y = front.y0;
  from('p', p, 'church-front', false);
  assert.deepEqual({ ...game.doors }, { 'church-front': false });
});

test("Zombies at the church: the server's grid has its doors, and a zombie's shove at a shut one is told to every page", () => {
  const { game, player, door } = setup();
  const g = game.zombieGround(arenaOf('church'));
  for (const id of IDS) assert.ok(g.doors.some((d) => d.id === id), id);
  assert.equal(g.doorOpen('church-front'), true, 'the way in stands open before anyone touched it');
  assert.equal(g.doorOpen('church-sacn'), false);
  const guest = player('guest', 535, -735);
  door('guest', guest, 'church-front', false);
  assert.equal(g.doorOpen('church-front'), false);
  guest.got.length = 0;
  game.zombieDoor('church-front', 1);
  assert.equal(g.doorOpen('church-front'), true);
  assert.deepEqual(guest.got.filter((m) => m.t === 'door').map((m) => [m.id, m.open]), [['church-front', true]]);
});
