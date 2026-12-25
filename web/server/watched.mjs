// On a horror night (a tick of the evening's part for sixteen and older, server/part2.mjs) one of them only comes on while
// nobody looks at it. As long as somebody does it stands still; look away, and it has moved closer.
//
// It is an ordinary walker of the wave, twice as tough, picked a few seconds into it: in every second wave from the third
// (never in a rush), two of them with sixteen or more fighting. Which wave has one goes by its number alone, so the two rooms
// of a duel get the same. The horde (shared/zombies.mjs) knows nothing of it: this only sets the fields a music box and the
// waves set as well (`lull`, `next`, `top`), before its step.
//
// Somebody looks at it: alive, their view within 40 degrees of it either way, no further than anyone sees in that night's
// fog, and nothing in between. The server works that out from where it has everyone, and from the way their page says they
// look. A page that lies about its view (parameter tampering) can only keep this one zombie standing still, for everybody.
import { BIG, RUNNER, waveKind } from '../shared/zombies.mjs';

export const WATCHED = Object.freeze({
  /** The first wave with one, and from how many fighters there are two */
  from: 3,
  two: 16,
  /** ms into the wave it is picked (at the earliest and at the latest), and how far everybody is from it then (m) */
  after: [4000, 14_000],
  away: 12,
  /** How far one sees it (m), and how far from the middle of their view (the cosine of 40 degrees) */
  far: 45,
  view: Math.cos((40 * Math.PI) / 180),
  /** ms it still stands after the last look: a page's view is always a moment old here */
  hold: 350,
  /** ms between two looks round */
  every: 100,
  /** m/s while nobody looks: as fast as one that runs (shared/zombies.mjs), which one just outruns in a straight line */
  speed: 3.1,
  health: 2,
});

/** How many of them wave `n` has with `fighters` fighting. */
export const watchedIn = (n, fighters) => (n >= WATCHED.from && n % 2 === 1 && waveKind(n) !== 'rush' ? (fighters >= WATCHED.two ? 2 : 1) : 0);

/** Whether somebody at `p` ({ x, y, z, yaw }) has it (at `z`) within their view, the way in between not looked at. */
export function facing(p, z) {
  const dx = z.x - p.x, dz = z.z - p.z;
  const d = Math.hypot(dx, dz);
  if (d > WATCHED.far) return false;
  return d < 0.5 || (-Math.sin(p.yaw) * dx - Math.cos(p.yaw) * dz) / d > WATCHED.view; // a player's yaw 0 looks to -z
}

export class Watched {
  constructor(rand = Math.random) {
    this.rand = rand;
    /** zombie id -> { top: its own pace, seen: until when it stands, yaw: the way it faces while it does (null: it moves) } */
    this.picked = new Map();
    this.wave = 0;
    this.left = 0; // still to pick in this wave
    this.pickAt = 0;
    this.next = 0;
  }

  /**
   * Before the horde's step. `on`: this is a horror night (off again: all of them are ordinary ones at once). `roster`: the
   * horde's players (server/zombies.mjs), `views`: name -> { state: { yaw } }. Returns true when the first one of a wave was picked.
   */
  before(now, horde, roster, views, on = true) {
    for (const [id, w] of this.picked) {
      const z = horde.zombies.get(id);
      if (z && z.act !== 'down' && on) continue;
      if (z) z.top = w.top;
      this.picked.delete(id);
    }
    if (!on || horde.phase !== 'wave') {
      this.left = 0;
      this.wave = 0;
      return false;
    }
    if (horde.wave !== this.wave) {
      this.wave = horde.wave;
      this.left = watchedIn(horde.wave, roster.filter((p) => p.fighter).length);
      this.pickAt = now + WATCHED.after[0] + this.rand() * (WATCHED.after[1] - WATCHED.after[0]);
    }
    const first = this.left > 0 && now >= this.pickAt && this.pick(now, horde, roster);
    if (now >= this.next) {
      this.next = now + WATCHED.every;
      for (const [id, w] of this.picked) if (this.seen(horde.zombies.get(id), horde, roster, views)) w.seen = now + WATCHED.hold;
    }
    for (const [id, w] of this.picked) {
      const z = horde.zombies.get(id);
      if (now < w.seen) {
        w.yaw ??= z.yaw;
        if (z.act === 'attack') Object.assign(z, { act: 'walk', struck: true }); // looked at in time: the swipe stops with it
        Object.assign(z, { top: w.top, lull: 0, lullUntil: w.seen, next: Math.max(z.next, w.seen) });
      } else {
        w.yaw = null;
        z.top = Math.max(w.top, WATCHED.speed);
      }
    }
    return first;
  }

  /** After the horde's step: who stands turns no head either. */
  after(horde) {
    for (const [id, w] of this.picked) {
      const z = horde.zombies.get(id);
      if (z && w.yaw !== null) z.yaw = w.yaw;
    }
  }

  /** One of the plain walkers (none that leaps or throws) that is up and far enough from everybody. True: this wave's first. */
  pick(now, horde, roster) {
    const alive = roster.filter((p) => p.alive);
    const may = [...horde.zombies.values()].filter((z) => z.kind !== BIG && z.kind !== RUNNER && !z.lunger && !z.hurler && z.act === 'walk' && !z.on && !z.fall && !this.picked.has(z.id)
      && alive.length && alive.every((p) => Math.hypot(p.x - z.x, p.z - z.z) > WATCHED.away));
    if (!may.length) return false;
    const z = may[Math.floor(this.rand() * may.length)];
    this.picked.set(z.id, { top: z.top, seen: now + WATCHED.hold, yaw: null });
    z.hp *= WATCHED.health;
    z.max *= WATCHED.health;
    this.left--;
    this.pickAt = now + WATCHED.after[0];
    return this.picked.size === 1;
  }

  /** Somebody alive looks at it, with nothing in between. */
  seen(z, horde, roster, views) {
    const { nav } = horde;
    for (const p of roster) {
      const yaw = views.get(p.name)?.state?.yaw;
      if (!p.alive || !Number.isFinite(yaw) || !facing({ x: p.x, z: p.z, yaw }, z)) continue;
      const roof = (node) => node >= nav.roof; // as the horde itself looks (shared/zombies.mjs lookout)
      const inside = (z.node >= nav.outdoor && !roof(z.node)) || (nav.inHouse(p.x, p.z) && !roof(horde.seeds.get(p.name)?.node));
      if (inside ? nav.reach(p.x, p.y + 1.6, p.z, z.x, z.y + 1.4, z.z) : horde.inSight(p, z.x, z.y, z.z)) return true;
    }
    return false;
  }
}
