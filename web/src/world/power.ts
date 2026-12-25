/**
 * How much of the village's power is left, 1 to 0: on a horror night (world/horror.ts) the houses' windows, the lamps in
 * the rooms and the church's floodlights go down with the street lamps. A uniform's shape, for the shaders that read it.
 * 1 at every other time.
 */
export const powerLeft = { value: 1 };

/** What stays of the light of a room's lamps with the power gone, and in the rooms no torch can light. */
const REST = 0.02;
const REST_FLAT = 0.1;

/**
 * How much of their light the lamps in the rooms give now, 1 to a little: with them out a room keeps its shapes beside the
 * beam of your torch, as by what the lit wall throws back. `flat`: rooms drawn as pictures of their light (cafeRoomsLook.ts
 * plain, on Low), where no torch shows. More is left there, or nobody would find the door.
 */
export function roomLight(flat = false): number {
  const rest = flat ? REST_FLAT : REST;
  return rest + (1 - rest) * powerLeft.value;
}
