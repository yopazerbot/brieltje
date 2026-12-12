import assert from 'node:assert/strict';
import test from 'node:test';
import { Game } from './game.mjs';
import { CALM_MS } from './host.mjs';

// Someone coming in while the host has teams for the evening (server/host.mjs joined): a newcomer is dealt to the
// smaller team and every page is told the evening's teams (the newcomer's own page says "you are on team ..."); someone
// back after a reload is told their team again, alone (their page forgot it with the welcome), on the same team.

function setup() {
  let clock = 1_800_000_000_000;
  Date.now = () => clock;
  const store = { addStats: async () => {}, setMeta: async () => {}, getMeta: async () => null };
  const game = new Game({ session: () => null, store, log: () => {} }, [], null);
  for (const t of game.timers) clearInterval(t);
  game.auth = { ...game.auth, store, session: () => null, log: () => {}, addressOf: () => '127.0.0.1' };
  const all = [];
  const sent = new Map();
  game.broadcast = (m) => all.push(structuredClone(m));
  game.send = (ws, m) => sent.get(ws?.name)?.push(structuredClone(m));
  game.stampState = () => {};
  const closers = new Map();
  const join = (name, role = 'player') => {
    sent.set(name, []);
    const ws = { name, readyState: 1, OPEN: 1, send() {}, on: (ev, fn) => ev === 'close' && closers.set(name, fn), close: () => {} };
    game.join(ws, { username: name, role, key: `k-${name}` }, { headers: {}, socket: {} });
    return game.players.get(name);
  };
  return { game, join, all, sent, leave: (n) => closers.get(n)() };
}

test('a newcomer is told the evening\'s team, with every page; someone back is told theirs again', () => {
  const s = setup();
  for (const n of ['ann', 'bob', 'cid']) s.join(n);
  s.game.host.act('admin', { op: 'teams', count: 2 });
  const before = s.all.filter((m) => m.t === 'eveningteams').length;
  s.join('dee');
  const told = s.all.filter((m) => m.t === 'eveningteams');
  assert.equal(told.length, before + 1, 'every page told once');
  assert.ok(['blue', 'red'].includes(told.at(-1).teams.dee), 'with the newcomer on a team');
  const counts = Object.values(told.at(-1).teams).reduce((c, t) => ((c[t] = (c[t] ?? 0) + 1), c), {});
  assert.deepEqual(Object.values(counts).sort(), [2, 2], 'on the smaller team: two a side');
  // Back after a reload: the same team, told to their page alone.
  const team = told.at(-1).teams.dee;
  s.leave('dee');
  s.join('dee');
  assert.equal(s.all.filter((m) => m.t === 'eveningteams').length, before + 1, 'no message to everyone');
  assert.deepEqual(s.sent.get('dee').filter((m) => m.t === 'eveningteams').map((m) => m.teams.dee), [team], 'their page told their team again');
  // The admin (the host) is put on no team and nobody is told anything new.
  s.join('admin', 'admin');
  assert.equal(s.all.filter((m) => m.t === 'eveningteams').length, before + 1);
  assert.equal('admin' in s.game.host.teams, false);
});

test('without teams for the evening nobody is told any', () => {
  const s = setup();
  s.join('ann');
  s.join('bob');
  assert.equal(s.all.some((m) => m.t === 'eveningteams'), false);
  assert.equal(s.sent.get('bob').some((m) => m.t === 'eveningteams'), false);
});

test('"New evening", then the doors locked: those playing now still come back in after a drop; the muted told they may chat', () => {
  const s = setup();
  s.join('ann');
  s.join('kim');
  const h = s.game.host;
  h.admitted.add('kim');
  h.admitted.add('left'); // let in earlier, not here now
  h.muted.add('kim');
  h.act('admin', { op: 'reset' });
  assert.equal(h.admitted.size, 0, "the lock's own list goes with the reset");
  assert.equal(h.muted.size, 0);
  assert.ok(s.sent.get('kim').some((m) => m.code === 'youUnmuted'), 'kim told the chat is open again');
  h.act('admin', { op: 'lock', on: true });
  s.leave('ann');
  assert.equal(h.shut({ username: 'ann', role: 'player' }), false, 'ann, playing at the lock, comes back in');
  assert.equal(h.shut({ username: 'gone', role: 'player' }), true, 'someone from before the reset waits outside');
});

