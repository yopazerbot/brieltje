// Where another player comes to a stand is known as they are drawn there (net/track.ts rests, for the feet: net/swat.ts HALT).
import test from 'node:test';
import assert from 'node:assert/strict';
import { Track, netClock } from './track.ts';

test('coming to a stand: the newest state is no further on', () => {
  netClock.reset();
  const track = new Track([false, false, false], 5);
  assert.equal(track.rests(), null);
  const out = [0, 0, 0];
  for (let i = 0; i <= 10; i++) track.push(1000 + i * 50, [i * 0.12, 0, 0], null); // jogging
  track.at(1400, out);
  assert.equal(track.rests(), null, 'still going');
  track.push(1550, [1.3, 0, 0], null); // slowing down
  assert.equal(track.rests(), null);
  netClock.tick(1620, 0);
  track.push(1600, [1.303, 0, 0], null);
  track.at(1470, out);
  assert.ok(out[0] < 1.2, 'drawn 13 cm before it');
  assert.equal(track.rests(), null, 'perhaps turning back: the next tick tells');
  netClock.tick(1670, 50);
  assert.deepEqual(track.rests(), [1.303, 0, 0]);
  track.push(1650, [1.5, 0, 0], null); // on again
  assert.equal(track.rests(), null);
  // Creeping is no standing, however far apart the states are.
  for (let i = 1; i < 5; i++) track.push(1650 + i * 200, [1.5 + i * 0.05, 0, 0], null);
  netClock.tick(2600, 1000);
  assert.equal(track.rests(), null);
});

test('a moment on: the newest state and how fast it goes there, as long as it is newer than what is drawn', () => {
  netClock.reset();
  const track = new Track([false, false, true, false], 5, [0, 1]), out = [0, 0, 0], drawn = [0, 0, 0, 0], way = [0, 0];
  assert.equal(track.next(out, way), false, 'nobody yet');
  netClock.tick(1000, 0);
  track.push(1000, [1, 2, 0, 0], null);
  assert.equal(track.next(out, way), false, 'one state goes nowhere');
  track.push(1050, [1.1, 2, 0.3, 0], null);
  track.push(1100, [1.2, 1.85, 0.6, 0], null);
  track.at(1060, drawn);
  assert.equal(track.next(out, way), true);
  assert.deepEqual(out, [1.2, 1.85, 0.6], 'as much of it as is asked for');
  assert.ok(Math.abs(way[0] - 2) < 1e-6 && Math.abs(way[1] + 3) < 1e-6, `${way} m/s`);
  track.at(1100, drawn);
  assert.equal(track.next(out, way), false, 'it is drawn there');
  track.at(1130, drawn);
  assert.equal(track.next(out, way), false, 'and carried on past it');
  track.push(1150, [1.2, 1.85, 0.6, 0], null); // it stands
  assert.equal(track.next(out, way), true);
  assert.deepEqual(way, [0, 0]);
  netClock.reset(); // another server's clock: nothing is known
  assert.equal(track.next(out, way), false);
});
