// A helicopter left without a pilot in the air comes down (Yoshi, 12 Dec 2026: "When the pilot leaves the helicopter it
// should come down and crash and then respawn"). Whatever emptied the stick (a jump, a parachute, a lost connection, a
// death), a machine high in the air and not at rest is given CRASH.graceMs for a passenger to take the stick (the
// existing `fly`, Battlefield's seat switch); then it falls, spinning, as a destroyed one does (vehicleDamage.crash), and
// explodes where it lands (crashed). Low down (under the parachute's least height), on a pad or at rest (on a roof the
// server doesn't know too) it stays where it is, as before; one left hovering lower down still goes home after
// PILOTLESS_MS (server/helis.mjs).
//
// Who is still aboard when it lands dies in the crash. The kill is the last attacker's when someone damaged it and a hit
// of theirs on that rider could have counted (vehicleDamage.downed: the team, Explore, spawn protection, the school
// grounds, the locked homes); otherwise nobody's ("a crash", as a strongman's or a zombie's death: no player credited).
// Its blast: with an attacker, their blast with every rule of Game.blast; without one, the crash's own (blastFree), with
// the same gates for who it hurts: only players who fight (armed, out of spawn protection), off the school grounds,
// not during a party game, Zombies or the host's freeze, and inside a home only those who may see in.
//
// Kill forgery and damage avoidance: no message starts, steers or ends a crash. The server's own clock and positions
// decide when the stick is empty, how high the machine is (its own floor), the fall, who is aboard at the landing, the
// blast and who is credited; a page can only leave its seat (always granted) or take an empty stick (the existing,
// checked `fly`).
import { DROP } from '../shared/parachute.mjs';
import { homeAt } from '../shared/homes.mjs';

/** ms after the stick was left before the machine starts to come down (a passenger may take it meanwhile). */
export const CRASH = { graceMs: 2000 };

export class HeliCrash {
  /** `game`: the Game; `grenade`: shared/grenade.json (the crash's blast is a grenade's). */
  constructor(game, grenade) {
    this.game = game;
    this.grenade = grenade;
  }

  /** From the game's tick: every machine high in the air whose stick has been empty CRASH.graceMs comes down. */
  tick(now) {
    const g = this.game;
    const H = g.helis;
    if (g.fenced() || !g.rules.heli || g.lan?.frozen) return; // a game empties them (helis.tick); the freeze holds everything
    for (const h of H.machines.values()) {
      if (h.seats[0] || g.vehicleDamage.out('heli', h.id)) continue;
      const left = H.inner.get(h.id)?.noPilotAt;
      if (left == null || now - left < CRASH.graceMs) continue;
      if (h.g === 1 || H.onPad(h) || h.y - H.floor(h.x, h.z) < DROP.jumpMin) continue; // at rest or low: it stays
      g.vehicleDamage.crash(h, now);
    }
  }

  /**
   * It landed (vehicleDamage.fall): those aboard die, the kill the attacker's where it could count, else a crash's;
   * then the blast. `r`: its damage record (`by`: the last attacker, or null), `at`: where it came down.
   */
  crashed(r, v, at, now) {
    const g = this.game;
    const vd = g.vehicleDamage;
    const shooter = r.by ? g.players.get(r.by) : null;
    for (const n of v.seats.filter((x) => typeof x === 'string')) {
      const q = g.players.get(n);
      if (!q) continue;
      if (shooter && vd.downed(shooter, r, q, n, at, now)) g.damage(r.by, shooter, n, q, q.hp, false, 'wreck', now, (msg) => vd.named(r, msg, 'killer', g.gate.insideOf(q)));
      else g.npcDamage(n, q, q.hp, now, 'a crash');
      if (g.helis.of(n)) g.helis.release(n, now, true); // spared (the school grounds, a drop): on the floor beside it
    }
    if (shooter) g.blast(r.by, at, 'wreck', new Set(), r.act);
    else this.blastFree(at, now);
  }

  /** The crash's own blast, nobody's: as a grenade's by distance, with the gates in the file's head. */
  blastFree(at, now) {
    const g = this.game;
    g.broadcastEvent({ t: 'blast', by: '', w: 'wreck', x: at.x, y: at.y, z: at.z }, at, null);
    if (g.modes.noShooting || g.modes.zombies || g.lan?.frozen || g.roundOver) return;
    const home = homeAt(at.x, at.z, at.y);
    const { radius, damage } = this.grenade;
    for (const [n, q] of [...g.players]) {
      const s = q.state;
      if (!s || !q.alive || !s.armed || now < (q.protectedUntil || 0) || g.calm(q) || g.carOf(n) || g.helis.of(n)) continue;
      if (home ? !g.gate.may(q, home) : g.gate.insideOf(q)) continue; // walls between: a home's, either way
      const d = Math.hypot(s.x - at.x, s.y + 0.9 - at.y, s.z - at.z);
      if (d < radius) g.npcDamage(n, q, Math.round(damage * (1 - d / radius)), now, 'a crash', at);
    }
  }
}
