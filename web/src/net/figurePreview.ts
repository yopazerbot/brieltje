import * as THREE from 'three';
import { HAIRS, SKINS, SUITS, type Look } from '../../shared/look.mjs';
import { inEveryday } from '../myLook';
import { hitBoxMaterial } from '../world/hitBox';
import { bodyReady, buildSwat, figureRenderer, figuresPlain, previewMaps, restSkeleton, swatReady, tinted, type Body, type Clothes } from './swat';

/**
 * One figure in a look, for a renderer of its own: the character step of the start screen and the menu's Character panel
 * (ui/figureStage.ts). It asks nothing of the game, so it stands there before the village has begun to load (Yoshi,
 * 25 Dec 2026: "maybe let people chose their charachter before game starts loading?").
 */
const headBox = new THREE.SphereGeometry(0.15, 8, 6);
const bodyBox = new THREE.BoxGeometry(0.5, 1.45, 0.42);

/** The figure, once its model, its clothes and their pictures (`pictures`: what the chip must have) are in; null when there is no model to be had. */
export async function previewFigure(look: Look, color: string, by: THREE.WebGLRenderer, casual: boolean): Promise<{ figure: Body; pictures: THREE.Texture[] } | null> {
  if (!(await swatReady)) return null;
  const body = (await bodyReady(look.body)) ? look.body : 0;
  const build = (clothes: Clothes | null) =>
    buildSwat('', color, SUITS[look.suit], hitBoxMaterial, headBox, bodyBox, null, SKINS[look.skin], body, HAIRS[look.hair], clothes);
  if (inEveryday(look, casual) && !figuresPlain()) {
    const m = await import('./everyday');
    const of = await m.everydayFor(body, by, restSkeleton(body)!);
    if (of) return { figure: build({ of, cloth: m.everydayCloth }), pictures: [of.colour, of.normal] };
  }
  const { normal, aos, tint, ready } = previewMaps(body);
  await ready;
  const figure = build(null);
  // In the game its compressed pictures (normals, shade, tint) belong to the game's renderer and can't go to a second one:
  // the same pictures as plain images (Yoshi, 19 Dec 2026: the preview stood flat and dark beside the figure in the game).
  if (figureRenderer()) figure.root.traverse((o) => {
    const m = (o as THREE.Mesh).material;
    if (!(m instanceof THREE.MeshStandardMaterial) || !(m.normalMap || m.aoMap)) return;
    const plain = m.clone();
    plain.normalMap = normal;
    plain.aoMap = plain.roughnessMap = aos;
    tinted(plain, tint); // a copy doesn't take the tint along
    (o as THREE.Mesh).material = plain;
  });
  return { figure, pictures: [normal, aos, tint] };
}
