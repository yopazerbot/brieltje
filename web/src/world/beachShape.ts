import type * as THREE from 'three';

// What the beach crew (world/beach.ts) and its light figures (world/beachLow.ts) have in common; fetched with them.

/**
 * Two looks can share a shape (one draw for both), each hiding what is the other's: `whose` a point is, 1 the first's, 2 the
 * second's, else both's. Kept with the shape: the triangles each of them shows, for where a paintball's paint lands.
 */
export function shareShape(geo: THREE.BufferGeometry, whose: (point: number) => number): void {
  const all = geo.index!.array;
  geo.userData.looks = [2, 1].map((other) => {
    const own: number[] = [];
    for (let t = 0; t < all.length; t += 3) if (whose(all[t]) !== other) own.push(all[t], all[t + 1], all[t + 2]);
    return Uint32Array.from(own);
  });
}

/** Puts `to` where `from` is in a shader; it must be there. */
export function inShader(text: string, from: string, to: string): string {
  if (!text.includes(from)) throw new Error(`not in the shader: ${from}`);
  return text.replaceAll(from, to);
}
