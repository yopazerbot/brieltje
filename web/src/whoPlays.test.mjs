import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gameFollows, sessionFromBefore } from './whoPlays.ts';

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

/** A page that asked who was in: `answer(account)` or `answer(null)` (no session) is the server's, at any moment. */
function arrives() {
  const page = { session: null, joining: null, gone: 0, said: [] };
  let yes, no;
  const asked = new Promise((r, j) => ([yes, no] = [r, j]));
  const done = sessionFromBefore(asked, {
    joining: () => page.joining,
    isIn: () => page.session !== null,
    left: () => page.gone,
    welcome: (a) => (page.session = a),
    nobody: (late) => {
      if (!late) page.session = null;
      page.said.push(late ? 'late' : 'nobody');
    },
  });
  return { page, answer: (a) => (a ? yes(a) : no(new Error('401')), done) };
}
const old = { username: 'Old', role: 'guest' };
const fresh = { username: 'Fresh', role: 'guest' };

test('in time: the session from before welcomes them back, or there is none', async () => {
  const a = arrives();
  await a.answer(old);
  assert.equal(a.page.session, old);
  const b = arrives();
  await b.answer(null);
  assert.deepEqual([b.page.session, b.page.said], [null, ['nobody']]);
});

test('joined or logged in before it came: neither an old session nor none undoes that', async () => {
  for (const late of [old, null]) {
    const { page, answer } = arrives();
    page.session = fresh;
    await answer(late);
    assert.equal(page.session, fresh);
    assert.ok(!page.said.includes('nobody'));
  }
});

test('a join on its way goes first: joined, it stands; refused, the session from before still counts', async () => {
  for (const [works, late, then] of [[true, old, fresh], [true, null, fresh], [false, old, old], [false, null, null]]) {
    const { page, answer } = arrives();
    let joined;
    page.joining = new Promise((r) => (joined = r));
    const done = answer(late);
    await new Promise((r) => setTimeout(r));
    assert.equal(page.session, null); // nothing before the join has answered
    if (works) page.session = fresh;
    joined(works);
    await done;
    assert.equal(page.session, then);
  }
});

test('left meanwhile: an old session never signs them back in', async () => {
  const { page, answer } = arrives();
  page.gone++;
  await answer(old);
  assert.equal(page.session, null);
});
