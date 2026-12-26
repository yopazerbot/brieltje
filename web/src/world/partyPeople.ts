import { ALL, DOOR, FLOOR, GUESTS, GuestClock, guestAt, guestsOf, HOLD, wayAt, type Guest, type GuestPlace } from '../../shared/partyGuests.mjs';
import type { VillagerPose, VillagerSet } from '../../shared/villagers.mjs';

/**
 * The café's guests at a party in the Sparrenhof's hall, as this page has them: when the lever goes over (toys/party.ts, or
 * the server's word of it) they get up from table one by one, walk through the rooms to their place on the floor and dance;
 * when it stops they applaud and go back. Where each of them is follows from one clock (shared/partyGuests.mjs), so
 * everybody sees the same; whoever dances yourself has one of them come over (shared/danceFloor.mjs). This is only where they
 * are: world/villagers.ts asks for it in place of their chair, world/partyCrowd.ts has what they do there, fetched for a party.
 */

/** One of them who isn't simply at table, this frame. */
export interface AtParty extends GuestPlace {
  g: Guest;
  /** s they have been thanking the band; -1: not */
  thanks: number;
  /** At their place while the music plays */
  dances: boolean;
  /** m along their way they really came on this page, when somebody or something held them up */
  come: number;
  /** With whom: somebody who dances yourself */
  with: Called | null;
}
/** One of them called over by whoever dances at (px, pz): to (x, z), for dance `d`. */
export interface Called {
  who: string;
  x: number;
  z: number;
  px: number;
  pz: number;
  d: number;
}

/** m from the hall that nothing is said of it any more (server/toyTables.mjs HEAR, and a bit) */
const GONE = 31;
/** m within which a seat is theirs */
const SEAT = 0.42;
/** ms from one look at the hall's door to the next */
const DOOR_MS = 600;

/** m behind where they should be: from there they come after along their own way; and so far that they are put there (world/villagers.ts) */
const LATE = [1.1, 14] as const;
/** m of that way ahead of them they walk to, and m of it from one look for the nearest place to the next */
const LEAD = 0.3;
const LOOK = 0.15;

const number = (v: unknown, most: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(most, v)) : 0);

class PartyPeople {
  readonly clock = new GuestClock();
  /** When the music began (s, performance.now()); null: it doesn't play */
  since: number | null = null;
  /** Somebody stands before the switch: their movement is fetched */
  soon = false;
  /** The server told of it, not this page's own switch */
  private told = false;
  private who = new Map<number, Guest>();
  private readonly here: AtParty[] = GUESTS.map((g) => ({ g, x: 0, z: 0, yaw: 0, hx: 0, hz: 1, speed: 0, sit: true, rise: -1, there: false, gone: 0, come: 0, thanks: -1, dances: false, with: null }));
  private readonly called: (Called | null)[] = GUESTS.map(() => null);
  private ms = 0;
  private back = false;
  private thanks = -1;
  private doorAt = 0;
  /** Alone: the hall's door opens for them if it is shut (main.ts); together the server does that */
  door: ((id: string) => void) | null = null;

  /** Who of the villagers they are. */
  know(set: VillagerSet): void {
    this.who = guestsOf(set);
  }

  /** Somebody is up from table, or on their way back to it. */
  get on(): boolean {
    return this.ms > 0;
  }

  /** What is said of the party's switch or its floor: by the server (`told`), or by this page's own when alone. */
  hear(m: { at?: unknown; s?: unknown }, told = true): void {
    const s = m.s as { ms?: unknown; g?: unknown; p?: unknown } | null | undefined, now = performance.now();
    if (!s) return;
    if (m.at === FLOOR.id) this.dancers(s.p);
    if (!Array.isArray(s.g) || typeof s.ms !== 'number') return;
    this.told = told;
    const on = s.ms >= 0, at = number(s.g[0], ALL), stay = number(s.g[1], HOLD);
    // As it was: the way here took a little longer or shorter.
    if (on !== this.clock.on || Math.abs(this.clock.at(now) - at) > 250) this.clock.set(on, at, stay, now);
    const since = now / 1000 - s.ms / 1000;
    if (!on) this.since = null;
    else if (this.since === null || Math.abs(this.since - since) > 0.25) this.since = since;
  }

  /** Nobody is there to see it any more, or it was somebody else's party: all of them are at table. */
  clear(): void {
    this.clock.clear();
    this.since = null;
    this.called.fill(null);
    this.ms = 0;
  }

