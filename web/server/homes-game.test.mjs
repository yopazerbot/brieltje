import assert from 'node:assert/strict';
import test from 'node:test';
import { doorPlace, Game } from './game.mjs';
import { findHome, homeAt, homeOfDoor, WALK_INS } from '../shared/homes.mjs';
import { PORTALS } from '../shared/portals.mjs';
import { brick, friends, home6, house, HAVE_PRIVATE, packs, SKIP } from '../shared/testData.mjs';

// The game server's side of the three code-locked homes (server/homeGate.mjs): doors, panes and standing inside.
function setup() {
  const game = new Game({ session: () => null }, []);
  const sent = [];
  game.send = (_ws, m) => sent.push(m);
  const told = [];
  game.broadcast = (m) => told.push(m);
  const grants = new Set(); // `${key}|${home}`
  game.homes = { granted: (key, id) => grants.has(`${key}|${id}`) };
  const player = (name, x, z, role = 'player') => {
    const p = {
      key: `k-${name}`, role, got: [], ws: { readyState: 1, OPEN: 1, send(d) { p.got.push(JSON.parse(d)); } }, alive: true, state: { x, y: 0, z, yaw: 0, pitch: 0, armed: false, flying: false, w: 'pistol', c: false },
      budget: 100, vbudget: 100, movedAt: Date.now(), warp: 0, stamp: 0, weapons: new Set(['pistol']), nades: [], window: Date.now(), msgs: 0, states: 0, others: 0,
    };
    game.players.set(name, p);
    return p;
  };
  // A door is swung from beside it (server/doorReach.mjs): for that message the sender stands there.
  const send = (name, p, m) => {
    const by = m.t === 'door' && doorPlace(m.id);
    const at = p.state;
    if (by) p.state = { ...at, x: by.x, y: by.y0, z: by.z };
    game.handle(name, p, JSON.stringify(m));
    if (by) p.state = at;
  };
  const step = (name, p, x, z, y = 0) => {
    p.budget = p.vbudget = 100;
    p.movedAt = Date.now() - 1000;
    p.states = 0;
    send(name, p, { t: 'state', x, y, z, yaw: 0, pitch: 0 });
  };
  return { game, sent, told, grants, player, send, step };
}

test('doors of the three homes: only with the right, and nothing is told to the others without it', () => {
  const { game, told, grants, player, send } = setup();
  const a = player('a', 0, 30);
  const b = player('b', 0, 30);
  const admin = player('root', 0, 30, 'admin');
  const door = (p, name, id) => {
    p.nextDoor = 0;
    send(name, p, { t: 'door', id, open: true, dir: 1 });
  };
  const ids = ['house-out-1', 'bungalow-out-1', 'mh-end-front'];
  for (const id of ids) {
    assert.ok(homeOfDoor(id), id);
    door(a, 'a', id);
  }
  assert.equal(told.length + admin.got.length + b.got.length, 0, 'ignored and not sent');
  assert.deepEqual(Object.keys(game.doors), [], 'not even remembered');
  grants.add('k-a|house');
  door(a, 'a', 'house-out-1');
  door(a, 'a', 'bungalow-out-1');
  assert.deepEqual(admin.got.map((m) => m.id), ['house-out-1'], 'the grant is for that one home; the admin hears it');
  assert.equal(b.got.length, 0, 'another session has no grant: it is not told');
  door(admin, 'root', 'bungalow-out-1');
  assert.deepEqual(a.got.map((m) => m.id), [], 'and the grant of the house does not bring the bungalow\'s door states');
  door(b, 'b', 'some-other-door');
  assert.deepEqual(told, [], 'a made-up door is no door: ignored, sent to nobody');
  assert.deepEqual(Object.keys(game.doorsFor(b)), [], 'the welcome of a page without the right lists no home door');
  assert.deepEqual(Object.keys(game.doorsFor(a)).sort(), ['house-out-1']);
  assert.equal(Object.keys(game.doorsFor(admin)).length, 2);
});

