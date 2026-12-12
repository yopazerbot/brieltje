// The admin's passkeys (server/adminPasskeys.mjs), with WebAuthn answers made here as a device would: a real ES256 (and
// RS256) key pair from node:crypto, the attestation (fmt "none") and the assertions built by hand. Covers adding one,
// logging in, a wrong origin, a challenge used twice or too late, a non-admin, a removed passkey and the counter.
// Run: node --test server/adminPasskeys.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, randomBytes, sign } from 'node:crypto';

const secretPass = randomBytes(18).toString('base64url');
const previous = process.env.ADMIN_PASSWORD;
process.env.ADMIN_PASSWORD = secretPass;
const { Auth } = await import('./auth.mjs?passkeys');
const { rpOf } = await import('./adminPasskeys.mjs');
const { totp } = await import('./adminMfa.mjs');
if (previous === undefined) delete process.env.ADMIN_PASSWORD;
else process.env.ADMIN_PASSWORD = previous;

const ORIGIN = 'https://brieltje.be';
const RPID = 'brieltje.be';

function memoryStore() {
  return {
    meta: new Map(), sessions: [], passkeys: [], accounts: new Set(),
    async getMeta(key) { return this.meta.get(key) ?? null; },
    async setMeta(key, value) { this.meta.set(key, value); },
    async pruneLog() {}, async log() {},
    async loadSessions() { return this.sessions; },
    async saveSession(key, username, role, expires, device, since) { this.sessions.push({ key, username, role, expires, ...(device ? { device } : {}), ...(since ? { since } : {}) }); },
    async deleteSession(key) { this.sessions = this.sessions.filter((s) => s.key !== key); },
    async deleteSessionsOf(username) { this.sessions = this.sessions.filter((s) => s.username !== username); },
    async getAccount(name) { return this.accounts.has(name) ? { username: name } : null; },
    async listPasskeys() { return this.passkeys.map((p) => structuredClone(p)); },
    async addPasskey(p) { if (this.passkeys.some((x) => x.id === p.id)) return false; this.passkeys.push({ ...structuredClone(p), lastUsed: null, sessions: [] }); return true; },
    async updatePasskey(id, patch) { const p = this.passkeys.find((x) => x.id === id); if (!p) return false; Object.assign(p, structuredClone(patch)); return true; },
    async deletePasskey(id) { const n = this.passkeys.length; this.passkeys = this.passkeys.filter((x) => x.id !== id); return this.passkeys.length < n; },
    async deletePasskeys() { const n = this.passkeys.length; this.passkeys = []; return n; },
  };
}
const req = (ip = '192.0.2.5') => ({ headers: { origin: ORIGIN }, socket: { remoteAddress: ip } });

// ---- a tiny CBOR writer: unsigned and negative integers, byte and text strings, maps
function head(major, n) {
  if (n < 24) return Buffer.from([(major << 5) | n]);
  if (n < 256) return Buffer.from([(major << 5) | 24, n]);
  if (n < 65536) return Buffer.from([(major << 5) | 25, n >> 8, n & 255]);
  const b = Buffer.alloc(5);
  b[0] = (major << 5) | 26;
  b.writeUInt32BE(n, 1);
  return b;
}
function cbor(v) {
  if (typeof v === 'number') return v >= 0 ? head(0, v) : head(1, -1 - v);
  if (Buffer.isBuffer(v)) return Buffer.concat([head(2, v.length), v]);
  if (typeof v === 'string') return Buffer.concat([head(3, Buffer.byteLength(v)), Buffer.from(v)]);
  if (v instanceof Map) return Buffer.concat([head(5, v.size), ...[...v].flatMap(([k, x]) => [cbor(k), cbor(x)])]);
  throw new Error('cbor: unsupported');
}

const b64u = (b) => Buffer.from(b).toString('base64url');
const sha256 = (b) => createHash('sha256').update(b).digest();

