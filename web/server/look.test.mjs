// Your character's look (Yoshi, 18 Dec 2026): the game's `look` message and the account's POST /api/account/look.
// Both read a look only through shared/look.mjs parseLook, keep only its own code, and allow one change a second.
import assert from 'node:assert/strict';
import test from 'node:test';
import { Accounts } from './accounts.mjs';
import { Auth } from './auth.mjs';
import { Game } from './game.mjs';

function game() {
  const g = new Game({ session: () => null, store: { addStats: async () => {} } }, []);
  const told = [];
  g.broadcast = (m, except) => told.push({ ...m, except });
  g.send = () => {};
  g.stampState = () => {};
  const now = Date.now();
  const p = {
    ws: { name: 'anna' }, key: 'k-anna', role: 'player', alive: true, protectedUntil: 0, drop: null, warp: 0, stamp: 0,
    state: { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, armed: true, flying: false, w: 'pistol', c: false },
    weapons: new Set(['pistol']), nades: [0, 0], window: now, msgs: 0, states: 0, others: 0, budget: 0.5, vbudget: 0.5, movedAt: now,
    hp: 100, score: { kills: 0, deaths: 0, points: 0 }, color: '#e0733a',
  };
  g.players.set('anna', p);
  return { g, p, told, send: (m) => g.handle('anna', p, JSON.stringify(m)) };
}

test('the look message: a code parseLook reads goes out as its own code, to the others, at most once a second', () => {
  const { g, p, told, send } = game();
  for (const l of ['b0s9o0c0', 'b0s1', 'b0s01o0c0', '<img>', 'b0s1o0c0b0', 12, null, 'b0s1o0c0'.repeat(4)]) send({ t: 'look', l });
  assert.deepEqual(told, [], 'nothing it cannot read');
  send({ t: 'look', l: 'b0s5o0c4', x: 1, name: 'bob' });
  send({ t: 'look', l: 'b0s2o0c1' });
  assert.deepEqual(told, [{ t: 'look', name: 'anna', l: 'b0s5o0c4', except: 'anna' }], 'once, under the sender\'s own name');
  assert.equal(p.look, 'b0s5o0c4');
  assert.equal(g.roster().find((r) => r.name === 'anna').look, 'b0s5o0c4', 'in the roster for those who join later');
  p.nextLook = 0;
  send({ t: 'look', l: 'b0s2o0c1' });
  assert.equal(told.length, 2);
});

test('the account keeps a look: only an account, only a code parseLook reads, one change a second', async () => {
  const accounts_ = new Map();
  const store = {
    meta: new Map(), sessions: [],
    async getMeta(k) { return this.meta.get(k) ?? null; }, async setMeta(k, v) { this.meta.set(k, v); },
    async pruneLog() {}, async log() {}, async loadSessions() { return []; }, async saveSession() {}, async deleteSession() {},
    async getAccount(n) { return accounts_.get(n) ?? null; },
    async updateAccount(n, patch) { const a = accounts_.get(n); if (!a) return false; Object.assign(a, patch); return true; },
    async pruneAccounts() { return []; }, async dropMailTokens() {}, async statsForAccountsOnly() {}, async listAccounts() { return [...accounts_.values()]; },
  };
  const auth = new Auth(store, false);
  auth.log = () => {};
  const accounts = new Accounts(auth, () => false);
  await accounts.init();
  accounts_.set('otto', { username: 'otto', email: 'otto@example.org', confirmed: true, created: new Date(), look: null });
  const otto = { username: 'otto', role: 'player' };
  assert.equal((await accounts.setLook({ username: 'g', role: 'guest' }, { look: 'b0s1o0c0' })).code, 'noAccount');
  assert.equal((await accounts.setLook({ username: 'admin', role: 'admin' }, { look: 'b0s1o0c0' })).code, 'noAccount');
  assert.equal((await accounts.setLook(otto, { look: 'b0s99o0c0' })).code, 'badLook');
  assert.equal((await accounts.setLook(otto, {})).code, 'badLook');
  assert.equal((await accounts.mine(otto)).look, null);
  assert.deepEqual(await accounts.setLook(otto, { look: 'b0s5o0c4' }), { ok: true, look: 'b0s5o0c4' });
  assert.equal((await accounts.setLook(otto, { look: 'b0s1o0c1' })).code, 'tooFast');
  assert.equal((await accounts.mine(otto)).look, 'b0s5o0c4');
  accounts_.get('otto').look = 'x<script>';
  assert.equal((await accounts.mine(otto)).look, null, 'a stored value it cannot read is no look');
});
