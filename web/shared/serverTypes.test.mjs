// The list of what the type checker is known to say about the server (tools/dev/server_types.mjs): a new message is never
// taken for a known one, also not a second one with the same words.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { messages, news, read, written } from '../../tools/dev/server_types.mjs';

const OUT = `server/a.mjs(3,7): error TS2339: Property 'b' does not exist on type 'A'.
server/a.mjs(9,7): error TS2339: Property 'b' does not exist on type 'A'.
server/c.mjs(1,2): error TS2322: Type '{ x: number; y: any; }' is not assignable to type 'D'.
  Property 'z' is missing.
`;

test('what is kept has no line numbers and no long types, and comes back as it was', () => {
  const now = messages(OUT);
  assert.deepEqual(now.map(([k]) => k), ["server/a.mjs TS2339 Property 'b' does not exist on type 'A'.", "server/a.mjs TS2339 Property 'b' does not exist on type 'A'.", "server/c.mjs TS2322 Type '{"]);
  assert.deepEqual(read(written(now.map(([k]) => k))), now.map(([k]) => k));
  assert.deepEqual(news(now, read(written(now.map(([k]) => k)))), { fresh: [], gone: 0 });
});

test('a new one is new, also the same words once more; one that is gone is counted', () => {
  const known = messages(OUT).map(([k]) => k);
  const more = messages(`${OUT}server/a.mjs(12,1): error TS2339: Property 'b' does not exist on type 'A'.\nserver/a.mjs(13,1): error TS2551: Property 'bb' does not exist on type 'A'. Did you mean 'b'?\n`);
  assert.deepEqual(news(more, known).fresh.map((l) => l.slice(0, 18)), ['server/a.mjs(12,1)', 'server/a.mjs(13,1)']);
  assert.equal(news(messages(OUT).slice(1), known).gone, 1);
});
