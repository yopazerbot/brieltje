/**
 * An eye used to a home's warm lamps takes a white wall there for white, also where it hangs in the shade: on the screen such a
 * wall read as brown card. In dim light the lamps' tone goes a third of the way back to white, as bright as it was; near a lamp
 * it stays as warm as it is. For the rooms' own faces (world/cafeRoomsLook.ts) and what moves in them (world/homeAir.ts) alike.
 */
const BACK = 0.33;
/** The light, as the shaders take it (irradiance), up to which all of that is taken back, and from which nothing is */
const DIM = 0.2;
const LIT = 0.6;
const EYE = [0.2126, 0.7152, 0.0722];

export const LAMP_TONE = /* glsl */ `
vec3 lampTone( vec3 lamps ) {
  float l = dot( lamps, vec3( ${EYE.join(', ')} ) );
  return mix( lamps, vec3( l ), ${BACK.toFixed(2)} * ( 1.0 - smoothstep( ${DIM.toFixed(2)}, ${LIT.toFixed(2)}, l ) ) );
}
`;

/** The same on the page: the lamps' light in red, green and blue. */
export function lampTone(lamps: readonly number[]): number[] {
  const l = lamps.reduce((sum, v, i) => sum + v * EYE[i], 0);
  const t = Math.max(0, Math.min(1, (l - DIM) / (LIT - DIM)));
  const back = BACK * (1 - t * t * (3 - 2 * t));
  return lamps.map((v) => v + (l - v) * back);
}