test('the inside of a home is never sent to a session without its right: doors, panes, furniture', { skip: SKIP }, () => {
  const { game, grants, player, send, sent } = setup();
  const a = player('a', 0, 30); // no right
  const c = player('c', 0, 30); // the main house's right
  const admin = player('root', 0, 30, 'admin');
  const insideDoor = packs.find((p) => p.id === 'house').doors[0].id;
  const insidePane = packs.find((p) => p.id === 'house').prisms.find((p) => p.m === 'glass')?.glass
    ?? packs.find((p) => p.id === 'house').doors.flatMap((d) => d.panels).find((p) => p.glassNo)?.glassNo;
  assert.ok(Number.isInteger(insidePane));
  grants.add('k-c|house');
  c.nextDoor = 0;
  send('c', c, { t: 'door', id: insideDoor, open: true, dir: 1 });
  c.state.armed = true; // a pane breaks only for an armed player (server/paneReach.mjs)
  send('c', c, { t: 'glass', i: insidePane });
  assert.ok(game.broken.has(insidePane));
  assert.deepEqual(a.got, [], 'nothing about the inside reaches a session without the right');
  assert.deepEqual(admin.got.map((m) => m.t).sort(), ['door', 'glass']);
  // The welcome and a later furniture list: the pieces inside are held back.
  game.furniture.set(1, { id: 1, item: 'sofa', x: 4.5, y: 3.05, z: 5.5, yaw: 0 }); // on the first floor
  game.furniture.set(2, { id: 2, item: 'sofa', x: 4.5, y: -0.1, z: 19, yaw: 0 }); // in the street
  assert.deepEqual(game.furnitureFor(a).map((f) => f.id), [2]);
  assert.deepEqual(game.furnitureFor(c).map((f) => f.id), [1, 2]);
  assert.deepEqual(game.furnitureFor(admin).map((f) => f.id), [1, 2]);
  assert.deepEqual(game.brokenFor(a), []);
  assert.deepEqual(game.brokenFor(c), [insidePane]);
  assert.deepEqual(Object.keys(game.doorsFor(a)), []);
  // A piece placed inside by a session without the right is refused.
  a.state.x = 4.5;
  a.state.z = 5.5;
  a.state.y = 3.05;
  assert.equal(game.spawnSpot(a, { x: 4.5, y: 3.05, z: 5.5 }), null, 'no spawning into the main house');
  c.state.x = 4.5;
  c.state.z = 5.5;
  c.state.y = 3.05;
  assert.ok(game.spawnSpot(c, { x: 4.5, y: 3.05, z: 5.5 }), 'with the right it is allowed');
  // A right given later: the page is told the state of the inside once.
  const before = game.send.length;
  game.homeGranted('k-a', 'house');
  const msg = sent.at(-1);
  assert.equal(msg.t, 'inside');
  assert.deepEqual(msg.doors, { [insideDoor]: true });
  assert.deepEqual(msg.broken, [insidePane]);
  assert.deepEqual(msg.furniture.map((f) => f.id), [1]);
  assert.ok(before >= 0);
});

test("a piece flat on a home's outer wall takes the right to go in, and only whoever has that is told of it", async () => {
  const { game, sent, grants, player } = setup();
  game.auth.store = { addFurniture: async () => 7, setMeta: async () => {} };
  game.rules.spawn = true;
  game.furniture.clear();
  const [x, y, z] = [8.64, 3.05, 6]; // on the first floor of the main house, past the line of its inside (shared/homes.mjs)
  assert.equal(homeAt(x, z, y), null);
  const a = player('a', x - 1, z), c = player('c', x - 1, z); // a has no right, c has
  grants.add('k-c|house');
  a.state.y = c.state.y = y;
  const piece = { op: 'put', item: 'print', x, y, z, yaw: -1.57 };
  await game.furnish('a', a, piece);
  assert.equal(game.furniture.size, 0);
  assert.equal(sent.at(-1).code, 'spawnFar');
  await game.furnish('c', c, piece);
  assert.equal(game.furniture.size, 1);
  assert.deepEqual([a.got.length, c.got.length], [0, 1]);
  assert.deepEqual([game.furnitureFor(a).length, game.furnitureFor(c).length], [0, 1]);
});

test('without the private data a home has a shell only: no inside doors, no inside panes, nothing breaks', () => {
  assert.ok(house.doors.every((d) => /^(house-out|bungalow-out)-\d+$/.test(d.id)) || HAVE_PRIVATE);
});

