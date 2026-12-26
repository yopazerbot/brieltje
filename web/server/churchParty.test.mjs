// The hidden party in the church on the server (server/toyTables.mjs, server/host.mjs): who may pull its lever, from where
// and how often, who hears of it, how it ends, who may dance there, and that only the host can keep it shut.
// Run: node --test server/churchParty.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import { DANCERS } from '../shared/danceFloor.mjs';
import { CHOIR, CHURCH_AT, CHURCH_FLOOR, CHURCH_HEARD, CHURCH_SWITCH, DROP_MS, EMPTY_MS, floorAt, greetsAt, jesusAt, toMap } from '../shared/churchParty.mjs';
import { PARTY_MS, PULL_MS } from '../shared/party.mjs';
import { Host } from './host.mjs';
import { ToyTables } from './toyTables.mjs';

const at = (u, n, y = floorAt(u)) => {
  const [x, z] = toMap(u, n);
  return { x, z, y: CHURCH_AT.ground + y, yaw: 0 };
};
/** Everyone named behind the altar, but those with a place [u, n] of their own. */
function setUp(...names) {
  const sent = [];
  const game = {
    players: new Map(), modes: { active: false }, driving: new Set(), host: { churchShut: false },
    onFoot(n) { return !this.driving.has(n); },
    send(ws, msg) { sent.push({ to: ws, ...msg }); },
  };
  for (const n of names) {
    const [name, u, v] = Array.isArray(n) ? n : [n, 10.2, 0.7];
    game.players.set(name, { ws: name, alive: true, state: at(u, v) });
  }
  const toys = new ToyTables(game);
  const say = (n, m, now) => toys.hear(n, game.players.get(n), { t: 'toy', at: CHURCH_SWITCH.id, do: 'party', ...m }, now);
  const dance = (n, m, now) => toys.hear(n, game.players.get(n), { t: 'toy', at: CHURCH_FLOOR.id, ...m }, now);
  const move = (n, u, v, y) => Object.assign(game.players.get(n).state, at(u, v, y));
  return { game, toys, say, dance, move, take: () => sent.splice(0) };
}

test('the lever turns it on and off for everyone in the church and on the square, and nobody further', () => {
  const { say, take, toys, game } = setUp('ann', ['ben', -8, 0], ['cis', -17 - 45, 0], ['dee', -CHURCH_HEARD - 12, 0]);
  assert.ok(say('ann', { on: 1 }, 10_000));
  assert.deepEqual(take(), ['ann', 'ben', 'cis'].map((to) => ({ to, t: 'toy', at: 'church-party', s: { p: [], ms: 0, h: 0 }, e: ['ann'] })));
  Object.assign(game.players.get('dee').state, at(-30, 2, 0));
  toys.tick(20_000);
  assert.deepEqual(take().filter((m) => m.to === 'dee').map((m) => m.s.ms), [10_000], 'who comes later hears how long it has been on');
  assert.equal(say('ann', { on: 1 }, 21_000), false, 'on already');
  assert.ok(say('ann', { on: 0 }, 23_000));
  assert.deepEqual(take().map((m) => [m.to, m.s.ms]), [['ann', -1], ['ben', -1], ['cis', -1], ['dee', -1]]);
});

test('everybody near it hears every four seconds how far it is: a page that was busy as it began catches up', () => {
  const { say, take, toys } = setUp('ann', ['ben', -8, 0], ['dee', -CHURCH_HEARD - 12, 0]);
  say('ann', { on: 1 }, 10_000);
  take();
  for (let now = 10_050; now <= 22_100; now += 50) toys.tick(now);
  const said = take();
  const heard = [0, ...said.filter((m) => m.to === 'ben').map((m) => m.s.ms), 12_100];
  assert.ok(heard.length > 4 && heard.every((ms, i) => !i || (ms > heard[i - 1] && ms - heard[i - 1] <= 4000)), heard.join(' '));
  assert.ok(said.every((m) => m.to !== 'dee' && !m.e), 'nobody further, and nobody is said to have pulled it');
  say('ann', { on: 0 }, 23_000);
  take();
  for (let now = 23_050; now < 40_000; now += 50) toys.tick(now);
  assert.deepEqual(take(), [], 'and no more once it is over');
});

test('position forgery: only from behind the altar, on foot, alive, on the choir\'s floor, and in free play', () => {
  const { say, take, move, game } = setUp('ann');
  const p = game.players.get('ann');
  let now = 10_000;
  const no = (why) => assert.equal(say('ann', { on: 1 }, (now += 2000)), false, why);
  for (const [u, n, why] of [[8.5, 0.7, 'before the altar'], [9.45, 2.3, 'beside it'], [12.6, 0.8, 'at the wall behind it'], [10.2, -0.9, 'at its other end'], [-5, 0, 'from the nave'], [-40, 0, 'from the square']]) {
    move('ann', u, n);
    no(why);
  }
  move('ann', 10.2, 0.7, CHOIR + 6);
  no('over it');
  move('ann', 10.2, 0.7);
  for (const k of ['flying', 'chute']) {
    p.state[k] = true;
    no(k);
    p.state[k] = false;
  }
  p.alive = false;
  no('down');
  p.alive = true;
  game.driving.add('ann');
  no('driving');
  game.driving.clear();
  game.modes.active = true;
  no('while a game is on');
  game.modes.active = false;
  assert.equal(take().length, 0, 'nobody heard a thing');
  assert.ok(say('ann', { on: 1 }, (now += 2000)));
});

