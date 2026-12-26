import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { doorPlace, Game } from './game.mjs';

// The doors of the hall beside the school, on the game server (26 Dec 2026): public, as the cafés'. The school is a team's base, so
// in Zombies and in the games of two teams its outer doors are shut, whatever a page asks (a page that says they are open: a forged
// message); whoever is still in there gets out.
const DATA = JSON.parse(readFileSync(new URL('../shared/lan_hall.json', import.meta.url), 'utf8'));
const IDS = DATA.doors.map((d) => d.id), OUTER = DATA.doors.filter((d) => d.panels.some((p) => p.outside)).map((d) => d.id), INNER = IDS.filter((id) => !OUTER.includes(id));
function setup() {
  const game = new Game({ session: () => null }, []);
  game.homes = { granted: () => false };
  const player = (name, role = 'guest') => {
    const p = {
      key: `k-${name}`, role, got: [], ws: { readyState: 1, OPEN: 1, send(d) { p.got.push(JSON.parse(d)); } }, alive: true, state: { x: 480, y: 6, z: -806, yaw: 0, pitch: 0, armed: false, flying: false, w: 'pistol' },
      budget: 100, vbudget: 100, movedAt: Date.now(), warp: 0, stamp: 0, weapons: new Set(['pistol']), nades: [], window: Date.now(), msgs: 0, states: 0, others: 0,
    };
    game.players.set(name, p);
    return p;
  };
  const door = (name, p, id, open = true) => {
    p.nextDoor = 0;
    p.got.length = 0;
    game.handle(name, p, JSON.stringify({ t: 'door', id, open, dir: 1 }));
    return p.got.filter((m) => m.t === 'door').at(-1) ?? null; // an answer comes only when it isn't done
  };
  return { game, player, door };
}
/** `p` stands `m` m before that door, out of doors (or in: under 0). */
const goTo = (p, id, m = 0.6) => {
  const { a, b, outside = 1 } = DATA.doors.find((d) => d.id === id).panels[0], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  Object.assign(p.state, { x: (a[0] + b[0]) / 2 - ((b[1] - a[1]) / len) * outside * m, y: doorPlace(id).y0, z: (a[1] + b[1]) / 2 + ((b[0] - a[0]) / len) * outside * m });
};

test('with no game on, a guest opens every door of the hall and the others are told; made-up ids are ignored', () => {
  const { game, player, door } = setup();
  const guest = player('guest'), other = player('other', 'player');
  assert.ok(OUTER.length >= 1 && INNER.length >= 1);
  for (const id of IDS) {
    goTo(guest, id);
    assert.equal(door('guest', guest, id), null, id);
    assert.equal(game.doors[id], true, id);
  }
  assert.deepEqual(other.got.filter((m) => m.t === 'door').map((m) => m.id), IDS);
  const kept = JSON.stringify(game.doors);
  for (const id of ['veer-nosuch', 'veer-', 'veer-FRONT', `${OUTER[0]}x`]) door('guest', guest, id);
  assert.equal(JSON.stringify(game.doors), kept);
  game.hallTick(Date.now());
  assert.equal(JSON.stringify(game.doors), kept, 'they stay as they are');
});

test('from too far off none of them opens', () => {
  const { game, player, door } = setup();
  const guest = player('guest');
  for (const id of OUTER) {
    goTo(guest, id, 9);
    door('guest', guest, id);
    assert.notEqual(game.doors[id], true, id);
  }
});

test('in Zombies and the games of two teams its outer doors fall shut, and no page opens them from outside', () => {
  for (const kind of ['zombies', 'teams', 'flag']) {
    const { game, player, door } = setup();
    const guest = player('guest'), other = player('other', 'player');
    for (const id of OUTER) goTo(guest, id), door('guest', guest, id);
    other.got.length = 0;
    game.modes.state.kind = kind;
    game.hallTick(Date.now());
    for (const id of OUTER) assert.equal(game.doors[id], false, `${kind}: ${id} falls shut`);
    assert.deepEqual(other.got.filter((m) => m.t === 'door').map((m) => [m.id, m.open]), OUTER.map((id) => [id, false]), 'everyone is told');
    for (const id of OUTER) {
      goTo(guest, id);
      assert.equal(door('guest', guest, id).open, false, `${kind}: ${id} stays shut, and the page is told so`);
      assert.equal(game.doors[id], false);
    }
    game.modes.state.kind = null;
    goTo(guest, OUTER[0]);
    door('guest', guest, OUTER[0]);
    assert.equal(game.doors[OUTER[0]], true, 'after the game it opens again');
  }
});

test('who is still in there gets out during such a game, and the door falls shut behind them', () => {
  const { game, player, door } = setup();
  const guest = player('guest');
  game.modes.state.kind = 'zombies';
  const id = OUTER[0], now = Date.now();
  goTo(guest, id, -0.6);
  door('guest', guest, id);
  game.hallTick(now + 1000);
  assert.equal(game.doors[id], true, 'time to go through');
  game.hallTick(now + 60000);
  assert.equal(game.doors[id], false);
});

test("its panes don't break: the school's grounds are free of shooting", () => {
  const { game, player } = setup();
  const guest = player('guest', 'player');
  guest.state.armed = true;
  goTo(guest, OUTER[0], 2);
  for (const i of [15000, 15003, 15500]) game.handle('guest', guest, JSON.stringify({ t: 'glass', i }));
  assert.equal(game.broken.size, 0);
});
