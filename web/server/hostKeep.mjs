// The host's evening survives a restart (Yoshi, 12 Dec 2026: the LAN night "needs to be super stable"). The host's
// state (server/host.mjs) lived only in memory: a restart in the middle of the evening (a crash, a deploy, the computer)
// lost the evening's scoreboard, the teams, the programme and where it stood, the awards, the mutes and the door lock.
//
// Now it is kept in the store's meta table (one row, EVENING_KEY; web/.data/store.json locally, the database on Railway):
// looked at every SAVE_MS and written when it changed, so at most a few seconds are lost, and always taken back at start.
//
// Kept until the organiser deletes it (Yoshi, 12 Dec 2026: "Don't include the data retention stuff. The player names can
// be kept as long as until I delete them."): no time-based forgetting, on an ordinary day as on a hosted evening. The
// host's "New evening" (reset, host.mjs) is how: it clears the evening (those playing now keep their team) and the cleared
// evening is written at once. Taken back, each list holds at most NAMES names, the
// newest: a bound against abuse, far above any real evening.
//
// What is kept: the scoreboard (the names of those who finished a game or fought in a won round of free play, their
// points, wins and games played, the games' winners and awards), what they did in the team games (their tags, assists and
// time in them: evenTeams.mjs), the teams (outside a hosted evening only of those playing
// now: host.mjs left; during one, everyone dealt until "Start a new evening"), the mutes, the door lock and its own list,
// the programme, the zombies' clothes. Not who merely joined. No address, no session, nothing a page sent but its name. A freeze and a countdown are not kept: after a
// restart nobody stands frozen and nothing starts by itself.

import { CLOTHES } from '../shared/crews.mjs';
import { EVENING_TEAMS } from './host.mjs';
import { Form } from './evenTeams.mjs';
import { storedJson } from './storedJson.mjs';

export const EVENING_KEY = 'host_evening';
export const SAVE_MS = 3000;
/** Older than this (24 h), a saved row's guests come off the lock's list (a guest's session lasts 12 hours at most) */
export const GUEST_STALE_MS = 24 * 3600_000;
const NAMES = 5000; // the most names any list holds when taken back, the newest (a Set and a table keep the order they were added in): only a bound against abuse

const table = () => Object.create(null);
const names = (v) => (Array.isArray(v) ? v.filter((n) => typeof n === 'string' && n.length <= 40).slice(-NAMES) : []);
const count = (v) => (Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0);

/** The part of the host's state an evening keeps (a plain object). */
export function eveningOf(h) {
  return {
    locked: h.locked, admitted: [...h.admitted], lockGuests: [...h.lockGuests], lockAt: Object.fromEntries(h.lockAt), lockAny: [...h.lockAny], muted: [...h.muted], chatOff: h.chatOff, churchShut: h.churchShut,
    teamCount: h.teamCount, teams: { ...h.teams }, programme: h.programme, nextIndex: h.nextIndex,
    helpOff: h.helpOff,
    scores: { ...h.scores }, teamPoints: h.teamPoints, history: h.history, awards: h.awards, form: { ...h.form.rows }, evenDue: h.evenDue,
    starts: h.starts, marks: h.marks, markN: h.markN, hosted: h.hosted, hostedAt: h.hostedAt, clothes: h.clothes,
  };
}

/**
 * Saved evening `e` back into host `h`, each part checked (a damaged row restores what is sound and nothing else). `stale`:
 * the row is older than GUEST_STALE_MS, so the guests on the lock's list go (their sessions are over, their names free).
 */