test('parameter tampering: on is 0 or 1, and nothing else is asked of a lever', () => {
  const { say, take, toys, game } = setUp('ann');
  let now = 10_000;
  for (const on of [true, false, 2, -1, 0.5, NaN, '1', null, undefined, {}, [1]]) assert.equal(say('ann', { on }, (now += 2000)), false, String(on));
  for (const m of [{ do: 'join' }, { do: 'leave' }, { do: 'dance', d: 1 }, { do: 'notes', v: [60, 50, 0] }, { do: 'rods', f: 1, v: [0] }, { do: 'dart', x: 0, y: 0 }]) assert.equal(say('ann', m, (now += 2000)), false, m.do);
  for (const id of ['church-party ', 'CHURCH-PARTY', '__proto__', 'constructor', 7, null, ['church-party']]) assert.equal(toys.hear('ann', game.players.get('ann'), { t: 'toy', at: id, do: 'party', on: 1 }, (now += 2000)), false, String(id));
  // What a page says of who is greeted, of how long it has been on, of a place: not looked at.
  assert.ok(say('ann', { on: 1, ms: 200_000, h: ['ann', 0], x: 1, z: 2 }, (now += 2000)));
  assert.deepEqual(take(), [{ to: 'ann', t: 'toy', at: 'church-party', s: { p: [], ms: 0, h: 0 }, e: ['ann'] }]);
});

test('flooding and griefing: one pull in three seconds, whoever pulls; the refused ones are heard by nobody', () => {
  const { say, take } = setUp('ann', 'ben', 'cis');
  let went = 0, first = 0, last = 0;
  for (let t = 10_000, i = 0; t < 40_000; t += 35, i++) {
    if (!say(['ann', 'ben', 'cis'][i % 3], { on: Math.floor(i / 2) % 2 }, t)) continue;
    went++;
    if (last) assert.ok(t - last >= PULL_MS, `${t - last} ms`);
    first ||= t;
    last = t;
  }
  assert.ok(went >= 5 && went <= 30_000 / PULL_MS + 1, `${went} times in 30 s`);
  assert.equal(take().length, went * 3, 'one message each for those that went over');
});

test('it ends by itself, when a game starts, and a minute after the last one left', () => {
  const { say, take, toys, game, move } = setUp('ann', ['ben', -30, 0]);
  const run = (from, to) => {
    for (let t = from; t < to; t += 50) toys.tick(t);
  };
  assert.ok(say('ann', { on: 1 }, 10_000));
  move('ann', 10.2, 2);
  take();
  run(10_050, 10_000 + PARTY_MS);
  assert.deepEqual(take().filter((m) => m.s.ms < 0), []);
  toys.tick(10_000 + PARTY_MS);
  assert.deepEqual(take().map((m) => [m.to, m.s.ms]), [['ann', -1], ['ben', -1]]);
  // A game that starts.
  move('ann', 10.2, 0.7);
  assert.ok(say('ann', { on: 1 }, 400_000));
  take();
  game.modes.active = true;
  toys.tick(400_050);
  assert.deepEqual(take().map((m) => m.s.ms), [-1, -1]);
  game.modes.active = false;
  // Everybody out: `ben` on the square doesn't count, nor somebody on the roof, nor who is down.
  assert.ok(say('ann', { on: 1 }, 500_000));
  take();
  move('ann', 0, 0, 14);
  let ended = 0;
  for (let t = 500_050; !ended && t < 600_000; t += 50) {
    toys.tick(t);
    if (take().some((m) => m.s.ms === -1)) ended = t;
  }
  assert.ok(Math.abs(ended - 500_000 - EMPTY_MS) <= 150, `${ended - 500_000} ms`);
});

test('he greets who the server has near him: everybody sees the same one, and no page can ask for it', () => {
  const ms = greetsAt(0), j = jesusAt(ms, {});
  const { say, take, toys, game } = setUp('ann', ['ben', 0, 0]);
  assert.ok(say('ann', { on: 1 }, 10_000));
  Object.assign(game.players.get('ben').state, { x: j.x + 1, z: j.z, y: j.y });
  take();
  for (let t = 10_050; t < 10_000 + ms + 500; t += 50) toys.tick(t);
  const said = take().filter((m) => m.at === 'church-party' && m.s.h); // (before it only how far it is)
  assert.deepEqual(said.map((m) => [m.to, m.s.h]), [['ann', ['ben', 0]], ['ben', ['ben', 0]]]);
});