/** A device with one discoverable credential: ES256 (default) or RS256. */
function device(alg = 'ES256') {
  const pair = alg === 'ES256' ? generateKeyPairSync('ec', { namedCurve: 'P-256' }) : generateKeyPairSync('rsa', { modulusLength: 2048 });
  const jwk = pair.publicKey.export({ format: 'jwk' });
  const cose = alg === 'ES256'
    ? new Map([[1, 2], [3, -7], [-1, 1], [-2, Buffer.from(jwk.x, 'base64url')], [-3, Buffer.from(jwk.y, 'base64url')]])
    : new Map([[1, 3], [3, -257], [-1, Buffer.from(jwk.n, 'base64url')], [-2, Buffer.from(jwk.e, 'base64url')]]);
  return { id: randomBytes(16), privateKey: pair.privateKey, cose: cbor(cose), counter: 0, userHandle: null };
}
function authData(rpId, flags, counter, attested) {
  const c = Buffer.alloc(4);
  c.writeUInt32BE(counter);
  return Buffer.concat([sha256(rpId), Buffer.from([flags]), c, ...(attested ? [attested] : [])]);
}
/** navigator.credentials.create's answer, as admin.js sends it. */
function attest(dev, options, { origin = ORIGIN, rpId = RPID, flags = 0x45 } = {}) {
  dev.userHandle = options.user.id;
  const clientDataJSON = Buffer.from(JSON.stringify({ type: 'webauthn.create', challenge: options.challenge, origin, crossOrigin: false }));
  const len = Buffer.alloc(2);
  len.writeUInt16BE(dev.id.length);
  const attested = Buffer.concat([Buffer.alloc(16), len, dev.id, dev.cose]);
  const attestationObject = cbor(new Map([['fmt', 'none'], ['attStmt', new Map()], ['authData', authData(rpId, flags, 0, attested)]]));
  return { id: b64u(dev.id), rawId: b64u(dev.id), type: 'public-key', response: { clientDataJSON: b64u(clientDataJSON), attestationObject: b64u(attestationObject), transports: ['internal'] } };
}
/** navigator.credentials.get's answer; the counter goes up by one unless `counter` is given. */
function assert_(dev, challenge, { origin = ORIGIN, rpId = RPID, flags = 0x05, counter } = {}) {
  dev.counter = counter ?? dev.counter + 1;
  const clientDataJSON = Buffer.from(JSON.stringify({ type: 'webauthn.get', challenge, origin, crossOrigin: false }));
  const data = authData(rpId, flags, dev.counter);
  const signature = sign('sha256', Buffer.concat([data, sha256(clientDataJSON)]), dev.privateKey);
  return { id: b64u(dev.id), rawId: b64u(dev.id), type: 'public-key', response: { clientDataJSON: b64u(clientDataJSON), authenticatorData: b64u(data), signature: b64u(signature), userHandle: dev.userHandle } };
}

async function setUp() {
  const store = memoryStore();
  const auth = new Auth(store, false);
  auth.log = () => {};
  auth.passkeys.rp = rpOf({ secure: false, configured: ORIGIN }); // as on brieltje.be
  await auth.loadSessions();
  const first = await auth.login(req(), 'yoshi', secretPass);
  assert.equal(first.role, 'admin');
  const s = { key: first.panel.key, username: 'yoshi' };
  return { store, auth, s };
}
async function addPasskey(auth, s, dev = device(), name = 'Laptop') {
  assert.equal((await auth.passkeys.reauthPassword(req(), s, secretPass, '')).ok, true);
  const { options } = await auth.passkeys.registerOptions(req(), s, name);
  assert.equal(options.authenticatorSelection.residentKey, 'required');
  assert.equal(options.authenticatorSelection.userVerification, 'required');
  assert.deepEqual(options.pubKeyCredParams.map((p) => p.alg), [-7, -257]);
  const r = await auth.passkeys.register(req(), s, attest(dev, options));
  assert.equal(r.ok, true, r.error);
  return dev;
}
async function passkeyLogin(auth, dev, opts = {}, ip = '192.0.2.5') {
  const o = await auth.passkeys.loginOptions(req(ip));
  assert.equal(o.options.userVerification, 'required');
  assert.deepEqual(o.options.allowCredentials ?? [], [], 'discoverable: no name, no list');
  return { id: o.id, r: await auth.passkeys.login(req(ip), o.id, assert_(dev, o.options.challenge, opts)) };
}

