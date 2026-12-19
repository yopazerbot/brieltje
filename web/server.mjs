// Production web server for Railway: serves the built app (dist/), the login, accounts
// and user-management API, and the multiplayer WebSocket (/ws, the open world and the Zombies rooms).
// Solo play needs no login; playing together needs a name (a guest) or an account
// (server/accounts.mjs). Search engines are asked not to index anything.
//
// Variables (Railway):
//   ADMIN_PASSWORD     admin password (username "admin", or ADMIN_USERNAME)
//   PRIVATE_DATA_KEY   32 random bytes, base64 (44 characters) or hex (64): opens the sealed private data
//                      (server/privateData.mjs). Without it nothing opens.
//   DATABASE_URL       Postgres for accounts, sessions and the login log (local: JSON file)
//   TRUST_CLOUDFLARE   1 when the domain runs through Cloudflare: then only requests
//                      that came through Cloudflare are answered (see viaCloudflare)
//   STATS_SECRET       at least 32 random bytes, base64url: locks the day's visitor seed in the
//                      store (server/stats.mjs). Without it visitors are counted in memory only,
//                      and a restart can count one again.
//   METRICS_PORT       only for a LAN night's monitoring (lan/compose.yaml, profile monitor): the server's own numbers
//                      for Prometheus on a listener of its own (server/metrics.mjs). Unset (as on Railway): none.
//   METRICS_HOST       the address that listener binds (default 127.0.0.1)
//   WEBAUTHN_ORIGIN    the site the admin's passkeys are bound to (server/adminPasskeys.mjs). Unset: https://brieltje.be
//                      on Railway, http://localhost in development.

import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, resolve, sep } from 'node:path';
import { openStore } from './server/store.mjs';
// First among the game's modules: the private data (server/privateData.mjs) is open before they load.
import { privateData } from './server/privateData.mjs';
import { Auth, beTime, bucketOf, CLOUDFLARE_ONLY, clientIp, formBucketOf, NAME_RE, RESERVED, seatOf, SESSION_MS, viaCloudflare } from './server/auth.mjs';
import { ACCOUNT_MS, Accounts } from './server/accounts.mjs';
import { Rooms } from './server/rooms.mjs';
import { Pairing } from './server/pairing.mjs';
import { ARENAS } from './shared/arenas.mjs';
import { Feedback } from './server/feedback.mjs';
import { Game, warmZombieGrounds } from './server/game.mjs';
import { Boards } from './server/boards.mjs';
import { readGoals } from './server/goals.mjs';
import { bestKey } from './shared/goals.mjs';
import { Homes } from './server/homes.mjs';
import { packFor } from './server/insides.mjs';
import { HOMES } from './shared/homes.mjs';
import { GameNight } from './server/gamenight.mjs';
import { Mailer } from './server/mailer.mjs';
import { Interest } from './server/interest.mjs';
import { Stats } from './server/stats.mjs';
import { monitor } from './server/monitor.mjs';
import { metrics, startMetrics } from './server/metrics.mjs';
import { links } from './server/linkQuality.mjs';
import { decodePath, namesFile } from './server/paths.mjs';
import { fault, setWedged } from './server/guard.mjs';
import { EveningKeeper } from './server/hostKeep.mjs';
import { sendFile } from './server/sendFile.mjs';
import { ttlCache } from './server/ttlCache.mjs';

// The last net (server/guard.mjs): an error nothing else caught is logged (one JSON line, rate-limited) and counted on the
// host's server panel, and the server goes on. On a game night a dropped evening is worse than a server that carries on
// after one mistake; every timer and socket event is guarded where it starts, so this should never be reached. Before the
// server listens (a port in use, a store that won't open) it still stops, so the platform starts it again.
let listening = false;
const lastNet = (what) => (e) => {
  fault(what, e);
  if (!listening) process.exit(1);
};
process.on('uncaughtException', lastNet('uncaught'));
process.on('unhandledRejection', lastNet('unhandledRejection'));

const DIST = resolve(import.meta.dirname, 'dist');
const PORT = Number(process.env.PORT) || 8080;
const SECURE = process.env.NODE_ENV === 'production' || !!process.env.RAILWAY_ENVIRONMENT;
/** The site's own address, for the links in mails: SITE_URL when it is a bare origin, else brieltje.be (never a request's Host). */
const SITE = /^https?:\/\/[\w.:-]+$/.test(process.env.SITE_URL || '') ? process.env.SITE_URL : 'https://brieltje.be';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.txt': 'text/plain; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ktx2': 'image/ktx2',
  '.wasm': 'application/wasm',
  '.hdr': 'application/octet-stream',
  '.glb': 'model/gltf-binary',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

// script-src 'wasm-unsafe-eval': the texture transcoder (public/basis/, world/textureFiles.ts) is
// WebAssembly, and compiling it needs this. It allows WebAssembly compilation only, not eval() or
// new Function(); the module is our own same-origin file (connect-src 'self'), so no other source opens.
const HEADERS = {
  'X-Robots-Tag': 'noindex, nofollow, noarchive, nosnippet, noimageindex',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Strict-Transport-Security': 'max-age=31536000',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; " +
    "connect-src 'self' data: blob:; worker-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
};

const ROBOTS = 'User-agent: *\nDisallow: /\n';

/**
 * The game's own page may be framed by this site's pages only: the split screen (/splitscreen) shows
 * up to four copies of it. Every other page stays unframeable. Clickjacking needs a page of another
 * site around ours, and 'self' (with X-Frame-Options SAMEORIGIN for older browsers) keeps those out;
 * no page on this origin holds anything a visitor uploaded (uploads are only ever sent as downloads).
 */
const GAME_PAGE = resolve(DIST, 'index.html');
const FRAMEABLE = {
  ...HEADERS,
  'X-Frame-Options': 'SAMEORIGIN',
  'Content-Security-Policy': HEADERS['Content-Security-Policy'].replace("frame-ancestors 'none'", "frame-ancestors 'self'"),
  // The microphone for this page itself only (Yoshi, 17 Dec 2026): a spoken report (src/ui/report.ts) goes through the
  // browser's own speech recognition, which needs it, and the browser asks the player first. No frame inside it gets
  // it (no allow attribute anywhere), the split screen's page keeps microphone=() for its copies, and every other
  // page keeps it off. No sound reaches this server.
  'Permissions-Policy': HEADERS['Permissions-Policy'].replace('microphone=()', 'microphone=(self)'),
};

