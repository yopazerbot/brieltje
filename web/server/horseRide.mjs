// The horses' whistle and their second saddle on the server (game.mjs keeps the horses: who rides, where each is).
//
// The whistle ('whistle', no fields): the nearest horse that hears it, nobody on it and not called by someone else, runs
// to two metres short of its caller on the shared clock (shared/horseCall.mjs callPos) and waits there for them alone for
// a minute. Players near the whistler hear it. In the Zombies game nobody rides, so nobody calls.
// The second saddle (a 'horse' 'on' at a horse someone else rides): the asker sits behind the rider. Their own position
// is never taken; they are where the horse is, and the rider's every step takes them along, as a car's passenger.
// When the rider gets off (or leaves, dies, respawns), the one behind gets off too.
// The jumping course's own horses, left somewhere, go back to their bays there (homeward): the server's own clock, places
// and rule; no page asks for it, and none can take a horse from who rides, called or stands by it.
//
// Guarded against (the attack table: DECISIONS.md, "Whistle for a horse, and ride two on one"):
// - horse theft and denial: a whistle never takes a ridden horse or one another player called and that still waits for
//   them; a called horse can be mounted only by its caller while it waits (game.mjs mountHorse asks heldFrom). One call
//   per player at a time: a second whistle sends the same horse (or a nearer free one) and frees nothing else;
// - range and position forgery: the whistle carries no place. The caller is where the server has them, the horse where
//   the server has it (where), and it must lie within CALL.range; the horse's way ends beside the caller, never in a
//   code-locked home or outside the edge, and nobody calls from inside a home;
// - flooding: one whistle per CALL.everyMs per player, its sound to players within CALL.hear only, from where the server
//   has the whistler and never to a page that may not see them (homeGate.hides);
// - the seat: getting on behind waits the vehicles' 300 ms (game.mjs), the 10 s after a fight (fightRefused, as a car's
//   seats), needs the asker beside a horse moving no faster than a walk, alive, on foot, at its height, and the saddle free;
//   two asking at once: the first gets it, the second a refusal marked `no` (game.mjs tellThing);
// - position forgery and a speed hack through the seat: the one behind moves only with the horse (pin), at the horse's
//   budget; taken along into a code-locked home they have no right to, the rider's step is put back, as a car's;
// - shooting and taking from the seat: the one behind counts as seated (carSeats.seated), so SEAT_REFUSED holds for them,
//   as for a car's passenger.
import { CALL, PILLION, STRAY, bayOf, callPos, callRun, callTime, goesHome, pillionOff } from '../shared/horseCall.mjs';
import { HOMES, homeAt } from '../shared/homes.mjs';

export class HorseRide {
  /**
   * `game`: the Game. `horses`: shared/horses.json. `onLoop(i, s)`: where horse i is on its walk at s seconds on the
   * shared clock. `free(x, z, y0, y1)`: no wall the server knows in a standing person's box there.
   */
  constructor(game, { horses, onLoop, free }) {
    this.game = game;
    this.horses = horses;
    this.onLoop = onLoop;
    this.free = free;
    /** Horse -> since when one of the course's own has been left somewhere (ms) */
    this.left = new Map();
    this.nextLook = 0;
  }

  /** Horse `h`'s call while it runs or waits for its caller (`now` ms), or null. */
  callOf(h, now) {
    return h.call && now < h.call.until ? h.call : null;
  }

  /** Horse `h` runs to or waits for someone other than `name`. */
  heldFrom(h, name, now) {
    const c = this.callOf(h, now);
    return !!c && c.by !== name;
  }

  /** Where the server has horse `h` at `now` (ms): ridden, called, left or on its walk; with the way it faces. */
  where(h, now) {
    if (h.rider) return { x: h.x, z: h.z, yaw: h.yaw };
    const c = h.call && now < h.call.until ? h.call : null;
    if (c) {
      const p = callPos(c, now);
      return { x: p.x, z: p.z, yaw: p.heading };
    }
    if (h.parked) return { x: h.x, z: h.z, yaw: h.yaw };
    const p = this.onLoop(h.i, now / 1000);
    return { x: p.x, z: p.z, yaw: Number.isNaN(p.heading) ? h.yaw : p.heading };
  }

