// Rounds over the jumping course (Yoshi, 26 Dec 2026: "And a jumping course for horses"): who rides one, which poles fall
// and what it costs, worked out from the horse's places the server already has (server/game.mjs state: cut to a horse's
// speed, fenced in, its height at most a jump's) with the rules the page has too (shared/jumping.mjs). The best round of
// an account goes on the boards, small and big apart: fewest points, then the time.
//
// Guarded against:
// - Forged results (a time, a clear round, a pole that stays up): no message carries any of them. A page asks for a round,
//   small or big, and stops it; the start, every fence, every pole, every stop, the finish and the time are the server's
//   own, by its monotonic clock.
// - Position forgery (a round ridden by jumps across the ring, or faster than a horse): a horse that is not where it was
//   last seen ends the round (a trip, a respawn, a new mount), its steps are cut to a horse's speed as anywhere, and a
//   round that was quicker on average than the ring's quickest canter, or than FLOOR_S, goes on no board.
// - Height forgery (hovering over the course at a jump's height): the height is cut to a jump's; whoever is up longer or
//   further than a jump is takes every pole along (AIR_S, AIR_M). A changed page can ride well, as a good rider can.
// - Broken access control: only the rider of a horse, by the server's own list, alive, in no game, held by nobody, and at
//   the gate or in the ring by the server's own position. The one behind the rider can't ask. Rooms have no horses' ring.
// - Parameter tampering: `op` is one of two words, `size` 0 or 1; nothing else of the message is read or passed on.
// - Flooding: one message per EVERY ms per player, on top of the server's limits (game.mjs handle); a refused one gets an
//   answer at most once in TELL ms. What goes out is bound by the fences there are: a pole down stays down, a round once.
// - Griefing (knocking down the poles in front of someone else's round): every round has poles of its own, so nobody can
//   cost another points; a pole of a ride without a round is back up after UP_MS.
// - Holding a place: a round takes none; any number ride at once, and one ends by itself (MAX_S, WAIT_S).

import { readFileSync } from 'node:fs';
import { honest, makeCourse, newRound, packScore, poleId, ROCK, scoreKey, stepAir, stepOver, stepRound, tooLong } from '../shared/jumping.mjs';

/** ms between a player's messages; between two answers to refused ones; and a pole of a free jump back up. */
const EVERY = 400;
const TELL = 1500;
export const UP_MS = 20_000;
/** From the gate's middle (m), or anywhere in the ring: there a round is asked for. */
export const GATE_M = 15;

/** The course, read as the page's bundle has it. */
export const readCourse = () => makeCourse(JSON.parse(readFileSync(new URL('../shared/jumping.json', import.meta.url), 'utf8')));

/** The boards' own two "routes": their id on the boards, the key their rows are kept under. */
export const jumpBoards = (course) => [0, 1].map((size) => ({ id: `${course.id}${size}`, key: scoreKey(course, size), points: true }));

export class Jumping {
  /** `game`: its players, horses, modes and holds; `store()`: the store; `clock()`: ms, monotonic; `changed()`: a board changed; `onBoard(role)`. */
  constructor(game, { course, store, clock, changed, onBoard }) {
    Object.assign(this, { game, course, store, clock, changed, onBoard });
    this.rounds = new Map(); // name -> their round
    this.at = new Map(); // name -> where their horse was last ({ x, z, air })
    this.free = new Map(); // a pole of a ride without a round -> when it is back up
    this.size = 0; // how high the fences stand for who rides no round: as the last round that was asked for
  }

  /** The horse they ride (not behind its rider), or null. */
  horse(name) {
    return this.game.horses.find((h) => h.rider === name) ?? null;
  }

  may(name, p) {
    return !!p.state && p.alive && !this.game.modes?.active && !this.game.lan?.holds(p) && !this.game.police?.holds(p) && !!this.horse(name);
  }

  /** A page's message: { op: 'go', size } or { op: 'off' }. True when it did something. */
  hear(name, p, m) {
    const now = this.clock();
    if (now < (p.jumpsAt ?? -Infinity)) return false;
    p.jumpsAt = now + EVERY;
    if (m.op === 'off') return this.end(name, 'asked');
    if (m.op !== 'go' || (m.size !== 0 && m.size !== 1)) return false;
    const h = this.horse(name), c = this.course;
    if (!this.may(name, p) || !(c.inRing(h.x, h.z, 1) || Math.hypot(h.x - c.gate.x, h.z - c.gate.z) < GATE_M)) {
      if (now - (p.jumpsTold ?? -Infinity) >= TELL) {
        p.jumpsTold = now;
        this.tell(name, { t: 'jumps', op: 'no', code: h ? 'jumpGate' : 'jumpHorse' });
      }
      return false;
    }
    this.rounds.set(name, newRound(m.size, now));
    this.size = m.size;
    this.say({ op: 'go', by: name, size: m.size });
    return true;
  }

