import type * as THREE from 'three';
import bond from '../data/moulded_bond.json';
import { followBrickDetail } from './brickSurface';
import { LAID_NORMAL, laidGlsl } from './laidBrick';

/**
 * The hand-moulded brick of the friends' house on Molenhoek (tools/moulded_brick.py), each brick of its walls laid by hand
 * (world/laidBrick.ts), and the rows on end over its windows and at its foot. On Low the wall is its picture alone; phones
 * have the neighbours' brick, which they have anyway (main.ts gameTextures).
 */
const { functions: FUNCTIONS, map: MAP } = laidGlsl(bond, true);

const done = new WeakSet<THREE.Material>();

/** Lays the bricks of a wall's material (its picture `moulded_brick`, its places in metres from a course's foot). Once a material. */
export function mouldedBrick(m: THREE.MeshStandardMaterial): void {
  if (done.has(m)) return;
  done.add(m);
  followBrickDetail(m); // BRICK_DETAIL with the presets, as the other brick walls
  const before = m.onBeforeCompile;
  const key = m.customProgramCacheKey.bind(m);
  m.onBeforeCompile = (shader, renderer) => {
    before.call(m, shader, renderer);
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', `#ifdef BRICK_DETAIL\n${FUNCTIONS}\n#endif\nvoid main() {`)
      .replace('#include <map_fragment>', `#ifdef BRICK_DETAIL\n${MAP}\n#else\n#include <map_fragment>\n#endif`)
      .replace('#include <normal_fragment_maps>', `#ifdef BRICK_DETAIL\n${LAID_NORMAL}\n#else\n#include <normal_fragment_maps>\n#endif`);
  };
  m.customProgramCacheKey = () => `${key()}|mouldedBrick`;
  m.needsUpdate = true;
}
