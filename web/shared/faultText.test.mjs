import assert from 'node:assert/strict';
import { test } from 'node:test';
import { notOurs, stackLines } from './faultText.mjs';

test('a stack keeps its places without the site, a query or more than six lines', () => {
  const stack = ['TypeError: x is undefined', '    at step (https://brieltje.be/assets/main-abc.js?v=secret&name=Jo:10:5)', '    at https://brieltje.be/assets/main-abc.js:22:1',
    'roll@https://brieltje.be/assets/car-9.js:3:44', 'a line without a place', ...Array.from({ length: 9 }, (_, i) => `    at f${i} (http://localhost:5173/src/main.ts:${i + 1}:2)`)].join('\n');
  const lines = stackLines(stack);
  assert.equal(lines.length, 6);
  assert.deepEqual(lines.slice(0, 4), ['at step (/assets/main-abc.js:10:5)', 'at /assets/main-abc.js:22:1', 'roll@/assets/car-9.js:3:44', 'at f0 (/src/main.ts:1:2)']);
  assert.ok(lines.every((l) => !/brieltje|secret|Jo|localhost/.test(l)));
  assert.deepEqual(stackLines(undefined), []);
  assert.equal(stackLines(`at f (https://x.test/${'a'.repeat(500)}.js:1:1)`)[0].length, 200);
});

test('errors of other sites, of extensions and the size observer are left out', () => {
  assert.equal(notOurs('Script error.'), true);
  assert.equal(notOurs(''), true);
  assert.equal(notOurs('ResizeObserver loop completed with undelivered notifications.'), true);
  assert.equal(notOurs('x is undefined', 'chrome-extension://abc/content.js'), true);
  assert.equal(notOurs('x is undefined', '', 'at f (moz-extension://abc/c.js:1:1)'), true);
  assert.equal(notOurs('x is undefined', 'https://brieltje.be/assets/main.js', 'at f (https://brieltje.be/assets/main.js:1:1)'), false);
});
