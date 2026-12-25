// A helicopter left without a pilot in the air comes down (Yoshi, 12 Dec 2026: "When the pilot leaves the helicopter it
// should come down and crash and then respawn"). Whatever emptied the stick (a jump, a parachute, a lost connection, a
// death), a machine high in the air and not at rest is given CRASH.graceMs for a passenger to take the stick (the
// existing `fly`, Battlefield's seat switch); then it falls, spinning, as a destroyed one does (vehicleDamage.crash), and
// explodes where it lands (crashed), never inside a home (vehicleDamage.falling). Once it falls nobody takes its stick
// (Helis.take). Low down (under the parachute's least height), on a pad or at rest (on a roof the server doesn't know
// too) it stays where it is, as before; so it does while damage counts for nothing (vehicleDamage.open: a result screen,
// a party game, Zombies), and a fall that such a moment cuts short sets those aboard down on the ground.
//
// Who is still aboard when it lands: a rider who could be hit as a player (alive, armed, out of spawn protection, off
// the school grounds) dies in the crash; anyone else (Explore, just back, the school grounds) is set down beside the
// wreck, unhurt. The kill is the attacker's only when they hit it in the last CRASH.creditMs before it started down, were
// not aboard then or at the landing, are not the pilot who left it, still fight, and a hit of theirs on that rider could
// have counted (vehicleDamage.downed); otherwise nobody's ("a crash", as a strongman's death: no player credited). So a
// pilot never profits from leaving their own machine, and one old bullet earns nothing an hour later.
// Its blast: with a credited attacker, theirs with every rule of Game.blast. Without one it is the crash's own, and it
// hurts only when the pilot who left could be hit as a player at that moment and still can at the landing: someone who
// can't be hit (Explore, spawn protection, the school grounds), then or by the time it lands, can't bomb fighters. Then it hurts by distance only players who fight,
// with the rule of a rocket from that pilot (Game.mayBlast: homeGate.mayHurt, inside a home only those who may see in);
// otherwise the explosion is only seen.
//
// Kill forgery and damage avoidance: no message starts, steers or ends a crash. The server's own clock and positions
// decide when the stick is empty, who left it and whether they could be hit then, how high the machine is (its own
// floor), the fall, who is aboard at the landing, the blast and who is credited; a page can only leave its seat (always
// granted) or take an empty stick before the fall (the existing, checked `fly`).
import { DROP } from '../shared/parachute.mjs';
import { homeAt } from '../shared/homes.mjs';
import { allOf } from './hearts.mjs';

/** ms after the stick was left before the machine starts to come down; how long a hit keeps its credit for a crash (ms). */
export const CRASH = { graceMs: 2000, creditMs: 10_000 };

export class HeliCrash {
  /** `game`: the Game; `grenade`: shared/grenade.json (the crash's blast is a grenade's). */
  constructor(game, grenade) {
    this.game = game;
    this.grenade = grenade;
    /** machine id -> { by, fair }: who last left its stick, and whether they could be hit as a player then */
    this.leavers = new Map();
  }

  /** Could `p` be hit as a player now: armed, out of spawn protection, not on calm ground (Game.fightCalm). */
  fair(p, now) {
    return !!p?.state?.armed && now >= (p.protectedUntil || 0) && !this.game.fightCalm(p);
  }

  /** From Helis.release: `name` (`p`) left the stick of `h`. A death aboard counts as fair: they were hit. */
  left(h, name, p, now) {
    this.leavers.set(h.id, { by: name, fair: !!p && (!p.alive || this.fair(p, now)) });
  }

  /** From the game's tick: every machine high in the air whose stick has been empty CRASH.graceMs comes down. */
  tick(now) {
    const g = this.game;
    const H = g.helis;
    const vd = g.vehicleDamage;
    if (g.fenced() || !g.rules.heli || g.lan?.frozen || !vd.open()) return; // a game empties them (helis.tick); the freeze holds everything; damage closed: nothing starts
    for (const h of H.machines.values()) {
      if (h.seats[0] || vd.out('heli', h.id)) continue;
      const left = H.inner.get(h.id)?.noPilotAt;
      if (left == null || now - left < CRASH.graceMs) continue;
      if (h.g === 1 || H.onPad(h) || h.y - H.floor(h.x, h.z) < DROP.jumpMin) continue; // at rest or low: it stays
      const leaver = this.leavers.get(h.id) ?? { by: null, fair: false };
      vd.crash(h, now, this.credit(h, leaver, now), leaver);
    }
  }

