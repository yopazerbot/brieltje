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

test('the chip at the top names the Zombies rooms and the duel before it says free play', () => {
  const line = file('host.js').split('\n').find((l) => l.includes("$('chip-game').textContent"));
  assert.ok(line.indexOf('v.duel ?') > 0 && line.indexOf('v.duel ?') < line.indexOf('Free play'));
});

test('on a phone the running game with Stop and Next comes before the list of people', () => {
  const html = file('index.html');
  const second = html.slice(html.indexOf('class="cols"')).split('<section')[2];
  assert.ok(second.includes('id="stop"') && second.includes('id="next"'), 'the second column is the game\'s');
  assert.match(file('host.css'), /max-width: 720px\) \{[^\n]*\.cols > :nth-child\(2\) \{ order: -1; \}/);
});
