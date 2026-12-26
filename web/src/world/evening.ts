/**
 * The evening behind the village's windows, room by room: whether a lamp burns there and how, whether a television is on,
 * whether the curtains are drawn. Made up from each window's own number, so nothing here says anything of who lives there.
 *
 * One set of rules for both kinds of glass, the open-data houses' (world/windows.ts) and the modelled ones'
 * (world/glassLook.ts), as shader text: a room is worked out where it is drawn, from uniforms, and nothing is written per
 * frame. What makes a street at night look lived in:
 *
 * - No two rooms alike. Half have a few lamps standing about, which leave the corners dark; a quarter one small lamp; the
 *   rest a bright lamp at the ceiling. A real street differs from window to window by a factor of ten.
 * - All warm. One room in a few is a little whiter, never blue: only a television is.
 * - It comes on room by room as it gets dark, and goes on changing: a few times an hour someone goes up or to bed.
 * - The curtains are drawn one by one in the blue hour, and glow from the lamp behind them. One household in seven is out.
 */

/** Seconds, for the televisions and the rooms that change; starts again every hour, which the rules below take in their stride. */
export const eveningClock = { value: 0 };

/** Set the clock (each frame, with the night: world/windows.ts setWindowNight). */
export function eveningTime(ms: number): void {
  eveningClock.value = (ms / 1000) % 3600;
}

/**
 * How bright a lit room stands in the picture (times the night, see `eveningGlow`). Worked out through the picture's own tone
 * curve: a wall under a ceiling lamp comes to about 240, 210, 150 of 255 at night, a corner lit by one small lamp to
 * 100, 55, 20.
 */
export const EVENING_STRENGTH = 1.5;

/**
 * For a vertex or a fragment shader (no texture, no derivative). Plain numbers only in `eveningRoom`, so its test can run it
 * (evening.test.mjs).
 */
export const EVENING = /* glsl */ `
float evHash( float n ) {
  float p = fract( n * 0.1031 );
  p *= p + 33.33;
  p *= p + p;
  return fract( p );
}
// One room, from its own number and its household's (each 0 to 1); upper: 1 above the ground floor. Gives how strongly its
// lamps burn (0: dark), how white they are (0 to 1), whether a television is on, and how far its curtains are drawn.
vec4 eveningRoom( float seed, float home, float upper, float night, float power, float time ) {
  float n = seed * 61.0;
  // More rooms downstairs as it gets dark; upstairs a lamp here and there, more of them by full night.
  float share = mix( mix( 0.16, 0.68, smoothstep( 0.05, 0.75, night ) ), mix( 0.03, 0.34, night * night ), upper );
  // Half of the rooms change two to five times an hour, each at its own moment.
  float turns = 2.0 + floor( 4.0 * evHash( n + 3.1 ) );
  float turn = step( 0.5, evHash( n + 5.7 ) ) * floor( fract( time / 3600.0 + evHash( n + 7.9 ) ) * turns );
  float own = fract( evHash( n + home * 3.7 ) + 0.618 * turn );
  float here = step( 0.14, home ); // the rest are out
  float on = here * step( own, share * power - 0.001 );
  float kind = evHash( n + 11.3 );
  float vary = evHash( n + 13.9 );
  float burn = kind < 0.5 ? mix( 0.75, 1.3, vary ) : kind < 0.74 ? mix( 0.2, 0.5, vary ) : mix( 1.4, 2.1, vary );
  float white = kind < 0.5 ? 0.3 * vary : kind < 0.74 ? 0.0 : kind < 0.93 ? 0.5 : 1.0;
  // A television downstairs in one lit room in six, with hardly a lamp beside it: a deep orange one and the screen's blue made pink.
  float screen = on * step( evHash( n + 17.3 ), 0.17 * ( 1.0 - upper ) );
  burn *= screen > 0.5 ? 0.1 : 1.0;
  white = screen > 0.5 ? 0.7 : white;
  // Somebody draws the curtains when it is dark enough for them, most of them upstairs, a third downstairs.
  float late = mix( 0.3, 0.85, evHash( n + 19.1 ) );
  float draws = here * step( evHash( n + home * 5.1 + 23.7 ), mix( 0.34, 0.68, upper ) );
  return vec4( burn * on, white, screen, draws * clamp( ( night - late ) * 40.0, 0.0, 1.0 ) );
}
// How much of the lamps' light shows against what is outside: some at the golden hour already.
float eveningGlow( float night ) {
  return pow( max( night, 0.0 ), 0.75 );
}
// A lamp's colour. Deeper than a bulb's own: the picture's tone curve bleaches what is bright.
vec3 eveningLamp( float white ) {
  return white < 0.5 ? mix( vec3( 1.0, 0.37, 0.08 ), vec3( 1.0, 0.5, 0.17 ), white * 2.0 ) : mix( vec3( 1.0, 0.5, 0.17 ), vec3( 1.0, 0.68, 0.38 ), white * 2.0 - 1.0 );
}
// A television's light in the room: another with every cut, a second or a few apart, and hardly moving in between. Dim, and
// more green in it than a screen has: brighter or bluer the picture's tone curve made it a lilac sheet.
vec3 eveningScreen( float seed, float time ) {
  float shot = evHash( floor( time * 0.41 + seed * 31.0 ) * 1.7 + floor( time * 0.67 + seed * 57.0 ) * 2.9 + seed * 61.0 );
  float light = ( 0.35 + 0.65 * evHash( shot * 61.0 + 1.3 ) ) * ( 0.96 + 0.04 * sin( time * 7.0 + seed * 40.0 ) );
  return light * mix( vec3( 0.026, 0.115, 0.23 ), vec3( 0.09, 0.175, 0.245 ), shot );
}
`;
