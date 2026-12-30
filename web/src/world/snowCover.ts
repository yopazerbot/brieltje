import type * as THREE from 'three';
import { bakeOf } from './bakeLayout';
import { shelterOn } from './shelterMap';

/**
 * Snow lying on the world (world/weather.ts sets how much): the ground, the roofs, the hedges and the tree crowns turn
 * white where they face up, and back as it melts. No new geometry and no texture: one uniform shared by every material
 * that takes it (`snowCover`, 0 to 1), and a few lines in their fragment shader, skipped as a whole while there is no
 * snow (a branch on a uniform, the same for every pixel).
 *
 * How it comes to lie, as it does out of doors: first a thin white film in which the paving's joints, the tiles' lips and
 * the grass still show, then a cover that closes from grains of a centimetre, with no more than a soft difference between
 * one spot and the next over a metre or ten; the lips of tiles and the ridges of clods stay dark the longest, a steep roof
 * and a wall's foot get less. Its grain is the picture of soft noise every such material has already (world/shelterMap.ts:
 * its red channel), read at the level that fits a pixel's width: far off the grains run together into the share of white
 * that lies there, instead of into torn scraps. Where wheels go (`rut`) it does not close: wet road with a little slush.
 * Near by, on Medium and up, the cover has soft dents that a low sun draws, a soft edge, and grains that catch the sun.
 *
 * `snowOn(shader)` goes in a material's onBeforeCompile (world/groundShade.ts for the ground, world/bakedLight.ts for
 * the baked houses, world/wind.ts for the crowns and hedges, world/facadeLook.ts for the village's roof tiles and the
 * tops of its brick blocks). It works on three.js's standard material, after the surface's colour and normal are
 * known: the colour turns to snow's, matt, its relief smoothed. `open`: a GLSL expression, 0 to 1, how open the spot
 * is to the sky (under eaves and in the rooms of a baked house none falls); `amount`: how white it gets at most (roads
 * stay a little darker); `steep`: foliage (conifers, grasses), where snow catches on steep faces too, in clumps; `rut`:
 * how much wheels or feet go there, 0 to 1 (world/snowTracks.ts).
 *
 * `snowy(material)` does the same for a whole material (the flat roofs: world/houseMeshes.ts), and `snowOnModel(root)`
 * for the parts of our own models that have no bake (their streets, pavements, conifers, garden things and far houses).
 */

/** How much snow lies, 0 to 1. */
export const snowCover = { value: 0 };
/** 1 where the cover has its dents and glints (Medium and up). */
export const snowFine = { value: 0 };

const PARS = /* glsl */ `
uniform float snowCover;
uniform float snowFine;
float snowHash( vec2 p ) {
  vec3 p3 = fract( vec3( p.xyx ) * 0.1031 );
  p3 += dot( p3, p3.yzx + 33.33 );
  return fract( ( p3.x + p3.y ) * p3.z );
}
// The soft noise at p, a tile \`wide\` metres across, at the level for a pixel 2 to the \`lod\` metres wide.
float snowTap( vec2 p, float wide, float lod ) {
  return textureLod( wetNoise, p / wide, lod + log2( 128.0 / wide ) ).r;
}
`;

// Foliage: clumps of a hand's width or two on the branches, up the height too; between them it stays green.
const STEEP = /* glsl */ `
    vec2 snowP = snowAt.xz + snowAt.y * vec2( 0.74, -0.66 );
    float snowPatch = snowTap( snowP, 1.3, snowLod ) * 0.6 + snowTap( snowP.yx + 0.7, 0.55, snowLod ) * 0.4;
    float snowNeed = snowPatch * 0.9 + 0.85 - 0.45 * snowN.y + 1.6 * snowRoof;
    snowK = snowUp * smoothstep( snowNeed, snowNeed + 0.18, snowCover * 1.25 ) * snowSky;
    snowTone *= 0.93 + 0.07 * snowPatch;`;

