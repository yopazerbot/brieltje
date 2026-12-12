import assert from 'node:assert/strict';
import test from 'node:test';
import { Auth, SESSION_CAP_MS, SESSION_MS, SESSION_SLIDE_MS } from './auth.mjs';

// A guest's (or the game's admin) session ended exactly 12 hours after its login, throwing a player out mid-evening.
// While its player is connected and active (game.mjs, every second: touchGame) its end now moves on to two hours from
// now, never past 24 hours after the login (session lifetime: the window a stolen cookie is worth stays bounded). An
// account's session, a panel's and a paired console's are never moved; one that ended stays ended.

function memoryStore() {
  return {
    meta: new Map(), sessions: [], touched: [],
    async getMeta(key) { return this.meta.get(key); },
    async setMeta(key, value) { this.meta.set(key, value); },
    async pruneLog() {}, async log() {},
    async loadSessions() { return this.sessions; },
    async saveSession(key, username, role, expires, device = null, since = null) { this.sessions.push({ key, username, role, expires, device, since }); },
    async touchSession(key, expires) { this.touched.push([key, expires]); const s = this.sessions.find((x) => x.key === key); if (s) s.expires = expires; },
    async deleteSession(key) { this.sessions = this.sessions.filter((s) => s.key !== key); },
    async deleteSessionsOf(username) { this.sessions = this.sessions.filter((s) => s.username !== username); },
    accounts: new Map(),
    async getAccount(name) { return this.accounts.get(name) ?? null; },
  };
}

const H = 3600_000;

test('an active guest past 12 hours keeps playing; never past 24 hours after the login', async () => {
  let clock = 1_800_000_000_000;
  const realNow = Date.now;
  Date.now = () => clock;
  try {
    const store = memoryStore();
    const auth = new Auth(store, false);
    auth.log = () => {};
    const { key } = await auth.startSession('ann', 'guest', SESSION_MS);
    const login = clock;
    // Early in the evening nothing is written: the 12 hours are further off than the slide.
    clock += 1 * H;
    auth.touchGame(key);
    assert.equal(store.touched.length, 0);
    // Playing on, touched every minute until well past 12 hours: still in.
    for (let t = 1 * H; t < 20 * H; t += 60_000) {
      clock = login + t;
      auth.touchGame(key);
    }
    const s = auth.sessions.get(key);
    assert.ok(s.expires > login + 20 * H, 'still on at 20 hours');
    assert.ok(s.expires <= clock + SESSION_SLIDE_MS);
    assert.ok(store.touched.length > 0 && store.touched.length < 50, `written now and then (${store.touched.length} times), not every minute`);
    assert.equal(store.sessions[0].expires, s.expires, 'the store has the same end: a restart keeps it');
    // Past the cap no touch helps: it ends 24 hours after the login.
    for (let t = 20 * H; t < 30 * H; t += 60_000) {
      clock = login + t;
      auth.touchGame(key);
    }
    assert.equal(auth.sessions.get(key).expires, login + SESSION_CAP_MS);
    clock = login + SESSION_CAP_MS + 1;
    assert.equal(auth.session({ headers: {} }), null);
  } finally {
    Date.now = realNow;
  }
});

test('an account, a panel and a paired console are never moved; nor an ended or unknown session', async () => {
  const store = memoryStore();
  const auth = new Auth(store, false);
  const now = Date.now();
  auth.sessions.set('acct', { username: 'a', role: 'player', expires: now + 60_000, since: now - 11 * H });
  auth.sessions.set('panel', { username: 'b', role: 'admin', expires: now + 60_000, panel: true, since: now - 11 * H });
  auth.sessions.set('paired', { username: 'c', role: 'admin', expires: now + 60_000, device: 'paired', since: now - 11 * H });
  auth.sessions.set('gone', { username: 'd', role: 'guest', expires: now - 1, since: now - 12 * H });
  for (const k of ['acct', 'panel', 'paired', 'gone', 'nobody']) auth.touchGame(k, now);
  assert.deepEqual(store.touched, []);
  assert.equal(auth.sessions.get('gone').expires, now - 1, 'an ended one stays ended');
});

test('a session from before this rule (no login time kept) is never moved: it ends at its first 12 hours', () => {
  // Session expiry bypass: a login time worked out from the end, which moves, would move the cap along with it.
  const store = memoryStore();
  const auth = new Auth(store, false);
  const start = Date.now();
  const first = start + 60_000; // its first end
  auth.sessions.set('old', { username: 'e', role: 'guest', expires: first });
  for (let t = 0; t < 40 * H; t += 60_000) auth.touchGame('old', start + t);
  assert.equal(auth.sessions.get('old').expires, first, 'never moved');
  assert.ok(auth.sessions.get('old').expires <= first - SESSION_MS + SESSION_CAP_MS, 'within 24 hours of its login');
  assert.deepEqual(store.touched, []);
});