const store = await openStore();
// The admin's runs and totals are on the board too (Yoshi, 8 Nov 2026: "show yoshi (admin) scores"), though not an account:
// under each of its reserved names, which only the admin password logs in under (server/auth.mjs RESERVED).
store.boardNames = [...RESERVED];
await store.zombieBestForAccountsOnly(); // a run saved as its account was deleted (no foreign key any more) goes
// The boards of the routes, the gnomes and the party games (server/goals.mjs): rows of a name that is no account any more go
// (never by route or gnome: a route that didn't load or a layout rolled back keeps its rows).
const GOALS = readGoals();
const goalRoutes = GOALS.routes.map((r) => ({ id: r.id, key: bestKey(r) }));
await store.boardsForAccountsOnly();
const auth = new Auth(store, SECURE);
await auth.loadSessions();
const game = new Game(auth);
await game.loadFurniture();
await game.loadRules();
// The host's evening (server/host.mjs) over a restart: taken back when kept less than 8 hours ago (server/hostKeep.mjs).
game.host.keeper = new EveningKeeper(game.host, store);
await game.host.keeper.load();
// The open world and the Zombies rooms (server/rooms.mjs); the players' accounts (server/accounts.mjs).
const rooms = new Rooms(game, (room) => new Game(auth, undefined, room));
// Who is connected, for the server's own figures on the host's screen (server/monitor.mjs): counts and pings only.
monitor.people = () => {
  const games = rooms.games();
  return {
    players: games.reduce((n, g) => n + g.players.size, 0), watchers: game.watchers.size, rooms: games.length - 1,
    pings: games.flatMap((g) => [...g.players.values()].map((p) => (typeof p.rttAvg === 'number' ? Math.round(p.rttAvg) : null))),
  };
};
// The server's own numbers for Prometheus, on a listener of its own, only when METRICS_PORT is set (server/metrics.mjs).
metrics.attach({ rooms, links });
startMetrics();
const accounts = new Accounts(auth, (name, exceptKey) => rooms.online(name, exceptKey));
rooms.guestRuns = accounts.guestRuns; // a guest's last good Zombies run, kept a while for an account made from that session (server/keepRun.mjs)
await accounts.init();
rooms.onJoined = (name, session) => session?.role === 'player' && accounts.seen(name);
// Logging in on a console with the phone (server/pairing.mjs).
const pairing = new Pairing(auth, accounts);
/** This site's own address, for the link in a pairing's QR code: the host the console asked (it only affects that console's own code). */
const originOf = (req) => {
  const host = String(req.headers.host || '');
  return /^[a-z0-9.-]+(:\d{1,5})?$/i.test(host) ? `${SECURE ? 'https' : 'http'}://${host.toLowerCase()}` : 'https://brieltje.be';
};
// The board of best Zombies runs (accounts only): public, kept a little while per place.
const boards = new Map(); // place ('' for all) -> { at, rows }
rooms.onScore = () => (boards.clear(), goalBoards.clear(), leaderboard.clear());
// The leaderboard (players logged in only): the same rows for everyone, kept 15 s like the boards above.
const leaderboard = ttlCache(15_000, () => store.leaderboard());
async function board(place) {
  const cached = boards.get(place);
  if (cached && Date.now() - cached.at < 15_000) return cached.rows;
  const rows = (await store.zombieBoard(place || null, 20)).map((r) => ({
    username: r.username, place: r.place, wave: r.wave, kills: r.kills, team: r.team, at: new Date(r.at).toISOString().slice(0, 10),
  }));
  boards.set(place, { at: Date.now(), rows });
  return rows;
}
// The boards of the timed routes, the gnomes and the party games (server/boards.mjs): public, your own lines, the admin's removal.
const goalBoards = new Boards(store, {
  routes: goalRoutes, gnomeTotal: GOALS.gnomes.length, json: (...a) => json(...a), readJson: (req) => body(req),
  known: async (name) => RESERVED.has(name) || !!(await store.getAccount(name)), log: (event, req, extra) => auth.log(event, req, extra),
  reserved: [...RESERVED], forget: (name, board, route) => game.goals?.forget(name, board, route),
});

// The forms count a sender per IPv6 /56 (formBucketOf): one household can't fill their caps for everyone.
const formKey = (req) => formBucketOf(clientIp(req));
const interest = new Interest(store, { json: (...a) => json(...a), clientKey: formKey });
// STATS_SECRET locks the day's visitor seed in the store (server/stats.mjs): a Railway variable of its own, never in the database.
const stats = new Stats(store, { json: (...a) => json(...a), clientKey: (req) => bucketOf(clientIp(req)), game: rooms, readJson: (req) => body(req), isAdmin: (req) => auth.panelAdmin(req), log: (event, req, extra) => auth.log(event, req, extra), secret: process.env.STATS_SECRET });
const feedback = new Feedback(store, { json: (...a) => json(...a), raw: (...a) => send(...a), readJson: (req, max) => body(req, max), clientKey: formKey, clientIp, session: (req) => auth.session(req), time: beTime });
// The game night's mails go through Resend (server/mailer.mjs): RESEND_API_KEY, a Railway variable; without it nothing is sent.
// SITE_URL: the address the mails' links start with.
// The account mails (server/accounts.mjs, server/accountMail.mjs): the same provider, a sender of their own
// (MAIL_FROM_ACCOUNT, on the domain verified in Resend), and the site's own address for their links.
accounts.mailer = new Mailer({ ...process.env, MAIL_FROM: process.env.MAIL_FROM_ACCOUNT || 'Brieltje <account@brieltje.be>' });
accounts.site = SITE;
const gamenight = new GameNight(store, { json: (...a) => json(...a), raw: (...a) => send(...a), readJson: (req) => body(req), clientKey: formKey, mailer: new Mailer(), notify: process.env.MAIL_NOTIFY || process.env.MAIL_REPLY_TO || 'yoshi@brieltje.be', site: SITE });
// The three homes with an access code (server/homes.mjs): who typed a home's code, and the admin's list of them.
// Senders counted per IPv6 /56 (as the forms), so one attacker's many addresses count as few; accounts wait apart.
const homes = new Homes(store, { list: HOMES, json: (...a) => json(...a), readJson: (req) => body(req), clientKey: (req) => formBucketOf(clientIp(req)), account: (req) => ['player', 'admin'].includes(auth.session(req)?.role), pack: packFor,
  // An account's lasting access (Yoshi, 8 Nov 2026): whose a session is comes from the sessions held here, never from the page.
  who: (key) => { const s = auth.sessions.get(key); return s && s.expires >= Date.now() ? s : null; },
  keysOf: (name) => [...auth.sessions].filter(([, s]) => s.username === name && s.role === 'player' && s.expires >= Date.now()).map(([k]) => k) });
