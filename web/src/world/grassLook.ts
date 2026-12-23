import { phone as PHONE } from '../device';

/**
 * The grass's colour as a garden round here has it (Yoshi, 15 Dec 2026: the village "as realistic, photorealistic as
 * possible, not like a cartoon"), the same for the ground's grass (world/groundShade.ts) and the blades round the eye
 * (world/grassTufts.ts), so the two stay one lawn. The grass photo times its tint had a fifth as much blue as green, the
 * green of a golf course on television; real grass reflects a good third, and in the winter half, when it goes
 * olive and grey. No lawn is one green either: straw-coloured patches of a metre or a few where it is dry or old, and
 * thin ones where the earth shows through.
 *
 * `grassLook(c, at, winter, detail)`: c the grass's colour (linear) with its own light and dark, at the place in metres
 * (x, z), winter 0 to 1 (world/season.ts `dull`), detail 0 the colour alone (phones), 1 the patches too. No texture.
 */
export const GRASS_LOOK_GLSL = /* glsl */ `
float glHash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float glNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(glHash(i), glHash(i + vec2(1.0, 0.0)), f.x), mix(glHash(i + vec2(0.0, 1.0)), glHash(i + 1.0), f.x), f.y);
}
vec3 grassLook(vec3 c, vec2 at, float winter, float detail) {
  // Three colours of the same brightness (1): summer's green, winter's olive, dry straw.
  const vec3 green = vec3(0.83, 1.07, 0.40);
  const vec3 olive = vec3(0.97, 1.04, 0.57);
  const vec3 straw = vec3(1.20, 0.97, 0.62);
  float light = dot(c, vec3(0.2126, 0.7152, 0.0722)) * mix(1.12, 1.04, winter);
  vec3 own = c * mix(1.12, 1.04, winter);
  vec3 tone = mix(own, light * mix(green, olive, winter), 0.75);
  if (detail > 0.5) {
    float far = glNoise(at / 7.3 + 3.7), mid = glNoise(at / 2.1 - 5.1), near = glNoise(at / 0.55);
    float dry = smoothstep(0.5, 0.82, 0.45 * far + 0.35 * mid + 0.2 * near);
    tone = mix(tone, light * 1.18 * straw, dry * mix(0.45, 0.65, winter));
    float thin = smoothstep(0.6, 0.85, 0.3 * (1.0 - far) + 0.4 * glNoise(at / 1.3 + 11.0) + 0.3 * near);
    tone = mix(tone, vec3(0.052, 0.041, 0.027), thin * 0.45);
    tone *= 0.9 + 0.2 * mid;
  }
  return tone;
}`;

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