test('dancing: from the first beat, in the church, where the server has them; it ends with the party', () => {
  const { say, dance, take, toys, game, move } = setUp('ann', ['ben', -4, 0.3], ['cis', -30, 0], ['dee', 2, -9.5]);
  assert.equal(dance('ben', { do: 'join', d: 2 }, 9000), false, 'no party');
  assert.ok(say('ann', { on: 1 }, 10_000));
  assert.equal(dance('ben', { do: 'join', d: 2 }, 12_000), false, 'it is dark still');
  toys.tick(10_000 + DROP_MS);
  assert.equal(dance('cis', { do: 'join', d: 2 }, 17_000), false, 'on the square');
  assert.equal(dance('dee', { do: 'join', d: 2 }, 17_000), false, 'outside the wall');
  for (const d of [-1, 8, 1.5, '2', null, undefined]) assert.equal(dance('ben', { do: 'join', d }, 17_000 + Math.random()), false, String(d));
  take();
  const was = { ...game.players.get('ben').state };
  assert.ok(dance('ben', { do: 'join', d: 2, x: 9, z: 9 }, 18_000));
  const row = take()[0].s.p[0];
  assert.deepEqual([row[0], row[1], row[2], row[3], row[6]], ['ben', 2, Math.round(was.x * 100), Math.round(was.z * 100), -1], 'their own place, and no guest is called over');
  for (let t = 18_050; t < 25_000; t += 50) toys.tick(t);
  assert.equal(toys.tables.get(CHURCH_FLOOR.id).game.players[0].guest, -1);
  assert.ok(dance('ben', { do: 'dance', d: 5 }, 25_000));
  move('ben', -4, 2);
  toys.tick(25_050);
  assert.equal(toys.tables.get(CHURCH_FLOOR.id).game.players.length, 0, 'who walks off is out');
  move('ben', -4, 0.3);
  assert.ok(dance('ben', { do: 'join', d: 1 }, 26_000));
  move('ann', 10.2, 0.7);
  assert.ok(say('ann', { on: 0 }, 27_000));
  toys.tick(27_050);
  assert.equal(toys.tables.get(CHURCH_FLOOR.id).game.players.length, 0);
  // No more than DANCERS at once.
  const many = setUp('ann', ...Array.from({ length: DANCERS + 2 }, (_, i) => [`p${i}`, -12 + i, 0]));
  many.say('ann', { on: 1 }, 10_000);
  many.toys.tick(17_000);
  assert.equal(Array.from({ length: DANCERS + 2 }, (_, i) => many.dance(`p${i}`, { do: 'join', d: 0 }, 17_100)).filter(Boolean).length, DANCERS);
});

test('the host keeps it shut: a party ends, a pull is refused, only whoever pulls hears of it, once a second at most', () => {
  const { say, take, toys, game } = setUp('ann', ['ben', 0, 0]);
  assert.ok(say('ann', { on: 1 }, 10_000));
  take();
  game.host.churchShut = true;
  toys.tick(11_000);
  assert.deepEqual(take().map((m) => m.s.ms), [-1, -1]);
  let told = 0;
  for (let t = 20_000; t < 30_000; t += 20) {
    assert.equal(say('ann', { on: 1 }, t), false);
    for (const m of take()) {
      assert.deepEqual(m, { to: 'ann', t: 'toy', at: 'church-party', s: { p: [], ms: -1, h: 0 }, shut: 1 });
      told++;
    }
  }
  assert.ok(told > 0 && told <= 11, `${told} answers in 10 s`);
  toys.tick(31_000);
  assert.equal(toys.party.on, false);
  game.host.churchShut = false;
  assert.ok(say('ann', { on: 1 }, 40_000));
  // A room of its own (Zombies) has no host.
  game.host = null;
  assert.ok(say('ann', { on: 0 }, 44_000));
});

test('broken access control: only the host page\'s own action changes it, on or off and nothing else', () => {
  const host = Object.create(Host.prototype);
  Object.assign(host, { actions: [], churchShut: false, game: {}, resolve: (n) => n, where: () => null });
  for (const on of [0, 1, 'false', null, undefined, {}, []]) {
    host.actions = [];
    assert.equal(host.act('host', { op: 'churchParty', on }).code, 'badValue', String(on));
    assert.equal(host.churchShut, false);
  }
  host.actions = [];
  assert.deepEqual(host.act('host', { op: 'churchParty', on: false }), { ok: true });
  assert.equal(host.churchShut, true);
  assert.deepEqual(host.act('host', { op: 'churchParty', on: true }), { ok: true });
  assert.equal(host.churchShut, false);
  let refused = 0;
  for (let i = 0; i < 40; i++) refused += host.act('host', { op: 'churchParty', on: !!(i % 2) }).code === 'tooFast' ? 1 : 0;
  assert.ok(refused >= 30, 'ten a second');
  // Nothing a player's page sends reaches it: no message of the game names it (server/game.mjs).
  const { say, game } = setUp('ann');
  game.host.churchShut = true;
  for (const m of [{ do: 'churchParty', on: true }, { op: 'churchParty', on: true }, { do: 'party', on: 1, shut: 0, churchShut: false }]) assert.equal(say('ann', m, 1000 + Math.random()), false);
  assert.equal(game.host.churchShut, true);
});
