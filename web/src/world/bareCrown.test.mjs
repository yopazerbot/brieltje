import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

registerHooks({ // the modules import each other without extensions, as Vite has them: add .ts here
  resolve: (spec, ctx, next) => next(/^\.\.?\//.test(spec) && !/\.\w+$/.test(spec) ? `${spec}.ts` : spec, ctx),
});
const { BARE_CUT, bareCopies, drawBare } = await import('./bareCrown.ts');

test('a bare tree stays inside its crown and is mostly sky', () => {
  const n = 128;
  const tree = drawBare(1201, n);
  let wood = 0;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (tree[y * n + x] < BARE_CUT) continue;
      wood++;
      const r = Math.hypot((x + 0.5) / (n / 2) - 1, (y + 0.5) / (n / 2) - 1);
      assert.ok(r < 1, `wood ${r.toFixed(2)} from the middle`);
    }
  }
  assert.ok(wood / n / n > 0.08 && wood / n / n < 0.4, `${(wood / n / n).toFixed(2)} wood`);
});

test('the smaller copies keep about as much wood, so a far tree does not thin out to nothing', () => {
  const copies = bareCopies();
  assert.equal(copies.length, 9); // 256 down to 1: a whole chain, or the chip reads the picture as black
  const share = ([n, d], c) => { let k = 0; for (let i = 0; i < n * n; i++) k += d[i * 4 + c] >= BARE_CUT * 255 ? 1 : 0; return k / n / n; };
  for (const c of [0, 1, 2]) {
    const first = share(copies[0], c);
    assert.ok(first > 0.12 && first < 0.24, `${first.toFixed(3)} wood in tree ${c}`);
    for (const copy of copies.slice(1, 6)) { // down to 8 px: a tree some 8 px high
      const s = share(copy, c);
      assert.ok(s > first * 0.9 && s < first * 1.5, `${copy[0]} px: ${s.toFixed(3)} against ${first.toFixed(3)}`);
    }
  }
});
