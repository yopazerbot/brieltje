// Player accounts (Yoshi, 7 Nov 2026): an account keeps your name for you, puts your Zombies runs on the board and
// lets you open a room. Playing together and chatting need none (Yoshi, 22 Dec 2026).
//
// - Signing up: a unique name (the guests' rules: 2 to 20 of a-z, 0-9, - and _, in lower case, so "Yoshi"
//   and "yoshi" are one name), an email address and a password, and "I'm 13 or older". The email is never
//   shown to other players. Two accounts may share one: a unique email would let anyone block someone's
//   address, and its refusal would say who has an account.
// - Mails (server/accountMail.mjs, through server/mailer.mjs; Yoshi, 18 Dec 2026): a welcome with a link to confirm the
//   address (the account works at once), a link for a new password (asked by name or by address: one mail with a link
//   per account on it), a word when the password or the address changed (to the old address), a goodbye when deleted,
//   and a warning a month before an unused account is deleted. A link is 32 random bytes in the URL's fragment (never
//   sent to a server, never in a Referer); only its SHA-256 is stored, with its account, its kind, the address it went
//   to and its end (CONFIRM_MS, RESET_MS). It works once, only while the account still has that address, and a new
//   password ends every reset link. Asking for a link answers the same whether the name or address has an account or
//   not, before anything is looked up; asks count per address (FORGOT_ADDRESS) and per account (FORGOT_ACCOUNT, one in
//   FORGOT_GAP), and every mail together counts (MAILS_HOUR), so nobody can flood someone's inbox through us.
// - Passwords: 6 to 200 characters, nothing more enforced (Yoshi, 18 Dec 2026: no complexity rules, a strong one
//   recommended, 6 the hard minimum; the page says when one is short or has the name in it). The 200 only keeps a
//   check's hashing bounded. Kept as a scrypt hash
//   (server/auth.mjs hashPassword, 16 MB of memory a check). At most HASHING checks run at once and
//   QUEUE wait; more are told the server is busy, so a flood can't stall the site.
// - Logging in: "Wrong name or password." whether the name exists or not, and an unknown name costs the
//   same check (a hash of nothing). Wrong passwords count per address (LOGIN_FAILS_ADDRESS) and per
//   account (LOGIN_FAILS_ACCOUNT). A browser that logged in to that account before (its device cookie,
//   signed for the account) skips the account's count, so a guesser can't lock its owner out.
// - Sessions last ACCOUNT_MS; at most SESSIONS_PER_ACCOUNT at once (the oldest go). A new password ends
//   every other session; deleting the account, or the admin turning it off, ends them all.
// - Sign-ups count per address and in all (SIGNUPS_*), so nobody can take every name.
// - An account nobody logged in to for KEEP_DAYS is deleted with its scores (the privacy policy says so).
// - Keep this run (server/keepRun.mjs): a sign-up from a guest's own session takes that session's last good
//   Zombies run onto the board, once, and may keep the guest's own name; the guest session then ends.
// - The admin (brieltje.be/admin) lists the accounts, sets a new password (shown to the admin once),
//   turns one off or on, and deletes one.

import { createHash, randomBytes } from 'node:crypto';
import { lookCode, parseLook } from '../shared/look.mjs';
import { changedMail, confirmMail, deletedMail, mailLang, movedMail, resetMail, unusedMail, welcomeMail } from './accountMail.mjs';
import { RESERVED, Attempts, bucketOf, clientIp, formBucketOf, hashPassword, NAME_RE, Turns, verifyHash } from './auth.mjs';
import { GuestRuns } from './keepRun.mjs';
import { words } from './words.mjs';
import { guard } from './guard.mjs';
import { setBounded } from './bounded.mjs';

