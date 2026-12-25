import assert from 'node:assert/strict';
import test from 'node:test';
import { Game } from './game.mjs';
import { ASSIST, MEND, mend, Wounds } from './wounds.mjs';

// Assists and the slow mending of the team games (server/wounds.mjs): the server's own count, from hits it accepted.

const player = (key, hp = 100) => ({ key, hp, alive: true, score: { points: 0 } });

test('an assist: enough health taken, short enough ago, by someone else than the one who finished it', () => {
  const w = new Wounds();
  const [a, b, c, v] = ['a', 'b', 'c', 'v'].map((k) => player(k));
  const here = new Map([['a', a], ['b', b], ['c', c]]);
  w.hit(v, 'a', a, 20, 0);
  w.hit(v, 'a', a, 15, 1000);
  w.hit(v, 'b', b, ASSIST.least - 1, 1500);
  w.hit(v, 'c', c, 50, 2000);
  assert.deepEqual(w.helpers(v, 'c', here, 2000), ['a'], 'b took too little, c brought them down');
  assert.deepEqual(w.helpers(v, 'c', here, 2000), [], 'paid once');
  w.hit(v, 'a', a, 60, 3000);
  assert.deepEqual(w.helpers(v, 'c', here, 3001 + ASSIST.ms), [], 'too long ago');
});

test('an assist never goes to yourself, to someone new under the name, or for what a fresh start healed', () => {
  const w = new Wounds();
  const [a, v] = ['a', 'v'].map((k) => player(k));
  w.hit(v, 'v', v, 60, 0);
  assert.deepEqual(w.helpers(v, 'x', new Map([['v', v]]), 1), []);
  w.hit(v, 'a', a, 60, 0);
  assert.deepEqual(w.helpers(v, 'x', new Map([['a', player('another session')]]), 1), []);
  w.hit(v, 'a', a, 60, 0);
  w.forget(v);
  assert.deepEqual(w.helpers(v, 'x', new Map([['a', a]]), 1), []);
});

test('mending: only out of the fight, slowly, up to MEND.to, and never the downed', () => {
  const p = { ...player('p', 40), hurtAt: 0, hitAt: 0 };
  let now = 0;
  const run = (ms) => {
    let told = 0;
    for (const end = now + ms; now < end;) if (mend(p, 50, (now += 50))) told++;
    return told;
  };
  run(MEND.after - 50);
  assert.equal(p.hp, 40, 'nothing while the fight is fresh');
  const told = run(1000);
  assert.ok(p.hp >= 40 + MEND.per - 1 && p.hp <= 40 + MEND.per + 1, `about ${MEND.per} in a second: ${p.hp}`);
  assert.ok(told <= 5, `told a few times a second at most: ${told}`);
  p.hitAt = now; // hitting someone counts as fighting too
  const was = p.hp;
  run(MEND.after - 50);
  assert.equal(p.hp, was);
  run(20_000);
  assert.equal(p.hp, MEND.to, 'no further: the first-aid boxes do the rest');
  p.hp = 90;
  run(1000);
  assert.equal(p.hp, 90, 'never down to it');
  Object.assign(p, { hp: 0, alive: false });
  run(20_000);
  assert.equal(p.hp, 0);
});

function setup(kind = 'teams') {
  let clock = 1_800_000_000_000;
  Date.now = () => clock;
  const store = { addStats: async () => {}, setMeta: async () => {}, getMeta: async () => null, addCar: async () => 1, deleteCar: async () => {} };
  const game = new Game({ session: () => null, store, log: () => {}, addressOf: () => '127.0.0.1' }, [], null);
  for (const t of game.timers) clearInterval(t);
  const sent = new Map();
  game.broadcast = () => {};
  game.send = (ws, m) => sent.get(ws?.name)?.push(structuredClone(m));
  for (const n of ['ann', 'bob', 'cid', 'dee']) {
    sent.set(n, []);
    game.join({ name: n, readyState: 1, OPEN: 1, send() {}, on() {}, close() {} }, { username: n, role: 'player', key: `k-${n}` }, { headers: {}, socket: {} });
  }
  if (kind) game.modes.start(kind, 'admin', kind === 'flag' ? 'compact' : undefined);
  for (const [, p] of game.players) Object.assign(p.state, { armed: true }), (p.protectedUntil = 0);
  return { game, sent, p: (n) => game.players.get(n), at: (ms) => (clock += ms), now: () => clock };
}