await homes.load(); // before the first player joins: their welcome says which homes their account opens
accounts.onGone = (name) => (homes.dropAccount(name), rooms.scored()); // a deleted account's access goes with it, and its rows from the boards' caches
game.homes = homes;
homes.onGrant = (key, id) => rooms.homeGranted(key, id); // the state of the inside to the page that just got the right, wherever it plays
// The admin page's live view hears of new log lines, changed sign-ups, feedback and the game night.
auth.onLog = (entry) => stats.logged(entry);
interest.onChange = () => stats.signupsChanged();
feedback.onChange = () => stats.feedbackChanged();
gamenight.onChange = () => stats.gamenightChanged();
// A redeploy stops the server: no new connections, then the counting that waits for the store and the day's totals written,
// and the host's evening as it is now (server/hostKeep.mjs), waited for at most 2 s: on the database that write takes a
// round trip, and the process used to end before it was done. Once only (a SIGTERM during a stuck stop changes nothing).
let stopping = false;
function stop(code) {
  if (stopping) return;
  stopping = true;
  server.close();
  setTimeout(() => process.exit(code), 5000).unref(); // a store that never answers holds nothing up
  const evening = game.host.keeper?.flush(2000) ?? Promise.resolve();
  const day = stats.close().catch((e) => console.error('stats flush failed', String(e)));
  Promise.allSettled([evening, day]).finally(() => process.exit(code));
}
process.once('SIGTERM', () => stop(0));
// A game's tick that can't be sent to anyone for 10 s (server/guard.mjs wedged): every page froze while its pings still
// came, so none reconnected. Ended with an error, so the platform starts it again (lan/compose.yaml restart: on-failure,
// Railway's restart on failure); the pages connect again by themselves, to the evening as it was.
// Not within 5 minutes of a start (guard.mjs EXIT_AFTER_S): Railway gives up after 10 restarts, then the site stays down.
setWedged(() => stop(1));

function send(res, status, body, headers = {}) {
  res.writeHead(status, { ...HEADERS, 'Content-Type': 'text/plain; charset=utf-8', ...headers });
  res.end(body);
}

/**
 * API answers are never compressed, by us or by Cloudflare (no-transform): they hold account
 * data next to what visitors typed, the mix that compression side channels (BREACH) need.
 * Only static files are compressed (see serveFile).
 */
function json(res, status, data, headers = {}) {
  send(res, status, JSON.stringify(data), { 'Content-Type': 'application/json', 'Cache-Control': 'no-store, no-transform', ...headers });
}

/**
 * Read a small JSON body. Only same-origin JSON requests are accepted (no cross-site form posts). `max`: 4 KB, unless
 * a caller asks more (a report from the game with its picture, server/feedback.mjs: 1 MB, on that path only).
 */
async function body(req, max = 4096) {
  const origin = String(req.headers.origin || '');
  let host = '';
  try {
    host = new URL(origin).host;
  } catch {
    // missing Origin
  }
  if (host !== req.headers.host) throw Object.assign(new Error('Bad origin'), { status: 403 });
  if (!String(req.headers['content-type'] || '').startsWith('application/json')) throw Object.assign(new Error('JSON only'), { status: 415 });
  let size = 0;
  const chunks = [];
  for await (const c of req) {
    size += c.length;
    if (size > max) throw Object.assign(new Error('Too large'), { status: 413 });
    chunks.push(c);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
  } catch {
    throw Object.assign(new Error('Bad JSON'), { status: 400 });
  }
}

/**
 * A refusal: its English text, and its code (and parameters) for a page in another language
 * (src/i18n.ts). The parameters are only ever names the server checked itself, never request text.
 */
const refuse = (res, r) => json(res, r.status, { error: r.error, code: r.code, args: r.args });

/**
 * Why a guest may not join together now, or null when they may (Yoshi, 18 Dec 2026): guests play alone, and playing
 * together needs an account. Two exceptions, both decided here and never by what a page claims: a hosted game night
 * (the host page's programme or a game from it in the last hours: host.calm), and split screen's seats while this
 * browser's own page is logged in to an account (auth.ownerAccount), the friends on that computer's couch. A seat's
 * header alone is no way in: anyone can send it, an account's cookie they can't. BRIEL_GUESTS_TOGETHER=1, for a
 * throwaway test server only (the dev tools join as guests), lets every guest in, as before.
 */
const GUESTS_ANYWAY = process.env.BRIEL_GUESTS_TOGETHER === '1' && !SECURE; // never on the live site
function guestsWhy(req, seat) {
  if (GUESTS_ANYWAY || game.host?.calm()) return null;
  if (seat > 0) return auth.ownerAccount(req) ? null : { error: 'Log in with an account on this computer first. Your friends then join as guests.', code: 'splitAccount', status: 403 };
  return { error: 'Playing together needs an account. Make one for free, or log in.', code: 'guestsOff', status: 403 };
}

