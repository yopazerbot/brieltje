import type * as THREE from 'three';

/**
 * The concrete picture without its yellow. Its mean is (141, 134, 111): every tint chosen as a grey came out olive on
 * the kerbs, the gutters, the plinths and the bluestone sills. This evens its three colours out to a faintly warm
 * grey, as bright as it was, in the material's own colour: no new picture, and nothing more to work out for a pixel.
 * Values are linear.
 */
const EVEN = [0.93, 1.0, 1.4] as const;

/** Even out a new material's colour, if it is drawn with the concrete picture. */
export function evenConcrete(color: THREE.Color, tex: string | undefined): void {
  if (tex !== 'concrete') return;
  color.r *= EVEN[0];
  color.g *= EVEN[1];
  color.b *= EVEN[2];
}
