import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, get } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { sendFile } from './sendFile.mjs';

// The static files went out with createReadStream(...).pipe(res): a download broken off left the file open until it was
// read to the end, and a read error left the answer hanging. sendFile uses stream.pipeline. Real sockets, on a port of
// the machine's choosing, and files in a folder of their own.

/** A server whose every answer is `file` by sendFile; `done` gets what sendFile's callback got. */
async function serve(file, done) {
  const server = createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/octet-stream' });
    sendFile(file, res, done);
  });
  await new Promise((res) => server.listen(0, '127.0.0.1', res));
  return { server, url: `http://127.0.0.1:${server.address().port}/` };
}

test('a file goes out whole; the callback says nothing went wrong', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'sendfile-'));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 50 }));
  const file = join(dir, 'a.bin');
  writeFileSync(file, Buffer.alloc(100_000, 7));
  let result;
  const ended = new Promise((res) => (result = res));
  const { server, url } = await serve(file, (err) => result(err));
  t.after(() => server.close());
  const body = await new Promise((res, rej) => get(url, (r) => {
    const parts = [];
    r.on('data', (d) => parts.push(d));
    r.on('end', () => res(Buffer.concat(parts)));
    r.on('error', rej);
  }));
  assert.equal(body.length, 100_000);
  assert.equal(await ended, null);
});

test('a download broken off closes the file (the callback runs, with the early close)', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'sendfile-'));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 50 }));
  const file = join(dir, 'big.bin');
  writeFileSync(file, Buffer.alloc(32 * 1024 * 1024, 1)); // far more than the socket's buffers hold
  let result;
  const ended = new Promise((res) => (result = res));
  const { server, url } = await serve(file, (err) => result(err));
  t.after(() => server.close());
  await new Promise((res) => {
    const req = get(url, (r) => r.once('data', () => {
      req.destroy(); // the browser goes away after the first bytes
      res();
    }));
    req.on('error', () => {});
  });
  const err = await Promise.race([ended, new Promise((res) => setTimeout(() => res('still open'), 5000))]);
  assert.notEqual(err, 'still open', 'the file was let go');
  assert.equal(err?.code, 'ERR_STREAM_PREMATURE_CLOSE');
  rmSync(file); // on Windows a file still open can't be deleted
});

test('a read error ends the answer: the browser sees the download fail, not a wait without end', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'sendfile-'));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 50 }));
  let result;
  const ended = new Promise((res) => (result = res));
  const { server, url } = await serve(join(dir, 'gone.bin'), (err) => result(err));
  t.after(() => server.close());
  const seen = await new Promise((res) => {
    const req = get(url, (r) => {
      r.on('data', () => {});
      r.on('end', () => res('end'));
      r.on('error', () => res('failed'));
      r.on('aborted', () => res('failed'));
    });
    req.on('error', () => res('failed'));
    req.setTimeout(5000, () => res('hung'));
  });
  assert.equal(seen, 'failed');
  assert.equal((await ended)?.code, 'ENOENT');
});
