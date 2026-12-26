// Darts: what a dart counts and how a game of 301 goes (shared/darts.mjs).
import assert from 'node:assert/strict';
import test from 'node:test';
import { AGAIN_MS, CHALK, DARTS, Darts, middleOf, ORDER, OVER_MS, PULL_MS, RINGS, scoreAt, START } from './darts.mjs';

test('the board: 1 to 20 once each, and what every field counts', () => {
  assert.deepEqual([...ORDER].sort((a, b) => a - b), Array.from({ length: 20 }, (_, i) => i + 1));
  for (const n of ORDER) for (const times of [1, 2, 3]) {
    const [x, y] = middleOf(n, times);
    assert.deepEqual(scoreAt(x, y), { n, times, points: n * times }, `${times} x ${n}`);
  }
  assert.equal(scoreAt(0, 0).points, 50);
  assert.equal(scoreAt(0, 12).points, 25);
  assert.equal(scoreAt(0, 60).points, 20, 'the inner field too');
  assert.equal(scoreAt(0, 171).points, 0, 'the black edge');
  assert.equal(scoreAt(400, -300).points, 0);
  // To the right of the 20 comes the 1, to the left the 5; the 6 is at the right, the 3 at the bottom.
  assert.equal(scoreAt(30, 120).n, 1);
  assert.equal(scoreAt(-30, 120).n, 5);
  assert.equal(scoreAt(120, 0).n, 6);
  assert.equal(scoreAt(0, -120).n, 3);
  assert.equal(scoreAt(-120, 0).n, 11);
});

test('alone: three darts a turn, then they are pulled out before you throw again', () => {
  const g = new Darts();
  assert.equal(g.throw('a', 0, 0, 0), null, 'not before you play');
  assert.ok(g.join('a'));
  for (let i = 0; i < DARTS; i++) assert.equal(g.throw('a', ...middleOf(20, 3), 1000).points, 60);
  assert.equal(g.players[0].left, START - 180);
  assert.equal(g.throw('a', 0, 0, 1000), null, 'no fourth dart');
  assert.equal(g.step(1000 + PULL_MS - 1), false);
  assert.equal(g.stuck.length, 3);
  assert.equal(g.step(1000 + PULL_MS), true);
  assert.equal(g.stuck.length, 0);
  assert.equal(g.thrower, 'a');
  assert.deepEqual(g.players[0].chalk, [121]);
});

test('more than you have left: the turn doesn\'t count; exactly 0 wins', () => {
  const g = new Darts();
  g.join('a');
  g.players[0].left = g.players[0].from = 41;
  g.throw('a', ...middleOf(20, 1), 0);
  assert.equal(g.players[0].left, 21);
  g.throw('a', ...middleOf(20, 3), 0);
  assert.ok(g.bust);
  assert.equal(g.players[0].left, 41, 'back to what it was as the turn began');
  assert.equal(g.thrower, null, 'and the turn is over');
  g.step(PULL_MS);
  g.throw('a', ...middleOf(1, 1), PULL_MS);
  g.throw('a', ...middleOf(20, 2), PULL_MS);
  assert.equal(g.players[0].left, 0);
  assert.equal(g.winner, 'a');
  assert.equal(g.players[0].won, 1);
  assert.equal(g.step(PULL_MS + PULL_MS), false, 'it stands as it is');
  assert.equal(g.again('a', PULL_MS + AGAIN_MS - 1), false, 'not by the key that threw the last dart');
  assert.equal(g.again('b', PULL_MS + AGAIN_MS), false, 'nor by someone who does not play');
  assert.ok(g.again('a', PULL_MS + AGAIN_MS));
  assert.equal(g.players[0].left, START);
  assert.equal(g.players[0].won, 1, 'the games won stay');
  assert.equal(g.winner, '');
  assert.equal(g.thrower, 'a');
  assert.equal(g.again('a', 1e6), false, 'no new game in the middle of one');
});

test('a won game that nobody goes on after leaves the board free', () => {
  const g = new Darts();
  g.join('a');
  g.join('b');
  g.players[0].left = 20;
  g.throw('a', ...middleOf(20), 1000);
  assert.equal(g.winner, 'a');
  assert.equal(g.step(1000 + OVER_MS - 1), false);
  assert.ok(g.step(1000 + OVER_MS));
  assert.deepEqual([g.players, g.stuck, g.winner, g.thrower], [[], [], '', null]);
  assert.ok(g.join('c'));
  assert.equal(g.thrower, 'c');
});

test('after a game of two the one who lost begins the next', () => {
  const g = new Darts();
  g.join('a');
  g.join('b');
  g.players[0].left = 20;
  g.throw('a', ...middleOf(20), 0);
  assert.ok(g.again('a', AGAIN_MS));
  assert.equal(g.thrower, 'b');
});

test('two in turns; a third watches; one leaves and the other plays on', () => {
  const g = new Darts();
  g.join('a');
  g.throw('a', ...middleOf(20), 0);
  assert.ok(g.join('b'));
  assert.equal(g.players[0].left, START, 'both from the start');
  assert.equal(g.join('c'), false);
  assert.equal(g.thrower, 'a');
  assert.equal(g.throw('b', 0, 0, 0), null, 'not their turn');
  for (let i = 0; i < 3; i++) g.throw('a', ...middleOf(5), 0);
  g.step(PULL_MS);
  assert.equal(g.thrower, 'b');
  g.throw('b', ...middleOf(7), 0);
  assert.ok(g.leave('b'));
  assert.equal(g.thrower, 'a');
  assert.equal(g.players[0].left, START - 15);
  assert.equal(g.leave('nobody'), false);
  assert.ok(g.leave('a'));
  assert.equal(g.thrower, null);
  assert.equal(g.stuck.length, 0);
});

test('a game that goes on for ever keeps only its last turns', () => {
  const g = new Darts();
  g.join('a');
  for (let turn = 0; turn < 500; turn++) {
    for (let i = 0; i < DARTS; i++) g.throw('a', 0, 400, turn * PULL_MS);
    g.step((turn + 1) * PULL_MS);
  }
  assert.equal(g.players[0].thrown, 1500);
  assert.equal(g.players[0].chalk.length, CHALK);
  assert.ok(JSON.stringify(g.state()).length < 200);
});

test('its state goes over the line and comes back the same', () => {
  const g = new Darts();
  g.join('a');
  g.join('b');
  g.throw('a', 10, -20, 5);
  const back = Darts.read(JSON.parse(JSON.stringify(g.state())));
  assert.deepEqual(back.state(), g.state());
  assert.equal(back.thrower, 'a');
  assert.equal(Darts.read(null), null);
  assert.equal(Darts.read({ p: 3 }), null);
});

test('the sizes are a real board\'s', () => {
  assert.deepEqual(RINGS.treble, [99, 107]);
  assert.deepEqual(RINGS.double, [162, 170]);
});
