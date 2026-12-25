// Feedback from players (Yoshi, 1 Nov 2026): after two minutes of play the game asks once for
// 1 to 5 stars and a comment (src/ui/feedback.ts). Both are optional; a report needs one of them.
// Each is kept with a name, the address and the time, for the admin page's Feedback tab: players
// together by their name in the game (the session's), players alone by the name they typed (never
// checked, so the admin page says "as typed"). The address goes after 90 days, as the login log's
// does; the stars, the comment and the name stay until the admin deletes them. The privacy policy
// says so.
//
// Public: POST /api/feedback. Admin only: GET /api/admin/feedback, DELETE /api/admin/feedback/:id.
//
// Guarded against: cross-site posts (same-origin JSON bodies of at most 4 KB, server.mjs), floods
// (3 an hour per address, 300 a day in all), and stored XSS (a comment is kept as plain text and the
// admin page only ever draws it with textContent). Server logs get the stars only, never the text.
//
// Reports (Yoshi, 17 Dec 2026: "just capture the state of the game and the user feedback as such, either spoken or
// written"): F1 or the menu's "Report a problem or idea" (src/ui/report.ts) sends a note of up to 2000 characters,
// how it was given (typed, spoken or both: the browser's own speech recognition turns speech into text, no sound
// reaches us), the frame as a JPEG and the game's state, every field of it on a list below with its type and range.
// Public: POST /api/feedback/report. Admin only: GET /api/admin/feedback/reports, the picture of one
// (GET .../reports/:id/picture), its status (POST .../reports/:id), DELETE .../reports/:id, and one JSON file of
// several with their pictures (POST .../reports/download), which tools/dev/feedback-unpack.mjs unpacks.
// Guarded against: cross-site posts (same-origin JSON only, server.mjs body; this path alone may be 1 MB), floods
// and storage exhaustion (10 an hour per sender, 200 a day in all, a sender at its cap refused before its body is
// read, at most PIC_KEEP pictures kept: past that a report is kept without its picture), polyglot and oversized
// pictures (decoded from strict base64, at most 512 KiB, it must be a JPEG from its first bytes to its last, with
// its size in its frame header at most 1600 by 2400), stored XSS (text, names and state kept as plain values from
// the lists below; the admin page draws them with textContent), path tricks (no file name from the page: a
// picture is kept under the report's own number), and reading another's picture (admin only, as image/jpeg with
// nosniff and a sandboxing CSP). The IP address and the picture go after 90 days. Logs never get the text.
//
// Automatic reports (Yoshi, 19 Dec 2026, after a player's game froze on a car crash and left no trace: "do the error
// reporting"): the page itself tells of an error nobody caught, a frame that took seconds, a page that stopped
// answering and a lost graphics context (src/ui/faultReport.ts). Public: POST /api/feedback/fault. Kept as a report
// among the others (how: 'auto'), with what happened as its note and the same listed state, and without a name, an
// address or a picture: nothing of it says who played. Guarded against: cross-site posts (same-origin JSON, 8 KB),
// floods (6 an hour per sender, 150 a day in all, counted apart so they can never use up the players' own reports;
// the sender's key is only held in memory for the count), stored XSS (the kind from a list, the message and the
// stack's lines as plain one-line text of a set length; the admin page draws them with textContent), and automated
// browsers by their name (answered, not kept). Logs get the kind only.

const COMMENT = 600; // characters (the text box's maxlength too)
const IP_DAYS = 90;
const MODES = ['explore', 'action', 'paintball'];

/** Times per key within a window (also the game night's, server/gamenight.mjs). */
export class Window {
  constructor(ms) {
    this.ms = ms;
    this.map = new Map();
  }
  /** `key` has had `max` within the window already (counts nothing). */
  full(key, max) {
    const now = Date.now();
    return (this.map.get(key) || []).filter((t) => now - t < this.ms).length >= max;
  }
  hit(key, max) {
    const now = Date.now();
    const list = (this.map.get(key) || []).filter((t) => now - t < this.ms);
    const ok = list.length < max;
    if (ok) list.push(now);
    this.map.set(key, list);
    if (this.map.size > 5000) for (const [k, v] of this.map) if (!v.some((t) => now - t < this.ms)) this.map.delete(k);
    return ok;
  }
}