  /** Who dances (shared/danceFloor.mjs state), and which of them has come over to whom. */
  private dancers(list: unknown): void {
    if (!Array.isArray(list)) return;
    if (!list.length && this.clock.at(performance.now()) > 0 && !this.clock.on) return; // it stopped: they stay with them for the applause
    this.called.fill(null);
    for (const q of list) {
      if (!Array.isArray(q) || typeof q[0] !== 'string' || !q.slice(1).every(Number.isFinite) || !GUESTS[q[6]]) continue;
      this.called[q[6]] = { who: q[0], d: q[1], px: q[2] / 100, pz: q[3] / 100, x: q[7] / 100, z: q[8] / 100 };
    }
  }

  /** Before the villagers of a frame; `x`, `z`: the camera. */
  step(x: number, z: number): void {
    const now = performance.now(), { clock } = this;
    this.ms = clock.at(now);
    if (!this.ms) return;
    if (this.told && Math.hypot(x - FLOOR.x, z - FLOOR.z) > GONE) return this.clear();
    this.back = !clock.on;
    const stay = clock.stays(now);
    this.thanks = this.back && stay > 0 ? (HOLD - stay) / 1000 : -1;
    if (this.back && !stay) this.called.fill(null);
    if (!this.told && this.door && now > this.doorAt && this.ms > 4000 && this.ms < ALL && !stay) {
      this.doorAt = now + DOOR_MS;
      this.door(DOOR);
    }
  }

  /** Where villager `id` is if they are up for the party, put into `p` in place of their chair; null: at table, or none of them. */
  place(id: number, p: VillagerPose): AtParty | null {
    if (!this.ms) return null;
    const g = this.who.get(id);
    if (!g || this.ms <= g.start * 1000) return null;
    const a = guestAt(g, this.ms, this.back, this.here[g.id]), c = a.there ? this.called[g.id] : null;
    a.thanks = this.thanks;
    a.dances = a.there && !this.back;
    a.with = c;
    if (this.thanks >= 0) a.speed = 0; // wherever they had come to
    if (c) {
      a.x = c.x;
      a.z = c.z;
      a.yaw = Math.atan2(c.px - c.x, c.pz - c.z);
    }
    p.x = a.x;
    p.z = a.z;
    p.yaw = a.yaw;
    p.hx = a.hx;
    p.hz = a.hz;
    p.speed = a.speed;
    p.sit = a.sit;
    p.talk = a.there && this.back && this.thanks < 0; // a word with each other before they go
    return a;
  }

  /**
   * One of them who stands at (x, z), far from where they should be (`p`): somebody stood in the doorway before them, or this
   * page stood still for a moment. Straight on from there is a wall or a table in between, and there they stayed. So they come
   * after along their own way through the rooms, and when it turned back meanwhile they wait until the others are where they
   * are. Then `p` is where to, and true.
   */
  late(a: AtParty, x: number, z: number, p: VillagerPose): boolean {
    const { g } = a, off = Math.hypot(p.x - x, p.z - z), on = this.back ? -1 : 1;
    if (off < LATE[0] || off > LATE[1]) {
      a.come = a.gone;
      return false;
    }
    const from = (d: number) => {
      const w = wayAt(g, d);
      return Math.hypot(w[0] - x, w[1] - z);
    };
    let near = from(a.come);
    for (let d = a.come + on * LOOK; (a.gone - d) * on >= 0; d += on * LOOK) {
      const m = from(d);
      if (m > near) break;
      near = m;
      a.come = d;
    }
    if ((a.come - a.gone) * on > LOOK) {
      p.x = x;
      p.z = z;
      p.speed = 0;
      return true;
    }
    const to = a.come + on * LEAD;
    if ((a.gone - to) * on <= 0) return false; // as good as there, or called over from their place: straight to it
    let hx, hz;
    [p.x, p.z, hx, hz] = wayAt(g, to);
    p.hx = hx * on;
    p.hz = hz * on;
    p.speed = g.pace;
    return true;
  }

  /** The chair of one of them who is up: nobody else's. */
  keeps(x: number, z: number): boolean {
    return this.ms > 0 && GUESTS.some((g) => this.ms > g.start * 1000 && Math.hypot(g.seat[0] - x, g.seat[1] - z) < SEAT);
  }
}

export const partyPeople = new PartyPeople();
