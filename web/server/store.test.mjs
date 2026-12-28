// The two stores behind one set of questions: the JSON file (local) and Postgres (brieltje.be). Everything the server asks of
// a store is asked here of both, with the same answers expected, so a mistake in a query shows before it is live.
// Postgres only when TEST_PG_URL names a throwaway one on this PC: `node tools/dev/store_pg.mjs` starts one and runs this.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FileStore, GAME_KINDS, PgStore } from './store.mjs';

const URL_PG = process.env.TEST_PG_URL ?? '';
/** Only a database made for this, on this PC: the test empties it. */
function throwaway(url) {
  const u = new URL(url);
  return ['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname) && u.pathname === '/brieltje_test';
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const day = (d) => new Date(Date.now() - d * 86400_000).toISOString().slice(0, 10);
const iso = (v) => (v === null || v === undefined ? null : new Date(v).toISOString());
const names = (rows) => rows.map((r) => r.username);
const byKey = (a, b) => (JSON.stringify(a) < JSON.stringify(b) ? -1 : 1);


const KINDS = [
  {
    name: 'file',
    skip: false,
    async open(t) {
      const dir = await mkdtemp(join(tmpdir(), 'briel-store-'));
      t.after(() => rm(dir, { recursive: true, force: true }));
      const s = new FileStore(join(dir, 'store.json'));
      await s.init();
      const again = async () => {
        const b = new FileStore(join(dir, 'store.json'));
        await b.init();
        return b;
      };
      return { s, again };
    },
  },
  {
    name: 'postgres',
    skip: URL_PG ? false : 'no TEST_PG_URL (node tools/dev/store_pg.mjs)',
    async open(t) {
      assert.ok(throwaway(URL_PG), 'TEST_PG_URL is not a throwaway database on this PC');
      const { default: pg } = await import('pg');
      const c = new pg.Client({ connectionString: URL_PG });
      await c.connect();
      await c.query('drop schema public cascade; create schema public');
      t.after(() => c.end());
      const open = async () => {
        const s = new PgStore(URL_PG);
        await s.init();
        t.after(() => s.pool.end());
        return s;
      };
      return { s: await open(), again: open, sql: (q, v) => c.query(q, v) };
    },
  },
];

/** One test per store. */
const both = (what, run) => {
  for (const k of KINDS) test(`${k.name}: ${what}`, { skip: k.skip }, async (t) => run(await k.open(t), t));
};
const account = (s, username, more = {}) => s.createAccount({ username, email: `${username}@example.org`, pass: 'hash', ...more });

both('accounts: made once, changed, listed, found by address, deleted with everything of theirs', async ({ s }) => {
  assert.equal(await account(s, 'anna', { lang: 'nl' }), true);
  assert.equal(await account(s, 'anna'), false, 'a taken name');
  await wait(5);
  assert.equal(await account(s, 'bert'), true);
  assert.equal(await s.getAccount('nobody'), null);
  const a = await s.getAccount('anna');
  assert.deepEqual({ ...a, created: 0, seen: 0, look: a.look ?? null }, { username: 'anna', email: 'anna@example.org', pass: 'hash', created: 0, seen: 0, disabled: false, lang: 'nl', confirmed: null, warned: null, look: null });
  assert.ok(Math.abs(Date.parse(iso(a.created)) - Date.now()) < 60_000);
  const at = new Date().toISOString();
  assert.equal(await s.updateAccount('anna', { pass: 'new', disabled: true, email: 'same@example.org', lang: 'en', confirmed: at, warned: at, look: 'b0s3o0c4' }), true);
  const b = await s.getAccount('anna');
  assert.deepEqual([b.pass, b.disabled, b.email, b.lang, iso(b.confirmed), iso(b.warned), b.look], ['new', true, 'same@example.org', 'en', at, at, 'b0s3o0c4']);
  await s.updateAccount('anna', { seen: true, disabled: false });
  assert.equal((await s.getAccount('anna')).warned, null, 'used again: the warning starts over');
  assert.equal(await s.updateAccount('nobody', { pass: 'x' }), false);
  await s.updateAccount('bert', { email: 'same@example.org' });
  assert.deepEqual(names(await s.accountsByEmail('same@example.org', 5)), ['bert', 'anna'], 'the newest first');
  assert.deepEqual(names(await s.accountsByEmail('same@example.org', 1)), ['bert']);
  const list = await s.listAccounts();
  assert.deepEqual(names(list), ['bert', 'anna']);
  assert.ok(list.every((r) => !('pass' in r)), 'never a password hash in the list');

  await s.addStats('anna', { kills: 3 });
  await s.saveZombieRun('anna', 'house', 4, 30, 1);
  await s.saveHomeGrant('anna', 'house', 1);
  await s.saveRaceTime('anna', 'foot@1', 60_000);
  await s.addGameWin('anna', 'tag');
  await s.saveMailToken({ hash: 'h1', username: 'anna', kind: 'reset', email: 'a@example.org', until: Date.now() + 60_000 });
  assert.equal(await s.deleteAccount('anna'), true);
  assert.equal(await s.deleteAccount('anna'), false);
  assert.equal(await account(s, 'anna'), true, 'the name is free again');
  assert.deepEqual(await s.leaderboard(), []);
  assert.deepEqual(await s.zombieBoard(null, 10), []);
  assert.deepEqual(await s.listHomeGrants(), []);
  assert.deepEqual([await s.racesOf('anna'), (await s.gamesOf('anna')).wins], [[], 0]);
  assert.equal(await s.getMailToken('h1'), null);
});

both('accounts: a name like a word of the language is only a name', async ({ s }) => {
  for (const n of ['__proto__', 'constructor']) {
    assert.equal(await s.getAccount(n), null);
    assert.equal(await account(s, n), true);
    await s.addStats(n, { kills: 1 });
    await s.addGameWin(n, 'hide');
    assert.equal((await s.gamesOf(n)).hide, 1);
  }
  assert.deepEqual((await s.leaderboard()).map((r) => [r.username, Number(r.kills)]).sort(), [['__proto__', 1], ['constructor', 1]]);
});

both('accounts: unused ones are found, warned once and removed', async ({ s }) => {
  await account(s, 'anna');
  await account(s, 'bert');
  await account(s, 'carl');
  await wait(10);
  assert.deepEqual(await s.accountsToWarn(1, 10), []);
  assert.deepEqual(await s.pruneAccounts(1), []);
  await s.updateAccount('bert', { warned: new Date().toISOString() });
  await s.updateAccount('carl', { disabled: true });
  const warn = await s.accountsToWarn(0, 10);
  assert.deepEqual(names(warn), ['anna']);
  assert.equal(warn[0].email, 'anna@example.org');
  await s.saveZombieRun('anna', 'house', 2, 5, 1);
  await wait(10);
  assert.deepEqual((await s.pruneAccounts(0)).sort(), ['anna', 'bert', 'carl']);
  assert.deepEqual(await s.listAccounts(), []);
});

both('mail links: kept by hash, used once, out when expired', async ({ s }) => {
  const t = (hash, more) => s.saveMailToken({ hash, username: 'anna', kind: 'reset', email: 'a@example.org', until: Date.now() + 60_000, ...more });
  await t('h1');
  await t('h2', { kind: 'confirm' });
  await t('h3', { until: Date.now() - 1000 });
  await t('h4', { username: 'bert' });
  const m = await s.getMailToken('h1');
  assert.deepEqual([m.username, m.kind, m.email], ['anna', 'reset', 'a@example.org']);
  assert.ok(Date.parse(iso(m.until)) > Date.now());
  assert.equal(await s.getMailToken('h3'), null, 'expired');
  assert.deepEqual([await s.takeMailToken('h1'), await s.takeMailToken('h1')], [true, false]);
  await t('h5');
  await s.dropMailTokens('anna', 'reset');
  assert.equal(await s.getMailToken('h5'), null);
  assert.ok(await s.getMailToken('h2'), 'another kind stays');
  assert.equal(await s.takeMailToken('h3'), false, 'the expired ones went along');
  await s.dropMailTokens('anna');
  assert.equal(await s.getMailToken('h2'), null);
  assert.ok(await s.getMailToken('h4'), "another player's stays");
});

both('homes: lasting access for accounts only, a newer code replaces, the admin\'s own gift stays', async ({ s }) => {
  await account(s, 'anna');
  await account(s, 'bert');
  assert.equal(await s.saveHomeGrant('ghost', 'house', 1), false);
  assert.equal(await s.saveHomeGrant('anna', 'house', 1), true);
  assert.equal(await s.saveHomeGrant('anna', 'house', 2), true);
  assert.equal(await s.saveHomeGrant('bert', 'house', -1), true);
  assert.equal(await s.saveHomeGrant('anna', 'bungalow', 1), true);
  const rows = await s.listHomeGrants();
  assert.deepEqual(rows.map(({ username, home, gen }) => ({ username, home, gen })).sort(byKey), [{ username: 'anna', home: 'bungalow', gen: 1 }, { username: 'anna', home: 'house', gen: 2 }, { username: 'bert', home: 'house', gen: -1 }].sort(byKey));
  assert.ok(rows.every((r) => r.at === iso(r.at)), 'when, as text');
  assert.equal(await s.deleteHomeGrants('house', null, true), 1, 'made with the code only');
  assert.deepEqual((await s.listHomeGrants()).map((r) => `${r.username}|${r.home}`).sort(), ['anna|bungalow', 'bert|house']);
  assert.equal(await s.deleteHomeGrants('house', 'bert'), 1);
  assert.equal(await s.deleteHomeGrants('house', 'bert'), 0);
  assert.equal(await s.deleteHomeGrants('bungalow'), 1);
});

both('Zombies: only a better run counts, the boards show accounts and the admin', async ({ s }) => {
  s.boardNames = ['yoshi'];
  for (const n of ['anna', 'bert']) await account(s, n);
  assert.equal(await s.saveZombieRun('ghost', 'house', 9, 99, 1), false);
  assert.equal(await s.saveZombieRun('anna', 'house', 4, 30, 2), true);
  assert.equal(await s.saveZombieRun('anna', 'house', 4, 30, 1), false, 'as good is not better');
  assert.equal(await s.saveZombieRun('anna', 'house', 3, 90, 1), false);
  assert.equal(await s.saveZombieRun('anna', 'house', 4, 31, 3), true);
  assert.equal(await s.saveZombieRun('anna', 'church', 6, 10, 1), true);
  assert.equal(await s.saveZombieRun('bert', 'house', 5, 10, 1), true);
  assert.equal(await s.saveZombieRun('yoshi', 'house', 4, 31, 1), true);
  const at = (rows) => rows.map((r) => [r.username, r.place, r.wave, r.kills, r.team]);
  assert.deepEqual(at(await s.zombieBoard('house', 10)), [['bert', 'house', 5, 10, 1], ['anna', 'house', 4, 31, 3], ['yoshi', 'house', 4, 31, 1]]);
  assert.deepEqual(at(await s.zombieBoard(null, 2)), [['anna', 'church', 6, 10, 1], ['bert', 'house', 5, 10, 1]], "each one's best anywhere");
  assert.ok(iso((await s.zombieBoard(null, 1))[0].at));
  s.boardNames = [];
  assert.deepEqual(names(await s.zombieBoard('house', 10)), ['bert', 'anna']);
  await s.zombieBestForAccountsOnly();
  s.boardNames = ['yoshi'];
  assert.deepEqual(names(await s.zombieBoard('house', 10)), ['bert', 'anna'], 'gone for good');
});

both('routes and party games: the best time, wins counted; the old finds go with their name', async ({ s }) => {
  s.boardNames = ['yoshi'];
  for (const n of ['anna', 'bert']) await account(s, n);
  assert.equal(await s.saveRaceTime('ghost', 'foot@1', 1), false);
  assert.equal(await s.saveRaceTime('anna', 'foot@1', 60_000), true);
  assert.equal(await s.saveRaceTime('anna', 'foot@1', 60_000), false);
  assert.equal(await s.saveRaceTime('anna', 'foot@1', 59_000), true);
  await wait(5);
  assert.equal(await s.saveRaceTime('yoshi', 'foot@1', 59_000), true);
  assert.equal(await s.saveRaceTime('bert', 'foot@1', 58_000), true);
  assert.equal(await s.saveRaceTime('bert', 'bike@1', 40_000), true);
  assert.deepEqual((await s.raceBoard('foot@1', 10)).map((r) => [r.username, r.ms]), [['bert', 58_000], ['anna', 59_000], ['yoshi', 59_000]]);
  assert.equal((await s.raceBoard('foot@1', 1)).length, 1);
  assert.deepEqual((await s.racesOf('bert')).sort(byKey), [{ route: 'bike@1', ms: 40_000 }, { route: 'foot@1', ms: 58_000 }]);
  assert.deepEqual([await s.racePlace('foot@1', 57_000), await s.racePlace('foot@1', 59_000), await s.racePlace('foot@1', 90_000), await s.racePlace('none@1', 5)], [1, 2, 4, 1]);

  assert.equal(await s.addGameWin('anna', 'chess'), false);
  assert.equal(await s.addGameWin('ghost', 'tag'), false);
  for (const k of ['tag', 'tag', 'flag']) assert.equal(await s.addGameWin('anna', k), true);
  for (const k of GAME_KINDS) await s.addGameWin('bert', k);
  const none = Object.fromEntries(GAME_KINDS.map((k) => [k, 0]));
  assert.deepEqual((await s.gameBoard(10)).map((r) => ({ ...r })), [
    { username: 'bert', wins: 5, ...Object.fromEntries(GAME_KINDS.map((k) => [k, 1])) },
    { username: 'anna', wins: 3, ...none, tag: 2, flag: 1 },
  ]);
  assert.deepEqual({ ...(await s.gamesOf('anna')) }, { wins: 3, ...none, tag: 2, flag: 1 });

  assert.equal(await s.removeScores('bert', 'race', 'bike@1'), 1);
  assert.equal(await s.removeScores('bert', 'race', 'bike@1'), 0);
  assert.equal(await s.removeScores('bert', 'race'), 1);
  assert.equal(await s.removeScores('bert', 'gnomes'), 0, 'out of the game');
  assert.equal(await s.removeScores('bert', 'games'), GAME_KINDS.length);
  assert.equal(await s.removeScores('anna', 'accounts'), 0, 'no such board');
  s.boardNames = [];
  await s.boardsForAccountsOnly();
  s.boardNames = ['yoshi'];
  assert.deepEqual([await s.racesOf('yoshi'), (await s.racesOf('anna')).length], [[], 1]);
});

both('at start: who found what in the old gnome hunt goes, and nothing else', async ({ s, again, sql }) => {
  await account(s, 'anna');
  await s.saveRaceTime('anna', 'foot@1', 60_000);
  await s.addGameWin('anna', 'tag');
  if (sql) {
    await sql('create table gnome_found (username text not null, gnome text not null, at timestamptz not null default now(), primary key (username, gnome))');
    await sql("insert into gnome_found (username, gnome) values ('anna', 'g1'), ('gone', 'g2')");
  } else {
    s.data.gnomeFound = [{ username: 'anna', gnome: 'g1', at: new Date().toISOString() }];
    await s.save();
  }
  for (let start = 0; start < 2; start++) { // (the second one finds nothing to remove)
    const b = await again();
    if (sql) assert.equal((await sql("select to_regclass('gnome_found') as t")).rows[0].t, null);
    else {
      await b.save();
      assert.ok(!(await readFile(b.file, 'utf8')).includes('gnomeFound'));
    }
    assert.deepEqual([await b.racesOf('anna'), (await b.gamesOf('anna')).tag, names(await b.listAccounts())], [[{ route: 'foot@1', ms: 60_000 }], 1, ['anna']]);
  }
});

both('fighting totals: added up, for accounts and the admin only', async ({ s }) => {
  s.boardNames = ['yoshi'];
  await account(s, 'anna');
  await s.addStats('anna', { kills: 2, headshots: 1 });
  await s.addStats('anna', { kills: 1, deaths: 4, wins: 1 });
  await s.addStats('yoshi', { kills: 1 });
  await s.addStats('ghost', { kills: 50 });
  const rows = async () => (await s.leaderboard()).map((r) => [r.username, r.kills, r.deaths, r.headshots, r.wins]).sort(byKey);
  assert.deepEqual(await rows(), [['anna', 3, 4, 1, 1], ['yoshi', 1, 0, 0, 0]]);
  await s.statsForAccountsOnly();
  await account(s, 'ghost');
  assert.deepEqual((await rows()).length, 2, "a new account starts at nothing, not with a guest's total");
});

both('sessions: kept over a restart, moved on, ended', async ({ s, again }) => {
  const now = Date.now();
  await s.saveSession('k1', 'anna', 'player', now + 60_000);
  await s.saveSession('k2', 'yoshi', 'admin', now + 60_000, 'panel', now);
  await s.saveSession('k3', 'old', 'guest', now - 1);
  await s.saveSession('k4', 'anna', 'player', now + 60_000);
  await s.touchSession('k1', now + 120_000);
  await s.touchSession('none', now);
  const b = await again();
  const rows = (await b.loadSessions(now)).map((r) => ({ key: r.key, username: r.username, role: r.role, expires: r.expires, device: r.device ?? null, since: r.since ?? null })).sort(byKey);
  assert.deepEqual(rows, [
    { key: 'k1', username: 'anna', role: 'player', expires: now + 120_000, device: null, since: null },
    { key: 'k2', username: 'yoshi', role: 'admin', expires: now + 60_000, device: 'panel', since: now },
    { key: 'k4', username: 'anna', role: 'player', expires: now + 60_000, device: null, since: null },
  ]);
  await b.deleteSession('k2');
  await b.deleteSessionsOf('anna');
  assert.deepEqual(await b.loadSessions(now), []);
});

both('passkeys: added once, their counter, last use and sessions, removed', async ({ s }) => {
  const key = (id, created) => ({ id, username: 'yoshi', name: 'Laptop', publicKey: 'cose', counter: 0, transports: ['internal', 'hybrid'], created });
  const [t1, t2] = [new Date(Date.now() - 1000).toISOString(), new Date().toISOString()];
  assert.equal(await s.addPasskey(key('p1', t1)), true);
  assert.equal(await s.addPasskey(key('p1', t1)), false);
  assert.equal(await s.addPasskey({ ...key('p2', t2), transports: [] }), true);
  assert.equal(await s.updatePasskey('p1', { counter: 5_000_000_000, lastUsed: t2, sessions: ['a', 'b'] }), true);
  assert.equal(await s.updatePasskey('p1', { counter: 5_000_000_001 }), true, 'only what is given changes');
  assert.equal(await s.updatePasskey('gone', { counter: 1 }), false);
  assert.deepEqual(await s.listPasskeys(), [
    { id: 'p1', username: 'yoshi', name: 'Laptop', publicKey: 'cose', counter: 5_000_000_001, transports: ['internal', 'hybrid'], created: t1, lastUsed: t2, sessions: ['a', 'b'] },
    { id: 'p2', username: 'yoshi', name: 'Laptop', publicKey: 'cose', counter: 0, transports: [], created: t2, lastUsed: null, sessions: [] },
  ]);
  assert.deepEqual([await s.deletePasskey('p1'), await s.deletePasskey('p1'), await s.deletePasskeys(), await s.deletePasskeys()], [true, false, 1, 0]);
});

both('furniture, cars and the settings', async ({ s }) => {
  const f = { item: 'chair', x: 1.5, y: 0.25, z: -3, yaw: 0.5, by: 'anna' };
  const [a, b] = [await s.addFurniture(f), await s.addFurniture({ ...f, item: 'table', by: null })];
  assert.ok(b > a);
  await s.updateFurniture(a, { ...f, x: 2.5, by: 'bert' });
  assert.deepEqual((await s.listFurniture()).map((r) => ({ ...r })), [{ id: a, ...f, x: 2.5, by: 'bert' }, { id: b, ...f, item: 'table', by: null }]);
  await s.deleteFurniture(a);
  assert.equal((await s.listFurniture()).length, 1);
  const put = await s.replaceFurniture([{ ...f, item: 'sofa' }, f], { furniture_seeded: '7', furniture_edited: '0' });
  assert.deepEqual(put.map((r) => ({ ...r })), [{ id: put[0].id, ...f, item: 'sofa' }, { id: put[1].id, ...f }]);
  assert.ok(put[0].id > b && put[1].id > put[0].id, 'never the number of a piece from before');
  assert.deepEqual((await s.listFurniture()).map((r) => ({ ...r })), put.map((r) => ({ ...r })));
  assert.deepEqual([await s.getMeta('furniture_seeded'), await s.getMeta('furniture_edited')], ['7', '0']);
  assert.deepEqual(await s.replaceFurniture([]), []);
  assert.deepEqual(await s.listFurniture(), []);

  const c = { kind: 'modely_white', x: 12.3456789, y: 0.1, z: -4, yaw: 1.1, by: 'yoshi' };
  const id = await s.addCar(c);
  assert.deepEqual((await s.listCars()).map((r) => ({ ...r })), [{ id, ...c }], 'to the last digit');
  await s.updateCar(id, { ...c, x: 7 });
  assert.equal((await s.listCars())[0].x, 7);
  await s.deleteCar(id);
  await s.addCar(c);
  await s.clearCars();
  assert.deepEqual(await s.listCars(), []);

  assert.equal(await s.getMeta('rules'), null);
  await s.setMeta('rules', '{"fly":true}');
  await s.setMeta('rules', '{"fly":false}');
  assert.equal(await s.getMeta('rules'), '{"fly":false}');
});

both('the login log: the newest first, counted per day, who played', async ({ s }) => {
  const [t, y] = [day(0), day(1)];
  await s.log({ time: `${y} 20:00:00`, event: 'mp_join', username: 'anna', ip: '192.0.2.1' });
  await s.log({ time: `${t} 10:00:00`, event: 'mp_join', username: 'anna', detail: 'x' });
  await s.log({ time: `${t} 09:00:00`, event: 'mp_join', username: 'anna' });
  await s.log({ time: `${t} 11:00:00`, event: 'login_failed', username: 'bert' });
  await s.log({ time: `${t} 11:30:00`, event: 'solo_start' });
  const last = await s.recentLog(2);
  assert.deepEqual(last.map((r) => [r.time, r.event, r.username ?? null]), [[`${t} 11:30:00`, 'solo_start', null], [`${t} 11:00:00`, 'login_failed', 'bert']]);
  assert.deepEqual((await s.logNames(y)).map((r) => ({ ...r })).sort(byKey), [
    { day: y, event: 'mp_join', username: 'anna', first: `${y} 20:00:00` },
    { day: t, event: 'mp_join', username: 'anna', first: `${t} 09:00:00` },
  ].sort(byKey));
  assert.deepEqual((await s.logCounts(t)).map((r) => ({ ...r })).sort(byKey), [{ day: t, event: 'mp_join', n: 2 }, { day: t, event: 'login_failed', n: 1 }, { day: t, event: 'solo_start', n: 1 }].sort(byKey));
  await s.pruneLog(90, 20_000);
  assert.equal((await s.recentLog(10)).length, 5);
});

both('daily numbers: added, the most, set, summed per day, week, month and range', async ({ s }) => {
  await s.addDaily('2026-12-06', { visits: 2, plays: 1 }); // a Sunday
  await s.addDaily('2026-12-06', { visits: 3 });
  await s.addDaily('2026-12-06', {});
  await s.addDaily('2026-12-07', { visits: 7 }); // the Monday after
  await s.addDaily('2027-01-01', { visits: 3_000_000_000 });
  await s.maxDaily('2026-12-05', 'peak_players', 4);
  await s.maxDaily('2026-12-05', 'peak_players', 2);
  const num = (rows) => rows.map((r) => ({ day: r.day, key: r.key, value: Number(r.value) })).sort(byKey);
  assert.deepEqual(num(await s.listDaily('2026-12-05', '2026-12-06')), [{ day: '2026-12-05', key: 'peak_players', value: 4 }, { day: '2026-12-06', key: 'plays', value: 1 }, { day: '2026-12-06', key: 'visits', value: 5 }]);
  assert.equal((await s.listDaily('2026-12-07')).length, 2);
  await s.setDaily('2026-12-06', { visits: 6 });
  await s.setDaily('2026-12-06', { visits: 6 });
  await s.setDaily('2026-12-06', {});
  const sum = async (by, keys = ['visits']) => (await s.sumDaily('2026-12-01', '2027-01-31', by, keys)).map((r) => ({ ...r })).sort(byKey);
  assert.deepEqual(await sum('day'), [{ b: '2026-12-06', key: 'visits', sum: 6, max: 6 }, { b: '2026-12-07', key: 'visits', sum: 7, max: 7 }, { b: '2027-01-01', key: 'visits', sum: 3e9, max: 3e9 }]);
  assert.deepEqual((await sum('week')).map((r) => [r.b, r.sum]), [['2026-11-30', 6], ['2026-12-07', 7], ['2026-12-28', 3e9]]);
  assert.deepEqual((await sum('month')).map((r) => [r.b, r.sum, r.max]), [['2026-12-01', 13, 7], ['2027-01-01', 3e9, 3e9]]);
  assert.deepEqual(await sum(''), [{ b: '', key: 'visits', sum: 3_000_000_013, max: 3e9 }]);
  assert.equal((await sum('', null)).length, 3, 'every key');
  assert.equal(await s.firstDaily(['peak_players']), '2026-12-06');
  assert.equal(await s.firstDaily(['peak_players', 'visits', 'plays']), null);
  assert.deepEqual((await s.daysWith('visits')).sort(), ['2026-12-06', '2026-12-07', '2027-01-01']);
  assert.deepEqual(await s.daysWith('visits', '2026-12-07', '2026-12-31'), ['2026-12-07']);
});

both("sketches and the day's visitor codes", async ({ s }) => {
  await s.setSketches('2026-12-06', { players: 'aaa', guests: 'bbb' });
  await s.setSketches('2026-12-06', { players: 'ccc' });
  await s.setSketches('2026-12-07', {});
  assert.deepEqual((await s.listSketches('2026-12-01', '2026-12-31')).map((r) => ({ ...r })).sort(byKey), [{ day: '2026-12-06', kind: 'guests', data: 'bbb' }, { day: '2026-12-06', kind: 'players', data: 'ccc' }]);
  assert.deepEqual(await s.listSketches('2026-12-07', '2026-12-31'), []);

  assert.equal(await s.visitSeed('2026-12-06', 'seed1'), 'seed1');
  assert.equal(await s.visitSeed('2026-12-06', 'seed2'), 'seed1', 'the first of the day stays');
  assert.deepEqual([await s.seeVisitor('2026-12-06', 'v1'), await s.seeVisitor('2026-12-06', 'v1'), await s.seeVisitor('2026-12-06', 'v2')], [true, false, true]);
  await s.forgetVisits('2026-12-06');
  assert.equal(await s.seeVisitor('2026-12-06', 'v1'), false, 'today stays');
  await s.forgetVisits('2026-12-07');
  assert.equal(await s.visitSeed('2026-12-06', 'seed3'), 'seed3');
});

both('sign-ups on the interest page: added, changed, files up to a number, taken out', async ({ s }) => {
  const id = await s.addInterest({ name: 'A', files: [] }, 'th');
  const two = await s.addInterest({ name: 'B', files: [] }, 'th2');
  assert.deepEqual(await s.getInterest(id), { id, data: { name: 'A', files: [] }, tokenHash: 'th' });
  assert.equal(await s.getInterest(9999), null);
  await s.updateInterest(id, { name: "it's \"C\" 😀", note: null });
  await s.updateInterest(9999, { name: 'x' });
  assert.deepEqual((await s.listInterest()).map((r) => [r.id, r.data.name]), [[two, 'B'], [id, "it's \"C\" 😀"]]);
  assert.deepEqual([await s.appendInterestFile(id, { size: 10 }, 2), await s.appendInterestFile(id, { size: 5 }, 2), await s.appendInterestFile(id, { size: 1 }, 2), await s.appendInterestFile(9999, { size: 1 }, 2)], [true, true, false, false]);
  assert.deepEqual([await s.countInterest(), await s.interestBytes()], [2, 15]);
  assert.deepEqual((await s.takeInterest(id)).files, [{ size: 10 }, { size: 5 }]);
  assert.equal(await s.takeInterest(id), null);
  await s.deleteInterest(two);
  assert.deepEqual([await s.countInterest(), await s.interestBytes()], [0, 0]);
});

both('sign-ups for the game night', async ({ s }) => {
  const id = await s.addGamenight({ name: 'A', status: 'received' }, 'th');
  const two = await s.addGamenight({ name: 'B' }, 'th2');
  await s.updateGamenight(id, { status: 'confirmed', links: { a: 1 } });
  assert.deepEqual(await s.getGamenight(id), { id, data: { name: 'A', status: 'confirmed', links: { a: 1 } }, tokenHash: 'th' });
  assert.equal(await s.getGamenight(9999), null);
  assert.deepEqual((await s.listGamenight()).map((r) => r.id), [two, id]);
  await s.deleteGamenight(two);
  assert.deepEqual([await s.clearGamenight(), await s.clearGamenight(), (await s.listGamenight()).length], [1, 0, 0]);
});

both('feedback and reports: listed newest first, a picture apart, a status, deleted together', async ({ s }) => {
  const f1 = await s.addFeedback({ stars: 5, note: 'fijn', ip: '192.0.2.1' });
  const f2 = await s.addFeedback({ stars: 1 });
  assert.deepEqual((await s.listFeedback(10)).map((r) => ({ ...r })), [{ id: f2, stars: 1 }, { id: f1, stars: 5, note: 'fijn', ip: '192.0.2.1' }]);
  assert.equal((await s.listFeedback(1))[0].id, f2);
  await s.pruneFeedbackIps(1);
  assert.equal((await s.listFeedback(10))[1].ip, '192.0.2.1', 'too young');
  await wait(10);
  await s.pruneFeedbackIps(0);
  assert.ok(!('ip' in (await s.listFeedback(10))[1]));
  await s.deleteFeedback(f1);
  assert.equal((await s.listFeedback(10)).length, 1);

  const jpeg = Buffer.from([0xff, 0xd8, 0, 1, 2, 0xff, 0xd9]);
  const r1 = await s.addReport({ note: 'stuck', ip: '192.0.2.1' });
  const r2 = await s.addReport({ note: 'dark' });
  await s.addReportPicture(r1, jpeg);
  assert.equal(await s.countReportPictures(), 1);
  assert.deepEqual((await s.listReports(10)).map((r) => [r.id, r.note, r.pic]), [[r2, 'dark', false], [r1, 'stuck', true]]);
  assert.deepEqual((await s.getReports([r2, r1, 9999])).map((r) => r.id), [r1, r2]);
  assert.deepEqual(Buffer.from(await s.getReportPicture(r1)), jpeg, 'byte for byte');
  assert.equal(await s.getReportPicture(r2), null);
  assert.deepEqual([await s.setReportStatus(r1, 'done'), await s.setReportStatus(9999, 'done')], [true, false]);
  assert.deepEqual(await s.openReportIds(10), [r2]);
  await wait(10);
  await s.pruneReports(0, 0, 365);
  assert.deepEqual([await s.countReportPictures(), await s.getReportPicture(r1), 'ip' in (await s.getReports([r1]))[0]], [0, null, false]);
  await s.deleteReport(r1);
  assert.deepEqual((await s.listReports(10)).map((r) => r.id), [r2]);
  await wait(10);
  await s.pruneReports(90, 90, 1);
  assert.equal((await s.listReports(10)).length, 1);
});

both('a restart keeps everything, and starting twice on the same data is fine', async ({ s, again }) => {
  await account(s, 'anna');
  await s.saveHomeGrant('anna', 'house', 3);
  await s.setMeta('homes', '{"house":1}');
  await s.addDaily('2026-12-06', { visits: 2 });
  const b = await again();
  assert.deepEqual([names(await b.listAccounts()), (await b.listHomeGrants())[0].gen, await b.getMeta('homes'), Number((await b.listDaily('2026-12-06'))[0].value)], [['anna'], 3, '{"house":1}', 2]);
});

test('postgres: a database from before the later columns is brought up to date', { skip: KINDS[1].skip }, async (t) => {
  assert.ok(throwaway(URL_PG));
  const { default: pg } = await import('pg');
  const c = new pg.Client({ connectionString: URL_PG });
  await c.connect();
  t.after(() => c.end());
  await c.query(`drop schema public cascade; create schema public;
    create table sessions (key text primary key, username text not null, role text not null, expires bigint not null);
    create table accounts (username text primary key, email text not null, pass text not null, created timestamptz not null default now(), seen timestamptz not null default now(), disabled boolean not null default false);
    create table zombie_best (username text not null references accounts (username), place text not null, wave integer not null, kills integer not null, team integer not null, at timestamptz not null default now(), primary key (username, place));
    insert into accounts (username, email, pass) values ('anna', 'a@example.org', 'hash');
    insert into sessions values ('k', 'anna', 'player', ${Date.now() + 60_000});`);
  const s = new PgStore(URL_PG);
  await s.init();
  t.after(() => s.pool.end());
  s.boardNames = ['yoshi'];
  assert.equal((await s.getAccount('anna')).look, null);
  assert.equal((await s.loadSessions(Date.now()))[0].since, null);
  assert.equal(await s.saveZombieRun('yoshi', 'house', 1, 1, 1), true, 'the admin has no account: the old tie is gone');
});

test('postgres: two sign-ups for one name at the same moment: one gets it', { skip: KINDS[1].skip }, async (t) => {
  const { s } = await KINDS[1].open(t);
  const got = await Promise.all(Array.from({ length: 4 }, () => account(s, 'anna')));
  assert.equal(got.filter(Boolean).length, 1);
  const seen = await Promise.all(Array.from({ length: 4 }, () => s.seeVisitor('2026-12-06', 'v')));
  assert.equal(seen.filter(Boolean).length, 1);
});

test('postgres: a change that breaks off halfway leaves everything as it was, and the pool goes on', { skip: KINDS[1].skip }, async (t) => {
  const { s, sql } = await KINDS[1].open(t);
  s.boardNames = [];
  const f = { item: 'chair', x: 1, y: 0, z: 0, yaw: 0, by: 'anna' };
  await account(s, 'anna');
  await s.addStats('anna', { kills: 3 });
  await s.addFurniture(f);
  await s.setMeta('furniture_seeded', '6');
  const all = async () => [names(await s.listAccounts()), (await s.leaderboard()).map((r) => r.kills), (await s.listFurniture()).map((r) => r.item), await s.getMeta('furniture_seeded')];
  const before = await all();
  // The third piece can't be stored; the last table of an account's rows is gone.
  await assert.rejects(s.replaceFurniture([f, f, { ...f, item: null }], { furniture_seeded: '7' }));
  assert.deepEqual(await all(), before);
  await sql('alter table game_wins rename to game_wins_away');
  await assert.rejects(s.deleteAccount('anna'));
  await assert.rejects(s.pruneAccounts(0));
  await assert.rejects(account(s, 'bert'));
  assert.deepEqual(await all(), before);
  await sql('alter table game_wins_away rename to game_wins');
  // The connection goes in the middle of one.
  await assert.rejects(s.tx(async (q) => {
    await q('delete from accounts');
    const { rows } = await q('select pg_backend_pid() as pid');
    await sql('select pg_terminate_backend($1)', [rows[0].pid]);
    await wait(50);
    await q('delete from furniture');
  }));
  assert.deepEqual(await all(), before);
  assert.deepEqual([s.pool.totalCount - s.pool.idleCount, await s.deleteAccount('anna'), await account(s, 'bert')], [0, true, true], 'every connection is back');
});

test('both stores answer the same questions', () => {
  const of = (C) => Object.getOwnPropertyNames(C.prototype).filter((k) => k !== 'constructor').sort();
  const own = ['boardSet', 'picFile', 'read', 'save', 'tx']; // their own helpers
  const asked = (C) => of(C).filter((k) => !own.includes(k));
  assert.deepEqual(asked(FileStore), asked(PgStore));
});
