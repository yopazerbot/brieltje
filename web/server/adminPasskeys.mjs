// Passkeys for the admin (Yoshi, 12 Dec 2026: "add passkey, login to the admin"): Face ID, Windows Hello, a phone or a
// security key logs in to brieltje.be/admin on its own. A passkey replaces the password and the app's code at once
// (Yoshi's choice); the password with the code stays as the way in without one.
//
// - WebAuthn (W3C), checked by @simplewebauthn/server. The browser's own navigator.credentials API asks the device
//   (web/public/admin/admin.js); the device keeps the private key and checks the face, finger or PIN itself. Only
//   the public key, its id, the name the admin gave it and two dates are kept here: no biometric data ever reaches us.
// - Bound to the real site: the origin and the relying party's id come from WEBAUTHN_ORIGIN, else brieltje.be on
//   Railway and localhost in development (rpOf), never from the request's Host header. A look-alike site's
//   signature is for its own origin, and is refused (phishing).
// - Every challenge is random (32 bytes), used once and good for 2 minutes. A login's waits under a random id in a
//   short-lived HttpOnly cookie; a registration's and a re-check's under the panel session. Taken out of the map
//   before it is checked, so the same answer never counts twice (replay).
// - Discoverable passkeys with user verification required: a login needs no name, and the device always checks
//   who holds it. ES256 and RS256 only. The signature counter must go up (0 stays allowed for the devices that
//   don't count): a cloned authenticator that falls behind is refused.
// - Adding one needs a fresh check of who is at the keyboard (REAUTH_MS): the admin password with the app's code
//   when two-step login is on, or a passkey already added. A session someone took over can't add their own.
// - A passkey login is the same admin login as the password's (server/auth.mjs openAdmin): the panel's session and
//   the game's, the same checks of the name, logged as login_ok with "passkey". Failed ones count like wrong admin
//   passwords, per address and in all; a passkey login is refused while its address is over the limit.
// - Removing a passkey ends the sessions it made. Changing ADMIN_PASSWORD in Railway removes every passkey at the
//   next start (as it turns two-step login off), and "Log out every other admin session" ends their sessions too.

import { randomBytes } from 'node:crypto';
import { generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse } from '@simplewebauthn/server';

export const CHALLENGE_MS = 2 * 60_000;
export const REAUTH_MS = 5 * 60_000; // a re-check opens adding a passkey for this long
export const MAX_PASSKEYS = 10;
const ALGS = [-7, -257]; // ES256, RS256 (COSE)
const PENDING = 500; // challenges waiting, everyone together: the oldest go first
const ASKS = 30; // login challenges per address in ASK_WINDOW_MS
const ASK_WINDOW_MS = 15 * 60_000;
const PANEL_ASKS = 20; // registration and re-check challenges per admin session in ASK_WINDOW_MS
const B64U = /^[A-Za-z0-9_-]+$/;

/** A small count of events per key in a window (the login challenges asked per address, per session). */
class Window {
  constructor(ms) {
    this.ms = ms;
    this.map = new Map();
  }
  over(key, max, now = Date.now()) {
    const list = (this.map.get(key) ?? []).filter((t) => now - t < this.ms);
    if (list.length >= max) return true;
    list.push(now);
    this.map.set(key, list);
    if (this.map.size > 5000) for (const [k, l] of this.map) if (!l.some((t) => now - t < this.ms)) this.map.delete(k);
    return false;
  }
}

/**
 * The relying party: the site's origin and its id. WEBAUTHN_ORIGIN (an https origin, or http://localhost) when set;
 * else brieltje.be when served over HTTPS (Railway), and localhost in development, where the page's own origin counts
 * only when it is http://localhost with a port (the Vite dev server and a local server.mjs differ in port).
 */
export function rpOf({ secure, configured = process.env.WEBAUTHN_ORIGIN }) {
  let fixed = null;
  if (configured) {
    try {
      const u = new URL(configured);
      if (u.protocol === 'https:' || (u.protocol === 'http:' && u.hostname === 'localhost')) fixed = { rpID: u.hostname, origin: u.origin };
    } catch {
      // not a URL: the default below
    }
    if (!fixed) console.error(JSON.stringify({ event: 'webauthn_origin_ignored' }));
  }
  if (!fixed && secure) fixed = { rpID: 'brieltje.be', origin: 'https://brieltje.be' };
  return (req) => {
    if (fixed) return fixed;
    const o = String(req?.headers?.origin || '');
    return { rpID: 'localhost', origin: /^http:\/\/localhost(:\d{1,5})?$/.test(o) ? o : 'http://localhost:8080' };
  };
}

