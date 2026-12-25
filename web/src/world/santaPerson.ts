import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { LIFE_SKINNED, LIFE_SKINNED_PARS, live } from '../net/faceLife';
import { figureLights } from '../net/figureLook';
import { CROWD_COLOUR, CROWD_FRAG, CROWD_NORMAL, CROWD_ROUGH, CROWD_SKY, crowdGeometry, crowdPictures, withHair } from './crowd';
import { FOLD_SKINNED, FOLD_VERT_PARS, limbWays } from './clothFolds';
import { trousersOf } from './clothWeave';
import { figureTone } from './figureTone';

/**
 * Santa seen from near by, on Medium and up: a real-looking old man with a full beard of locks, fur and felt, in place
 * of the plain figure of santa.glb (Yoshi, 22 Dec 2026: photorealistic everywhere). Low and phones never fetch this
 * module or its file. Made by tools/santa_person.py on Santa's own skeleton, so his clips move him as they did; drawn
 * with the villagers' stack of pictures and the parts of their shader (world/crowd.ts), with his own colours.
 */
const URL_GLB = '/models/santa_person.glb';

/** His colours by the tool's slot (sRGB). */
const LOOK: Record<number, string> = {
  0: '#e6b49b', // skin
  1: '#f4f1ea', // hair, beard, brows
  2: '#a30d15', // coat
  3: '#960c14', // trousers
  4: '#1a1614', // boots
  5: '#a80e16', // hat
  6: '#f3efe6', // fur
  8: '#d9a441', // spectacles
  9: '#f4f1ea',
  10: '#191512', // belt
  11: '#e0ab45', // buckle
};
/** The row of his colours: the crowd's shader gives an odd one grey-blue eyes. */
const ROW = 1;

function palette(): THREE.DataTexture {
  const px = new Uint16Array(16 * 2 * 4);
  const c = new THREE.Color();
  for (let i = 0; i < 32; i++) {
    c.set(LOOK[i % 16] ?? '#808080');
    [c.r, c.g, c.b, 1].forEach((v, k) => (px[i * 4 + k] = THREE.DataUtils.toHalfFloat(v)));
  }
  const t = new THREE.DataTexture(px, 16, 2, THREE.RGBAFormat, THREE.HalfFloatType);
  t.needsUpdate = true;
  return t;
}

const VERT = /* glsl */ `
attribute vec2 cAt;
attribute vec2 cWhat;
attribute vec4 cLock;
varying vec2 vAt;
varying vec3 vRest;
flat varying float vLayer;
flat varying float vSlot;
flat varying float vRow;
centroid varying float vSky;
varying float vFade;
${FOLD_VERT_PARS}
${LIFE_SKINNED_PARS}`;
const FRAG = /* glsl */ `
varying vec3 vRest;
uniform vec3 uCheek; // how far from the middle, how high, and the face's size
uniform vec3 uNose;
float sHash( vec3 p ) { p = fract( p * vec3( 0.1031, 0.1130, 0.0973 ) ); p += dot( p, p.yzx + 33.33 ); return fract( ( p.x + p.y ) * p.z ); }
float sNoise( vec3 p ) {
  vec3 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( mix( sHash( i ), sHash( i + vec3( 1, 0, 0 ) ), f.x ), mix( sHash( i + vec3( 0, 1, 0 ) ), sHash( i + vec3( 1, 1, 0 ) ), f.x ), f.y ),
    mix( mix( sHash( i + vec3( 0, 0, 1 ) ), sHash( i + vec3( 1, 0, 1 ) ), f.x ), mix( sHash( i + vec3( 0, 1, 1 ) ), sHash( i + 1.0 ), f.x ), f.y ), f.z );
}
float sFade( float size ) { return 1.0 - smoothstep( 0.2, 0.5, max( length( dFdx( vRest ) ), length( dFdy( vRest ) ) ) / size ); }
`;
const COLOUR = /* glsl */ `
if ( cSlot == 0 ) { // rosy from the cold: the cheeks and the nose
  float k = uCheek.z;
  vec2 c = vec2( abs( vRest.x ) - uCheek.x, vRest.y - uCheek.y ) / ( 0.024 * k );
  vec3 n = ( vRest - uNose ) / ( 0.017 * k );
  float rosy = max( 0.75 * exp( - dot( c, c ) ), 0.85 * exp( - dot( n, n ) ) ) * step( uNose.z - 0.09 * k, vRest.z );
  diffuseColor.rgb *= mix( vec3( 1.0 ), vec3( 1.08, 0.66, 0.62 ), rosy );
}
bool sFelt = cSlot == 2 || cSlot == 3 || cSlot == 5;
float sWool = 0.0;
if ( sFelt ) {
  sWool = ( sNoise( vRest * 1400.0 ) - 0.5 ) * sFade( 0.0014 ) + ( sNoise( vRest * vec3( 420.0, 160.0, 420.0 ) ) - 0.5 ) * 0.8 * sFade( 0.004 );
  diffuseColor.rgb *= ( 1.0 + 0.3 * sWool ) * ( 0.94 + 0.12 * sNoise( vRest * 22.0 ) );
}
if ( cSlot == 6 ) diffuseColor.rgb *= 0.86 + 0.22 * sNoise( vRest * 260.0 ) * sFade( 0.006 );
if ( cSlot == 4 || cSlot == 10 ) sWool = ( sNoise( vRest * 700.0 ) - 0.5 ) * 0.5 * sFade( 0.002 );
if ( cSlot == 1 ) diffuseColor.rgb = 0.92 * pow( min( diffuseColor.rgb, 1.0 ), vec3( 0.5 ) ); // white hair: hardly any dark between the strands
if ( cSlot == 6 ) figFuzz = 1.0;
`;
const NORMAL = /* glsl */ `
if ( cSlot == 1 || cSlot == 6 ) normal *= faceDirection; // a lock and a hair of the fur are lit as what they grow on, from both sides
if ( sWool != 0.0 ) {
  vec3 sx = dFdx( - vViewPosition ), sy = dFdy( - vViewPosition );
  vec3 r1 = cross( sy, normal ), r2 = cross( normal, sx );
  float det = dot( sx, r1 );
  normal = normalize( abs( det ) * normal - sign( det ) * ( dFdx( sWool ) * r1 + dFdy( sWool ) * r2 ) * 0.00035 );
}
`;