  /** Every tick (it looks once a second): a horse of the jumping course's own that was left alone long enough stands in its bay again (shared/horseCall.mjs goesHome). */
  homeward(now) {
    if (now < this.nextLook) return;
    this.nextLook = now + 1000;
    const g = this.game;
    const players = [...g.players.values()].map((p) => p.state).filter(Boolean);
    g.horses.forEach((h, i) => {
      const own = this.horses.herd[i].yaw !== undefined;
      if (!own || h.rider || !h.parked || this.callOf(h, now)) return void this.left.delete(i);
      if (!this.left.has(i)) this.left.set(i, now);
      const nearest = Math.min(...players.map((s) => Math.hypot(s.x - h.x, s.z - h.z)));
      const bay = this.onLoop(i, now / 1000);
      // Not onto somebody who stands there, nor into another horse.
      const taken = [...players, ...g.horses.filter((o) => o !== h).map((o) => this.where(o, now))].some((o) => Math.hypot(o.x - bay.x, o.z - bay.z) < STRAY.room);
      if (taken || !goesHome(now - this.left.get(i), nearest)) return;
      this.left.delete(i);
      g.horseHomes.delete(i);
      Object.assign(h, { x: bay.x, z: bay.z, yaw: bay.heading, speed: 0, jump: 0, parked: false, call: null });
      g.broadcastThing({ t: 'horse', horse: h }, 'horse', h);
    });
  }

  /** `name` whistles: the nearest free horse in range comes, or they are told none hears it. */
  whistle(name, p, now) {
    const g = this.game;
    if (now < (p.nextWhistle || 0)) return;
    p.nextWhistle = now + CALL.everyMs;
    const st = p.state;
    if (!st || !p.alive || st.flying || g.carOf(name) || g.horseOf(name) || g.bikeOf(name) || g.helis.of(name) || g.dropping(p, now)) return;
    if (g.modes.zombies) return g.send(p.ws, { t: 'system', text: 'No riding during Zombies.', code: 'zNoHorse' });
    if (homeAt(st.x, st.z, st.y)) return g.send(p.ws, { t: 'system', text: 'Step outside to whistle for a horse.', code: 'horseCallInside' });
    this.heard(name, p, st);
    let best = null;
    let bestD = Infinity;
    for (const h of g.horses) {
      if (h.rider || this.heldFrom(h, name, now) || !g.seenBy(p, 'horse', h)) continue;
      const at = this.where(h, now);
      const d = Math.hypot(at.x - st.x, at.z - st.z);
      if (d > CALL.range) continue;
      const score = d - (this.callOf(h, now) ? CALL.range : 0); // their own called horse first (a call held by another was skipped)
      if (score < bestD) [best, bestD] = [{ h, at }, score];
    }
    if (!best) return g.send(p.ws, { t: 'system', text: 'No horse within earshot.', code: 'horseCallNone' });
    const { h, at } = best;
    const run = callRun(at, st.x, st.z, bayOf(this.horses.herd[h.i]));
    // Never into a code-locked home or outside the edge: then up to the caller's own spot (outside both, as checked above).
    // Tested at every height band of every home, not the caller's height alone: a whistle from a roof stops no horse inside.
    if (!g.fence().inside(run.x1, run.z1) || inAnyHome(run.x1, run.z1)) Object.assign(run, { x1: st.x, z1: st.z });
    const call = { by: name, ...run, at: now, until: 0 };
    call.until = now + callTime(call) + CALL.waitMs;
    const end = callPos(call, call.until);
    Object.assign(h, { x: run.x1, z: run.z1, yaw: end.heading, speed: 0, jump: 0, parked: true, call });
    g.horseHomes.delete(h.i); // out in the open: by the caller, who stands in no home
    g.broadcastThing({ t: 'horse', horse: h }, 'horse', h);
    // One call per player: a horse called before by them stops where it is now and is anyone's again.
    for (const o of g.horses) {
      if (o === h || o.rider || o.call?.by !== name) continue;
      let here = this.where(o, now);
      // Mid-run it may be passing through a home's walls (the run is straight): then at its call's end, checked when called.
      if (!g.fence().inside(here.x, here.z) || inAnyHome(here.x, here.z)) here = { x: o.call.x1, z: o.call.z1, yaw: here.yaw };
      Object.assign(o, { x: here.x, z: here.z, yaw: here.yaw, speed: 0, jump: 0, parked: true, call: null });
      g.broadcastThing({ t: 'horse', horse: o }, 'horse', o);
    }
  }

