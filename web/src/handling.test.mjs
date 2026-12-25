// A gun's parts in your hands (src/handling.ts): what each sounds like, and that it sounds when the hands do it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { noise, PARTS, RATE, reloading, taken, worked } from './handling.ts';

const WEAPONS = JSON.parse(readFileSync(new URL('../shared/weapons.json', import.meta.url), 'utf8'));
const all = Object.keys(PARTS);
const rms = (d) => Math.sqrt(d.reduce((a, v) => a + v * v, 0) / d.length);
/** The share of it over `hz`. */
const over = (d, hz) => {
  let low = 0, all = 0, above = 0;
  const k = 1 - Math.exp((-2 * Math.PI * hz) / RATE);
  for (const v of d) {
    low += (v - low) * k;
    above += (v - low) ** 2;
    all += v * v;
  }
  return above / all;
};

test('every part: heard, never clipped, silent at both ends, the same for the same seed and another for another', () => {
  for (const p of all) {
    const d = noise(p, 3);
    const top = d.reduce((a, v) => Math.max(a, Math.abs(v)), 0);
    assert.ok(top < 1 && top > 0.02, `${p}: ${top.toFixed(2)}`);
    assert.ok(Math.abs(d[0]) < 0.02 && Math.abs(d[d.length - 1]) < 0.002, `${p}: ${d[0]}, ${d[d.length - 1]}`);
    assert.ok(Math.abs(d.reduce((a, v) => a + v, 0) / d.length) < 0.01, `${p}: its middle at nought`);
    assert.deepEqual(noise(p, 3), d, p);
    assert.notDeepEqual(noise(p, 4), d, p);
  }
});

test('steel rings higher than a magazine, a tube lower than both', () => {
  const [steel, hard, tube] = ['slideHome', 'magIn', 'rocket'].map((p) => over(noise(p, 1), 1500));
  assert.ok(steel > hard + 0.1 && hard > tube, `${steel.toFixed(2)}, ${hard.toFixed(2)}, ${tube.toFixed(2)}`);
});

test('a magazine going home is far louder than bringing the gun to your eye', () => {
  assert.ok(rms(noise('magIn', 1)) > 3 * rms(noise('up', 1)));
});

test('a reload: in the order of the hands, all of it within its time; the slide only when it was empty', () => {
  for (const [w, s] of Object.entries(WEAPONS)) for (const [time, empty] of [[s.reload, true], [s.reload * 0.8, false]]) {
    const works = reloading(w, time, empty);
    assert.ok(works.length > 0, w);
    let was = -1;
    for (const q of works) {
      const at = q.at + PARTS[q.part].home;
      assert.ok(q.at >= 0 && at > was && at <= time, `${w}: ${q.part} at ${at.toFixed(2)} of ${time.toFixed(2)} s`);
      was = at;
    }
  }
  assert.ok(reloading('pistol', 1.4, true).some((q) => q.part === 'slideHome') && !reloading('pistol', 1.1, false).some((q) => q.part === 'slideHome'));
});

test('the pump and the bolt are worked before the next shot; taking up a gun is over within half a second', () => {
  for (const w of ['shotgun', 'sniper']) for (const q of worked(w, WEAPONS[w].delay)) assert.ok(q.at + PARTS[q.part].home < WEAPONS[w].delay, `${w} ${q.part}`);
  assert.deepEqual(worked('pistol', 0.16), []);
  for (const w of Object.keys(WEAPONS)) for (const q of taken(w)) assert.ok(q.at + noise(q.part, 0).length / RATE < 0.6, `${w} ${q.part}`);
});

test('the reload key always answers: a full magazine is patted, at most twice a second, and nothing is loaded', () => {
  const source = readFileSync(new URL('./weapon.ts', import.meta.url), 'utf8');
  const method = (head) => source.slice(source.indexOf(head), source.indexOf('\n  }\n', source.indexOf(head)) + 4);
  const heard = [];
  const Gun = new Function('hands', 'HANDS', 'FULL', 'reloading', `${stripTypeScriptTypes(`class Gun { ${method('  reload(): void {')} ${method('  private pat(): void {')} }`)}; return Gun;`)(
    (works) => heard.push(works[0].part), 1, [{ at: 0, part: 'pat' }], () => [{ at: 0, part: 'magOut' }]);
  const gun = Object.assign(new Gun(), { enabled: true, reloading: 0, current: 'rifle', ammo: { rifle: 30 }, spec: { reload: 2.2 }, clock: 5, pattedAt: -9, recoilVel: [0, 0, 0], magOf: () => 30, work: (w) => heard.push(w[0].part), sound: () => null });
  gun.reload();
  gun.clock += 0.2;
  gun.reload();
  assert.deepEqual([heard, gun.reloading], [['pat'], 0]);
  assert.ok(gun.recoilVel[1] > 0, 'the gun nods');
  gun.ammo.rifle = 29;
  gun.reload();
  assert.deepEqual(heard, ['pat', 'magOut']);
  assert.ok(gun.reloading > 0);
});