test('walking into a home: held at the door without the right, free with it', () => {
  const { sent, grants, player, step } = setup();
  const a = player('a', 6, 14); // in front of the main house
  step('a', a, 6, 13);
  assert.equal(a.state.z, 13, 'outside is free');
  step('a', a, 6, 11.5);
  assert.equal(homeAt(6, 11.5, 0), 'house');
  assert.deepEqual([a.state.x, a.state.z], [6, 13], 'held where they were');
  assert.deepEqual(sent.at(-1), { t: 'homelock', id: 'house' }, 'the page is told');
  const n = sent.length;
  step('a', a, 6, 11.4);
  assert.equal(sent.length, n, 'told at most every second and a half');
  grants.add('k-a|house');
  step('a', a, 6, 11.5);
  assert.deepEqual([a.state.x, a.state.z], [6, 11.5], 'with the grant');
  step('a', a, 6, 9);
  assert.equal(a.state.z, 9);
});

test('a code revoked while somebody stands inside: they are put out, not frozen', () => {
  const { game, sent, grants, player, step } = setup();
  grants.add('k-a|bungalow');
  const a = player('a', 85, 188);
  assert.equal(homeAt(85, 188, 0), 'bungalow');
  step('a', a, 85.1, 188);
  assert.equal(homeAt(a.state.x, a.state.z, a.state.y), 'bungalow');
  grants.clear();
  a.nextHomeTell = 0;
  step('a', a, 85.2, 188);
  assert.equal(homeAt(a.state.x, a.state.z, a.state.y), null, 'out');
  const out = PORTALS.find((p) => p.id === 'bungalow').out;
  assert.deepEqual([a.state.x, a.state.z], [out[0], out[1]], 'where the portal brings you out, as the page does');
  assert.deepEqual(sent.at(-1), { t: 'homelock', id: 'bungalow' });
  assert.ok(game.gate.may(a, 'bungalow') === false);
});

test('the admin walks in without a code, and a car or a fast jump gets no way round', () => {
  const { player, step } = setup();
  const root = player('root', 4.5, 14, 'admin');
  step('root', root, 4.5, 11);
  assert.equal(root.state.z, 11);
  const a = player('a', 4.5, 14);
  step('a', a, 4.5, 2); // a jump straight through the house: the speed budget, the footprint and the edge all hold
  assert.equal(homeAt(a.state.x, a.state.z, a.state.y), null);
});

test('the server never respawns or rejoins a player inside a home they have no right to', () => {
  const { game, grants, player } = setup();
  const a = player('a', 4.5, 19);
  for (let k = 0; k < 60; k++) {
    game.respawn('a', a, Date.now());
    assert.equal(homeAt(a.state.x, a.state.z, a.state.y), null, `respawn ${k}`);
  }
  // The teams game: the bungalow's team has only rooms in the bungalow, so it starts outside as well.
  game.modes.teamOf = () => 'bungalow';
  for (let k = 0; k < 30; k++) {
    game.respawn('a', a, Date.now());
    assert.equal(homeAt(a.state.x, a.state.z, a.state.y), null, `team respawn ${k}`);
  }
  grants.add('k-a|bungalow');
  const seen = new Set();
  for (let k = 0; k < 200; k++) {
    game.respawn('a', a, Date.now());
    seen.add(homeAt(a.state.x, a.state.z, a.state.y));
  }
  assert.ok(!seen.has('bungalow'), 'the inside start places are not used: the team starts outside whoever has the right');
  assert.equal(game.gate.mayStand(a, 85, 0, 188), true);
  assert.equal(game.gate.mayStand(player('b', 0, 0), 85, 0, 188), false);
});

test('the roof terrace and the stair are free to walk, the first floor over the carport is not', () => {
  const { sent, player, step } = setup();
  const a = player('a', 1, -2.5);
  for (const [x, z, y] of [[1, -2, 1.2], [1, -1.4, 1.9], [1, -0.8, 2.4], [0.9, -0.2, 2.8], [0.9, 0.2, 2.95], [1, 1, 3.03], [2.5, 2, 3.03], [6, -1.5, 3.03]]) {
    Object.assign(a.state, { x, z, y }); // a step of the stair, then the terrace
    step('a', a, x + 0.1, z, y);
    assert.equal(a.state.x, x + 0.1, `free at ${x},${z},${y}`);
  }
  assert.equal(sent.length, 0, 'never told the home is locked');
  const b = player('b', 2, 11.9);
  b.state.y = 3.05; // up at the first floor's window over the carport: that is the main house
  step('b', b, 2, 11.2, 3.05);
  assert.equal(b.state.z, 11.9, 'held');
});