async function api(req, res, url) {
  const path = url.pathname;
  const method = req.method;
  // Split screen (/splitscreen): the seat a call speaks for, from its X-Briel-Seat header (server/auth.mjs
  // seatOf). One that isn't 1 to 4 is refused outright rather than read as no seat.
  const seat = seatOf(req);
  if (seat < 0) return json(res, 400, { error: 'Bad seat' });
  // A call of the panel (brieltje.be/admin): its session's idle limit starts again (server/auth.mjs touchPanel). Only
  // these paths: the game, the forms and the beacon in the same browser never keep the panel's session alive.
  if (path.startsWith('/api/admin/')) auth.touchPanel(req);
  // The public key that private files are sealed with (server/privateCrypto.mjs). Public by design: it only
  // lets anyone seal, never open, and the private key is a random secret, so it is no password oracle.
  // Without PRIVATE_DATA_KEY there is no key and nothing to answer.
  if (path === '/api/private/key' && method === 'GET') {
    const k = privateData.publicKey();
    if (!k) return json(res, 404, { error: 'Not found' });
    return json(res, 200, k, { 'Cache-Control': 'public, max-age=300' });
  }
  // The admin's view of the private data: names and counts, never contents.
  if (path === '/api/admin/private' && method === 'GET') {
    if (!auth.panelAdmin(req)) return json(res, 403, { error: 'Admin only' });
    return json(res, 200, privateData.status());
  }
  // The interest page: its public calls, and the admin's list of sign-ups (server/interest.mjs).
  if ((path.startsWith('/api/interest') || path === '/api/address' || path.startsWith('/api/admin/interest'))
    && await interest.handle(req, res, url, auth.panelAdmin(req))) return;
  // Players' stars and comments and their reports from the game (server/feedback.mjs), and the admin's lists of them.
  if ((path === '/api/feedback' || path === '/api/feedback/report' || path === '/api/feedback/fault' || path.startsWith('/api/admin/feedback'))
    && await feedback.handle(req, res, url, auth.panelAdmin(req))) return;
  // The private homes: the code at a door, and the admin's list of them (server/homes.mjs).
  if ((path === '/api/home/unlock' || /^\/api\/home\/[a-z][a-z0-9_]{1,20}\/inside$/.test(path) || path.startsWith('/api/admin/homes'))
    && await homes.handle(req, res, url, path.startsWith('/api/admin/') ? auth.panelAdmin(req) : auth.session(req)?.role === 'admin', auth.session(req)?.key)) return; // the game's doors for any admin session, the list for the panel's
  // The game night page: its details, sign-ups and own links (server/gamenight.mjs), and the admin's list.
  if ((path === '/api/gamenight' || path.startsWith('/api/gamenight/') || path.startsWith('/api/admin/gamenight'))
    && await gamenight.handle(req, res, url, auth.panelAdmin(req))) return;
  // How much the game is played (server/stats.mjs): the page's beacon, and the admin's numbers and log.
  if ((path === '/api/stats/beacon' || path === '/api/admin/stats' || path === '/api/admin/audit' || path === '/api/admin/live')
    && await stats.handle(req, res, url, auth.panelAdmin(req))) return;
  // The boards of the routes, the gnomes and the party games (server/boards.mjs): public, the session's own lines, the panel's removal.
  if ((path === '/api/boards' || path === '/api/boards/mine' || path === '/api/admin/boards')
    && await goalBoards.handle(req, res, url, path === '/api/admin/boards' ? auth.panelSession(req) : null, auth.session(req))) return;

  if (path === '/api/login' && method === 'POST') {
    const b = await body(req);
    const r = await auth.login(req, b.username, b.password, typeof b.code === 'string' ? b.code.slice(0, 20) : '');
    if (r.error) return refuse(res, r);
    // The panel's session in its own cookie; the game's admin session (12 hours) in the game's.
    return json(res, 200, { username: r.username, role: r.role }, { 'Set-Cookie': [auth.panelCookie(r.panel.token), auth.cookie(r.token, r.ms / 1000, seat), auth.deviceCookie(r.device)] });
  }
  // Logging in to the panel with a passkey (server/adminPasskeys.mjs), before there is a session: a challenge, kept for
  // 2 minutes under a random id in its own HttpOnly cookie, then the device's signature over it. Same-origin JSON only
  // (body), so no other site can start or finish one; the sessions are the password login's.
  if (path === '/api/admin/passkey/options' && method === 'POST') {
    await body(req);
    const r = await auth.passkeys.loginOptions(req);
    if (r.error) return refuse(res, r);
    return json(res, 200, r.options, { 'Set-Cookie': auth.passkeys.cookie(r.id) });
  }
  if (path === '/api/admin/passkey/login' && method === 'POST') {
    const b = await body(req);
    const r = await auth.passkeys.login(req, auth.passkeys.cookieOf(req), b.response);
    const clear = auth.passkeys.cookie('', 0); // used or not, the challenge is gone
    if (r.error) return json(res, r.status, { error: r.error, code: r.code, args: r.args }, { 'Set-Cookie': clear });
    return json(res, 200, { username: r.username, role: r.role }, { 'Set-Cookie': [clear, auth.panelCookie(r.panel.token), auth.cookie(r.token, r.ms / 1000, seat), auth.deviceCookie(r.device)] });
  }
  // The panel's own calls (brieltje.be/admin), from its own session (server/auth.mjs panelSession), never the game's
  // cookie alone (that only while two-step login is off, as before).
  if (path.startsWith('/api/admin/')) return panelApi(req, res, path, method, seat);
  if (path === '/api/join' && method === 'POST') {
    const b = await body(req);
    // Playing together (with its chat) is for 13 and over: the page asks, and only sends this once ticked.
    if (b.age !== true) return refuse(res, { error: 'Confirm that you are 13 or older to play together.', code: 'age', status: 400 });
    // Guests play alone (Yoshi, 18 Dec 2026: "I want guests to always play alone. Playing together requires signup"),
    // except at a hosted game night, and on split screen next to an account logged in on that computer (guestsWhy).
    const why = guestsWhy(req, seat);
    if (why) return refuse(res, why);
    const r = await auth.join(req, b.name, (name) => rooms.online(name), true, () => game.fullWhy());
    // A new guest cookie goes with the answer, a refusal too: a kick keeps that browser out by it.
    const guest = r.guest ? [auth.guestCookie(r.guest)] : [];
    if (r.error) return json(res, r.status, { error: r.error, code: r.code, args: r.args }, guest.length ? { 'Set-Cookie': guest } : {});
    // A seat's join sets that seat's session cookie, never the normal one (server/auth.mjs seatOf).
    return json(res, 200, { username: r.username, role: r.role }, { 'Set-Cookie': [auth.cookie(r.token, undefined, seat), ...guest] });
  }
  // Player accounts (server/accounts.mjs): signing up and logging in. The session cookie as for any login,
  // for 30 days, and the account's device cookie (its own browser isn't locked out by others' guesses).
  if ((path === '/api/account/register' || path === '/api/account/login') && method === 'POST') {
    const b = await body(req);
    // One login for everyone (Yoshi, 7 Nov 2026: "just let the admin login with admin credentials like anyone
    // else"): a name that is no player's account is the admin's login, with the admin password and, when it is
    // on, the two-step code; its limits are the admin's own (server/auth.mjs login). A wrong password answers
    // as any wrong login does.
    const name = String(b.username ?? '').trim().toLowerCase();
    if (path.endsWith('login') && NAME_RE.test(name) && !(await store.getAccount(name))) {
      const r = await auth.login(req, name, b.password, '', false); // the game: no two-step code (the panel asks it)
      if (r.code === 'wrongPassword') return refuse(res, { error: 'Wrong name or password.', code: 'wrongLogin', status: 401 });
      if (r.error) return refuse(res, r);
      return json(res, 200, { username: r.username, role: r.role }, { 'Set-Cookie': [auth.cookie(r.token, undefined, seat), auth.deviceCookie(r.device)] });
    }
    // A sign-up names the session it came with: a guest's own run and name go only to an account made from it.
    const r = path.endsWith('register') ? await accounts.register(req, b, auth.session(req)) : await accounts.login(req, b);
    if (r.error) return refuse(res, r);
    if (r.kept) rooms.scored(); // the board's cache goes
    return json(res, 200, { username: r.username, role: r.role, ...(r.kept ? { kept: r.kept } : {}) }, { 'Set-Cookie': [auth.cookie(r.token, r.brief ? null : ACCOUNT_MS / 1000, seat), auth.accountDeviceCookie(r.device)] });
  }
  // Mail links (server/accounts.mjs): asking for one for a new password, whose a link is, the new password through it
  // (this browser is then logged in, as a login is), and confirming the address. No session needed: the link is the key.
  if (path === '/api/account/forgot' && method === 'POST') {
    const r = accounts.forgot(req, await body(req));
    return r.error ? refuse(res, r) : json(res, 200, r);
  }
  if (path === '/api/account/reset/check' && method === 'POST') {
    const r = await accounts.resetCheck(req, await body(req));
    return r.error ? refuse(res, r) : json(res, 200, r);
  }
  if (path === '/api/account/reset' && method === 'POST') {
    const r = await accounts.resetPassword(req, await body(req));
    if (r.error) return refuse(res, r);
    if (!r.token) return json(res, 200, { ok: true, username: r.username, role: r.role, login: false });
    return json(res, 200, { ok: true, username: r.username, role: r.role, login: true }, { 'Set-Cookie': [auth.cookie(r.token, ACCOUNT_MS / 1000, seat), auth.accountDeviceCookie(r.device)] });
  }
  if (path === '/api/account/confirm' && method === 'POST') {
    const r = await accounts.confirmEmail(req, await body(req));
    return r.error ? refuse(res, r) : json(res, 200, r);
  }
  // Logging in on a console with the phone (server/pairing.mjs): the console starts a pairing and asks how it
  // goes with its secret; the phone, logged in to its account, says yes (below, with a session).
  if (path === '/api/pair/start' && method === 'POST') {
    await body(req);
    const r = pairing.start(req, originOf(req));
    return r.error ? refuse(res, r) : json(res, 200, r);
  }
  if (path === '/api/pair/poll' && method === 'POST') {
    const b = await body(req);
    const r = await pairing.poll(req, b.token);
    if (r.state !== 'done') return json(res, 200, { state: r.state });
    return json(res, 200, { state: 'done', username: r.username, role: r.role }, { 'Set-Cookie': auth.cookie(r.token, Math.ceil((r.role === 'admin' ? r.ms ?? SESSION_MS : ACCOUNT_MS) / 1000), seat) });
  }
  // Whether a guest may play together now (a hosted game night: guestsWhy): the start screen says so before a guest
  // chooses Together, instead of a refusal after it. The refusal of a guest's join tells the same, so nothing new is
  // disclosed. json() sends it uncached: an evening starts and ends.
  if (path === '/api/guests' && method === 'GET') return json(res, 200, { together: GUESTS_ANYWAY || !!game.host?.calm() });
  // The board of best Zombies runs (accounts only): public, like the names in the game. `place`: one of
  // the places, or none for each account's best anywhere.
  if (path === '/api/scores' && method === 'GET') {
    const place = url.searchParams.get('place') ?? '';
    if (place && !ARENAS.some((a) => a.id === place)) return json(res, 400, { error: 'No such place', code: 'roomPlace' });
    return json(res, 200, { rows: await board(place) });
  }
  // The host page and the hall screen (/admin/host, /admin/watch) ask /api/host: the game's admin session, or the panel's
  // (its own login, with the two-step code). The game's lasts 12 hours and is replaced when the admin plays on the same
  // browser, so the hall screen said "log in first" while the panel was logged in. The panel's is the stronger login.
  const played = auth.session(req);
  const s = path === '/api/host' && played?.role !== 'admin' ? auth.panelSession(req) ?? played : played;
  if (path === '/api/me' && method === 'GET') {
    return s ? json(res, 200, { username: s.username, role: s.role, online: rooms.count(), max: game.rules.maxPlayers }) : json(res, 401, { error: 'Not logged in', code: 'notLoggedIn' });
  }
  if (path === '/api/logout' && method === 'POST') {
    await body(req);
    if (s) {
      accounts.guestRuns.drop(s.key); // a guest's waiting run goes with the session
      await auth.logout(s.key);
    }
    return json(res, 200, { ok: true }, { 'Set-Cookie': auth.cookie('', 0, seat) });
  }
  if (!s) return json(res, 401, { error: 'Not logged in', code: 'notLoggedIn' });
  // Keep this run (server/keepRun.mjs): the run waiting for this guest session, if any. Only the session's own,
  // only what the server recorded; nothing here moves it (a sign-up from this session does).
  if (path === '/api/account/keep-run' && method === 'GET') {
    return json(res, 200, { run: s.role === 'guest' ? accounts.guestRuns.peek(s.key) : null });
  }
  if (path === '/api/leaderboard' && method === 'GET') return json(res, 200, { rows: await leaderboard.get() });
  // A player's own account: what is kept, a new password, deleting it (each asks for the current password).
  if (path === '/api/account' && method === 'GET') {
    const mine = await accounts.mine(s);
    return mine ? json(res, 200, mine) : json(res, 404, { error: 'No account', code: 'noAccount' });
  }
  // The player's look from the character screen (shared/look.mjs code), kept with the account: only a code the
  // server reads as one, behind the session and body()'s same-origin JSON check, at most one a second.
  if (path === '/api/account/look' && method === 'POST') {
    const b = await body(req);
    const r = await accounts.setLook(s, b);
    return r.error ? refuse(res, r) : json(res, 200, r);
  }
  // Every session of this account ends, this one too: a screen logged in by mistake, a lost phone.
  if (path === '/api/account/logout-all' && method === 'POST') {
    await body(req);
    if (s.role !== 'player') return json(res, 403, { error: 'No account', code: 'noAccount' });
    await auth.endSessionsOf(s.username);
    auth.log('account_logout_all', req, { username: s.username });
    return json(res, 200, { ok: true }, { 'Set-Cookie': auth.cookie('', 0, seat) });
  }
  // The address: its link once more, or a new address (with the current password).
  if ((path === '/api/account/confirm-again' || path === '/api/account/email') && method === 'POST') {
    const b = await body(req);
    if (s.role !== 'player') return json(res, 403, { error: 'No account', code: 'noAccount' });
    const r = path.endsWith('email') ? await accounts.changeEmail(req, s, b) : await accounts.confirmAgain(req, s);
    return r.error ? refuse(res, r) : json(res, 200, r);
  }
  if ((path === '/api/account/password' || path === '/api/account/delete') && method === 'POST') {
    const b = await body(req);
    if (s.role !== 'player') return json(res, 403, { error: 'No account', code: 'noAccount' });
    const r = path.endsWith('password') ? await accounts.changePassword(req, s, b) : await accounts.deleteMine(req, s, b);
    if (r.error) return refuse(res, r);
    // A new password: this browser stays logged in with a fresh session; every other one ended.
    if (r.token) return json(res, 200, { ok: true }, { 'Set-Cookie': [auth.cookie(r.token, ACCOUNT_MS / 1000, seat), ...(r.device ? [auth.accountDeviceCookie(r.device)] : [])] });
    return json(res, 200, { ok: true }, { 'Set-Cookie': auth.cookie('', 0, seat) });
  }
  if (path === '/api/pair/approve' && method === 'POST') {
    const b = await body(req);
    const r = pairing.approve(req, s, typeof b.code === 'string' ? b.code : '', typeof b.check === 'string' ? b.check.slice(0, 4) : '');
    return r.error ? refuse(res, r) : json(res, 200, r);
  }
  // Zombies rooms (server/rooms.mjs): the list for anyone playing together; opening one for accounts and the admin.
  if (path === '/api/rooms' && method === 'GET') return json(res, 200, rooms.list(s)); // who opened each: the admin only
  if (path === '/api/rooms' && method === 'POST') {
    const b = await body(req);
    const r = rooms.create(s, typeof b.place === 'string' ? b.place : '');
    if (r.error) return refuse(res, r);
    return json(res, 200, r);
  }
  if (s.role !== 'admin') return json(res, 403, { error: 'Admin only', code: 'adminOnly' });

  // Admin: who is online (in the open world and the rooms), kicking, the login log.
  if (path === '/api/players' && method === 'GET') return json(res, 200, { players: rooms.roster(), max: game.rules.maxPlayers });
  if (path === '/api/kick' && method === 'POST') {
    const b = await body(req);
    if (typeof b.name !== 'string' || b.name === s.username) return json(res, 400, { error: 'Pick another player', code: 'pickAnother' });
    await rooms.kick(b.name, s.username);
    return json(res, 200, { ok: true });
  }
  if (path === '/api/audit' && method === 'GET') return json(res, 200, { log: await store.recentLog(60) });
  // The host's controls for a LAN night (server/host.mjs, web/public/admin/host/): what the host page shows, and one
  // action at a time. Behind the admin's session (above) and body()'s same-origin JSON check (no cross-site posts);
  // every action is checked again there, and at most ten a second.
  // ?addresses=1: each player's network address too (server/host.mjs connectionOf), asked by the host page only.
  // ?links=1: each player's connection quality (server/hostLink.mjs), the host page's too; never the watch page's.
  if (path === '/api/host' && method === 'GET') return json(res, 200, { ...game.host.view({ addresses: url.searchParams.get('addresses') === '1', links: url.searchParams.get('links') === '1' }), server: monitor.view() });
  if (path === '/api/host' && method === 'POST') {
    const r = game.host.act(s.username, await body(req));
    return r.error ? json(res, 400, r) : json(res, 200, r);
  }
  // Lift every lockout on joining (kicks, guest joins, wrong account passwords): the in-game admin tab's button.
  if (path === '/api/lockouts' && method === 'POST') {
    await body(req);
    return json(res, 200, { lifted: auth.liftLockouts(s.username) });
  }
  return json(res, 404, { error: 'Not found', code: 'notFound' });
}

