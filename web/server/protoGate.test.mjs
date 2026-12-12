import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import test from 'node:test';
import { WebSocket } from 'ws';
import { Game } from './game.mjs';

// A connection without `?v=2` (shared/wire.mjs PROTO) was taken in as a page from before the ticks: no backpressure
// (server/backpressure.mjs), no silence check (pings). A client that never read its socket had megabytes queued on the
// server and was never let go (denial of service by slow reading). Every page has asked for the ticks since November
// 2026, so a connection without them is now refused at the upgrade, as the watch view already was. Real sockets, on a
// port of the machine's choosing.

test('an upgrade without the protocol version, or an older one, is refused; v=2 gets in', async () => {
  const sessions = new Map([['k-ann', { username: 'ann', role: 'guest', key: 'k-ann' }]]);
  const auth = {
    sessions,
    session: (req) => sessions.get(String(req.headers.cookie || '').replace('s=', '')) ?? null,
    store: { addStats: async () => {}, setMeta: async () => {} },
    log: () => {},
    addressOf: () => '127.0.0.1',
  };
  const game = new Game(auth, []);
  const http = createServer();
  http.on('upgrade', (req, socket, head) => game.upgrade(req, socket, head));
  await new Promise((res) => http.listen(0, '127.0.0.1', res));
  const host = `127.0.0.1:${http.address().port}`;
  /** Connects to `path`: 'open', or the HTTP status the upgrade was answered with. */
  const tryOpen = (path) =>
    new Promise((res) => {
      const ws = new WebSocket(`ws://${host}${path}`, { headers: { Cookie: 's=k-ann', Origin: `http://${host}` } });
      ws.on('error', () => {});
      ws.once('unexpected-response', (_req, r) => res(r.statusCode));
      ws.once('open', () => {
        ws.close();
        res('open');
      });
    });
  try {
    assert.equal(await tryOpen('/ws'), 403, 'no version');
    assert.equal(await tryOpen('/ws?sight=1'), 403, 'no version, other fields');
    assert.equal(await tryOpen('/ws?v=1'), 403, 'an older version');
    assert.equal(await tryOpen('/ws?v=x'), 403, 'not a number');
    assert.equal(await tryOpen('/ws?watch=1'), 403, 'a watch view without one');
    assert.equal(game.players.size, 0, 'nobody was let in');
    assert.equal(await tryOpen('/ws?v=2&sight=1'), 'open', 'the protocol of today');
  } finally {
    for (const t of game.timers) clearInterval(t);
    for (const p of game.players.values()) p.ws.terminate();
    await new Promise((res) => http.close(res));
  }
});
