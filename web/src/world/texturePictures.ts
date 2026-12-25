/**
 * Which pictures a surface's texture is made of (web/public/textures/<name>_<kind>.webp): its colour, its relief (normal)
 * and how rough it is. Not every texture has all three of its own; a picture that is asked for and never comes reads as
 * zeros on the graphics chip: a wall lit from behind and glossy as a mirror. No graphics in here, so tests run it as is
 * (every texture a model names has its pictures: texturePictures.test.mjs).
 */

/** The texture whose relief and roughness `name` is drawn with: the grey-jointed brick has only its colours of its own. */
export function reliefOf(name: string): string {
  return name === 'brick_grey' || name === 'claustra_grey' ? 'brick' : name;
}

/** Whether how rough it is comes from a picture. The hedges' leaves, the lawn, dead leaves and the hand-moulded brick have one value all over. */
export function roughFromPicture(name: string): boolean {
  return name !== 'hedge' && name !== 'grass' && name !== 'litter' && name !== 'moulded_brick';
}
