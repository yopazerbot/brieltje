// The host's evening survives a restart (Yoshi, 12 Dec 2026: the LAN night "needs to be super stable"). The host's
// state (server/host.mjs) lived only in memory: a restart in the middle of the evening (a crash, a deploy, the computer)
// lost the evening's scoreboard, the teams, the programme and where it stood, the awards, the mutes and the door lock.
//
// Now it is kept in the store's meta table (one row, EVENING_KEY; web/.data/store.json locally, the database on Railway):
// looked at every SAVE_MS and written when it changed, so at most a few seconds are lost. At start it is taken back only
// when the host's last game started less than KEEP_MS ago: the next evening starts clean. KEEP_MS after the host's last
// game the hosted evening ends, in memory too (`hosted` off): the copy is emptied, and nothing is written again until the
// host starts a game again. Without that, one hosted game kept every later visitor's name in the store for good.
//
// Only a hosted evening is kept (Yoshi, 12 Dec 2026): while the host has started a game from the host page (`hosted`).
// On an ordinary day nothing is written, a copy still there is emptied, and a restart starts clean, as before: a name
// joining outside a hosted evening never keeps a copy alive. The host's "new evening" (reset) clears it all (host.mjs)
// and, `hosted` off, empties the copy at once. Taken back, the lists keep their newest NAMES names.
//
// What is kept: names, points, wins, games played, teams, the programme, tonight's awards, mutes, who was let in, the
// door lock. No address, no session, nothing a page sent but its name. A freeze and a countdown are not kept: after a
// restart nobody stands frozen and nothing starts by itself.

import { EVENING_TEAMS } from './host.mjs';

export const EVENING_KEY = 'host_evening';
export const KEEP_MS = 8 * 3600_000;
export const SAVE_MS = 3000;
const NAMES = 500; // the most names any list holds when taken back: the newest (a Set and a table keep the order they were added in)

const table = () => Object.create(null);
const names = (v) => (Array.isArray(v) ? v.filter((n) => typeof n === 'string' && n.length <= 40).slice(-NAMES) : []);
const count = (v) => (Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0);

/** The part of the host's state an evening keeps (a plain object). */
export function eveningOf(h) {
  return {
    locked: h.locked, admitted: [...h.admitted], evening: [...h.evening], muted: [...h.muted], chatOff: h.chatOff,
    teamCount: h.teamCount, teams: { ...h.teams }, programme: h.programme, nextIndex: h.nextIndex,
    scores: { ...h.scores }, teamPoints: h.teamPoints, history: h.history, awards: h.awards,
    starts: h.starts, marks: h.marks, markN: h.markN, hosted: h.hosted, hostedAt: h.hostedAt,
  };
}

/** Saved evening `e` back into host `h`, each part checked (a damaged row restores what is sound and nothing else). */
export function restore(h, e) {
  if (!e || typeof e !== 'object') return;
  h.locked = e.locked === true;
  h.admitted = new Set(names(e.admitted));
  h.evening = new Set(names(e.evening));
  h.muted = new Set(names(e.muted));
  h.chatOff = e.chatOff === true;
  h.teamCount = [0, 2, 3, 4].includes(e.teamCount) ? e.teamCount : 0;
  h.teams = table();
  for (const [n, i] of Object.entries(e.teams ?? {}).slice(-NAMES)) if (Number.isInteger(i) && i >= 0 && i < EVENING_TEAMS.length) h.teams[n] = i;
  h.scores = table();
  for (const [n, s] of Object.entries(e.scores ?? {}).slice(-NAMES)) if (s && typeof s === 'object') h.scores[n] = { points: count(s.points), wins: count(s.wins), played: count(s.played) };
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
  h.hostedAt = count(e.hostedAt);
}

/** Keeps host `h`'s evening in `store` (getMeta, setMeta). `now`: the clock (tests). */
export class EveningKeeper {
  constructor(h, store, now = () => Date.now()) {
    Object.assign(this, { h, store, now });
    this.last = null; // the evening as last written (or taken back), to write only a change
    this.savedAt = 0; // when (0: nothing of ours in the store)
    this.timer = null;
  }

  /** At start: the saved evening taken back when it is a hosted one whose last game is less than KEEP_MS old, else emptied. Then looked at every SAVE_MS. */
  async load() {
    let row = null;
    try {
      row = JSON.parse((await this.store.getMeta(EVENING_KEY)) || 'null');
    } catch {
      row = null; // a damaged row: a clean evening
    }
    const t = this.now();
    const since = Number.isFinite(row?.evening?.hostedAt) && row.evening.hostedAt > 0 ? row.evening.hostedAt : row?.at;
    if (row && Number.isFinite(row.at) && t - row.at < KEEP_MS && t - since < KEEP_MS && row.evening?.hosted === true) {
      restore(this.h, row.evening);
      this.h.hostedAt ||= row.at;
      this.savedAt = row.at;
      console.log(JSON.stringify({ event: 'host_evening_restored', players: Object.keys(this.h.scores).length, games: this.h.history.length }));
    } else if (row) await this.write('');
    this.last = JSON.stringify(eveningOf(this.h));
    this.timer = setInterval(() => this.check(), SAVE_MS);
    this.timer.unref?.();
  }

  /**
   * Every SAVE_MS: written when it changed, during a hosted evening only (else a copy there is emptied). KEEP_MS after the
   * host's last game the hosted evening ends (endHosted). Settles once that write is done.
   */
  check() {
    try {
      const h = this.h;
      if (h.hosted && !h.hostedAt) h.hostedAt = this.now(); // hosted, but since when unknown: from now
      if (h.hosted && this.now() - h.hostedAt >= KEEP_MS) this.endHosted();
      if (!h.hosted) return this.forget();
      const now = JSON.stringify(eveningOf(h));
      if (now !== this.last) return this.save(now);
    } catch (e) {
      console.error(JSON.stringify({ event: 'host_evening_failed', error: String(e?.message ?? e).slice(0, 200) }));
    }
    return Promise.resolve();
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

  /** Now (the host's new evening: `hosted` is off, so the copy is emptied at once and never comes back after a restart). */
  saveNow() {
    this.last = null;
    return this.check();
  }

  /** KEEP_MS after the host's last game: the hosted evening is over, in memory too; free play is no longer calm. */
  endHosted() {
    const was = this.h.calm?.();
    this.h.hosted = false;
    this.h.hostedAt = 0;
    console.log(JSON.stringify({ event: 'host_evening_ended' }));
    if (was !== undefined) this.h.calmChanged?.(was);
  }

  /** Not a hosted evening: nothing kept. A copy of ours still in the store is emptied, once. */
  forget() {
    this.last = null; // the evening is written whole once the host starts one
    if (!this.savedAt) return Promise.resolve();
    this.savedAt = 0;
    return this.write('').catch(() => {});
  }

  save(text) {
    this.last = text;
    this.savedAt = this.now();
    return this.write(`{"at":${this.savedAt},"evening":${text}}`).catch(() => {});
  }

  async write(value) {
    try {
      await this.store.setMeta(EVENING_KEY, value);
    } catch (e) {
      console.error(JSON.stringify({ event: 'host_evening_failed', error: String(e?.message ?? e).slice(0, 200) }));
    }
  }

  stop() {
    clearInterval(this.timer);
  }
}
