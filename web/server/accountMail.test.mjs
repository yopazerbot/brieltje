// The account's mails (server/accounts.mjs, server/accountMail.mjs): the welcome with its link, a link for a new
// password by name or by address, the new password through it, the address confirmed or changed, the word after a
// password change, the goodbye and the warning before an unused account goes. With a mailer that only keeps the mails.
// Run: node --test server/accountMail.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';

const previous = process.env.ADMIN_PASSWORD;
process.env.ADMIN_PASSWORD = randomBytes(18).toString('base64url');
const { Auth } = await import('./auth.mjs?accountMail');
const { Accounts } = await import('./accounts.mjs?accountMail');
const mails = await import('./accountMail.mjs');
if (previous === undefined) delete process.env.ADMIN_PASSWORD;
else process.env.ADMIN_PASSWORD = previous;

function memoryStore() {
  return {
    meta: new Map(), sessions: [], accounts: new Map(), tokens: [], stats: new Map(),
    async getMeta(key) { return this.meta.get(key) ?? null; },
    async setMeta(key, value) { this.meta.set(key, value); },
    async pruneLog() {}, async log() {},
    async loadSessions() { return this.sessions; },
    async saveSession(key, username, role, expires, device) { this.sessions.push({ key, username, role, expires, ...(device ? { device } : {}) }); },
    async deleteSession(key) { this.sessions = this.sessions.filter((s) => s.key !== key); },
    async deleteSessionsOf(username) { this.sessions = this.sessions.filter((s) => s.username !== username); },
    async createAccount(a) {
      if (this.accounts.has(a.username)) return false;
      this.accounts.set(a.username, { ...a, created: new Date(), seen: new Date(), disabled: false, confirmed: null, warned: null });
      return true;
    },
    async getAccount(name) { return this.accounts.get(name) ?? null; },
    async updateAccount(name, patch) {
      const a = this.accounts.get(name);
      if (!a) return false;
      for (const k of ['pass', 'disabled', 'email', 'lang', 'confirmed', 'warned']) if (k in patch) a[k] = patch[k] ?? null;
      if (patch.seen) { a.seen = new Date(); a.warned = null; }
      return true;
    },
    async deleteAccount(name) { this.tokens = this.tokens.filter((t) => t.username !== name); return this.accounts.delete(name); },
    async listAccounts() { return [...this.accounts.values()]; },
    async accountsByEmail(email, max) { return [...this.accounts.values()].filter((a) => a.email === email).slice(0, max); },
    async accountsToWarn(days, max) { const cut = Date.now() - days * 86400_000; return [...this.accounts.values()].filter((a) => a.seen.getTime() < cut && !a.warned && !a.disabled).slice(0, max); },
    async pruneAccounts() { return []; },
    async statsForAccountsOnly() {},
    async saveMailToken(t) { this.tokens.push({ ...t }); },
    async getMailToken(hash) { return this.tokens.find((t) => t.hash === hash && t.until > Date.now()) ?? null; },
    async takeMailToken(hash) { const n = this.tokens.length; this.tokens = this.tokens.filter((t) => t.hash !== hash); return this.tokens.length < n; },
    async dropMailTokens(username, kind = null) { this.tokens = this.tokens.filter((t) => t.until > Date.now() && !(t.username === username && (!kind || t.kind === kind))); },
  };
}

const req = (ip = '192.0.2.40') => ({ url: '/api/account', headers: {}, socket: { remoteAddress: ip } });
const settle = () => new Promise((r) => setTimeout(r, 60));

async function ready() {
  const store = memoryStore();
  const auth = new Auth(store, false);
  auth.log = () => {};
  await auth.loadSessions();
  const accounts = new Accounts(auth, () => false);
  await accounts.init();
  const sent = [];
  accounts.mailer = { ready: true, async send(list) { sent.push(...list); return list.map(() => true); } };
  accounts.site = 'https://example.test';
  return { store, auth, accounts, sent };
}
const linkIn = (m, kind) => new RegExp(`https://example\\.test/#${kind}=([A-Za-z0-9_-]{43})`).exec(m.text)?.[1];
async function signUp(accounts, username, email, lang = 'en') {
  const r = await accounts.register(req(), { username, email, password: 'a long walk home', age: true, lang });
  assert.ok(r.token, JSON.stringify(r));
}