const flat = (rut: string) => /* glsl */ `
    // From above, a little along with the height, so a steep roof's courses don't all get the same.
    vec2 snowP = snowAt.xz + snowAt.y * vec2( 0.31, 0.17 );
    vec2 snowQ = mat2( 0.8, 0.6, -0.6, 0.8 ) * snowP + 0.37;
    float snowM = snowTap( snowQ, 3.1, snowLod );
    float snowF = snowTap( snowP.yx + 0.71, 0.83, snowLod );
    if ( snowFine > 0.5 ) snowF = mix( snowF, snowTap( snowQ.yx, 0.21, snowLod ), 0.42 );
    float snowPatch = 0.5 + ( snowTap( snowP, 31.0, snowLod ) - 0.5 ) * 0.42 + ( snowM - 0.5 ) * 0.42 + ( snowF - 0.5 ) * 0.66;
    // What keeps it off: a slope, little sky (a wall's foot), a roof over it, the lips and ridges of the surface's own relief${rut ? ', wheels' : ''}.
    float snowLess = ( 1.0 - snowUp ) * 0.8 + ( 1.0 - snowSky ) * 0.7 + 1.6 * snowRoof + 1.3 * clamp( 1.0 - dot( normal, nonPerturbedNormal ), 0.0, 0.35 )${rut ? ' + 1.15 * snowRut' : ''};
    float snowLies = snowCover * 1.38 + 0.02 - snowLess;
    float snowSoft = 0.07 + 0.25 * smoothstep( -7.0, 0.0, snowLod );
    float snowClosed = smoothstep( snowPatch - snowSoft, snowPatch + snowSoft, snowLies );
    float snowFilm = 0.52 * smoothstep( 0.0, 0.42, snowLies ) * ( 0.55 + 0.9 * snowF );
    snowK = mix( snowFilm, 1.0, snowClosed ) * smoothstep( 0.0, 0.3, snowUp ) * smoothstep( 0.0, 0.25, snowSky );
    snowTone *= 0.92 + 0.08 * snowM;${rut ? /* glsl */ `
    // Slush where wheels go, and the road under it wet.
    snowTone = mix( snowTone, vec3( 0.36, 0.35, 0.34 ), 0.8 * smoothstep( 0.15, 0.85, snowRut ) );
    float snowWet = smoothstep( 0.1, 0.6, snowCover ) * ( 0.3 + 0.7 * snowRut ) * ( 1.0 - snowRoof );
    diffuseColor.rgb *= 1.0 - 0.42 * snowWet;
    #ifdef STANDARD
      roughnessFactor = mix( roughnessFactor, 0.4, 0.8 * snowWet );
    #endif` : ''}
    if ( snowFine > 0.5 && snowLod < - 4.0 ) {
      // Dents of a hand to a metre across, and the cover's edge as thick as a finger: the noise's own slope.
      vec2 snowD = vec2( snowTap( snowQ + vec2( 0.048, 0.036 ), 3.1, snowLod ), snowTap( snowQ + vec2( -0.036, 0.048 ), 3.1, snowLod ) ) - snowM; // 6 cm along x and z
      snowD *= ( 0.9 + 4.0 * snowClosed * ( 1.0 - snowClosed ) ) * ( 1.0 - smoothstep( -6.0, -4.0, snowLod ) );
      snowTilt = vec3( snowD.x, 0.0, snowD.y );
      // A grain here and there lies so that it throws the sun at the eye.
      if ( snowLod < - 6.3 && snowK > 0.6 ) {
        vec2 snowC = mod( floor( snowAt.xz * 120.0 ), 1024.0 );
        float snowG = snowHash( snowC );
        if ( snowG > 0.985 ) {
          snowGlint = 1.0;
          vec3 snowLean = vec3( snowHash( snowC + 17.0 ) - 0.5, 0.0, snowHash( snowC + 71.0 ) - 0.5 ) * 0.8;
          #if NUM_DIR_LIGHTS > 0
            // (towards it: one that lay away from a low sun was a dark dot)
            if ( dot( mat3( viewMatrix ) * snowLean, directionalLights[ 0 ].direction ) > 0.0 ) snowLean = - snowLean;
          #endif
          snowTilt += snowLean;
        }
      }
    }`;

/**
 * `amount`: a number, or a GLSL expression; `steep`: true or false, or a GLSL expression that is 1.0 for foliage (one
 * program then serves both kinds, and chooses by a branch on a uniform, the same for every pixel).
 */
const snow = (open: string, amount: number | string, steep: boolean | string, rut: string) => /* glsl */ `
float snowLay = 0.0; // how white it is here, for what comes after
if ( snowCover > 0.0 ) {
  // The surface's own normal in the world (the view's inverse turn: its transpose), and how wide a pixel is on it (log2 of metres).
  vec3 snowN = normalize( ( vec4( nonPerturbedNormal, 0.0 ) * viewMatrix ).xyz );
  float snowLod = 0.5 * log2( max( length( dFdx( vViewPosition ) ) * length( dFdy( vViewPosition ) ), 1e-9 ) );
  ${typeof steep === 'string'
    ? `bool snowSteep = ${steep} > 0.5;
  float snowUp = snowSteep ? smoothstep( -0.3, 0.25, snowN.y ) : smoothstep( 0.25, 0.7, snowN.y );`
    : `float snowUp = ${steep ? 'smoothstep( -0.3, 0.25, snowN.y )' : 'smoothstep( 0.25, 0.7, snowN.y )'};`}
  if ( snowUp > 0.0 ) { // walls and undersides: nothing more to work out
    vec3 snowAt = cameraPosition + ( vec4( - vViewPosition, 0.0 ) * viewMatrix ).xyz;
    // Under a roof (a carport, a porch, a shelter, an eave) it stays bare, but for what drifts in on the windward side
    // (world/shelterMap.ts); the grains make the edge break up as the first snow does.
    float snowRoof = shelterOver( snowAt ).y;
    float snowSky = clamp( ${open}, 0.0, 1.0 );${rut ? `
    float snowRut = ${rut};` : ''}
    float snowK, snowGlint = 0.0;
    vec3 snowTone = vec3( 0.76, 0.79, 0.84 ), snowTilt = vec3( 0.0 );
    ${typeof steep === 'string' ? `if ( snowSteep ) {${STEEP}
    } else {${flat(rut)}
    }` : steep ? STEEP : flat(rut)}
    snowK *= ${typeof amount === 'string' ? amount : amount.toFixed(2)};
    snowLay = snowK;
    diffuseColor.rgb = mix( diffuseColor.rgb, snowTone, snowK );
    normal = normalize( mix( normal, nonPerturbedNormal, 0.88 * snowK ) - mat3( viewMatrix ) * snowTilt * snowK );
    #ifdef STANDARD
      roughnessFactor = mix( roughnessFactor, mix( 0.82, 0.2, snowGlint ), snowK );
      metalnessFactor = mix( metalnessFactor, 0.0, snowK );
    #endif
  }
}
`;

interface Shader {
  uniforms: Record<string, { value: unknown }>;
  fragmentShader: string;
}

/** Let this material's surfaces take the snow (in its onBeforeCompile; once is enough, again does nothing). */
export function snowOn(shader: Shader, open = '1.0', amount: number | string = 1, steep: boolean | string = false, rut = ''): void {
  const f = shader.fragmentShader;
  if (shader.uniforms.snowCover || !f.includes('#include <emissivemap_fragment>') || !f.includes('#include <normal_fragment_begin>')) return;
  shader.uniforms.snowCover = snowCover;
  shader.uniforms.snowFine = snowFine;
  shelterOn(shader); // with the noise (wetNoise)
  shader.fragmentShader = shader.fragmentShader
    .replace('void main() {', `${PARS}\nvoid main() {`)
    .replace('#include <emissivemap_fragment>', `${snow(open, amount, steep, rut)}\n#include <emissivemap_fragment>`);
}

