// The one file with a home's lit rooms, taken apart (homeRoomsFile.ts): only the right home's, and only whole.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';

registerHooks({
  resolve(specifier, context, next) {
    if (/^\.\.?\//.test(specifier) && !/\.(m?js|ts|json)$/.test(specifier)) specifier += '.ts';
    return next(specifier, context);
  },
});
const { partsOf } = await import('./homeRoomsFile.ts');

const file = (line, ...parts) => {
  const head = new TextEncoder().encode(typeof line === 'string' ? line : `${JSON.stringify(line)}\n`);
  return Uint8Array.from([...head, ...parts.flat()]);
};
const good = { home: 'a_home', version: 1, parts: [['inside', 3], ['lamps', 2], ['volume', 0]] };

test('the parts come out by their names, each its own bytes', () => {
  const parts = partsOf(file(good, [1, 2, 3], [4, 5]), 'a_home');
  assert.deepEqual([...parts.keys()], ['inside', 'lamps', 'volume']);
  assert.deepEqual([...parts.get('inside')], [1, 2, 3]);
  assert.deepEqual([...parts.get('lamps')], [4, 5]);
  assert.equal(parts.get('volume').length, 0);
});

test("another home's file, another version or no such file at all is refused", () => {
  const all = file(good, [1, 2, 3], [4, 5]);
  assert.throws(() => partsOf(all, 'other_home'), /another file/);
  assert.throws(() => partsOf(file({ ...good, version: 2 }, [1, 2, 3], [4, 5]), 'a_home'), /another file/);
  assert.throws(() => partsOf(file({ home: 'a_home', version: 1 }), 'a_home'), /another file/);
  assert.throws(() => partsOf(new Uint8Array(5000), 'a_home'), /not its file/);
  assert.throws(() => partsOf(file('no json here\n'), 'a_home'), SyntaxError);
});

test('a file cut short, with bytes left over or with an impossible size is refused', () => {
  assert.throws(() => partsOf(file(good, [1, 2, 3], [4]), 'a_home'), /cut short/);
  assert.throws(() => partsOf(file(good, [1, 2, 3], [4, 5, 6]), 'a_home'), /another size/);
  for (const size of [-1, 1.5, '3', 1e12, null]) assert.throws(() => partsOf(file({ ...good, parts: [['inside', size]] }, [1, 2, 3]), 'a_home'), /cut short/, String(size));
});
