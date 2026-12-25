import * as THREE from 'three';

/**
 * Soft edges for what is cut out of a picture (leaves, sprigs of a hedge, road signs, the wires of a fence), on the
 * presets that draw several samples a pixel (Medium and up on a computer, src/sceneComposer.ts).
 *
 * The samples smooth the edge of a shape, but a cut-out's shape is in its picture: all four samples of a pixel took
 * the same yes or no, so leaves kept stairs along their edges and crawled as you moved. Now such a pixel fills as many
 * of its samples as the shape covers of it (alpha to coverage). three has this too, but starts filling at the cut and
 * upward: every leaf half a pixel thinner, spruces bald from afar. Here the edge stays where the cut was.
 *
 * A wire is thinner than a pixel from a few metres on, and its cut-out was gone from there: posts without a fence. A
 * veil (`veil`) is blended instead, as the football pitch's fences: from afar a thin green haze between the posts.
 */
const SOFT = /* glsl */ `
#ifdef USE_ALPHATEST
	#ifdef CUT_VEIL
	if ( diffuseColor.a < 0.02 ) discard;
	#elif defined( ALPHA_TO_COVERAGE )
	diffuseColor.a = clamp( ( diffuseColor.a - alphaTest ) / clamp( fwidth( diffuseColor.a ), 0.02, 1.0 ) + 0.5, 0.0, 1.0 );
	if ( diffuseColor.a < 0.1 ) discard;
	#else
	if ( diffuseColor.a < alphaTest ) discard;
	#endif
#endif
`;
THREE.ShaderChunk.alphatest_fragment = SOFT;

/** Drawn after what else is see-through (road paint, puddles, panes), as it writes no depth. */
export const VEIL_ORDER = 5;

const cuts = new Map<THREE.Material, 'edge' | 'veil'>();
let soft = false;

function set(m: THREE.Material, kind: 'edge' | 'veil'): void {
  if (kind === 'edge') m.alphaToCoverage = soft;
  else {
    m.transparent = soft;
    m.depthWrite = !soft;
    if (soft) (m.defines ??= {}).CUT_VEIL = '';
    else if (m.defines) delete m.defines.CUT_VEIL;
  }
  m.needsUpdate = true;
}

/** This material's cut (its alphaTest) gets a soft edge where the preset has the samples for it. */
export function softCut<M extends THREE.Material>(m: M, kind: 'edge' | 'veil' = 'edge'): M {
  cuts.set(m, kind);
  m.addEventListener('dispose', () => cuts.delete(m));
  if (soft) set(m, kind);
  return m;
}

/** What is cut out on `root` keeps soft edges whatever the preset: for a renderer of its own that has the samples (ui/figureStage.ts). */
export function softAlways(root: THREE.Object3D): void {
  root.traverse((o) => {
    for (const m of [(o as THREE.Mesh).material].flat()) {
      if (!m || cuts.get(m) !== 'edge') continue;
      cuts.delete(m);
      m.alphaToCoverage = m.needsUpdate = true;
    }
  });
}

/** Whether this material may be drawn as a veil: its meshes go last (VEIL_ORDER). */
export const isVeil = (m: THREE.Material): boolean => cuts.get(m) === 'veil';

/** Whether the preset has soft edges now. */
export const softCuts = (): boolean => soft;

/** Follows the preset (main.ts applyQuality). Off, everything is cut as it was, by the same shaders. */
export function setSoftCuts(on: boolean): void {
  if (on === soft) return;
  soft = on;
  for (const [m, kind] of cuts) set(m, kind);
}
