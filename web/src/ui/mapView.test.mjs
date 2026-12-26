import test from 'node:test';
import assert from 'node:assert/strict';
import { easeScale, INDOORS, NORTH, ON_FOOT, pieceFor, roomScale, roomsShown, scaleFor, slackOf } from './mapView.ts';

const across = (scale) => 180 / scale; // m the circle shows

test('in a room it is close, whatever your pace; on foot outside it shows the whole square', () => {
  assert.equal(scaleFor(INDOORS, 0, 0), INDOORS);
  assert.equal(scaleFor(INDOORS, 9, 3), INDOORS);
  for (const pace of [0, 1.4, 3.5, 4.55]) assert.equal(scaleFor(0, pace, 0), ON_FOOT, `${pace} m/s`);
  assert.ok(across(ON_FOOT) > 60 && across(ON_FOOT) < 75);
});

test('a home shows close up, a church most of itself, and its floor is there by the time you are in', () => {
  assert.equal(roomScale(17), INDOORS);
  assert.ok(across(roomScale(45)) >= 44);
  assert.ok(roomScale(200) > ON_FOOT * 1.3, 'never as small as the street');
  for (const room of [roomScale(12), roomScale(200)]) {
    assert.equal(roomsShown(ON_FOOT, room), 0);
    assert.equal(roomsShown(room, room), 1);
    assert.ok(roomsShown(easeScale(ON_FOOT, room, 0.5), room) > 0.95, 'half a second');
  }
});

test('the faster and the higher, the more it shows, in small steps and with an end', () => {
  for (const at of [(i) => scaleFor(0, i / 4, 0), (i) => scaleFor(0, 0, i / 2), (i) => scaleFor(0, i / 4, i / 2)]) {
    let last = at(0);
    for (let i = 1; i <= 200; i++) {
      const s = at(i);
      assert.ok(s <= last, `step ${i}: ${s} after ${last}`);
      assert.ok(last / s < 1.03, `step ${i}: a jump`);
      last = s;
    }
    assert.ok(across(last) > 120 && across(last) < 170, `${across(last)} m`);
  }
  // The faster way to a wide map wins: high and slow shows as much as high alone.
  assert.equal(scaleFor(0, 2, 45), scaleFor(0, 0, 45));
});

test('it gets there, never past it, and just as fast at 30 as at 120 pictures a second', () => {
  for (const [from, to] of [[7, 2.7], [2.7, 7], [2.7, 1.35], [1.35, 2.7]]) {
    let s = from;
    let n = 0;
    while (s !== to && n < 2000) {
      const next = easeScale(s, to, 1 / 60);
      assert.ok(to > from ? next > s && next <= to : next < s && next >= to);
      s = next;
      n++;
    }
    assert.equal(s, to);
    const after = (fps) => {
      let v = from;
      for (let i = 0; i < fps / 2; i++) v = easeScale(v, to, 1 / fps);
      return v;
    };
    assert.ok(Math.abs(after(30) / after(120) - 1) < 1e-6);
  }
  assert.equal(easeScale(0, 2.7, 0.1), 2.7); // the first picture: at once
});

test('a car that brakes for a corner does not pump the map: out quickly, back in slowly', () => {
  const share = (from, to) => Math.log(easeScale(from, to, 0.5) / from) / Math.log(to / from);
  assert.ok(share(2.7, 1.35) > 0.7);
  assert.ok(share(1.35, 2.7) < 0.35);
  assert.ok(share(2.7, 7) > 0.7); // into a room it is quick again
});

test('the piece of ground kept always reaches past the circle, up to where it is drawn again', () => {
  for (const size of [180, 124]) {
    let last = null;
    for (const s of [7, 6, 5.2, 5, 4.9, 4.6, 3, 2.7, 2, 1.8, 1.75, 1.7, 1.4, 1.2, 1.1, 1.3, 1.6, 1.79, 1.85, 2.5, 4.9, 5.05, 5.2, 7]) {
      const p = pieceFor(s, size, last);
      const slack = slackOf(size / 2 / (p.least * 0.94)) - 1;
      assert.ok(p.half - slack >= size / 2 / s, `${size} px at ${s}: ${p.half} m`);
      assert.ok(p.half < 140, 'no larger than it needs to be');
      last = p;
    }
  }
});

test('a scale that hangs about where two pieces meet does not draw them by turns', () => {
  for (const edge of [1.8, 5]) {
    let last = null;
    let changes = 0;
    for (let i = 0; i < 400; i++) {
      const p = pieceFor(edge * (1 + 0.03 * Math.sin(i / 5)), 180, last);
      if (last && p.res !== last.res) changes++;
      last = p;
    }
    assert.ok(changes <= 1, `${edge}: ${changes} times`);
  }
});

test('north is a direction of length one', () => assert.ok(Math.abs(Math.hypot(NORTH.x, NORTH.z) - 1) < 1e-6));
