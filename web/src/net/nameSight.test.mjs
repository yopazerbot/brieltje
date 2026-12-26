import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NameSight, NAME } from './nameSight.ts';

const EYE = { x: 0, y: 1.7, z: 0 };
/** Plays `ms` at 60 pictures a second with `names` at `where(name, t)`; what `each(t, shares)` gets is each name's share. */
function play(sight, names, where, ms, each = () => {}, from = 0) {
  let shares = {};
  for (let t = from; t <= from + ms; t += 1000 / 60) {
    shares = Object.fromEntries(names.map((n) => [n, sight.share(n, where(n, t), 0, false, t, 1 / 60)]));
    sight.turn(EYE, t);
    each(t, shares);
  }
  return shares;
}
/** A wall along z = 10 from x = `from` to `to`: what a line of sight crosses there. */
const wall = (from, to) => (a, b) => {
  if (b.z <= 10) return true;
  const x = a.x + ((b.x - a.x) * (10 - a.z)) / (b.z - a.z);
  return x < from || x > to;
};

test('an opponent behind a wall has no name, one in the open has', () => {
  const s = new NameSight(wall(-5, 5));
  const end = play(s, ['behind', 'open'], (n) => ({ x: n === 'open' ? 30 : 0, y: 0, z: 20 }), 1500);
  assert.equal(end.behind, 0);
  assert.equal(end.open, 1);
});

test('one who runs past a gap of half a metre does not flash up, one who steps out gets the name within half a second', () => {
  const gap = (a, b) => {
    const x = a.x + ((b.x - a.x) * (10 - a.z)) / (b.z - a.z);
    return x > 2 && x < 2.3;
  };
  let most = 0;
  play(new NameSight(gap), ['a'], (_, t) => ({ x: 6 * (t / 1000), y: 0, z: 20 }), 3000, (_, s) => (most = Math.max(most, s.a)));
  assert.equal(most, 0, 'past a gap');
  let came = 0;
  play(new NameSight(wall(-50, 5)), ['a'], (_, t) => ({ x: t < 1000 ? 0 : 30, y: 0, z: 20 }), 3000, (t, s) => (came ||= s.a > 0.5 ? t : 0));
  assert.ok(came > 1000 && came < 1500, `after ${Math.round(came - 1000)} ms`);
});

test('a pole or slats before someone in sight do not make the name flicker; out of sight for good it goes', () => {
  const slats = (a, b) => Math.floor((b.x + 1000) / 0.6) % 2 === 0;
  let least = 1;
  play(new NameSight(slats), ['a'], (_, t) => ({ x: 1.5 * (t / 1000), y: 0, z: 20 }), 6000, (t, s) => t > 1500 && (least = Math.min(least, s.a)));
  assert.equal(least, 1);
  let gone = 0;
  play(new NameSight(wall(-50, 5)), ['a'], (_, t) => ({ x: t < 1500 ? 30 : 0, y: 0, z: 20 }), 3500, (t, s) => (gone ||= t > 1500 && s.a === 0 ? t : 0));
  assert.ok(gone - 1500 > NAME.LAST_MS - 200 && gone - 1500 < 1000, `after ${Math.round(gone - 1500)} ms`);
});

test('sixteen opponents: at most two looks a picture, everyone in turn, also with 20 pictures a second', () => {
  let rays = 0;
  const looked = {};
  const names = Array.from({ length: 16 }, (_, i) => `p${i}`);
  const s = new NameSight((_, b) => (rays++, (looked[b.x] = (looked[b.x] ?? 0) + 1), true));
  let most = 0;
  let shares = {};
  for (let t = 0; t < 2000; t += 50) {
    shares = Object.fromEntries(names.map((n, i) => [n, s.share(n, { x: i, y: 0, z: 20 }, 0, false, t, 0.05)]));
    const before = rays;
    s.turn(EYE, t);
    most = Math.max(most, rays - before);
  }
  assert.ok(most <= NAME.LOOKS, `${most} looks in one picture`);
  assert.ok(names.every((n) => shares[n] === 1), 'everyone in sight has the name');
  const n = Object.values(looked);
  assert.ok(Math.max(...n) - Math.min(...n) <= 1, `looks a player ${Math.min(...n)} to ${Math.max(...n)}`);
});
