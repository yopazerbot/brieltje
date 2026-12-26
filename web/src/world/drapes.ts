/**
 * How a drawn curtain hangs, and how it glows from the lamp behind it: for the open-data houses' windows (world/windows.ts)
 * and those of the hand-made ones (world/glassLook.ts). Equal stripes, as bright on the left as on the right, read as printed
 * paper. Cloth on a rail falls in folds from a hand to a foot wide, each as deep as it happens to be, and leans a little on its
 * way down. The light behind it falls off from the lamp to all sides; at either side the cloth is pushed together in the
 * shade of the wall, and its hem lies double, below what the lamp reaches.
 */
export const DRAPES_GLSL = /* glsl */ `
#ifndef DRAPES // a window of world/windows.ts that also mirrors the street (glassLook.ts probeOn) gets this twice
#define DRAPES
/** The cloth's own shade, 1 on a fold's crest. x: metres along it; high: metres up; seed: 0 to 1, the window's own. */
float drapeFolds( float x, float high, float seed ) {
  float at = x / 0.15 + 0.6 * sin( x * 2.9 + seed * 6.3 ) + 0.28 * sin( x * 7.3 + seed * 17.0 ) + 0.12 * sin( high * 1.7 + x * 3.0 + seed * 9.0 );
  float own = fract( sin( floor( at ) * 12.9898 + floor( seed * 97.0 ) * 4.1414 ) * 437.585 ); // it changes on a crest, where it isn't seen
  float down = 0.5 - 0.5 * cos( at * 6.28318 );
  return 1.0 - mix( 0.16, 0.52, own ) * mix( down * down, 0.375, clamp( fwidth( at ) * 1.6, 0.0, 1.0 ) );
}
/** What comes through of the lamp behind it. at, lamp: metres from the pane's lower left corner; size: the pane's. */
float drapeGlow( vec2 at, vec2 size, vec2 lamp ) {
  vec2 d = at - lamp;
  float g = 0.28 + 1.05 * exp( - 1.5 * dot( d, d ) );
  g *= mix( 0.5, 1.0, smoothstep( 0.0, min( 0.24, 0.3 * size.x ), min( at.x, size.x - at.x ) ) );
  // Not over a door or in the light above a window: that cloth has no hem in sight.
  if ( size.y > 0.9 ) g *= mix( 0.55, 1.0, smoothstep( 0.0, 0.45, at.y ) ) * mix( 0.78, 1.0, smoothstep( 0.07, 0.085, at.y ) );
  return g;
}
#endif`;
