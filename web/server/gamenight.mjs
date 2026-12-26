// The game night page (web/public/inschrijven/, Yoshi, 2 Nov 2026; two parts, statuses and mails, 8 Dec
// 2026). Signing up for the game night with a last name, a first name, an email address, the part or
// parts (part 1 for children's games, part 2 for grown-ups; both is fine), and whether you come to
// play (one PC, people may take turns on it) or to watch. One email address books at most one place per
// part. Spectators choose no part, take no place and get no mail: only the PCs count.
//
// Nobody is in yet when they sign up. The organiser goes through the sign-ups on the admin page and
// confirms each one, or puts it on the waiting list, or declines it; one button then mails everyone
// whose status changed (server/gamenightMail.mjs, through Resend: server/mailer.mjs). Right after signing up
// a mail says it came in and isn't confirmed yet (one for both parts). Three days before,
// another button asks everyone confirmed whether they are still coming; whoever answers "I can't come"
// frees their place, and the organiser can confirm someone from the waiting list (that mail says a
// place came free). The page shows no counts, places or waiting list (Yoshi: that is decided only once
// the confirmations are done, and the number of registrations isn't shown).
//
// Public: GET /api/gamenight (the place, the date, when the doors open, the parts' times, open or
// closed), POST /api/gamenight (a sign-up: one entry per part), GET and
// DELETE /api/gamenight/:id with the entry's own secret, to see or cancel it, POST
// /api/gamenight/:id/reply (still coming, yes or no). The secret travels in the X-Gamenight-Token
// header, never in a URL that could end up in a log: links carry it after the #.
// Admin only: GET /api/admin/gamenight, POST /api/admin/gamenight/event (the details), POST
// /api/admin/gamenight/status (statuses of chosen entries), POST /api/admin/gamenight/mail (the status
// mails not yet sent), POST /api/admin/gamenight/remind (the reminder, one mail per address), DELETE
// /api/admin/gamenight/:id (one entry), DELETE /api/admin/gamenight (all of them, after the night), POST
// /api/admin/gamenight/invite/test (the invitation to the interest list, to the admin's own address) and POST
// /api/admin/gamenight/invite (the invitation to everyone on the interest list who asked for the mail, once each).
//
// Guarded against: cross-site posts (same-origin JSON bodies of at most 4 KB, server.mjs; the deletes
// go through the same check), spam and floods (a trap: an unseen field and tick box and the time the form took, `trapped`; 5 sign-ups an hour per address, 300 a
// day in all; the mail after a sign-up has fixed words, carries only the typed first name, escaped, and
// goes at most 3 times a day to one address, so the form can't be used to flood a stranger's mailbox), stored XSS (plain text, drawn with textContent; escaped in
// the mails' HTML) and guessing someone's entry (144-bit secrets, stored only as hashes and compared
// in constant time). A mail's link has a secret of its own; the last four stay valid.

import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { Window } from './feedback.mjs';
import { GAME_NIGHT } from '../shared/gameNight.mjs';
import { calendarFile, cancelledNotice, inviteMail, receivedMail, remindMail, statusMail, suspectNotice } from './gamenightMail.mjs';

