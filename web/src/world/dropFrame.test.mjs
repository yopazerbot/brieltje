import test from 'node:test';
import assert from 'node:assert/strict';
import { filmedFrom, framing, softMax, windFor } from './dropFrame.ts';

const FOV = 72; // the game's own view (weapon.ts baseFov)
const HALF = Math.tan((FOV * Math.PI) / 360);
/** Where a point `up` m over the feet and `back` m towards the camera is in the picture (-1 bottom, 1 top), looked at from `from` rad. */
function seen({ height, dist }, from, up, back = 0) {
  const y = up - height;
  return (y * Math.cos(from) + back * Math.sin(from)) / deep({ height, dist }, from, up, back) / HALF;
}
const deep = ({ height, dist }, from, up, back) => dist - back * Math.cos(from) + (up - height) * Math.sin(from);
/** What of the parachute comes nearest the picture's edges (up, back; measured on the model as world/parachutes.ts flies it): straight, braking, at speed; and its tip in a full turn (and aside). */
const TOPS = [[5.79, 1.85], [5.67, 2.1], [5.9, 1.55]];
const TIP = { aside: 4.03, up: 3.05, back: 0.93 };

test('free fall: the hips are in the middle of the picture, and it backs off the faster you go', () => {
  assert.ok(Math.abs(seen(framing(0, 150), -0.6, 0.95)) < 0.05);
  const flat = framing(0, 150).dist, track = framing(0, 150, 1.6, 1, 0).dist, dive = framing(0, 150, 1.6, 0, 1).dist;
  assert.ok(flat < track && track < dive && dive < flat * 1.4, `${flat} ${track} ${dive}`);
  assert.equal(framing(1, 60, 1.6, 1, 1).dist, framing(1, 60).dist, 'not under the canopy: that has a place of its own');
});

test('under the canopy the figure and the whole canopy are in the picture, about as much above as below', () => {
  const f = framing(1, 40);
  for (const from of [-0.26, -0.16]) {
    const top = Math.max(...TOPS.map((p) => seen(f, from, ...p)));
    const feet = seen(f, from, 0);
    assert.ok(top < 0.97, `top ${top}`);
    assert.ok(feet > -0.97, `feet ${feet}`);
    assert.ok(Math.abs(top + feet) < 0.35, `top ${top}, feet ${feet}`);
  }
});

test('its whole width as well, in a full turn, on every shape of screen', () => {
  for (const aspect of [0.56, 0.75, 1, 1.33, 1.6, 1.78, 2.2]) {
    const f = framing(1, 40, aspect), aside = TIP.aside / deep(f, -0.26, TIP.up, TIP.back) / HALF / aspect;
    assert.ok(aside < 1, `aspect ${aspect}: ${aside}`);
  }
});

test('the framing changes without a jump all the way down', () => {
  let was = framing(1, 60);
  for (let air = 60; air >= 0; air -= 0.05) {
    const now = framing(1, air);
    assert.ok(Math.abs(now.dist - was.dist) < 0.03 && Math.abs(now.height - was.height) < 0.03);
    was = now;
  }
  assert.ok(was.dist < 5 && was.height < 1.5);
});

test('an upright phone films the canopy from further away', () => {
  assert.ok(framing(1, 40, 0.5).dist > 2 * framing(1, 40, 1.8).dist);
  assert.equal(framing(0, 40, 0.5).dist, framing(0, 40, 1.8).dist);
});

test('looking down under the canopy the camera stays below it; looking ahead it films from where you look', () => {
  assert.equal(filmedFrom(-0.2, 1), -0.2);
  assert.ok(filmedFrom(-1.3, 1) > -0.8);
  assert.equal(filmedFrom(-1.3, 0), -1.3);
});

test('softMax is the higher one away from the meeting point, never under it', () => {
  assert.equal(softMax(5, 1, 1), 5);
  assert.equal(softMax(1, 5, 1), 5);
  for (let a = 0; a < 2; a += 0.1) assert.ok(softMax(a, 1, 1) >= Math.max(a, 1));
});

test('the wind grows with the speed and stays within bounds', () => {
  let was = windFor(0, 0, 0);
  assert.equal(was.low + was.high + was.flutter, 0);
  for (let v = 1; v <= 15; v++) {
    const now = windFor(v, 0, 0);
    assert.ok(now.low > was.low && now.high > was.high && now.pitch > was.pitch);
    was = now;
  }
  const most = windFor(100, 0, 1);
  assert.ok(most.low <= 0.5 && most.high <= 0.2 && most.pitch < 1100);
});

test('under the canopy it is quiet and the cloth flutters, more in a turn', () => {
  const fall = windFor(11, 0, 0);
  const glide = windFor(7, 1, 0);
  assert.ok(glide.low < fall.low / 3 && glide.high < fall.high / 5);
  assert.equal(fall.flutter, 0);
  assert.ok(windFor(7, 1, -1).flutter > glide.flutter);
});