/** How a surface takes the snow: see snowOn. */
export interface SnowLook {
  amount?: number;
  steep?: boolean;
  /** 0 to 1: how much less the straw-coloured parts take of it (a tuft of grass among sills and copings: no snow stays on a blade). */
  blades?: number;
}

/**
 * A car that stands turns white where it faces up: under the snow the lacquer has no shine and the glass is shut (near by a
 * blanket of it lies on top: world/snowBlanket.ts). Its sides and its side windows stay as they are. Call it after the paint's
 * or the glass's own looks are set. `load`: how much of it is still on, 0 to 1 (it blows off as the car drives, world/car.ts);
 * `panes`: the same for a window you look out of, not for a glass roof. Instanced copies, the village's parked cars, always
 * carry it.
 */
export function snowOnCar(m: THREE.MeshStandardMaterial, load: { value: number } = { value: 0 }, panes: { value: number } = load): void {
  const before = m.onBeforeCompile;
  const key = m.customProgramCacheKey();
  m.onBeforeCompile = (shader, renderer) => {
    before.call(m, shader, renderer);
    Object.assign(shader.uniforms, { snowLoad: load, snowPanes: panes });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float snowLoad;\nuniform float snowPanes;\nvarying float vSnowLoad;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vSnowLoad = 1.0;
        #else
          vSnowLoad = mix( snowPanes, snowLoad, smoothstep( 0.95, 0.985, normal.y ) );
        #endif`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vSnowLoad;')
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
        #ifdef USE_CLEARCOAT
          material.clearcoat *= 1.0 - snowLay;
        #endif`)
      .replace('#include <opaque_fragment>', 'diffuseColor.a = max( diffuseColor.a, snowLay );\n#include <opaque_fragment>');
    snowOn(shader, 'vSnowLoad * smoothstep( 0.52, 0.8, snowN.y )');
  };
  m.customProgramCacheKey = () => `${key}|snow`;
}

const patched = new WeakSet<THREE.Material>();