export function restore(h, e, stale = false, at = 0) {
  if (!e || typeof e !== 'object') return;
  h.locked = e.locked === true;
  // The current lock's own list (host.mjs shut), only while locked. A row from before `lockGuests` was kept: every name
  // on it is taken for a guest.
  h.admitted = h.locked ? new Set(names(e.admitted)) : new Set();
  h.lockGuests = new Set(Array.isArray(e.lockGuests) ? names(e.lockGuests).filter((n) => h.admitted.has(n)) : h.admitted);
  // When each was put on it (host.mjs passes); a row from before: when it was written.
  h.lockAt = new Map();
  for (const n of h.admitted) {
    const t = e.lockAt?.[n];
    h.lockAt.set(n, Number.isFinite(t) && t > 0 ? t : at);
  }
  h.lockAny = new Set(Array.isArray(e.lockAny) ? names(e.lockAny).filter((n) => h.lockGuests.has(n)) : []);
  if (stale) {
    for (const n of h.lockGuests) {
      h.admitted.delete(n);
      h.lockAt.delete(n);
    }
    h.lockGuests = new Set();
    h.lockAny = new Set();
  }
  h.muted = new Set(names(e.muted));
  h.chatOff = e.chatOff === true;
  h.churchShut = e.churchShut === true;
  h.teamCount = [0, 2, 3, 4].includes(e.teamCount) ? e.teamCount : 0;
  h.teams = table();
  for (const [n, i] of Object.entries(e.teams ?? {}).slice(-NAMES)) if (Number.isInteger(i) && i >= 0 && i < EVENING_TEAMS.length) h.teams[n] = i;
  h.scores = table();
  for (const [n, s] of Object.entries(e.scores ?? {}).slice(-NAMES)) if (s && typeof s === 'object') h.scores[n] = { points: count(s.points), wins: count(s.wins), played: count(s.played) };
  h.form = new Form();
  for (const [n, r] of Object.entries(e.form ?? {}).slice(-NAMES)) if (r && typeof r === 'object') h.form.rows[n] = { tags: count(r.tags), assists: count(r.assists), ms: count(r.ms) };
  h.evenDue = e.evenDue === true;
  h.helpOff = e.helpOff === true; // none in a row from before it: on
  h.teamPoints = Array.isArray(e.teamPoints) && e.teamPoints.length === 4 ? e.teamPoints.map(count) : [0, 0, 0, 0];
  h.history = Array.isArray(e.history) ? e.history.filter((x) => x && typeof x.kind === 'string').slice(-50).map((x) => ({ kind: x.kind, at: count(x.at), winners: names(x.winners) })) : [];
  h.awards = Array.isArray(e.awards) ? e.awards.filter((a) => a && Array.isArray(a.list)).slice(-30) : [];
  // The host's spots first: the programme and the starts may name them (host.mjs startRef).
  h.marks = Array.isArray(e.marks) ? e.marks.filter((m) => m && typeof m.id === 'string' && Number.isFinite(m.x) && Number.isFinite(m.z)).slice(-12) : [];
  h.markN = count(e.markN);
  const blue = h.startRef(e.starts?.blue);
  const red = h.startRef(e.starts?.red);
  if (blue && red) h.starts = { blue, red };
  h.programme = Array.isArray(e.programme) ? e.programme.slice(0, 20).map((x) => h.entry(x)).filter(Boolean) : [];
  h.nextIndex = Math.min(count(e.nextIndex), h.programme.length);
  h.hosted = e.hosted === true;
  h.clothes = CLOTHES.includes(e.clothes) ? e.clothes : 'waves'; // none in a row from before them
  // Outside a hosted evening a team holds only who plays (Host.left): the names taken back go as if they left now,
  // so one who never comes back after a restart is forgotten LEFT_MS later, as the privacy page says.
  if (!h.hosted && h.leaving) for (const n of Object.keys(h.teams)) h.leaving.set(n, Date.now());
  h.hostedAt = Number.isFinite(e.hostedAt) && e.hostedAt > 0 ? e.hostedAt : 0; // none (an older row): from when it was written (load)
}

/** ms: a write the store hasn't answered by then counts as failed (written again at the next look). */
const WRITE_MS = 15_000;

/**
 * Keeps host `h`'s evening in `store` (getMeta, setMeta). `now`: the clock (tests). One write at a time: a change while
 * one is on its way is written after it (only the newest). A failed write is tried again at the next look (SAVE_MS).
 */
