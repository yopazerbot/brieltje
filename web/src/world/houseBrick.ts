import type * as THREE from 'three';
import bond from '../data/brick_bond.json';
import { LAID_NORMAL, laidGlsl } from './laidBrick';
import { NORMAL_DONE } from './shaderText';

/**
 * The main house's facing brick laid by hand (its picture and its bond: tools/house_brick.py; the laying: world/laidBrick.ts):
 * on Medium and up, not on phones, and fetched only there. The picture is 2.1 m wide, and on a facade of nine metres every
 * stain in it came back four times side by side.
 */
const { functions: FUNCTIONS, map: MAP } = laidGlsl(bond);

let mine: THREE.MeshStandardMaterial | undefined;

/** Lays the brick of `m`, or (off: Low) leaves it as its picture alone. */
export function houseBrick(m: THREE.MeshStandardMaterial, on: boolean): void {
  if (!mine) {
    if (!on) return;
    mine = m;
    const before = m.onBeforeCompile;
    const key = m.customProgramCacheKey.bind(m);
    m.onBeforeCompile = (shader, renderer) => {
      before.call(m, shader, renderer);
      if (!m.userData.laid) return;
      shader.fragmentShader = shader.fragmentShader
        .replace('void main() {', `${FUNCTIONS}\nvoid main() {`)
        .replace('#include <map_fragment>', MAP)
        .replace('#include <normal_fragment_maps>', `${LAID_NORMAL}\n${NORMAL_DONE}`);
    };
    m.customProgramCacheKey = () => `${key()}|houseBrick${m.userData.laid ? 1 : 0}`;
  }
  if (!!m.userData.laid === on) return;
  m.userData.laid = on;
  m.needsUpdate = true;
}
