import * as THREE from 'three';
import { brickCopy } from './brickSurface';
import type { BakeSky } from './environment';
import { snowOn } from './snowCover';
import { halfSize, loadFile } from './textureFiles';
import { wallDusk, wallNoon } from './wallDusk';
import { sunOnWalls } from './wallSun';

/**
 * Baked light and wear on our own building models (tools/bake/: the light worked out in Blender's Cycles from
 * the sky photo and the sun, with the whole village round each model). A model's surfaces with a light layout
 * (a second UV map; their glTF extras name the model, its page and the layout's id) get from their page:
 *
 * - the sky's light as it really reaches them: dimmer in corners, under eaves, in porches and between houses,
 *   with the light bounced off the ground and the walls round them, in their colours. It takes the place of
 *   the sky photo's even light; the hemisphere light's fill stays only as far as the sky is open there.
 * - the sun's shadow of everything round them (other houses, trees, the model itself): the real-time sun is
 *   dimmed by it, so the whole village has shadows, not only the 17 m round the main house. It is the sky photo's sun's
 *   (48 degrees): when the day's sun stands elsewhere (world/environment.ts) a picture made in the game for that sun
 *   takes its place (world/wallDusk.ts wallNoon), and at dusk the low sun's long shadows, another such picture, as the
 *   sun goes down.
 * - the sky's reflections dimmed where little sky is seen, so recesses don't shine.
 * - wear: dust in corners and under sills and eaves, streaks where rain runs down. Patchy, with a little noise
 *   in the world's own coordinates on top, so no two walls look alike. No green: the wear page's G channel
 *   (algae and moss) isn't drawn (Yoshi: it made the houses ugly). No dirt splashed up at the foot of the walls:
 *   the wear pages are encoded without it (Yoshi, 18 Nov 2026: "Yes, remove it").
 *
 * Costs per pixel of a baked surface: five texture reads more than before (light, wear, noise three times; the sky's
 * even light is read once, as before), one more for the day's noon picture when the day's sun stands off the photo's
 * and one for dusk's while it shows; on Low three fewer (no noise): measured on this PC's integrated chip at the
 * church square, Low went from about 8.3 to 9.2 ms a frame with the noise. Only a model whose bake has the same layout id is changed, so a model
 * built again without being baked again just keeps the real-time light.
 */

interface BakeInfo {
  id: string;
  pages: number;
  size: number;
  scale: number;
  /** "sunless": baked under the sky photo with its sun painted out (tools/bake/bake_buildings.py); older bakes hold it */
  sky?: string;
}

let noise: THREE.DataTexture | null = null;

/** A tiling noise texture (256 px): R patches, G a second pattern for the rain's streaks. Made once, in code. */
function noiseTexture(): THREE.DataTexture {
  if (noise) return noise;
  const N = 256;
  const data = new Uint8Array(N * N * 4);
  const lattice = (seed: number, period: number) => {
    const v = new Float32Array(period * period);
    let s = seed;
    for (let i = 0; i < v.length; i++) {
      s = (s * 16807) % 2147483647;
      v[i] = s / 2147483647;
    }
    return (x: number, y: number) => {
      const fx = (x / N) * period;
      const fy = (y / N) * period;
      const ix = Math.floor(fx);
      const iy = Math.floor(fy);
      const tx = fx - ix;
      const ty = fy - iy;
      const sx = tx * tx * (3 - 2 * tx);
      const sy = ty * ty * (3 - 2 * ty);
      const at = (i: number, j: number) => v[((j % period) + period) % period * period + (((i % period) + period) % period)];
      const a = at(ix, iy) + (at(ix + 1, iy) - at(ix, iy)) * sx;
      const b = at(ix, iy + 1) + (at(ix + 1, iy + 1) - at(ix, iy + 1)) * sx;
      return a + (b - a) * sy;
    };
  };
  const octaves = (seed: number) => [lattice(seed, 8), lattice(seed + 11, 16), lattice(seed + 23, 32), lattice(seed + 37, 64)];
  const r = octaves(1234);
  const g = octaves(98765);
  const fbm = (o: ((x: number, y: number) => number)[], x: number, y: number) => (o[0](x, y) * 8 + o[1](x, y) * 4 + o[2](x, y) * 2 + o[3](x, y)) / 15;
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const i = (y * N + x) * 4;
      data[i] = Math.round(fbm(r, x, y) * 255);
      data[i + 1] = Math.round(fbm(g, x, y) * 255);
      data[i + 2] = 0;
      data[i + 3] = 255;
    }
  }
  noise = new THREE.DataTexture(data, N, N);
  noise.wrapS = noise.wrapT = THREE.RepeatWrapping;
  noise.magFilter = THREE.LinearFilter;
  noise.minFilter = THREE.LinearMipmapLinearFilter;
  noise.generateMipmaps = true;
  noise.needsUpdate = true;
  return noise;
}

