import type * as THREE from 'three';

/**
 * Leaves and woven cloth: no glare off them against a low sun. The standard material mirrors at a low angle as any smooth
 * sheet does, however rough it is, so a clipped hedge's flat top and a trampoline's mat turned white before a winter sun
 * where no tree's shadow falls on them (on Low, and in the open). Leaves lie every way; a weave traps the light.
 */
export function noGlare<T extends THREE.MeshStandardMaterial>(material: T, edge = 0.1): T {
  const before = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>\nmaterial.specularF90 = ${edge.toFixed(2)};`);
  };
  const key = material.customProgramCacheKey.bind(material);
  material.customProgramCacheKey = () => `${key()}|noGlare${edge}`;
  return material;
}
