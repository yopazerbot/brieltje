import assert from 'node:assert/strict';
import test from 'node:test';
import pg from 'pg';
import { makePool, PG_CONNECT_MS, PG_STATEMENT_MS } from './store.mjs';

// The database's pool had no listener for its 'error' (an idle connection the database or the network dropped: that
// error, unheard, ends the whole process) and no time limits (a connection or a statement that never answers held a
// request, and one of the four connections, without end). No database is needed here: a pool connects only on a query.

test('the pool has its time limits and a listener for its errors', () => {
  const pool = makePool(pg, 'postgres://nobody@127.0.0.1:1/none');
  try {
    assert.equal(pool.options.connectionTimeoutMillis, PG_CONNECT_MS);
    assert.equal(pool.options.statement_timeout, PG_STATEMENT_MS);
    assert.equal(PG_STATEMENT_MS, 10_000);
    assert.equal(pool.options.max, 4);
    assert.equal(pool.listenerCount('error'), 1);
    const logged = [];
    const was = console.error;
    console.error = (line) => logged.push(line);
    try {
      pool.emit('error', Object.assign(new Error('terminating connection due to administrator command'), { code: '57P01' })); // would throw unheard
    } finally {
      console.error = was;
    }
    assert.equal(logged.length, 1);
    assert.equal(JSON.parse(logged[0]).code, '57P01');
    assert.ok(!logged[0].includes('nobody@'), 'never the address');
  } finally {
    pool.end();
  }
});

test('a connection that is never made fails within the limit', async () => {
  // A listener that takes the TCP connection and never answers: without connectionTimeoutMillis the query would wait for ever.
  const { createServer } = await import('node:net');
  const held = [];
  const server = createServer((s) => held.push(s));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const pool = makePool(pg, `postgres://nobody@127.0.0.1:${server.address().port}/none`);
  pool.options.connectionTimeoutMillis = 300; // the same option, shorter for the test
  const t0 = Date.now();
  try {
    await assert.rejects(pool.query('select 1'));
    assert.ok(Date.now() - t0 < 3000, `failed after ${Date.now() - t0} ms`);
  } finally {
    await pool.end().catch(() => {});
    for (const s of held) s.destroy();
    server.close();
  }
});
