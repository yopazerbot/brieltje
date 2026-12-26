// The host page's looks that a test can hold (web/public/admin/host/): what broke on it with a real evening's programme.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const file = (n) => readFileSync(new URL(`../public/admin/host/${n}`, import.meta.url), 'utf8');

test('the button for the next game wraps and no column grows past its share', () => {
  const css = file('host.css');
  assert.match(css, /^#next \{[^}]*white-space: normal/m, 'a team game with its two places is a long line');
  assert.match(css, /^\.cols > \* \{ min-width: 0; \}/m);
  assert.ok(css.indexOf('#next {') > css.indexOf('white-space: nowrap;'), 'after the pills\' own rule');
});
