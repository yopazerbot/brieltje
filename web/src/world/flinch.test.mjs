// node --test src/world/flinch.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { Flinch, HIT, packSpot, partAt, partHit, PERSON, skeletonOf, strengthOf } from './flinch.ts';

// A plain standing figure of 1.75 m, its left at +x, looking at +z.
const BONES = [
  ['Root', -1, 0, 0, 0], ['Hips', 0, 0, 0.95, 0], ['Spine', 1, 0, 1.05, 0], ['Chest', 2, 0, 1.25, 0], ['Neck', 3, 0, 1.48, 0], ['Head', 4, 0, 1.56, 0.02],
  ['Shoulder.L', 3, 0.05, 1.42, 0], ['UpperArm.L', 6, 0.19, 1.42, 0], ['LowerArm.L', 7, 0.22, 1.14, 0], ['Hand.L', 8, 0.23, 0.9, 0.05],
  ['Shoulder.R', 3, -0.05, 1.42, 0], ['UpperArm.R', 10, -0.19, 1.42, 0], ['LowerArm.R', 11, -0.22, 1.14, 0], ['Hand.R', 12, -0.23, 0.9, 0.05],
  ['UpperLeg.L', 1, 0.1, 0.9, 0], ['LowerLeg.L', 14, 0.1, 0.5, 0.02], ['Foot.L', 15, 0.1, 0.09, 0],
  ['UpperLeg.R', 1, -0.1, 0.9, 0], ['LowerLeg.R', 17, -0.1, 0.5, 0.02], ['Foot.R', 18, -0.1, 0.09, 0],
];
const names = BONES.map((b) => b[0]);
const s = skeletonOf(names, BONES.map((b) => b[1]));
const at = Float32Array.from(BONES.flatMap((b) => b.slice(2)));
const out = new Float32Array(names.length * 12);
const deg = 180 / Math.PI;
/** Where a point fixed to a bone is now. */
const moved = (f, bone, p) => {
  f.moves(s, at, out);
  const o = names.indexOf(bone) * 12;
  return [0, 1, 2].map((i) => out[o + i * 4] * p[0] + out[o + i * 4 + 1] * p[1] + out[o + i * 4 + 2] * p[2] + out[o + i * 4 + 3]);
};
const joint = (n) => BONES[names.indexOf(n)].slice(2);
/** How far over the trunk is (degrees, towards +z ahead and +x to its left), hips to neck. */
const over = (f) => { const h = moved(f, 'Hips', joint('Hips')), n = moved(f, 'Neck', joint('Neck')); return [Math.atan2(n[2] - h[2], n[1] - h[1]) * deg, Math.atan2(n[0] - h[0], n[1] - h[1]) * deg]; };
/** The way the chest faces (degrees to its left). */
const faces = (f) => { const a = moved(f, 'Chest', [0, 1.3, 0]), b = moved(f, 'Chest', [0, 1.3, 1]); return Math.atan2(b[0] - a[0], b[2] - a[2]) * deg; };
const FRONT = [0, 0, -1]; // a shot from in front goes back
const run = (f, t, see) => { for (let i = 0; i < Math.round(t * 60); i++) { f.step(1 / 60); see?.(i / 60); } };
const hit = (f, p, d = FRONT, where = 'body', strength = 1) => { const part = partHit(s, at, p, d, where); f.hit(s, at, part, p, d, strength); return part; };

test('a skeleton is known by its bones, whatever the loader made of their names', () => {
  assert.ok(s);
  assert.deepEqual([s.hips, s.head, s.upper, s.foot], [1, 5, [7, 11], [16, 19]]);
  assert.ok(skeletonOf(names.map((n) => n.replace('.', '') + '_3'), BONES.map((b) => b[1])));
  assert.equal(skeletonOf(names.filter((n) => n !== 'Hand.L'), BONES.slice(1).map(() => -1)), null);
});

test('the part a shot meets follows from its line through the wide hit box', () => {
  assert.equal(partHit(s, at, [0.02, 1.6, 0.2], FRONT, 'head'), 'head');
  assert.equal(partHit(s, at, [0.03, 1.35, 0.22], FRONT, 'body'), 'chest');
  assert.equal(partHit(s, at, [-0.02, 1.08, 0.22], FRONT, 'body'), 'belly');
  assert.equal(partHit(s, at, [0.21, 1.3, 0.22], FRONT, 'body'), 'armL');
  assert.equal(partHit(s, at, [-0.22, 1.05, 0.22], FRONT, 'body'), 'armR');
  assert.equal(partHit(s, at, [0.08, 0.6, 0.22], FRONT, 'legs'), 'legL');
  assert.equal(partHit(s, at, [-0.12, 0.3, 0.22], FRONT, 'legs'), 'legR');
  assert.equal(partHit(s, at, [0.27, 1.35, 0], [-1, 0, 0], 'body'), 'armL', 'from its left the arm on that side is met first');
});