test('put out: on the ground at the portal, budgets reset, and the others see a jump', () => {
  const { grants, player, step } = setup();
  grants.add('k-a|house');
  const a = player('a', 6, 9);
  step('a', a, 6.1, 9);
  grants.clear();
  const warp = a.warp;
  step('a', a, 6.2, 9);
  const out = PORTALS.find((p) => p.id === 'house').out;
  assert.deepEqual([a.state.x, a.state.z], [out[0], out[1]]);
  assert.ok(Number.isFinite(a.state.y));
  assert.notEqual(a.warp, warp, 'a jump for the others');
  assert.equal(a.budget, 0.5);
});

test('the bungalow\'s team starts on open ground by the bungalow when it has no right inside', () => {
  const { game, player } = setup();
  const a = player('a', 4.5, 19);
  game.modes.teamOf = () => 'bungalow';
  const seen = new Set();
  for (let k = 0; k < 200; k++) {
    game.respawn('a', a, Date.now());
    seen.add(`${a.state.x},${a.state.z}`);
  }
  assert.deepEqual([...seen].sort(), ['80,177', '84,176', '88,177'], 'the three places by the driveway, never the house\'s');
});

test('the end house\'s garden: the server puts a player without the code outside, on the ground only', () => {
  const { game, sent, grants, player, send } = setup();
  const out = PORTALS.find((p) => p.id === 'molenhoek_end').out;
  const ask = (name, p) => { p.nextUnstuck = 0; send(name, p, { t: 'unstuck' }); };
  // The places the reviewer named: the back of the garden, which the portal's straight line from would cross the house.
  for (const [x, z] of [[1512, -350], [1505.2, -346.5], [1500, -344]]) {
    const a = player(`a${x}`, x, z);
    a.state.y = 9.43;
    ask(`a${x}`, a);
    assert.deepEqual([a.state.x, a.state.z], [out[0], out[1]], `put out from ${x},${z}`);
    assert.deepEqual(sent.at(-1), { t: 'unstuck', x: out[0], z: out[1] });
  }
  const n = sent.length;
  const air = player('air', 1512, -350);
  Object.assign(air.state, { y: 9.43, flying: true });
  ask('air', air);
  const roof = player('roof', 1505, -354); // a parachute landing on the end house's roof
  roof.state.y = 15.4;
  ask('roof', roof);
  const house = player('house', 1505, -354); // inside the house itself (not the garden)
  house.state.y = 9.5;
  ask('house', house);
  const far = player('far', 1480, -330);
  far.state.y = 9.43;
  ask('far', far);
  assert.equal(sent.length, n, 'in the air, on the roof, in the house or outside the garden: nothing');
  assert.deepEqual([air.state.x, roof.state.x, house.state.x], [1512, 1505, 1505]);
  grants.add('k-ok|molenhoek_end');
  const ok = player('ok', 1512, -350);
  ok.state.y = 9.43;
  ask('ok', ok);
  assert.equal(ok.state.x, 1512, 'with the code the garden is theirs');
  const rate = player('rate', 1512, -350);
  rate.state.y = 9.43;
  send('rate', rate, { t: 'unstuck' });
  Object.assign(rate.state, { x: 1512, z: -350 });
  send('rate', rate, { t: 'unstuck' });
  assert.equal(rate.state.x, 1512, 'a second ask within a second is ignored');
  assert.ok(game);
});

