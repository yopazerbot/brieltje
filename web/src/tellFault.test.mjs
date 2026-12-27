import test from 'node:test';
import assert from 'node:assert/strict';
import { stackLines } from '../shared/faultText.mjs';
import { ofTheNetwork, tellFault, withoutValues } from './tellFault.ts';

// A fault that was caught is told all the same (src/tellFault.ts): once per place, with where it happened, and without
// what a player typed or is called.

const ears = () => {
  const heard = { raised: [], logged: [] };
  return { heard, out: { raise: (e) => heard.raised.push(e), log: (...a) => heard.logged.push(a) } };
};

test('a fault is raised with what failed, the kind of error and the places of the error itself', () => {
  const { heard, out } = ears();
  let err;
  try {
    null.x();
  } catch (e) {
    err = e;
  }
  tellFault('a picture: the cats failed', err, out);
  assert.equal(heard.raised.length, 1);
  assert.match(heard.raised[0].message, /^a picture: the cats failed: TypeError: Cannot read properties of null/);
  assert.deepEqual(stackLines(heard.raised[0].stack), stackLines(err.stack));
  assert.ok(stackLines(heard.raised[0].stack)[0].includes('tellFault.test.mjs'));
});

test('the same place again: nothing more, however often and whatever it says', () => {
  const { heard, out } = ears();
  for (let i = 0; i < 1000; i++) tellFault('message mode', new Error(`number ${i}`), out);
  tellFault('message pos', new Error('another'), out);
  assert.deepEqual(heard.raised.map((e) => e.message), ['message mode: Error: number 0', 'message pos: Error: another']);
});

test('a fetch that failed is the network\'s: in the console only', () => {
  const { heard, out } = ears();
  tellFault('the start', new TypeError('Failed to fetch dynamically imported module: /assets/x.js'), out);
  assert.deepEqual([heard.raised.length, heard.logged.length], [0, 1]);
  assert.equal(ofTheNetwork(new DOMException('stopped', 'AbortError')), true);
  assert.equal(ofTheNetwork(new TypeError('a is not a function')), false);
  assert.equal(ofTheNetwork('a string'), false);
});

test('nothing a player typed goes along: neither in the message nor in the stack\'s first line', () => {
  const { heard, out } = ears();
  const faults = [
    () => JSON.parse('Hello Ann, see you at 12:30:15'),
    () => 'x' in 'Hello Ann',
    () => new RegExp('(Hello Ann'),
    () => undefined['Ann'],
    () => { throw new Error("no figure for 'Ann's horse'"); },
    () => { throw 'Hello Ann'; },
  ];
  faults.forEach((f, i) => {
    try {
      f();
    } catch (e) {
      tellFault(`fault ${i}`, e, out);
    }
  });
  assert.equal(heard.raised.length, faults.length);
  for (const e of heard.raised) assert.doesNotMatch(`${e.message}\n${stackLines(e.stack).join('\n')}`, /Ann|Hello|12:30/);
});

test('what is no value stays', () => {
  assert.equal(withoutValues('m.list.map is not a function'), 'm.list.map is not a function');
  assert.equal(withoutValues("can't access property \"x\", a is undefined"), "can't access property \"…\", a is undefined");
  assert.equal(withoutValues("Cannot read properties of undefined (reading 'x')"), "Cannot read properties of undefined (reading '…')");
});
