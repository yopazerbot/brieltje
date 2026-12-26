import test from 'node:test';
import assert from 'node:assert/strict';
import { BALLS, HOLES, play, rack } from './pool.mjs';
import { AFTER, AGAIN_MS, FULL, OVER_MS, Pool, rolled, shotOf, shown, WAY, WIN } from './poolGame.mjs';

const hard = { x: WAY, y: -300, v: FULL, top: 0 };
/** Only ball `k` left, a hand's width before a corner pocket, the white behind it on the line. */
const nearly = (g, k = 1) => {
  g.balls.forEach((b, i) => { b.on = !i || i === k; });
  const [hx, hy] = HOLES[5];
  const [dx, dy] = [-0.8, -0.6];
  Object.assign(g.balls[k], { x: hx + dx * 0.16, y: hy + dy * 0.16 });
  Object.assign(g.balls[0], { x: hx + dx * 0.4, y: hy + dy * 0.4 });
  return { x: 0.8, y: 0.6, v: 2, top: -1 }; // struck low: the white stays behind
};

test('a shot out of a message: whole numbers within range, nothing else', () => {
  assert.deepEqual(shotOf(hard), { x: 1, y: -0.03, v: 10, top: 0 });
  for (const bad of [{}, { ...hard, x: '1' }, { ...hard, x: 0.5 }, { ...hard, x: WAY + 1 }, { ...hard, x: 0, y: 0 }, { ...hard, v: 0 }, { ...hard, v: FULL + 1 }, { ...hard, v: NaN }, { ...hard, top: 101 }, { ...hard, top: null }, { ...hard, y: Infinity }]) assert.equal(shotOf(bad), null, JSON.stringify(bad));
});

test('alone: every shot counts, the white down counts for two and comes back', () => {
  const g = new Pool(5);
  assert.equal(g.shoot('a', shotOf(hard), 0), null, 'nobody plays yet');
  g.join('a');
  assert.equal(g.left, BALLS);
  const did = g.shoot('a', shotOf(hard), 1000);
  assert.ok(did && did.t > 1);
  assert.equal(g.players[0].shots, g.scratch ? 2 : 1);
  assert.equal(g.until, 1000 + shown(did.t) * 1000 + AFTER);
  assert.equal(g.shoot('a', shotOf(hard), 1001), null, 'not while the balls roll');
  assert.equal(g.step(1002), false);
  assert.equal(g.step(g.until), true);
  assert.equal(g.shooter, 'a');
  // The white straight into a corner.
  const h = new Pool();
  h.join('a');
  h.balls.forEach((b, i) => { b.on = i < 2; });
  Object.assign(h.balls[1], { x: 0, y: 0 });
  Object.assign(h.balls[0], { x: 0.8, y: 0.315 });
  h.shoot('a', { x: 0.7071, y: 0.7071, v: 1, top: 0 }, 0);
  assert.equal(h.scratch, true);
  assert.equal(h.players[0].shots, 2);
  assert.equal(h.balls[0].on, true);
  assert.ok(h.balls[0].x < -0.5, 'back on its spot');
});

test('two: whoever pots goes on, else the other one; the most balls win', () => {
  const g = new Pool(3);
  g.join('a');
  assert.equal(g.join('b'), true);
  assert.equal(g.join('c'), false, 'full');
  assert.equal(g.shoot('b', shotOf(hard), 0), null, 'not theirs');
  g.shoot('a', { x: 0, y: 1, v: 0.5, top: 0 }, 0); // touches nothing
  g.step(g.until);
  assert.equal(g.shooter, 'b');
  const s = nearly(g);
  g.players[0].balls = 0;
  const did = g.shoot('b', s, 1e5);
  assert.deepEqual(did.down, [1]);
  assert.equal(g.players[1].balls, 1);
  assert.equal(g.over, true);
  assert.equal(g.winner, 'b');
  assert.equal(g.players[1].won, 1);
  assert.equal(g.shooter, null);
  const still = g.until - OVER_MS;
  assert.equal(g.step(still + AGAIN_MS), false, 'it stands as it is');
  assert.equal(g.again('b', still + AGAIN_MS - 1), false, 'not at once');
  assert.equal(g.again('c', still + AGAIN_MS), false, 'nor by someone who does not play');
  assert.equal(g.again('b', still + AGAIN_MS), true);
  assert.equal(g.left, BALLS, 'racked again');
  assert.equal(g.shooter, 'a', 'the other one begins');
  assert.equal(g.again('b', 1e9), false, 'no new game in the middle of one');
});

