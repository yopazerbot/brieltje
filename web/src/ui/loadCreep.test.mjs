import test from 'node:test';
import assert from 'node:assert/strict';
const { LoadCreep } = await import('./loadCreep.ts');

test('it goes on while a step takes long, never back, and only a loaded game fills it', () => {
  const bar = new LoadCreep();
  let last = 0;
  // A first visit: 60 % after 2 s, nothing for 13 s, then the last part.
  const loaded = (s) => (s < 2 ? s * 0.3 : s < 15 ? 0.6 : s < 16 ? 0.64 : Math.min(0.99, 0.75 + (s - 16) * 0.03));
  let stood = 0;
  for (let s = 0.1; s < 26; s += 0.15) {
    const now = bar.at(loaded(s), s * 1000);
    assert.ok(now >= last, `back at ${s.toFixed(1)} s`);
    assert.ok(now < 1);
    stood = Math.round(now * 100) === Math.round(last * 100) ? stood + 0.15 : 0;
    assert.ok(stood < 5, `the same percentage for 5 s at ${s.toFixed(1)} s (${now.toFixed(3)})`);
    last = now;
  }
  assert.equal(bar.at(1, 26000), 1);
});

test('a step reached jumps the bar there at once', () => {
  const bar = new LoadCreep();
  assert.equal(bar.at(0.1, 1000), 0.1);
  assert.equal(bar.at(0.5, 1100), 0.5);
});

test('asked ahead it goes further than now, and never past what is left', () => {
  const now = new LoadCreep();
  const ahead = new LoadCreep();
  for (let ms = 1; ms < 40000; ms += 150) {
    const share = ms < 5000 ? 0.2 : ms < 20000 ? 0.6 : 0.9;
    const a = now.at(share, ms);
    const b = ahead.at(share, ms, 3000);
    assert.ok(b >= a, `behind at ${ms} ms`);
    assert.ok(b < 1);
  }
  assert.equal(ahead.at(1, 40000, 3000), 1);
});