// An address a mail can reach: no spaces, brackets, commas or " marks; a domain of letters, digits and hyphens that
// ends in letters (so no "gmail.com." or "gmail.com,"). The same pattern is on the page (inschrijven.js).
const EMAIL = /^[^\s@<>()[\]\\,;:"]{1,64}@(?=[^@]{4,190}$)(?:[\p{L}\p{N}](?:[\p{L}\p{N}-]{0,61}[\p{L}\p{N}])?\.)+\p{L}{2,24}$/u;
/** Invisible characters a copy and paste can bring along: they would make an address no mail reaches. */
const INVISIBLE = /[\u00ad\u200b-\u200d\u2060\ufeff]/g;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const STATUSES = ['received', 'confirmed', 'waitlist', 'declined', 'cancelled'];
const MAILED = ['confirmed', 'waitlist', 'declined']; // statuses that get a mail
const MAX_IDS = 500;
const REMIND_AGAIN_MS = 12 * 3600_000; // a second reminder to whoever hasn't answered, at the earliest
// Yoshi, 8 Dec 2026: Saturday 20 February 2027, everyone welcome from 17:00 (9 Dec 2026: as on the poster), part 1 18:30 to 20:30
// (children's games), part 2 21:00 to 23:00 (16+, Yoshi 9 Dec 2026, shown only: no age is asked for it); the hall next to the school (Yoshi: "voor
// dit adres mag je een uitzondering maken" on the rule of no addresses in the repository: a public hall). The
// admin can change them.
const DEFAULTS = { place: 'Veerleheem Smetlede (naast de school), Smetlededorp 20, 9340 Smetlede', date: GAME_NIGHT, doors: '17:00', parts: [{ from: '18:30', until: '20:30', pcs: 0 }, { from: '21:00', until: '23:00', pcs: 0 }] };

/** A day of the calendar as 'YYYY-MM-DD', and only one that exists (no 31 February). */
const isDate = (v) => {
  const t = typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? Date.parse(`${v}T12:00:00Z`) : NaN;
  return Number.isFinite(t) && new Date(t).toISOString().startsWith(v);
};
const time = (v) => (typeof v === 'string' && TIME.test(v) ? v : '');
const sha256 = (data) => createHash('sha256').update(data).digest('hex');
/** Text direction marks and overrides: they would make a name on the admin page read backwards. */
const BIDI = /[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g;
const clean = (v, max) => String(v ?? '').normalize('NFC').replace(BIDI, '').replace(/[\u0000-\u001f\u007f\u2028\u2029]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const same = (hex, token) => {
  const a = Buffer.from(sha256(token), 'hex');
  const b = Buffer.from(String(hex ?? ''), 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
};

/** An entry as the server works with it: registrations from before the parts read as part 0, received. */
const shape = (id, d) => ({
  id,
  lastName: d.lastName,
  firstName: d.firstName,
  email: d.email,
  part: d.part === 1 || d.part === 2 ? d.part : 0,
  role: d.role === 'watcher' || d.role === 'player' ? d.role : d.players > 0 ? 'player' : 'watcher',
  status: STATUSES.includes(d.status) ? d.status : 'received',
  mailed: d.mailed || '',
  reply: d.reply || '',
  asked: d.asked || '',
  receivedMail: d.receivedMail || '',
  suspect: d.suspect === true,
  lang: d.lang === 'en' ? 'en' : 'nl',
  at: d.at,
});

/**
 * Whether a sign-up looks like a bot's (Yoshi, 19 Dec 2026: "the bot protection is too strong, 2 false positives
 * today": a browser or a password manager fills the unseen text field with a name, a street or a phone number, and
 * that alone marked a person). A filled field now counts only when what is in it is what a bot writes: a link, markup,
 * or a long text (one mail address alone is the person's own). The other signs: the unseen tick box ticked (autofill never ticks one), and a form sent within
 * 2 s of the page loading. A page from before this sends neither of those, and is judged on the field alone.
 */
export function trapped(b) {
  let t = typeof b?.trap === 'string' ? b.trap.trim() : b?.trap ? 'x'.repeat(200) : '';
  if (/^[^\s@<>]+@[^\s@<>]+\.[a-z]{2,}$/i.test(t)) t = ''; // one mail address and nothing else: autofill puts the person's own there
  if (/https?:|www\.|\[url|<[a-z/!]|\.(com|ru|cn|xyz|top|info|biz)\b/i.test(t) || t.length > 80) return true;
  if (b?.box === true) return true;
  return typeof b?.ms === 'number' && Number.isFinite(b.ms) && b.ms >= 0 && b.ms < 2000;
}

export class GameNight {
  /** `readJson`: a same-origin JSON body; `clientKey`: who counts as one sender; `mailer`: server/mailer.mjs. */
  constructor(store, { json, raw, readJson, clientKey, mailer, notify = '', site = 'https://brieltje.be' }) {
    Object.assign(this, { store, json, raw, readJson, clientKey, mailer, notify, site });
    this.tests = new Window(3600_000); // the admin's test mails
    this.notices = new Window(3600_000); // mails to the organiser about a cancellation
    this.caught = new Window(24 * 3600_000); // mails to the organiser about a sign-up the trap caught: a bot can't flood the inbox
    this.signups = new Window(3600_000);
    this.lookups = new Window(3600_000); // tries that reach the duplicate check: its answer says whether an address signed up
    this.resends = new Window(3600_000); // the admin's "send the sign-up mail"
    this.daily = new Window(24 * 3600_000);
    this.receipts = new Window(24 * 3600_000); // sign-up mails per address: a stranger's address can't be flooded
    this.details = null; // the event's details, read from the store once
    this.mailing = false; // one mailing at a time: a second click can't send everything twice
    this.onChange = () => {}; // the admin page's live view (server/stats.mjs)
  }

  changed() {
    this.onChange();
  }

  /** Answers the paths it knows (true), or leaves them (false). `admin`: the request's session is the admin's. */
  async handle(req, res, url, admin) {
    const p = url.pathname;
    const m = req.method;
    let r;
    if (p === '/api/gamenight' && m === 'GET') return (await this.json(res, 200, await this.public()), true);
    if (p === '/api/gamenight' && m === 'POST') return (await this.signUp(req, res), true);
    if (p === '/api/gamenight/calendar.ics' && m === 'GET') return (await this.calendar(res, url), true);
    if ((r = /^\/api\/gamenight\/(\d{1,9})$/.exec(p)) && (m === 'GET' || m === 'DELETE')) return (await this.own(req, res, +r[1]), true);
    if ((r = /^\/api\/gamenight\/(\d{1,9})\/reply$/.exec(p)) && m === 'POST') return (await this.reply(req, res, +r[1]), true);
    if (!p.startsWith('/api/admin/gamenight')) return false;
    if (!admin) return (await this.json(res, 403, { error: 'Admin only' }), true);
    if (p === '/api/admin/gamenight' && m === 'GET') return (await this.list(res), true);
    if (p === '/api/admin/gamenight/event' && m === 'POST') return (await this.setEvent(req, res), true);
    if (p === '/api/admin/gamenight/status' && m === 'POST') return (await this.setStatus(req, res), true);
    if (p === '/api/admin/gamenight/mail' && m === 'POST') return (await this.mailStatus(req, res), true);
    if (p === '/api/admin/gamenight/remind' && m === 'POST') return (await this.remind(req, res), true);
    if (p === '/api/admin/gamenight/testmail' && m === 'POST') return (await this.testMail(req, res), true);
    if (p === '/api/admin/gamenight/invite/test' && m === 'POST') return (await this.inviteTest(req, res), true);
    if (p === '/api/admin/gamenight/invite' && m === 'POST') return (await this.invite(req, res), true);
    if (p === '/api/admin/gamenight/receipt' && m === 'POST') return (await this.resendReceipt(req, res), true);
    if (p === '/api/admin/gamenight' && m === 'DELETE') {
      await this.readJson(req);
      const n = await this.store.clearGamenight();
      console.log(JSON.stringify({ event: 'gamenight_cleared', n }));
      this.changed();
      return (await this.json(res, 200, { ok: true, deleted: n }), true);
    }
    if ((r = /^\/api\/admin\/gamenight\/(\d{1,9})$/.exec(p)) && m === 'DELETE') {
      await this.readJson(req);
      await this.store.deleteGamenight(+r[1]);
      this.changed();
      return (await this.json(res, 200, { ok: true }), true);
    }
    return (await this.json(res, 404, { error: 'Not found' }), true);
  }

  /** The night's details from what was saved (or sent), with Yoshi's defaults for what was never set. */
  static read(s = {}) {
    const parts = [0, 1].map((i) => {
      const p = Array.isArray(s.parts) && s.parts[i] && typeof s.parts[i] === 'object' ? s.parts[i] : null;
      const d = DEFAULTS.parts[i];
      const pcs = Number.isInteger(p?.pcs) && p.pcs >= 0 && p.pcs <= 999 ? p.pcs : 0;
      return { from: p ? time(p.from) : d.from, until: p ? time(p.until) : d.until, pcs };
    });
    return {
      place: 'place' in s ? clean(s.place, 200) : DEFAULTS.place,
      date: 'date' in s ? (isDate(s.date) ? s.date : '') : DEFAULTS.date,
      doors: 'doors' in s ? time(s.doors) : DEFAULTS.doors,
      parts,
      open: s.open !== false,
    };
  }

  /** The place, the date ('YYYY-MM-DD'), the doors and the parts' times ('HH:MM'), the PCs per part, open or not. */
  async event() {
    if (!this.details) {
      let saved = {};
      try {
        saved = JSON.parse((await this.store.getMeta('gamenight_event')) || '{}');
      } catch {
        // unreadable: the defaults
      }
      // Saved before the parts: its single time no longer fits, so the date and the place stay and the rest is the default.
      if (!Array.isArray(saved.parts)) saved = { open: saved.open, ...(saved.place ? { place: saved.place } : {}), ...(isDate(saved.date) ? { date: saved.date } : {}) };
      this.details = GameNight.read(saved);
    }
    return this.details;
  }

  /** What the page sees: no counts and no PCs (Yoshi, 8 Dec 2026: the number of registrations isn't shown). */
  async public() {
    const e = await this.event();
    return { place: e.place, date: e.date, doors: e.doors, parts: e.parts.map(({ from, until }) => ({ from, until })), open: e.open };
  }

  /** Every entry, oldest first (the order they came in: who signed up first is first on the waiting list). */
  async entries() {
    return (await this.store.listGamenight()).map(({ id, data }) => shape(id, data)).sort((a, b) => a.id - b.id);
  }

  async setEvent(req, res) {
    const b = await this.readJson(req);
    const d = GameNight.read({ place: b.place, date: b.date ?? '', doors: b.doors ?? '', parts: Array.isArray(b.parts) ? b.parts : [{}, {}], open: b.open });
    const was = (await this.event()).open;
    await this.store.setMeta('gamenight_event', JSON.stringify(d));
    if (d.open !== was) console.log(JSON.stringify({ event: d.open ? 'gamenight_opened' : 'gamenight_closed' }));
    this.details = d;
    this.changed();
    this.json(res, 200, d);
  }

  async signUp(req, res) {
    const b = await this.readJson(req);
    // The trap, which people don't see. Edge's autofill filled the field once ("website", 13 Dec 2026) and a real
    // sign-up was thrown away. Now it is kept, marked suspect, and gets no mail until the admin sends it: a bot
    // costs the admin a delete, a person is never lost.
    const suspect = trapped(b);
    if (!(await this.event()).open) return this.json(res, 409, { error: 'closed' });
    const lastName = clean(b.lastName, 80);
    const firstName = clean(b.firstName, 80);
    const email = clean(b.email, 200).replace(INVISIBLE, '').toLowerCase();
    // A spectator chooses no part and takes no place: one entry, part 0 (Yoshi, 8 Dec 2026).
    const parts = b.role === 'watcher' ? [0] : Array.isArray(b.parts) ? [...new Set(b.parts)].sort() : [];
    if (!lastName) return this.json(res, 400, { error: 'lastName' });
    if (!firstName) return this.json(res, 400, { error: 'firstName' });
    if (!EMAIL.test(email)) return this.json(res, 400, { error: 'email' });
    if (b.role !== 'player' && b.role !== 'watcher') return this.json(res, 400, { error: 'role' });
    if (b.role === 'player' && (!parts.length || parts.some((p) => p !== 1 && p !== 2))) return this.json(res, 400, { error: 'parts' });
    // 13 or older, or an adult parent or guardian signs them up and comes along (Yoshi, 8 Dec 2026).
    if (b.age !== true) return this.json(res, 400, { error: 'age' });
    // Part 2 is 16+ (Yoshi, 9 Dec 2026): the page then asks "I'm 16 or older", and the server wants that tick too.
    if (b.role === 'player' && parts.includes(2) && b.age16 !== true) return this.json(res, 400, { error: 'age' });
    // The duplicate answer tells whether an address has signed up, so every try that gets this far counts, with
    // room for a family's typos (address enumeration).
    if (!this.lookups.hit(this.clientKey(req), 30)) return this.json(res, 429, { error: 'busy' });
    // One email address, one place per part (Yoshi: "1 e-mailadres per inschrijving mag er maximum 1 PC worden bijgebracht").
    const taken = (await this.entries()).filter((x) => x.email === email && x.status !== 'cancelled').map((x) => x.part);
    const again = parts.filter((p) => taken.includes(p));
    if (again.length) return this.json(res, 409, { error: 'duplicate', parts: again });
    // 15 an hour from one connection: a family, a club or a school behind one address all fit (13 Dec 2026, was 5).
    // Counted only here, after the checks, so a refused try doesn't use up a place.
    if (!this.signups.hit(this.clientKey(req), 15) || !this.daily.hit('all', 300)) return this.json(res, 429, { error: 'busy' });
    const at = new Date().toISOString();
    const out = [];
    try {
      for (const part of parts) {
        const token = randomBytes(18).toString('base64url');
        const entry = { lastName, firstName, email, part, role: b.role, status: 'received', lang: 'nl', at, ...(suspect ? { suspect: true } : {}) }; // Dutch only (Yoshi, 8 Dec 2026), the mails too
        const id = await this.store.addGamenight(entry, sha256(token));
        out.push({ id, token, part });
      }
    } catch (e) {
      // Both parts or neither: a part kept on its own would have no mail and no link, and a second try would
      // answer "already signed up" for it. The page says it didn't work, and the try can simply be repeated.
      for (const { id } of out) await this.store.deleteGamenight(id).catch(() => console.log(JSON.stringify({ event: 'gamenight_undo_failed', id })));
      throw e;
    }
    for (const { id, part } of out) console.log(JSON.stringify({ event: suspect ? 'gamenight_trap' : 'gamenight_signup', id, part, role: b.role }));
    this.changed();
    this.json(res, 200, { entries: out });
    // The mail that it came in (Yoshi, 8 Dec 2026), after the answer: a slow or failing mail never holds up the page.
    // Players only: a spectator needs no confirmation and gets no mail (Yoshi, 8 Dec 2026).
    if (b.role !== 'player') return;
    const ids = out.map(({ id }) => id);
    // Every way the mail doesn't go is logged with the entries' ids; the admin page shows "no sign-up mail" and
    // can send it (resendReceipt).
    const skip = suspect ? 'suspect' : !this.mailer?.ready ? 'mail_off' : !this.receipts.hit(email, 3) ? 'limit' : '';
    if (suspect && this.notify && this.mailer?.ready && this.caught.hit('all', 10)) {
      this.mailer.send([{ to: this.notify, ...suspectNotice({ firstName, lastName }, out.map((x) => x.part), `${this.site}/admin/#gamenight`) }]).catch(() => {});
    }
    if (skip) return console.log(JSON.stringify({ event: 'gamenight_receipt', ids, sent: false, why: skip }));
    // One link for both parts (Yoshi, 8 Dec 2026): it carries each entry's own secret, after the #.
    const link = `${this.site}/inschrijven/#mine=${out.map(({ id, token }) => `${id}.${token}`).join(',')}`;
    this.mailer.send([{ to: email, ...receivedMail({ firstName, role: b.role }, out.map((x) => x.part), await this.event(), link) }])
      .then(async ([ok]) => {
        if (ok) await Promise.all(ids.map((id) => this.store.updateGamenight(id, { receivedMail: new Date().toISOString() })));
        else console.log(JSON.stringify({ event: 'gamenight_receipt', ids, sent: false, why: 'failed' }));
        if (ok) this.changed();
      })
      .catch(() => console.log(JSON.stringify({ event: 'gamenight_receipt', ids, sent: false, why: 'error' })));
  }

  /**
   * The admin sends the sign-up mail again, or for the first time to an entry the trap kept: { id }. It goes to
   * that address, for all its parts still open, with a fresh link. Sending it is the admin's yes to a suspect
   * entry, so the mark comes off.
   */
  async resendReceipt(req, res) {
    const b = await this.readJson(req);
    if (!Number.isInteger(b.id) || b.id < 1) return this.json(res, 400, { error: 'id' });
    if (!this.mailer?.ready) return this.json(res, 503, { error: 'mail' });
    if (!this.resends.hit('all', 60)) return this.json(res, 429, { error: 'busy' });
    if (this.mailing) return this.json(res, 409, { error: 'busy' }); // a mailing is minting links: wait for it
    const all = await this.entries();
    const e = all.find((x) => x.id === b.id);
    if (!e || e.role !== 'player' || !e.part || e.status === 'cancelled') return this.json(res, 404, { error: 'Not found' });
    // Only the parts still waiting: a confirmed or declined part already had its own mail.
    const group = all.filter((x) => x.email === e.email && x.role === 'player' && x.part && x.status === 'received').sort((x, y) => x.part - y.part);
    if (!group.length) return this.json(res, 404, { error: 'Not found' });
    const [ok] = await this.mailer.send([{ to: e.email, ...receivedMail(e, group.map((x) => x.part), await this.event(), await this.linkFor(group)) }]);
    if (ok) for (const x of group) await this.store.updateGamenight(x.id, { receivedMail: new Date().toISOString(), suspect: false });
    console.log(JSON.stringify({ event: 'gamenight_receipt', ids: group.map((x) => x.id), sent: ok, why: 'admin' }));
    this.changed();
    this.json(res, ok ? 200 : 502, { ok });
  }

  /** The entry the request's secret opens, or null. The sign-up's own secret, or one of its mails'. */
  async opened(req, id) {
    const token = String(req.headers['x-gamenight-token'] || '');
    if (token.length < 20 || token.length > 64) return null;
    const row = await this.store.getGamenight(id);
    if (!row) return null;
    let ok = same(row.tokenHash, token);
    for (const h of Array.isArray(row.data.mailHashes) ? row.data.mailHashes : []) ok = same(h, token) || ok;
    return ok ? row : null;
  }

  /** The entry's own link: see what was sent, its status and the night's details, or cancel it. */
  async own(req, res, id) {
    const row = await this.opened(req, id);
    if (!row) return this.json(res, 404, { error: 'Not found' });
    if (req.method === 'DELETE') {
      await this.readJson(req);
      // Cancelled, not removed (Yoshi, 8 Dec 2026: "ik wil ook degene die geannuleerd hebben blijven zien"): the organiser
      // sees who dropped out; the address can sign up again, and the admin's delete still removes it.
      const was = shape(id, row.data);
      await this.store.updateGamenight(id, { status: 'cancelled', reply: 'no' });
      this.tellOrganiser(was);
      console.log(JSON.stringify({ event: 'gamenight_cancelled', id }));
      this.changed();
      return this.json(res, 200, { ok: true });
    }
    const { lastName, firstName, email, part, role, status, reply, at } = shape(id, row.data);
    this.json(res, 200, { lastName, firstName, email, part, role, status, reply, at, event: await this.public() });
  }

  /** "I'm coming" or "I can't come", from a confirmed entry: the second frees its place. */
  async reply(req, res, id) {
    const b = await this.readJson(req);
    const row = await this.opened(req, id);
    if (!row) return this.json(res, 404, { error: 'Not found' });
    if (b.answer !== 'yes' && b.answer !== 'no') return this.json(res, 400, { error: 'answer' });
    if (shape(id, row.data).status !== 'confirmed') return this.json(res, 409, { error: 'status' });
    const patch = b.answer === 'yes' ? { reply: 'yes' } : { reply: 'no', status: 'cancelled' };
    await this.store.updateGamenight(id, patch);
    if (b.answer === 'no') this.tellOrganiser(shape(id, row.data));
    console.log(JSON.stringify({ event: 'gamenight_reply', id, answer: b.answer }));
    this.changed();
    this.json(res, 200, { ok: true, ...patch });
  }

  /**
   * A mail to the organiser when a player cancels (Yoshi, 8 Dec 2026), so the next on the waiting list can
   * get the place soon. Only the first time an entry is cancelled, and at most 60 an hour in all.
   */
  tellOrganiser(e) {
    if (e.role !== 'player' || !e.part || e.status === 'cancelled' || !this.notify || !this.mailer?.ready || !this.notices.hit('all', 60)) return;
    this.mailer.send([{ to: this.notify, ...cancelledNotice(e, `${this.site}/admin/`) }]).catch(() => {});
  }

  /**
   * The night as a calendar file (Yoshi, 8 Dec 2026: "zet in mijn agenda"), for ?parts=1, 2 or 1,2. It holds
   * only what the page shows anyway: the date, the times, the place. Nothing about who asks.
   */
  async calendar(res, url) {
    const parts = [...new Set(String(url.searchParams.get('parts') || '1,2').split(',').map(Number))].filter((p) => p === 1 || p === 2).sort();
    const ics = calendarFile(await this.event(), parts.length ? parts : [1, 2], this.site);
    if (!ics) return this.json(res, 404, { error: 'Not found' });
    this.raw(res, 200, ics, { 'Content-Type': 'text/calendar; charset=utf-8', 'Content-Disposition': 'attachment; filename="brieltje-game-night.ics"', 'Cache-Control': 'no-store, no-transform' });
  }

  /** Every kind of mail, with made-up details, to one address the admin gives: to see them in a real mail program. */
  async testMail(req, res) {
    const b = await this.readJson(req);
    const to = typeof b.to === 'string' ? b.to.trim().toLowerCase() : '';
    if (!EMAIL.test(to) || to.length > 200) return this.json(res, 400, { error: 'email' });
    if (!this.mailer?.ready) return this.json(res, 503, { error: 'mail' });
    if (!this.tests.hit('all', 5)) return this.json(res, 429, { error: 'busy' });
    const night = await this.event();
    const e = { firstName: 'Sam', lastName: 'Voorbeeld', email: to, role: 'player', part: 1, status: 'confirmed' };
    const link = `${this.site}/inschrijven/`; // no entry behind it: the buttons open the page, nothing more
    const both = (kind) => [{ part: 1, kind }, { part: 2, kind }];
    const mails = [
      receivedMail(e, [1, 2], night, link),
      statusMail(e, both('confirmed'), night, link, this.site),
      statusMail(e, [{ part: 1, kind: 'confirmed' }, { part: 2, kind: 'waitlist' }], night, link, this.site),
      statusMail(e, both('waitlist'), night, link, this.site),
      statusMail(e, [{ part: 1, kind: 'promoted' }], night, link, this.site),
      statusMail(e, both('declined'), night, link, this.site),
      remindMail(e, [1, 2], night, link),
      cancelledNotice(e, `${this.site}/admin/`),
    ].map((m) => ({ to, ...m, subject: `[Test] ${m.subject}` }));
    const sent = (await this.mailer.send(mails)).filter(Boolean).length;
    console.log(JSON.stringify({ event: 'gamenight_testmail', sent }));
    this.json(res, 200, { ok: sent === mails.length, due: mails.length, sent });
  }

  async list(res) {
    const { due, invited } = await this.invitees();
    this.json(res, 200, { event: await this.event(), entries: await this.entries(), mail: this.mailer?.ready === true, invite: { due: due.length, sent: invited } });
  }

  /**
   * Who gets the invitation (Yoshi, 18 Dec 2026): everyone on the interest page (server/interest.mjs) who ticked
   * "Mail me zodra de ontmoeting gepland is" and hasn't had it yet, one per address, but not whoever signed up for
   * the night already (any status). `due`: [{ email, name, ids }]; `invited`: the addresses mailed before.
   */
  async invitees() {
    const signed = new Set((await this.store.listGamenight()).map(({ data }) => String(data?.email ?? '').toLowerCase()));
    const rows = (await this.store.listInterest())
      .map(({ id, data }) => ({ id, data, email: String(data?.email ?? '').trim().toLowerCase() }))
      .filter((r) => r.data?.updates === true && EMAIL.test(r.email))
      .sort((x, y) => x.id - y.id);
    const done = new Set(rows.filter((r) => r.data.invitedAt).map((r) => r.email));
    const byMail = new Map();
    for (const r of rows) {
      if (done.has(r.email) || signed.has(r.email)) continue;
      if (byMail.has(r.email)) byMail.get(r.email).ids.push(r.id);
      else byMail.set(r.email, { email: r.email, name: String(r.data.name ?? ''), ids: [r.id] });
    }
    return { due: [...byMail.values()], invited: done.size };
  }

  /** The invitation, with made-up details, to one address the admin gives: to see it in a real mail program. */
  async inviteTest(req, res) {
    const b = await this.readJson(req);
    const to = typeof b.to === 'string' ? b.to.trim().toLowerCase() : '';
    if (!EMAIL.test(to) || to.length > 200) return this.json(res, 400, { error: 'email' });
    if (!this.mailer?.ready) return this.json(res, 503, { error: 'mail' });
    if (!this.tests.hit('all', 5)) return this.json(res, 429, { error: 'busy' });
    const m = inviteMail({ name: 'Sam' }, await this.event(), this.site);
    const [ok] = await this.mailer.send([{ to, ...m, subject: `[Test] ${m.subject}` }]);
    console.log(JSON.stringify({ event: 'gamenight_invite_test', ok }));
    this.json(res, ok ? 200 : 502, { ok, due: 1, sent: ok ? 1 : 0 });
  }

  /**
   * The invitation to the interest list: { expect } must be the number the admin saw (so a double press, or a list
   * that changed in between, sends nothing). Each address gets it once: its sign-ups are marked invitedAt.
   */
  async invite(req, res) {
    const b = await this.readJson(req);
    if (!this.mailer?.ready) return this.json(res, 503, { error: 'mail' });
    const { due } = await this.invitees();
    if (!Number.isInteger(b.expect) || b.expect !== due.length) return this.json(res, 409, { error: 'changed', due: due.length });
    if (!due.length) return this.json(res, 200, { ok: true, due: 0, sent: 0 });
    const night = await this.event();
    const ok = await this.mailer.send(due.map((x) => ({ to: x.email, ...inviteMail(x, night, this.site) })));
    const at = new Date().toISOString();
    let sent = 0;
    for (let i = 0; i < due.length; i++) {
      if (!ok[i]) continue;
      sent++;
      for (const id of due[i].ids) await this.store.updateInterest(id, { invitedAt: at });
    }
    console.log(JSON.stringify({ event: 'gamenight_invite', due: due.length, sent }));
    this.json(res, 200, { ok: sent === due.length, due: due.length, sent });
  }

  /** The admin sets the status of chosen entries: { ids: [..], status }. */
  async setStatus(req, res) {
    const b = await this.readJson(req);
    const ids = Array.isArray(b.ids) ? [...new Set(b.ids)] : [];
    if (!ids.length || ids.length > MAX_IDS || ids.some((x) => !Number.isInteger(x) || x < 1)) return this.json(res, 400, { error: 'ids' });
    if (!STATUSES.includes(b.status)) return this.json(res, 400, { error: 'status' });
    let n = 0;
    for (const id of ids) {
      if (!(await this.store.getGamenight(id))) continue;
      // A new status starts its reply afresh (a cancelled one confirmed again is asked again).
      await this.store.updateGamenight(id, { status: b.status, suspect: false, ...(b.status === 'confirmed' ? {} : { reply: '' }) }); // a status from the admin: checked, no longer suspect
      n++;
    }
    console.log(JSON.stringify({ event: 'gamenight_status', status: b.status, n }));
    this.changed();
    this.json(res, 200, { ok: true, n });
  }

  /** The link of a mail about some entries of one address: each entry's own fresh secret, after the #. */
  async linkFor(entries) {
    const pairs = [];
    for (const e of entries) pairs.push(await this.mint(e.id));
    return `${this.site}/inschrijven/#mine=${pairs.join(',')}`;
  }

  /** The entries grouped per address, each group ordered by part. */
  static perAddress(entries) {
    const groups = new Map();
    for (const e of entries) groups.set(e.email, [...(groups.get(e.email) ?? []), e]);
    return [...groups.values()].map((g) => g.sort((a, b) => a.part - b.part));
  }

  /**
   * Mails everyone whose status changed since their last mail: confirmed, waiting list or declined.
   * One mail per address for all its parts that changed (Yoshi, 8 Dec 2026).
   */
  async mailStatus(req, res) {
    await this.readJson(req);
    if (!this.mailer?.ready) return this.json(res, 503, { error: 'mail' });
    if (this.mailing) return this.json(res, 409, { error: 'busy' });
    this.mailing = true;
    try {
      const due = (await this.entries()).filter((e) => e.part && e.role === 'player' && MAILED.includes(e.status) && e.mailed !== e.status);
      const list = GameNight.perAddress(due);
      const night = await this.event();
      const messages = [];
      for (const g of list) {
        // Confirmed after a waiting-list mail: a place came free.
        const items = g.map((e) => ({ part: e.part, kind: e.status === 'confirmed' && e.mailed === 'waitlist' ? 'promoted' : e.status }));
        messages.push({ to: g[0].email, ...statusMail(g[0], items, night, await this.linkFor(g), this.site) });
      }
      const ok = await this.mailer.send(messages);
      let sent = 0;
      for (let i = 0; i < list.length; i++) if (ok[i]) { sent++; for (const e of list[i]) await this.store.updateGamenight(e.id, { mailed: e.status }); }
      const failed = list.filter((_, i) => !ok[i]).flatMap((g) => g.map((e) => e.id));
      console.log(JSON.stringify({ event: 'gamenight_mailed', due: list.length, sent, ...(failed.length ? { failed } : {}) }));
      this.changed();
      this.json(res, 200, { ok: sent === list.length, due: list.length, sent });
    } finally {
      this.mailing = false;
    }
  }

  /** A fresh secret for a mail's link to one entry; the last four stay valid. */
  async mint(id) {
    const token = randomBytes(18).toString('base64url');
    const row = await this.store.getGamenight(id);
    const hashes = [...(Array.isArray(row?.data.mailHashes) ? row.data.mailHashes : []), sha256(token)].slice(-4);
    await this.store.updateGamenight(id, { mailHashes: hashes });
    return `${id}.${token}`;
  }

  /**
   * Asks everyone confirmed who hasn't answered yet whether they are still coming: one mail per address,
   * with one link that opens each of its parts (Yoshi, 8 Dec 2026: "1 knop, voor beide delen").
   */
  async remind(req, res) {
    await this.readJson(req);
    if (!this.mailer?.ready) return this.json(res, 503, { error: 'mail' });
    if (this.mailing) return this.json(res, 409, { error: 'busy' });
    this.mailing = true;
    try {
      const now = Date.now();
      const due = (await this.entries()).filter((e) => e.part && e.role === 'player' && e.status === 'confirmed' && !e.reply && !(now - Date.parse(e.asked || 0) < REMIND_AGAIN_MS));
      const night = await this.event();
      const list = GameNight.perAddress(due);
      const messages = [];
      for (const g of list) messages.push({ to: g[0].email, ...remindMail(g[0], g.map((e) => e.part), night, await this.linkFor(g)) });
      const ok = await this.mailer.send(messages);
      const at = new Date().toISOString();
      let sent = 0;
      for (let i = 0; i < list.length; i++) if (ok[i]) { sent++; for (const e of list[i]) await this.store.updateGamenight(e.id, { asked: at }); }
      const failed = list.filter((_, i) => !ok[i]).flatMap((g) => g.map((e) => e.id));
      console.log(JSON.stringify({ event: 'gamenight_reminded', due: list.length, sent, ...(failed.length ? { failed } : {}) }));
      this.changed();
      this.json(res, 200, { ok: sent === list.length, due: list.length, sent });
    } finally {
      this.mailing = false;
    }
  }
}
