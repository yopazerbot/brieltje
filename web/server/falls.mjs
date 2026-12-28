// Falling from a roof costs health (Yoshi, 25 Dec 2026: "Make it possible to jump or fall from the roofs but take
// proportional dammage"): nothing up to 3 m, then so much for every metre (shared/falls.mjs). Together the server works it
// out, from the positions every page sends anyway: no message says "I fell", and no number of a page's is believed.
//
// - A fall is a way down along the curve of one, by the times in the messages (shared/falls.mjs FallWatch): a walk down a
//   roof, a stair, a ladder or along a rope is none, nor is what a silence hid. In a seat, on a horse or a bike, in a drop or
//   put somewhere it starts anew; let go of flying or out of a helicopter, the way down is free, as it was.
// - What it lands on softens it, by the server's own blocks: half on a hedge or bales of straw, nothing in water out of your
//   depth (feet well under the ground's own height: only a pond is that deep) or a swimming pool.
// - Only whoever fights has health to lose: armed at some moment of the way down (putting the gun away in the air spares
//   nobody), not on the school grounds, not just back, not in a party game or once a game shows its result.
// - Nothing a page says of the way it lands takes anything off: crouched, in a landing roll (src/player.ts), it costs the same.
//   Nor does saying it has a parachute out (Game.baseJump), but by braking the fall: they are watched on under it, and whoever
//   comes down faster than a canopy lets anyone (BRAKED) has none: its protection ends there, and the whole fall counts.
// - It is nobody's: no kill, no points, no assist. At nothing it goes as any other end (Game.npcDamage): three seconds, a
//   flag game's five, or down until helped up in Zombies; the flag a carrier had lies where they fell (server/flags.mjs).
//   It is no fight's either (no hurtAt): it bars no seat, no trip, no parachute and no holster, not even once you are back
//   from one that beat you. A fight that was on before it goes on as long as it would have.
//
// Damage avoidance: a changed page can come down slowly, or say it hung in the air, and pay nothing, as it could always
// stand in the air (the server knows no drawn roofs). It gains that and no more: it is in plain sight up there, it can hurt
// nobody with a fall, and nothing here ever gives health.
//
// Resource exhaustion (a history bounded by the client's clock): what is kept of someone's way is let go of by their page's
// times, by our own, and past a fixed number of positions, so no clock makes it grow (shared/falls.mjs MOST).
import { fallCost, FallWatch, softness } from '../shared/falls.mjs';
import { DROP } from '../shared/parachute.mjs';
import { allOf, wound } from './hearts.mjs';

/** m under the ground's own height from which feet are in deep water (world/water.ts: you float 1.8 m under a pond's bank; a ditch is 1 m deep) */
const DEEP = 1.25;
/** m a landing may be off the top of the block that softened it; in a swimming pool the feet go on down to its floor (world/poolShape.ts: 1.75 m at most) */
const NEAR = 0.3;
const POOL = 2;
/** m/s down: faster than anybody comes down under a parachute they opened themselves (DROP.jumpSink at its opening), and a little */
const BRAKED = DROP.jumpSink + 1.5;
/** m/s across: faster than anyone runs, the admin's extremely fast walking, whose way down is no fall */
const RUSH = 8;
const CELL = 16;

export class Falls {
  /** `game`: the Game. `env`: `prisms` (the server's blocks), `height(x, z)` (the relief), `base` (m: the height it is over). */
  constructor(game, env) {
    this.game = game;
    this.env = env;
    /** What gives, by squares of CELL m: "i,j" -> blocks; made with the first fall that counts */
    this.soft = null;
  }

