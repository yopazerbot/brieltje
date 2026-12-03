/**
 * Tints in our models' glTF extras that the game draws otherwise (main.ts gameTextures), without a new export of the
 * model: an export from Blender would lose the light layout and the bake the model carries. Each is changed only
 * while the model still has the tint named here; a model exported anew with a tint of its own keeps that one.
 *
 * - school_yard (tools/school.py): the playground's concrete was the terrace's slabs at #e3e1db, near white in the
 *   sun (about 85% brightness on the screen on a sunny day). Sunlit concrete reads at about two thirds, with its
 *   joints and aggregate showing.
 */
const TINTS: Record<string, [from: string, to: string]> = {
  school_yard: ['#e3e1db', '#a19e97'],
};

/** The tint a model's material `name` is drawn with, given the tint its extras name. */
export function modelTint(name: string, tint: string): string {
  const t = TINTS[name];
  return t && t[0] === tint.toLowerCase() ? t[1] : tint;
}

/**
 * Relief from another shared texture's normal map under a model material's own colour, again without a new export.
 *
 * - caf_wall (tools/sparrenhof.py): the Sparrenhof's white painted brick. Since 3 December it takes the even plaster
 *   texture, so it reads white and not as grey stone; but on Yoshi's photos of 5 November the brick courses show
 *   through the paint as fine lines. The paint keeps the colour even, the bricks' relief stays: the plaster's colour
 *   with the neighbours' brick's normal map (as fine as the old brick texture was, 21 x 5 cm).
 */
const RELIEF: Record<string, string> = {
  caf_wall: 'nb_brick',
};

/** The shared texture whose normal map a model's material `name` takes, if any. */
export function modelRelief(name: string): string | undefined {
  return RELIEF[name];
}
