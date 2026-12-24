// The overview's numbers kept without a time limit (server/stats.mjs seal, report): a day that is over is sealed with
// its logins, sign-ups and feedback, and with sketches of its different players; the back-fill seals what the store
// has; a period of months still counts what the login log no longer holds; periods are checked.
// Run: node --test server/statsKeep.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FileStore } from './store.mjs';
import { Stats } from './stats.mjs';
import { plus } from './statsRange.mjs';

const SECRET = Buffer.alloc(32, 3).toString('base64url'); // a test key, never a real one

async function setup() {
  const dir = await mkdtemp(join(tmpdir(), 'briel-statskeep-'));
  const store = new FileStore(join(dir, 'store.json'));
  await store.init();
  return { store, done: () => rm(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 50 }) };
}
const game = { roster: () => [], board: () => ({ mode: {} }), pingOf: () => null };
function stats(store, at, secret = SECRET) {
  return new Stats(store, {
    json: (res, status, body) => Object.assign(res, { status, body }), clientKey: () => '192.0.2.1', game,
    readJson: async () => ({}), isAdmin: () => false, log: () => {}, secret, now: () => at,
  });
}
async function get(s, query) {
  const res = {};
  await s.handle({ method: 'GET', headers: {} }, res, new URL(`http://x/api/admin/stats${query}`), true);
  return res;
}
const be = (y, m, d, h = 12) => Date.UTC(y, m - 1, d, h - 1); // a Belgian winter hour (UTC+1); summer is an hour off, which is fine at noon

/** Six months of made-up days: every day 3 games, 10 minutes, 2 players at 20:00; players by name each week. */
async function fill(store, from, to) {
  for (let d = from; d <= to; d = plus(d, 1)) {
    await store.addDaily(d, { starts: 3, minutes: 10, game_players: 2, players_h20: 2, starts_kbm: 2, starts_touch: 1, game_visitors: 5 });
    await store.maxDaily(d, 'peak_players', d.endsWith('-15') ? 7 : 2);
    const n = Number(d.slice(8, 10));
    // A regular every day, a new name on each day of the month, someone alone on the 1st.
    store.data.audit.push({ time: `${d} 20:00:00`, event: 'join_ok', username: 'Regular' });
    store.data.audit.push({ time: `${d} 20:05:00`, event: 'join_ok', username: `${d.slice(0, 7)}-guest${n}` });
    if (n === 1) store.data.audit.push({ time: `${d} 21:00:00`, event: 'solo_start', username: 'Lonely' });
    store.data.audit.push({ time: `${d} 09:00:00`, event: 'login_failed' });
  }
  store.data.audit.push({ time: `${from} 08:00:00`, event: 'login_ok', username: 'admin' }); // the admin's name never counts
}

test('a day that is over is sealed once: logins, sign-ups and feedback kept after the log and the rows are gone', async () => {
  const { store, done } = await setup();
  try {
    await fill(store, '2026-06-01', '2026-07-31');
    store.data.interest.push({ id: 1, data: { at: '2026-06-10T18:00:00.000Z' }, tokenHash: 'x' });
    store.data.feedback.push({ id: 1, time: '2026-06-12 20:00:00', stars: 4, comment: 'fijn' }, { id: 2, time: '2026-06-12 21:00:00', stars: 2 });
    const a = stats(store, be(2026, 8, 1, 12));
    await a.ready;
    const june12 = store.data.daily['2026-06-12'];
    assert.equal(june12.sealed, 1);
    assert.equal(june12.sketched, 1);
    assert.equal(june12.fb_rated, 2);
    assert.equal(june12.fb_stars, 6);
    assert.equal(june12.fb_comments, 1);
    assert.equal(june12.failed, 1);
    assert.equal(june12.logins, 2); // two join_ok lines
    assert.equal(store.data.daily['2026-06-10'].signups, 1);
    assert.ok(!store.data.daily['2026-08-01'], 'today is not sealed');
    assert.ok(store.data.sketches['2026-06-12'].together && !store.data.sketches['2026-06-12'].alone);
    assert.ok(store.data.sketches['2026-06-01'].alone);
    const sealedOnce = JSON.stringify(store.data.daily);
    // Sealing again (another server, a restart) sets the same numbers: nothing is added twice.
    a.sealedTo = '';
    await a.seal();
    assert.equal(JSON.stringify(store.data.daily), sealedOnce);
    // The log is pruned after 90 days, a sign-up and the feedback are deleted: the sealed days keep their numbers.
    store.data.audit = store.data.audit.filter((e) => e.time >= '2026-09-14');
    store.data.interest = [];
    store.data.feedback = [];
    await fill(store, '2026-09-14', '2026-12-11');
    const b = stats(store, be(2026, 12, 12, 15));
    await b.ready;
    const r = await get(b, '?from=2026-06-01&to=2026-07-31');
    assert.equal(r.status, 200);
    assert.equal(r.body.cur.signups, 1);
    assert.equal(r.body.cur.fb_rated, 2);
    assert.equal(r.body.cur.logins, 61 * 2 + 1); // and the admin's own login
    assert.equal(r.body.cur.starts, 61 * 3);
    assert.equal(r.body.cur.peak_players, 7);
    assert.equal(r.body.cur.hours.players[20], 61 * 2);
    // 1 regular + 61 guests + 1 alone, from the sketches only (the log has none of these days).
    const n = r.body.names.cur;
    assert.equal(n.approx, true);
    assert.ok(Math.abs(n.all - 63) <= 2, `${n.all}`);
    assert.ok(Math.abs(n.together - 62) <= 2, `${n.together}`);
    assert.equal(n.alone, 1);
    assert.equal(r.body.namesFrom, '2026-06-01');
  } finally {
    await done();
  }
});

