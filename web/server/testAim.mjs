// For the checks only: an honest page looks at whom it shoots. A test that sends a 'hit' turns its shooter's look
// (the server's yaw and pitch of them) to the target's chest first, as the page's state would have, so the server's
// aim check (server/hitCheck.mjs) sees a fair shot. A test of that check itself sets the look on its own.

/** Turn `p` (a player record) to the chest of the target of message `m`, when `m` is a 'hit' on a player of `game`. */
export function aimFor(game, p, m) {
  if (m?.t !== 'hit' || !p?.state) return;
  const t = game.players.get(m.target)?.state;
  if (!t) return;
  const s = p.state;
  const dx = t.x - s.x, dz = t.z - s.z;
  const dy = t.y + 1.25 - (s.y + (s.c ? 1.15 : 1.6));
  if (Math.hypot(dx, dz) < 1e-6) return;
  s.yaw = Math.atan2(-dx, -dz);
  s.pitch = Math.atan2(dy, Math.hypot(dx, dz));
}

/**
 * Take the walls out of `game`'s hit check: for the checks that place their players anywhere on the house data's blocks
 * (at the house's corner, through its walls) to test some other rule. The walls' own checks are in hitCheck.test.mjs.
 */
export function openSight(game) {
  game.hitCheck.sight = { walls: 0, clear: () => true };
}