export const ACCOUNT_MS = 30 * 24 * 3600_000;
/** A login without "Keep me logged in": it ends with the browser (its cookie has no end date), and here after this at the latest. */
export const BRIEF_MS = 12 * 3600_000;
const SESSIONS_PER_ACCOUNT = 10;
const WINDOW_MS = 15 * 60_000;
const LOGIN_FAILS_ADDRESS = 20; // wrong passwords per address in WINDOW_MS (a meetup's Wi-Fi is one address)
const LOGIN_FAILS_ACCOUNT = 10; // wrong passwords per account in WINDOW_MS, except from its own browsers
const SIGNUPS_ADDRESS = 20; // sign-ups per address in an hour (a meetup's room signing up together)
const SIGNUPS_ALL = 300; // sign-ups in an hour, everyone together
const HASHING = 2; // password checks at once
const QUEUE = 16; // and waiting
const KEEP_DAYS = 730; // an account unused this long is deleted
const PASS_MIN = 6;
const PASS_MAX = 200;
const EMAIL_MAX = 254;
const CONFIRM_MS = 7 * 24 * 3600_000; // a link to confirm the address works this long
const RESET_MS = 3600_000; // a link for a new password works this long
const FORGOT_ADDRESS = 5; // asks for a link per address in WINDOW_MS
const FORGOT_ACCOUNT = 3; // links per account in a day asked from one network (a /56; a new address's confirmation counts too)
const FORGOT_ACCOUNT_ALL = 8; // and from everyone together: a stranger cannot use up the owner's own from one network,
// and each link a stranger asks for reaches the owner and works, so none of them locks the owner out
const FORGOT_GAP = 2 * 60_000; // at most one link per account and network in this time
const FORGOT_GAP_ALL = 60_000; // and per account from everyone, so switching networks gets no faster
const MAILS_HOUR = 300; // account mails in an hour, everyone together; links for a new password may use them all,
const OTHER_MAILS_HOUR = 240; // every other kind only this many, so a flood of sign-ups never blocks a reset link
const MAILS_PER_ADDRESS = 6; // mails to one address in a day (no inbox flooded through us); reset links count apart
const RESETS_PER_ADDRESS = 8; // reset mails to one address in a day: sign-ups with someone's address never block them
const EMAIL_CHANGES = 3; // address changes per account in a day
const LINK_TRIES = 30; // links tried per address in WINDOW_MS (a link is 256 bits: no guessing, only noise)
const LINK_RE = /^[A-Za-z0-9_-]{43}$/;
const WARN_DAYS = 30; // the warning goes this long before an unused account is deleted
// Something@something.something: no spaces, and none of these: " ' ` < >. Not checked any further (a mail tells).
const EMAIL_RE = /^[^\s@<>"'`]{1,64}@[^\s@<>"'`]+\.[^\s@<>"'`.]{2,}$/;
/**
 * What a player's device cookie is signed for: the account as it is now, so the cookie stops counting once
 * its password changes (a new one, the admin's reset) or the name is a new account (deleted, signed up again).
 * The password's part is a hash of its stored hash: the cookie never carries anything of the password.
 */
const deviceFor = (row) => `#acct:${row.username}:${new Date(row.created).getTime()}:${createHash('sha256').update(String(row.pass)).digest('base64url').slice(0, 16)}`;


/** A link that no longer works: used, expired, or the account's address changed since. */
const LINK_OLD = { error: 'This link has expired or was already used. Ask for a new one.', code: 'linkOld', status: 410 };

export class Accounts {
  /**
   * `auth`: server/auth.mjs (sessions, cookies, the log, kicks); `online(name)`: someone plays under that
   * name right now (server/rooms.mjs, in the open world or a room).
   */
  constructor(auth, online = () => false) {
    this.auth = auth;
    this.store = auth.store;
    this.online = online;
    this.onGone = null; // (name) => void: an account was deleted or pruned (server/homes.mjs: its lasting access goes)
    this.byAddress = new Attempts(WINDOW_MS); // wrong passwords per address
    this.byAccount = new Attempts(WINDOW_MS); // wrong passwords per account name
    this.signups = new Attempts(3600_000); // sign-ups per address, and 'all'
    this.turns = new Turns(HASHING, QUEUE); // password checks running, and waiting for one of those
    this.seenToday = new Map(); // name -> the day their last use was noted (see seen)
    this.lookAt = new Map(); // name -> when their look was last kept (setLook)
    this.guestRuns = new GuestRuns(); // a guest's last good Zombies run, for an account made from that session (server/keepRun.mjs)
    // Mails (server.mjs sets them): server/mailer.mjs, and the site's own address the links start with (never the Host
    // a request names: a forged Host would put someone else's site in a mail of ours).
    this.mailer = null;
    this.site = 'https://brieltje.be';
    this.forgotByAddress = new Attempts(WINDOW_MS);
    this.linksByAccount = new Attempts(24 * 3600_000);
    this.lastLink = new Map(); // name -> when its last link went (FORGOT_GAP)
    this.mailsAll = new Attempts(3600_000);
    this.mailsTo = new Attempts(24 * 3600_000); // per address, by its hash (MAILS_PER_ADDRESS)
    this.emailChanges = new Attempts(24 * 3600_000);
    this.linkTries = new Attempts(WINDOW_MS);
    auth.onLift = () => {
      const n = this.byAddress.map.size + this.byAccount.map.size;
      this.byAddress = new Attempts(WINDOW_MS);
      this.byAccount = new Attempts(WINDOW_MS);
      return n;
    };
    setInterval(guard('accounts.cleanup', () => {
      const now = Date.now();
      for (const a of [this.byAddress, this.byAccount, this.signups, this.forgotByAddress, this.linksByAccount, this.mailsAll, this.mailsTo, this.emailChanges, this.linkTries]) a.cleanup(now);
      for (const [k, at] of this.lastLink) if (now - at > FORGOT_GAP) this.lastLink.delete(k);
    }), 60_000).unref();
    setInterval(() => this.prune().catch((e) => console.error('account prune failed', String(e))), 24 * 3600_000).unref();
  }

  /** Start-up: what an unknown name is checked against, fighting totals for accounts only, and old accounts out. */
  async init() {
    this.dummy = await hashPassword(randomBytes(18).toString('base64url'));
    if ((await this.store.getMeta('stats_accounts_only')) !== '1') {
      await this.store.statsForAccountsOnly(); // the totals kept by a typed name before accounts (Yoshi: "Only accounts on the board")
      await this.store.setMeta('stats_accounts_only', '1');
    }
    await this.prune();
  }

  /** Accounts unused for KEEP_DAYS: deleted with their scores, their sessions ended. */
  async prune() {
    await this.warn().catch((e) => console.error('account warning failed', String(e)));
    await this.store.dropMailTokens?.('').catch((e) => console.error('mail link prune failed', String(e))); // the expired links of everyone
    const gone = await this.store.pruneAccounts(KEEP_DAYS);
    for (const name of gone) {
      await this.auth.endSessionsOf(name);
      this.onGone?.(name);
    }
    if (gone.length) this.auth.log('accounts_pruned', null, { detail: `${gone.length} unused for ${KEEP_DAYS} days` });
  }

  /** Password checks running now. */
  get active() {
    return this.turns.active;
  }
  /** `fn` with a turn at hashing (server/auth.mjs Turns), or null when the server is too busy. */
  hashing(fn) {
    return this.turns.run(fn);
  }

  /** What is wrong with a new password, or null: only one under PASS_MIN or past PASS_MAX (no complexity rules, see the top). */
  passwordProblem(password) {
    if (password.length < PASS_MIN) return { error: `Your password: at least ${PASS_MIN} characters.`, code: 'passShort', args: { n: PASS_MIN }, status: 400 };
    if (password.length > PASS_MAX) return { error: `Your password: at most ${PASS_MAX} characters.`, code: 'passLong', args: { n: PASS_MAX }, status: 400 };
    return null;
  }

  /**
   * A new session for a player, and at most SESSIONS_PER_ACCOUNT of theirs (the oldest go). `epoch`: the
   * account's revocation count when the login or sign-up began (server/auth.mjs revoke).
   */
  async session(req, name, epoch, ms = ACCOUNT_MS) {
    const ip = bucketOf(clientIp(req));
    if ((this.auth.epoch.get(name) || 0) !== epoch) return null;
    // As it is now: gone or turned off by now, no session (the revocation count covers the admin's own steps; this, anything else).
    const row = await this.store.getAccount(name);
    if (!row || row.disabled || (this.auth.epoch.get(name) || 0) !== epoch) return null;
    const { token, key } = await this.auth.startSession(name, 'player', ms, { ip });
    // Turned off, deleted, given a new password or kicked since the login began: it doesn't count.
    if ((this.auth.epoch.get(name) || 0) !== epoch || (this.auth.blocked.get(name) || 0) > Date.now()) {
      this.auth.sessions.delete(key);
      await this.store.deleteSession(key);
      return null;
    }
    const mine = [...this.auth.sessions].filter(([, s]) => s.username === name).sort((a, b) => a[1].expires - b[1].expires);
    for (const [k] of mine.slice(0, Math.max(0, mine.length - SESSIONS_PER_ACCOUNT))) {
      this.auth.sessions.delete(k);
      await this.store.deleteSession(k);
    }
    return token;
  }

  /**
   * Sign up: the answer has `token` (the session) and `device` (the account's device cookie), or an error.
   * `own`: the session the request came with (server/auth.mjs session). A guest's own session may take its
   * own guest name, and its last good Zombies run goes onto the board under the new account (`kept` in the
   * answer); the guest session then ends. Nothing else about a sign-up changes with it.
   */
  async register(req, b, own = null) {
    if (b?.age !== true) return { error: 'Confirm that you are 13 or older to play together.', code: 'age', status: 400 };
    const name = String(b.username ?? '').trim().toLowerCase();
    if (!NAME_RE.test(name)) return { error: 'Your name: 2 to 20 characters, letters, digits, - or _.', code: 'nameFormat', status: 400 };
    if (words.rude(name)) return { error: 'Pick another name.', code: 'nameRude', status: 400 }; // server/words.mjs
    const email = String(b.email ?? '').trim().toLowerCase();
    if (email.length > EMAIL_MAX || !EMAIL_RE.test(email)) return { error: 'That email address doesn\'t look right.', code: 'emailFormat', status: 400 };
    const password = typeof b.password === 'string' ? b.password : '';
    const weak = this.passwordProblem(password);
    if (weak) return weak;
    const now = Date.now();
    const epoch = this.auth.epoch.get(name) || 0; // a kick from here on ends this sign-up's session
    const ip = bucketOf(clientIp(req));
    if (this.signups.count(ip, now) >= SIGNUPS_ADDRESS || this.signups.count('all', now) >= SIGNUPS_ALL) {
      return { error: 'Too many new accounts lately. Try again in an hour.', code: 'signupsTooMany', status: 429 };
    }
    const taken = { error: 'That name is taken. Pick another name.', code: 'nameTaken', status: 409 };
    if (RESERVED.has(name)) return taken; // the admin's own names
    if ((this.auth.blocked.get(name) || 0) > now) return { error: 'You were removed by the admin. Try again later.', code: 'removed', status: 403 };
    // A guest playing or holding the name today keeps it (their session ends within 12 hours), unless that
    // guest is the one signing up, from that same session, and nobody else has it.
    const guest = own?.role === 'guest' && typeof own.key === 'string' && this.auth.sessions.get(own.key)?.username === own.username ? own : null;
    const held = guest?.username === name
      ? this.auth.claiming.has(name) || [...this.auth.sessions].some(([k, s]) => k !== guest.key && s.username === name && s.expires > now) || this.online(name, guest.key)
      : this.online(name) || this.auth.nameHeld(name, now);
    if (held) {
      return { error: `Someone is playing as ${name} right now. Pick another name.`, code: 'nameOnline', args: { name }, status: 409 };
    }
    this.auth.claiming.add(name); // no guest takes it while this runs (server/auth.mjs join)
    try {
      if (await this.store.getAccount(name)) return taken;
      this.signups.add(ip, now);
      this.signups.add('all', now);
      const hashed = await this.hashing(() => hashPassword(password));
      if (!hashed) return { error: 'The server is busy. Try again in a moment.', code: 'busy', status: 503 };
      const lang = mailLang(b.lang);
      if (!(await this.store.createAccount({ username: name, email, pass: hashed.value, lang }))) return taken; // two sign-ups at once: the store decides
      this.auth.log('account_created', req, { username: name });
      const row = await this.store.getAccount(name);
      const token = row && (await this.session(req, name, epoch));
      if (!token) return { error: 'You were removed by the admin. Try again later.', code: 'removed', status: 403 };
      this.seen(name, true);
      if (this.mailer?.ready) this.later(async () => {
        const link = await this.link(row, 'confirm', CONFIRM_MS);
        await this.post(email, welcomeMail({ name, email, link, lang, site: this.site }));
      });
      const kept = guest ? await this.keepRun(req, guest, name) : null;
      return { token, username: name, role: 'player', device: this.auth.newDevice(deviceFor(row)), ...(kept ? { kept } : {}) };
    } finally {
      this.auth.claiming.delete(name);
    }
  }

  /**
   * The new account `name` was made from `guest`'s session: that session's waiting run (if any) goes onto the
   * board under it, once, and the guest session ends (its name is free, its connection closes within a second).
   * Only while the guest session still is the one that asked: kicked or ended meanwhile, nothing moves.
   */
  async keepRun(req, guest, name) {
    const live = this.auth.sessions.get(guest.key);
    if (!live || live.role !== 'guest' || live.username !== guest.username) return null;
    const run = this.guestRuns.take(guest.key);
    await this.auth.logout(guest.key);
    if (!run) return null;
    await this.store.saveZombieRun(name, run.place, run.wave, run.kills, run.team);
    this.auth.log('account_kept_run', req, { username: name, detail: `wave ${run.wave} at ${run.place}` });
    return { place: run.place, wave: run.wave };
  }

  /**
   * The game's one login card (Yoshi, 7 Nov 2026: "just let the admin login with admin credentials like anyone else"): the
   * admin's own names (auth.mjs RESERVED, no account's) go to the admin's login, with the admin password, no two-step code
   * (the panel asks it) and the admin's own limits. Every other name is a player's, an unknown one too: the same answer
   * after the same work as for a wrong password (no telling by the time which names have an account: user enumeration), and
   * counted with the players' wrong passwords, never with the admin's (typed names used up the admin's tries: a denial of
   * service by lock-out).
   */
  async gameLogin(req, b) {
    const name = String(b?.username ?? '').trim().toLowerCase();
    if (!RESERVED.has(name)) return this.login(req, b);
    const r = await this.auth.login(req, name, b?.password, '', false);
    return r.code === 'wrongPassword' ? { error: 'Wrong name or password.', code: 'wrongLogin', status: 401 } : r;
  }

  /** Log in with a name and password. The same answer for a wrong password and an unknown name. */
  async login(req, b) {
    const name = String(b?.username ?? '').trim().toLowerCase();
    const password = typeof b?.password === 'string' ? b.password : '';
    const wrong = { error: 'Wrong name or password.', code: 'wrongLogin', status: 401 };
    if (!NAME_RE.test(name) || !password || password.length > PASS_MAX) return wrong;
    const ip = bucketOf(clientIp(req));
    const now = Date.now();
    // Noted before anything is read: turned off, given a new password, deleted or kicked while this login
    // is checked, it gets no session (session).
    const epoch = this.auth.epoch.get(name) || 0;
    if (this.byAddress.count(ip, now) >= LOGIN_FAILS_ADDRESS) return { error: 'Too many attempts. Try again in 15 minutes.', code: 'tooMany', status: 429 };
    const row = await this.store.getAccount(name);
    const own = !!row && this.auth.knownDevice(req, deviceFor(row), this.auth.names.acct);
    if (!own && this.byAccount.count(name, now) >= LOGIN_FAILS_ACCOUNT) {
      return { error: 'Too many wrong passwords for this name. Try again in 15 minutes.', code: 'tooManyName', status: 429 };
    }
    // Counted before the check, so a burst can't slip past; taken back when it doesn't count.
    this.byAddress.add(ip, now);
    if (!own) this.byAccount.add(name, now);
    const undo = () => {
      this.byAddress.undo(ip, now);
      if (!own) this.byAccount.undo(name, now);
    };
    const checked = await this.hashing(() => verifyHash(password, row?.pass ?? this.dummy));
    if (!checked) {
      undo();
      return { error: 'The server is busy. Try again in a moment.', code: 'busy', status: 503 };
    }
    if (!row || !checked.value) {
      this.auth.log('account_login_failed', req, { username: name });
      return wrong;
    }
    undo();
    if (row.disabled) return { error: 'The admin has turned this account off.', code: 'accountOff', status: 403 };
    if ((this.auth.blocked.get(name) || 0) > now) return { error: 'You were removed by the admin. Try again later.', code: 'removed', status: 403 };
    // "Keep me logged in" unticked (`remember: false`, nothing else counts): a short session. It can only shorten one.
    const brief = b?.remember === false;
    const token = await this.session(req, name, epoch, brief ? BRIEF_MS : ACCOUNT_MS);
    if (!token) return { error: 'You were removed by the admin. Try again later.', code: 'removed', status: 403 };
    this.auth.log('account_login', req, { username: name });
    this.seen(name, true);
    return { token, username: name, role: 'player', device: this.auth.newDevice(deviceFor(row)), ...(brief ? { brief } : {}) };
  }

  /** The player's own account: name, email, when it was made. */
  async mine(session) {
    const row = session?.role === 'player' ? await this.store.getAccount(session.username) : null;
    return row ? { username: row.username, email: row.email, confirmed: !!row.confirmed, created: new Date(row.created).toISOString().slice(0, 10), look: parseLook(row.look) ? row.look : null } : null;
  }

  /**
   * The player's own look from the character screen (`b.look`: a shared/look.mjs code), kept with the account so it is
   * theirs on every device. Only a code parseLook reads is kept; at most one a second per account.
   */
  async setLook(session, b) {
    if (session?.role !== 'player') return { error: 'No account', code: 'noAccount', status: 403 };
    const look = parseLook(b?.look);
    if (!look) return { error: 'Not a look.', code: 'badLook', status: 400 };
    const now = Date.now();
    if (now - (this.lookAt.get(session.username) ?? 0) < 1000) return { error: 'Too many changes. Try again in a moment.', code: 'tooFast', status: 429 };
    setBounded(this.lookAt, session.username, now, 10000);
    await this.store.updateAccount(session.username, { look: lookCode(look) });
    return { ok: true, look: lookCode(look) };
  }

  /** Check the player's current password (`b.password`): null when right, else the refusal. */
  async confirm(req, session, password) {
    const row = await this.store.getAccount(session.username);
    if (!row) return { error: 'Not logged in', code: 'notLoggedIn', status: 401 };
    const ip = bucketOf(clientIp(req));
    const now = Date.now();
    if (this.byAddress.count(ip, now) >= LOGIN_FAILS_ADDRESS) return { error: 'Too many attempts. Try again in 15 minutes.', code: 'tooMany', status: 429 };
    this.byAddress.add(ip, now);
    const checked = await this.hashing(() => verifyHash(typeof password === 'string' ? password.slice(0, PASS_MAX + 1) : '', row.pass));
    if (!checked) {
      this.byAddress.undo(ip, now);
      return { error: 'The server is busy. Try again in a moment.', code: 'busy', status: 503 };
    }
    if (!checked.value) {
      this.auth.log('account_password_wrong', req, { username: session.username });
      return { error: 'Your current password is wrong.', code: 'wrongPassword2', status: 401 };
    }
    this.byAddress.undo(ip, now);
    return null;
  }

  /** A new password (`b.old`, `b.password`): every other session ends; the answer has a fresh `token`. */
  async changePassword(req, session, b) {
    const name = session.username;
    const password = typeof b?.password === 'string' ? b.password : '';
    const weak = this.passwordProblem(password);
    if (weak) return weak;
    const ended = { error: 'Not logged in', code: 'notLoggedIn', status: 401 };
    const before = this.auth.epoch.get(name) || 0; // turned off, reset or kicked meanwhile: no new password, no session
    const refused = await this.confirm(req, session, b?.old);
    if (refused) return refused;
    const hashed = await this.hashing(() => hashPassword(password));
    if (!hashed) return { error: 'The server is busy. Try again in a moment.', code: 'busy', status: 503 };
    if ((this.auth.epoch.get(name) || 0) !== before) return ended;
    this.auth.revoke(name); // first: every session ends, and a login checked against the old password gets none
    const first = this.auth.epoch.get(name);
    await this.store.updateAccount(name, { pass: hashed.value });
    // Again once the new password is kept: a login that read the old one while it was being written gets none either.
    this.auth.revoke(name);
    const mine = this.auth.epoch.get(name);
    if (mine !== first + 1) return ended; // someone else revoked meanwhile (turned off, reset, kicked): log in again
    await this.store.deleteSessionsOf(name);
    this.auth.log('account_password', req, { username: name });
    const token = await this.session(req, name, mine); // none when anything else revoked meanwhile
    if (!token) return ended;
    // A new device cookie too: the old one was signed for the old password (deviceFor) and stopped counting.
    const row = await this.store.getAccount(name);
    await this.store.dropMailTokens(name, 'reset'); // a link asked before no longer counts
    if (row) this.tellChanged(row, false);
    return { ok: true, token, ...(row ? { device: this.auth.newDevice(deviceFor(row)) } : {}) };
  }

  /** The player deletes their own account (`b.password`): their email, password, scores and sessions go. */
  async deleteMine(req, session, b) {
    const refused = await this.confirm(req, session, b?.password);
    if (refused) return refused;
    const row = await this.store.getAccount(session.username);
    this.auth.revoke(session.username);
    await this.store.deleteAccount(session.username);
    this.onGone?.(session.username);
    await this.auth.endSessionsOf(session.username);
    this.auth.log('account_deleted', req, { username: session.username, detail: 'by the player' });
    // The goodbye, to the address the account had: after this nothing of it is kept, the address neither.
    if (row?.confirmed) { // only to an address that is its owner's: no mails to someone else's through a made-up account
      const { email, username: name, lang } = row;
      this.later(() => this.post(email, deletedMail({ name, lang: mailLang(lang), site: this.site })));
    }
    return { ok: true };
  }

  /** A player used their account: their "last seen" day for KEEP_DAYS, written at most once a day. */
  seen(name, force = false) {
    const day = new Date().toISOString().slice(0, 10);
    if (!force && this.seenToday.get(name) === day) return;
    this.seenToday.set(name, day);
    if (this.seenToday.size > 5000) this.seenToday.delete(this.seenToday.keys().next().value);
    this.store.updateAccount(name, { seen: true }).catch((e) => console.error('account seen failed', String(e)));
  }

  // ---- Mails (server/accountMail.mjs)

  /** `fn` after the answer has gone: a mail never holds up a page, and its failure only reaches the log. */
  later(fn) {
    setImmediate(() => Promise.resolve().then(fn).catch((e) => console.error('account mail failed', String(e))));
  }

  /**
   * One mail to `to` (`reset`: a link for a new password, which may use the hour's last mails); false when mail isn't
   * set up, the hour's mails or the address's day are spent, or the provider refused.
   */
  async post(to, m, reset = false) {
    if (!this.mailer?.ready) return false;
    const now = Date.now();
    const box = (reset ? 'r:' : '') + createHash('sha256').update(String(to).toLowerCase()).digest('base64url');
    if (this.mailsAll.count('all', now) >= (reset ? MAILS_HOUR : OTHER_MAILS_HOUR) || this.mailsTo.count(box, now) >= (reset ? RESETS_PER_ADDRESS : MAILS_PER_ADDRESS)) {
      console.log(JSON.stringify({ event: 'account_mail_capped' }));
      return false;
    }
    this.mailsAll.add('all', now);
    this.mailsTo.add(box, now);
    const [ok] = await this.mailer.send([{ to, ...m }]);
    return ok;
  }

  /** A one-time link of `kind` ('confirm', 'reset') for `row`, to its address now: only the token's hash is kept. */
  async link(row, kind, ms) {
    const token = randomBytes(32).toString('base64url');
    await this.store.saveMailToken({ hash: createHash('sha256').update(token).digest('base64url'), username: row.username, kind, email: row.email, until: Date.now() + ms });
    return `${this.site}/#${kind}=${token}`;
  }

  /** The stored link behind `token` of `kind`, with its account; null when unknown, used, expired or the address changed since. */
  async linkOf(token, kind) {
    if (typeof token !== 'string' || !LINK_RE.test(token)) return null;
    const hash = createHash('sha256').update(token).digest('base64url');
    const t = await this.store.getMailToken(hash);
    if (!t || t.kind !== kind) return null;
    const row = await this.store.getAccount(t.username);
    if (!row || row.disabled || row.email !== t.email) return null;
    return { hash, row };
  }

  /**
   * An account may get another link now, asked from `from` (a network's bucket; '' for the logged-in owner):
   * FORGOT_GAP and FORGOT_ACCOUNT per account and asker, FORGOT_GAP_ALL and FORGOT_ACCOUNT_ALL per account. Counted when it may.
   */
  mayLink(name, now = Date.now(), from = '') {
    const key = `${name} ${from}`;
    if (now - (this.lastLink.get(key) ?? 0) < FORGOT_GAP || now - (this.lastLink.get(name) ?? 0) < FORGOT_GAP_ALL) return false;
    if (this.linksByAccount.count(key, now) >= FORGOT_ACCOUNT || this.linksByAccount.count(name, now) >= FORGOT_ACCOUNT_ALL) return false;
    this.lastLink.set(key, now);
    this.lastLink.set(name, now);
    this.linksByAccount.add(key, now);
    this.linksByAccount.add(name, now);
    return true;
  }

  /** Links tried from this address: false (and counted) past LINK_TRIES. */
  tryLink(req, now = Date.now()) {
    const ip = bucketOf(clientIp(req));
    if (this.linkTries.count(ip, now) >= LINK_TRIES) return false;
    this.linkTries.add(ip, now);
    return true;
  }

  /**
   * A link for a new password (`b.who`: a name or an email address; `b.lang`: the page's language). The answer is the
   * same whatever is behind it, and comes before anything is looked up; the mail, if any, goes afterwards.
   */
  forgot(req, b) {
    const who = String(b?.who ?? '').trim().toLowerCase().slice(0, EMAIL_MAX + 1);
    if (!who) return { error: 'Type your name or your email address.', code: 'forgotEmpty', status: 400 };
    const ip = bucketOf(clientIp(req));
    const now = Date.now();
    if (this.forgotByAddress.count(ip, now) >= FORGOT_ADDRESS) return { error: 'Too many attempts. Try again in 15 minutes.', code: 'tooMany', status: 429 };
    this.forgotByAddress.add(ip, now);
    this.later(() => this.sendReset(who, mailLang(b?.lang), req));
    return { ok: true };
  }

  async sendReset(who, lang, req) {
    const byEmail = who.includes('@');
    const rows = byEmail
      ? (who.length <= EMAIL_MAX && EMAIL_RE.test(who) ? await this.store.accountsByEmail(who, 5) : [])
      : (NAME_RE.test(who) ? [await this.store.getAccount(who)].filter(Boolean) : []);
    const now = Date.now();
    if (!this.mailer?.ready) return;
    const from = formBucketOf(clientIp(req)); // a /56 for IPv6: a whole home's or provider's block counts as one asker
    const ok = rows.filter((r) => !r.disabled && this.mayLink(r.username, now, from));
    if (!ok.length) return;
    const links = [];
    for (const r of ok) links.push({ name: r.username, link: await this.link(r, 'reset', RESET_MS) });
    // The address's own language when one account asks; the page's when it is a list.
    const sent = await this.post(ok[0].email, resetMail({ links, lang: ok.length === 1 && ok[0].lang ? mailLang(ok[0].lang) : lang, site: this.site }), true);
    this.auth.log('account_reset_link', req, { username: ok.map((r) => r.username).join(' '), detail: sent ? 'sent' : 'not sent' });
  }

  /** Whose link for a new password `b.token` is, before the new password is typed; null when it no longer works. */
  async resetCheck(req, b) {
    if (!this.tryLink(req)) return { error: 'Too many attempts. Try again in 15 minutes.', code: 'tooMany', status: 429 };
    const it = await this.linkOf(b?.token, 'reset');
    return it ? { ok: true, username: it.row.username } : LINK_OLD;
  }

  /**
   * A new password through a link (`b.token`, `b.password`): every session ends, every reset link of the account
   * goes, the address counts as confirmed (the link reached it), and this browser is logged in.
   */
  async resetPassword(req, b) {
    if (!this.tryLink(req)) return { error: 'Too many attempts. Try again in 15 minutes.', code: 'tooMany', status: 429 };
    const it = await this.linkOf(b?.token, 'reset');
    if (!it) return LINK_OLD;
    const name = it.row.username;
    const password = typeof b?.password === 'string' ? b.password : '';
    const weak = this.passwordProblem(password);
    if (weak) return weak;
    const hashed = await this.hashing(() => hashPassword(password));
    if (!hashed) return { error: 'The server is busy. Try again in a moment.', code: 'busy', status: 503 };
    if (!(await this.store.takeMailToken(it.hash))) return LINK_OLD; // used meanwhile: one of the two wins
    this.auth.revoke(name); // first: every session ends, and a login checked against the old password gets none
    await this.store.updateAccount(name, { pass: hashed.value, confirmed: it.row.confirmed ?? new Date().toISOString() });
    this.auth.revoke(name);
    const epoch = this.auth.epoch.get(name);
    await this.store.deleteSessionsOf(name);
    await this.store.dropMailTokens(name, 'reset');
    this.auth.log('account_password_link', req, { username: name });
    const token = await this.session(req, name, epoch);
    const row = await this.store.getAccount(name);
    if (row) this.tellChanged(row, false);
    if (!token || !row) return { ok: true, username: name, role: 'player' }; // changed; logging in is left to the player
    this.seen(name, true);
    return { ok: true, token, username: name, role: 'player', device: this.auth.newDevice(deviceFor(row)) };
  }

  /** The address confirmed through its link (`b.token`). No login needed: the link is the proof. */
  async confirmEmail(req, b) {
    if (!this.tryLink(req)) return { error: 'Too many attempts. Try again in 15 minutes.', code: 'tooMany', status: 429 };
    const it = await this.linkOf(b?.token, 'confirm');
    if (!it) return LINK_OLD;
    if (!(await this.store.takeMailToken(it.hash))) return LINK_OLD;
    await this.store.updateAccount(it.row.username, { confirmed: new Date().toISOString() });
    this.auth.log('account_email_confirmed', req, { username: it.row.username });
    return { ok: true, username: it.row.username };
  }

  /** The link to confirm the address once more, for the player logged in (counted as a reset link is). */
  async confirmAgain(req, session) {
    const row = await this.store.getAccount(session.username);
    if (!row) return { error: 'Not logged in', code: 'notLoggedIn', status: 401 };
    if (row.confirmed) return { ok: true, already: true };
    if (!this.mailer?.ready) return { error: 'Mail is not set up on this server.', code: 'noMail', status: 503 };
    if (!this.mayLink(row.username)) return { error: 'A link went a moment ago. Look in your mail, or try again in a few minutes.', code: 'linkSoon', status: 429 };
    this.later(async () => this.post(row.email, confirmMail({ name: row.username, link: await this.link(row, 'confirm', CONFIRM_MS), lang: mailLang(row.lang), site: this.site })));
    return { ok: true };
  }

  /**
   * A new address (`b.email`), with the current password (`b.password`): unconfirmed until its link is used, every
   * link to the old one ends, and the old address is told (shown half), in case it wasn't its owner.
   */
  async changeEmail(req, session, b) {
    const email = String(b?.email ?? '').trim().toLowerCase();
    if (email.length > EMAIL_MAX || !EMAIL_RE.test(email)) return { error: 'That email address doesn\'t look right.', code: 'emailFormat', status: 400 };
    if (this.emailChanges.count(session.username, Date.now()) >= EMAIL_CHANGES) return { error: 'Too many attempts. Try again tomorrow.', code: 'tooManyDay', status: 429 };
    const refused = await this.confirm(req, session, b?.password);
    if (refused) return refused;
    const row = await this.store.getAccount(session.username);
    if (!row) return { error: 'Not logged in', code: 'notLoggedIn', status: 401 };
    if (row.email === email) return { error: 'That is the address you have already.', code: 'sameEmail', status: 400 };
    const old = row.email; // before the change: a store may hand out the row itself
    const told = !!row.confirmed; // the old address is told only when it was its owner's
    this.emailChanges.add(row.username, Date.now());
    await this.store.updateAccount(row.username, { email, confirmed: null });
    await this.store.dropMailTokens(row.username);
    this.auth.log('account_email', req, { username: row.username });
    const lang = mailLang(row.lang);
    const now = Date.now();
    this.later(async () => {
      if (told) await this.post(old, movedMail({ name: row.username, to: email, at: now, lang, site: this.site }));
      if (this.mailer?.ready && this.mayLink(row.username, now)) await this.post(email, confirmMail({ name: row.username, link: await this.link({ ...row, email }, 'confirm', CONFIRM_MS), lang, site: this.site }));
    });
    return { ok: true };
  }

  /** The word that the password changed (`admin`: the admin set it), to the account's address. */
  tellChanged(row, admin) {
    if (!row.confirmed) return; // only to an address that is its owner's (a reset by link has just confirmed it)
    const lang = mailLang(row.lang);
    const at = Date.now();
    const { email, username: name } = row; // as they are now
    this.later(() => this.post(email, changedMail({ name, at, admin, link: `${this.site}/#forgot=${name}`, lang, site: this.site })));
  }

  /** Accounts unused for KEEP_DAYS less WARN_DAYS: a mail each, once (using the account again starts it over). */
  async warn() {
    if (!this.mailer?.ready) return;
    for (const r of await this.store.accountsToWarn(KEEP_DAYS - WARN_DAYS, 200)) {
      const on = new Date(r.seen).getTime() + KEEP_DAYS * 86400_000;
      if (await this.post(r.email, unusedMail({ name: r.username, on, lang: mailLang(r.lang), site: this.site }))) await this.store.updateAccount(r.username, { warned: new Date().toISOString() });
    }
  }

  // ---- The admin (brieltje.be/admin)

  async list() {
    return (await this.store.listAccounts()).map((r) => ({
      username: r.username, email: r.email, disabled: !!r.disabled,
      created: new Date(r.created).toISOString().slice(0, 10), seen: new Date(r.seen).toISOString().slice(0, 10),
      online: this.online(r.username),
    }));
  }

  /** The admin's `op` on account `name`: 'reset' (a new password, in the answer once), 'off', 'on' or 'delete'. */
  async admin(req, by, op, name) {
    if (typeof name !== 'string' || !NAME_RE.test(name)) return { error: 'No such account', code: 'noAccount', status: 404 };
    const row = await this.store.getAccount(name);
    if (!row) return { error: 'No such account', code: 'noAccount', status: 404 };
    if (op === 'reset') {
      // 12 characters from an alphabet without look-alikes (no 0/o, 1/l/i): about 60 bits.
      const abc = 'abcdefghjkmnpqrstuvwxyz23456789';
      const password = [...randomBytes(12)].map((x) => abc[x % abc.length]).join('');
      const hashed = await this.hashing(() => hashPassword(password));
      if (!hashed) return { error: 'The server is busy. Try again in a moment.', code: 'busy', status: 503 };
      this.auth.revoke(name); // first: a login checked against the old password gets no session
      await this.store.updateAccount(name, { pass: hashed.value });
      await this.auth.endSessionsOf(name);
      this.auth.log('account_reset', req, { username: by, detail: name });
      await this.store.dropMailTokens(name, 'reset');
      this.tellChanged(row, true);
      return { ok: true, password };
    }
    if (op === 'off' || op === 'on') {
      if (op === 'off') this.auth.revoke(name); // first: a login being checked now gets no session
      await this.store.updateAccount(name, { disabled: op === 'off' });
      if (op === 'off') await this.auth.endSessionsOf(name);
      this.auth.log(op === 'off' ? 'account_off' : 'account_on', req, { username: by, detail: name });
      return { ok: true };
    }
    if (op === 'delete') {
      this.auth.revoke(name);
      await this.store.deleteAccount(name);
      this.onGone?.(name);
      await this.auth.endSessionsOf(name);
      this.auth.log('account_deleted', req, { username: by, detail: `${name}, by the admin` });
      return { ok: true };
    }
    return { error: 'Unknown action', code: 'badOp', status: 400 };
  }
}
