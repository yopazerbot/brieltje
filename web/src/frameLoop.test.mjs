import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// The page's loop as main.ts has it: what moves round you in steps that are guarded, and the picture drawn after them,
// outside the steps (net/steps.test.mjs has what a step that breaks does).
const main = readFileSync(new URL('./main.ts', import.meta.url), 'utf8');
const between = (from, to) => {
  const a = main.indexOf(from), b = main.indexOf(to, a);
  assert.ok(a > 0 && b > a, `${from} … ${to}`);
  return main.slice(a, b);
};
const steps = between("everyPicture('round you', [", '\n  ]);\n');
const loop = between('renderer.setAnimationLoop((now: number) => {', '\n});\n');

test('every step has a name of its own: it is all a report has to go by', () => {
  const names = [...steps.matchAll(/^ {4}\[(?:'([^']+)'|"([^"]+)"), \(\) => /gm)].map((m) => m[1] ?? m[2]);
  assert.ok(names.length > 100, `${names.length} steps`);
  assert.deepEqual(names.filter((n, i) => names.indexOf(n) !== i), []);
  // Nothing at the list's own level but steps and comments: a line outside a step would run once, or not at all.
  assert.deepEqual(steps.split('\n').slice(1).filter((l) => /^ {4}\S/.test(l) && !/^ {4}(\[['"]|\/\/|\}\],)/.test(l)), []);
});

test('the picture is drawn after the steps, not in one', () => {
  assert.doesNotMatch(steps, /composer\.render|warm\.draw/);
  const run = loop.indexOf('  roundYou(dt, now, took, frame);');
  assert.ok(run > 0 && loop.indexOf('composer.render') > run && loop.indexOf('warm.draw(') > run);
});

test('no time went by: no picture, so nothing ever gets a step of 0 s', () => {
  const top = loop.slice(loop.indexOf('\n'), loop.indexOf('  last = now;') + '  last = now;'.length);
  const stubs = { menu: { onStartScreen: false }, warm: { on: false }, testing: false, input: {}, BEHIND_MS: 250, seatClock: { frame() {} } };
  const step = new Function(...Object.keys(stubs), `let last = 1000; return (now) => {${top}\n return dt; };`)(...Object.values(stubs));
  assert.deepEqual([1000, 990, 1016, 1016, 1010, 1026, 5000].map((now) => step(now)), [undefined, undefined, 0.016, undefined, undefined, 0.01, 0.05]);
});