test('in a game: the helper gets the points and a line, the kill and the team score stay the killer\'s', () => {
  const s = setup();
  const teams = s.game.modes.state.teams;
  const [x, y] = Object.keys(teams).filter((n) => teams[n] === 'house');
  const [v] = Object.keys(teams).filter((n) => teams[n] === 'bungalow');
  s.game.damage(x, s.p(x), v, s.p(v), 60, false, 'rifle', s.now());
  s.at(500);
  s.game.damage(y, s.p(y), v, s.p(v), 60, false, 'rifle', s.now());
  assert.equal(s.p(v).alive, false);
  assert.equal(s.p(x).score.points, ASSIST.points);
  assert.equal(s.p(x).score.kills, 0);
  assert.equal(s.p(y).score.kills, 1);
  assert.equal(s.game.modes.state.score.house, 1);
  assert.deepEqual(s.sent.get(x).filter((m) => m.t === 'assist'), [{ t: 'assist', victim: v, n: ASSIST.points }]);
  assert.equal(s.sent.get(y).filter((m) => m.t === 'assist').length, 0);
});

test('an assist stands beside the kills on every scoreboard and in the team game\'s own counts, the last tag\'s too', () => {
  for (const kind of ['teams', 'flag', null]) {
    const s = setup(kind);
    const teams = s.game.modes.state.teams ?? { ann: 'a', bob: 'a', cid: 'b', dee: 'b' };
    const side = teams.ann;
    const [x, y] = Object.keys(teams).filter((n) => teams[n] === side);
    const [v] = Object.keys(teams).filter((n) => teams[n] !== side);
    if (kind === 'teams') s.game.modes.state.goal = 1; // this tag ends the game: its results have the assist
    s.game.damage(x, s.p(x), v, s.p(v), 60, false, 'rifle', s.now());
    s.game.damage(y, s.p(y), v, s.p(v), 60, false, 'rifle', s.now());
    const of = (n) => s.game.scoreList().find((r) => r.name === n);
    assert.deepEqual([of(x).kills, of(x).assists, of(y).kills, of(y).assists], [0, 1, 1, 0], kind ?? 'free play');
    if (kind === 'flag') assert.deepEqual([s.game.modes.state.f.countOf(x).helps, s.game.modes.state.f.countOf(x).assists], [1, 0], 'at a tag, not at a capture');
    if (kind !== 'teams') continue;
    assert.equal(s.game.modes.state.phase, 'done');
    const r = s.game.modes.view().results;
    assert.deepEqual(r.lines.find((l) => l[0] === x), [x, 'helps', 1]);
    assert.ok(r.awards.some((a) => a.id === 'assist' && a.name === x));
    s.game.freshRound();
    assert.equal(of(x).assists, 0, 'a new round: from nought, as the kills');
  }
});

test('health comes back in the team games only, and the page is told', () => {
  for (const [kind, heals] of [['teams', true], ['flag', true], [null, false]]) {
    const s = setup(kind);
    s.p('ann').hp = 30;
    s.at(MEND.after + 1);
    s.p('ann').hurtAt = s.p('ann').hitAt = 0;
    for (let i = 0; i < 40; i++) {
      s.at(50);
      s.p('ann').protectedUntil = 0;
      s.game.tick();
    }
    assert.equal(s.p('ann').hp > 30, heals, `${kind ?? 'free play'}: ${s.p('ann').hp}`);
    assert.equal(s.sent.get('ann').some((m) => m.t === 'heal'), heals);
  }
});

test('no message from a page gives an assist or health', () => {
  const s = setup();
  s.p('ann').hp = 30;
  s.p('ann').hurtAt = s.now();
  for (const m of [{ t: 'assist', victim: 'bob', n: 50 }, { t: 'heal', hp: 100 }, { t: 'hurt', hp: 100 }]) s.game.handle('ann', s.p('ann'), JSON.stringify(m));
  assert.equal(s.p('ann').hp, 30);
  assert.equal(s.p('ann').score.points, 0);
  assert.equal(s.p('ann').score.assists, 0);
});
