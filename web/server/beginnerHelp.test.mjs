import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { Game } from './game.mjs';
import { eveningOf, restore } from './hostKeep.mjs';
import { ROW, SAFE_M, SOFT } from './beginnerHelp.mjs';

// The help for beginners in Team against team (server/beginnerHelp.mjs): back near a teammate where no opponent sees it, on
// one's own half; softer hits after three tags in a row without one of one's own; one line about it, once a game. Never
// under hardcore rules, in Steal the flag or in free play; the host's tick, on by default, kept over a restart; no message
// of a page raises it, and a fall counts for nothing.

/** The house's half, with room round it: seen whole from OPEN (behind it) and not at all from SHUT (walls between), 50 m each. */
const MATE = [21.9, 78.6];
const OPEN = [29, 29.1];
const SHUT = [41.4, 124.7];

function setup({ kind = 'teams', opts = {}, off = false } = {}) {
  let clock = 1_800_000_000_000;
  Date.now = () => clock;
  const store = { addStats: async () => {}, setMeta: async () => {}, getMeta: async () => null };
  const game = new Game({ session: () => null, store, log: () => {}, addressOf: () => '127.0.0.1' }, [], null);
  for (const t of game.timers) clearInterval(t);
  const all = [];
  const sent = new Map();
  game.broadcast = (m) => all.push(structuredClone(m));
  game.send = (ws, m) => sent.get(ws?.name)?.push(structuredClone(m));
  game.stampState = () => {};
  game.rules.parachute = false; // where they come back, without the drop over it
  const gone = {};
  const join = (name) => {
    if (!sent.has(name)) sent.set(name, []);
    game.join({ name, readyState: 1, OPEN: 1, send() {}, on: (ev, f) => ev === 'close' && (gone[name] = f), close: () => {} }, { username: name, role: 'player', key: `k-${name}` }, { headers: {}, socket: {} });
    return game.players.get(name);
  };
  const names = ['ann', 'bob', 'cid', 'dee']; // ann and bob blue (the house), cid and dee red (the bungalow)
  names.forEach(join);
  game.host.act('admin', { op: 'teams', count: 2 });
  names.forEach((n, i) => (game.host.teams[n] = i < 2 ? 0 : 1));
  if (off) game.host.helpOff = true;
  const start = () => game.modes.start(kind, 'admin', 'house', opts);
  start();
  const p = (n) => game.players.get(n);
  const put = (n, [x, z], y = game.standAt(x, z).y) => Object.assign(p(n).state, { x, y, z });
  const s = {
    game, all, sent, join, gone, start, p, put, tick: (ms) => (clock += ms), now: () => clock,
    /** `by` takes `n` health from `who`, past the protection of coming back. */
    hit: (by, who, n) => {
      clock += 100;
      const was = p(who).hp;
      game.damage(by, p(by), who, p(who), n, false, 'rifle', clock);
      return was - p(who).hp;
    },
    /** Down by `by`, and back after the wait: the place. */
    down: (by, who) => {
      while (p(who).alive) s.hit(by, who, 200);
      return s.back(who);
    },
    back: (who) => {
      clock += 6000; // Steal the flag's wait is the longest
      game.tick();
      assert.equal(p(who).alive, true);
      return p(who).state;
    },
    lines: (n) => sent.get(n).filter((m) => m.code === 'beginnerHelp').length,
  };
  return s;
}
const near = (a, [x, z]) => Math.hypot(a.x - x, a.z - z);
const START = [4.5, 19];