const VERTEX_PARS = /* glsl */ `
varying vec3 vBakeWorld;
varying vec3 vBakeNormal;
`;
const VERTEX = /* glsl */ `
vBakeWorld = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;
vBakeNormal = normalize( mat3( modelMatrix ) * objectNormal );
`;
const FRAGMENT_PARS = /* glsl */ `
uniform sampler2D bakeWear;
uniform sampler2D bakeNoise;
uniform vec4 bakeMood; // x: scale of the sky's light, y: contrast kept (1 all), z: its pivot, w: wet
uniform sampler2D bakeDuskMap; // the dusk sun's shadow on the page (world/wallDusk.ts)
uniform float bakeDuskK; // how much of it to show (0: noon's alone)
uniform sampler2D bakeNoonMap; // the day's noon sun's shadow on the page, where it stands off the photo's (world/wallDusk.ts wallNoon)
uniform float bakeNoonK; // how much of it to show (0: the bake's own)
uniform vec4 bakeSkySun; // the sunny photo's sun as a bake holds it: its way (world) and light per unit of cosine
uniform float bakeSunless; // 1: the bake was made without the photo's sun
uniform float bakeSkySunShare; // how much of it the real-time sun stands for now (0 under clouds, 1 in the sun)
uniform float bakeWholeSky; // the whole sunny photo's light onto open ground, its sun in it (for the snow)
varying vec3 vBakeWorld;
varying vec3 vBakeNormal;
`;

/**
 * The weather (world/weather.ts), shared by every baked material: the bake holds the sunny day's light, worked out
 * under that sky with its sun in it. Under another sky its light is scaled to that sky's (x), and its contrast is
 * pressed together round a pivot (y below 1: the side towards the sun and the sun's bounce stand out less under
 * clouds; the corners and eaves keep their share), and the walls darken a little where they are wet (w), most where
 * the rain runs down (the wear page's B). Its sun shadow (the page's A) dims only the real-time sun, which the weather
 * turns off under clouds and makes the moon at night, from the same side. Uniforms only: nothing compiles again.
 */
export const bakeMood = { value: new THREE.Vector4(1, 1, 3, 0) };

/**
 * The sky photo's sun in the bakes. Bakes made before 3 Dec 2026 worked out the sky's light in Cycles from the whole
 * photo, its sun in it, so every texel that saw the sun holds it on top of the real-time sun (and its bounce twice).
 * Bakes marked "sunless" (tools/bake/bake_buildings.py paints it out, as world/environment.ts does) hold neither.
 * The photo's direct sun on a texel is known from its own sight of the sun (the page's A, noon's, the same sun): xyz
 * the photo's sun in the world, w its light per unit of cosine as a bake holds it (the sky at 0.9, as
 * tools/bake/export_scene.js has it).
 *
 * While a real-time sun (or the moon) shines (`share` 1) a bake's light is without it: an older bake loses it, a
 * sunless one is as made. Under clouds (`share` 0) both hold it, as the bakes were tuned there (scaled to the grey sky,
 * their contrast pressed together: bakeMood): an older bake as made, a sunless one gets it added. So the two kinds
 * look alike in every weather, apart from the older bakes' doubled bounce.
 */
const bakeSkySun = { value: new THREE.Vector4(0, 1, 0, 0) };
const bakeSkySunShare = { value: 1 };
const bakeWholeSky = { value: 3 };

/**
 * The sun of the photo the bakes were made under (the 48-degree one, environment.bake, whatever sunny photo the day
 * shows) for the bakes (world/weather.ts, each frame): `share` 0 to 1, how much of it the real-time sun stands for;
 * `whole` that whole photo's light onto open ground (what the snow's open sky is measured against).
 */
export function setBakeSkySun(sunny: BakeSky, share: number, whole: number): void {
  const s = sunny.bright;
  bakeSkySun.value.set(s.x, s.y, s.z, (0.9 * Math.PI * sunny.sun) / Math.max(s.y, 0.1));
  bakeSkySunShare.value = share;
  bakeWholeSky.value = whole;
}