  /**
   * A state of `name` (`p`) as the server took it, after every check; `m`: as the page sent it. `how`: 'foot'; 'air' (flying,
   * in a helicopter: the way down after it is free); 'seat' (a car, a saddle, a drop). `cord`: under a parachute they opened
   * themselves on the way down.
   */
  moved(name, p, m, how, now, cord = false) {
    const watch = (p.fallWatch ??= new FallWatch());
    const s = p.state;
    // The server held their way up or down back: its height is not where they were.
    if (how !== 'foot' || !p.alive || Math.abs(s.y - m.y) > 0.02) return watch.reset(how === 'air');
    const f = watch.feed(Number.isFinite(m.ct) ? m.ct : now, s.y, { t: now, x: s.x, z: s.z, armed: s.armed, cord });
    if (cord && watch.sinking(100, (k) => k.cord) > BRAKED) this.game.landed(p, now); // no canopy holds them: there is none
    if (f) this.land(name, p, f, now);
  }

  /** Down from a fall (`f`, FallWatch.feed): what it costs. */
  land(name, p, f, now) {
    const g = this.game;
    if (f.marks.some((k) => k.cord)) {
      if (f.fast <= BRAKED || (p.drop && f.on > 1)) return; // their canopy holds them, or it caught them just now: no fall, whatever the curve
      if (p.drop) g.landed(p, now);
    }
    if (!f.marks.some((k) => k.armed) || now < (p.protectedUntil || 0) || !this.counts(p) || g.calm(p)) return;
    const cost = fallCost(f.height, this.share(p.state));
    if (cost <= 0 || (p.role === 'admin' && this.rushed(f.marks))) return;
    p.fellAt = now; // the quiet before a team game mends them starts anew (server/wounds.mjs)
    if (cost >= allOf(p)) {
      const { hurtAt } = p;
      g.npcDamage(name, p, cost, now, 'a fall');
      p.hurtAt = hurtAt; // npcDamage takes it for a fight: back by the house, they were told to wait after one before they could travel
      return;
    }
    g.send(p.ws, { t: 'hurt', ...wound(p, cost), by: 'a fall' });
  }

  /** Whether anyone has health to lose now: free play, Zombies while it is played, a game of two sides being played; not who the host or an officer holds. */
  counts(p) {
    const g = this.game;
    if (g.roundOver || g.lan?.holds(p) || g.police?.holds(p)) return false;
    return !g.modes.active || !!g.modes.zombies || g.modes.teamMatch;
  }

  /** Whether they went across faster than anyone runs. */
  rushed(marks) {
    const a = marks[0], b = marks[marks.length - 1];
    return Math.hypot(b.x - a.x, b.z - a.z) > (RUSH * Math.max(50, b.t - a.t)) / 1000;
  }

  /** What is left of a fall's cost where their feet are now ({ x, y, z }): 1 on anything hard. */
  share({ x, y, z }) {
    if (y < this.env.base + this.env.height(x, z) - DEEP) return softness('swim');
    let share = 1;
    for (const p of (this.soft ??= this.gather()).get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`) ?? []) {
      const top = p.y1 + (p.d ? this.env.height(x, z) : 0);
      if (y < top + NEAR && y > top - (p.m === 'pool_water' ? POOL : NEAR) && p.p.reduce((hit, ring) => (inside(x, z, ring) ? !hit : hit), false)) share = Math.min(share, softness(p.m));
    }
    return share;
  }

  gather() {
    const grid = new Map();
    for (const p of this.env.prisms) {
      if (softness(p.m) === 1) continue;
      const xs = p.p[0].map((v) => v[0]), zs = p.p[0].map((v) => v[1]);
      for (let i = Math.floor(Math.min(...xs) / CELL); i <= Math.floor(Math.max(...xs) / CELL); i++) {
        for (let j = Math.floor(Math.min(...zs) / CELL); j <= Math.floor(Math.max(...zs) / CELL); j++) {
          const k = `${i},${j}`;
          if (!grid.has(k)) grid.set(k, []);
          grid.get(k).push(p);
        }
      }
    }
    return grid;
  }
}

function inside(x, z, ring) {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, az] = ring[i], [bx, bz] = ring[j];
    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) hit = !hit;
  }
  return hit;
}