test("locked doors: only who played at the lock (or was let in since) comes in; an old name from an earlier evening waits outside", () => {
  const s = setup();
  s.join('ann');
  const h = s.game.host;
  // Names kept from earlier evenings (kept until the organiser deletes them): no key to the doors.
  h.teams.oldname = 0;
  h.scores.oldname = { points: 3, wins: 1, played: 1 };
  h.act('admin', { op: 'lock', on: true });
  assert.equal(h.shut({ username: 'oldname', role: 'guest', since: 1 }), true, 'a stranger using an old name is kept out');
  s.leave('ann');
  assert.equal(h.shut({ username: 'ann', role: 'player' }), false, 'ann, playing at the lock, back in after a drop');
  assert.equal(h.shut({ username: 'newbie', role: 'guest', since: 1 }), true);
  h.act('admin', { op: 'admit', name: 'newbie' });
  assert.equal(h.shut({ username: 'newbie', role: 'guest', since: 1 }), false, 'let in by the host while locked');
  assert.equal(h.shut({ username: 'boss', role: 'admin' }), false, 'the admin always');
  // Opened: the lock's list goes. Locked again: who plays then.
  h.act('admin', { op: 'lock', on: false });
  assert.equal(h.admitted.size, 0);
  s.join('cid');
  h.act('admin', { op: 'lock', on: true });
  assert.deepEqual([...h.admitted], ['cid'], 'only who plays at this lock');
  assert.equal(h.shut({ username: 'ann', role: 'player' }), true, 'ann, gone before this lock, waits to be let in');
  assert.equal(h.shut({ username: 'newbie', role: 'guest', since: 1 }), true);
});

test("a guest whose session ended is off the locked doors' list; an account stays on it", () => {
  const s = setup();
  s.join('gia', 'guest');
  s.join('acc', 'player');
  const h = s.game.host;
  h.act('admin', { op: 'lock', on: true });
  const now = Date.now();
  // Gia's session still runs: nothing changes.
  h.sweepLock(new Map([['k-gia', { username: 'gia', role: 'guest', expires: now + 1000 }]]), now);
  assert.ok(h.admitted.has('gia') && h.admitted.has('acc'));
  // Logged out or expired: gone from the list, and her name knocks like anyone's (someone else may have it now).
  h.sweepLock(new Map([['k-gia', { username: 'gia', role: 'guest', expires: now - 1 }]]), now);
  assert.ok(!h.admitted.has('gia'), 'the guest is off the list');
  assert.ok(h.admitted.has('acc'), "an account's name is its owner's alone: it stays");
  assert.equal(h.shut({ username: 'gia', role: 'guest', since: 1 }), true);
  assert.equal(h.shut({ username: 'acc', role: 'player' }), false);
  assert.equal(h.locked, true, 'the doors stay locked');
  // A guest the host let in is a guest too.
  h.shut({ username: 'newbie', role: 'guest', since: 1 });
  h.act('admin', { op: 'admit', name: 'newbie' });
  h.sweepLock(new Map(), now);
  assert.equal(h.shut({ username: 'newbie', role: 'guest', since: 1 }), true);
});

test('a bring-over still on its way is on the lock\'s list; one that never arrived is not', () => {
  const s = setup();
  s.join('ann');
  const h = s.game.host;
  const now = Date.now();
  h.bringing.set('coming', { by: 'admin', until: now + 5000, role: 'guest' });
  h.bringing.set('never', { by: 'admin', until: now - 1, role: 'guest' });
  h.act('admin', { op: 'lock', on: true });
  assert.ok(h.admitted.has('coming'), 'still on the way');
  assert.ok(!h.admitted.has('never'), 'never arrived: knocks like anyone');
  assert.equal(h.shut({ username: 'never', role: 'guest', since: 1 }), true);
});

test("8 hours after the host's last game free play is no longer calm; the scoreboard and teams stay", () => {
  const s = setup();
  s.join('ann');
  const h = s.game.host;
  const now = Date.now();
  h.hosted = true;
  h.hostedAt = now;
  h.teamCount = 2;
  h.teams.ann = 0;
  h.award(['ann'], ['ann']);
  h.endCalm(now + CALM_MS - 1);
  assert.equal(h.calm(), true, 'within 8 hours: still calm');
  const told = s.all.length;
  h.endCalm(now + CALM_MS);
  assert.equal(h.calm(), false, 'free play as on an ordinary day again');
  assert.ok(s.all.length > told, 'the pages told');
  assert.ok('ann' in h.scores && h.teams.ann === 0, 'the scores and the teams are kept');
  // A programme with a game still to come keeps it calm, as before.
  h.programme = [h.entry({ kind: 'hide', place: 'house' })];
  h.nextIndex = 0;
  assert.equal(h.calm(), true);
});

