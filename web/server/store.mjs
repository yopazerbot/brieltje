// Sessions, furniture and the spawned Teslas, fighting stats, the login log, the
// interest page's sign-ups (server/interest.mjs), the daily totals of how much the game is played
// (server/stats.mjs; kept without a time limit, with each day's sketches of different players, which hold no
// name) with the day's visitor codes (kept for that Belgian day only), players'
// feedback and reports from the game (server/feedback.mjs) and the game night's sign-ups (server/gamenight.mjs).
// Railway: Postgres via DATABASE_URL. Local development without it: a JSON
// file in web/.data/ (not in git).
// Sessions are stored by a hash of their token, never the token itself.

const STAT_KEYS = ['kills', 'deaths', 'headshots', 'wins'];

import { mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { bucketStart } from './statsRange.mjs';

const MAX_LOG = 500;
/**
 * The names on the boards besides the accounts' (server.mjs sets `boardNames`: the admin's reserved names, server/auth.mjs
 * RESERVED, which only the admin password logs in under). Yoshi, 8 Nov 2026: the admin's runs and totals are on the board.
 */
const boardNames = (store) => (Array.isArray(store.boardNames) ? store.boardNames : []);
const NAMED = ['join_ok', 'mp_join', 'solo_start', 'login_ok']; // the login log's lines with a player's (or the admin's) name
/** The party games on the board of games won (server/host.mjs gameOver), each a column. */
export const GAME_KINDS = ['hide', 'tag', 'treasure', 'teams', 'flag'];
/** One account's wins per party game, and their sum, from rows of { kind, wins }. */
const winsOf = (rows) => {
  const out = { wins: 0, hide: 0, tag: 0, treasure: 0, teams: 0, flag: 0 };
  for (const r of rows) if (GAME_KINDS.includes(r.kind)) (out[r.kind] += r.wins), (out.wins += r.wins);
  return out;
};

/** `fn` on a file. On Windows a virus scanner can hold a file it just saw written for a moment: try again for up to a second. */
async function patient(fn) {
  for (let i = 0; ; i++) {
    try {
      return await fn();
    } catch (e) {
      if (i >= 20 || !['EPERM', 'EBUSY', 'EACCES'].includes(e.code)) throw e;
      await new Promise((r) => setTimeout(r, 50));
    }
  }
}
/** Replace a file. */
const replace = (from, to) => patient(() => rename(from, to));

/** Exported for the tests (server/board-names.test.mjs), on a file of their own. */
export class FileStore {
  constructor(file) {
    this.file = file;
    this.data = { audit: [], sessions: [], stats: {}, meta: {}, furniture: [], cars: [], interest: [], interestId: 0, daily: {}, sketches: {}, feedback: [], feedbackId: 0, mailTokens: [], reports: [], reportId: 0, gamenight: [], gamenightId: 0, visits: null, accounts: [], zombieBest: [], homeGrants: [], raceBest: [], gnomeFound: [], gameWins: [], passkeys: [] };
  }
  /**
   * Only a file that isn't there is an empty store. One that can't be read stops the start: taken for empty, the first save
   * wrote an empty store over tonight's players, accounts and rules (data loss). A damaged one is kept under another name,
   * for a look at it later, and the server starts empty.
   */
  async init() {
    await mkdir(resolve(this.file, '..'), { recursive: true });
    this.data = { ...this.data, ...(await this.read()) };
    delete this.data.users; // the old player accounts (Yoshi, 7 Nov 2026: removed)
  }
  async read() {
    let text;
    try {
      text = await patient(() => readFile(this.file, 'utf8'));
    } catch (e) {
      if (e.code === 'ENOENT') return {};
      throw new Error(`the saved data can't be read (${this.file}: ${e.message}). Nothing in it was changed.`, { cause: e });
    }
    try {
      const saved = JSON.parse(text);
      if (saved && typeof saved === 'object' && !Array.isArray(saved)) return saved;
    } catch {
      // damaged: kept aside below
    }
    const aside = `${this.file.replace(/\.json$/, '')}.damaged-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
    await replace(this.file, aside);
    console.error(`The saved data was damaged: kept as ${aside}. The server starts without it: no accounts, scores or rules from before.`);
    return {};
  }
  // ---- Accounts (server/accounts.mjs): lists, not objects keyed by name, so a name like "__proto__" is only a name.
  async createAccount(a) {
    if (this.data.accounts.some((r) => r.username === a.username)) return false;
    const now = new Date().toISOString();
    this.data.accounts.push({ username: a.username, email: a.email, pass: a.pass, created: now, seen: now, disabled: false, lang: a.lang ?? null, confirmed: null, warned: null });
    delete this.data.stats[`u:${a.username}`]; // a new account starts at nothing
    this.data.zombieBest = this.data.zombieBest.filter((r) => r.username !== a.username); // nor any run left under the name
    this.data.homeGrants = this.data.homeGrants.filter((r) => r.username !== a.username); // nor a home's access
    this.dropScores(a.username); // nor a time, a gnome or a game won
    await this.save();
    return true;
  }
  async getAccount(username) {
    return this.data.accounts.find((r) => r.username === username) ?? null;
  }
  async updateAccount(username, patch) {
    const row = this.data.accounts.find((r) => r.username === username);
    if (!row) return false;
    for (const k of ['pass', 'disabled', 'email', 'lang', 'confirmed', 'warned', 'look']) if (k in patch) row[k] = patch[k] ?? null;
    if (patch.seen) {
      row.seen = new Date().toISOString();
      row.warned = null; // used again: a warning before deletion starts over (server/accounts.mjs warn)
    }
    await this.save();
    return true;
  }
  async deleteAccount(username) {
    const before = this.data.accounts.length;
    this.data.accounts = this.data.accounts.filter((r) => r.username !== username);
    this.data.zombieBest = this.data.zombieBest.filter((r) => r.username !== username);
    this.data.homeGrants = this.data.homeGrants.filter((r) => r.username !== username); // its access to the homes goes with it
    this.data.mailTokens = this.data.mailTokens.filter((r) => r.username !== username); // and its mail links
    delete this.data.stats[`u:${username}`];
    this.dropScores(username); // its route times, gnomes and games won
    await this.save();
    return this.data.accounts.length < before;
  }
  /** A name's rows on the boards of the routes, the gnomes and the party games, out (not saved yet). */
  dropScores(username) {
    this.data.raceBest = this.data.raceBest.filter((r) => r.username !== username);
    this.data.gnomeFound = this.data.gnomeFound.filter((r) => r.username !== username);
    this.data.gameWins = this.data.gameWins.filter((r) => r.username !== username);
  }
  // ---- Accounts' lasting access to the code-locked homes (server/homes.mjs): one row per account and home, made with
  // the home's code of generation `gen`. Only accounts that exist: a row is never written for a name without one.
  async listHomeGrants() {
    const names = new Set(this.data.accounts.map((r) => r.username));
    return this.data.homeGrants.filter((r) => names.has(r.username)).map(({ username, home, gen, at }) => ({ username, home, gen, at }));
  }
  async saveHomeGrant(username, home, gen) {
    if (!this.data.accounts.some((r) => r.username === username)) return false;
    const at = new Date().toISOString();
    const old = this.data.homeGrants.find((r) => r.username === username && r.home === home);
    if (old) Object.assign(old, { gen, at });
    else this.data.homeGrants.push({ username, home, gen, at });
    await this.save();
    return true;
  }
  /**
   * One account's access to `home` (`username`), or every account's (null): how many rows went. `codeOnly`: only the
   * access made with a code, not the access the admin gave (gen -1, server/homes.mjs BY_ADMIN).
   */
  async deleteHomeGrants(home, username = null, codeOnly = false) {
    const before = this.data.homeGrants.length;
    this.data.homeGrants = this.data.homeGrants.filter((r) => r.home !== home || (username !== null && r.username !== username) || (codeOnly && r.gen === -1));
    if (this.data.homeGrants.length < before) await this.save();
    return before - this.data.homeGrants.length;
  }
  async listAccounts() {
    return this.data.accounts.map(({ pass, ...r }) => r).sort((a, b) => (a.created < b.created ? 1 : -1));
  }
  /** The accounts with email address `email` (two may share one), at most `max`, the newest first. */
  async accountsByEmail(email, max) {
    return this.data.accounts.filter((r) => r.email === email).sort((a, b) => (a.created < b.created ? 1 : -1)).slice(0, max);
  }
  /** Accounts unused for `days` and not warned since (server/accounts.mjs warn), at most `max`. */
  async accountsToWarn(days, max) {
    const cut = new Date(Date.now() - days * 86400_000).toISOString();
    return this.data.accounts.filter((r) => r.seen < cut && !r.warned && !r.disabled).slice(0, max);
  }
  // ---- Mail links (server/accounts.mjs): a one-time link's hash, never the link itself.
  async saveMailToken(t) {
    this.data.mailTokens.push({ hash: t.hash, username: t.username, kind: t.kind, email: t.email, until: new Date(t.until).toISOString(), made: new Date().toISOString() });
    await this.save();
  }
  async getMailToken(hash) {
    const now = new Date().toISOString();
    return this.data.mailTokens.find((r) => r.hash === hash && r.until > now) ?? null;
  }
  /** The link used: gone. True when it was there (two uses at once: one wins). */
  async takeMailToken(hash) {
    const before = this.data.mailTokens.length;
    this.data.mailTokens = this.data.mailTokens.filter((r) => r.hash !== hash);
    if (this.data.mailTokens.length === before) return false;
    await this.save();
    return true;
  }
  /** Every link of `username` of `kind` (all kinds without), and the expired ones of everyone. */
  async dropMailTokens(username, kind = null) {
    const now = new Date().toISOString();
    this.data.mailTokens = this.data.mailTokens.filter((r) => r.until > now && !(r.username === username && (!kind || r.kind === kind)));
    await this.save();
  }
  /** Accounts nobody logged in to for `days`: removed with their scores; their names. */
  async pruneAccounts(days) {
    const cut = new Date(Date.now() - days * 86400_000).toISOString();
    const gone = this.data.accounts.filter((r) => r.seen < cut).map((r) => r.username);
    for (const u of gone) await this.deleteAccount(u);
    return gone;
  }
  /** Fighting totals for accounts only (Yoshi, 7 Nov 2026): the totals of names without an account go. */
  async statsForAccountsOnly() {
    const names = new Set(this.data.accounts.map((r) => `u:${r.username}`));
    for (const n of boardNames(this)) names.add(`u:${n}`); // the admin's own totals stay (Yoshi, 8 Nov 2026)
    for (const k of Object.keys(this.data.stats)) if (!names.has(k)) delete this.data.stats[k];
    await this.save();
  }
  /** A Zombies run of an account at a place: kept if it beats their best there (the wave, then zombies beaten). */
  async saveZombieRun(username, place, wave, kills, team) {
    if (!boardNames(this).includes(username) && !this.data.accounts.some((r) => r.username === username)) return false;
    const old = this.data.zombieBest.find((r) => r.username === username && r.place === place);
    if (old && (old.wave > wave || (old.wave === wave && old.kills >= kills))) return false;
    const row = { username, place, wave, kills, team, at: new Date().toISOString() };
    if (old) Object.assign(old, row);
    else this.data.zombieBest.push(row);
    await this.save();
    return true;
  }
  /** Best runs whose name is no account and not the admin (one saved as its account went): gone. At start. */
  async zombieBestForAccountsOnly() {
    const names = new Set(this.data.accounts.map((r) => r.username));
    const before = this.data.zombieBest.length;
    this.data.zombieBest = this.data.zombieBest.filter((r) => names.has(r.username) || boardNames(this).includes(r.username));
    if (this.data.zombieBest.length < before) await this.save();
  }
  /** The best runs: at one place, or each account's best anywhere; the best `limit`. Only accounts' and the admin's. */
  async zombieBoard(place, limit) {
    const better = (a, b) => b.wave - a.wave || b.kills - a.kills || (a.at < b.at ? -1 : 1);
    const names = new Set(this.data.accounts.map((r) => r.username));
    let rows = this.data.zombieBest.filter((r) => (!place || r.place === place) && (names.has(r.username) || boardNames(this).includes(r.username)));
    if (!place) {
      const best = new Map();
      for (const r of rows) if (!best.has(r.username) || better(r, best.get(r.username)) < 0) best.set(r.username, r);
      rows = [...best.values()];
    }
    return rows.sort(better).slice(0, limit).map(({ username, place: p, wave, kills, team, at }) => ({ username, place: p, wave, kills, team, at }));
  }
  // ---- The boards of the timed routes, the gnomes and the party games (server/goals.mjs, server/boards.mjs): accounts and
  // the admin's reserved names only, in lists (never objects keyed by name), gone with the account.
  /** The names on the boards: every account's and the admin's reserved names. */
  boardSet() {
    const names = new Set(this.data.accounts.map((r) => r.username));
    for (const n of boardNames(this)) names.add(n);
    return names;
  }
  /** A finish on route `route` (its key, "foot@1"): kept when it beats that name's best there. Whether it was kept. */
  async saveRaceTime(username, route, ms) {
    if (!this.boardSet().has(username)) return false;
    const old = this.data.raceBest.find((r) => r.username === username && r.route === route);
    if (old && old.ms <= ms) return false;
    const at = new Date().toISOString();
    if (old) Object.assign(old, { ms, at });
    else this.data.raceBest.push({ username, route, ms, at });
    await this.save();
    return true;
  }
  /** The best `limit` times on a route: the quickest first, at the same time the earlier one. */
  async raceBoard(route, limit) {
    const names = this.boardSet();
    return this.data.raceBest
      .filter((r) => r.route === route && names.has(r.username))
      .sort((a, b) => a.ms - b.ms || (a.at < b.at ? -1 : a.at > b.at ? 1 : 0))
      .slice(0, limit)
      .map(({ username, ms, at }) => ({ username, ms, at }));
  }
  async racesOf(username) {
    return this.data.raceBest.filter((r) => r.username === username).map(({ route, ms }) => ({ route, ms }));
  }
  /** Where a time of `ms` stands on the route's board: one more than the names quicker than it. */
  async racePlace(route, ms) {
    const names = this.boardSet();
    return 1 + this.data.raceBest.filter((r) => r.route === route && names.has(r.username) && r.ms < ms).length;
  }
  /** A gnome found: kept once per name. Whether it is new. */
  async saveGnome(username, gnome) {
    if (!this.boardSet().has(username) || this.data.gnomeFound.some((r) => r.username === username && r.gnome === gnome)) return false;
    this.data.gnomeFound.push({ username, gnome, at: new Date().toISOString() });
    await this.save();
    return true;
  }
  async gnomesOf(username) {
    return this.data.gnomeFound.filter((r) => r.username === username).map((r) => r.gnome);
  }
  /** Who found the most gnomes, `at` the last find: the most first, at as many the one who got there first. */
  async gnomeBoard(limit) {
    const names = this.boardSet();
    const by = new Map();
    for (const r of this.data.gnomeFound) {
      if (!names.has(r.username)) continue;
      const row = by.get(r.username) ?? { username: r.username, n: 0, at: r.at };
      row.n++;
      if (r.at > row.at) row.at = r.at;
      by.set(r.username, row);
    }
    return [...by.values()].sort((a, b) => b.n - a.n || (a.at < b.at ? -1 : a.at > b.at ? 1 : 0)).slice(0, limit);
  }
  /** A party game won (GAME_KINDS). Whether it was counted. */
  async addGameWin(username, kind) {
    if (!GAME_KINDS.includes(kind) || !this.boardSet().has(username)) return false;
    const row = this.data.gameWins.find((r) => r.username === username && r.kind === kind);
    if (row) row.wins++;
    else this.data.gameWins.push({ username, kind, wins: 1 });
    await this.save();
    return true;
  }
  /** Who won the most party games: { username, wins, hide, tag, treasure, teams }, the most first. */
  async gameBoard(limit) {
    const names = this.boardSet();
    const by = new Map();
    for (const r of this.data.gameWins) if (names.has(r.username)) by.set(r.username, [...(by.get(r.username) ?? []), r]);
    return [...by].map(([username, rows]) => ({ username, ...winsOf(rows) })).sort((a, b) => b.wins - a.wins || (a.username < b.username ? -1 : 1)).slice(0, limit);
  }
  async gamesOf(username) {
    return winsOf(this.data.gameWins.filter((r) => r.username === username));
  }
  /** The admin removes a name's rows from one board ('race': one route's, or every route's; 'gnomes'; 'games'). How many went. */
  async removeScores(username, board, route = null) {
    const list = { race: 'raceBest', gnomes: 'gnomeFound', games: 'gameWins' }[board];
    if (!list) return 0;
    const before = this.data[list].length;
    this.data[list] = this.data[list].filter((r) => r.username !== username || (board === 'race' && route !== null && r.route !== route));
    const n = before - this.data[list].length;
    if (n) await this.save();
    return n;
  }
  /**
   * At start: rows of a name that is no longer an account (nor reserved) go. Never by route, gnome or kind: a route whose
   * data didn't load, a layout rolled back or an unknown gnome keeps its rows (rows of an unknown key are simply not read).
   */
  async boardsForAccountsOnly() {
    const names = this.boardSet();
    const before = this.data.raceBest.length + this.data.gnomeFound.length + this.data.gameWins.length;
    this.data.raceBest = this.data.raceBest.filter((r) => names.has(r.username));
    this.data.gnomeFound = this.data.gnomeFound.filter((r) => names.has(r.username));
    this.data.gameWins = this.data.gameWins.filter((r) => names.has(r.username));
    if (this.data.raceBest.length + this.data.gnomeFound.length + this.data.gameWins.length < before) await this.save();
  }
  /** One write at a time, via a temporary file, so overlapping saves can't mix up the file. */
  save() {
    this.saving = (this.saving || Promise.resolve())
      .catch(() => {})
      .then(async () => {
        await writeFile(`${this.file}.tmp`, JSON.stringify(this.data, null, 1));
        await replace(`${this.file}.tmp`, this.file);
      });
    return this.saving;
  }
  async loadSessions(now) {
    this.data.sessions = this.data.sessions.filter((s) => s.expires > now);
    return this.data.sessions;
  }
  /**
   * `device`: the guest cookie's id of the browser that joined (server/auth.mjs kick), if any, or 'panel' for the admin
   * panel's session. `since`: a session's login time (server/auth.mjs PANEL_MS, SESSION_CAP_MS).
   */
  async saveSession(key, username, role, expires, device = null, since = null) {
    this.data.sessions.push({ key, username, role, expires, ...(device ? { device } : {}), ...(since ? { since } : {}) });
    await this.save();
  }
  /** A panel session's idle limit moved on (server/auth.mjs touchPanel). */
  async touchSession(key, expires) {
    const s = this.data.sessions.find((x) => x.key === key);
    if (!s) return;
    s.expires = expires;
    await this.save();
  }
  async deleteSession(key) {
    this.data.sessions = this.data.sessions.filter((s) => s.key !== key);
    await this.save();
  }
  async deleteSessionsOf(username) {
    this.data.sessions = this.data.sessions.filter((s) => s.username !== username);
    await this.save();
  }
  // ---- The admin's passkeys (server/adminPasskeys.mjs): the public key, its id, a name, the dates, the signature counter
  // and the session keys (hashes) it made. Copies out, so a caller never changes a stored row by accident.
  async listPasskeys() {
    return this.data.passkeys.map((p) => ({ ...p, transports: [...(p.transports ?? [])], sessions: [...(p.sessions ?? [])] }));
  }
  async addPasskey(p) {
    if (this.data.passkeys.some((x) => x.id === p.id)) return false;
    this.data.passkeys.push({ id: p.id, username: p.username, name: p.name, publicKey: p.publicKey, counter: p.counter, transports: [...p.transports], created: p.created, lastUsed: null, sessions: [] });
    await this.save();
    return true;
  }
  /** `patch`: counter, lastUsed, sessions. False when it is gone. */
  async updatePasskey(id, patch) {
    const row = this.data.passkeys.find((x) => x.id === id);
    if (!row) return false;
    for (const k of ['counter', 'lastUsed']) if (k in patch) row[k] = patch[k];
    if ('sessions' in patch) row.sessions = [...patch.sessions];
    await this.save();
    return true;
  }
  async deletePasskey(id) {
    const before = this.data.passkeys.length;
    this.data.passkeys = this.data.passkeys.filter((x) => x.id !== id);
    await this.save();
    return this.data.passkeys.length < before;
  }
  /** Every passkey (a new ADMIN_PASSWORD): how many there were. */
  async deletePasskeys() {
    const n = this.data.passkeys.length;
    this.data.passkeys = [];
    await this.save();
    return n;
  }
  async getMeta(key) {
    return this.data.meta[key] ?? null;
  }
  async listFurniture() {
    return this.data.furniture;
  }
  async addFurniture(f) {
    const id = (this.data.meta.furnId = (this.data.meta.furnId || 0) + 1);
    this.data.furniture.push({ id, ...f });
    await this.save();
    return id;
  }
  async updateFurniture(id, f) {
    const row = this.data.furniture.find((r) => r.id === id);
    if (row) Object.assign(row, f);
    await this.save();
  }
  async deleteFurniture(id) {
    this.data.furniture = this.data.furniture.filter((r) => r.id !== id);
    await this.save();
  }
  /** All the furniture out and `list` in its place, with these settings, in one go: all of it or nothing. The pieces as they are stored now. */
  async replaceFurniture(list, meta = {}) {
    let id = this.data.meta.furnId || 0;
    this.data.furniture = list.map((f) => ({ id: ++id, ...f }));
    Object.assign(this.data.meta, meta, { furnId: id });
    await this.save();
    return this.data.furniture;
  }
  // Teslas spawned with /tesla (server/game.mjs): where each was put, kept like furniture.
  async listCars() {
    return this.data.cars;
  }
  async addCar(c) {
    const id = (this.data.meta.carId = (this.data.meta.carId || 0) + 1);
    this.data.cars.push({ id, kind: c.kind, x: c.x, y: c.y, z: c.z, yaw: c.yaw, by: c.by });
    await this.save();
    return id;
  }
  async updateCar(id, c) {
    const row = this.data.cars.find((r) => r.id === id);
    if (row) Object.assign(row, { x: c.x, y: c.y, z: c.z, yaw: c.yaw, by: c.by });
    await this.save();
  }
  async deleteCar(id) {
    this.data.cars = this.data.cars.filter((r) => r.id !== id);
    await this.save();
  }
  async clearCars() {
    this.data.cars = [];
    await this.save();
  }
  async setMeta(key, value) {
    this.data.meta[key] = value;
    await this.save();
  }
  async addStats(username, add) {
    const row = (this.data.stats[`u:${username}`] ||= { kills: 0, deaths: 0, headshots: 0, wins: 0 }); // prefixed: a name is never a key of the object itself
    for (const k of STAT_KEYS) row[k] += add[k] || 0;
    await this.save();
  }
  async leaderboard() {
    const names = new Set(this.data.accounts.map((r) => r.username));
    for (const n of boardNames(this)) names.add(n);
    return Object.entries(this.data.stats).filter(([k]) => k.startsWith('u:') && names.has(k.slice(2))).map(([k, s]) => ({ username: k.slice(2), ...s }));
  }
  async log(entry) {
    this.data.audit.unshift(entry);
    this.data.audit.length = Math.min(this.data.audit.length, MAX_LOG);
    await this.save();
  }
  async recentLog(limit) {
    return this.data.audit.slice(0, limit);
  }
  async pruneLog() {
    // The file keeps the last MAX_LOG entries (see log).
  }
  async addInterest(data, tokenHash) {
    const id = ++this.data.interestId;
    this.data.interest.push({ id, data, tokenHash });
    await this.save();
    return id;
  }
  async getInterest(id) {
    return this.data.interest.find((r) => r.id === id) ?? null;
  }
  async listInterest() {
    return [...this.data.interest].reverse().map(({ id, data }) => ({ id, data }));
  }
  async updateInterest(id, patch) {
    const row = this.data.interest.find((r) => r.id === id);
    if (row) Object.assign(row.data, patch);
    await this.save();
  }
  async deleteInterest(id) {
    this.data.interest = this.data.interest.filter((r) => r.id !== id);
    await this.save();
  }
  async addDaily(day, counts) {
    const d = (this.data.daily[day] ||= {});
    for (const [k, n] of Object.entries(counts)) d[k] = (d[k] || 0) + n;
    await this.save();
  }
  async maxDaily(day, key, n) {
    const d = (this.data.daily[day] ||= {});
    d[key] = Math.max(d[key] || 0, n);
    await this.save();
  }
  async listDaily(from, to = '9999-12-31') {
    return Object.entries(this.data.daily).filter(([day]) => day >= from && day <= to).flatMap(([day, keys]) => Object.entries(keys).map(([key, value]) => ({ day, key, value })));
  }
  /** A sealed day's numbers set (server/stats.mjs seal): set, not added, so sealing a day twice changes nothing. */
  async setDaily(day, counts) {
    if (!Object.keys(counts).length) return;
    Object.assign((this.data.daily[day] ||= {}), counts);
    await this.save();
  }
  /** Per bucket ('day', 'week', 'month' or '' for the whole range) and key: the sum and the most of days `from` to `to`. */
  async sumDaily(from, to, by, keys) {
    const out = new Map();
    for (const [day, row] of Object.entries(this.data.daily)) {
      if (day < from || day > to) continue;
      const b = bucketStart(day, by);
      for (const [key, v] of Object.entries(row)) {
        if (keys && !keys.includes(key)) continue;
        const k = `${b}|${key}`;
        const o = out.get(k) || { b, key, sum: 0, max: 0 };
        o.sum += Number(v);
        o.max = Math.max(o.max, Number(v));
        out.set(k, o);
      }
    }
    return [...out.values()];
  }
  /** The first day with any of the counted numbers (not only the keys in `besides`), or null. */
  async firstDaily(besides) {
    let first = null;
    for (const [day, row] of Object.entries(this.data.daily)) {
      if ((!first || day < first) && Object.keys(row).some((k) => !besides.includes(k))) first = day;
    }
    return first;
  }
  /** The days from `from` to `to` that have `key`. */
  async daysWith(key, from = '0000-00-00', to = '9999-12-31') {
    return Object.entries(this.data.daily).filter(([day, row]) => day >= from && day <= to && key in row).map(([day]) => day);
  }
  /** A day's sketches of different names (server/sketch.mjs), by kind: set, not added. */
  async setSketches(day, sketches) {
    if (!Object.keys(sketches).length) return;
    Object.assign((this.data.sketches[day] ||= {}), sketches);
    await this.save();
  }
  async listSketches(from, to) {
    return Object.entries(this.data.sketches).filter(([day]) => day >= from && day <= to)
      .flatMap(([day, kinds]) => Object.entries(kinds).map(([kind, data]) => ({ day, kind, data })));
  }
  /** The day's seed for the visitor codes (server/stats.mjs): the stored one, or `fresh` for a day without one. */
  async visitSeed(day, fresh) {
    if (this.data.visits?.day === day) return this.data.visits.seed;
    this.data.visits = { day, seed: fresh, seen: {} };
    await this.save();
    return fresh;
  }
  /** Whether a visitor code is new on `day` (it is kept until the day is forgotten). */
  async seeVisitor(day, hash) {
    const v = this.data.visits;
    if (v?.day !== day) return true;
    if (v.seen[hash]) return false;
    v.seen[hash] = 1;
    await this.save();
    return true;
  }
  /** The seed and the codes of days before `day` deleted. */
  async forgetVisits(day) {
    if (!this.data.visits || this.data.visits.day >= day) return;
    this.data.visits = null;
    await this.save();
  }
  /** Who played per day: the names in the login log (joined together, started alone, the admin's logins) with their first time that day. */
  async logNames(from) {
    const rows = new Map();
    for (const e of this.data.audit) {
      const day = String(e.time).slice(0, 10);
      if (day < from || !NAMED.includes(e.event) || !e.username) continue;
      const k = `${day}|${e.event}|${e.username}`;
      const r = rows.get(k);
      if (!r) rows.set(k, { day, event: e.event, username: e.username, first: e.time });
      else if (e.time < r.first) r.first = e.time;
    }
    return [...rows.values()];
  }
  /** Login log entries per day and event since `from` (YYYY-MM-DD; the file keeps the last MAX_LOG entries). */
  async logCounts(from) {
    const counts = new Map();
    for (const e of this.data.audit) {
      const day = String(e.time).slice(0, 10);
      if (day < from) continue;
      const k = `${day}|${e.event}`;
      counts.set(k, (counts.get(k) || 0) + 1);
    }
    return [...counts].map(([k, n]) => ({ day: k.split('|')[0], event: k.split('|')[1], n }));
  }
  /** A sign-up removed, and what it held (null if it was gone already). */
  async takeInterest(id) {
    const row = this.data.interest.find((r) => r.id === id);
    if (!row) return null;
    this.data.interest = this.data.interest.filter((r) => r !== row);
    await this.save();
    return row.data;
  }
  /** One more plan on a sign-up, if it still exists and has fewer than `max`: whether it was added. */
  async appendInterestFile(id, file, max) {
    const row = this.data.interest.find((r) => r.id === id);
    if (!row || row.data.files.length >= max) return false;
    row.data.files.push(file);
    await this.save();
    return true;
  }
  async countInterest() {
    return this.data.interest.length;
  }
  async interestBytes() {
    return this.data.interest.reduce((a, r) => a + r.data.files.reduce((b, f) => b + f.size, 0), 0);
  }
  async addFeedback(entry) {
    const id = ++this.data.feedbackId;
    this.data.feedback.push({ id, at: Date.now(), ...entry });
    this.data.feedback = this.data.feedback.slice(-5000);
    await this.save();
    return id;
  }
  async listFeedback(limit) {
    return this.data.feedback.slice(-limit).reverse().map(({ at, ...row }) => row);
  }
  async deleteFeedback(id) {
    this.data.feedback = this.data.feedback.filter((r) => r.id !== id);
    await this.save();
  }
  /** The addresses go after `days`; the rest stays until the admin deletes it. */
  async pruneFeedbackIps(days) {
    const old = Date.now() - days * 86400_000;
    let n = 0;
    for (const r of this.data.feedback) if (r.at < old && r.ip) delete r.ip, n++;
    if (n) await this.save();
  }
  // ---- Reports from the game (server/feedback.mjs): the notes in the JSON file, each picture in a file of its own
  // under .data/report-pictures/, named by the report's number only (never by anything a page sent).
  picFile(id) {
    return resolve(this.file, '..', 'report-pictures', `${Math.trunc(Number(id))}.jpg`);
  }
  async addReport(entry) {
    const id = ++this.data.reportId;
    this.data.reports.push({ id, at: Date.now(), ...entry });
    this.data.reports = this.data.reports.slice(-5000);
    await this.save();
    return id;
  }
  async addReportPicture(id, jpeg) {
    await mkdir(resolve(this.file, '..', 'report-pictures'), { recursive: true });
    await writeFile(this.picFile(id), jpeg);
    const r = this.data.reports.find((x) => x.id === id);
    if (r) (r.pic = true), await this.save();
  }
  async countReportPictures() {
    return this.data.reports.filter((r) => r.pic).length;
  }
  async listReports(limit) {
    return this.data.reports.slice(-limit).reverse().map(({ at, ...row }) => ({ ...row, pic: !!row.pic }));
  }
  async getReports(ids) {
    return this.data.reports.filter((r) => ids.includes(r.id)).map(({ at, pic, ...row }) => row);
  }
  async openReportIds(limit) {
    return this.data.reports.filter((r) => r.status !== 'done').slice(0, limit).map((r) => r.id);
  }
  async getReportPicture(id) {
    const r = this.data.reports.find((x) => x.id === id);
    return r?.pic ? readFile(this.picFile(id)).catch(() => null) : null;
  }
  async setReportStatus(id, status) {
    const r = this.data.reports.find((x) => x.id === id);
    if (!r) return false;
    r.status = status;
    await this.save();
    return true;
  }
  async deleteReport(id) {
    this.data.reports = this.data.reports.filter((r) => r.id !== id);
    await rm(this.picFile(id), { force: true });
    await this.save();
  }
  /** The addresses go after `ipDays`, the pictures after `picDays` (and any picture file of a report that is gone). */
  async pruneReports(ipDays, picDays, noteDays = Infinity) {
    const now = Date.now();
    let n = 0;
    const before = this.data.reports.length;
    this.data.reports = this.data.reports.filter((r) => !(r.at < now - noteDays * 86400_000));
    n += before - this.data.reports.length;
    for (const r of this.data.reports) {
      if (r.at < now - ipDays * 86400_000 && r.ip) delete r.ip, n++;
      if (r.at < now - picDays * 86400_000 && r.pic) await rm(this.picFile(r.id), { force: true }), delete r.pic, n++;
    }
    const keep = new Set(this.data.reports.filter((r) => r.pic).map((r) => `${r.id}.jpg`));
    for (const name of await readdir(resolve(this.file, '..', 'report-pictures')).catch(() => [])) {
      if (!keep.has(name)) await rm(resolve(this.file, '..', 'report-pictures', name), { force: true });
    }
    if (n) await this.save();
  }
  async addGamenight(data, tokenHash) {
    const id = ++this.data.gamenightId;
    this.data.gamenight.push({ id, data, tokenHash });
    await this.save();
    return id;
  }
  async getGamenight(id) {
    return this.data.gamenight.find((r) => r.id === id) ?? null;
  }
  async listGamenight() {
    return [...this.data.gamenight].reverse().map(({ id, data }) => ({ id, data }));
  }
  /** Fields of one sign-up's data changed (its status, a reply, the hashes of its mailed links). */
  async updateGamenight(id, patch) {
    const r = this.data.gamenight.find((x) => x.id === id);
    if (!r) return;
    r.data = { ...r.data, ...patch };
    await this.save();
  }
  async deleteGamenight(id) {
    this.data.gamenight = this.data.gamenight.filter((r) => r.id !== id);
    await this.save();
  }
  /** Every sign-up gone (after the night): how many there were. */
  async clearGamenight() {
    const n = this.data.gamenight.length;
    this.data.gamenight = [];
    await this.save();
    return n;
  }
}

/** The rows of accounts and of the reserved names ($1) only. */
const WHO = '(username in (select username from accounts) or username = any($1::text[]))';

/** ms: a new connection to the database that isn't made by then fails (instead of a request waiting without end). */
export const PG_CONNECT_MS = 5000;
/** ms: a statement the database hasn't finished by then is cancelled by the database itself (a stuck query frees its connection). */
export const PG_STATEMENT_MS = 10_000;

/**
 * The database's pool (pg.Pool from the `pg` module given): four connections, a time limit to connect and one per
 * statement, and a listener for the pool's `error` (an idle connection the database or the network dropped: without a
 * listener that error ends the whole process). The error is logged by its code and a short message, never the address.
 */
export function makePool(pg, url) {
  const pool = new pg.Pool({ connectionString: url, max: 4, connectionTimeoutMillis: PG_CONNECT_MS, statement_timeout: PG_STATEMENT_MS });
  pool.on('error', (e) => console.error(JSON.stringify({ event: 'db_pool_error', code: e?.code ?? null, error: String(e?.message ?? e).slice(0, 200) })));
  return pool;
}

/** Exported for the tests (server/store.test.mjs), on a throwaway database. */
export class PgStore {
  constructor(url) {
    this.url = url;
  }
  /**
   * `run(q)` as one change (a transaction): all of it, or nothing when anything in it fails. `q` as pool.query, on the one
   * connection of this change: never the pool itself in here, which could wait for a connection that waits for this one.
   */
  async tx(run) {
    const c = await this.pool.connect();
    let lost;
    const drop = (e) => (lost = e);
    c.on('error', drop); // the connection itself goes: without a listener that ends the process (makePool); the query fails as well
    try {
      await c.query('begin');
      const out = await run((text, values) => c.query(text, values));
      await c.query('commit');
      return out;
    } catch (e) {
      if (!lost) await c.query('rollback').catch(drop);
      throw e;
    } finally {
      c.off('error', drop);
      c.release(lost); // one that is lost doesn't go back into the pool
    }
  }
  async init() {
    const { default: pg } = await import('pg');
    this.pool = makePool(pg, this.url);
    await this.pool.query(`
      create table if not exists audit_log (
        id bigserial primary key,
        at timestamptz not null default now(),
        time_be text not null,
        event text not null,
        username text,
        ip text,
        detail text
      );
      create table if not exists sessions (
        key text primary key,
        username text not null,
        role text not null,
        expires bigint not null
      );
      alter table sessions add column if not exists device text;
      alter table sessions add column if not exists since bigint;
      create table if not exists furniture (
        id serial primary key,
        item text not null,
        x real not null, y real not null, z real not null, yaw real not null,
        by_user text,
        at timestamptz not null default now()
      );
      create table if not exists placed_cars (
        id serial primary key,
        kind text not null,
        x double precision not null, y double precision not null, z double precision not null, yaw double precision not null,
        by_user text,
        at timestamptz not null default now()
      );
      create table if not exists meta (
        key text primary key,
        value text not null
      );
      create table if not exists stats (
        username text primary key,
        kills integer not null default 0,
        deaths integer not null default 0,
        headshots integer not null default 0,
        wins integer not null default 0
      );
      drop table if exists users;
      create table if not exists accounts (
        username text primary key,
        email text not null,
        pass text not null,
        created timestamptz not null default now(),
        seen timestamptz not null default now(),
        disabled boolean not null default false
      );
      -- The account's mails (server/accounts.mjs): their language, when the address was confirmed, when the warning
      -- before deleting an unused account went. Mail links: only a hash of each, kept until used or expired.
      alter table accounts add column if not exists lang text;
      alter table accounts add column if not exists confirmed timestamptz;
      alter table accounts add column if not exists warned timestamptz;
      -- The player's own look (shared/look.mjs code, from the character screen; server/accounts.mjs setLook).
      alter table accounts add column if not exists look text;
      create index if not exists accounts_email on accounts (email);
      create table if not exists mail_tokens (
        hash text primary key,
        username text not null,
        kind text not null,
        email text not null,
        until timestamptz not null,
        made timestamptz not null default now()
      );
      create index if not exists mail_tokens_user on mail_tokens (username);
      create table if not exists zombie_best (
        username text not null,
        place text not null,
        wave integer not null,
        kills integer not null,
        team integer not null,
        at timestamptz not null default now(),
        primary key (username, place)
      );
      -- The admin's runs count too (Yoshi, 8 Nov 2026), and the admin has no account: no tie to accounts; an
      -- account's runs are deleted with it (deleteAccount, pruneAccounts).
      alter table zombie_best drop constraint if exists zombie_best_username_fkey;
      -- The boards of the timed routes, the gnomes and the party games (server/goals.mjs): as zombie_best, no tie to
      -- accounts (the admin's reserved names count too); deleted with the account (deleteAccount, pruneAccounts).
      -- route: the route's key with its layout ("foot@1"), so a new layout starts fresh.
      create table if not exists race_best (
        username text not null,
        route text not null,
        ms integer not null,
        at timestamptz not null default now(),
        primary key (username, route)
      );
      create index if not exists race_best_board on race_best (route, ms, at);
      create table if not exists gnome_found (
        username text not null,
        gnome text not null,
        at timestamptz not null default now(),
        primary key (username, gnome)
      );
      create table if not exists game_wins (
        username text not null,
        kind text not null,
        wins integer not null default 0,
        primary key (username, kind)
      );
      -- An account's lasting access to a code-locked home (server/homes.mjs), made with the code of generation gen:
      -- tied to the account, so it goes when the account goes.
      create table if not exists home_grants (
        username text not null references accounts (username) on delete cascade,
        home text not null,
        gen integer not null,
        at timestamptz not null default now(),
        primary key (username, home)
      );
      create table if not exists daily (
        day text not null,
        key text not null,
        value bigint not null default 0,
        primary key (day, key)
      );
      create table if not exists interest (
        id serial primary key,
        at timestamptz not null default now(),
        data jsonb not null,
        token_hash text not null
      );
      create table if not exists feedback (
        id serial primary key,
        at timestamptz not null default now(),
        data jsonb not null
      );
      -- Reports from the game (server/feedback.mjs): the note and the game's state, and its picture in a table of its
      -- own, so the lists stay light. The picture goes with its report, or after 90 days.
      create table if not exists feedback_report (
        id serial primary key,
        at timestamptz not null default now(),
        data jsonb not null
      );
      create table if not exists feedback_report_picture (
        report_id integer primary key references feedback_report (id) on delete cascade,
        at timestamptz not null default now(),
        jpeg bytea not null
      );
      create table if not exists gamenight (
        id serial primary key,
        at timestamptz not null default now(),
        data jsonb not null,
        token_hash text not null
      );
      -- Per day, a sketch of the different players' names (server/sketch.mjs): no name and no hash, only the
      -- registers of a HyperLogLog of keyed hashes, so periods longer than the login log's 90 days can be counted.
      -- Kept without a time limit, like the daily totals.
      create table if not exists daily_sketch (
        day text not null,
        kind text not null,
        data text not null,
        primary key (day, kind)
      );
      create table if not exists visit_seed (
        day text primary key,
        seed text not null
      );
      create table if not exists visit_seen (
        day text not null,
        hash text not null,
        primary key (day, hash)
      );
      -- The admin's passkeys (server/adminPasskeys.mjs): the public key (COSE, base64url), its id, the name the admin
      -- gave it, the signature counter, and the keys (hashes) of the sessions it made, as JSON.
      create table if not exists admin_passkeys (
        id text primary key,
        username text not null,
        name text not null,
        public_key text not null,
        counter bigint not null default 0,
        transports text not null default '',
        sessions text not null default '[]',
        created timestamptz not null default now(),
        last_used timestamptz
      );`);
  }
  async listPasskeys() {
    const r = await this.pool.query('select id, username, name, public_key, counter, transports, sessions, created, last_used from admin_passkeys order by created');
    return r.rows.map((p) => {
      let sessions = [];
      try {
        sessions = JSON.parse(p.sessions);
      } catch {
        // unreadable: no sessions to end
      }
      return {
        id: p.id, username: p.username, name: p.name, publicKey: p.public_key, counter: Number(p.counter),
        transports: p.transports ? p.transports.split(',') : [], sessions: Array.isArray(sessions) ? sessions.filter((k) => typeof k === 'string') : [],
        created: new Date(p.created).toISOString(), lastUsed: p.last_used ? new Date(p.last_used).toISOString() : null,
      };
    });
  }
  async addPasskey(p) {
    const r = await this.pool.query(
      'insert into admin_passkeys (id, username, name, public_key, counter, transports, created) values ($1, $2, $3, $4, $5, $6, $7) on conflict (id) do nothing',
      [p.id, p.username, p.name, p.publicKey, p.counter, p.transports.join(','), p.created]);
    return r.rowCount > 0;
  }
  async updatePasskey(id, patch) {
    const r = await this.pool.query(
      `update admin_passkeys set counter = coalesce($2, counter), last_used = coalesce($3::timestamptz, last_used), sessions = coalesce($4, sessions)
       where id = $1`,
      [id, 'counter' in patch ? patch.counter : null, 'lastUsed' in patch ? patch.lastUsed : null, 'sessions' in patch ? JSON.stringify(patch.sessions) : null]);
    return r.rowCount > 0;
  }
  async deletePasskey(id) {
    const r = await this.pool.query('delete from admin_passkeys where id = $1', [id]);
    return r.rowCount > 0;
  }
  async deletePasskeys() {
    const r = await this.pool.query('delete from admin_passkeys');
    return r.rowCount;
  }
  async loadSessions(now) {
    await this.pool.query('delete from sessions where expires <= $1', [now]);
    const r = await this.pool.query('select key, username, role, expires, device, since from sessions');
    return r.rows.map((s) => ({ ...s, expires: Number(s.expires), since: s.since === null ? null : Number(s.since) }));
  }
  async saveSession(key, username, role, expires, device = null, since = null) {
    await this.pool.query('insert into sessions (key, username, role, expires, device, since) values ($1, $2, $3, $4, $5, $6)', [key, username, role, expires, device, since]);
  }
  async touchSession(key, expires) {
    await this.pool.query('update sessions set expires = $2 where key = $1', [key, expires]);
  }
  async deleteSession(key) {
    await this.pool.query('delete from sessions where key = $1', [key]);
  }
  async deleteSessionsOf(username) {
    await this.pool.query('delete from sessions where username = $1', [username]);
  }
  async listFurniture() {
    const r = await this.pool.query('select id, item, x, y, z, yaw, by_user as by from furniture order by id');
    return r.rows;
  }
  async addFurniture(f) {
    const r = await this.pool.query('insert into furniture (item, x, y, z, yaw, by_user) values ($1, $2, $3, $4, $5, $6) returning id', [f.item, f.x, f.y, f.z, f.yaw, f.by]);
    return r.rows[0].id;
  }
  async updateFurniture(id, f) {
    await this.pool.query('update furniture set item = $2, x = $3, y = $4, z = $5, yaw = $6, by_user = $7, at = now() where id = $1', [id, f.item, f.x, f.y, f.z, f.yaw, f.by]);
  }
  async deleteFurniture(id) {
    await this.pool.query('delete from furniture where id = $1', [id]);
  }
  async replaceFurniture(list, meta = {}) {
    return this.tx(async (q) => {
      await q('delete from furniture');
      const out = [];
      for (const f of list) {
        const r = await q('insert into furniture (item, x, y, z, yaw, by_user) values ($1, $2, $3, $4, $5, $6) returning id, item, x, y, z, yaw, by_user as by', [f.item, f.x, f.y, f.z, f.yaw, f.by]);
        out.push(r.rows[0]);
      }
      for (const [k, v] of Object.entries(meta)) await q('insert into meta (key, value) values ($1, $2) on conflict (key) do update set value = $2', [k, v]);
      return out;
    });
  }
  async listCars() {
    const r = await this.pool.query('select id, kind, x, y, z, yaw, by_user as by from placed_cars order by id');
    return r.rows;
  }
  async addCar(c) {
    const r = await this.pool.query('insert into placed_cars (kind, x, y, z, yaw, by_user) values ($1, $2, $3, $4, $5, $6) returning id', [c.kind, c.x, c.y, c.z, c.yaw, c.by]);
    return r.rows[0].id;
  }
  async updateCar(id, c) {
    await this.pool.query('update placed_cars set x = $2, y = $3, z = $4, yaw = $5, by_user = $6, at = now() where id = $1', [id, c.x, c.y, c.z, c.yaw, c.by]);
  }
  async deleteCar(id) {
    await this.pool.query('delete from placed_cars where id = $1', [id]);
  }
  async clearCars() {
    await this.pool.query('delete from placed_cars');
  }
  async getMeta(key) {
    const r = await this.pool.query('select value from meta where key = $1', [key]);
    return r.rows[0]?.value ?? null;
  }
  async setMeta(key, value) {
    await this.pool.query('insert into meta (key, value) values ($1, $2) on conflict (key) do update set value = $2', [key, value]);
  }
  async addStats(username, add) {
    const v = STAT_KEYS.map((k) => add[k] || 0);
    await this.pool.query(
      `insert into stats (username, kills, deaths, headshots, wins) values ($1, $2, $3, $4, $5)
       on conflict (username) do update set kills = stats.kills + $2, deaths = stats.deaths + $3,
       headshots = stats.headshots + $4, wins = stats.wins + $5`,
      [username, ...v]);
  }
  async leaderboard() {
    // Accounts only (Yoshi, 7 Nov 2026): a row left by a hit in the instant an account went, or by the old
    // server during a deploy, never shows.
    const r = await this.pool.query(
      'select username, kills, deaths, headshots, wins from stats where username in (select username from accounts) or username = any($1::text[])',
      [boardNames(this)]);
    return r.rows;
  }
  // ---- Accounts (server/accounts.mjs)
  /** False when the name is taken (the primary key decides, so two sign-ups at once can't both get it). */
  async createAccount(a) {
    return this.tx(async (q) => {
      const r = await q('insert into accounts (username, email, pass, lang) values ($1, $2, $3, $4) on conflict (username) do nothing', [a.username, a.email, a.pass, a.lang ?? null]);
      if (r.rowCount === 1) await this.dropScores([a.username], q); // a new account starts at nothing: no fights, runs, times or a home's access left under the name
      return r.rowCount === 1;
    });
  }
  /** What hangs on these names, out: their fights and best runs, access to the homes, route times, gnomes, games won. As part of a change (`q`: tx). */
  async dropScores(names, q) {
    for (const table of ['stats', 'zombie_best', 'home_grants', 'race_best', 'gnome_found', 'game_wins']) await q(`delete from ${table} where username = any($1::text[])`, [names]);
  }
  async getAccount(username) {
    const r = await this.pool.query('select username, email, pass, created, seen, disabled, lang, confirmed, warned, look from accounts where username = $1', [username]);
    return r.rows[0] ?? null;
  }
  async updateAccount(username, patch) {
    const sets = [];
    const vals = [username];
    if ('pass' in patch) sets.push(`pass = $${vals.push(patch.pass)}`);
    if ('disabled' in patch) sets.push(`disabled = $${vals.push(!!patch.disabled)}`);
    for (const k of ['email', 'lang', 'confirmed', 'warned', 'look']) if (k in patch) sets.push(`${k} = $${vals.push(patch[k] ?? null)}`);
    if (patch.seen) sets.push('seen = now()', 'warned = null'); // used again: a warning before deletion starts over
    if (!sets.length) return false;
    const r = await this.pool.query(`update accounts set ${sets.join(', ')} where username = $1`, vals);
    return r.rowCount === 1;
  }
  async deleteAccount(username) {
    return this.tx(async (q) => {
      const r = await q('delete from accounts where username = $1', [username]);
      await this.dropScores([username], q);
      await q('delete from mail_tokens where username = $1', [username]); // and its mail links
      return r.rowCount === 1;
    });
  }
  async accountsByEmail(email, max) {
    const r = await this.pool.query('select username, email, created, disabled, lang, confirmed from accounts where email = $1 order by created desc limit $2', [email, max]);
    return r.rows;
  }
  async accountsToWarn(days, max) {
    const r = await this.pool.query('select username, email, seen, lang from accounts where seen < now() - make_interval(days => $1::int) and warned is null and not disabled limit $2', [days, max]);
    return r.rows;
  }
  async saveMailToken(t) {
    await this.pool.query('insert into mail_tokens (hash, username, kind, email, until) values ($1, $2, $3, $4, $5)', [t.hash, t.username, t.kind, t.email, new Date(t.until)]);
  }
  async getMailToken(hash) {
    const r = await this.pool.query('select hash, username, kind, email, until from mail_tokens where hash = $1 and until > now()', [hash]);
    return r.rows[0] ?? null;
  }
  async takeMailToken(hash) {
    const r = await this.pool.query('delete from mail_tokens where hash = $1', [hash]);
    return r.rowCount === 1;
  }
  async dropMailTokens(username, kind = null) {
    await this.pool.query('delete from mail_tokens where until <= now() or (username = $1 and ($2::text is null or kind = $2))', [username, kind]);
  }
  // ---- Accounts' lasting access to the code-locked homes (server/homes.mjs)
  async listHomeGrants() {
    const r = await this.pool.query('select username, home, gen, at from home_grants where username in (select username from accounts)');
    return r.rows.map((x) => ({ ...x, at: new Date(x.at).toISOString() }));
  }
  /** Only for an account that exists (false otherwise); a second time for the same home: the newer code's generation. */
  async saveHomeGrant(username, home, gen) {
    const r = await this.pool.query(
      `insert into home_grants (username, home, gen) select $1, $2, $3 where exists (select 1 from accounts where username = $1)
       on conflict (username, home) do update set gen = $3, at = now()`,
      [username, home, gen]);
    return r.rowCount === 1;
  }
  async deleteHomeGrants(home, username = null, codeOnly = false) {
    const keep = codeOnly ? ' and gen <> -1' : ''; // the access the admin gave stays (server/homes.mjs BY_ADMIN)
    const r = username === null
      ? await this.pool.query(`delete from home_grants where home = $1${keep}`, [home])
      : await this.pool.query(`delete from home_grants where home = $1 and username = $2${keep}`, [home, username]);
    return r.rowCount;
  }
  async listAccounts() {
    const r = await this.pool.query('select username, email, created, seen, disabled from accounts order by created desc limit 2000');
    return r.rows;
  }
  async pruneAccounts(days) {
    return this.tx(async (q) => {
      const r = await q('delete from accounts where seen < now() - make_interval(days => $1::int) returning username', [days]);
      const gone = r.rows.map((x) => x.username);
      if (gone.length) {
        await this.dropScores(gone, q);
        await q('delete from mail_tokens where username = any($1::text[])', [gone]);
      }
      return gone;
    });
  }
  async statsForAccountsOnly() {
    await this.pool.query('delete from stats where username not in (select username from accounts) and username <> all($1::text[])', [boardNames(this)]);
  }
  async saveZombieRun(username, place, wave, kills, team) {
    // Only a better run replaces the best one there; an account that is gone keeps nothing (the join finds no row).
    const r = await this.pool.query(
      `insert into zombie_best (username, place, wave, kills, team)
       select $1, $2, $3, $4, $5 where exists (select 1 from accounts where username = $1) or $1 = any($6::text[])
       on conflict (username, place) do update set wave = $3, kills = $4, team = $5, at = now()
       where zombie_best.wave < $3 or (zombie_best.wave = $3 and zombie_best.kills < $4)`,
      [username, place, wave, kills, team, boardNames(this)]);
    return r.rowCount === 1;
  }
  /** Best runs whose name is no account and not the admin (one saved as its account went): gone. At start. */
  async zombieBestForAccountsOnly() {
    await this.pool.query('delete from zombie_best where username not in (select username from accounts) and username <> all($1::text[])', [boardNames(this)]);
  }
  /** Only accounts' and the admin's runs, whatever a race left in the table (no foreign key since the admin's count). */
  async zombieBoard(place, limit) {
    const who = '(username in (select username from accounts) or username = any($1::text[]))';
    const r = place
      ? await this.pool.query(`select username, place, wave, kills, team, at from zombie_best where place = $2 and ${who} order by wave desc, kills desc, at asc limit $3`, [boardNames(this), place, limit])
      : await this.pool.query(
        `select * from (select distinct on (username) username, place, wave, kills, team, at from zombie_best where ${who}
         order by username, wave desc, kills desc, at asc) best order by wave desc, kills desc, at asc limit $2`, [boardNames(this), limit]);
    return r.rows;
  }
  // ---- The boards of the timed routes, the gnomes and the party games (server/goals.mjs, server/boards.mjs). `who`: an
  // account's or a reserved name's rows only, whatever a race with a deletion left in a table ($1: the reserved names).
  /** Only a better time replaces the best one; a name of no account and not reserved keeps nothing. */
  async saveRaceTime(username, route, ms) {
    const r = await this.pool.query(
      `insert into race_best (username, route, ms) select $1, $2, $3 where exists (select 1 from accounts where username = $1) or $1 = any($4::text[])
       on conflict (username, route) do update set ms = $3, at = now() where race_best.ms > $3`,
      [username, route, ms, boardNames(this)]);
    return r.rowCount === 1;
  }
  async raceBoard(route, limit) {
    const r = await this.pool.query(
      `select username, ms, at from race_best where route = $2 and ${WHO} order by ms asc, at asc limit $3`, [boardNames(this), route, limit]);
    return r.rows;
  }
  async racesOf(username) {
    const r = await this.pool.query('select route, ms from race_best where username = $1', [username]);
    return r.rows;
  }
  async racePlace(route, ms) {
    const r = await this.pool.query(`select count(*)::int as n from race_best where route = $2 and ms < $3 and ${WHO}`, [boardNames(this), route, ms]);
    return r.rows[0].n + 1;
  }
  /** Once per name and gnome (the primary key decides). Whether it is new. */
  async saveGnome(username, gnome) {
    const r = await this.pool.query(
      `insert into gnome_found (username, gnome) select $1, $2 where exists (select 1 from accounts where username = $1) or $1 = any($3::text[])
       on conflict (username, gnome) do nothing`,
      [username, gnome, boardNames(this)]);
    return r.rowCount === 1;
  }
  async gnomesOf(username) {
    const r = await this.pool.query('select gnome from gnome_found where username = $1', [username]);
    return r.rows.map((x) => x.gnome);
  }
  async gnomeBoard(limit) {
    const r = await this.pool.query(
      `select username, count(*)::int as n, max(at) as at from gnome_found where ${WHO} group by username order by n desc, max(at) asc limit $2`, [boardNames(this), limit]);
    return r.rows;
  }
  async addGameWin(username, kind) {
    if (!GAME_KINDS.includes(kind)) return false;
    const r = await this.pool.query(
      `insert into game_wins (username, kind, wins) select $1, $2, 1 where exists (select 1 from accounts where username = $1) or $1 = any($3::text[])
       on conflict (username, kind) do update set wins = game_wins.wins + 1`,
      [username, kind, boardNames(this)]);
    return r.rowCount === 1;
  }
  async gameBoard(limit) {
    const r = await this.pool.query(
      `select username, sum(wins)::int as wins, ${GAME_KINDS.map((k) => `coalesce(sum(wins) filter (where kind = '${k}'), 0)::int as ${k}`).join(', ')}
       from game_wins where ${WHO} and kind = any($3::text[]) group by username order by wins desc, username asc limit $2`, [boardNames(this), limit, GAME_KINDS]);
    return r.rows;
  }
  async gamesOf(username) {
    const r = await this.pool.query('select kind, wins from game_wins where username = $1', [username]);
    return winsOf(r.rows);
  }
  async removeScores(username, board, route = null) {
    const table = { race: 'race_best', gnomes: 'gnome_found', games: 'game_wins' }[board];
    if (!table) return 0;
    const r = board === 'race' && route !== null
      ? await this.pool.query('delete from race_best where username = $1 and route = $2', [username, route])
      : await this.pool.query(`delete from ${table} where username = $1`, [username]);
    return r.rowCount;
  }
  /** Rows of a name that is no longer an account (nor reserved) go; never by route, gnome or kind (see FileStore). */
  async boardsForAccountsOnly() {
    for (const table of ['race_best', 'gnome_found', 'game_wins']) {
      await this.pool.query(`delete from ${table} where username not in (select username from accounts) and username <> all($1::text[])`, [boardNames(this)]);
    }
  }
  async log(e) {
    await this.pool.query('insert into audit_log (time_be, event, username, ip, detail) values ($1, $2, $3, $4, $5)',
      [e.time, e.event, e.username ?? null, e.ip ?? null, e.detail ?? null]);
  }
  async recentLog(limit) {
    const r = await this.pool.query('select time_be as time, event, username, ip, detail from audit_log order by id desc limit $1', [limit]);
    return r.rows;
  }
  async addFeedback(entry) {
    const r = await this.pool.query('insert into feedback (data) values ($1) returning id', [entry]);
    return r.rows[0].id;
  }
  async listFeedback(limit) {
    const r = await this.pool.query('select id, data from feedback order by id desc limit $1', [limit]);
    return r.rows.map(({ id, data }) => ({ id, ...data }));
  }
  async deleteFeedback(id) {
    await this.pool.query('delete from feedback where id = $1', [id]);
  }
  /** The addresses go after `days`; the rest stays until the admin deletes it. */
  async pruneFeedbackIps(days) {
    const r = await this.pool.query("update feedback set data = data - 'ip' where at < now() - make_interval(days => $1::int) and data ? 'ip'", [days]);
    if (r.rowCount) console.log(JSON.stringify({ event: 'feedback_ips_pruned', n: r.rowCount }));
  }
  async addReport(entry) {
    const r = await this.pool.query('insert into feedback_report (data) values ($1) returning id', [entry]);
    return r.rows[0].id;
  }
  async addReportPicture(id, jpeg) {
    await this.pool.query('insert into feedback_report_picture (report_id, jpeg) values ($1, $2) on conflict (report_id) do nothing', [id, jpeg]);
  }
  async countReportPictures() {
    const r = await this.pool.query('select count(*)::int as n from feedback_report_picture');
    return r.rows[0].n;
  }
  async listReports(limit) {
    const r = await this.pool.query(`select f.id, f.data, (p.report_id is not null) as pic from feedback_report f
      left join feedback_report_picture p on p.report_id = f.id order by f.id desc limit $1`, [limit]);
    return r.rows.map(({ id, data, pic }) => ({ id, ...data, pic }));
  }
  async getReports(ids) {
    const r = await this.pool.query('select id, data from feedback_report where id = any($1::int[]) order by id', [ids]);
    return r.rows.map(({ id, data }) => ({ id, ...data }));
  }
  async openReportIds(limit) {
    const r = await this.pool.query("select id from feedback_report where coalesce(data->>'status', 'new') <> 'done' order by id limit $1", [limit]);
    return r.rows.map((x) => x.id);
  }
  async getReportPicture(id) {
    const r = await this.pool.query('select jpeg from feedback_report_picture where report_id = $1', [id]);
    return r.rows[0]?.jpeg ?? null;
  }
  async setReportStatus(id, status) {
    const r = await this.pool.query("update feedback_report set data = data || jsonb_build_object('status', $2::text) where id = $1", [id, status]);
    return r.rowCount > 0;
  }
  async deleteReport(id) {
    await this.pool.query('delete from feedback_report where id = $1', [id]); // its picture with it (on delete cascade)
  }
  /** The addresses go after `ipDays`, the pictures after `picDays`; the notes stay until the admin deletes them. */
  async pruneReports(ipDays, picDays, noteDays = null) {
    if (noteDays) {
      const c = await this.pool.query('delete from feedback_report where at < now() - make_interval(days => $1::int)', [noteDays]);
      if (c.rowCount) console.log(JSON.stringify({ event: 'reports_pruned', notes: c.rowCount }));
    }
    const a = await this.pool.query("update feedback_report set data = data - 'ip' where at < now() - make_interval(days => $1::int) and data ? 'ip'", [ipDays]);
    const b = await this.pool.query('delete from feedback_report_picture where at < now() - make_interval(days => $1::int)', [picDays]);
    if (a.rowCount || b.rowCount) console.log(JSON.stringify({ event: 'reports_pruned', ips: a.rowCount, pictures: b.rowCount }));
  }
  async addInterest(data, tokenHash) {
    const r = await this.pool.query('insert into interest (data, token_hash) values ($1, $2) returning id', [data, tokenHash]);
    return r.rows[0].id;
  }
  async getInterest(id) {
    const r = await this.pool.query('select id, data, token_hash from interest where id = $1', [id]);
    return r.rows[0] ? { id: r.rows[0].id, data: r.rows[0].data, tokenHash: r.rows[0].token_hash } : null;
  }
  async listInterest() {
    const r = await this.pool.query('select id, data from interest order by id desc');
    return r.rows;
  }
  async updateInterest(id, patch) {
    await this.pool.query('update interest set data = data || $2::jsonb where id = $1', [id, JSON.stringify(patch)]);
  }
  async deleteInterest(id) {
    await this.pool.query('delete from interest where id = $1', [id]);
  }
  /** A day's counts in one statement, so a failed write adds nothing and can be tried again whole. */
  async addDaily(day, counts) {
    const keys = Object.keys(counts);
    if (!keys.length) return;
    await this.pool.query(
      `insert into daily (day, key, value) select $1::text, k, v from unnest($2::text[], $3::bigint[]) as t(k, v)
       on conflict (day, key) do update set value = daily.value + excluded.value`,
      [day, keys, keys.map((k) => counts[k])]);
  }
  async maxDaily(day, key, n) {
    await this.pool.query('insert into daily (day, key, value) values ($1, $2, $3) on conflict (day, key) do update set value = greatest(daily.value, excluded.value)', [day, key, n]);
  }
  async listDaily(from, to = '9999-12-31') {
    const r = await this.pool.query('select day, key, value from daily where day >= $1 and day <= $2', [from, to]);
    return r.rows;
  }
  /** A sealed day's numbers set in one statement (server/stats.mjs seal): set, not added, so sealing twice changes nothing. */
  async setDaily(day, counts) {
    const keys = Object.keys(counts);
    if (!keys.length) return;
    await this.pool.query(
      `insert into daily (day, key, value) select $1::text, k, v from unnest($2::text[], $3::bigint[]) as t(k, v)
       on conflict (day, key) do update set value = excluded.value`,
      [day, keys, keys.map((k) => counts[k])]);
  }
  /**
   * Per bucket ('day', 'week' from Monday, 'month', or '' for the whole range) and key: the sum and the most of days
   * `from` to `to`, added up in the database, so five years cost one short answer. `by` is one of four fixed words.
   */
  async sumDaily(from, to, by, keys) {
    const bucket = { day: 'day', week: "to_char(date_trunc('week', day::date), 'YYYY-MM-DD')", month: "left(day, 7) || '-01'", '': "''" }[by];
    if (bucket === undefined) throw new Error('bad bucket');
    const r = await this.pool.query(
      `select ${bucket} as b, key, sum(value)::bigint as sum, max(value)::bigint as max from daily
       where day >= $1 and day <= $2 and ($3::text[] is null or key = any($3::text[])) group by 1, 2`,
      [from, to, keys ?? null]);
    return r.rows.map((x) => ({ b: x.b, key: x.key, sum: Number(x.sum), max: Number(x.max) }));
  }
  /** The first day with any of the counted numbers (not only the keys in `besides`), or null. */
  async firstDaily(besides) {
    const r = await this.pool.query('select min(day) as day from daily where key <> all($1::text[])', [besides]);
    return r.rows[0]?.day ?? null;
  }
  /** The days from `from` to `to` that have `key`. */
  async daysWith(key, from = '0000-00-00', to = '9999-12-31') {
    const r = await this.pool.query('select day from daily where key = $1 and day >= $2 and day <= $3', [key, from, to]);
    return r.rows.map((x) => x.day);
  }
  /** A day's sketches of different names (server/sketch.mjs), by kind, in one statement: set, not added. */
  async setSketches(day, sketches) {
    const kinds = Object.keys(sketches);
    if (!kinds.length) return;
    await this.pool.query(
      `insert into daily_sketch (day, kind, data) select $1::text, k, v from unnest($2::text[], $3::text[]) as t(k, v)
       on conflict (day, kind) do update set data = excluded.data`,
      [day, kinds, kinds.map((k) => sketches[k])]);
  }
  async listSketches(from, to) {
    const r = await this.pool.query('select day, kind, data from daily_sketch where day >= $1 and day <= $2', [from, to]);
    return r.rows;
  }
  /**
   * The day's seed for the visitor codes (server/stats.mjs): the first one stored for the day wins,
   * so servers that overlap during a redeploy share it.
   */
  async visitSeed(day, fresh) {
    await this.pool.query('insert into visit_seed (day, seed) values ($1, $2) on conflict (day) do nothing', [day, fresh]);
    const r = await this.pool.query('select seed from visit_seed where day = $1', [day]);
    return r.rows[0]?.seed ?? fresh; // gone already: a server past midnight deleted the day as it ended
  }
  /** Whether a visitor code is new on `day`: one statement, so two servers never both count it. */
  async seeVisitor(day, hash) {
    const r = await this.pool.query('insert into visit_seen (day, hash) values ($1, $2) on conflict do nothing', [day, hash]);
    return r.rowCount === 1;
  }
  /** The seeds and the codes of days before `day` deleted (never a later day's, whatever a server's clock says). */
  async forgetVisits(day) {
    await this.pool.query('delete from visit_seed where day < $1', [day]);
    await this.pool.query('delete from visit_seen where day < $1', [day]);
  }
  /** Who played per day: the names in the login log (joined together, started alone, the admin's logins) with their first time that day. */
  async logNames(from) {
    const r = await this.pool.query(
      `select left(time_be, 10) as day, event, username, min(time_be) as first from audit_log
       where left(time_be, 10) >= $1 and event = any($2::text[]) and username is not null and username <> ''
       group by 1, 2, 3`,
      [from, NAMED]);
    return r.rows;
  }
  /** Login log entries per day (its Belgian time's date) and event since `from` (YYYY-MM-DD). */
  async logCounts(from) {
    const r = await this.pool.query('select left(time_be, 10) as day, event, count(*)::int as n from audit_log where left(time_be, 10) >= $1 group by 1, 2', [from]);
    return r.rows;
  }
  /** A sign-up removed in one statement, with what it held at that moment (null if it was gone already). */
  async takeInterest(id) {
    const r = await this.pool.query('delete from interest where id = $1 returning data', [id]);
    return r.rows[0]?.data ?? null;
  }
  /** One more plan on a sign-up, in one statement: only if it still exists and has fewer than `max`. */
  async appendInterestFile(id, file, max) {
    const r = await this.pool.query(
      `update interest set data = jsonb_set(data, '{files}', coalesce(data->'files', '[]'::jsonb) || $2::jsonb)
       where id = $1 and jsonb_array_length(coalesce(data->'files', '[]'::jsonb)) < $3 returning id`,
      [id, JSON.stringify([file]), max]);
    return r.rowCount > 0;
  }
  async countInterest() {
    const r = await this.pool.query('select count(*)::int as n from interest');
    return r.rows[0].n;
  }
  async interestBytes() {
    const r = await this.pool.query("select coalesce(sum((f->>'size')::bigint), 0)::bigint as n from interest, jsonb_array_elements(data->'files') f");
    return Number(r.rows[0].n);
  }
  async addGamenight(data, tokenHash) {
    const r = await this.pool.query('insert into gamenight (data, token_hash) values ($1, $2) returning id', [data, tokenHash]);
    return r.rows[0].id;
  }
  async getGamenight(id) {
    const r = await this.pool.query('select id, data, token_hash from gamenight where id = $1', [id]);
    return r.rows[0] ? { id: r.rows[0].id, data: r.rows[0].data, tokenHash: r.rows[0].token_hash } : null;
  }
  async listGamenight() {
    const r = await this.pool.query('select id, data from gamenight order by id desc');
    return r.rows;
  }
  /** Fields of one sign-up's data changed (its status, a reply, the hashes of its mailed links). */
  async updateGamenight(id, patch) {
    await this.pool.query('update gamenight set data = data || $2::jsonb where id = $1', [id, JSON.stringify(patch)]);
  }
  async deleteGamenight(id) {
    await this.pool.query('delete from gamenight where id = $1', [id]);
  }
  /** Every sign-up gone (after the night): how many there were. */
  async clearGamenight() {
    const r = await this.pool.query('delete from gamenight');
    return r.rowCount;
  }
  /** Entries older than `days` out, and all but the newest `rows` (a flood of failed logins can't fill the database). */
  async pruneLog(days, rows) {
    const old = await this.pool.query('delete from audit_log where at < now() - make_interval(days => $1::int)', [days]);
    const over = await this.pool.query('delete from audit_log where id <= (select max(id) from audit_log) - $1::bigint', [rows]);
    if (old.rowCount || over.rowCount) console.log(JSON.stringify({ event: 'log_pruned', old: old.rowCount, over: over.rowCount }));
  }
}

export async function openStore() {
  const store = process.env.DATABASE_URL
    ? new PgStore(process.env.DATABASE_URL)
    : new FileStore(resolve(import.meta.dirname, '..', '.data', 'store.json'));
  await store.init();
  return store;
}