const text = (v, max) => typeof v === 'string' && v.length > 0 && v.length <= max && B64U.test(v);

/** A browser's answer, checked for shape and size before the library reads it: only what it needs, kept. */
function cleanAnswer(r, kind) {
  if (!r || typeof r !== 'object' || r.type !== 'public-key' || !text(r.id, 1400) || r.rawId !== r.id) return null;
  const x = r.response;
  if (!x || typeof x !== 'object' || !text(x.clientDataJSON, 1500)) return null;
  const base = { id: r.id, rawId: r.id, type: 'public-key', clientExtensionResults: {} };
  if (kind === 'create') {
    if (!text(x.attestationObject, 2400)) return null;
    const transports = Array.isArray(x.transports) ? x.transports.filter((t) => typeof t === 'string' && /^[a-z-]{2,20}$/.test(t)).slice(0, 6) : [];
    return { ...base, response: { clientDataJSON: x.clientDataJSON, attestationObject: x.attestationObject, transports } };
  }
  if (!text(x.authenticatorData, 1500) || !text(x.signature, 800)) return null;
  if (x.userHandle != null && !text(x.userHandle, 128)) return null;
  return { ...base, response: { clientDataJSON: x.clientDataJSON, authenticatorData: x.authenticatorData, signature: x.signature, ...(x.userHandle ? { userHandle: x.userHandle } : {}) } };
}

const NO = {
  expired: { error: 'The passkey request expired. Try again.', code: 'passkeyExpired', status: 400 },
  unknown: { error: "This passkey isn't known here. Log in with the password, then add it under Security.", code: 'passkeyUnknown', status: 401 },
  failed: { error: "The passkey couldn't be checked. Try again.", code: 'passkeyFailed', status: 401 },
  bad: { error: "The browser's answer was not understood. Try again.", code: 'passkeyBad', status: 400 },
  tooMany: { error: 'Too many attempts. Try again in 15 minutes.', code: 'tooMany', status: 429 },
  noAdmin: { error: 'No admin password is set.', code: 'adminOnly', status: 403 },
  reauth: { error: 'Confirm it is you first: the password and code, or a passkey.', code: 'reauthNeeded', status: 401 },
};

export class AdminPasskeys {
  /** `auth`: server/auth.mjs. `on`: there is an admin (ADMIN_PASSWORD). `secure`: HTTPS (the cookie's prefix, the RP). */
  constructor(auth, { on, secure, origin } = {}) {
    this.auth = auth;
    this.store = auth.store;
    this.on = !!on;
    this.secure = !!secure;
    this.rp = rpOf({ secure, ...(origin !== undefined ? { configured: origin } : {}) });
    this.cookieName = `${secure ? '__Host-' : ''}briel_passkey`;
    this.challenges = new Map(); // 'login:<id>' | 'register:<session>' | 'reauth:<session>' -> { challenge, until, name? }
    this.fresh = new Map(); // panel session key -> until: re-checked, may add a passkey
    this.asks = new Window(ASK_WINDOW_MS);
    this.gen = 0; // raised when a passkey goes: a login still saving its session with it gets none
    this.turn = Promise.resolve(); // checks one at a time: two answers can't both pass the same counter
  }

  /** Start-up: ADMIN_PASSWORD changed, so every passkey goes (as two-step login goes off, server/adminMfa.mjs). */
  async load(passwordChanged) {
    if (!passwordChanged || !this.on) return;
    const n = await this.store.deletePasskeys();
    if (n) this.auth.log('passkeys_reset', null, { detail: `ADMIN_PASSWORD changed: ${n} passkeys removed` });
  }