/** This browser's admin sessions: the panel's `s`, and the game's admin session in its cookie, if any. */
const mine = (req, s) => [s.key, ...(auth.session(req)?.role === 'admin' ? [auth.session(req).key] : [])];

/**
 * brieltje.be/admin's own calls (/api/admin/...) that the modules above don't answer: logging out, two-step login,
 * every other admin session, the rooms, the accounts. Each from the panel's session (server/auth.mjs panelSession);
 * the game's admin login doesn't open them while two-step login is on.
 */
async function panelApi(req, res, path, method, seat) {
  // Log out on the panel: its session and this browser's game admin session (server/auth.mjs panelLogout). A player's
  // or a guest's game cookie in the same browser stays.
  if (path === '/api/admin/logout' && method === 'POST') {
    await body(req);
    const gameAdmin = auth.session(req)?.role === 'admin';
    await auth.panelLogout(req);
    return json(res, 200, { ok: true }, { 'Set-Cookie': [auth.panelCookie('', 0), ...(gameAdmin ? [auth.cookie('', 0, seat)] : [])] });
  }
  const s = auth.panelSession(req);
  if (!s) return auth.session(req) ? json(res, 403, { error: 'Log in on brieltje.be/admin', code: 'panelOnly' }) : json(res, 401, { error: 'Not logged in', code: 'notLoggedIn' });
  // Every other admin session ends (a shared or lost device): the panel's and the game's, everywhere but this browser.
  // With two-step login on it asks for a code (or a recovery code), as turning it off does; wrong ones count the same.
  if (path === '/api/admin/sessions' && method === 'GET') {
    return json(res, 200, { others: auth.otherAdminSessions(mine(req, s)), mfa: auth.mfa.on });
  }
  if (path === '/api/admin/sessions' && method === 'POST') {
    const b = await body(req);
    if (b.op !== 'logout-others') return json(res, 400, { error: 'Unknown action', code: 'badOp' });
    if (auth.mfa.on) {
      if (auth.codeLimited(req, s.key)) return refuse(res, { error: 'Too many attempts. Try again in 15 minutes.', code: 'tooMany', status: 429 });
      if (!(await auth.mfa.check(typeof b.code === 'string' ? b.code.slice(0, 20) : ''))) {
        auth.codeWrong(req, s.username, s.key);
        return refuse(res, { error: 'That code is not right. Type the 6 digits the app shows now.', code: 'wrongCode', status: 401 });
      }
    }
    const ended = await auth.endOtherAdminSessions(mine(req, s));
    auth.log('admin_logout_others', req, { username: s.username, detail: `${ended} ended` });
    return json(res, 200, { ok: true, ended });
  }
  // The admin's two-step login (server/adminMfa.mjs): on or off; setting up (a secret as a QR code, then a code
  // to confirm); off or new recovery codes, each with a code. Wrong codes count like wrong admin passwords.
  if (path === '/api/admin/mfa' && method === 'GET') return json(res, 200, auth.mfa.view());
  if (path === '/api/admin/mfa' && method === 'POST') {
    const b = await body(req);
    if (b.op === 'start') {
      const r = auth.mfa.start(s.key, s.username);
      return r.error ? refuse(res, r) : json(res, 200, r);
    }
    if (!['confirm', 'off', 'codes'].includes(b.op)) return json(res, 400, { error: 'Unknown action', code: 'badOp' });
    if (auth.codeLimited(req, s.key)) return refuse(res, { error: 'Too many attempts. Try again in 15 minutes.', code: 'tooMany', status: 429 });
    const code = typeof b.code === 'string' ? b.code.slice(0, 20) : '';
    const r = b.op === 'confirm' ? await auth.mfa.confirm(s.key, code) : await auth.mfa.change(b.op, code, s.username);
    if (r.code === 'wrongCode') auth.codeWrong(req, s.username, s.key);
    return r.error ? refuse(res, r) : json(res, 200, r);
  }
  // The admin's passkeys (server/adminPasskeys.mjs): the list; a re-check (the password with the app's code, or a passkey)
  // before adding one; adding (the options, then the device's answer); removing one, which ends the sessions it made.
  if (path === '/api/admin/passkeys' && method === 'GET') {
    return json(res, 200, { passkeys: await auth.passkeys.list(), fresh: auth.passkeys.isFresh(s), mfa: auth.mfa.on });
  }
  if (path === '/api/admin/passkeys' && method === 'POST') {
    const b = await body(req);
    const pk = auth.passkeys;
    let r;
    if (b.op === 'reauth') r = await pk.reauthPassword(req, s, typeof b.password === 'string' ? b.password.slice(0, 200) : '', typeof b.code === 'string' ? b.code.slice(0, 20) : '');
    else if (b.op === 'reauth-options') r = await pk.reauthOptions(req, s);
    else if (b.op === 'reauth-passkey') r = await pk.reauthPasskey(req, s, b.response);
    else if (b.op === 'register-options') r = await pk.registerOptions(req, s, typeof b.name === 'string' ? b.name.slice(0, 100) : '');
    else if (b.op === 'register') r = await pk.register(req, s, b.response);
    else if (b.op === 'remove') r = await pk.remove(req, s, b.id);
    else return json(res, 400, { error: 'Unknown action', code: 'badOp' });
    if (r.error) return refuse(res, r);
    // This browser's own session was one the removed passkey made: it ended, and its cookies go.
    if (r.self) return json(res, 200, r, { 'Set-Cookie': [auth.panelCookie('', 0)] });
    return json(res, 200, r);
  }
  // The Zombies rooms with who opened each (server/rooms.mjs); the admin closes one: its players go back to the open world.
  if (path === '/api/admin/rooms' && method === 'GET') return json(res, 200, rooms.list(s));
  if (path === '/api/admin/rooms' && method === 'POST') {
    const b = await body(req);
    return rooms.close(b.id, s.username) ? json(res, 200, { ok: true }) : json(res, 404, { error: 'No such room', code: 'notFound' });
  }
  if (path === '/api/admin/accounts' && method === 'GET') return json(res, 200, { accounts: await accounts.list() });
  if (path === '/api/admin/accounts' && method === 'POST') {
    const b = await body(req);
    const r = await accounts.admin(req, s.username, b.op, b.name);
    if (r.error) return refuse(res, r);
    return json(res, 200, r);
  }
  return json(res, 404, { error: 'Not found', code: 'notFound' });
}

