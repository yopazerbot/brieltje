import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildOnce } from './buildOnce.ts';

// The village is built once a visit (main.ts loadVillage): tried again after a failure only while nothing was changed yet.

const fails = async (p) => assert.rejects(p, /lost/);

test('asked for by several at once, and later: built once', async () => {
  let built = 0;
  const load = buildOnce(async (begun) => { begun(); built++; }, () => assert.fail('no failure'));
  await Promise.all([load(), load(true)]);
  await load();
  assert.equal(built, 1);
});

test('its file did not come in: the next one tries again, and that one counts', async () => {
  const said = [];
  let tries = 0;
  const load = buildOnce(async (begun) => {
    if (++tries < 3) throw new Error('lost');
    begun();
  }, (_, again) => said.push(again));
  await fails(load());
  await fails(load(true));
  await load();
  await load();
  assert.equal(tries, 3);
  assert.deepEqual(said, [true, true]); // each try that failed said so once
});

test('failed halfway: never a second build on the changed data; who asks for it hears it again, the rest does not', async () => {
  const data = { trees: 10 };
  const said = [];
  const load = buildOnce(async (begun) => {
    begun();
    data.trees += 5;
    throw new Error('lost');
  }, (err, again) => said.push([err.message, again]));
  await Promise.all([fails(load()), fails(load())]);
  assert.deepEqual(said, [['lost', false]]);
  await fails(load());
  assert.equal(said.length, 1);
  await fails(load(true));
  assert.deepEqual(said, [['lost', false], ['lost', false]]);
  assert.equal(data.trees, 15);
});

test('the village says that it has begun before it touches its data', () => {
  const main = readFileSync(new URL('./main.ts', import.meta.url), 'utf8');
  const at = main.indexOf('async function buildVillage(begun: () => void)');
  const top = main.slice(at, main.indexOf('\n  begun();', at)).split('\n').slice(1).filter((l) => /\bdata\b/.test(l.replace(/\/\/.*/, '')));
  assert.ok(at > 0 && top.length === 1, top.join('\n'));
  assert.match(top[0], /^ {2}const data = \(await import\('\.\/data\/village\.json'\)\)/);
});
