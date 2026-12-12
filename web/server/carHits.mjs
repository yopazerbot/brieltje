// A car is no hiding place in free play (Yoshi, 12 Dec 2026; players: "we kunnen elkaar niet afknallen als we in de auto
// zitten"; then: "When the car is fully broken, it should explode and those in it killed"). Before, anyone in a car, on
// a bike or in a helicopter was out of every fight. Now, outside a team match:
// - a car someone sits in that the attacker could fight takes the bullets, grenades and rockets itself, with the team
//   match's numbers and stages (server/vehicleDamage.mjs): smoke under half, fire under a fifth, and then it burns down
//   by itself (about 20 s: the warning to bail out, as the big open-world games give it);
// - its riders stay out of reach of every shot and blast while inside, and still can't shoot from it (Game.hit, inCar);
// - at zero it explodes (vehicleDamage.destroy, the team match's own end): everyone still inside whom a hit of the
//   attacker's could have counted is killed, the kill the attacker's in the kill feed, a respawn as for any death; the
//   others get out alive; its blast hurts players round it as a grenade's (Game.blast 'wreck'); the burnt wreck goes and
//   comes back whole at its parking place;
// - a helicopter the same (Yoshi, 12 Dec 2026: "Helicopters should also take damage"): smoke, fire, burning down; at
//   zero those aboard are killed, the kill the attacker's; in the air it comes down burning, spinning, and explodes
//   where it lands (vehicleDamage.fall), on the ground at once; the wreck goes back to its pad;
// - a bike gives no cover: its rider is hit by bullets and blasts as on foot (shielded below), and still can't shoot
//   from the saddle.
//
// Hit and kill forgery: every check of vehicleDamage.hit stays (a gun carried and held, its rate on the one clock of all
// hits, its pellets, the car within range and in front of the shooter's eyes as the server has them, the school
// grounds, the locked homes), and on top here: the car must hold a rider the attacker could hit now (fairRider: alive,
// armed, out of spawn protection, no teammate, off the school grounds, not behind a locked home's gate). So a page can't
// wreck the village's parked cars, nor a car of someone in Explore, nor one of its own team. The page never sends a
// number, a death or a kill: the damage is the gun's, the explosion and who dies are the server's (destroy, downed).

/**
 * Cars and helicopters take damage outside a team match: in free play only (no party game, no Zombies, no team game's
 * lobby or result), not in a room's own game (a duel). The host's freeze refuses the messages themselves (game.mjs
 * handle) and holds a burning vehicle's fire (vehicleDamage.tick).
 */
export function freeFight(game) {
  const m = game.modes;
  return !!m && m.state?.kind === 'free' && !m.teamMatch && !m.noShooting && !game.room;
}

/** Who sits in it: a car's driver and passenger, a helicopter's seats. */
const riders = (v) => (Array.isArray(v.seats) ? v.seats : [v.driver, v.passenger]).filter((n) => typeof n === 'string');

/**
 * In car or helicopter `v`, someone `name` (`p`) could hit now, by Game.hit's gates on a target: alive, armed (not in Explore), out of
 * spawn protection, not themselves or a teammate, off the school grounds, and neither inside a home the other may not
 * see into (homeGate.mayHurt).
 */
export function fairRider(game, name, p, v, now) {
  return riders(v).some((n) => {
    const q = game.players.get(n);
    if (!q || n === name || !q.alive || !q.state?.armed || now < (q.protectedUntil || 0)) return false;
    return !game.modes.friends(name, n) && game.gate.mayHurt(p, q) && !game.fightCalm(q);
  });
}

/**
 * A hit on a car or a helicopter in free play counts as a fight for both sides, as a hit on a player does (Game.damage): its riders
 * can't holster to make it safe at once (Game.inPlayerFight) nor leap into another car (fightRefused), and the attacker
 * can't hop into a seat (hitAt).
 */
export function struck(game, name, v, now) {
  const shooter = game.players.get(name);
  if (shooter) shooter.hitAt = now;
  for (const n of riders(v)) {
    const q = game.players.get(n);
    if (!q || n === name) continue;
    q.hurtAt = now;
    q.hurtByPlayerAt = now;
  }
}

/** Out of reach of shots and blasts: in a car or a helicopter. A bike's rider is not (see the file's head). */
export function shielded(game, name) {
  return !!game.carOf(name) || !!game.helis.of(name);
}