test('periods: presets, a custom range over months in weeks, the period before, and exact names within the log', async () => {
  const { store, done } = await setup();
  try {
    await fill(store, '2026-09-14', '2026-12-11');
    await store.addDaily('2026-12-12', { starts: 1 }); // today, already written
    const s = stats(store, be(2026, 12, 12, 15));
    await s.ready;
    const d30 = await get(s, '?period=d30');
    assert.equal(d30.status, 200);
    assert.deepEqual(d30.body.range, { from: '2026-11-13', to: '2026-12-12', days: 30, prevFrom: '2026-10-14', prevTo: '2026-11-12', today: false });
    assert.equal(d30.body.cur.starts, 29 * 3); // up to yesterday
    assert.equal(d30.body.today.starts, 1); // today apart, as the live view keeps it
    assert.equal(d30.body.prev.starts, 30 * 3);
    assert.equal(d30.body.names.cur.approx, false);
    assert.equal(d30.body.names.cur.all, 1 + 29 + 1); // the regular, a new guest a day, and someone alone on 1 December
    assert.equal(d30.body.names.cur.alone, 1);
    assert.equal(d30.body.chart.by, 'day');
    assert.equal(d30.body.chart.buckets.length, 30);
    const today = await get(s, '?period=today');
    assert.equal(today.body.range.today, true);
    assert.equal(today.body.yesterday.starts, 3);
    assert.equal(today.body.cur.starts, undefined);
    const year = await get(s, '?period=year');
    assert.equal(year.body.chart.by, 'week');
    assert.equal(year.body.chart.buckets.reduce((a, b) => a + (b.starts || 0), 0), year.body.cur.starts);
    const all = await get(s, '?period=all');
    assert.equal(all.body.range.from, '2026-09-14');
    assert.equal(all.body.prev, null);
    const custom = await get(s, '?from=2026-10-01&to=2026-10-31');
    assert.equal(custom.body.period, 'custom');
    assert.equal(custom.body.cur.starts, 31 * 3);
    assert.deepEqual([custom.body.range.prevFrom, custom.body.range.prevTo], ['2026-08-31', '2026-09-30']);
    for (const [q, code] of [['?from=2026-02-30&to=2026-03-01', 'badDate'], ['?from=2026-12-01', 'badDate'], ['?from=2026-12-10&to=2026-12-01', 'order'],
      ['?from=2026-12-01&to=2026-12-13', 'future'], ['?from=2020-01-01&to=2026-12-01', 'tooLong'], ['?period=forever', 'badPeriod']]) {
      const bad = await get(s, q);
      assert.equal(bad.status, 400, q);
      assert.equal(bad.body.code, code, q);
    }
  } finally {
    await done();
  }
});

test('without STATS_SECRET no sketch is kept, and a period before the log has no count of names', async () => {
  const { store, done } = await setup();
  try {
    await fill(store, '2026-06-01', '2026-06-30');
    const a = stats(store, be(2026, 7, 1), '');
    await a.ready;
    assert.deepEqual(store.data.sketches, {});
    assert.equal(store.data.daily['2026-06-05'].sealed, 1);
    assert.equal(store.data.daily['2026-06-05'].sketched, undefined);
    const b = stats(store, be(2026, 12, 12), '');
    await b.ready;
    const r = await get(b, '?from=2026-06-01&to=2026-06-30');
    assert.equal(r.body.names.cur, null);
    assert.equal(r.body.cur.logins, 61);
  } finally {
    await done();
  }
});

test('the admin numbers are admin only, GET only, and limited to 60 a minute', async () => {
  const { store, done } = await setup();
  try {
    const s = stats(store, be(2026, 12, 12));
    await s.ready;
    const res = {};
    await s.handle({ method: 'GET', headers: {} }, res, new URL('http://x/api/admin/stats?period=d7'), false);
    assert.equal(res.status, 403);
    let last;
    for (let i = 0; i < 61; i++) last = await get(s, '?period=today');
    assert.equal(last.status, 429);
  } finally {
    await done();
  }
});
