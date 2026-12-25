// Hearts to find all over the map (Yoshi, 25 Dec 2026: "And there should be some health up hearts across the map to
// incentivize people to wander around"). As GTA's islands had theirs, in quiet corners off the road: each gives health, and
// whoever is whole already gets it on top of a whole one. A taken one comes back later and somewhere else, so walking about
// finds more of them than waiting does. The places: shared/hearts.json, from tools/hearts.mjs, which walks to each.
//
// Together the server lays them and gives them (server/hearts.mjs); a page alone does the same with this class. No page
// says it took one.

/**
 * `health` each gives, up to `whole`, what is left over on top, `extra` at most. `up` lie at a time; `backMs` after one was
 * taken another lies elsewhere, `apart` m from it or more, and `away` m from everybody where that can be: none appears
 * before your eyes. Taken within `reach` m of it across, with your feet from `under` m below to `over` m above its floor.
 * `easy`: so many of those near a start (`by`) lie there always, or again `backMs` after the last of them was taken, so
 * whoever comes in meets one soon. `zombies`: so many a wave in the Zombies game, for health only, never on top (0: none).
 */
export const HEARTS = { health: 25, whole: 100, extra: 50, up: 24, backMs: 240_000, apart: 80, away: 45, reach: 1.15, under: 0.7, over: 1.3, easy: { church: 2, house: 1, sparrenhof: 1 }, zombies: 1 };

/** What a heart makes of `hp` with `extra` on top; `most`: how much may be on top. Null when it gives nothing. */
export function heal(hp, extra = 0, most = HEARTS.extra) {
  if (!(hp > 0) || (hp >= HEARTS.whole && extra >= most)) return null;
  const up = Math.min(HEARTS.health, Math.max(0, HEARTS.whole - hp));
  return { hp: hp + up, extra: Math.max(extra, Math.min(most, extra + HEARTS.health - up)) };
}

/** `amount` of damage to someone with `extra` on top: that goes first. What stays of it, and what is left for the health. */
export function soak(extra, amount) {
  const took = Math.min(extra || 0, Math.max(0, amount));
  return { extra: (extra || 0) - took, left: amount - took };
}

/**
 * The numbers of `places` with a heart in wave `wave` of a Zombies game, `inside(x, z)` its edge: up on a roof where there is
 * one, others where not; the next ones each wave, and the same for everybody who plays that wave (the two rooms of a duel).
 */
export function ofWave(places, wave, inside) {
  const there = places.map((p, i) => ({ p, i })).filter(({ p }) => inside(p.x, p.z));
  const roofs = there.filter(({ p }) => p.roof);
  const from = roofs.length ? roofs : there;
  return Array.from({ length: Math.min(HEARTS.zombies, from.length) }, (_, k) => from[(wave * HEARTS.zombies + k) % from.length].i);
}

/** One set of places ({ x, y, z, by?, roof? }): which have a heart now, and when the next ones come. */
export class Hearts {
  constructor(places, random = Math.random) {
    this.places = places;
    this.random = random;
    this.clear();
  }

  /** None anywhere, none to come. */
  clear() {
    /** The places with a heart, by their number in `places`, the one that has lain longest first */
    this.lying = new Set();
    /** Those to come: { at (ms), from: the number of the one taken } */
    this.due = [];
    /** When one near a start was last taken: by -> ms */
    this.rest = {};
  }

  /** `HEARTS.up` of them, spread out, those near the starts first. */
  fill(people = []) {
    this.clear();
    for (const by of Object.keys(HEARTS.easy)) while (this.short(by) && this.lay(this.pick((p) => p.by === by, people)));
    while (this.lying.size < HEARTS.up && this.lay(this.pick(() => true, people)));
    return [...this.lying];
  }

  lay(i) {
    if (i === null) return false;
    this.lying.add(i);
    return true;
  }

  /** Whether fewer lie near start `by` than belong there. */
  short(by) {
    let n = 0;
    for (const i of this.lying) if (this.places[i].by === by) n++;
    return n < HEARTS.easy[by];
  }

  /**
   * A free place that `fits`: of four picked blindly the one furthest from the hearts that lie, so they stay spread over the
   * map and nobody can work out the next. Where nobody is near, if there is such a place.
   */
  pick(fits, people = []) {
    const free = this.places.map((p, i) => ({ p, i })).filter(({ p, i }) => !this.lying.has(i) && fits(p));
    const quiet = free.filter(({ p }) => this.quiet(p, people));
    const from = quiet.length ? quiet : free;
    let best = null, most = -1;
    for (let k = 0; k < 4 && from.length; k++) {
      const c = from[Math.floor(this.random() * from.length)];
      let near = Infinity;
      for (const j of this.lying) near = Math.min(near, far(this.places[j], c.p));
      if (near > most) (most = near), (best = c.i);
    }
    return best;
  }

  quiet(p, people) {
    return people.every((q) => far(q, p) > HEARTS.away);
  }

  /** The heart someone with their feet at (x, y, z) walks into, or -1. */
  touched(x, y, z) {
    for (const i of this.lying) {
      const p = this.places[i];
      if (Math.abs(x - p.x) < HEARTS.reach && Math.hypot(x - p.x, z - p.z) < HEARTS.reach && y > p.y - HEARTS.under && y < p.y + HEARTS.over) return i;
    }
    return -1;
  }

  /** Taken: gone, and another one comes elsewhere (`back` false: none does). */
  take(i, now, back = true) {
    if (!this.lying.delete(i)) return false;
    const { by } = this.places[i];
    if (by) this.rest[by] = now;
    if (back) this.due.push({ at: now + HEARTS.backMs, from: i });
    return true;
  }

  /** What changes by now: { on, off }: the numbers of those that come up and of those that go. `people`: where everybody is ({ x, z }). */
  tick(now, people = []) {
    const on = [], off = [];
    const bare = Object.keys(HEARTS.easy).filter((by) => now >= (this.rest[by] ?? -Infinity) + HEARTS.backMs && this.short(by));
    if (this.due.length && this.due[0].at <= now) {
      const from = this.places[this.due.shift().from];
      const elsewhere = (p) => far(p, from) >= HEARTS.apart;
      const i = this.pick((p) => elsewhere(p) && bare.includes(p.by), people) ?? this.pick(elsewhere, people);
      if (this.lay(i)) on.push(i);
    } else if (bare.length) {
      // None for whoever starts there: the one that has lain longest where nobody comes goes there.
      const by = bare[0];
      const i = this.pick((p) => p.by === by, people);
      const old = [...this.lying].find((j) => !(this.places[j].by in HEARTS.easy) && this.quiet(this.places[j], people) && (i === null || far(this.places[i], this.places[j]) >= HEARTS.apart));
      if (i !== null && old !== undefined) {
        this.lying.delete(old);
        off.push(old);
        this.lay(i);
        on.push(i);
      }
    }
    return { on, off };
  }
}

function far(a, b) {
  return Math.hypot(a.x - b.x, a.z - b.z);
}