/** ETag per file: a hash of its contents, worked out once per file. */
const tags = new Map();
async function etag(file, info) {
  const key = `${file}:${info.size}:${info.mtimeMs}`;
  if (!tags.has(key)) tags.set(key, createHash('sha1').update(await readFile(file)).digest('base64url').slice(0, 20));
  return tags.get(key);
}

/**
 * Files from dist/. The build leaves a brotli copy (.br) next to files that compress well,
 * sent to browsers that accept it: only these files, the same for every visitor, without
 * secrets or anything a visitor typed, and made once at build time (the server never
 * decompresses anything). Files outside /assets/ keep their names between builds,
 * so the browser asks each visit whether they changed: the ETag answers that without
 * sending them again (304).
 */
/**
 * The pages' links to our own scripts and styles get the file's fingerprint (?v=...), so a browser
 * never runs yesterday's admin.js with today's page. Cloudflare tells browsers to keep CSS and JS for
 * four hours whatever we send; a changed file gets a new address instead. Files under /assets/ are
 * named by their content already. The pages are ours and the fingerprints come from files on disk,
 * so nothing a visitor sends ends up in them.
 */
const fingerprints = new Map(); // file -> { mtime, v }
const pages = new Map(); // page file -> { mtime, body, tag }
async function fingerprint(file) {
  const info = await stat(file).catch(() => null);
  if (!info) return null;
  const known = fingerprints.get(file);
  if (known?.mtime === info.mtimeMs) return known.v;
  const v = createHash('sha256').update(await readFile(file)).digest('base64url').slice(0, 10);
  fingerprints.set(file, { mtime: info.mtimeMs, v });
  return v;
}
async function pageWithFingerprints(file, info) {
  const known = pages.get(file);
  if (known?.mtime === info.mtimeMs) return known;
  let body = await readFile(file, 'utf8');
  const links = [...new Set([...body.matchAll(/\s(?:src|href)="(\/(?!assets\/)[\w./-]+\.(?:css|js))"/g)].map((m) => m[1]))];
  for (const link of links) {
    const target = resolve(join(DIST, link));
    if (!target.startsWith(DIST + sep)) continue;
    const v = await fingerprint(target);
    if (v) body = body.replaceAll(`"${link}"`, `"${link}?v=${v}"`);
  }
  const page = { mtime: info.mtimeMs, body: Buffer.from(body), tag: `"${createHash('sha256').update(body).digest('base64url').slice(0, 20)}"` };
  pages.set(file, page);
  return page;
}

