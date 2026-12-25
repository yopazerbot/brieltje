import type { Object3D, Vector3 } from 'three';

/**
 * A grenade flies from the moment you press the key (world/grenades.ts, as the server counts it), but the arm that throws
 * it lets go a quarter of a second later (net/swat.ts THROW): it was three metres off while the hand was still behind the
 * shoulder (Yoshi, 25 Dec 2026: "arm movement should be better, also when they are holding things"). Only its drawing
 * waits: `goes` s in the hand, and then it comes over to where it really is in `joins` s, fastest at first.
 */
export const HAND = { goes: 0.23, joins: 0.5 } as const;

/** How much of the way from where it really is to the hand it is drawn, `age` s after the throw: 1 in the hand, 0 on its own way. */
export function inHand(age: number): number {
  if (age < HAND.goes) return 1;
  const u = Math.min(1, (age - HAND.goes) / HAND.joins);
  return (1 - u) * (1 - u);
}

/** Where a figure's throwing hand is (the left one, at the knuckles); false when it has none. */
export function throwingHand(root: Object3D, out: Vector3): boolean {
  const e = root.getObjectByName('Middle1L')?.matrixWorld.elements;
  if (e) out.set(e[12], e[13], e[14]);
  return !!e;
}