test('the brick house on Kapellenhoek: doors, panes and standing inside only with its right; put out on its own spot', () => {
  const { game, sent, grants, player, send, step } = setup();
  const H = 'kapellenhoek_home';
  const at = (u, v) => [613.14 + u * -0.26634 + v * 0.96384, -361.86 + u * 0.96384 + v * 0.26634]; // its floor coordinates
  const F = brick.frame.floor;
  const out = findHome(H).out;
  const a = player('a', out[0], out[1]);
  const b = player('b', out[0], out[1]);
  a.state.y = b.state.y = F - 0.4;
  // Its doors: the shell's (and the pack's) are known, refused without the right and told to nobody.
  const door = (p, name, id) => {
    p.nextDoor = 0;
    send(name, p, { t: 'door', id, open: true, dir: 1 });
  };
  const ids = brick.doors.map((d) => d.id);
  assert.ok(ids.includes('kh-home-front') && ids.includes('kh-home-terrace'), ids.join());
  for (const id of ids) door(a, 'a', id);
  assert.deepEqual(Object.keys(game.doors), [], 'not applied');
  assert.equal(b.got.length, 0, 'not told');
  // Its glass: a window and a door's glass, refused without the right.
  const k = WALK_INS[H];
  for (const i of [k.glass, k.glass + 3, k.doorGlass]) {
    a.nextGlass = 0;
    send('a', a, { t: 'glass', i });
  }
  assert.deepEqual(game.brokenFor(a), [], 'nothing broken');
  // Walking in from just outside: the front door, the garage door, the side's sliding door, the terrace glass, the back
  // door, and a window upstairs (a ladder, a jump, flying).
  const walks = [[8, -0.5, 8, 0.6, 0], [13.5, -0.5, 13.5, 0.6, 0.05], [-0.5, 4.2, 0.6, 4.2, 0], [2.9, 9.6, 2.9, 8.5, 0], [10.2, 12, 10.2, 11, 0], [-0.6, 4, 0.6, 4, 2.95], [10, 9.6, 10, 8.4, 2.95]];
  for (const [u0, v0, u, v, dy] of walks) {
    const [x0, z0] = at(u0, v0);
    Object.assign(a.state, { x: x0, z: z0, y: F + dy });
    a.nextHomeTell = 0;
    const [x, z] = at(u, v);
    step('a', a, x, z, F + dy);
    assert.deepEqual([a.state.x, a.state.z], [x0, z0], `held at ${u},${v} +${dy}`);
    assert.deepEqual(sent.at(-1), { t: 'homelock', id: H });
  }
  // Free: on the main roof, the flat roof, the wing's roof, the covered terrace.
  for (const [u, v, dy] of [[8, 4, 5.7], [8, 10, 3.12], [14, 5, 3.6], [2, 10.5, 0]]) {
    const [x, z] = at(u, v);
    Object.assign(a.state, { x: x + 0.5, z, y: F + dy });
    step('a', a, x, z, F + dy);
    assert.deepEqual([a.state.x, a.state.z], [x, z], `free at ${u},${v} +${dy}`);
  }
  // With the right: its doors open (and only its own are told to its holders), standing inside is free.
  grants.add(`k-a|${H}`);
  grants.add(`k-b|house`);
  door(a, 'a', 'kh-home-front');
  assert.equal(game.doors['kh-home-front'], true);
  assert.equal(b.got.filter((m) => m.t === 'door').length, 0, 'the right to another home brings none of its door states');
  const [ix, iz] = at(8, 0.6);
  const [sx, sz] = at(8, -0.5);
  Object.assign(a.state, { x: sx, z: sz, y: F });
  step('a', a, ix, iz, F);
  assert.deepEqual([a.state.x, a.state.z], [ix, iz]);
  // Revoked while inside: put out on the house's own spot, on the ground, as the page does.
  grants.delete(`k-a|${H}`);
  a.nextHomeTell = 0;
  step('a', a, ix + 0.1, iz, F);
  assert.deepEqual([a.state.x, a.state.z], [out[0], out[1]]);
  assert.equal(homeAt(a.state.x, a.state.z, a.state.y), null);
  assert.ok(game.gate.mayStand(a, ix, F, iz) === false && game.gate.mayStand(a, out[0], F, out[1]) === true);
});