test('two: with more than half of the balls you have won, whatever still lies there', () => {
  const g = new Pool(3);
  g.join('a');
  g.join('b');
  const s = nearly(g);
  g.balls[2].on = g.balls[3].on = true;
  Object.assign(g.balls[2], { x: -0.9, y: -0.4 });
  Object.assign(g.balls[3], { x: -0.9, y: 0.4 });
  g.players[0].balls = WIN - 1;
  g.players[1].balls = 4;
  g.shoot('a', s, 0);
  assert.equal(g.players[0].balls, WIN);
  assert.equal(g.left, 2);
  assert.deepEqual([g.over, g.winner], [true, 'a']);
  assert.equal(g.step(g.until), true, 'nobody goes on: the table is free');
  assert.deepEqual([g.players, g.left, g.over, g.shooter], [[], BALLS, false, null]);
});

test('alone all of them have to go', () => {
  const g = new Pool(3);
  g.join('a');
  const s = nearly(g);
  g.balls[2].on = true;
  Object.assign(g.balls[2], { x: -0.9, y: -0.4 });
  g.players[0].balls = WIN;
  g.shoot('a', s, 0);
  assert.equal(g.over, false);
});

test('two: the white down gives the other the shot, and nothing counts', () => {
  const g = new Pool(3);
  g.join('a');
  g.join('b');
  nearly(g);
  g.balls[2].on = true;
  Object.assign(g.balls[2], { x: -0.5, y: 0 });
  g.shoot('a', { x: 0.8, y: 0.6, v: 2.4, top: 1 }, 0); // struck high: it follows the ball in
  assert.equal(g.scratch, true);
  assert.equal(g.potted, 1);
  assert.equal(g.players[0].balls, 0);
  g.step(g.until);
  assert.equal(g.shooter, 'b');
});

test('someone goes: the other one plays on; the last one gone, it is racked', () => {
  const g = new Pool(3);
  g.join('a');
  g.join('b');
  g.shoot('a', shotOf(hard), 0);
  g.step(g.until);
  const lies = JSON.stringify(g.balls);
  assert.equal(g.leave('a'), true);
  assert.equal(g.shooter, 'b');
  assert.equal(JSON.stringify(g.balls), lies);
  g.leave('b');
  assert.equal(g.left, BALLS);
  assert.equal(g.shooter, null);
  assert.equal(g.leave('b'), false);
});

test('the state read back is the same, and a page that plays the shot from it ends where the server does', () => {
  const g = new Pool(9);
  g.join('a');
  for (let i = 0; i < 6; i++) {
    const seen = Pool.read(JSON.parse(JSON.stringify(g.state())));
    assert.deepEqual(seen.balls.map((b) => b.on && [b.x, b.y]), g.balls.map((b) => b.on && [Math.round(b.x * 1e5) / 1e5, Math.round(b.y * 1e5) / 1e5]));
    const m = { x: 7000 - i * 1500, y: 3000 * (i % 2 ? 1 : -1), v: 900 - i * 90, top: i * 10 };
    g.balls = seen.balls; // what the server plays from is what it told
    const page = play(seen.balls, shotOf(m));
    const did = g.shoot('a', shotOf(m), 0);
    if (g.scratch) page.balls[0] = did.balls[0]; // back on its spot
    assert.deepEqual(did.down, page.down);
    if (!g.scratch) assert.deepEqual(g.balls, page.balls);
    assert.deepEqual(did.balls, page.balls);
    g.step(Infinity);
  }
  assert.equal(Pool.read(null), null);
  assert.equal(Pool.read({ p: [], b: [] }), null);
});

test('the clock on the screen: as it is at first, quicker when they roll out, and back', () => {
  for (const t of [0, 1, 3.5, 6, 20]) assert.ok(Math.abs(rolled(shown(t)) - t) < 1e-9);
  assert.ok(shown(20) < 12);
});

test('a shot costs the server little', () => {
  const t0 = performance.now();
  let most = 0;
  for (let i = 0; i < 60; i++) {
    const t = performance.now();
    play(rack(i + 1), { x: 1, y: (i - 30) / 400, v: 10, top: 0 });
    most = Math.max(most, performance.now() - t);
  }
  const mean = (performance.now() - t0) / 60;
  assert.ok(mean < 40, `${mean.toFixed(1)} ms on average, ${most.toFixed(1)} at most`);
  console.log(`# a break: ${mean.toFixed(1)} ms on average, ${most.toFixed(1)} at most`);
});