test('register: only after a re-check, with a name; the list shows name and dates, never the key', async () => {
  const { auth, s } = await setUp();
  assert.equal((await auth.passkeys.registerOptions(req(), s, 'iPhone')).code, 'reauthNeeded');
  assert.equal((await auth.passkeys.reauthPassword(req(), s, 'wrong', '')).code, 'wrongPassword');
  assert.equal((await auth.passkeys.registerOptions(req(), s, 'iPhone')).code, 'reauthNeeded');
  await addPasskey(auth, s, device(), 'iPhone');
  const list = await auth.passkeys.list();
  assert.equal(list.length, 1);
  assert.equal(list[0].name, 'iPhone');
  assert.ok(list[0].created);
  assert.equal(list[0].lastUsed, null);
  assert.equal(list[0].publicKey, undefined);
  // The re-check is used up by one passkey.
  assert.equal((await auth.passkeys.registerOptions(req(), s, 'Another')).code, 'reauthNeeded');
});

test('register: with two-step login on, the re-check needs the password and a fresh code', async () => {
  const { auth, s } = await setUp();
  const secret = randomBytes(20);
  auth.mfa.state = { secret, step: 0, recovery: [] };
  auth.mfa.save = async () => {};
  assert.equal((await auth.passkeys.reauthPassword(req(), s, secretPass, '')).code, 'wrongPassword');
  assert.equal((await auth.passkeys.reauthPassword(req(), s, secretPass, '000000')).code, 'wrongPassword');
  assert.equal(auth.passkeys.isFresh(s), false);
  const code = totp(secret, Math.floor(Date.now() / 30000));
  assert.equal((await auth.passkeys.reauthPassword(req(), s, 'wrong', code)).code, 'wrongPassword');
  assert.equal((await auth.passkeys.reauthPassword(req(), s, secretPass, code)).ok, true);
  assert.equal(auth.passkeys.isFresh(s), true);
});

test('register: RS256 works too; a wrong origin or a missing user verification is refused', async () => {
  const { auth, s } = await setUp();
  await addPasskey(auth, s, device('RS256'), 'Security key');
  for (const bad of [{ origin: 'https://brieltje.be.evil.example' }, { rpId: 'evil.example' }, { flags: 0x41 }]) {
    await auth.passkeys.reauthPassword(req(), s, secretPass, '');
    const { options } = await auth.passkeys.registerOptions(req(), s, 'Phone');
    assert.equal((await auth.passkeys.register(req(), s, attest(device(), options, bad))).code, 'passkeyFailed', JSON.stringify(bad));
  }
  assert.equal((await auth.passkeys.list()).length, 1);
});

test('login: a passkey alone gives the admin sessions of a password-and-code login, the panel included', async () => {
  const { auth, s } = await setUp();
  const dev = await addPasskey(auth, s);
  const { r } = await passkeyLogin(auth, dev);
  assert.equal(r.role, 'admin');
  assert.equal(r.username, 'yoshi');
  assert.ok(r.token && r.panel?.token);
  assert.equal(auth.sessions.get(r.panel.key).panel, true);
  assert.equal(auth.sessions.get(r.key).panel, false);
  assert.ok((await auth.passkeys.list())[0].lastUsed, 'last used is noted');
  // Two-step login on changes nothing: the passkey stands for both steps.
  auth.mfa.state = { secret: randomBytes(20), step: 0, recovery: [] };
  assert.equal((await passkeyLogin(auth, dev)).r.role, 'admin');
});

test('login: a wrong origin and a wrong relying party are refused (phishing)', async () => {
  const { auth, s } = await setUp();
  const dev = await addPasskey(auth, s);
  assert.equal((await passkeyLogin(auth, dev, { origin: 'https://brieltje-be.example' })).r.code, 'passkeyFailed');
  assert.equal((await passkeyLogin(auth, dev, { rpId: 'example.com' })).r.code, 'passkeyFailed');
  assert.equal((await passkeyLogin(auth, dev, { flags: 0x01 })).r.code, 'passkeyFailed', 'user verification is required');
});