/** The photo's direct sun as a bake holds it on this texel (where the bake saw the sun), for an older bake's or a sunless one's. */
const PHOTO_SUN = /* glsl */ `
float bakePhotoSunOf( vec4 texel ) {
  return bakeSkySun.w * max( dot( normalize( vBakeNormal ), bakeSkySun.xyz ), 0.0 ) * texel.a;
}
`;
/** After the surface's colour is known: the light page's texel (used below) and the wear on the colour. */
const WEAR = /* glsl */ `
vec4 bakeTexel = texture2D( lightMap, vLightMapUv );
// The sun's shadow: noon's from the bake, at dusk the low sun's as far as it is down (world/wallDusk.ts).
float bakeSun = bakeTexel.a;
if ( bakeNoonK > 0.0 ) bakeSun = mix( bakeSun, texture2D( bakeNoonMap, vLightMapUv ).r, bakeNoonK );
if ( bakeDuskK > 0.0 ) bakeSun = mix( bakeSun, texture2D( bakeDuskMap, vLightMapUv ).r, bakeDuskK );
{
  vec3 wear = texture2D( bakeWear, vLightMapUv ).rgb;
  #ifdef BAKE_FINE
    vec3 wn = normalize( vBakeNormal );
    float patchy = texture2D( bakeNoise, vBakeWorld.xz * 0.37 + vBakeWorld.y * 0.23 ).r;
    vec2 along = normalize( vec2( - wn.z, wn.x ) + 1e-4 );
    // The runs' pattern came again every half metre, so they hung along a wall like the teeth of a comb (24 Dec 2026). A slow
    // change along the wall now pulls it apart here and together there, and leaves some stretches nearly clean.
    float way = dot( vBakeWorld.xz, along );
    float slow = texture2D( bakeNoise, vec2( way * 0.061, vBakeWorld.y * 0.01 ) ).r;
    float runs = texture2D( bakeNoise, vec2( way * 0.53 + slow * 1.15, vBakeWorld.y * 0.05 ) ).g + 0.9 * ( slow - 0.5 );
  #else
    float patchy = 0.5; // Low: the wear map alone, without the fine pattern (two texture reads less)
    float runs = 0.55;
  #endif
  float grime = clamp( wear.r * ( 0.55 + 0.9 * patchy ) + wear.b * smoothstep( 0.5, 0.8, runs ) * 0.6, 0.0, 1.0 );
  diffuseColor.rgb *= mix( vec3( 1.0 ), vec3( 0.6, 0.56, 0.5 ), grime * 0.8 );
  diffuseColor.rgb *= 1.0 - bakeMood.w * ( 0.12 + 0.3 * wear.b ); // wet: darker, most where the rain runs
}
`;
/** The sky's light from the page (stored as its square root), the hemisphere's fill as far as the sky is open. */
const INDIRECT = /* glsl */ `
float bakeOpen = 1.0;
#if defined( RE_IndirectDiffuse )
  vec3 bakeIrradiance = bakeTexel.rgb * bakeTexel.rgb * lightMapIntensity;
  float bakeLum = dot( bakeIrradiance, vec3( 0.2126, 0.7152, 0.0722 ) );
  {
    // The sky photo's sun where the bake saw it (bakeSkySun above): out of an older bake while the real-time sun
    // shines (never below a fifth), into a sunless one under clouds.
    float bakeWhole = max( bakeLum, 1e-5 );
    float bakePhotoSun = bakePhotoSunOf( bakeTexel );
    bakeLum = bakeSunless > 0.5 ? bakeLum + bakePhotoSun * ( 1.0 - bakeSkySunShare ) : max( bakeLum - bakePhotoSun * bakeSkySunShare, 0.2 * bakeLum );
    // Never less than about a quarter of what open ground gets from the sky: by day a wall in the shade still gets light off
    // the street and the walls across it. The bakes had some at nothing (a neighbour's block against the wall, a
    // garden's conifers as closed cones), and those stood pitch black in the middle of the day.
    float bakeLeast = 0.28 * max( bakeWholeSky - bakeSkySun.w * bakeSkySun.y, 0.0 );
    bakeLum = sqrt( bakeLum * bakeLum + bakeLeast * bakeLeast );
    bakeIrradiance *= bakeLum / bakeWhole;
  }
  // The weather's sky (bakeMood above): its contrast round the pivot, then its strength.
  float bakeSunny = max( bakeLum, 1e-5 );
  bakeLum = bakeMood.z * pow( bakeSunny / bakeMood.z, bakeMood.y ) * bakeMood.x;
  bakeIrradiance *= bakeLum / bakeSunny;
  #if defined( USE_ENVMAP ) && defined( ENVMAP_TYPE_CUBE_UV )
    vec3 bakeSky = getIBLIrradiance( geometryNormal );
    float skyLum = max( dot( bakeSky, vec3( 0.2126, 0.7152, 0.0722 ) ), 1e-4 );
    bakeOpen = clamp( bakeLum / skyLum, 0.0, 1.0 );
    // The bake's brightness in the open sky's colour, as on surfaces without a bake: its own colour (the light
    // bounced off lawns and hedges) tinted walls green in blotches (Yoshi). A little of it stays.
    bakeIrradiance = mix( bakeSky * ( bakeLum / skyLum ), bakeIrradiance, 0.15 );
  #else
    bakeIrradiance = mix( vec3( bakeLum ), bakeIrradiance, 0.15 );
  #endif
  irradiance = bakeIrradiance + irradiance * bakeOpen;
#endif
`;

