// A request's body is an object, or the answer is 400 (server/jsonBody.mjs), on every route: null used to give a 500 and a
// line in the error log each time (malformed input). Run: node --test server/jsonBody.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Readable } from 'node:stream';
import { Interest } from './interest.mjs';
import { jsonBody } from './jsonBody.mjs';

test('an object as it is, nothing as an empty one, anything else 400', () => {
  assert.deepEqual(jsonBody(Buffer.from('{"a":[1,null]}')), { a: [1, null] });
  assert.deepEqual(jsonBody(Buffer.from('')), {});
  for (const text of ['null', '[]', '[{"a":1}]', '7', '"text"', 'true', '{"a":', 'x']) {
    assert.throws(() => jsonBody(Buffer.from(text)), (e) => e.status === 400 && e.message === 'Bad JSON', text);
  }
});

test('the server\'s own reader and the interest page\'s go through it', async () => {
  const src = readFileSync(new URL('../server.mjs', import.meta.url), 'utf8');
  const body = src.slice(src.indexOf('async function body('), src.indexOf('\n}', src.indexOf('async function body(')));
  assert.match(body, /return jsonBody\(/);
  assert.doesNotMatch(body, /JSON\.parse/);
  const interest = new Interest({ getMeta: async () => null, setMeta: async () => {} }, { json() {}, clientKey: () => 'x' });
  const req = Object.assign(Readable.from([Buffer.from('null')]), { method: 'POST', url: '/api/interest', headers: { host: 'brieltje.be', origin: 'https://brieltje.be', 'content-type': 'application/json' }, socket: {} });
  await assert.rejects(interest.handle(req, {}, new URL('https://brieltje.be/api/interest'), false), (e) => e.status === 400);
});