  /** Two-step login turned on: passkeys added before it, with the password alone, go (server/adminMfa.mjs confirm). */
  async dropAll(why) {
    // Before any await: re-checks made with the password alone, and passkeys being added with them, count no more.
    this.gen++;
    this.fresh.clear();
    for (const k of [...this.challenges.keys()]) if (!k.startsWith('login:')) this.challenges.delete(k);
    const rows = await this.serial(async () => {
      const all = await this.store.listPasskeys();
      if (all.length) await this.store.deletePasskeys();
      return all;
    });
    for (const p of rows) for (const k of p.sessions ?? []) {
      this.auth.sessions.delete(k);
      await this.store.deleteSession(k);
    }
    if (rows.length) this.auth.log('passkeys_reset', null, { detail: `${why}: ${rows.length} passkeys removed` });
    return rows.length;
  }

  async userId() {
    let id = await this.store.getMeta('admin_passkey_user');
    if (!id) await this.store.setMeta('admin_passkey_user', (id = randomBytes(32).toString('base64url')));
    return id;
  }

  put(key, entry, now = Date.now()) {
    for (const [k, c] of this.challenges) if (c.until < now) this.challenges.delete(k);
    while (this.challenges.size >= PENDING) this.challenges.delete(this.challenges.keys().next().value);
    this.challenges.delete(key);
    this.challenges.set(key, { ...entry, until: now + CHALLENGE_MS });
  }

  /** A challenge taken out (never used twice), or null when there is none or it expired. */
  take(key, now = Date.now()) {
    const c = this.challenges.get(key);
    this.challenges.delete(key);
    return c && c.until >= now ? c : null;
  }

  cookie(value, maxAgeS = CHALLENGE_MS / 1000) {
    return this.auth.setCookie(this.cookieName, value, maxAgeS);
  }

  cookieOf(req) {
    const m = String(req.headers.cookie || '').match(new RegExp(`(?:^|;\\s*)${this.cookieName}=([A-Za-z0-9_-]{32})(?:;|$)`));
    return m ? m[1] : '';
  }

  /** What the panel lists: name, when added, when last used. Never the key. */
  async list() {
    return (await this.store.listPasskeys()).map((p) => ({ id: p.id, name: p.name, username: p.username, created: p.created, lastUsed: p.lastUsed ?? null }));
  }

  /** One check at a time (the counter is read, checked and written in one go). */
  serial(fn) {
    const run = this.turn.then(fn, fn);
    this.turn = run.catch(() => {});
    return run;
  }

  /** An assertion checked against the stored passkeys: { passkey, counter } or a refusal. */
  async verifyAssertion(req, answer, expectedChallenge) {
    const response = cleanAnswer(answer, 'get');
    if (!response) return NO.bad;
    const { rpID, origin } = this.rp(req);
    return this.serial(async () => {
      const passkey = (await this.store.listPasskeys()).find((p) => p.id === response.id);
      if (!passkey) return NO.unknown;
      if (response.response.userHandle && response.response.userHandle !== (await this.userId())) return NO.unknown;
      let v;
      try {
        v = await verifyAuthenticationResponse({
          response, expectedChallenge, expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: true,
          credential: { id: passkey.id, publicKey: Buffer.from(passkey.publicKey, 'base64url'), counter: Number(passkey.counter) || 0, transports: passkey.transports },
        });
      } catch {
        return NO.failed;
      }
      if (!v.verified || v.authenticationInfo.credentialID !== passkey.id) return NO.failed;
      const lastUsed = new Date().toISOString();
      if (!(await this.store.updatePasskey(passkey.id, { counter: v.authenticationInfo.newCounter, lastUsed }))) return NO.unknown; // removed meanwhile
      return { passkey: { ...passkey, counter: v.authenticationInfo.newCounter, lastUsed } };
    });
  }

  // ---- logging in, no session yet

  /** A login's challenge: the options for navigator.credentials.get, and the id for its cookie. */
  async loginOptions(req) {
    if (!this.on) return NO.noAdmin;
    if (this.auth.addressLimited(req) || this.asks.over(`a:${this.auth.addressOf(req)}`, ASKS)) return NO.tooMany;
    const { rpID } = this.rp(req);
    const options = await generateAuthenticationOptions({ rpID, userVerification: 'required', timeout: CHALLENGE_MS, allowCredentials: [] });
    const id = randomBytes(24).toString('base64url');
    this.put(`login:${id}`, { challenge: options.challenge });
    return { options, id };
  }

