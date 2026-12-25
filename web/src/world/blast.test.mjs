// An explosion's puffs and light (src/world/effects.ts explosion, blastLight.ts, billow.ts), without a page: the method itself
// run with a `throw` that only writes down what it is given. The ring of dust once took its loop's counter for the blast's
// size: puffs up to 34 m wide at 90 m/s.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import * as THREE from 'three';
import { billow } from './billow.ts';

const read = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');
const source = read('./effects.ts');
const light = stripTypeScriptTypes(read('./blastLight.ts').replace(/^import[^;]*;\s*$/gm, '').replace(/^export /gm, ''), { mode: 'transform' });
const lamp = { color: new THREE.Color('#123456'), distance: 7, intensity: 0, position: new THREE.Vector3() };
const { blastGlow, flashShare, GAP, BlastLight } = new Function('THREE', 'spiritLamp', 'mood', 'glowDot', `${light}\nreturn { blastGlow, flashShare, GAP, BlastLight };`)(THREE, () => lamp, { night: 1 }, () => null);
const start = source.indexOf('  explosion(point:');
const code = stripTypeScriptTypes(`class Subject { ${source.slice(start, source.indexOf('\n  }\n', start) + 4)} }`);
const PARTICLE = { puff: 'puff', glow: 'glow', chip: 'chip', wisp: 'wisp', billow: 4 };
const explosion = new Function('THREE', 'paintball', 'waterLevel', 'PARTICLE', 'HOLE', `${code}; return Subject.prototype.explosion;`)(THREE, { on: false }, () => null, PARTICLE, { scorch: 5 });
const big = (p) => p.cell === PARTICLE.puff || p.cell === 4 || p.cell === 5;

/** Every kind of particle thrown for a blast this size: how many, how fast, and one of them. */
function blast(scale, budget = 1, flash = 1) {
  const out = [];
  explosion.call({
    particles: { budget }, groundAt: () => 3, decals: { add() {} },
    throw(p, normal, n, speed, cone, set) {
      const s = { c0: new THREE.Color(), c1: new THREE.Color() };
      set(s, 0);
      out.push({ n, speed, ...s });
    },
  }, new THREE.Vector3(0, 3.4, 0), scale, flash);
  return out;
}

test('nothing of a blast is wider than 10 m, none flies faster than its embers', () => {
  for (const scale of [0.5, 1, 1.4]) {
    for (const p of blast(scale)) {
      assert.ok(Math.max(p.size0, p.size1) <= 10 * scale, `${p.cell} ${p.size1} m wide at ${scale}`);
      assert.ok(p.speed <= 14 * Math.max(1, scale), `${p.speed} m/s`);
    }
  }
});

test('the ring of dust rolls out to all sides alike, and is smaller for a grenade', () => {
  const ring = (scale) => blast(scale).filter((p) => p.n === 1 && p.cell === PARTICLE.puff);
  assert.equal(ring(1).length, 14);
  assert.deepEqual([...new Set(ring(1).map((p) => [p.speed, p.size0, p.size1].join()))], ['13,0.8,3.8']);
  assert.ok(ring(0.5)[0].size1 < 2);
});

test('few large lumps: at most sixty big see-through ones, half of them on Low', () => {
  const count = (budget) => blast(1, budget).filter((p) => big(p) && p.size1 > 1).reduce((a, p) => a + p.n, 0);
  assert.ok(count(1) <= 60, `${count(1)}`);
  assert.ok(count(0.5) <= 30, `${count(0.5)}`);
});

test('the big puffs and the flash know the ground they fade out to', () => {
  for (const p of blast(1)) if (big(p)) assert.equal(p.ground, 3);
  for (const p of blast(1)) if (p.cell === PARTICLE.glow && p.size1 > 1) assert.ok(p.ground < 3);
});

test('its flash: none when told so, the wide halo not on Low, and one close by no larger in the picture', () => {
  const flashes = (budget, flash) => blast(1, budget, flash).filter((p) => p.cell === PARTICLE.glow && p.life < 0.2).map((p) => p.size1);
  assert.deepEqual(flashes(1, 1), [3.4, 9]);
  assert.deepEqual(flashes(0.5, 1), [3.4]);
  assert.deepEqual(flashes(1, 0), []);
  for (const d of [0.5, 1, 2, 4, 8, 16, 40]) assert.ok((3.4 * flashShare(d)) / (2 * d * Math.tan((36 * Math.PI) / 180)) < 0.25, `${d} m: its core over a quarter of the picture`);
});

test('its light: whole at once, all but gone after a third of a second, out without a jump', () => {
  assert.equal(blastGlow(0), 1);
  assert.ok(blastGlow(0.35) < 0.08);
  assert.equal(blastGlow(0.55), 0);
  assert.ok(blastGlow(0.54) < 0.002);
  for (let t = 0; t < 0.6; t += 0.005) assert.ok(blastGlow(t) >= 0 && blastGlow(t) <= 1);
});

test('one flash a second at most, however many grenades land, and the lamp is given back as it was', () => {
  const b = new BlastLight({ add() {} }, () => 0);
  const lit = [];
  for (let i = 0; i < 360; i++) {
    if (b.flash(new THREE.Vector3(), 0.7, 12) > 0) lit.push(i); // one every frame
    b.update(1 / 60);
  }
  assert.ok(GAP >= 1);
  assert.deepEqual(lit.map((i, k) => k && i - lit[k - 1] >= 60).slice(1), [true, true, true, true, true]);
  for (let t = 0; t < 1; t += 1 / 60) b.update(1 / 60);
  assert.deepEqual([lamp.color.getHexString(), lamp.distance, lamp.intensity], ['123456', 7, 0]);
});

test('a lump of smoke: clear along its edge, whole in the middle, folded, and no two alike', () => {
  const N = 128, a = billow(N, 5), b = billow(N, 23), alpha = (d, x, y) => d[(y * N + x) * 4 + 3], shade = (d, x, y) => d[(y * N + x) * 4];
  for (const d of [a, b]) {
    for (let i = 0; i < N; i++) for (const [x, y] of [[i, 0], [i, N - 1], [0, i], [N - 1, i]]) assert.equal(alpha(d, x, y), 0);
    let full = 0, dark = 0, bright = 0;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      if (alpha(d, x, y) < 128) continue;
      full++;
      if (shade(d, x, y) < 120) dark++;
      if (shade(d, x, y) > 180) bright++;
    }
    assert.ok(full > 0.2 * N * N && full < 0.7 * N * N, `${full / N / N} of it`);
    assert.ok(dark > 0.08 * full && bright > 0.2 * full, `dark ${dark / full}, bright ${bright / full}`);
  }
  assert.ok(a.some((v, i) => Math.abs(v - b[i]) > 100));
});
