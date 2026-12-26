// The host page's presses, in turn (web/public/admin/host/presses.js). Run: node --test server/hostPresses.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const file = (p) => readFileSync(new URL(`../public/admin/host/${p}`, import.meta.url), 'utf8');
const window = {};
vm.runInNewContext(file('presses.js'), { window, setTimeout, clearTimeout });

/** A page with a server behind it that takes a moment: what it was asked, and its programme. */
function page({ answers = () => true } = {}) {
  const asked = [];
  const s = { programme: [], view: [] };
  let on = 0;
  const press = window.hostPresses(async (body, done) => {
    assert.equal(++on, 1, 'one at a time');
    await new Promise((r) => setTimeout(r, 4));
    asked.push(body.op + (body.name ?? '') + (done ? `:${done}` : ''));
    if (body.op === 'programme') s.programme = [...body.list];
    await new Promise((r) => setTimeout(r, 4)); // the page's view follows after the answer
    s.view = [...s.programme];
    on--;
    return answers(body);
  });
  /** Until nothing was asked for twelve turns of the clock: counted in turns, so a full computer only makes it longer. */
  const still = async () => {
    for (let quiet = 0, n = asked.length; quiet < 12; quiet++) {
      await new Promise((r) => setTimeout(r, 12));
      if (asked.length !== n) [quiet, n] = [0, asked.length];
    }
  };
  return { press, asked, s, still };
}

test('three children moved to a team in a row: all three, in order', async () => {
  const { press, asked, still } = page();
  for (const name of ['ann', 'bob', 'cid']) press({ op: 'move', name, team: 1 }, 'moved');
  await still();
  assert.deepEqual(asked, ['moveann:moved', 'movebob:moved', 'movecid:moved']);
});

test('games added faster than the server answers are all kept, the same game twice too', async () => {
  const { press, s, still } = page();
  for (const kind of ['hide', 'hide', 'teams', 'rooms', 'flag']) press(() => ({ op: 'programme', list: [...s.view, kind] }));
  await still();
  assert.deepEqual(s.programme, ['hide', 'hide', 'teams', 'rooms', 'flag']);
});

test('a double click asks once', async () => {
  const { press, asked, still } = page();
  press({ op: 'next' });
  press({ op: 'next' });
  press({ op: 'stop' });
  press({ op: 'next' });
  await still();
  assert.deepEqual(asked, ['next', 'stop']);
});

test('no answer from the server: what waited is let go, and the next press works', async () => {
  const { press, asked, still } = page({ answers: (b) => b.op !== 'freeze' });
  press({ op: 'freeze' });
  press({ op: 'next' });
  press({ op: 'stop' });
  await still();
  assert.deepEqual(asked, ['freeze']);
  press({ op: 'stop' });
  await still();
  assert.deepEqual(asked, ['freeze', 'stop']);
});

test('a press whose turn finds nothing to ask is skipped', async () => {
  const { press, asked, still } = page();
  press(() => null);
  press({ op: 'stop' });
  await still();
  assert.deepEqual(asked, ['stop']);
});

test('the page loads it before the script that uses it', () => {
  const html = file('index.html');
  assert.ok(html.indexOf('/admin/host/presses.js') > 0 && html.indexOf('/admin/host/presses.js') < html.indexOf('/admin/host/host.js'));
});

test('what waits shows, and what was not sent is said', async () => {
  const e = { textContent: '', hidden: true, classList: { bad: false, toggle(_, on) { this.bad = on; } } };
  const ctx = { window: {}, document: { getElementById: (id) => (id === 'presses' ? e : null) }, setTimeout, clearTimeout };
  vm.runInNewContext(file('presses.js'), ctx);
  let answer = null;
  const press = ctx.window.hostPresses(() => new Promise((r) => (answer = r)));
  const later = (ms) => new Promise((r) => setTimeout(r, ms));
  press({ op: 'stop' });
  assert.equal(e.hidden, true, 'an answer within a moment shows nothing');
  await later(450);
  assert.equal(e.textContent, 'Working on it.');
  press({ op: 'next' });
  press({ op: 'freeze' });
  assert.equal(e.textContent, 'Working on it. 2 more presses wait their turn.');
  answer(true);
  await later(20);
  assert.equal(e.textContent, 'Working on it. 1 more press waits its turn.');
  answer(false);
  await later(20);
  assert.equal(e.textContent, '1 more press was not sent. Press again once the server answers.');
  assert.equal(e.classList.bad, true);
});

test('five ticks of Part 2 in a row are five, and stay ticked while they wait', () => {
  assert.match(file('part2.js'), /const ask = window\.hostPresses\(/);
  assert.doesNotMatch(file('part2.js') + file('host.js'), /if \(busy\) return/);
  const html = file('index.html');
  assert.ok(html.indexOf('/admin/host/presses.js') < html.indexOf('/admin/host/part2.js'));
});

test('a running game without a result yet has no "null" behind its look', () => {
  assert.doesNotMatch(file('host.js'), /replaceChildren\([^\n]*: null\);/);
});
