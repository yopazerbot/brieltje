// The clock all players share, on a page that was busy as it joined (src/net/serverTime.ts).
import test from 'node:test';
import assert from 'node:assert/strict';
import { ServerTime } from './serverTime.ts';

const SERVER = 1_798_000_000_000; // the server's clock as this page's says 0

/** A page whose clocks are set as the game's are; `ping` is sent at `sent` and read `late` ms after. */
function page(readLate) {
  const time = new ServerTime();
  let gap = SERVER + 1000 - (1000 + readLate);
  time.welcome(SERVER + 1000, 1000 + readLate);
  const sets = [];
  return {
    sets,
    off: () => Math.round(gap - SERVER), // how far its clock is from the server's
    ping(sent, late, server = SERVER) {
      const now = time.heard(server + sent, sent + late);
      if (now !== null) sets.push(now), (gap = now - (sent + late));
    },
  };
}

test('a page that stood still as it joined is right after the first ping that comes in time', () => {
  const p = page(1400);
  assert.equal(p.off(), -1400);
  p.ping(3000, 900); // still loading
  assert.equal(p.off(), -900);
  p.ping(5000, 12);
  assert.equal(p.off(), -12);
});

test('a steady page is left alone, however the pings come', () => {
  const p = page(15);
  for (let i = 1; i < 200; i++) p.ping(1000 + i * 2000, 8 + ((i * 37) % 50));
  assert.deepEqual(p.sets, [], 'never set again: nothing jumps');
});

test('a stall in play, or a slow stretch, does not put it back', () => {
  const p = page(15);
  for (let i = 1; i < 20; i++) p.ping(1000 + i * 2000, i > 8 ? 300 : 10);
  assert.deepEqual(p.sets, []);
});

test("the server's own clock was set: followed, both ways", () => {
  const p = page(10);
  p.ping(3000, 10, SERVER + 5000);
  assert.equal(p.off(), 4990);
  for (let i = 2; i < 8; i++) p.ping(1000 + i * 2000, 10, SERVER - 5000);
  assert.equal(p.off(), -5010);
});

test('a ping before any welcome sets nothing', () => assert.equal(new ServerTime().heard(SERVER, 0), null));