test('a chest hit takes the trunk back along the shot and it is up again within a second', () => {
  const f = new Flinch();
  assert.ok(f.still);
  assert.equal(hit(f, [0, 1.38, 0.22]), 'chest');
  let most = 0, late = 0;
  run(f, 0.9, (t) => { const [z] = over(f); most = Math.min(most, z); if (t > 0.65) late = Math.max(late, Math.abs(z)); });
  assert.ok(most < -6 && most > -20, `back ${most.toFixed(1)} degrees`);
  assert.ok(late < 1.5, `still ${late.toFixed(1)} degrees over after 0.65 s`);
  run(f, 1.5);
  assert.ok(f.still);
  assert.ok(Math.abs(over(f)[0]) < 0.3);
});

test('a hit off the middle turns the shoulders, each side its own way', () => {
  const turn = (x) => { const f = new Flinch(); f.hit(s, at, 'chest', [x, 1.38, 0.2], FRONT, 1); let most = 0; run(f, 0.3, () => { const a = faces(f); if (Math.abs(a) > Math.abs(most)) most = a; }); return most; };
  assert.ok(turn(0.13) > 8 && turn(0.13) < 30, `its left shoulder back: ${turn(0.13).toFixed(1)}`);
  assert.ok(turn(-0.13) < -8, `its right shoulder back: ${turn(-0.13).toFixed(1)}`);
  assert.ok(Math.abs(turn(0)) < 0.5);
});

test('the feet stay where they stood while the hips are pushed and go down', () => {
  for (const [part, p] of [['chest', [0.05, 1.4, 0.2]], ['belly', [0, 1.05, 0.2]]]) {
    const f = new Flinch();
    f.hit(s, at, part, p, FRONT, 2);
    let far = 0, low = 0;
    run(f, 0.8, () => { for (const n of ['Foot.L', 'Foot.R']) { const a = joint(n), b = moved(f, n, a); far = Math.max(far, Math.hypot(a[0] - b[0], a[2] - b[2])); low = Math.min(low, b[1] - a[1]); } });
    assert.ok(far < 0.03, `${part}: a foot went ${(far * 100).toFixed(1)} cm`);
    assert.ok(low > -0.015, `${part}: a foot went ${(-low * 100).toFixed(1)} cm into the ground`);
  }
});

test('a head hit snaps the head back, far more than the body', () => {
  const f = new Flinch();
  hit(f, [0, 1.62, 0.17], FRONT, 'head');
  let head = 0, body = 0;
  run(f, 0.3, () => { const a = moved(f, 'Head', [0, 1.6, 0]), b = moved(f, 'Head', [0, 1.8, 0]); head = Math.min(head, Math.atan2(b[2] - a[2], b[1] - a[1]) * deg); body = Math.min(body, over(f)[0]); });
  assert.ok(head < -20 && head > -55, `head ${head.toFixed(0)}`);
  assert.ok(body > -10, `body ${body.toFixed(0)}`);
});

test('a belly hit folds it over the shot, whichever side it comes from', () => {
  for (const d of [FRONT, [0, 0, 1]]) {
    const f = new Flinch();
    f.hit(s, at, 'belly', [0, 1.05, 0], d, 1);
    let most = 0, hips = 0;
    run(f, 0.35, () => { const [z] = over(f); if (Math.abs(z) > Math.abs(most)) most = z; hips = Math.max(hips, Math.abs(moved(f, 'Hips', joint('Hips'))[2])); });
    assert.ok(most * d[2] < -7, `the shoulders come towards the shot: ${most.toFixed(1)}`);
    assert.ok(hips > 0.02 && hips < 0.08);
  }
});