export class EveningKeeper {
  constructor(h, store, now = () => Date.now(), { writeMs = WRITE_MS } = {}) {
    Object.assign(this, { h, store, now, writeMs });
    this.last = null; // the evening as last written (or taken back), to write only a change
    this.timer = null;
    this.pending = null; // the evening to write once the write on its way is done
    this.writing = null; // the writes on their way (drain), settling once the last is done
  }

  /** At start: the saved evening taken back, however old (a damaged one: a clean evening). Then looked at every SAVE_MS. */
  async load() {
    const row = await storedJson(this.store, EVENING_KEY, null); // a damaged row: a clean evening; an error of the store stops the start
    if (row && typeof row.evening === 'object' && row.evening) {
      restore(this.h, row.evening, !(Number.isFinite(row.at) && this.now() - row.at <= GUEST_STALE_MS), Number.isFinite(row.at) ? row.at : 0);
      if (this.h.hosted && !this.h.hostedAt) this.h.hostedAt = Number.isFinite(row.at) ? row.at : this.now();
      console.log(JSON.stringify({ event: 'host_evening_restored', players: Object.keys(this.h.scores).length, games: this.h.history.length }));
    }
    this.last = JSON.stringify(eveningOf(this.h));
    // A row from before the visitor list was dropped still holds it (`evening`: every name that joined): written back at
    // once without it, so those names leave the store.
    if (row?.evening && typeof row.evening === 'object' && 'evening' in row.evening) await this.save(this.last);
    this.timer = setInterval(() => this.check(), SAVE_MS);
    this.timer.unref?.();
  }

  /** Every SAVE_MS: written when it changed. Settles once that write (or the one on its way) is done. */
  check() {
    try {
      const now = JSON.stringify(eveningOf(this.h));
      if (now !== this.last) return this.save(now);
    } catch (e) {
      console.error(JSON.stringify({ event: 'host_evening_failed', error: String(e?.message ?? e).slice(0, 200) }));
    }
    return this.writing ?? Promise.resolve();
  }

  /**
   * The process stops (server.mjs: SIGTERM, or a tick stuck): the evening as it is now, written, waited for at most `ms`.
   * On the database the write takes a round trip; without the wait the process could end first and lose the last
   * seconds. Never longer than `ms`: a store that doesn't answer doesn't hold up the stop.
   */
  flush(ms = 2000) {
    let timer;
    const late = new Promise((done) => {
      timer = setTimeout(() => done('late'), ms);
      timer.unref?.();
    });
    return Promise.race([this.check().then(() => 'written'), late]).finally(() => clearTimeout(timer));
  }

  /** Now (the host's new evening: the cleared evening written at once, so a restart never brings the old one back). */
  saveNow() {
    this.last = null;
    return this.check();
  }

  save(text) {
    this.last = text;
    this.pending = text;
    this.writing ??= this.drain();
    return this.writing;
  }

  /** The writes, one after the other, until nothing waits. A failed one: `last` let go, so the next look writes it again. */
  async drain() {
    try {
      while (this.pending !== null) {
        const text = this.pending;
        this.pending = null;
        if (!(await this.write(`{"at":${this.now()},"evening":${text}}`)) && this.last === text) this.last = null;
      }
    } finally {
      this.writing = null;
    }
  }

  /** One row written: true once the store said so, false on an error or no answer within writeMs. */
  async write(value) {
    let timer;
    try {
      await Promise.race([
        this.store.setMeta(EVENING_KEY, value),
        new Promise((_, fail) => {
          timer = setTimeout(() => fail(new Error('no answer from the store')), this.writeMs);
          timer.unref?.();
        }),
      ]);
      return true;
    } catch (e) {
      console.error(JSON.stringify({ event: 'host_evening_failed', error: String(e?.message ?? e).slice(0, 200) }));
      return false;
    } finally {
      clearTimeout(timer);
    }
  }

  stop() {
    clearInterval(this.timer);
  }
}