test('login: a challenge works once, and not after 2 minutes (replay)', async () => {
  const { auth, s } = await setUp();
  const dev = await addPasskey(auth, s);
  const o = await auth.passkeys.loginOptions(req());
  const answer = assert_(dev, o.options.challenge);
  assert.equal((await auth.passkeys.login(req(), o.id, answer)).role, 'admin');
  assert.equal((await auth.passkeys.login(req(), o.id, answer)).code, 'passkeyExpired', 'the same answer again');
  const late = await auth.passkeys.loginOptions(req());
  auth.passkeys.challenges.get(`login:${late.id}`).until = Date.now() - 1;
  assert.equal((await auth.passkeys.login(req(), late.id, assert_(dev, late.options.challenge))).code, 'passkeyExpired');
  // A challenge from another browser's cookie is not this one's.
  const other = await auth.passkeys.loginOptions(req());
  const mine = await auth.passkeys.loginOptions(req());
  assert.equal((await auth.passkeys.login(req(), mine.id, assert_(dev, other.options.challenge))).code, 'passkeyFailed');
});

test('login: the counter must go up; 0 stays allowed for devices that never count', async () => {
  const { auth, s } = await setUp();
  const dev = await addPasskey(auth, s);
  assert.equal((await passkeyLogin(auth, dev, { counter: 5 })).r.role, 'admin');
  assert.equal((await passkeyLogin(auth, dev, { counter: 3 })).r.code, 'passkeyFailed', 'a counter that went back');
  assert.equal((await passkeyLogin(auth, dev, { counter: 5 })).r.code, 'passkeyFailed', 'the same counter again');
  assert.equal((await passkeyLogin(auth, dev, { counter: 6 })).r.role, 'admin');
  const still = await addPasskey(auth, s, device(), 'Phone');
  assert.equal((await passkeyLogin(auth, still, { counter: 0 })).r.role, 'admin');
  assert.equal((await passkeyLogin(auth, still, { counter: 0 })).r.role, 'admin');
});

test('a non-admin: a player has no panel session to add one with; a passkey never logs in under a player account', async () => {
  const { store, auth, s } = await setUp();
  const dev = await addPasskey(auth, s);
  const player = await auth.startSession('emma', 'player', 3600_000);
  const playerReq = { headers: { cookie: `${auth.names.session}=${player.token}; ${auth.names.panel}=${player.token}` }, socket: { remoteAddress: '192.0.2.9' } };
  assert.equal(auth.panelSession(playerReq), null);
  // The name it was added with became a player's account: refused, as the password login is.
  store.accounts.add('yoshi');
  assert.equal((await passkeyLogin(auth, dev)).r.code, 'nameAccount');
  store.accounts.delete('yoshi');
  // Kicked under that name a moment ago: refused too.
  auth.blocked.set('yoshi', Date.now() + 60_000);
  assert.equal((await passkeyLogin(auth, dev)).r.code, 'removed');
  auth.blocked.delete('yoshi');
  // No admin at all (no ADMIN_PASSWORD): nothing.
  auth.passkeys.on = false;
  assert.equal((await auth.passkeys.loginOptions(req())).code, 'adminOnly');
});

test('a removed passkey logs in no more, and the sessions it made end', async () => {
  const { auth, s } = await setUp();
  const dev = await addPasskey(auth, s);
  const { r } = await passkeyLogin(auth, dev);
  assert.ok(auth.sessions.has(r.panel.key));
  const id = (await auth.passkeys.list())[0].id;
  const gone = await auth.passkeys.remove(req(), s, id);
  assert.equal(gone.ok, true);
  assert.equal(gone.ended, 2);
  assert.equal(auth.sessions.has(r.panel.key), false);
  assert.equal(auth.sessions.has(r.key), false);
  assert.equal(auth.sessions.has(s.key), true, 'the password login stays');
  assert.equal((await passkeyLogin(auth, dev)).r.code, 'passkeyUnknown');
});

test('a new ADMIN_PASSWORD removes every passkey at the next start', async () => {
  const { store, auth, s } = await setUp();
  await addPasskey(auth, s);
  await auth.passkeys.load(true);
  assert.equal(store.passkeys.length, 0);
});

test('failed passkey logins count like wrong admin passwords, per address', async () => {
  const { auth, s } = await setUp();
  const dev = await addPasskey(auth, s);
  for (let i = 0; i < 10; i++) await auth.passkeys.login(req('198.51.100.7'), 'x'.repeat(32), assert_(dev, 'nope'));
  assert.equal((await auth.passkeys.loginOptions(req('198.51.100.7'))).code, 'tooMany');
  assert.equal((await auth.login(req('198.51.100.7'), 'yoshi', secretPass)).code, 'tooMany', 'the password waits too');
  assert.equal((await passkeyLogin(auth, dev, {}, '198.51.100.8')).r.role, 'admin', 'another address goes on');
});

