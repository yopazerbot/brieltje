import * as THREE from 'three';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { aoReach } from './aoReach';
import { aoOnOpaque } from './aoOpaque';
import { warmAO } from './world/warmShaders';

/**
 * The ambient occlusion (GTAO, High and Ultra), made the first time a preset asks for it (src/lazyPasses.ts): a chunk
 * of its own, so Low and phones never fetch it. As it was made in main.ts before: the same settings, the same steps.
 * `depth`: the depth the scene is drawn with, read instead of drawing the scene again; `targets`: the composer's two
 * targets, which the scene is drawn into (src/aoOpaque.ts).
 */
export function makeAO(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
  depth: THREE.DepthTexture,
  targets: () => THREE.WebGLRenderTarget[],
): { ao: GTAOPass; opaque: { on: boolean } } {
  const ao = new GTAOPass(scene, camera, window.innerWidth, window.innerHeight);
  ao.updateGtaoMaterial({ radius: 0.6, distanceExponent: 1.5, thickness: 1.5, scale: 1.2, samples: 12 });
  ao.blendIntensity = 0.9;
  aoReach(ao, 150, 300); // none far off, where the depth is too coarse for it and it speckled the land (src/aoReach.ts)
  // The ambient occlusion reads the depth the scene was just drawn with, and works the surfaces' normals out from it.
  // It used to draw the whole scene a second time for its own depth and normals (about 400 draw calls and 1.4 million
  // triangles on High, about a quarter of the frame on a weak graphics chip). This depth is also the true one: a wire
  // fence's gaps, glass, sprites and the zombies' posed bodies come out as they are drawn, where that second drawing,
  // with one plain material for everything, had to leave them out.
  ao.setGBuffer(depth);
  // On the solid scene only, in the middle of its drawing, so mist, smoke, glass and glows are not darkened through
  // (src/aoOpaque.ts). The scene is drawn into the composer's read buffer, which alternates between its two targets.
  const opaque = aoOnOpaque(scene, camera, ao, targets);
  warmAO(renderer, ao); // its shaders compile in the background (world/warmShaders.ts)
  return { ao, opaque };
}