  /** A login with a passkey: the same admin sessions as the password's (server/auth.mjs openAdmin), or a refusal. */
  async login(req, cookieId, answer) {
    if (!this.on) return NO.noAdmin;
    if (this.auth.addressLimited(req)) return NO.tooMany;
    const failed = (r) => {
      this.auth.adminFailed(req, 'login_passkey_failed', r.code);
      return r;
    };
    const c = cookieId ? this.take(`login:${cookieId}`) : null;
    if (!c) return failed(NO.expired);
    const gen = this.gen;
    const v = await this.verifyAssertion(req, answer, c.challenge);
    if (v.error) return failed(v);
    const r = await this.auth.adminByPasskey(req, v.passkey.username, () => (this.gen !== gen ? NO.unknown : null));
    if (r.error) return r;
    // The sessions it made, kept with it: removing the passkey ends them (remove).
    const mine = [r.key, ...(r.panel ? [r.panel.key] : [])];
    // Read again and written in the queue: two logins at once with one passkey each keep their sessions (the second
    // write no longer overwrites the first's list), and a remove in the same queue sees both.
    const kept = await this.serial(async () => {
      const now = (await this.store.listPasskeys()).find((p) => p.id === v.passkey.id);
      if (!now || this.gen !== gen) return false;
      const live = (now.sessions ?? []).filter((k) => this.auth.sessions.has(k));
      return this.store.updatePasskey(now.id, { sessions: [...live, ...mine] });
    });
    // Removed while this login was saving (remove read its sessions before these were written): end them again.
    if (!kept || this.gen !== gen) {
      for (const k of mine) {
        this.auth.sessions.delete(k);
        await this.store.deleteSession(k);
      }
      return NO.unknown;
    }
    return r;
  }

  // ---- in the panel, with its session `s`

  /** Re-checked with the admin password (and the app's code when two-step login is on). */
  async reauthPassword(req, s, password, code) {
    if (!this.on) return NO.noAdmin;
    if (this.auth.codeLimited(req, s.key)) return NO.tooMany;
    let ok = this.auth.adminPasswordIs(password);
    if (ok && this.auth.mfa.on) ok = await this.auth.mfa.check(code);
    if (!ok) {
      this.auth.codeWrong(req, s.username, s.key, 'passkey_reauth_failed');
      return { error: this.auth.mfa.on ? 'The password or the code is not right.' : 'Wrong password.', code: 'wrongPassword', status: 401 };
    }
    this.fresh.set(s.key, Date.now() + REAUTH_MS);
    return { ok: true, until: REAUTH_MS };
  }

  /** Re-checking with a passkey already added: its challenge, for this session only. */
  async reauthOptions(req, s) {
    if (!this.on) return NO.noAdmin;
    if (this.auth.codeLimited(req, s.key) || this.asks.over(`s:${s.key}`, PANEL_ASKS)) return NO.tooMany;
    const keys = await this.store.listPasskeys();
    if (!keys.length) return NO.unknown;
    const { rpID } = this.rp(req);
    const options = await generateAuthenticationOptions({ rpID, userVerification: 'required', timeout: CHALLENGE_MS, allowCredentials: keys.map((p) => ({ id: p.id, transports: p.transports })) });
    this.put(`reauth:${s.key}`, { challenge: options.challenge });
    return { options };
  }

  async reauthPasskey(req, s, answer) {
    if (this.auth.codeLimited(req, s.key)) return NO.tooMany;
    const c = this.take(`reauth:${s.key}`);
    const v = c ? await this.verifyAssertion(req, answer, c.challenge) : NO.expired;
    if (v.error) {
      this.auth.codeWrong(req, s.username, s.key, 'passkey_reauth_failed');
      return v;
    }
    this.fresh.set(s.key, Date.now() + REAUTH_MS);
    return { ok: true, until: REAUTH_MS };
  }

  isFresh(s, now = Date.now()) {
    const until = this.fresh.get(s.key);
    if (until && until < now) this.fresh.delete(s.key);
    return !!until && until >= now;
  }