let warned = false;

/** The program's lighting with the bake in it; false if three.js's chunks changed so the patch no longer fits. */
function patchLights(shader: THREE.WebGLProgramParametersWithUniforms): boolean {
  const begin = THREE.ShaderChunk.lights_fragment_begin;
  const maps = THREE.ShaderChunk.lights_fragment_maps;
  const dirInfo = 'getDirectionalLightInfo( directionalLight, directLight );';
  const specular = '#if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular )';
  const add = 'radiance += iblRadiance;';
  const f = shader.fragmentShader;
  if (!begin.includes(dirInfo) || !maps.includes(specular) || !maps.includes(add) || !f.includes('#include <lights_fragment_begin>') || !f.includes('#include <lights_fragment_maps>') || !f.includes('#include <map_fragment>')) {
    if (!warned) console.warn('baked light: three.js shader chunks changed; the bake is not used');
    warned = true;
    return false;
  }
  const spec = maps.slice(maps.indexOf(specular)).replace(add, 'radiance += iblRadiance * bakeOpen;');
  shader.fragmentShader = f
    .replace('#include <common>', `#include <common>\n${FRAGMENT_PARS}\n${PHOTO_SUN}`)
    .replace('#include <map_fragment>', `#include <map_fragment>\n${WEAR}`)
    .replace('#include <lights_fragment_begin>', begin.replace(dirInfo, `${dirInfo}\n\t\tdirectLight.color *= bakeSun;`))
    .replace('#include <lights_fragment_maps>', `${INDIRECT}\n${spec}`);
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>\n${VERTEX_PARS}`)
    .replace('#include <project_vertex>', `#include <project_vertex>\n${VERTEX}`);
  return true;
}

/** Every material with baked light, for switching the fine wear pattern with the graphics preset. */
const all: THREE.Material[] = [];
let fine = true;

/** The fine wear pattern (two noise reads a pixel) on Medium and up; Low keeps the light and the wear map. */
export function setBakeDetail(on: boolean): void {
  if (on === fine) return;
  fine = on;
  for (const m of all) {
    if (on) m.defines = { ...m.defines, BAKE_FINE: '' };
    else delete m.defines?.BAKE_FINE;
    m.needsUpdate = true;
  }
}

