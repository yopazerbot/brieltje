/**
 * The orange vest of the zombie that throws cobblestones (world/hurler.ts): a road worker's, over its overalls, so you know it
 * from afar. It is painted on the body where that stands at rest (`p`), in both shapes of it (the plain one of Low and the
 * real-looking one, world/horde.ts): open in a V at the neck, no sleeves, two reflecting bands round it and one over each shoulder.
 *
 * `n`: which way the skin faces at rest; `px`: a pixel's width there. Gives its colour and how much of it is here; `shine`: how
 * much of that is a reflecting band. At night those throw a little of what light there is back at you.
 */
export const VEST_GLSL = /* glsl */ `
vec4 zVest(vec3 p, vec3 n, float px, out float shine) {
  float e = clamp(px, 0.0012, 0.02), side = abs(p.x);
  float hem = p.y - 0.79 - 0.012 * sin(p.x * 23.0 + 1.0);
  float hole = mix(0.2, 0.152, smoothstep(1.05, 1.21, p.y)) - side;
  float neck = (p.z > 0.03 ? 1.055 + side * 2.9 : 1.268 + side * 0.6) - p.y;
  float in_ = min(min(hem, hole), neck);
  float on = smoothstep(-e, e, in_);
  float round1 = smoothstep(-e, e, 0.022 - abs(p.y - 0.925)), round2 = smoothstep(-e, e, 0.022 - abs(p.y - 1.045));
  float over = smoothstep(-e, e, 0.02 - abs(side - 0.108)) * step(1.045, p.y);
  shine = on * max(max(round1, round2), over) * smoothstep(0.004, 0.004 + e, in_);
  vec3 c = mix(vec3(0.93, 0.17, 0.018), vec3(0.5, 0.52, 0.53), shine);
  // Its edging, and where it shuts in front.
  c *= mix(0.32, 1.0, smoothstep(0.004, 0.004 + e, in_ - 0.003));
  if (p.z > 0.03) c *= mix(0.4, 1.0, smoothstep(0.0015, 0.0015 + e, side));
  return vec4(c, on);
}
`;