  /** Adding a passkey, step 1: the options for navigator.credentials.create, after a re-check. */
  async registerOptions(req, s, rawName) {
    if (!this.on) return NO.noAdmin;
    if (!this.isFresh(s)) return NO.reauth;
    if (this.asks.over(`s:${s.key}`, PANEL_ASKS)) return NO.tooMany;
    const name = String(rawName ?? '').replace(/[\p{C}<>]/gu, '').replace(/\s+/g, ' ').trim();
    if (!name || name.length > 40) return { error: 'Give the passkey a name of 1 to 40 characters, like "iPhone".', code: 'passkeyName', status: 400 };
    const keys = await this.store.listPasskeys();
    if (keys.length >= MAX_PASSKEYS) return { error: `At most ${MAX_PASSKEYS} passkeys. Remove one first.`, code: 'passkeysFull', status: 409 };
    const { rpID } = this.rp(req);
    const options = await generateRegistrationOptions({
      rpName: 'Brieltje admin', rpID, userName: s.username, userDisplayName: `Brieltje admin (${s.username})`,
      userID: Buffer.from(await this.userId(), 'base64url'), attestationType: 'none', timeout: CHALLENGE_MS,
      excludeCredentials: keys.map((p) => ({ id: p.id, transports: p.transports })),
      authenticatorSelection: { residentKey: 'required', requireResidentKey: true, userVerification: 'required' },
      supportedAlgorithmIDs: ALGS,
    });
    this.put(`register:${s.key}`, { challenge: options.challenge, name });
    return { options };
  }

  /** Adding a passkey, step 2: the device's answer checked and kept. The re-check is used up. */
  async register(req, s, answer) {
    const gen = this.gen;
    const c = this.take(`register:${s.key}`);
    if (!c) return NO.expired;
    if (!this.isFresh(s)) return NO.reauth;
    const response = cleanAnswer(answer, 'create');
    if (!response) return NO.bad;
    const { rpID, origin } = this.rp(req);
    let v;
    try {
      v = await verifyRegistrationResponse({ response, expectedChallenge: c.challenge, expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: true, supportedAlgorithmIDs: ALGS });
    } catch {
      return NO.failed;
    }
    if (!v.verified) return NO.failed;
    const cred = v.registrationInfo.credential;
    const row = {
      id: cred.id, username: s.username, name: c.name, publicKey: Buffer.from(cred.publicKey).toString('base64url'), counter: cred.counter,
      transports: (cred.transports ?? response.response.transports ?? []).slice(0, 6), created: new Date().toISOString(), lastUsed: null, sessions: [],
    };
    // Saved in the queue dropAll empties it in: a passkey checked before two-step login went on, or for a session
    // that ended meanwhile, is not saved after.
    const added = await this.serial(async () => {
      if (this.gen !== gen || !this.auth.sessions.has(s.key)) return NO.reauth;
      if ((await this.store.listPasskeys()).length >= MAX_PASSKEYS) return { error: `At most ${MAX_PASSKEYS} passkeys. Remove one first.`, code: 'passkeysFull', status: 409 };
      return (await this.store.addPasskey(row)) ? null : { error: 'This passkey is added already.', code: 'passkeyTaken', status: 409 };
    });
    if (added) return added;
    this.fresh.delete(s.key);
    this.auth.log('passkey_added', req, { username: s.username, detail: c.name });
    return { ok: true, passkey: { id: row.id, name: row.name, created: row.created, lastUsed: null } };
  }

  /** A passkey removed: it logs in no more, and the sessions it made end (this browser's too, if it made it). */
  async remove(req, s, id) {
    if (typeof id !== 'string' || !text(id, 1400)) return { error: 'No such passkey.', code: 'notFound', status: 404 };
    this.gen++; // before any await: a login with it still saving its session gets none, or has it ended again (login)
    // Read and deleted in the queue the logins write their sessions in (login): none slips in between.
    const p = await this.serial(async () => {
      const row = (await this.store.listPasskeys()).find((x) => x.id === id);
      if (row) await this.store.deletePasskey(id);
      return row;
    });
    if (!p) return { error: 'No such passkey.', code: 'notFound', status: 404 };
    let ended = 0;
    for (const k of p.sessions ?? []) {
      if (this.auth.sessions.delete(k)) ended++;
      await this.store.deleteSession(k);
    }
    this.auth.log('passkey_removed', req, { username: s.username, detail: `${p.name}, ${ended} sessions ended` });
    return { ok: true, ended, self: (p.sessions ?? []).includes(s.key) };
  }
}
