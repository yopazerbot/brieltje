import { phone as PHONE } from '../device';
import { CLUMP_TILE } from './lawnClumps';

/**
 * The grass's colour as a garden round here has it (Yoshi, 15 Dec 2026: the village "as realistic, photorealistic as
 * possible, not like a cartoon"), the same for the ground's grass (world/groundShade.ts) and the blades round the eye
 * (world/grassTufts.ts), so the two stay one lawn. The grass photo times its tint had a fifth as much blue as green, the
 * green of a golf course on television; real grass reflects a good third, and in the winter half, when it goes
 * olive and grey. No lawn is one green either: it stands in clumps with dark creases between them, straw-coloured in
 * patches where it is dry or old, thin where the earth shows through (world/lawnClumps.ts).
 *
 * `lawnAt(at)`: the lawn at a place in metres (x, z): how high it stands (0 to 1), how dry it is (0 to 1), and the slope
 * of the clumps' tops along x and z (-1 to 1). The same tile twice, once four times as large and turned, so that no two
 * places are alike and some whole corners of a lawn are thicker or drier than the next.
 *
 * `grassLook(c, lawn, winter, detail)`: c the grass's colour (linear) with its own light and dark, winter 0 to 1
 * (world/season.ts `dull`), detail 0 the colour alone (phones, which have no clumps), 1 the clumps too.
 */
const lawnAt = (read: (uv: string) => string): string => /* glsl */ `
uniform sampler2D lawnClumps;
vec4 lawnAt(vec2 at) {
  vec4 near = ${read(`at / ${CLUMP_TILE.toFixed(2)}`)};
  vec2 wide = ${read(`mat2(0.1919, 0.1313, -0.1313, 0.1919) * at / ${CLUMP_TILE.toFixed(2)} + vec2(0.37, 0.61)`)}.rg;
  return vec4(clamp(near.r * (0.62 + 0.8 * wide.r), 0.0, 1.0), clamp(0.5 * near.g + 0.75 * wide.g - 0.12, 0.0, 1.0), near.ba * 2.0 - 1.0);
}`;

/** For a fragment shader, and for a vertex shader (which has no neighbours to tell how small the tile is drawn: its full size). */
export const LAWN_AT_FRAGMENT = lawnAt((uv) => `texture2D(lawnClumps, ${uv})`);
export const LAWN_AT_VERTEX = lawnAt((uv) => `textureLod(lawnClumps, ${uv}, 0.0)`);

export const GRASS_LOOK_GLSL = /* glsl */ `
vec3 grassLook(vec3 c, vec4 lawn, float winter, float detail) {
  // Three colours of the same brightness (1): summer's green, winter's olive, dry straw.
  const vec3 green = vec3(0.83, 1.07, 0.40);
  const vec3 olive = vec3(0.97, 1.04, 0.57);
  const vec3 straw = vec3(1.20, 0.97, 0.62);
  float light = dot(c, vec3(0.2126, 0.7152, 0.0722)) * mix(1.12, 1.04, winter);
  vec3 own = c * mix(1.12, 1.04, winter);
  vec3 tone = mix(own, light * mix(green, olive, winter), 0.75);
  if (detail > 0.5) {
    tone = mix(tone, light * 1.1 * straw, smoothstep(0.5, 0.95, lawn.y) * mix(0.35, 0.55, winter));
    tone = mix(tone, vec3(0.052, 0.041, 0.027), smoothstep(0.2, 0.02, lawn.x) * 0.4); // the earth in the creases
    tone *= mix(0.74, 1.2, lawn.x);
  }
  return tone;
}`;

/**
 * How far the blades stand round the eye (metres: the dense ones, all of them; 0 none), set by world/grassTufts.ts. The
 * ground between their feet is in their shade: it lies darker there, and the light is on the blades.
 */
export const bladeReach = { near: { value: 0 }, far: { value: 0 } };

/**
 * Each garden plot's own tone, on top of `grassLook`: `gs` is the ground's shading (world/groundShade.ts), whose third
 * channel is the plot's tone on a garden's lawn (its fourth channel over 0.55), `far` how far off the eye is in metres.
 * No two neighbours mow, feed and sow alike: from pale and dry to a deep green. From the air that tells their gardens
 * apart. Close by only a hint of it is left, as a plot's edge often runs across an open lawn, where it showed as a line.
 * Nothing on a phone, where the plots have no tone.
 */
export const plotTone = (gs: string, far: string): string =>
  PHONE
    ? 'vec3(1.0)'
    : `mix(vec3(1.0), mix(vec3(1.7, 1.5, 1.2), vec3(0.62, 0.7, 0.58), smoothstep(0.15, 0.8, ${gs}.b)), max(smoothstep(0.54, 0.6, ${gs}.a), 0.55 - 0.55 * smoothstep(0.36, 0.44, ${gs}.a)) * mix(0.12, 1.0, smoothstep(20.0, 80.0, ${far})))`;

/** The ground's slow variation, 0 yellower to 1 greener: the shading's third channel, even on a garden's lawn, where that holds `plotTone`. */
export const slowTone = (gs: string): string => (PHONE ? `${gs}.b` : `mix(${gs}.b, 0.5, max(smoothstep(0.54, 0.6, ${gs}.a), 1.0 - smoothstep(0.36, 0.44, ${gs}.a)))`);
