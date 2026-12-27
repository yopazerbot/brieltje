import test from 'node:test';
import assert from 'node:assert/strict';
import { SEAT_WAIT_MS, SUNK_M, SUNK_S, SeatAsk, SeatClock, Sunk, seatStep } from './carSeat.ts';

const news = (o) => ({ driver: false, passenger: false, full: false, ours: true, driving: false, riding: false, waiting: false, ...o });

test('two at once: the passenger waits through the news of the driver and takes the seat it gets', () => {
  // Ben asked; Ann's 'in' came first. The first news (Ann at the wheel) is no answer for Ben: he waits on.
  assert.equal(seatStep(news({ waiting: true })), 'none');
  // The second (Ben beside her): his seat.
  assert.equal(seatStep(news({ passenger: true, full: true, waiting: true })), 'ride');
  // Ann's own: the wheel.
  assert.equal(seatStep(news({ driver: true, waiting: true })), 'drive');
});

test('a seat never asked for, or asked too long ago, is given back; one already taken is left as it is', () => {
  assert.equal(seatStep(news({ driver: true })), 'giveBack');
  assert.equal(seatStep(news({ passenger: true, ours: false })), 'giveBack');
  assert.equal(seatStep(news({ driver: true, driving: true })), 'none');
  assert.equal(seatStep(news({ passenger: true, full: true, riding: true })), 'none');
});

test('the server took the seat back: out; a full car ends the wait; news of other cars changes nothing', () => {
  assert.equal(seatStep(news({ riding: true })), 'out');
  assert.equal(seatStep(news({ driving: true })), 'out');
  assert.equal(seatStep(news({ full: true, waiting: true })), 'stopWaiting');
  assert.equal(seatStep(news({ ours: false, riding: true })), 'none');
  assert.equal(seatStep(news({ ours: false, waiting: false, full: true })), 'none');
});

test('a car ridden in under the ground: out after a second there, never for a moment', () => {
  const s = new Sunk();
  for (let i = 0; i < 50; i++) assert.equal(s.step(1 / 60, SUNK_M - 0.1), false, 'a pond or a dip: no');
  assert.equal(s.step(0.5, SUNK_M + 1), false);
  assert.equal(s.step(0.016, 0), false, 'back up: the clock starts again');
  let out = false;
  let t = 0;
  while (!out && t < 3) {
    out = s.step(1 / 60, SUNK_M + 0.5);
    t += 1 / 60;
  }
  assert.ok(out && Math.abs(t - SUNK_S) < 0.05, `out after ${t.toFixed(2)} s`);
  s.reset();
  assert.equal(s.step(0.1, SUNK_M + 1), false);
});

test("the server's no ends the wait at once; news of someone else does not", () => {
  // Too far, a fight, a wreck: the car as it is, marked no, to the asker alone.
  assert.equal(seatStep(news({ waiting: true, no: true })), 'stopWaiting');
  // The same car without the mark (someone else got in): wait on.
  assert.equal(seatStep(news({ waiting: true })), 'none');
  // A no that comes after the wait: nothing left to end.
  assert.equal(seatStep(news({ no: true })), 'none');
  // Already in it (an 'in' twice): the seat counts, not the no.
  assert.equal(seatStep(news({ driver: true, driving: true, no: true })), 'none');
});

test('a saddle is a car with one seat: yours, someone else first, taken back', () => {
  const saddle = (o) => news({ passenger: false, riding: false, ...o });
  assert.equal(seatStep(saddle({ driver: true, full: true, waiting: true })), 'drive');
  assert.equal(seatStep(saddle({ full: true, waiting: true })), 'stopWaiting', 'someone else rides it');
  assert.equal(seatStep(saddle({ driver: true, full: true })), 'giveBack', 'never asked: an old connection');
  assert.equal(seatStep(saddle({ driving: true })), 'out', 'the server took it back');
  // Someone else got off the horse asked for: no answer yet, wait on (it used to end the wait).
  assert.equal(seatStep(saddle({ waiting: true })), 'none');
});

test('an ask lasts SEAT_WAIT_MS, then the page may ask again', () => {
  const a = new SeatAsk();
  assert.equal(a.of(0), null);
  a.ask(2, 1000);
  assert.ok(a.waits(2, 1000 + SEAT_WAIT_MS - 1));
  assert.ok(!a.waits(1, 1000));
  assert.equal(a.of(1000 + SEAT_WAIT_MS), null, 'no answer in time: a no');
  a.ask('k3', 5000);
  a.end();
  assert.equal(a.of(5001), null);
});

test('a page that stood still just after its ask still takes its seat; one that ran on and heard nothing may ask again', () => {
  const clock = new SeatClock();
  const a = new SeatAsk();
  for (let i = 0; i < 60; i++) clock.frame(1000 / 60);
  a.ask('sp125', clock.now);
  // The car's first drawing holds the page up for four seconds; the answer lay waiting all that time.
  clock.frame(4000);
  const waiting = a.waits('sp125', clock.now);
  assert.ok(waiting);
  assert.equal(seatStep(news({ driver: true, waiting })), 'drive', 'never given back');
  // Frames as usual and no answer: a no after SEAT_WAIT_MS, as before.
  a.ask('sp126', clock.now);
  let ms = 0;
  while (a.of(clock.now) !== null && ms < 5000) {
    clock.frame(1000 / 60);
    ms += 1000 / 60;
  }
  assert.ok(Math.abs(ms - SEAT_WAIT_MS) < 20, `after ${ms.toFixed(0)} ms`);
  const was = clock.now;
  clock.frame(-5);
  assert.equal(clock.now, was, 'never back');
});