  /** The whistle's sound, from where the server has `name`, to the players within CALL.hear who may see them. */
  heard(name, p, st) {
    const g = this.game;
    const msg = JSON.stringify({ t: 'whistle', x: Math.round(st.x * 10) / 10, y: Math.round(st.y * 10) / 10, z: Math.round(st.z * 10) / 10 });
    for (const [other, q] of g.players) {
      if (other === name || !q.state || q.ws.readyState !== q.ws.OPEN) continue;
      if (Math.hypot(q.state.x - st.x, q.state.z - st.z) > CALL.hear || g.gate.hides(p, q)) continue;
      q.ws.send(msg);
    }
  }

  /** `name` asks to sit behind the rider of `horse` (game.mjs mountHorse, the 300 ms already waited). */
  board(name, p, horse, now) {
    const g = this.game;
    const st = p.state;
    const no = () => g.tellThing(p, 'horse', horse, true);
    if (horse.pillion || !horse.rider || g.carOf(name) || g.horseOf(name) || g.bikeOf(name) || g.helis.of(name) || !p.alive || !st || st.flying || g.dropping(p, now)) return no();
    if (g.fightRefused(p, 'horse', horse, now)) return;
    const seatY = this.seatY(horse, st.y);
    if (Math.hypot(st.x - horse.x, st.z - horse.z) > this.horses.reach + 1 || Math.abs(st.y - (seatY - 1.64)) > 1.5) return no();
    if (Math.abs(horse.speed ?? 0) > PILLION.maxSpeed) return no();
    if (!g.gate.mayStand(p, horse.x, seatY, horse.z)) return no();
    horse.pillion = name;
    this.pin(horse, st);
    g.broadcastThing({ t: 'horse', horse }, 'horse', horse);
  }

  /** The saddle's height as the server has it: the rider's state (their seat), else `fallback` + the saddle. */
  seatY(horse, fallback) {
    const r = this.game.players.get(horse.rider)?.state;
    return typeof r?.y === 'number' ? r.y : fallback + 1.64;
  }

  /** The state of the one behind: where the horse is, never their own position (looking round stays theirs). */
  pin(horse, next) {
    next.x = horse.x;
    next.z = horse.z;
    next.y = this.seatY(horse, next.y);
  }

  /**
   * The rider's step `prev` to `next` (game.mjs, after their own checks), before the horse takes it: never into a
   * code-locked home the one behind has no right to (the step is put back, in place); found inside one already, they are
   * put out there. Then they go along.
   */
  carry(horse, prev, next, now) {
    const g = this.game;
    const q = horse.pillion ? g.players.get(horse.pillion) : null;
    if (!q?.state) return;
    const barred = g.gate.keepOut(q, prev, next);
    if (barred?.put) {
      g.releaseHorse(horse.pillion); // off beside the horse, and every page told (as releaseCar does)
      g.putOut(q, q.state, barred.home, now);
      return;
    }
    Object.assign(q.state, { x: next.x, y: next.y, z: next.z });
  }

  /**
   * `name` gets off from behind (before the saddle is emptied): beside the horse's hindquarters (pillionOff), the first
   * spot with no wall the server knows, inside the edge and not in a code-locked home without the right; else where the
   * horse is. On foot there, the movement budgets started again, put out of a home they may not be in.
   */
  off(name, horse) {
    const g = this.game;
    const p = g.players.get(name);
    if (!p?.state) return;
    const y = p.state.y - 1.64;
    const fence = g.fence();
    const spot = pillionOff(horse.x, horse.z, horse.yaw).find((s) => fence.inside(s.x, s.z) && g.gate.mayStand(p, s.x, y, s.z) && this.free(s.x, s.z, y + 0.5, y + 1.8)) ?? { x: horse.x, z: horse.z };
    Object.assign(p.state, { x: spot.x, y, z: spot.z, c: false });
    p.budget = p.vbudget = 0.5;
    p.movedAt = Date.now();
    const home = homeAt(p.state.x, p.state.z, p.state.y);
    if (home && !g.gate.may(p, home)) g.putOut(p, p.state, home, p.movedAt);
  }
}

/** Whether (x, z) lies in any home at any of its height bands (shared/homes.mjs). */
function inAnyHome(x, z) {
  for (const h of HOMES) for (const b of h.bands) if (homeAt(x, z, (b.y0 + b.y1) / 2)) return true;
  return false;
}
