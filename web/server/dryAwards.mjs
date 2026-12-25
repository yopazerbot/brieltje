// Dry awards at the end of a game (a tick under the host page's Part 2 (16+), server/part2.mjs): "Biggest camper", "Bullet
// magnet", "Most often hit by their own team". On the hall's screen and, after a team game, on every player's page, in
// Dutch and in English (public/admin/hall.js, src/i18n.ts: award.<id>).
//
// What they are and what they never are:
// - Teasing about what somebody did in this game, and always for having the most of something. Never for being bad at the
//   game (no aim, no fewest tags), never about how somebody looks or who they are. Nobody gets two.
// - All of it from the server's own counts of this one game: where people stood, their shots, the hits and the downs it
//   decided. No page sends anything for them. The counts are gone with the game; the names and the numbers shown stay on
//   the evening's board, as the other awards do (server/host.mjs).
// - Which ones are shown: those furthest over what is usual for them, so it is what stood out in this game. One that was
//   given earlier in the evening counts for half, one given twice for a third, so the evening has them all. A number under
//   its `from` gives nothing. What is usual comes from whole games played on this code by scripted players
//   (tools/dev/match_sim.mjs --awards): the middle of what the most of it was in a game.

/** Shown at most. After a team game the first place is for the game's own first award (server/awards.mjs). */
export const DRY_MOST = 4;
/** m: from where somebody stopped, still "on the same spot"; m in a second further than anybody walks (a seat, a respawn). */
const SPOT_M = 6, STEP_M = 5;

/**
 * Each award: `n`, the number behind it from a player's counts (0: none); `from`, the least it is given for; `usual`, what
 * nobody looks up from, for each kind of game it is for ('flag': Attack and defend as well); `least`: the smaller the
 * number, the more it stands out.
 */
export const DRY = {
  camper: { n: (r) => Math.round(r.stay / 1000), from: 45, usual: { teams: 100, flag: 80, zombies: 150 } },
  tourist: { n: (r) => Math.round(r.far / 10) * 10, from: 700, usual: { teams: 1000, flag: 1700, zombies: 1850 } },
  magnet: { n: (r) => r.got, from: 15, usual: { teams: 36, flag: 37 } },
  ammo: { n: (r) => r.shots, from: 150, usual: { teams: 300, flag: 540 } },
  flyer: { n: (r) => r.downs, from: 6, usual: { teams: 11, flag: 13 } },
  brief: { n: (r) => (Number.isFinite(r.brief) ? Math.max(1, Math.round(r.brief / 1000)) : 0), from: 1, upTo: 5, usual: { teams: 3, flag: 2.5 }, least: true },
  project: { n: (r) => Math.max(0, ...r.by.values()), from: 4, usual: { teams: 6, flag: 6 } },
  ownTarget: { n: (r) => r.ownGot, from: 3, usual: { teams: 6, flag: 6 } },
  ownFire: { n: (r) => r.ownHits, from: 4, usual: { teams: 9, flag: 9 } },
  snack: { n: (r) => r.caught, from: 2, usual: { zombies: 2 } },
  customer: { n: (r) => r.bought, from: 5, usual: { zombies: 9 } },
  helpdesk: { n: (r) => r.helped, from: 2, usual: { zombies: 2 } },
};

const fresh = (key) => ({ key, stay: 0, far: 0, shots: 0, hits: 0, got: 0, downs: 0, brief: Infinity, by: new Map(), ownHits: 0, ownGot: 0, caught: 0, bought: 0, helped: 0, up: 0, last: null, spot: null });

/** What one game is counted by, from its begin to its end (server/modes.mjs state.dry; one for each of a duel's rooms). */
export class DryCounts {
  constructor() {
    this.rows = new Map();
    this.at = -Infinity;
  }

  /** `name`'s counts; `key`: the session under the name (another one starts at nought). */
  row(name, key = null) {
    let r = this.rows.get(name);
    if (!r || (key && r.key && r.key !== key)) this.rows.set(name, (r = fresh(key)));
    r.key ??= key;
    return r;
  }