test('three tags in a row without one of your own: hits count for 60 %, until your next tag; the row starts again after it', () => {
  const s = setup();
  for (let i = 0; i < ROW; i++) {
    assert.equal(s.hit('cid', 'ann', 20), 20, `a full hit after ${i} tags`);
    s.down('cid', 'ann');
  }
  assert.equal(s.hit('cid', 'ann', 20), 20 * SOFT);
  assert.equal(s.hit('dee', 'ann', 35), 21, "every opponent's");
  assert.equal(s.hit('dee', 'ann', 1), 1, 'never nothing');
  assert.equal(s.hit('cid', 'bob', 20), 20, 'nobody else is spared');
  assert.equal(s.hit('ann', 'cid', 20), 20, 'and what they shoot themselves is no more and no less');
  s.down('ann', 'cid');
  s.p('ann').hp = 100;
  assert.equal(s.hit('dee', 'ann', 20), 20, 'over with their own tag');
  s.down('dee', 'ann');
  s.down('dee', 'ann');
  assert.equal(s.hit('dee', 'ann', 20), 20, 'two in a row since: not yet');
  s.down('dee', 'ann');
  assert.equal(s.hit('dee', 'ann', 20), 12);
});

test('a destroyed vehicle takes whoever sat in it, helped or not', () => {
  const s = setup();
  for (let i = 0; i < 3; i++) s.down('cid', 'ann');
  assert.equal(s.hit('cid', 'ann', 20), 12);
  s.tick(5000);
  s.game.damage('cid', s.p('cid'), 'ann', s.p('ann'), s.p('ann').hp, false, 'wreck', s.now()); // all they have: server/vehicleDamage.mjs, heliCrash.mjs
  assert.equal(s.p('ann').alive, false);
});

test('one line when it begins, to them alone, once a game', () => {
  const s = setup();
  for (let i = 0; i < 2; i++) s.down('cid', 'ann');
  assert.equal(s.lines('ann'), 0);
  for (let i = 0; i < 4; i++) s.down('cid', 'ann');
  s.down('ann', 'cid');
  for (let i = 0; i < 4; i++) s.down('cid', 'ann');
  assert.equal(s.lines('ann'), 1);
  assert.deepEqual(['bob', 'cid', 'dee'].map(s.lines), [0, 0, 0]);
  assert.equal(s.all.some((m) => m.code === 'beginnerHelp'), false, 'nobody else hears of it');
  const i18n = readFileSync(new URL('../src/i18n.ts', import.meta.url), 'utf8');
  assert.match(i18n, /'srv\.beginnerHelp': 'A little help for you'/);
  assert.match(i18n, /'srv\.beginnerHelp': 'Je krijgt even wat hulp'/);
});

test('damage avoidance: a fall is no tag, leaving and coming back clears nothing, a new game starts from nothing', () => {
  const s = setup();
  for (let i = 0; i < 4; i++) {
    s.tick(5000);
    s.game.npcDamage('ann', s.p('ann'), 500, s.now(), 'a fall');
    assert.equal(s.p('ann').alive, false);
    s.back('ann');
  }
  assert.equal(s.hit('cid', 'ann', 20), 20, 'four falls bring nothing');
  for (let i = 0; i < 3; i++) s.down('cid', 'ann');
  s.gone.ann();
  assert.equal(s.p('ann'), undefined, 'left');
  s.join('ann');
  s.tick(5000);
  assert.equal(s.hit('cid', 'ann', 20), 12, 'the row is the server\'s, by name');
  s.game.modes.start('free', 'admin');
  s.start();
  s.tick(5000);
  assert.equal(s.hit('cid', 'ann', 20), 20);
  // Every check of a hit stands before it (game.mjs hit): protected after coming back, nothing gets through, soft or not.
  for (let i = 0; i < 3; i++) s.down('cid', 'ann');
  const src = readFileSync(new URL('./game.mjs', import.meta.url), 'utf8');
  assert.equal(src.split('this.modes.softened(').length, 2, 'one place: damage(), behind them all');
});