test('the friends\' house west of Briel: doors, panes and standing inside only with its right; put out at its portal', () => {
  const { game, sent, grants, player, send, step } = setup();
  const H = 'friends_house';
  const at = (u, v) => [-424.45 + u * -0.932604 + v * 0.360902, -397.09 + u * 0.360902 + v * 0.932604]; // its floor coordinates
  const F = friends.frame.floor;
  assert.equal(findHome(H).out, undefined, 'no spot of its own: its portal brings you out');
  const out = PORTALS.find((p) => p.id === H).out;
  const a = player('a', out[0], out[1]);
  const b = player('b', out[0], out[1]);
  a.state.y = b.state.y = F - 0.2;
  const door = (p, name, id) => {
    p.nextDoor = 0;
    send(name, p, { t: 'door', id, open: true, dir: 1 });
  };
  // Its doors: the shell's four (and the pack's) are known, refused without the right and told to nobody.
  const ids = friends.doors.map((d) => d.id);
  for (const id of ['fh-front', 'fh-side', 'fh-back', 'fh-garden']) assert.ok(ids.includes(id), id);
  for (const id of ids) {
    assert.equal(homeOfDoor(id), H, id);
    door(a, 'a', id);
  }
  assert.deepEqual(Object.keys(game.doors), [], 'not applied');
  assert.equal(b.got.length, 0, 'not told');
  // Its glass: a window and a door's glass, refused without the right.
  const k = WALK_INS[H];
  for (const i of [k.glass, k.glass + 3, k.doorGlass]) {
    a.nextGlass = 0;
    send('a', a, { t: 'glass', i });
  }
  assert.deepEqual(game.brokenFor(a), [], 'nothing broken');
  // Walking in from just outside: the front door, the side door, the sliding door at the back, the garden door, the
  // glass in its left end, and two windows upstairs (a ladder, a jump, flying).
  const walks = [[10.85, 0.9, 10.85, 2, 0], [4.5, 4.7, 4.5, 5.8, 0], [6.3, 12.3, 6.3, 11.2, 0], [13.1, 10.3, 13.1, 9.2, 0], [-0.3, 9.6, 0.9, 9.6, 0], [6.3, 12.3, 6.3, 11.2, 3.15], [18.4, 5, 17.4, 5, 3.15]];
  for (const [u0, v0, u, v, dy] of walks) {
    const [x0, z0] = at(u0, v0);
    Object.assign(a.state, { x: x0, z: z0, y: F + dy });
    a.nextHomeTell = 0;
    const [x, z] = at(u, v);
    step('a', a, x, z, F + dy);
    assert.deepEqual([a.state.x, a.state.z], [x0, z0], `held at ${u},${v} +${dy}`);
    assert.deepEqual(sent.at(-1), { t: 'homelock', id: H });
  }
  // Free: on its flat roof, on the canopy and under it, on the terrace behind.
  for (const [u, v, dy] of [[8, 8, 6], [9, 0.4, 2.85], [5, 3, 0], [6, 13, 0]]) {
    const [x, z] = at(u, v);
    Object.assign(a.state, { x: x + 0.5, z, y: F + dy });
    step('a', a, x, z, F + dy);
    assert.deepEqual([a.state.x, a.state.z], [x, z], `free at ${u},${v} +${dy}`);
  }
  // With the right: its doors open (and only its own are told to its holders), standing inside is free.
  grants.add(`k-a|${H}`);
  grants.add(`k-b|house`);
  door(a, 'a', 'fh-front');
  assert.equal(game.doors['fh-front'], true);
  assert.equal(b.got.filter((m) => m.t === 'door').length, 0, 'the right to another home brings none of its door states');
  const [ix, iz] = at(10.85, 2);
  const [sx, sz] = at(10.85, 0.9);
  Object.assign(a.state, { x: sx, z: sz, y: F });
  step('a', a, ix, iz, F);
  assert.deepEqual([a.state.x, a.state.z], [ix, iz]);
  // Revoked while inside: put out at its portal, as the page does.
  grants.delete(`k-a|${H}`);
  a.nextHomeTell = 0;
  step('a', a, ix + 0.1, iz, F);
  assert.deepEqual([a.state.x, a.state.z], [out[0], out[1]]);
  assert.equal(homeAt(a.state.x, a.state.z, a.state.y), null);
  assert.ok(game.gate.mayStand(a, ix, F, iz) === false && game.gate.mayStand(a, out[0], F, out[1]) === true);
});