async function serveFile(req, res, url) {
  const path = decodePath(url.pathname);
  if (path === null) return send(res, 400, 'Bad request'); // a broken %-escape: no file has that name, and nothing to log
  let file = resolve(join(DIST, path));
  if (file !== DIST && !file.startsWith(DIST + sep)) return send(res, 400, 'Bad request');
  let info = await stat(file).catch(() => null);
  if (info?.isDirectory()) {
    // A folder with a page of its own (/interested/): that page; a folder without one: the app.
    const page = join(file, 'index.html');
    const pageInfo = await stat(page).catch(() => null);
    if (pageInfo) [file, info] = [page, pageInfo];
  }
  if (!info || info.isDirectory()) {
    // A file that is not there: 404, kept by nobody (server/paths.mjs namesFile). Never the app's page in its place.
    if (namesFile(path)) return send(res, 404, 'Not found', { 'Cache-Control': 'no-store' });
    file = join(DIST, 'index.html'); // single-page app: unknown pages get the app
    info = await stat(file).catch(() => null);
    if (!info) return send(res, 404, 'Not found');
  }
  const immutable = url.pathname.startsWith('/assets/');
  if (extname(file) === '.html') {
    const page = await pageWithFingerprints(file, info);
    const headers = { ...(file === GAME_PAGE ? FRAMEABLE : HEADERS), 'Cache-Control': 'no-cache', ETag: page.tag };
    if (String(req.headers['if-none-match'] || '').split(',').map((t) => t.trim().replace(/^W\//, '')).includes(page.tag)) {
      res.writeHead(304, headers);
      return res.end();
    }
    res.writeHead(200, { ...headers, 'Content-Type': TYPES['.html'], 'Content-Length': page.body.length });
    return res.end(req.method === 'HEAD' ? undefined : page.body);
  }
  const packed = /\bbr\b/.test(String(req.headers['accept-encoding'] || '')) ? await stat(`${file}.br`).catch(() => null) : null;
  const tag = `"${await etag(file, info)}${packed ? '-br' : ''}"`;
  const headers = {
    ...HEADERS,
    'Cache-Control': immutable ? 'public, max-age=31536000, immutable' : 'no-cache',
    ETag: tag,
    Vary: 'Accept-Encoding',
  };
  const known = String(req.headers['if-none-match'] || '').split(',').map((t) => t.trim().replace(/^W\//, ''));
  if (known.includes(tag)) {
    res.writeHead(304, headers);
    return res.end();
  }
  res.writeHead(200, {
    ...headers,
    'Content-Type': TYPES[extname(file)] || 'application/octet-stream',
    'Content-Length': packed ? packed.size : info.size,
    ...(packed ? { 'Content-Encoding': 'br' } : {}),
  });
  if (req.method === 'HEAD') return res.end();
  sendFile(packed ? `${file}.br` : file, res); // closes the file on a broken-off download, ends the answer on a read error
}

/**
 * The site's old and extra names send everyone to its one name, brieltje.be (Yoshi, 31 Oct 2026),
 * with the same path: 301 for page loads, 308 for anything else so a form keeps its method. The
 * target's host is fixed and only the path and query are carried over, never a host from the
 * request, so it can't be turned into an open redirect (a request line like
 * `GET //evil.example/ HTTP/1.1` still lands on brieltje.be). Sessions are per host (__Host-
 * cookies), so everyone joins or logs in once more on the new name. The WebSocket isn't moved:
 * a tab opened on the old name keeps playing until it reloads.
 */
const MOVED = { 'huisje.yoshiparlevliet.be': 'brieltje.be', 'www.brieltje.be': 'brieltje.be' };

const server = createServer(async (req, res) => {
  metrics.request(req, res); // its answer's class and a file's bytes, counted (server/metrics.mjs)
  try {
    const url = new URL(req.url, 'http://local');
    if (url.pathname === '/healthz') return send(res, 200, 'ok'); // also Railway's own check, which doesn't come through Cloudflare
    if (CLOUDFLARE_ONLY && !viaCloudflare(req)) return send(res, 403, 'Forbidden');
    // The company's registered office for the legal pages, from Railway's settings rather than the public source.
    if (url.pathname === '/api/company') return json(res, 200, { address: String(process.env.COMPANY_ADDRESS || '').slice(0, 200) || null });
    const to = MOVED[String(req.headers.host || '').toLowerCase().replace(/:\d+$/, '')];
    if (to) return send(res, req.method === 'GET' || req.method === 'HEAD' ? 301 : 308, '', { Location: `https://${to}${url.pathname}${url.search}` });
    if (url.pathname === '/robots.txt') return send(res, 200, ROBOTS);
    if (url.pathname.startsWith('/api/')) return await api(req, res, url);
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method not allowed', { Allow: 'GET, HEAD' });
    if (url.pathname === '/') stats.view(req, 'game');
    else if (url.pathname === '/interested' || url.pathname === '/interested/') stats.view(req, 'interest');
    await serveFile(req, res, url);
  } catch (err) {
    if (err.status) return json(res, err.status, { error: err.message });
    console.error(JSON.stringify({ event: 'error', ip: clientIp(req), message: String(err) }));
    if (!res.headersSent) send(res, 500, 'Server error');
    else res.destroy();
  }
});

// Never let a malformed upgrade throw out of here: an error in this event takes the whole process down (a
// request for `//` or `//%` with Upgrade headers made `new URL` throw, and every player was dropped).
server.on('upgrade', (req, socket, head) => {
  try {
    if (CLOUDFLARE_ONLY && !viaCloudflare(req)) {
      socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
      socket.destroy();
    } else if (new URL(req.url, 'http://local').pathname === '/ws') {
      // A guest's session outlives the moment it was let in (12 hours): the rule of guestsWhy holds at every connection
      // too, so a guest let in during an evening, or as a seat next to an account since logged out, plays alone again.
      const s = auth.session(req);
      if (s?.role === 'guest' && guestsWhy(req, seatOf(req))) {
        socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
        socket.destroy();
      } else rooms.upgrade(req, socket, head); // the open world, or a room
    }
    else socket.destroy();
  } catch (err) {
    console.error(JSON.stringify({ event: 'upgrade_error', ip: clientIp(req), message: String(err).slice(0, 200) }));
    socket.destroy();
  }
});

server.listen(PORT, () => {
  listening = true; // from here an uncaught error is logged and the server goes on (lastNet)
  console.log(JSON.stringify({ event: 'started', port: PORT, admin: !!process.env.ADMIN_PASSWORD, database: !!process.env.DATABASE_URL }));
  warmZombieGrounds(); // the Zombies places' grids made over the first second, a few ms at a time (server/navCache.mjs)
});