test('no message of a page switches or raises it', () => {
  const s = setup();
  const say = (m) => {
    const p = s.p('ann');
    p.window = Date.now();
    p.msgs = p.states = p.others = 0;
    s.game.handle('ann', p, JSON.stringify(m));
  };
  for (const m of [{ t: 'beginners', on: false }, { t: 'host', op: 'beginners', on: false }, { t: 'beginnerHelp', row: 9 }, { t: 'state', row: 9, help: { row: 9 } }]) say(m);
  assert.equal(s.game.host.helpOff, false);
  assert.equal(s.hit('cid', 'ann', 20), 20);
});

test('back near a teammate on their own half, some metres off, not at the start', () => {
  const s = setup();
  s.put('cid', SHUT);
  s.put('dee', [83.5, 189.7]);
  const spots = new Set();
  for (let i = 0; i < 6; i++) {
    s.put('bob', MATE);
    const at = s.down('cid', 'ann');
    assert.ok(near(at, MATE) >= 3 && near(at, MATE) < 12, `${near(at, MATE).toFixed(1)} m from bob`);
    assert.ok(s.game.standAt(at.x, at.z).ok, 'on free ground');
    spots.add(`${at.x},${at.z}`);
  }
  assert.ok(spots.size > 1, 'not always the same place');
});

test('at the start as always: an opponent who sees the place or is near, a teammate past the middle, up high, in a car or down, a fall', () => {
  const s = setup();
  const home = (why) => {
    const at = s.down('cid', 'ann');
    assert.ok(near(at, START) < 40 && near(at, MATE) > 30, `${why}: ${JSON.stringify([at.x, at.z])}`);
  };
  const calm = () => {
    s.put('bob', MATE);
    s.put('cid', SHUT);
    s.put('dee', [83.5, 189.7]);
  };
  calm();
  s.put('cid', OPEN);
  home('an opponent 50 m off with a clear line');
  calm();
  s.put('dee', [MATE[0], MATE[1] + SAFE_M - 5]);
  home('an opponent round the corner');
  calm();
  s.put('bob', [70, 150]);
  s.put('cid', [140, 150]);
  home("on the other team's half");
  calm();
  s.put('bob', MATE, s.game.standAt(...MATE).y + 5);
  home('on a roof');
  calm();
  const car = Object.values(s.game.cars)[0];
  car.driver = 'bob';
  home('in a car');
  car.driver = null;
  calm();
  s.p('bob').alive = false;
  s.p('bob').respawnAt = Infinity;
  home('the teammate down too');
  s.p('bob').alive = true;
  // Tagged (near bob), then a fall: the start.
  calm();
  assert.ok(near(s.down('cid', 'ann'), MATE) < 12);
  s.tick(5000);
  s.game.npcDamage('ann', s.p('ann'), 500, s.now(), 'a fall');
  assert.ok(near(s.back('ann'), START) < 40, 'a fall is no way to the front');
});

test('only in Team against team: not under hardcore rules, in Steal the flag or in free play; the start of a game as always', () => {
  const hard = setup({ opts: { part2: { hardcore: true } } });
  assert.equal(hard.game.modes.state.help, null);
  for (let i = 0; i < 4; i++) hard.down('cid', 'ann');
  assert.equal(hard.hit('cid', 'ann', 10), 10);
  const flag = setup({ kind: 'flag', opts: {} });
  for (let i = 0; i < 4; i++) {
    flag.tick(20_000);
    flag.down('cid', 'ann');
  }
  flag.tick(20_000);
  assert.equal(flag.hit('cid', 'ann', 10), 10);
  const free = setup();
  free.game.modes.start('free', 'admin');
  assert.equal(free.game.modes.baseSpot('ann', true), null, 'free play: the usual places, never the school');
  assert.equal(free.game.modes.softened('cid', 'ann', 10), 10);
  const s = setup();
  s.put('bob', MATE);
  s.put('cid', SHUT);
  assert.ok(near(s.game.modes.baseSpot('ann'), START) < 40, "a game's start");
});

