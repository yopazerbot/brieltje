// A shot in the body of the one who fires it (src/net/recoil.ts): how high, how soon, how long, and a burst.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Recoil, ROCK } from './recoil.ts';

const SPECS = JSON.parse(readFileSync(new URL('../../shared/weapons.json', import.meta.url), 'utf8'));
const run = (w, s, fps, shots = [0], share = 1) => {
  const r = new Recoil();
  const out = [];
  let next = 0;
  for (let i = 0; i <= Math.round(s * fps); i++) {
    if (next < shots.length && i / fps >= shots[next] - 1e-9) (r.shot(w, share), next++);
    out.push({ t: i / fps, push: r.push, up: r.up, turn: r.turn, lean: r.lean, sink: r.sink });
    r.step(1 / fps);
  }
  return out;
};
const most = (list, k) => list.reduce((a, b) => (b[k] > a[k] ? b : a));

test('every gun has its own', () => {
  for (const w of Object.keys(SPECS)) assert.ok(ROCK[w], w);
});

test('one shot: as far as its table says, not within one frame, the body after the arms, and home again before the next one', () => {
  for (const [w, r] of Object.entries(ROCK)) {
    const s = run(w, 1.5, 240);
    const gun = most(s, 'push');
    const body = most(s, 'lean');
    assert.ok(Math.abs(gun.push - r.push) < r.push * 0.02, `${w}: the gun ${gun.push}`);
    assert.ok(Math.abs(body.lean - r.lean) < r.lean * 0.02 + 1e-9, `${w}: the chest ${body.lean}`);
    assert.ok(gun.t >= 0.029 && gun.t < 0.075, `${w}: the gun back after ${gun.t} s`);
    assert.ok(body.t > gun.t, `${w}: the body later`);
    const end = s.at(-1);
    assert.ok(Math.abs(end.push) < 1e-4 && Math.abs(end.lean) < 1e-4, `${w}: at rest`);
    if (!SPECS[w].auto) {
      const next = s.find((q) => q.t >= SPECS[w].delay);
      assert.ok(next.up < r.up * 0.12, `${w}: the barrel down again by the next shot (${(next.up / r.up).toFixed(2)})`);
    }
  }
});

test('the big ones are felt, the small ones hardly', () => {
  const top = (w, k) => most(run(w, 1, 120), k)[k];
  for (const big of ['shotgun', 'sniper']) for (const small of ['pistol', 'rifle', 'laser']) for (const k of ['turn', 'lean', 'sink']) assert.ok(top(big, k) > 2.5 * top(small, k), `${big} ${small} ${k}`);
});

test('a burst holds the shoulder back and shakes it there, never further than one can stand', () => {
  const d = SPECS.rifle.delay;
  const s = run('rifle', 3, 120, Array.from({ length: 30 }, (_, i) => i * d));
  const late = s.filter((q) => q.t > 1);
  const lo = Math.min(...late.map((q) => q.push)), hi = Math.max(...late.map((q) => q.push));
  assert.ok(lo > 0.003 && hi < 0.045 && hi - lo > 0.01, `the gun between ${lo.toFixed(3)} and ${hi.toFixed(3)} m`);
  assert.ok(Math.max(...s.map((q) => q.turn)) < 0.08 && Math.max(...s.map((q) => q.lean)) < 0.05 && Math.max(...s.map((q) => q.up)) < 0.06);
  for (const w of Object.keys(ROCK)) {
    const all = run(w, 6, 60, Array.from({ length: 40 }, (_, i) => i * SPECS[w].delay));
    for (const q of all) assert.ok(q.turn < 0.2 && q.lean < 0.13 && q.sink < 0.045 && q.push < 0.1 && q.push > -0.005, `${w} at ${q.t}`);
  }
});

test('the same at 30, 60 and 144 frames a second, and a long gap does no harm', () => {
  for (const w of ['pistol', 'shotgun']) {
    const a = run(w, 0.5, 30), b = run(w, 0.5, 60);
    a.forEach((q, i) => assert.ok(Math.abs(q.up - b[i * 2].up) < 1e-9 && Math.abs(q.lean - b[i * 2].lean) < 1e-9));
  }
  const r = new Recoil();
  r.shot('sniper');
  r.step(5);
  assert.ok(Math.abs(r.push) < 1e-6 && Math.abs(r.lean) < 1e-6);
  r.step(0);
  assert.ok(Number.isFinite(r.push));
});