export interface SantaPerson {
  /** Close by, and with fewer triangles further off. */
  near: THREE.SkinnedMesh;
  mid: THREE.SkinnedMesh;
}

/** The person on the skeleton of `figure` (the plain one, beside which he is put, unseen until shown); null where the pictures can't be used. */
export async function loadSantaPerson(figure: THREE.SkinnedMesh, renderer: THREE.WebGLRenderer): Promise<SantaPerson | null> {
  const [gltf, pictures] = await Promise.all([new GLTFLoader().loadAsync(URL_GLB).then(withHair), crowdPictures(renderer)]);
  if (!pictures) return null;
  const from = (name: string) => gltf.scene.getObjectByName(name) as THREE.Mesh | undefined;
  const src = from('santa');
  const srcMid = from('santa_mid');
  if (!src || !srcMid) return null;
  const { cheek, nose, scale } = src.userData as { cheek: number[]; nose: number[]; scale: number };
  const material = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.85, metalness: 0, side: THREE.DoubleSide });
  material.defines = { ...material.defines, ...trousersOf('wool') };
  const uniforms = {
    uPal: { value: palette() }, uColour: { value: pictures.colour }, uNormal: { value: pictures.normal },
    uCheek: { value: new THREE.Vector3(cheek[0], cheek[1], scale) }, uNose: { value: new THREE.Vector3().fromArray(nose) },
    uLimb: { value: limbWays(src.userData.joints as number[][] | undefined) },
  };
  // The shade was baked as he stands straight: under the beard the coat (2) and its fur (6) are black. He turns his head
  // and lifts his arms, so there it only ever halves the light.
  const life = live(material);
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms, life, figureTone);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${VERT}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vAt = cAt; vLayer = cWhat.y; vSlot = cWhat.x; vRow = ${ROW}.0; vSky = vSlot == 2.0 || vSlot == 6.0 ? mix(.5, 1., cLock.x) : cLock.x; vFade = 1.0; vRest = position;
${FOLD_SKINNED}
transformed = lifeMoved(transformed, uGaze.w);`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${LIFE_SKINNED}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${CROWD_FRAG}\n${FRAG}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${CROWD_COLOUR}\n${COLOUR}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${CROWD_ROUGH}`)
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = cSlot == 8 || cSlot == 11 ? 0.8 : 0.0;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${CROWD_NORMAL}\n${NORMAL}`)
      .replace('#include <lights_physical_pars_fragment>', figureLights)
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>\n${CROWD_SKY}`);
  };
  material.customProgramCacheKey = () => 'santaPerson';
  const names = figure.skeleton.bones.map((b) => b.name);
  const make = (of: THREE.Mesh): THREE.SkinnedMesh => {
    const mesh = new THREE.SkinnedMesh(crowdGeometry(of, (b) => names.indexOf(`santa_${b}`)), material);
    mesh.name = `person-${of.name}`;
    mesh.position.copy(figure.position);
    mesh.quaternion.copy(figure.quaternion);
    mesh.scale.copy(figure.scale);
    mesh.bind(figure.skeleton, figure.bindMatrix);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = figure.frustumCulled;
    mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 1.6); // any of his poses
    mesh.userData.ignoreRay = true;
    mesh.userData.noAO = true;
    mesh.raycast = () => {};
    mesh.visible = false;
    figure.parent!.add(mesh);
    return mesh;
  };
  return { near: make(src), mid: make(srcMid) };
}
