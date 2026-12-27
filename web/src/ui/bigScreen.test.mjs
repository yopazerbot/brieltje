// The hall's scoreboard (public/admin/scores/scores.js) when the server is away for a moment: no login form over the hall.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openPage } from './fakePage.mjs';

const open = (answer) => openPage('admin/scores', ['admin/scores/scores.js'], { answer });

test('a server that is away or restarts leaves the screen as it is, and it goes on by itself', async () => {
  let now = {};
  const p = await open(() => now);
  assert.equal(p.streams.length, 1);
  for (now of [null, { status: 502 }, { status: 429 }]) {
    p.streams.at(-1).refuse();
    await p.wait(3000);
    assert.equal(p.$('gate').hidden, true);
    assert.equal(p.$('live-text').textContent, 'Opnieuw verbinden…');
    const n = p.streams.length;
    now = {};
    await p.wait(3000);
    assert.equal(p.streams.length, n + 1, 'the stream again');
  }
});

test('without the admin session it asks for the login', async () => {
  for (const status of [401, 403]) {
    const p = await open(() => ({ status }));
    assert.equal(p.$('gate').hidden, false);
    assert.equal(p.$('gate-text').textContent, 'Log eerst in op de beheerpagina.');
    assert.equal(p.streams.length, 0);
  }
});