test('home 6 on Molenhoek: doors, panes and standing inside only with its right; put out at its portal', () => {
  const { game, sent, grants, player, send, step } = setup();
  const H = 'molenhoek_home';
  const at = (u, v) => [1290.19 + u * -0.99241538 + v * -0.12292967, -415.4 + u * -0.12292967 + v * 0.99241538]; // its floor coordinates
  const F = home6.frame.floor;
  assert.equal(findHome(H).out, undefined, 'no spot of its own: its portal brings you out');
  const out = PORTALS.find((p) => p.id === H).out;
  const a = player('a', out[0], out[1]);
  const b = player('b', out[0], out[1]);
  a.state.y = b.state.y = F - 0.2;
  const door = (p, name, id) => {
    p.nextDoor = 0;
    send(name, p, { t: 'door', id, open: true, dir: 1 });
  };
  // Its doors: the shell's six (and the pack's) are known, refused without the right and told to nobody.
  const ids = home6.doors.map((d) => d.id);
  for (const id of ['mh-home-front', 'mh-home-terrace', 'mh-home-back', 'mh-home-garage-back', 'mh-home-garage-1', 'mh-home-garage-2']) assert.ok(ids.includes(id), id);
  for (const id of ids) {
    assert.equal(homeOfDoor(id), H, id);
    door(a, 'a', id);
  }
  assert.deepEqual(Object.keys(game.doors), [], 'not applied');
  assert.equal(b.got.length, 0, 'not told');
  // Its glass: a window and a door's glass, refused without the right.
  const k = WALK_INS[H];
  for (const i of [k.glass, k.glass + 3, k.doorGlass]) {
    a.nextGlass = 0;
    send('a', a, { t: 'glass', i });
  }
  assert.deepEqual(game.brokenFor(a), [], 'nothing broken');
  // Walking in from just outside: the front door, the sliding door and the back door, a garage door and the garage's
  // glass door, the window in its left end.
  const walks = [[6.86, -0.4, 6.86, 0.9], [3, 9.6, 3, 8.5], [6.27, 9.6, 6.27, 8.5], [16.3, -1.9, 16.3, -0.7], [16.4, 9.6, 16.4, 8.5], [-0.3, 3, 0.9, 3]];
  for (const [u0, v0, u, v] of walks) {
    const [x0, z0] = at(u0, v0);
    Object.assign(a.state, { x: x0, z: z0, y: F });
    a.nextHomeTell = 0;
    const [x, z] = at(u, v);
    step('a', a, x, z, F);
    assert.deepEqual([a.state.x, a.state.z], [x0, z0], `held at ${u},${v}`);
    assert.deepEqual(sent.at(-1), { t: 'homelock', id: H });
  }
  // Free: before the front door, in the conservatory and under the canopy behind, on the roof.
  for (const [u, v, dy] of [[6.86, -1.2, 0], [3, 11, 0], [12, 11, 0], [8, 5, 6.5]]) {
    const [x, z] = at(u, v);
    Object.assign(a.state, { x: x + 0.5, z, y: F + dy });
    step('a', a, x, z, F + dy);
    assert.deepEqual([a.state.x, a.state.z], [x, z], `free at ${u},${v} +${dy}`);
  }
  // With the right: its doors open (and only its own are told to its holders), standing inside is free.
  grants.add(`k-a|${H}`);
  grants.add(`k-b|house`);
  door(a, 'a', 'mh-home-front');
  assert.equal(game.doors['mh-home-front'], true);
  assert.equal(b.got.filter((m) => m.t === 'door').length, 0, 'the right to another home brings none of its door states');
  const [ix, iz] = at(6.86, 0.9);
  const [sx, sz] = at(6.86, -0.4);
  Object.assign(a.state, { x: sx, z: sz, y: F });
  step('a', a, ix, iz, F);
  assert.deepEqual([a.state.x, a.state.z], [ix, iz]);
  // Revoked while inside: put out at its portal, as the page does.
  grants.delete(`k-a|${H}`);
  a.nextHomeTell = 0;
  step('a', a, ix + 0.1, iz, F);
  assert.deepEqual([a.state.x, a.state.z], [out[0], out[1]]);
  assert.equal(homeAt(a.state.x, a.state.z, a.state.y), null);
  assert.ok(game.gate.mayStand(a, ix, F, iz) === false && game.gate.mayStand(a, out[0], F, out[1]) === true);
});