test('re-check with a passkey already added opens adding another; a failed one counts', async () => {
  const { auth, s } = await setUp();
  const dev = await addPasskey(auth, s);
  const o = await auth.passkeys.reauthOptions(req(), s);
  assert.equal(o.options.allowCredentials.length, 1);
  assert.equal((await auth.passkeys.reauthPasskey(req(), s, assert_(dev, o.options.challenge))).ok, true);
  assert.equal(auth.passkeys.isFresh(s), true);
  const again = await auth.passkeys.reauthOptions(req(), s);
  assert.equal((await auth.passkeys.reauthPasskey(req(), s, assert_(dev, again.options.challenge, { origin: 'https://evil.example' }))).code, 'passkeyFailed');
  assert.equal(auth.codeFails.count(s.key, Date.now()), 1);
});

test('a passkey removed while a login with it saves its sessions: that login ends again and is refused', async () => {
  const { auth, s } = await setUp();
  const dev = await addPasskey(auth, s);
  const id = (await auth.passkeys.list())[0].id;
  const open = auth.adminByPasskey.bind(auth);
  const made = [];
  let removing;
  // Just as the login has made its sessions, before it writes them to the passkey, the admin removes it.
  auth.adminByPasskey = async (...a) => {
    const r = await open(...a);
    if (!r.error) made.push(r.key, r.panel?.key);
    removing = auth.passkeys.remove(req(), s, id);
    return r;
  };
  const { r } = await passkeyLogin(auth, dev);
  await removing;
  assert.equal(r.code, 'passkeyUnknown');
  assert.ok(made.filter(Boolean).length >= 2, 'the login had made its sessions');
  for (const k of made.filter(Boolean)) assert.equal(auth.sessions.has(k), false, 'and they are gone');
  assert.equal(auth.sessions.has(s.key), true, 'the password login stays');
});

test('two logins at once with one passkey: removing it ends the sessions of both', async () => {
  const { auth, s } = await setUp();
  const dev = await addPasskey(auth, s); // a synced passkey: it always sends 0
  const [a, b] = await Promise.all([passkeyLogin(auth, dev, { counter: 0 }, '192.0.2.5'), passkeyLogin(auth, dev, { counter: 0 }, '192.0.2.6')]);
  assert.ok(!a.r.error && !b.r.error, 'both logged in');
  const keys = [a.r.key, a.r.panel.key, b.r.key, b.r.panel.key];
  const id = (await auth.passkeys.list())[0].id;
  const gone = await auth.passkeys.remove(req(), s, id);
  assert.equal(gone.ended, 4);
  for (const k of keys) assert.equal(auth.sessions.has(k), false);
});

test('turning two-step login on removes passkeys added with the password alone, and the sessions they made', async () => {
  const { auth, s } = await setUp();
  const dev = await addPasskey(auth, s);
  const { r } = await passkeyLogin(auth, dev);
  auth.mfa.save = async () => {};
  auth.mfa.start(s.key, s.username);
  const secret = auth.mfa.pending.get(s.key).secret;
  const on = await auth.mfa.confirm(s.key, totp(secret, Math.floor(Date.now() / 30000)));
  assert.equal(on.ok, true);
  assert.deepEqual(await auth.passkeys.list(), []);
  assert.equal(auth.sessions.has(r.panel.key), false);
  assert.equal((await passkeyLogin(auth, dev)).r.code, 'passkeyUnknown');
});

test('a re-check with the password alone, made before two-step login went on, adds no passkey after', async () => {
  const { auth, s } = await setUp();
  assert.equal((await auth.passkeys.reauthPassword(req(), s, secretPass, '')).ok, true);
  const { options } = await auth.passkeys.registerOptions(req(), s, 'Late');
  auth.mfa.save = async () => {};
  auth.mfa.start(s.key, s.username);
  const secret = auth.mfa.pending.get(s.key).secret;
  assert.equal((await auth.mfa.confirm(s.key, totp(secret, Math.floor(Date.now() / 30000)))).ok, true);
  const r = await auth.passkeys.register(req(), s, attest(device(), options));
  assert.ok(r.error, 'refused');
  assert.equal(auth.passkeys.isFresh(s), false);
  assert.deepEqual(await auth.passkeys.list(), []);
});