/**
 * Let a whole material take the snow, open to the sky everywhere: only for surfaces that are all outdoors (a roof's
 * top, a street). Once per material; its program is told apart from the same material without snow. How white it
 * gets and whether it is foliage are uniforms of its own, so materials that differ only in those share one program.
 */
export function snowy<T extends THREE.Material>(m: T, look: SnowLook = {}): T {
  if (patched.has(m)) return m;
  patched.add(m);
  const { amount = 1, steep = false, blades = 0 } = look;
  const before = m.onBeforeCompile;
  const key = m.customProgramCacheKey.bind(m);
  m.onBeforeCompile = (shader, renderer) => {
    before.call(m, shader, renderer);
    shader.uniforms.snowAmount = { value: amount };
    shader.uniforms.snowSteep = { value: steep ? 1 : 0 };
    shader.uniforms.snowBlades = { value: blades };
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float snowAmount;\nuniform float snowSteep;\nuniform float snowBlades;')
      .replace('void main() {', `float snowHere() {
        #ifdef USE_COLOR
          return snowAmount * ( 1.0 - snowBlades * smoothstep( 0.03, 0.12, vColor.r - vColor.b ) );
        #else
          return snowAmount;
        #endif
      }
      void main() {`);
    snowOn(shader, '1.0', 'snowHere()', 'snowSteep');
  };
  m.customProgramCacheKey = () => `${key()}|snow`;
  m.needsUpdate = true;
  return m;
}

/**
 * Our own models' parts without a bake (a baked part takes its snow from the bake, which knows where the sky is open:
 * world/bakedLight.ts), by their name in the model. Only what is all outdoors: the streets and pavements, the paving
 * of yards and terraces, the conifers, box balls and grasses, the gardens' things, the far houses round the square.
 * Not the church's fittings and trims: the tower's vestibule and the porch chapel's insides are among them.
 */
const MODEL_PARTS: [RegExp, SnowLook][] = [
  [/^mh_(asphalt|pavers)$/, { amount: 0.85 }], // Molenhoek's street and pavements: as the village's roads
  [/^mh_foliage(_g)?$/, { amount: 0.9, steep: true }], // the conifers, clipped hedges and box balls
  [/^mh_detail(_[ewmg])?$|^mh_(stone|render)_g$|^mh_tiles$/, {}], // walls, posts, cabinets, sills; a garden's walls and tiles
  [/^school_yard$/, { amount: 0.85 }], // the playground
  [/^school_fittings$/, { blades: 0.65 }], // the square's beds and their grasses, signs, the goal's net
  [/^school_foliage$/, { amount: 0.9, steep: true }], // the shrubs in the school garden, on Low
  [/^school_(wood|steel|plastic)_fittings$/, {}], // the playground's things, baked: the play tower, benches, goal, shelters' steel
  [/^hall_pavers$/, { amount: 0.85 }], // the hall behind the school: the red paving in its corner (the rest of its court is the village's)
  [/^hall_foliage$/, { amount: 0.9, steep: true }], // the balls of box by its door
  [/^hall_fittings$/, {}], // its gutters and pipes, the tables and the stand for bicycles on its court
  [/^far_(roof|brick|render)$/, {}], // the far houses round the square
  [/^near_trim$/, { blades: 0.65 }], // the near ones' sills, copings and beds of grasses
  [/^near_foliage$/, { amount: 0.9, steep: true }], // the shrubs in the square's planters and beds
  [/^caf_slabs$/, { amount: 0.85 }], // the café's path of slabs
  [/^caf_fittings$/, {}], // its metal roofs, the terrace's tables, the posts
  [/^kouter_(roof|gravel|paving|stone)$/, {}], // the house on the Kouter, which has no bake
  [/^kouter_leaves$/, { amount: 0.9, steep: true }],
  [/^vh_(roof|paving|slabs|gravel|soil|stone|granite|lawn)$/, {}], // the hand-made houses among the generated ones, the cemetery (world/villageHouses.ts)
  [/^vh_hedge$/, { amount: 0.9, steep: true }],
  [/_hs_slab$/, { amount: 0.85 }], // the terraces of the houses at home
  [/_hs_trim$/, {}], // their flat roofs' decks, copings and sills
];

/** Give a loaded model's unbaked outdoor parts the snow (see MODEL_PARTS). Before or after its bake. */
export function snowOnModel(root: THREE.Object3D): void {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || bakeOf(mesh)) return;
    const look = MODEL_PARTS.find(([name]) => name.test(mesh.name))?.[1];
    if (!look) return;
    for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) if ((m as THREE.MeshStandardMaterial).isMeshStandardMaterial) snowy(m, look);
  });
}