/** The material with a page's light and wear: one per original material and page. */
function baked(original: THREE.MeshStandardMaterial, light: THREE.Texture, wear: THREE.Texture, info: BakeInfo, cache: Map<string, THREE.Material>): THREE.Material {
  const key = `${original.uuid}|${light.uuid}`;
  const known = cache.get(key);
  if (known) return known;
  const m = original.clone();
  const before = original.onBeforeCompile;
  const programKey = original.customProgramCacheKey();
  m.lightMap = light;
  m.lightMapIntensity = info.scale * Math.PI; // the page holds irradiance / pi
  const sunless = info.sky === 'sunless';
  m.onBeforeCompile = (shader, renderer) => {
    before.call(m, shader, renderer);
    if (!patchLights(shader)) return;
    shader.uniforms.bakeWear = { value: wear };
    shader.uniforms.bakeNoise = { value: noiseTexture() };
    shader.uniforms.bakeMood = bakeMood;
    shader.uniforms.bakeSkySun = bakeSkySun;
    shader.uniforms.bakeSkySunShare = bakeSkySunShare;
    shader.uniforms.bakeSunless = { value: sunless ? 1 : 0 };
    shader.uniforms.bakeWholeSky = bakeWholeSky;
    Object.assign(shader.uniforms, wallDusk.uniforms(light));
    const noon = wallNoon.uniforms(light);
    shader.uniforms.bakeNoonMap = noon.bakeDuskMap;
    shader.uniforms.bakeNoonK = noon.bakeDuskK;
    // Snow on what faces up and is open to the sky (world/snowCover.ts): the bake's sky light against the open sky's,
    // so none under eaves, in porches or in the rooms. Low thresholds: the sky's light holds the photo's sun too, and
    // an open roof in a neighbour's noon shadow gets far less of it. A sunless bake gets the photo's sun added back, so
    // both kinds measure the same, whatever the weather.
    const open = `dot(bakeTexel.rgb * bakeTexel.rgb * lightMapIntensity, vec3(0.2126, 0.7152, 0.0722)) + bakeSunless * bakePhotoSunOf(bakeTexel)`;
    snowOn(shader, `smoothstep(0.06, 0.2, (${open}) / bakeWholeSky)`);
  };
  m.customProgramCacheKey = () => `${programKey}|baked`;
  if (fine) m.defines = { ...m.defines, BAKE_FINE: '' };
  brickCopy(original, m); // the brickwork's switch, which clone() leaves out (world/brickSurface.ts)
  all.push(m);
  cache.set(key, m);
  return m;
}

/**
 * A page's texture: KTX2 where the browser can transcode it (world/textureFiles.ts), WebP otherwise; half size
 * on phones and tablets, as the surface textures. Not flipped: the layout's v runs down the image, as glTF's.
 */
async function page(file: string, colour: boolean, renderer: THREE.WebGLRenderer): Promise<THREE.Texture> {
  const dir = halfSize ? '/baked/half' : '/baked';
  const { texture, ready } = loadFile(`${dir}/${file}.ktx2`, `${dir}/${file}.webp`, colour, renderer, { flipY: false });
  texture.channel = 1; // the second UV map
  if (!(await ready)) throw new Error(`${file} did not load`);
  return texture;
}

/** A model's walls, roofs and what sits on them, by their meshes' names (not its glass, paving, gravel, hedges or leaves). */
const STANDING = /(brick\d*|render|roof|trim|clad|stone|soldier|plinth|concrete|planks|timber|frames_small|metal_small|wood_small|doors)$/;

/**
 * A model with no light layout at all gets the sun's shadow beyond the real-time maps from the heights round it
 * (world/wallSun.ts), as the village's generated houses do. The town round the church square is one: tools/town/town.py
 * built it again three times since its bake (web/public/baked/town.json), without the light layout
 * (tools/bake/lightmap_uv.py town), so its bake no longer fits and its houses had no sun shadow at all. So are the
 * hand-made houses among the generated ones (world/villageHouses.ts), which were never baked.
 */
function unbakedSun(root: THREE.Object3D): void {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    const m = mesh.material as THREE.MeshStandardMaterial;
    if (mesh.isMesh && m?.isMeshStandardMaterial && !m.transparent && STANDING.test(mesh.name)) sunOnWalls(m);
  });
}

/**
 * A model without a bake to wait for: its walls get their sun before its shaders are asked for (main.ts), not in play. A
 * wall like no other (one laid brick by brick) then built its shader as one came near, and the game stood still for more
 * than a second; asked for before the sun was on it, it was built twice.
 */
export function sunWithoutBake(root: THREE.Object3D): void {
  if (!bakedMeshes(root).size) unbakedSun(root);
}

/** A model's surfaces that have a light layout, by the bake they belong to. */
function bakedMeshes(root: THREE.Object3D): Map<string, THREE.Mesh[]> {
  const byModel = new Map<string, THREE.Mesh[]>();
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    const u = mesh.userData as { lmModel?: string };
    if (!mesh.isMesh || !u.lmModel || !mesh.geometry.attributes.uv1) return;
    if (!(mesh.material as THREE.MeshStandardMaterial).isMeshStandardMaterial) return;
    byModel.set(u.lmModel, [...(byModel.get(u.lmModel) ?? []), mesh]);
  });
  return byModel;
}

