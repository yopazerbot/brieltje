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
