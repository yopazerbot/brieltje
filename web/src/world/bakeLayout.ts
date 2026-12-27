import type * as THREE from 'three';

/**
 * The bake a surface of a model takes its light from (world/bakedLight.ts), and with it its snow and its wet; none: undefined.
 * Known from the model's file, before the bake is in. The second texture places alone don't say so: a hand-made house has
 * them for its own light in the evening (world/houseLight.ts).
 */
export function bakeOf(mesh: THREE.Mesh): string | undefined {
  return mesh.geometry.attributes.uv1 ? (mesh.userData as { lmModel?: string }).lmModel : undefined;
}