test('a leg that is hit gives: the hips down and over to that side, its foot off the ground', () => {
  for (const [part, side] of [['legL', 1], ['legR', -1]]) {
    const f = new Flinch();
    f.hit(s, at, part, [side * 0.1, 0.5, 0.2], FRONT, 1);
    let down = 0, tilt = 0, up = 0, other = 0;
    const [mine, else_] = side > 0 ? ['Foot.L', 'Foot.R'] : ['Foot.R', 'Foot.L'];
    run(f, 0.35, () => { down = Math.max(down, 0.95 - moved(f, 'Hips', joint('Hips'))[1]); tilt = Math.max(tilt, over(f)[1] * side); up = Math.max(up, moved(f, mine, joint(mine))[1] - 0.09); other = Math.max(other, Math.abs(moved(f, else_, joint(else_))[1] - 0.09)); });
    assert.ok(down > 0.04 && down < 0.1, `${part}: hips ${(down * 100).toFixed(1)} cm down`);
    assert.ok(tilt > 4, `${part}: over by ${tilt.toFixed(1)} degrees`);
    assert.ok(up > 0.02, `${part}: its foot ${(up * 100).toFixed(1)} cm up`);
    assert.ok(other < 0.02, `${part}: the other foot stays`);
  }
});

test('a burst holds it back and never bends it past what a body can', () => {
  const f = new Flinch();
  let most = 0, held = [];
  for (let i = 0; i < 120; i++) {
    if (i % 6 === 0) f.hit(s, at, 'chest', [0.1, 1.42, 0.2], FRONT, strengthOf(2.2));
    f.step(1 / 60);
    const [z] = over(f); most = Math.min(most, z); if (i > 60) held.push(z);
  }
  assert.ok(most > -45, `${most.toFixed(0)} degrees back`);
  assert.ok(Math.max(...held) < -5, 'held back all through the burst');
  assert.ok(out.every(Number.isFinite));
});

test('the big one hardly moves, and a blast throws a figure back for a moment', () => {
  const back = (k) => { const f = new Flinch(); f.hit(s, at, 'chest', [0, 1.4, 0.2], FRONT, k); let m = 0; run(f, 0.3, () => (m = Math.min(m, over(f)[0]))); return m; };
  assert.ok(back(HIT.big) > back(1) * 0.4);
  const f = new Flinch();
  f.blast([0, 0, -1], 1.5);
  let m = 0;
  run(f, 0.3, () => (m = Math.min(m, over(f)[0])));
  assert.ok(m < -15 && m > -45, `${m.toFixed(0)}`);
});

test('at any frame rate it does the same', () => {
  const end = (n) => { const f = new Flinch(); f.hit(s, at, 'armL', [0.2, 1.3, 0.1], FRONT, 1); for (let i = 0; i < n; i++) f.step(0.25 / n); return moved(f, 'Hand.L', joint('Hand.L')); };
  const a = end(5), b = end(60);
  for (let i = 0; i < 3; i++) assert.ok(Math.abs(a[i] - b[i]) < 1e-4);
});

test('the spot of a hit fits in one number and comes out within a centimetre or so', () => {
  const back = (w) => [((w % 256) / 255) * 2.4 - 1.2, ((Math.floor(w / 256) % 256) / 255) * 3.2, (Math.floor(w / 65536) / 255) * 2.4 - 1.2];
  for (const p of [[0, 1.6, 0.1], [-0.3, 0.2, -0.12], [1.19, 3.1, -1.19]]) {
    const w = packSpot(...p);
    assert.equal(Math.fround(w), w, 'exact as a 32-bit float');
    back(w).forEach((v, i) => assert.ok(Math.abs(v - p[i]) < 0.008));
  }
});

test('a person whose bones are turned one by one: the part by where it met them, the same joints, and nothing left once cleared', () => {
  for (const [p, part] of [[[0, 1.62, 0.1], 'head'], [[0.03, 1.35, 0.1], 'chest'], [[0, 1.05, 0.1], 'belly'], [[0.22, 1.3, 0], 'armL'], [[-0.22, 1.1, 0], 'armR'], [[0.1, 0.5, 0.1], 'legL'], [[-0.1, 0.2, 0.1], 'legR']]) assert.equal(partAt(p), part);
  const f = new Flinch();
  f.hit(PERSON.s, PERSON.at, 'legR', [-0.1, 0.5, 0.1], FRONT, 1);
  run(f, 0.12);
  assert.ok(f.knee(false) > 0.2 && f.knee(true) === 0, 'the right knee only');
  assert.ok(f.sink > 0.03 && f.sink < 0.1);
  const g = new Flinch();
  g.hit(PERSON.s, PERSON.at, 'chest', [0.13, 1.38, 0.12], FRONT, 1);
  run(g, 0.08);
  assert.ok(g.turn('chest')[0] < -0.02 && g.turn('chest')[1] > 0.1, 'back, and the left shoulder with it');
  assert.ok(g.hips[2] < -0.005, 'the hips along with the shot');
  g.clear();
  assert.ok(g.still && g.sink === 0 && g.turn('head').every((v) => v === 0));
});