  /** For a page that joins: the rounds under way with their fallen poles, those of the rides without a round, how high the fences stand. */
  view() {
    return { size: this.size, down: [...this.free.keys()], rounds: [...this.rounds].map(([by, r]) => ({ by, size: r.size, down: [...r.down] })) };
  }

  tell(name, msg) {
    const p = this.game.players.get(name);
    if (p) this.game.send(p.ws, msg);
  }

  say(msg) {
    this.game.broadcast({ t: 'jumps', ...msg });
  }

  /** A round stops without a result: `why`: 'asked', 'left' (the ring, the horse, the game) or 'late'. */
  end(name, why) {
    if (!this.rounds.delete(name)) return false;
    this.say({ op: 'off', by: name, why });
    return true;
  }

  /**
   * A horse moved with its rider `name` (server/game.mjs, after its own checks): from `prev` ({ x, z, yaw, speed, jump }, as
   * the server had it) to `h`, in `secs`.
   */
  moved(name, p, prev, h, secs) {
    const near = this.course.inRing(h.x, h.z, 30), r = this.rounds.get(name);
    if (!near && !r) return void this.at.delete(name);
    const was = this.at.get(name), hop = !was || was.x !== prev.x || was.z !== prev.z;
    const air = hop ? null : stepAir(was.air, prev, h, secs);
    this.at.set(name, { x: h.x, z: h.z, air });
    if (r && ((hop && was) || !this.may(name, p))) return void this.end(name, 'left'); // moved by something else than its rider
    if (hop) return;
    if (!r) return void this.loose(name, prev, h, air);
    for (const e of stepRound(this.course, r, prev, h, secs, this.clock())) {
      if (e.type === 'start') this.say({ op: 'start', by: name });
      else if (e.type === 'over') this.tell(name, { t: 'jumps', op: 'over', next: r.next });
      else if (e.type === 'pole') this.say({ op: 'pole', by: name, pole: poleId(e.i, e.back), points: r.points });
      else if (e.type === 'stop') this.say({ op: 'stop', by: name, i: e.i, out: e.out, next: e.next, points: r.points });
      else if (e.type === 'off') return void this.end(name, e.why);
      else if (e.type === 'end') return void this.done(name, p, r, e);
    }
  }

  /** Riding there without a round: a pole that is hit falls, and is back up after a while. */
  loose(name, prev, h, air) {
    if (this.game.modes?.active) return;
    for (const f of this.course.fences) {
      for (const { back, low } of stepOver(f, this.size, prev, h)?.poles ?? []) {
        const id = poleId(f.i, back);
        if (this.free.has(id) || (low >= -ROCK && !tooLong(air))) continue;
        this.free.set(id, this.clock() + UP_MS);
        this.say({ op: 'pole', by: name, pole: id });
      }
    }
  }

  done(name, p, r, e) {
    this.rounds.delete(name);
    const out = { op: 'end', by: name, size: r.size, ms: e.ms, points: e.points, time: e.time, clear: e.clear };
    if (!this.onBoard(p.role) || !honest(this.course, r, e.ms)) return this.say(out);
    const store = this.store(), key = scoreKey(this.course, r.size), score = packScore(e.points, e.ms);
    const saved = store?.saveRaceTime?.(name, key, score);
    if (!saved) return this.say(out);
    this.say(out);
    saved
      .then(async (better) => {
        if (!better) return;
        const place = await store.racePlace(key, score);
        this.changed?.();
        this.tell(name, { t: 'jumps', op: 'best', size: r.size, place });
      })
      .catch((err) => console.error('jumping round failed', String(err)));
  }

  /** Once a tick: the poles of free rides are put back; a round whose rider got off or went into a game ends. */
  tick() {
    const now = this.clock();
    for (const [id, until] of this.free) if (now >= until) this.free.delete(id);
    for (const name of [...this.rounds.keys()]) {
      const p = this.game.players.get(name);
      if (!p || !this.may(name, p)) this.end(name, 'left');
    }
  }

  left(name) {
    this.at.delete(name);
    this.end(name, 'left');
  }
}
