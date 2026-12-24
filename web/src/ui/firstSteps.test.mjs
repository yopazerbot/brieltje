import test from 'node:test';
import assert from 'node:assert/strict';

const { FirstSteps, STORE } = await import('./firstSteps.ts');

const shelf = (start = {}) => {
  const m = new Map(Object.entries(start));
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), m };
};
const DT = 0.1;
/** Play `s` seconds doing the same thing; the lines that showed, each once in a row. */
const play = (f, s, doing) => {
  const seen = [];
  for (let t = 0; t < s; t += DT) {
    const now = f.step(DT, { calm: true, walked: 0, sprinting: false, ...doing });
    if (now !== seen.at(-1)) seen.push(now);
  }
  return seen.filter(Boolean);
};

test('standing still brings the walking keys, and walking takes them away for good', () => {
  const s = shelf();
  const f = new FirstSteps(s);
  assert.deepEqual(play(f, 2, {}), []);
  assert.deepEqual(play(f, 4, {}), ['move']);
  play(f, 1, { walked: 0.4 });
  assert.equal(f.showing, null);
  assert.deepEqual(play(f, 6, {}), [], 'standing still later says nothing');
  assert.deepEqual(play(new FirstSteps(s), 10, {}), [], 'nor on the next visit');
});

test('who walks and runs by themselves is told neither', () => {
  const f = new FirstSteps(shelf());
  assert.deepEqual(play(f, 12, { walked: 0.6, sprinting: true }), []);
});

test('walking far without running brings the running key, once', () => {
  const s = shelf();
  const f = new FirstSteps(s);
  const seen = play(f, 13, { walked: 0.3 });
  assert.equal(seen[0], 'sprint');
  play(f, 12, { walked: 0.3 });
  assert.ok(JSON.parse(s.m.get(STORE)).known.includes('sprint'));
});

test('the things to do come after calm play, on three visits at most, and never once the board was opened', () => {
  const s = shelf({ [STORE]: JSON.stringify({ known: ['move', 'sprint'], visits: 0 }) });
  for (let v = 0; v < 3; v++) assert.deepEqual(play(new FirstSteps(s), 60, {}), ['todo'], `visit ${v + 1}`);
  assert.deepEqual(play(new FirstSteps(s), 60, {}), [], 'the fourth');
  const again = shelf({ [STORE]: JSON.stringify({ known: ['move', 'sprint'], visits: 0 }) });
  new FirstSteps(again).learned('todo');
  assert.deepEqual(play(new FirstSteps(again), 60, {}), []);
});

test('"Don\'t show this again" from before is kept to, and a menu, a game or a prompt silences every line', () => {
  const off = shelf({ [STORE]: JSON.stringify({ known: ['move', 'sprint'] }), 'briel.thingsToDo': 'off' });
  assert.deepEqual(play(new FirstSteps(off), 60, {}), []);
  const f = new FirstSteps(shelf());
  assert.deepEqual(play(f, 30, { calm: false }), []);
  play(f, 4, {});
  assert.equal(f.showing, 'move');
  assert.equal(f.step(DT, { calm: false, walked: 0, sprinting: false }), null);
});

test('storage blocked or an unreadable value: everything is new, nothing breaks', () => {
  assert.deepEqual(play(new FirstSteps(null), 4, {}), ['move']);
  assert.deepEqual(play(new FirstSteps(shelf({ [STORE]: '{oops' })), 4, {}), ['move']);
});

test('the village offers things only after a few steps on the ground', () => {
  const f = new FirstSteps(shelf());
  play(f, 5, {});
  assert.equal(f.settled, false);
  play(f, 5, { walked: 0.3 });
  assert.equal(f.settled, true);
});
