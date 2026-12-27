import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gameFollows } from './whoPlays.ts';

const read = (name) => readFileSync(new URL(name, import.meta.url), 'utf8');
const start = read('./start.ts');
const main = read('./main.ts');
const body = (text, head) => {
  const at = text.indexOf(head);
  assert.ok(at > 0, head);
  return text.slice(at, text.indexOf('\n}\n', at));
};

test('the game follows who joins and who leaves, not a refusal while nobody is in', () => {
  const ann = { username: 'Ann', role: 'guest' };
  assert.equal(gameFollows(ann, null), true); // joins
  assert.equal(gameFollows(ann, ann), true); // logs in while playing together
  assert.equal(gameFollows(null, ann), true); // leaves
  assert.equal(gameFollows(null, null), false); // refused
});

test('setAccount asks it with who was in before it changes that, together or alone with a session', () => {
  const runs = [];
  const set = body(start, 'export function setAccount(').split('\n').slice(1).join('\n');
  const setAccount = new Function('gameFollows', 'runs', `let me = null, session = null;
    const accountListeners = [(a) => runs.push(a)];
    const setSession = (a) => { session = a; if (!a) me = null; };
    return { setSession, setAccount: (account, message) => {${set}\n} };`)(gameFollows, runs);
  const ann = { username: 'Ann', role: 'player' };
  setAccount.setAccount(null, () => 'Pick a name first.');
  assert.deepEqual(runs, []);
  setAccount.setAccount(ann);
  setAccount.setAccount(null);
  assert.deepEqual(runs, [ann, null]);
  setAccount.setAccount(null, () => 'Tick the box.');
  assert.deepEqual(runs, [ann, null]);
  setAccount.setSession(ann); // logged in, playing alone
  setAccount.setAccount(null);
  assert.deepEqual(runs, [ann, null, null]);
});

test('a real leave stops Zombies alone as well as joining does', () => {
  assert.match(body(main, 'function followAccount(account: Me | null): void {'), /^ {2}stopSolo\(\);/m);
});
