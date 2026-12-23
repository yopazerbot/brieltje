import test from 'node:test';
import assert from 'node:assert/strict';
import { siderealAt, skyward, starsOn } from './nightStars.ts';

const SOUTH = [0.665617623, -0.746292959];
const EAST = [-0.746292959, -0.665617623];
/** Height and compass bearing (degrees, from north by east) of a direction in the model. */
const place = ([x, y, z]) => {
  const [e, s] = [x * EAST[0] + z * EAST[1], x * SOUTH[0] + z * SOUTH[1]];
  return { up: (Math.asin(y) * 180) / Math.PI, az: ((Math.atan2(e, -s) * 180) / Math.PI + 360) % 360 };
};

test('the Pole Star stands in the north, as high as the latitude, whatever the date', () => {
  for (const [m, d] of [[1, 5], [4, 20], [8, 1], [12, 23]]) {
    const p = place(skyward(2.53, 89.26, siderealAt(2026, m, d)));
    assert.ok(Math.abs(p.up - 51) < 1 && Math.min(p.az, 360 - p.az) < 1.5, JSON.stringify(p));
  }
});

test('two days before Christmas at ten Orion climbs in the south-east; in July he is gone and Vega is high', () => {
  const winter = siderealAt(2026, 12, 23);
  const belt = place(skyward(5.6, -1.2, winter));
  assert.ok(belt.up > 20 && belt.up < 40 && belt.az > 120 && belt.az < 160, JSON.stringify(belt));
  const summer = siderealAt(2026, 7, 15);
  assert.ok(place(skyward(5.6, -1.2, summer)).up < 0);
  assert.ok(place(skyward(18.616, 38.78, summer)).up > 60);
});

test('about a thousand stars, all above the horizon, the same every time', () => {
  const a = starsOn(2026, 12, 23);
  const n = a.look.length / 2;
  assert.ok(n > 900 && n < 1500, `${n}`);
  for (let i = 0; i < n; i++) {
    assert.ok(a.at[i * 3 + 1] > 0);
    assert.ok(Math.abs(Math.hypot(a.at[i * 3], a.at[i * 3 + 1], a.at[i * 3 + 2]) - 1) < 1e-5);
  }
  assert.deepEqual(starsOn(2026, 12, 23), a);
  const few = starsOn(2026, 12, 23, 4.4).look.length / 2; // a phone's
  assert.ok(few > 300 && few < n * 0.6, `${few}`);
});
