import * as THREE from 'three';

/** The build's three takes the number as a uniform of every lit shader (web/leanThree.ts); `npm run dev`'s doesn't. */
const built = THREE.ShaderChunk.lights_physical_fragment.includes('glareEdge');

/**
 * Leaves and woven cloth: no glare off them against a low sun. The standard material mirrors at a low angle as any smooth
 * sheet does, however rough it is, so a clipped hedge's flat top and a trampoline's mat turned white before a winter sun
 * where no tree's shadow falls on them (on Low, and in the open). Leaves lie every way; a weave traps the light.
 */
export function noGlare<T extends THREE.MeshStandardMaterial>(material: T, edge = 0.1): T {
  if (built) {
    material.userData.glareEdge = edge;
    return material;
  }
  const before = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    shader.uniforms.glareEdge = { value: edge };
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float glareEdge;')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularF90 = glareEdge;');
  };
  const key = material.customProgramCacheKey.bind(material);
  material.customProgramCacheKey = () => `${key()}|noGlare`;
  return material;
}
