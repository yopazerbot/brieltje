/**
 * Loose stones side by side, worked out in a shader: crushed stone on a drive (world/wornGravel.ts), the pebbles washed out of
 * a piece of concrete (world/houseFine.ts). Each place belongs to the stone whose middle is nearest: so each stone has a flat,
 * angular outline of its own, and a number of its own for its colour and the way it leans. No picture and no memory.
 */
export const STONES_GLSL = /* glsl */ `
vec3 stoneHash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yxz + 33.33);
  return fract((q.xxy + q.yzz) * q.zyx);
}
// The stone at p (one is about 1 across): p from its middle, its own number (0 to 1), and how far p is from its edge.
vec4 stoneAt(vec2 p) {
  vec2 cell = floor(p), f = p - cell, to = vec2(0.0);
  float d1 = 9.0, d2 = 9.0, own = 0.0;
  for (int i = 0; i < 9; i ++) {
    vec2 o = vec2(float(i % 3) - 1.0, float(i / 3) - 1.0);
    vec3 h = stoneHash(cell + o);
    vec2 r = o + 0.06 + 0.88 * h.xy - f;
    float d = dot(r, r);
    if (d < d1) { d2 = d1; d1 = d; to = r; own = h.z; }
    else if (d < d2) d2 = d;
  }
  return vec4(-to, own, sqrt(d2) - sqrt(d1));
}`;
