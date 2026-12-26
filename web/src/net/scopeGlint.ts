interface At {
  x: number;
  y: number;
  z: number;
}

/** From here on (m) a sniper's scope that is on you catches the light, a fair warning. Nearer by you see them anyway. */
export const GLINT_FROM = 12;
/** The scope over their feet (m). */
const SCOPE = 1.55;
/** Within 5 degrees of you (its cosine). */
const CONE = 0.996;

/**
 * Whether the scope of someone with their feet at (x, y, z), looking along (lookX, lookY, lookZ), is on `you`: your eyes, or
 * your chest while you are filmed from behind (seeThrough.ts view). All of it is measured from the scope itself.
 */
export function scopeOnYou(x: number, y: number, z: number, lookX: number, lookY: number, lookZ: number, you: At): boolean {
  const dx = you.x - x;
  const dy = you.y - y - SCOPE;
  const dz = you.z - z;
  const far = Math.hypot(dx, dy, dz);
  return far > GLINT_FROM && lookX * dx + lookY * dy + lookZ * dz > CONE * far;
}