/**
 * The shaders of a bake that comes in during play (main.ts STREET_BAKES_AFTER), built behind the start screen: its
 * materials are made once over with a one-pixel page and compiled, and never disposed, so the real ones find their
 * shaders ready. Only the bake's small list is fetched, not its pages. Built when the pages came in, 8 s into play and
 * so in the middle of a parachute drop, two new shaders held the graphics driver up for 0.5 to 2 s and the game stopped.
 */
export async function bakeShaders(root: THREE.Object3D, prepare: (o: THREE.Object3D) => Promise<unknown>): Promise<void> {
  if (import.meta.env.DEV && new URLSearchParams(location.search).has('nobake')) return;
  const blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
  blank.channel = 1;
  blank.needsUpdate = true;
  const swaps: [THREE.Mesh, THREE.Material, THREE.Material][] = [];
  const byModel = bakedMeshes(root);
  for (const [model, meshes] of byModel) {
    const info = await fetch(`/baked/${model}.json`).then((r) => (r.ok ? (r.json() as Promise<BakeInfo>) : null)).catch(() => null);
    if (!info) continue;
    const cache = new Map<string, THREE.Material>();
    for (const mesh of meshes) {
      if (mesh.userData.lmId !== info.id) continue;
      const was = mesh.material as THREE.MeshStandardMaterial;
      swaps.push([mesh, was, baked(was, blank, blank, info, cache)]);
    }
  }
  if (!swaps.length) return;
  // On for the compile only, as in bakeLight.
  for (const [mesh, , next] of swaps) mesh.material = next;
  const ready = prepare(root);
  for (const [mesh, was] of swaps) mesh.material = was;
  await ready.catch(() => undefined);
}

/**
 * Put the baked light on a loaded model's surfaces that have a light layout. Resolves once done (or when there
 * is no bake for it, or it doesn't match: those surfaces keep the real-time light). `until` (performance.now()
 * ms): pages that come in later are not used, so a slow download can't switch materials (and compile their
 * shaders) after loading has gone on without it. `prepare` (main.ts precompile): the baked materials' shaders are
 * built first, in the background where the browser can, and put on once ready (a bake that comes in during play,
 * Molenhoek's, compiled them on the page's thread at their first draw and stopped the game a moment).
 */
export async function bakeLight(root: THREE.Object3D, renderer: THREE.WebGLRenderer, until = Infinity, prepare?: (o: THREE.Object3D) => Promise<unknown>): Promise<void> {
  if (import.meta.env.DEV && new URLSearchParams(location.search).has('nobake')) return; // for comparing
  const byModel = bakedMeshes(root);
  if (!byModel.size) unbakedSun(root);
  await Promise.all(
    [...byModel].map(async ([model, meshes]) => {
      try {
        const res = await fetch(`/baked/${model}.json`);
        if (!res.ok) return;
        const info = (await res.json()) as BakeInfo;
        const fits = meshes.filter((m) => m.userData.lmId === info.id && (m.userData.lm as number) < info.pages);
        if (fits.length < meshes.length && import.meta.env.DEV) console.info(`baked light: ${model} was built again since its bake (${meshes.length - fits.length} surfaces keep real-time light)`);
        if (!fits.length) return;
        const pages = await Promise.all(
          Array.from({ length: info.pages }, (_, p) => Promise.all([page(`${model}_${p}`, true, renderer), page(`${model}_${p}_wear`, false, renderer)])),
        );
        if (performance.now() > until) return; // too late: loading went on without it
        const cache = new Map<string, THREE.Material>();
        const swaps = fits.map((mesh): [THREE.Mesh, THREE.Material, THREE.Material] => {
          const [light, wear] = pages[mesh.userData.lm as number];
          return [mesh, mesh.material as THREE.Material, baked(mesh.material as THREE.MeshStandardMaterial, light, wear, info, cache)];
        });
        if (prepare) {
          // On for the compile only (it asks for the shaders of what is on the meshes now), off again until they are ready.
          for (const [mesh, , next] of swaps) mesh.material = next;
          const ready = prepare(root);
          for (const [mesh, was] of swaps) mesh.material = was;
          await ready.catch(() => undefined);
        }
        for (const [mesh, , next] of swaps) mesh.material = next;
        pages.forEach(([light], p) => {
          const on = fits.filter((m) => m.userData.lm === p);
          wallDusk.add(light, on); // their dusk shadow
          wallNoon.add(light, on); // and the day's noon sun's, where it stands off the photo's
        });
      } catch (e) {
        console.warn(`baked light: ${model} not available`, e);
      }
    }),
  );
}