  shot(name) {
    this.row(name).shots++;
  }
  /** The server took a hit of `by` on `name`. */
  hit(by, name) {
    this.row(by).hits++;
    this.row(name).got++;
  }
  /** `by` of the other team brought `name` down. */
  down(by, name) {
    const r = this.row(name);
    r.by.set(by, (r.by.get(by) ?? 0) + 1);
  }

  /** Every tick of the game: who is up and for how long, and once a second where they stand (`players`: Game.players). */
  tick(players, now) {
    const sample = now - this.at >= 1000;
    if (sample) this.at = now;
    for (const [name, p] of players) {
      if (p.guard || !p.state) continue;
      const r = this.row(name, p.key);
      if (!p.alive || p.drop || p.state.chute) {
        if (r.up && !p.alive) {
          r.downs++;
          r.brief = Math.min(r.brief, now - r.up);
        }
        r.up = 0;
        r.last = r.spot = null;
        continue;
      }
      r.up ||= now;
      if (!sample) continue;
      const { x, z } = p.state;
      const step = r.last ? Math.hypot(x - r.last.x, z - r.last.z) : 0;
      if (step < STEP_M) r.far += step;
      r.last = { x, z };
      if (!r.spot || Math.hypot(x - r.spot.x, z - r.spot.z) > SPOT_M) r.spot = { x, z, t: now };
      else r.stay = Math.max(r.stay, now - r.spot.t);
    }
  }

  /** Hits on one's own team (server/modes.mjs state.own, hardcore rules): name -> { hits, got }. */
  own(rows) {
    for (const [name, o] of rows ?? []) Object.assign(this.row(name), { ownHits: o.hits, ownGot: o.got });
  }
  /** A Zombies game's own counts (server/zombies.mjs): times caught, team-mates helped up, things bought at the stall. */
  zombies(z) {
    for (const [name, n] of Object.entries(z?.downs ?? {})) this.row(name).caught += n;
    for (const [name, n] of Object.entries(z?.helps ?? {})) this.row(name).helped += n;
    for (const [name, list] of z?.stall?.bought ?? []) this.row(name).bought += list.reduce((s, n) => s + n, 0);
  }
}

/**
 * The awards of a game that ended: at most `most`, of `kind` 'teams', 'flag' or 'zombies', from `rows`
 * ([name, counts], several rooms' together), for people still `here`, none for who has one already (`taken`). `before`:
 * how often each was given this evening (id -> times), and what this gives is added to it. Returns [{ id, name, n, by? }], what stood out most first.
 */
export function dryAwards(kind, rows, { here = null, taken = [], before = new Map(), most = DRY_MOST } = {}) {
  const list = [...rows].filter(([name]) => !here || here.has(name));
  const given = new Set(taken);
  const out = [];
  const open = Object.keys(DRY).filter((id) => DRY[id].usual[kind]);
  while (out.length < most) {
    let best = null;
    for (const id of open) {
      const a = DRY[id];
      for (const [name, r] of list) {
        if (given.has(name)) continue;
        const n = a.n(r);
        if (!(n >= a.from) || n > (a.upTo ?? Infinity)) continue;
        const score = (a.least ? a.usual[kind] / n : n / a.usual[kind]) / (1 + (before.get(id) ?? 0));
        if (!best || score > best.score || (score === best.score && name < best.name)) best = { id, name, n, score, r };
      }
    }
    if (!best) break;
    const { id, name, n, r } = best;
    given.add(name);
    open.splice(open.indexOf(id), 1);
    out.push({ id, name, n, ...(id === 'project' ? { by: [...r.by].sort((a, b) => b[1] - a[1])[0][0] } : {}) });
  }
  for (const { id } of out) before.set(id, (before.get(id) ?? 0) + 1);
  return out;
}