/** A comment as typed: line breaks kept (at most one empty line in a row), other control characters out. */
const comment = (v) => (typeof v === 'string' ? v : '')
  .normalize('NFC')
  .replace(/\r\n?/g, '\n')
  .replace(/[\u0000-\u0009\u000b-\u001f\u007f\u2028\u2029]/g, ' ')
  .replace(/\n{3,}/g, '\n\n')
  .trim()
  .slice(0, COMMENT);
/** A solo player's name as typed, as the login log keeps it (server/stats.mjs): letters, digits and a few signs. */
const typedName = (v) => {
  const s = typeof v === 'string' ? v.normalize('NFC').replace(/[^\p{L}\p{N} _.'-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 20) : '';
  return s && s !== 'Guest' && s !== 'Gast' ? s : '';
};

// ---- Reports (src/ui/report.ts)
export const REPORT_TEXT = 2000; // characters (the text box's maxlength too)
export const REPORT_BODY = 1024 * 1024; // bytes of JSON, for this path only (the others keep server.mjs's 4 KB)
export const PIC_BYTES = 512 * 1024; // a picture's bytes once decoded
export const PIC_KEEP = 600; // pictures kept at most (about 300 MB at the most, far less as they are)
const PIC_W = 1600;
const PIC_H = 2400; // a phone held upright
const REPORTS_HOUR = 10;
const REPORTS_DAY = 200;
const TRIES_HOUR = 20; // reports a sender may start an hour, refused ones too: each costs a read of up to 1 MB
const READING_SENDER = 2; // reports read at once from one sender
const READING_ALL = 8; // and from everyone together
const NOTE_DAYS = 365; // a report's note and state, once its picture (90 days) and address (90 days) are gone
const PIC_DAYS = 90;
const FAULT_BODY = 8192; // bytes of JSON: the state, a message and a few lines of stack
const FAULTS_HOUR = 6;
const FAULTS_DAY = 150;
/** What an automatic report can tell of (src/ui/faultReport.ts). */
export const FAULT_KINDS = ['error', 'promise', 'freeze', 'hang', 'context'];
const FAULT_SAYS = { error: 'error', promise: 'rejected promise', freeze: 'the game stood still', hang: 'the page stopped answering', context: 'the graphics context was lost' };
const BOT = /bot|crawl|spider|slurp|preview|monitor|curl|wget|python|headless|lighthouse/i; // as server/stats.mjs
export const DOWNLOAD_MAX = 50; // reports with pictures in one download, so one file stays some tens of MB
const STATUSES = ['new', 'done'];
const HOW = ['typed', 'spoken', 'both'];
const MOODS = ['sunny', 'overcast', 'rain', 'dusk', 'night', 'nightrain', 'snow']; // shared/moods.mjs
const KINDS = ['free', 'hide', 'tag', 'treasure', 'teams', 'zombies', 'flag']; // src/ui/games.ts ModeView
const SEASON = ['sintMaarten', 'sintMaartenEve', 'sinterklaas', 'christmas', 'santa']; // src/world/season.ts

/** One line of text: control characters and line breaks out, at most `max` characters. */
const line = (v, max) => (typeof v === 'string' ? v : '').normalize('NFC').replace(/[\u0000-\u001f\u007f\u2028\u2029]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const num = (lo, hi, digits) => (v) => (typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? +v.toFixed(digits) : undefined);
const int = (lo, hi) => (v) => (Number.isInteger(v) && v >= lo && v <= hi ? v : undefined);
const oneOf = (list) => (v) => (typeof v === 'string' && list.includes(v) ? v : undefined);
const bool = (v) => (typeof v === 'boolean' ? v : undefined);
const match = (re) => (v) => (typeof v === 'string' && re.test(v) ? v : undefined);
const text = (max) => (v) => line(v, max) || undefined;
const listOf = (each, max) => (v) => {
  if (!Array.isArray(v)) return undefined;
  const out = v.slice(0, max * 4).map(each).filter((x) => x !== undefined).slice(0, max); // a few bad ones skipped, never a long list read
  return out.length ? out : undefined;
};

/**
 * The game's state as a report may carry it: each field with its type and range. Anything else is dropped, and a field
 * outside its range is left out. Where you were (metres, radians), what you were doing, the screen and the device, and
 * the frame times (ms) and the last errors' messages, for finding the problem again.
 */
export const REPORT_STATE = {
  x: num(-20000, 20000, 2), z: num(-20000, 20000, 2), feet: num(-500, 3000, 2),
  yaw: num(-7, 7, 3), pitch: num(-2, 2, 3),
  place: match(/^[a-z0-9_-]{1,40}$/), placeM: int(0, 100000), // the nearest named street or place (src/places.ts), and how far
  aim: text(160), // what the prompt under the crosshair said
  mode: oneOf(MODES), game: oneOf(KINDS),
  on: oneOf(['foot', 'flying', 'car', 'passenger', 'horse', 'bike', 'helicopter', 'parachute']),
  together: bool, admin: bool,
  weather: oneOf(MOODS), weatherPick: oneOf(['auto', ...MOODS]),
  day: match(/^\d{4}-\d{2}-\d{2}$/), season: listOf(oneOf(SEASON), SEASON.length),
  quality: oneOf(['low', 'medium', 'high', 'ultra']), device: oneOf(['phone', 'tablet', 'desktop']),
  screenW: int(1, 20000), screenH: int(1, 20000), dpr: num(0.25, 8, 2),
  input: oneOf(['kbm', 'pad', 'touch']), lang: oneOf(['en', 'nl']),
  build: match(/^[\w.:-]{1,40}$/),
  frameAvg: num(0, 60000, 1), frameMax: num(0, 60000, 1),
  errors: listOf(text(300), 5),
};

/** Only the fields of REPORT_STATE, each checked; an object without prototype tricks (own, plain keys only). */
export function reportState(v) {
  const out = {};
  if (!v || typeof v !== 'object' || Array.isArray(v)) return out;
  for (const [key, check] of Object.entries(REPORT_STATE)) {
    if (!Object.hasOwn(v, key)) continue;
    const ok = check(v[key]);
    if (ok !== undefined) out[key] = ok;
  }
  return out;
}

/** The note as typed or spoken: line breaks kept (at most one empty line in a row), other control characters out. */
export const reportText = (v) => (typeof v === 'string' ? v : '')
  .normalize('NFC')
  .replace(/\r\n?/g, '\n')
  .replace(/[\u0000-\u0009\u000b-\u001f\u007f\u2028\u2029]/g, ' ')
  .replace(/\n{3,}/g, '\n\n')
  .trim()
  .slice(0, REPORT_TEXT);

/**
 * A picture as the page sends it (base64, no data: prefix) to its bytes, or null: strict base64, at most PIC_BYTES,
 * and a JPEG through and through: it starts with a start-of-image marker, its segments follow each other up to the
 * scan, a frame header gives a size within PIC_W by PIC_H, and it ends with the end-of-image marker, with nothing
 * after it (no other file hidden behind it).
 */
export function jpegOf(v) {
  if (typeof v !== 'string' || v.length > Math.ceil(PIC_BYTES / 3) * 4 || v.length % 4 || !/^[A-Za-z0-9+/]*={0,2}$/.test(v)) return null;
  const b = Buffer.from(v, 'base64');
  if (b.length < 128 || b.length > PIC_BYTES) return null;
  if (b[0] !== 0xff || b[1] !== 0xd8 || b[b.length - 2] !== 0xff || b[b.length - 1] !== 0xd9) return null;
  let i = 2;
  let size = null;
  while (i + 4 <= b.length) {
    if (b[i] !== 0xff) return null;
    const m = b[i + 1];
    if (m === 0xff) { i++; continue; } // fill bytes
    if (m === 0xd8 || m === 0xd9 || (m >= 0xd0 && m <= 0xd7) || m === 0x01) return null; // no image inside an image, no stray markers
    const len = b.readUInt16BE(i + 2);
    if (len < 2 || i + 2 + len > b.length) return null;
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
      if (len < 7) return null;
      size = { h: b.readUInt16BE(i + 5), w: b.readUInt16BE(i + 7) };
    }
    if (m === 0xda) break; // the scan: entropy-coded data to the end
    i += 2 + len;
  }
  if (!size || size.w < 1 || size.h < 1 || size.w > PIC_W || size.h > PIC_H) return null;
  return b;
}

export class Feedback {
  /**
   * `readJson`: a same-origin JSON body; `clientKey`: who counts as one sender; `clientIp`: the address
   * kept; `session`: the request's session or null; `time`: the Belgian time as the log writes it; `raw`: an answer
   * that isn't JSON (status, body, headers), for a report's picture. `readJson(req, max)` takes a larger body for a report.
   */
  constructor(store, { json, raw, readJson, clientKey, clientIp, session, time }) {
    Object.assign(this, { store, json, raw, readJson, clientKey, clientIp, session, time });
    this.perSender = new Window(3600_000);
    this.daily = new Window(24 * 3600_000);
    this.reportSender = new Window(3600_000); // reports count apart from the stars
    this.reportDaily = new Window(24 * 3600_000);
    this.reportTries = new Window(3600_000); // every report started, refused or not
    this.reading = new Map(); // sender: reports being read now
    this.faultSender = new Window(3600_000); // the automatic ones count apart
    this.faultDaily = new Window(24 * 3600_000);
    this.picQueue = Promise.resolve(); // one picture stored at a time, so the cap holds
    this.onChange = () => {}; // the admin page's live view (server/stats.mjs)
    const prune = () => Promise.all([this.store.pruneFeedbackIps(IP_DAYS), this.store.pruneReports(IP_DAYS, PIC_DAYS, NOTE_DAYS)])
      .catch((e) => console.error('feedback prune failed', String(e)));
    setTimeout(prune, 10_000).unref();
    setInterval(prune, 6 * 3600_000).unref();
  }

  /** Answers the paths it knows (true), or leaves them (false). `admin`: the request's session is the admin's. */
  async handle(req, res, url, admin) {
    const p = url.pathname;
    const m = req.method;
    if (p === '/api/feedback' && m === 'POST') return (await this.submit(req, res), true);
    if (p === '/api/feedback/report' && m === 'POST') return (await this.report(req, res), true);
    if (p === '/api/feedback/fault' && m === 'POST') return (await this.fault(req, res), true);
    if (!p.startsWith('/api/admin/feedback')) return false;
    if (!admin) return (await this.json(res, 403, { error: 'Admin only' }), true);
    if (p.startsWith('/api/admin/feedback/reports')) return (await this.reports(req, res, p, m), true);
    if (p === '/api/admin/feedback' && m === 'GET') return (await this.json(res, 200, { rows: await this.store.listFeedback(1000) }), true);
    const r = /^\/api\/admin\/feedback\/(\d{1,9})$/.exec(p);
    if (r && m === 'DELETE') {
      await this.readJson(req); // the same-origin check (server.mjs body): no cross-site deletes, even with no body
      await this.store.deleteFeedback(+r[1]);
      this.onChange();
      return (await this.json(res, 200, { ok: true }), true);
    }
    return (await this.json(res, 404, { error: 'Not found' }), true);
  }

  async submit(req, res) {
    const b = await this.readJson(req);
    const stars = Number.isInteger(b.stars) && b.stars >= 1 && b.stars <= 5 ? b.stars : null;
    const text = comment(b.comment);
    if (!stars && !text) return this.json(res, 400, { error: 'Empty' });
    if (!this.perSender.hit(this.clientKey(req), 3) || !this.daily.hit('all', 300)) return this.json(res, 429, { error: 'Thanks, that is enough for now' });
    const s = this.session(req);
    const entry = {
      time: this.time(),
      stars,
      comment: text,
      name: s ? s.username : typedName(b.name),
      typed: !s, // alone: the name as typed, never checked
      together: !!s,
      ip: this.clientIp(req),
      mode: MODES.includes(b.mode) ? b.mode : '',
      lang: b.lang === 'en' ? 'en' : 'nl',
    };
    const id = await this.store.addFeedback(entry);
    console.log(JSON.stringify({ event: 'feedback', id, stars }));
    this.onChange();
    this.json(res, 200, { ok: true });
  }

  /** A report from the game (src/ui/report.ts). */
  async report(req, res) {
    const key = this.clientKey(req);
    // At a cap, a sender's next megabyte isn't even read. Every start counts (a refused body too), and one sender
    // has at most READING_SENDER bodies being read at once (everyone together READING_ALL).
    if (this.reportDaily.full('all', REPORTS_DAY)) return this.json(res, 429, { error: 'Thanks, that is enough for today', code: 'fullToday' });
    if (this.reportSender.full(key, REPORTS_HOUR) || !this.reportTries.hit(key, TRIES_HOUR)) return this.json(res, 429, { error: 'Thanks, that is enough for now', code: 'tooMany' });
    let all = 0;
    for (const n of this.reading.values()) all += n;
    const mine = this.reading.get(key) ?? 0;
    if (mine >= READING_SENDER || all >= READING_ALL) return this.json(res, 429, { error: 'Busy, try again', code: 'tooMany' });
    this.reading.set(key, mine + 1);
    let b;
    try {
      b = await this.readJson(req, REPORT_BODY);
      if (!b || typeof b !== 'object' || Array.isArray(b)) b = {}; // JSON null, a number or a list: an empty report
    } finally {
      const left = (this.reading.get(key) ?? 1) - 1;
      if (left > 0) this.reading.set(key, left);
      else this.reading.delete(key);
    }
    const note = reportText(b.text);
    const hasPic = b.picture !== undefined && b.picture !== null;
    const pic = hasPic ? jpegOf(b.picture) : null;
    if (hasPic && !pic) return this.json(res, 400, { error: 'Bad picture', code: 'badPicture' });
    if (!note && !pic) return this.json(res, 400, { error: 'Empty', code: 'empty' });
    // The day's cap first, so a sender isn't charged for a report the day's cap refuses.
    if (this.reportDaily.full('all', REPORTS_DAY)) return this.json(res, 429, { error: 'Thanks, that is enough for today', code: 'fullToday' });
    if (!this.reportSender.hit(key, REPORTS_HOUR)) return this.json(res, 429, { error: 'Thanks, that is enough for now', code: 'tooMany' });
    this.reportDaily.hit('all', REPORTS_DAY);
    const s = this.session(req);
    const entry = {
      time: this.time(),
      status: 'new',
      text: note,
      how: HOW.includes(b.how) ? b.how : 'typed',
      name: s ? s.username : typedName(b.name),
      typed: !s, // alone: the name as typed, never checked
      ip: this.clientIp(req),
      state: reportState(b.state),
    };
    const id = await this.store.addReport(entry);
    // Past PIC_KEEP pictures the note is still kept, without its picture (the admin deletes old ones, or 90 days pass).
    // Counted and stored one at a time, so reports sent together can't go past PIC_KEEP.
    const store = async () => {
      const ok = (await this.store.countReportPictures()) < PIC_KEEP;
      if (ok) await this.store.addReportPicture(id, pic);
      return ok;
    };
    const turn = pic ? this.picQueue.then(store) : Promise.resolve(false);
    this.picQueue = turn.catch(() => {});
    const kept = await turn;
    console.log(JSON.stringify({ event: 'report', id, how: entry.how, chars: note.length, picture: pic ? pic.length : 0, kept }));
    this.onChange();
    this.json(res, 200, { ok: true, picture: kept });
  }

  /** An automatic report of a fault (src/ui/faultReport.ts): what happened and the game's state, nothing of who. */
  async fault(req, res) {
    const key = this.clientKey(req);
    if (this.faultDaily.full('all', FAULTS_DAY) || this.faultSender.full(key, FAULTS_HOUR)) return this.json(res, 429, { error: 'Enough for now' });
    let b = await this.readJson(req, FAULT_BODY);
    if (!b || typeof b !== 'object' || Array.isArray(b)) b = {};
    const kind = FAULT_KINDS.includes(b.kind) ? b.kind : null;
    if (!kind) return this.json(res, 400, { error: 'Bad kind' });
    if (BOT.test(String(req.headers['user-agent'] ?? ''))) return this.json(res, 200, { ok: true }); // a test or a crawler: not kept
    if (!this.faultSender.hit(key, FAULTS_HOUR)) return this.json(res, 429, { error: 'Enough for now' });
    this.faultDaily.hit('all', FAULTS_DAY);
    const msg = line(b.msg, 300);
    const ms = int(0, 3600_000)(b.ms);
    const stack = listOf(text(200), 6)(b.stack) ?? [];
    const entry = {
      time: this.time(),
      status: 'new',
      text: [`Automatic: ${FAULT_SAYS[kind]}${ms !== undefined ? ` for ${(ms / 1000).toFixed(1)} s` : ''}${msg ? `: ${msg}` : ''}`, ...stack].join('\n').slice(0, REPORT_TEXT),
      how: 'auto',
      kind,
      state: reportState(b.state),
    };
    const id = await this.store.addReport(entry);
    console.log(JSON.stringify({ event: 'fault_report', id, kind }));
    this.onChange();
    this.json(res, 200, { ok: true });
  }

  /** The admin's paths for the reports (the caller checked the admin's session). */
  async reports(req, res, p, m) {
    if (p === '/api/admin/feedback/reports' && m === 'GET') return this.json(res, 200, { rows: await this.store.listReports(1000), max: DOWNLOAD_MAX });
    if (p === '/api/admin/feedback/reports/download' && m === 'POST') {
      const b = await this.readJson(req); // same-origin only: no other site starts a download
      const asked = Array.isArray(b.ids) ? [...new Set(b.ids.filter((n) => Number.isInteger(n) && n > 0 && n < 1e9))].slice(0, DOWNLOAD_MAX) : null;
      const ids = asked ?? (await this.store.openReportIds(DOWNLOAD_MAX + 1));
      const more = !asked && ids.length > DOWNLOAD_MAX;
      const rows = await this.store.getReports(ids.slice(0, DOWNLOAD_MAX));
      const reports = await Promise.all(rows.map(async ({ ip: _ip, ...r }) => { // the address stays on the server
        const pic = await this.store.getReportPicture(r.id);
        return { ...r, picture: pic ? pic.toString('base64') : null };
      }));
      return this.json(res, 200, { kind: 'brieltje-reports', v: 1, at: new Date().toISOString(), more, reports });
    }
    const pic = /^\/api\/admin\/feedback\/reports\/(\d{1,9})\/picture$/.exec(p);
    if (pic && m === 'GET') {
      const b = await this.store.getReportPicture(+pic[1]);
      if (!b) return this.json(res, 404, { error: 'Not found' });
      // Only ever a picture: its own type, never sniffed, and as a page it could run nothing (sandbox, no sources).
      return this.raw(res, 200, b, {
        'Content-Type': 'image/jpeg', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, no-store',
        'Content-Security-Policy': "default-src 'none'; sandbox", 'Content-Disposition': `inline; filename="report-${+pic[1]}.jpg"`,
      });
    }
    const one = /^\/api\/admin\/feedback\/reports\/(\d{1,9})$/.exec(p);
    if (one && m === 'POST') {
      const b = await this.readJson(req);
      if (!STATUSES.includes(b.status)) return this.json(res, 400, { error: 'Bad status' });
      if (!(await this.store.setReportStatus(+one[1], b.status))) return this.json(res, 404, { error: 'Not found' });
      this.onChange();
      return this.json(res, 200, { ok: true });
    }
    if (one && m === 'DELETE') {
      await this.readJson(req); // the same-origin check: no cross-site deletes
      await this.store.deleteReport(+one[1]);
      this.onChange();
      return this.json(res, 200, { ok: true });
    }
    return this.json(res, 404, { error: 'Not found' });
  }
}