test('signing up sends one welcome in the page language, with a link that confirms the address once', async () => {
  const { store, accounts, sent } = await ready();
  await signUp(accounts, 'liesl', 'liesl@example.org', 'nl');
  await settle();
  assert.equal(sent.length, 1);
  assert.equal(sent[0].to, 'liesl@example.org');
  assert.match(sent[0].subject, /Welkom in Brieltje, liesl/);
  assert.match(sent[0].html, /JE ACCOUNT/);
  assert.match(sent[0].html, /lang=nl#nl-accounts/);
  const token = linkIn(sent[0], 'confirm');
  assert.ok(token, 'a confirm link');
  assert.ok(!store.tokens.some((t) => t.hash === token), 'only the hash is stored');
  assert.equal(store.tokens[0].hash, createHash('sha256').update(token).digest('base64url'));
  assert.equal((await accounts.mine({ username: 'liesl', role: 'player' })).confirmed, false);
  assert.equal((await accounts.confirmEmail(req(), { token })).username, 'liesl');
  assert.equal((await accounts.mine({ username: 'liesl', role: 'player' })).confirmed, true);
  assert.equal((await accounts.confirmEmail(req(), { token })).code, 'linkOld', 'once only');
});

test('forgot: the same answer whatever is behind it, one mail per address with a link per account', async () => {
  const { accounts, sent } = await ready();
  await signUp(accounts, 'anna', 'family@example.org');
  await signUp(accounts, 'bert', 'family@example.org');
  await settle();
  sent.length = 0;
  const a = accounts.forgot(req('192.0.2.41'), { who: 'Family@Example.org', lang: 'en' });
  const b = accounts.forgot(req('192.0.2.42'), { who: 'nobody@example.org', lang: 'en' });
  const c = accounts.forgot(req('192.0.2.43'), { who: 'nobody', lang: 'en' });
  assert.deepEqual([a, b, c], [{ ok: true }, { ok: true }, { ok: true }]);
  await settle();
  assert.equal(sent.length, 1, 'only the address with accounts gets a mail');
  assert.match(sent[0].text, /anna/);
  assert.match(sent[0].text, /bert/);
  assert.equal((sent[0].text.match(/#reset=/g) ?? []).length, 2);
  // At once again from the same place: no second link per account (FORGOT_GAP), and the answer is the same.
  assert.deepEqual(accounts.forgot(req('192.0.2.41'), { who: 'anna', lang: 'en' }), { ok: true });
  await settle();
  assert.equal(sent.length, 1);
});

test('forgot: asks per address are counted', async () => {
  const { accounts } = await ready();
  for (let i = 0; i < 5; i++) assert.ok(accounts.forgot(req(), { who: `x${i}` }).ok);
  assert.equal(accounts.forgot(req(), { who: 'x9' }).code, 'tooMany');
  assert.equal(accounts.forgot(req('192.0.2.99'), { who: '' }).code, 'forgotEmpty');
});

test('a new password through the link: sessions end, the link works once, the address counts as confirmed, a word follows', async () => {
  const { auth, accounts, sent } = await ready();
  await signUp(accounts, 'liesl', 'liesl@example.org');
  const before = (await accounts.login(req(), { username: 'liesl', password: 'a long walk home' })).token;
  assert.ok(before);
  accounts.forgot(req('192.0.2.50'), { who: 'liesl' });
  await settle();
  const token = linkIn(sent.at(-1), 'reset');
  assert.equal((await accounts.resetCheck(req(), { token })).username, 'liesl');
  assert.equal((await accounts.resetPassword(req(), { token, password: 'short' })).code, 'passShort');
  const r = await accounts.resetPassword(req(), { token, password: 'another long walk' });
  assert.ok(r.ok && r.token && r.device, JSON.stringify(r));
  assert.equal(auth.session({ headers: { cookie: `${auth.names.session}=${before}` }, socket: {} }), null, 'the old session ended');
  assert.equal((await accounts.resetPassword(req(), { token, password: 'a third long walk' })).code, 'linkOld');
  assert.equal((await accounts.mine({ username: 'liesl', role: 'player' })).confirmed, true);
  assert.ok((await accounts.login(req('192.0.2.51'), { username: 'liesl', password: 'another long walk' })).token);
  await settle();
  assert.match(sent.at(-1).subject, /password was changed/);
  assert.match(sent.at(-1).text, /#forgot=liesl/);
});

test('links: wrong shapes, other kinds and a changed address do not work', async () => {
  const { store, accounts, sent } = await ready();
  await signUp(accounts, 'liesl', 'liesl@example.org');
  await settle();
  const confirm = linkIn(sent[0], 'confirm');
  assert.equal((await accounts.resetCheck(req(), { token: confirm })).code, 'linkOld', 'a confirm link is no reset link');
  assert.equal((await accounts.resetCheck(req(), { token: 'x' })).code, 'linkOld');
  assert.equal((await accounts.resetCheck(req(), { token: { $ne: 1 } })).code, 'linkOld');
  // A new address: the old address's links stop, it is told (the new one shown half), and the new one gets a link.
  // (Told only when it was confirmed: first a second link, so the first one still works below.)
  const s = { username: 'liesl', role: 'player' };
  store.accounts.get('liesl').confirmed = new Date().toISOString();
  assert.equal((await accounts.changeEmail(req(), s, { password: 'wrong one here', email: 'new@example.org' })).code, 'wrongPassword2');
  assert.ok((await accounts.changeEmail(req(), s, { password: 'a long walk home', email: 'New@Example.org' })).ok);
  await settle();
  assert.equal((await accounts.confirmEmail(req(), { token: confirm })).code, 'linkOld');
  const moved = sent.find((m) => m.to === 'liesl@example.org' && /address/.test(m.subject) && !/Confirm/.test(m.subject));
  assert.ok(moved, 'the old address is told');
  assert.ok(!moved.text.includes('new@example.org') && moved.text.includes('n•••@example.org'));
  const fresh = sent.find((m) => m.to === 'new@example.org');
  assert.ok(fresh && linkIn(fresh, 'confirm'));
  assert.equal((await accounts.mine(s)).confirmed, false);
});

test('the goodbye, the warning before an unused account goes, and no mail without a mailer', async () => {
  const { store, accounts, sent } = await ready();
  await signUp(accounts, 'liesl', 'liesl@example.org', 'nl');
  await settle();
  store.accounts.get('liesl').seen = new Date(Date.now() - 705 * 86400_000);
  await accounts.warn();
  assert.match(sent.at(-1).subject, /wordt verwijderd op/);
  assert.ok(store.accounts.get('liesl').warned);
  await accounts.warn();
  assert.equal(sent.filter((m) => /verwijderd op/.test(m.subject)).length, 1, 'warned once');
  store.accounts.get('liesl').confirmed = new Date().toISOString(); // a goodbye only to a confirmed address
  assert.ok((await accounts.deleteMine(req(), { username: 'liesl', role: 'player' }, { password: 'a long walk home' })).ok);
  await settle();
  assert.match(sent.at(-1).subject, /verwijderd/);
  assert.equal(store.tokens.length, 0, 'its links went with it');
  accounts.mailer = { ready: false, send: () => assert.fail('no mail without a key') };
  await signUp(accounts, 'anna', 'anna@example.org');
  await settle();
});

test('every mail escapes what goes into it and has a text part', () => {
  for (const lang of ['en', 'nl']) {
    const site = 'https://example.test';
    const name = 'a<b>';
    for (const m of [
      mails.welcomeMail({ name, email: 'x"@y.z', link: `${site}/#confirm=x`, lang, site }),
      mails.confirmMail({ name, link: `${site}/#confirm=x`, lang, site }),
      mails.resetMail({ links: [{ name, link: `${site}/#reset=x` }], lang, site }),
      mails.changedMail({ name, at: Date.now(), link: `${site}/#forgot=x`, lang, site }),
      mails.movedMail({ name, to: 'n@y.z', at: Date.now(), lang, site }),
      mails.deletedMail({ name, lang, site }),
      mails.unusedMail({ name, on: Date.now(), lang, site }),
    ]) {
      assert.ok(!m.html.includes('a<b>'), m.subject);
      assert.ok(m.text.length > 50 && m.subject);
    }
  }
});

test('no flood: an unconfirmed address hears nothing of changes, one address gets at most 6 mails a day, 3 address changes a day', async () => {
  const { accounts, sent } = await ready();
  await signUp(accounts, 'anna', 'victim@example.org');
  const s = { username: 'anna', role: 'player' };
  await settle();
  sent.length = 0;
  assert.ok((await accounts.changePassword(req(), s, { old: 'a long walk home', password: 'another long walk' })).ok);
  await settle();
  assert.equal(sent.length, 0, 'no word of a password change to an address nobody confirmed');
  for (let i = 0; i < 8; i++) await signUp(accounts, `flood${i}`, 'victim2@example.org');
  await settle();
  assert.equal(sent.filter((m) => m.to === 'victim2@example.org').length, 6);
  for (let i = 0; i < 3; i++) assert.ok((await accounts.changeEmail(req(), s, { password: 'another long walk', email: `n${i}@example.org` })).ok);
  assert.equal((await accounts.changeEmail(req(), s, { password: 'another long walk', email: 'n9@example.org' })).code, 'tooManyDay');
});

test('a stranger asking again and again does not use up the owner\'s own links', async () => {
  const { accounts, sent } = await ready();
  await signUp(accounts, 'liesl', 'liesl@example.org');
  await settle();
  sent.length = 0;
  let t = 1_000_000;
  for (let i = 0; i < 6; i++) { assert.ok(accounts.mayLink('liesl', t, 'stranger') === (i < 3)); t += 3 * 60_000; }
  assert.ok(accounts.mayLink('liesl', t, 'owner'), 'the owner, from elsewhere, still gets one');
  // And many sign-ups with someone's address use up its other mails, never its reset mails.
  for (let i = 0; i < 8; i++) await signUp(accounts, `fill${i}`, 'liesl@example.org');
  await settle();
  accounts.forgot(req('192.0.2.77'), { who: 'liesl' });
  await settle();
  assert.ok(sent.some((m) => /#reset=/.test(m.text)), 'the reset mail still goes');
});