test('the brick house\'s inside doors and their glass reach only those with its right', { skip: SKIP }, () => {
  const { game, grants, player, send } = setup();
  const H = 'kapellenhoek_home';
  const pack = packs.find((p) => p.id === H);
  assert.ok(pack && pack.doors.length > 5);
  const a = player('a', 0, 30); // no right
  const c = player('c', 0, 30); // the brick house's right
  const admin = player('root', 0, 30, 'admin');
  grants.add(`k-c|${H}`);
  const glassy = brick.doors.findIndex((d) => !d.panels.some((p) => p.outside) && d.panels.some((p) => p.glass));
  assert.ok(glassy >= 0, 'an inside door with glass');
  // Its number: the shell's door glass first, then the pack's (src/world/walkIn.ts).
  let n = WALK_INS[H].doorGlass;
  let pane = -1;
  brick.doors.forEach((d, i) => d.panels.forEach((p) => {
    if (!p.glass) return;
    if (i === glassy && pane < 0) pane = n;
    n++;
  }));
  for (const d of pack.doors) {
    c.nextDoor = 0;
    send('c', c, { t: 'door', id: d.id, open: true, dir: 1 });
  }
  c.state.armed = true; // a pane breaks only for an armed player within reach (server/paneReach.mjs): at the house
  Object.assign(c.state, { x: 607.15, z: -355.21 });
  send('c', c, { t: 'glass', i: pane });
  assert.ok(game.broken.has(pane));
  assert.deepEqual(a.got, [], 'nothing about the inside reaches a session without the right');
  assert.equal(admin.got.filter((m) => m.t === 'door').length, pack.doors.length);
  assert.deepEqual(Object.keys(game.doorsFor(a)), []);
  assert.deepEqual(game.brokenFor(a), []);
  assert.deepEqual(game.brokenFor(c), [pane]);
});

test('door ids like toString and hasOwnProperty are no doors: no prototype to hit, and the welcome still serialises', () => {
  const { game, told, player, send } = setup();
  const a = player('a', 0, 30, 'admin');
  for (const id of ['toString', 'hasOwnProperty', 'constructor', 'valueOf', 'house-out-3']) {
    a.nextDoor = 0;
    send('a', a, { t: 'door', id, open: true, dir: 1 });
  }
  assert.deepEqual(told, [], 'no such doors, and the admin\'s house door goes to nobody else (there is nobody else)');
  assert.equal(Object.getPrototypeOf(game.doors), null);
  assert.equal(Object.getPrototypeOf(game.doorDir), null);
  assert.deepEqual(JSON.parse(JSON.stringify(game.doors)), { 'house-out-3': true });
  assert.equal(Object.keys(game.doors).length, 1);
  // A fresh game has none of them before they are sent.
  const fresh = setup().game;
  assert.equal('toString' in fresh.doors, false);
  assert.equal(fresh.doors.__proto__, undefined);
  for (const id of ['__proto__', 'a_b']) {
    a.nextDoor = 0;
    send('a', a, { t: 'door', id, open: true });
  }
  assert.equal(told.length, 0, '__proto__ is not an id');
  assert.equal(Object.keys(game.doors).length, 1);
});

test("an account's lasting access: the welcome and the inside message say so, for that account only", () => {
  const { game, sent } = setup();
  const byAccount = new Set(['k-acc|house']); // server/homes.mjs byAccount
  game.homes = { granted: (key, id) => byAccount.has(`${key}|${id}`), byAccount: (key, id) => byAccount.has(`${key}|${id}`) };
  game.auth = { session: () => null, log: () => {}, addressOf: () => '127.0.0.1' };
  const ws = () => ({ readyState: 1, OPEN: 1, send() {}, on() {}, close() {} });
  game.join(ws(), { username: 'acc', role: 'player', key: 'k-acc' }, { headers: {}, socket: {} });
  const welcome = sent.find((m) => m.t === 'welcome');
  assert.deepEqual([welcome.homes, welcome.accountHomes], [['house'], ['house']]);
  sent.length = 0;
  game.join(ws(), { username: 'gast', role: 'guest', key: 'k-gast' }, { headers: {}, socket: {} });
  assert.deepEqual(sent.find((m) => m.t === 'welcome').accountHomes, [], 'another session: nothing');
  sent.length = 0;
  game.homeGranted('k-acc', 'house');
  assert.equal(sent.find((m) => m.t === 'inside').account, true);
});
