// The Teslas you placed alone (/tesla) come back at the next visit: read once main.ts has its connection, which setPlaced asks.
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const main = readFileSync(new URL('./main.ts', import.meta.url), 'utf8');

test('the Teslas placed alone are read after the connection is made (a visit with one saved never started)', () => {
  const net = main.indexOf('\nconst net = new Net();');
  const first = main.search(/\nloadLocalCars\(\);/); // the call at the start, not the ones inside functions
  assert.ok(net > 0 && first > 0, 'main.ts makes the connection and reads the saved Teslas at its top level');
  assert.ok(first > net, 'loadLocalCars() runs before `net` exists: with a Tesla saved the page dies as it loads');
  assert.equal(main.match(/\nloadLocalCars\(\);/g).length, 1);
});
