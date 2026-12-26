// The café's regular as an opponent (shared/regular.mjs): where they aim, that they are never far better or worse than you, and
// that they play by the games' own rules.
import assert from 'node:assert/strict';
import test from 'node:test';
import { Darts, FAR, scoreAt } from './darts.mjs';
import { rack } from './pool.mjs';
import { Pool, shotOf } from './poolGame.mjs';
import { aimAt, FIRST, Regular, REGULAR, shotAt } from './regular.mjs';

/** Dice that always fall the same way. */
const dice = (seed) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
/** A normal spread by those dice. */
const slip = (d) => Math.sqrt(-2 * Math.log(1 - d() * 0.9995)) * Math.cos(2 * Math.PI * d());

test('where a dart is aimed: never at more than is left, and from 40 down at what ends it or leaves one that does', () => {
  for (let left = 1; left <= 301; left++) {
    const { points } = scoreAt(...aimAt(left));
    assert.ok(points > 0 && points <= left, `${left}: ${points}`);
    if (left <= 60) assert.ok(left - points <= 40, `${left}: leaves ${left - points}`);
  }
});

test('they come to whoever is alone, and make room for another player', () => {
  const g = new Darts(), r = new Regular('darts', dice(3));
  assert.equal(r.meet(g), false, 'nobody there');
  g.join('ann');
  assert.ok(r.meet(g));
  assert.deepEqual(g.players.map((p) => p.name), ['ann', REGULAR]);
  assert.equal(g.thrower, 'ann', 'the player begins');
  assert.equal(r.meet(g), false, 'there already');
  assert.ok(r.part(g));
  assert.equal(r.part(g), false);
  g.join('ben');
  assert.equal(r.meet(g), false, 'two of them play already');
});

test('they throw on their own turn only, one dart at a time, with time to walk up to it', () => {
  const g = new Darts(), r = new Regular('darts', dice(5));
  g.join('ann');
  r.meet(g);
  assert.equal(r.act(g, 10_000), null, "ann's turn");
  for (let i = 0; i < 3; i++) g.throw('ann', 0, 0, 10_000 + i);
  assert.equal(r.act(g, 11_000), null, 'her darts are still in');
  g.step(14_000);
  assert.equal(g.thrower, REGULAR);
  assert.equal(r.act(g, 14_000), null);
  assert.equal(r.act(g, 15_500), null, 'on the way to the line');
  const at = [];
  for (let now = 14_000; g.thrower === REGULAR && now < 40_000; now += 50) {
    const a = r.act(g, now);
    if (!a) continue;
    assert.ok(a.every((n) => Number.isInteger(n) && Math.abs(n) <= FAR));
    assert.ok(g.throw(REGULAR, ...a, now));
    at.push(now);
  }
  assert.equal(at.length, 3);
  assert.ok(at[1] - at[0] >= 1400 && at[2] - at[1] >= 1400, String(at));
});

/** `games` of darts one after another with someone whose darts land `off` mm beside where they aim: how many they win. */
function evening(off, games, seed) {
  const d = dice(seed), g = new Darts(), r = new Regular('darts', d);
  let now = 0, won = 0;
  g.join('ann');
  r.meet(g);
  for (let i = 0; i < games; i++) {
    for (let n = 0; !g.winner; n++) {
      assert.ok(n < 20_000, 'it ends');
      g.step((now += 200));
      if (g.thrower === 'ann') g.throw('ann', ...aimAt(g.find('ann').left).map((v) => Math.round(v + slip(d) * off)), now);
      const a = r.act(g, now);
      if (a) g.throw(REGULAR, ...a, now);
    }
    r.act(g, now);
    won += g.winner === 'ann' ? 1 : 0;
    assert.ok(g.again('ann', (now += 2000)));
  }
  return won / games;
}

test('a beginner wins about half of the time, a good player not every time, and it takes no two games to notice', () => {
  const share = (off) => [1, 2, 3, 4, 5, 6].reduce((s, k) => s + evening(off, 40, k * 7919), 0) / 6;
  for (const off of [18, 28]) assert.ok(share(off) > 0.38 && share(off) < 0.68, `${off} mm: ${share(off)}`);
  assert.ok(share(10) < 0.8, String(share(10)));
});

test('better after a game they lost, a little less so after one they won; for somebody else they begin anew', () => {
  const g = new Darts(), r = new Regular('darts', dice(11));
  g.join('ann');
  r.meet(g);
  const end = (name) => {
    g.turn = g.players.findIndex((p) => p.name === name);
    Object.assign(g.players[g.turn], { left: 1, from: 1 });
    g.throw(name, ...aimAt(1).map(Math.round), 1000);
    assert.equal(g.winner, name);
    for (let i = 0; i < 5; i++) r.act(g, 1100); // (counted once)
  };
  end('ann');
  const better = r.skill;
  assert.ok(better > FIRST.darts && better < FIRST.darts + 0.2);
  g.fresh(0);
  r.act(g, 2000);
  end(REGULAR);
  assert.ok(r.skill < better);
  g.empty();
  g.join('ben');
  r.meet(g);
  assert.equal(r.skill, FIRST.darts);
});

test('pool: into the rack to begin with, then a ball that goes; every shot is one a page could send', () => {
  const first = shotAt(rack(5));
  assert.ok(first.x > 0.9 && first.v > 5, 'hard along the table');
  let [shots, down] = [0, 0];
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    const g = new Pool(seed), r = new Regular('pool', dice(seed * 101));
    g.join('ann');
    r.meet(g);
    let now = 0;
    for (let n = 0; n < 60 && !g.over; n++) {
      Object.assign(g, { turn: 1, until: 0 });
      assert.equal(r.act(g, now), null, 'a look first');
      const m = r.act(g, (now += 6000));
      const s = shotOf(m);
      assert.ok(s, JSON.stringify(m));
      const had = g.find(REGULAR).balls;
      assert.ok(g.shoot(REGULAR, s, now));
      shots++;
      down += g.find(REGULAR).balls - had;
      now += 60_000;
    }
    assert.ok(g.over, 'they get there');
  }
  assert.ok(down / shots > 0.25 && down / shots < 0.75, `${down} balls in ${shots} shots`);
});

test('pool: the way they stand for it follows from the balls alone', () => {
  const g = new Pool(9);
  assert.deepEqual(shotAt(g.balls), shotAt(g.balls.map((b) => ({ ...b }))));
  const one = g.balls.map((b, i) => ({ ...b, on: i < 2 }));
  Object.assign(one[0], { x: 0, y: 0 });
  Object.assign(one[1], { x: 0.5, y: 0.25 });
  const s = shotAt(one);
  assert.ok(s.ease > 0 && Math.abs(Math.hypot(s.x, s.y) - 1) < 1e-9 && s.x > 0 && s.y > 0);
});