  /** Who a crash starting now is credited to: the last attacker, if recent, here, armed, not aboard, not who left. */
  credit(h, leaver, now) {
    const g = this.game;
    const r = g.vehicleDamage.recs.get(`heli:${h.id}`);
    const by = r?.by;
    if (!by || now - (r.byAt ?? -Infinity) > CRASH.creditMs || by === leaver.by || h.seats.includes(by)) return null;
    return g.players.get(by)?.state?.armed ? by : null;
  }

  /**
   * It landed (vehicleDamage.fall): those aboard who could be hit die, the kill the attacker's where it could count, else
   * a crash's; the others are set down beside it. Then the blast. `r`: its damage record (`by`: who is credited, or null;
   * `left`: the pilot who left), `at`: where it came down.
   */
  crashed(r, v, at, now) {
    const g = this.game;
    const vd = g.vehicleDamage;
    const by = r.by && !v.seats.includes(r.by) ? r.by : null;
    const shooter = by ? g.players.get(by) : null;
    for (const n of v.seats.filter((x) => typeof x === 'string')) {
      const q = g.players.get(n);
      if (!q) continue;
      if (shooter && vd.downed(shooter, r, q, n, at, now)) g.damage(by, shooter, n, q, allOf(q), false, 'wreck', now, (msg) => vd.named(r, msg, 'killer', g.gate.insideOf(q)));
      else if (q.alive && this.fair(q, now)) g.npcDamage(n, q, allOf(q), now, 'a crash');
      if (g.helis.of(n)) g.helis.release(n, now, true); // spared: on the floor beside it, unhurt
    }
    if (shooter?.state?.armed) return g.blast(by, at, 'wreck', new Set(), r.act);
    // Fair when they left AND still now (TOCTOU): holstering, spawn protection or calm ground under the parachute
    // between the jump and the landing makes the blast harmless, never a safe bomb. Gone or dead: as when they left.
    const pilot = r.left?.by ? g.players.get(r.left.by) : null;
    const fair = r.left?.fair && (!pilot || !pilot.alive || this.fair(pilot, now));
    this.blastFree(at, now, fair ? pilot ?? true : null, r.left?.by ?? null);
  }

  /**
   * The crash's own blast, nobody's: always seen; it hurts, as a grenade's by distance, only with `from` set: the pilot
   * who left (a rocket of theirs' rule, Game.mayBlast), or `true` when they have gone (a home's walls rule alone).
   * `pilot`: that pilot's name; their team-mates in a team match are never hurt by it.
   */
  blastFree(at, now, from, pilot = null) {
    const g = this.game;
    g.broadcastEvent({ t: 'blast', by: '', w: 'wreck', x: at.x, y: at.y, z: at.z }, at, null);
    if (!from || g.modes.noShooting || g.modes.zombies || g.lan?.frozen || g.roundOver) return;
    const home = homeAt(at.x, at.z, at.y);
    const { radius, damage } = this.grenade;
    for (const [n, q] of [...g.players]) {
      const s = q.state;
      if (!s || !q.alive || !this.fair(q, now) || g.carOf(n) || g.helis.of(n)) continue;
      if (pilot && pilot !== n && g.modes.friends(pilot, n)) continue; // a team-mate of the pilot who left
      if (from === true ? (home ? !g.gate.may(q, home) : g.gate.insideOf(q)) : !g.mayBlast(from, q, n, at, null)) continue;
      const d = Math.hypot(s.x - at.x, s.y + 0.9 - at.y, s.z - at.z);
      if (d < radius) g.npcDamage(n, q, Math.round(damage * (1 - d / radius)), now, 'a crash', at);
    }
  }
}