test("outside a hosted evening a player's team goes 30 s after they leave; during one it stays; pages only see who plays", () => {
  const s = setup();
  for (const n of ['ann', 'bob', 'cid']) s.join(n);
  const h = s.game.host;
  h.act('admin', { op: 'teams', count: 2 });
  const t = Date.now();
  s.leave('bob');
  h.forgetTeams(t + 29_000);
  assert.ok('bob' in h.teams, 'not yet: a move into a room is a leave and a join');
  const told = s.all.length;
  h.forgetTeams(t + 31_000);
  assert.ok(!('bob' in h.teams), 'gone: the teams hold only who plays');
  assert.ok(!('bob' in s.all.slice(told).find((m) => m.t === 'eveningteams').teams), 'the pages told');
  // Back within 30 s: the same team.
  const team = h.teams.cid;
  s.leave('cid');
  s.join('cid');
  h.forgetTeams(t + 120_000);
  assert.equal(h.teams.cid, team);
  // During a hosted evening the teams are kept until "Start a new evening".
  h.hosted = true;
  s.leave('ann');
  h.forgetTeams(t + 999_000);
  assert.ok('ann' in h.teams, 'kept');
  assert.ok(!('ann' in h.teamsMsg().teams), 'but never sent to the pages while ann is away');
  // A team game dealt outside a hosted evening (adopt), and "Start a new evening": no teams, no number.
  h.act('admin', { op: 'reset' });
  assert.equal(h.teamCount, 0);
  assert.deepEqual(Object.keys(h.teams), []);
});

test('the lock passes only the session it was made for: a guest name taken over after a logout knocks, even before the sweep', () => {
  const s = setup();
  s.join('gia', 'guest');
  s.join('acc', 'player');
  const h = s.game.host;
  const t = Date.now();
  h.act('admin', { op: 'lock', on: true });
  assert.equal(h.shut({ username: 'gia', role: 'guest', since: t - 60_000 }), false, 'gia, logged in before the lock, back in after a drop');
  // Gia logged out; someone else logs in as gia a minute later, before any sweep ran.
  assert.equal(h.shut({ username: 'gia', role: 'guest', since: t + 60_000 }), true, 'a newer session under her name knocks');
  assert.equal(h.shut({ username: 'gia', role: 'guest' }), true, 'a session without a known start knocks too');
  // An account's name passes only with an account's session, never a guest's.
  assert.equal(h.shut({ username: 'acc', role: 'player', since: t + 60_000 }), false);
  assert.equal(h.shut({ username: 'acc', role: 'guest', since: 1 }), true, "an account's name with a guest session knocks");
});

test("the host lets in ahead of a knock with the role the sessions show; nobody yet: the first session to come is bound", () => {
  const s = setup();
  s.join('ann');
  const h = s.game.host;
  const t = Date.now();
  s.game.auth.sessions = new Map([['k-pal', { username: 'pal', role: 'player', expires: t + 1000, since: t - 5000 }]]);
  h.act('admin', { op: 'lock', on: true });
  h.act('admin', { op: 'admit', name: 'pal' });
  assert.equal(h.lockGuests.has('pal'), false, "pal's session is an account's");
  assert.equal(h.shut({ username: 'pal', role: 'guest', since: 1 }), true, 'a guest under that name knocks');
  assert.equal(h.shut({ username: 'pal', role: 'player', since: t - 5000 }), false);
  // Nobody has the name yet: the first to come with it is let in and bound to it.
  h.act('admin', { op: 'admit', name: 'zoe' });
  assert.equal(h.shut({ username: 'zoe', role: 'guest', since: t + 10 }), false, 'the first session comes in');
  assert.equal(h.shut({ username: 'zoe', role: 'guest', since: t + 20 }), true, 'another, later session under the name knocks');
  assert.equal(h.shut({ username: 'zoe', role: 'guest', since: t + 10 }), false, 'the bound one again: in');
});