test("the host's tick: on by default, true or false only, at once in the game being played, shown, and kept over a restart", () => {
  const s = setup();
  const { host } = s.game;
  assert.equal(host.view().beginners, true);
  for (let i = 0; i < 3; i++) s.down('cid', 'ann');
  assert.equal(s.hit('cid', 'ann', 20), 12);
  for (const on of [0, 1, 'false', null, undefined, {}, []]) {
    s.tick(2000);
    assert.equal(host.act('admin', { op: 'beginners', on }).code, 'badValue');
  }
  assert.equal(host.view().beginners, true);
  s.tick(2000);
  assert.deepEqual(host.act('admin', { op: 'beginners', on: false }), { ok: true });
  assert.equal(host.view().beginners, false);
  assert.equal(s.hit('cid', 'ann', 20), 20, 'off at once');
  s.put('bob', MATE);
  s.put('cid', SHUT);
  assert.ok(near(s.down('cid', 'ann'), START) < 40, 'and at the start');
  const later = setup().game.host;
  restore(later, JSON.parse(JSON.stringify(eveningOf(host))));
  assert.equal(later.helpOff, true, 'kept');
  host.act('admin', { op: 'reset' });
  assert.equal(host.helpOff, true, "a new evening keeps the host's own settings");
  host.act('admin', { op: 'beginners', on: true });
  assert.equal(s.hit('cid', 'ann', 20), 12, 'on again: the counting went on');
  for (const row of [{}, { helpOff: 'yes' }, { helpOff: null }]) {
    restore(later, row);
    assert.equal(later.helpOff, false, 'a row from before it, or a damaged one: on');
  }
  // Ten actions a second at most, this one among them.
  s.tick(2000);
  const codes = Array.from({ length: 12 }, () => host.act('admin', { op: 'beginners', on: true }).code);
  assert.deepEqual(codes.slice(10), ['tooFast', 'tooFast']);
});

test("the host page's tick shows the server's value, asks in its turn, and goes back when it is refused", async () => {
  const file = (n) => readFileSync(new URL(`../public/admin/host/${n}`, import.meta.url), 'utf8');
  const html = file('index.html');
  assert.match(html, /<input type="checkbox" id="beginners" checked \/> Help for beginners/);
  assert.ok(html.indexOf('/admin/host/presses.js') < html.indexOf('/admin/host/beginners.js'));
  const on = {};
  const label = { title: '', classList: { toggle() {} } };
  const box = { checked: true, closest: () => label, addEventListener: (_, f) => (on.change = f) };
  const asked = [];
  let answer = { ok: true };
  const ctx = {
    window: {}, setTimeout, clearTimeout, AbortSignal,
    document: { getElementById: (id) => (id === 'beginners' ? box : null), addEventListener: (_, f) => (on.view = f) },
    fetch: async (url, o) => (asked.push([url, o.method, JSON.parse(o.body)]), { ok: answer.ok, status: 400, json: async () => answer }),
  };
  vm.runInNewContext(file('presses.js'), ctx);
  vm.runInNewContext(file('beginners.js'), ctx);
  const still = async () => {
    for (let i = 0; i < 12; i++) await new Promise((r) => setImmediate(r));
  };
  on.view({ detail: { beginners: false } });
  assert.equal(box.checked, false);
  on.view({ detail: {} });
  assert.equal(box.checked, true, 'a server that says nothing of it: on');
  box.checked = false;
  on.change();
  on.view({ detail: { beginners: true } }); // a view from before the press was answered
  assert.equal(box.checked, false, 'stays as pressed meanwhile');
  await still();
  assert.deepEqual(asked, [['/api/host', 'POST', { op: 'beginners', on: false }]]);
  assert.equal(box.checked, false);
  answer = { ok: false, error: 'Slow down' };
  box.checked = true;
  on.change();
  await still();
  assert.equal(box.checked, false, 'refused: back to what the server has');
  assert.equal(label.title, 'Slow down');
});
