import * as THREE from 'three';
import { isClayRed, toneClayRoof } from './roofTone';
import { toneBrick } from './brickTone';

/**
 * Tints in our models' glTF extras that the game draws otherwise (main.ts gameTextures), without a new export of the
 * model: an export from Blender would lose the light layout and the bake the model carries. Each is changed only
 * while the model still has the tint named here; a model exported anew with a tint of its own keeps that one.
 *
 * - school_yard (tools/school.py): the playground's concrete was the terrace's slabs at #e3e1db, near white in the
 *   sun (about 85% brightness on the screen on a sunny day). Sunlit concrete reads at about two thirds, with its
 *   joints and aggregate showing.
 * - church_brick (tools/church.py): the church's brick came out a dark maroon. On Yoshi's photos of 5 November it is
 *   a lighter, warmer orange-brown (sunlit about 165/140/118, in shade 86/73/67 on the tower). The square's side of the
 *   church faces away from the game's fixed sun, so it is compared in shade: about twice as light and less purple.
 *   The tower a shade darker and the bricks' own variation: world/churchBrick.ts.
 * - school_brick (tools/school.py): a red tint over the town's brick picture, itself a red brick: the long wall by the
 *   playground stood there in signal red. A red-brown brick now, as calm as the houses' (world/brickTone.ts).
 * - vh_brick at #e0a487 (tools/village_houses_b9.py, the rosy house past the bend south of the square): an orange tint
 *   over a picture that is a red brick with lime on it already: the house glowed orange among its neighbours. The
 *   picture's own rose and pale joints now, a little weathered.
 */
const TINTS: Record<string, [from: string, to: string]> = {
  vh_brick: ['#e0a487', '#cdbab0'],
  school_yard: ['#e3e1db', '#a19e97'],
  church_brick: ['#905d4c', '#bc9478'],
  school_brick: ['#a26454', '#a98a7c'],
};

/** The tint a model's material `name` is drawn with, given the tint its extras name. */
export function modelTint(name: string, tint: string, texture = ''): string {
  const t = TINTS[name];
  if (t && t[0] === tint.toLowerCase()) return t[1];
  // A hand-made village house's clay red roof as it reads on the street (world/roofTone.ts), keyed by its tint. The
  // landmarks matched to Yoshi's photos (the café, the school, the church) keep theirs.
  if (/^vh_roof/.test(name) &&/^#[0-9a-f]{6}$/i.test(tint)) {
    const c = new THREE.Color(tint);
    if (isClayRed(c)) return `#${toneClayRoof(c, parseInt(tint.slice(1), 16) / 0xffffff).getHexString()}`;
  }
  // And its brick walls (world/brickTone.ts). The landmarks' bricks, matched to Yoshi's photos, keep theirs here too.
  if (texture === 'nb_brick' && !LANDMARK_BRICK.test(name) && /^#[0-9a-f]{6}$/i.test(tint)) return `#${toneBrick(new THREE.Color(tint)).getHexString()}`;
  return tint;
}

/** The church's, the school's, the hall's behind it and the Sparrenhof's. */
const LANDMARK_BRICK = /^(church|school|hall|caf)_/;

/**
 * Relief from another shared texture's normal map under a model material's own colour, again without a new export.
 *
 * - caf_wall (tools/sparrenhof.py): the Sparrenhof's white painted brick. Since 3 December it takes the even plaster
 *   texture, so it reads white and not as grey stone; but on Yoshi's photos of 5 November the brick courses show
 *   through the paint as fine lines. The paint keeps the colour even, the bricks' relief stays: the plaster's colour
 *   with the neighbours' brick's normal map (as fine as the old brick texture was, 21 x 5 cm).
 * - hall_roof (tools/lan_hall_outside.py): corrugated sheets in a pale grey, a wave every 18 cm: the brown slats' picture can't get
 *   that light, their relief on the plaster's even colour can.
 */
const RELIEF: Record<string, string> = {
  caf_wall: 'nb_brick',
  hall_roof: 'cladding',
};

/** The shared texture whose normal map a model's material `name` takes, if any. */
export function modelRelief(name: string): string | undefined {
  return RELIEF[name];
}
