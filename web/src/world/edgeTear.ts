/**
 * How far in the grass comes at a place (metres, x and z), 0 to about 1 of the strip's width (world/edgeStrips.ts `way`):
 * long tongues, tufts and single blades. For the strip itself (world/grassEdges.ts) and for the blades that stand on it
 * (world/grassTufts.ts), so both end on the same torn line. Reads the ground's noise (world/groundNoise.ts).
 */
export const TORN_GLSL = /* glsl */ `
uniform sampler2D edgeNoise;
float tornReach(vec2 at) {
  float tongue = texture2D(edgeNoise, at * 0.11).r;
  float tuft = texture2D(edgeNoise, at * 0.47 + 0.3).r;
  float blade = texture2D(edgeNoise, at * vec2(3.1, 2.7) + 0.6).r;
  return tongue * 0.5 + tuft * 0.4 + (blade - 0.5) * 0.36 - 0.02;
}`;
