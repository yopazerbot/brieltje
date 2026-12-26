import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import BEACH from './beachSets.json';
import { inShader, shareShape } from './beachShape';
import { crowdGeometry, crowdPictures, withHair } from './crowd';
import { EARTH, HORDE_SETS, type HordeBase, type HordeKind, hordeMaterial } from './horde';
import { loadArray } from './textureFiles';
import { PRINTS } from './zombieLook';

/**
 * The beach crew: the Zombies game's zombies as holidaymakers who never made it home, in some of the waves (shared/crews.mjs).
 * Fetched during the wave before theirs, never earlier.
 *
 * Six looks and the lifeguard (tools/crowd_beach.py), all adults, in swimwear with normal cover and in holiday clothes. The
 * runner, a teenager, stays the usual horde's, dressed. Only what is seen changes: skeletons, clips, hit boxes and rules are
 * the ones of world/zombies.ts, and so is the number of draw calls: two looks share a mesh, and each face says whose it is.
 */
const URL_GLB = '/models/crowd_beach.glb';
const URL_PICTURES = '/models/crowd/beach.ktx2';

// Per kind its two looks with two sets of colours each (the lifeguard: one look, four sets), by the slots of tools/crowd.py. First
// trunks with pineapples and a duck to float on, then a wetsuit with a mask and a snorkel; a bikini, then a swimsuit with a cap and
// goggles; a holiday shirt with socks in the sandals, then a bathrobe and a sun hat. The lifeguard: yellow and red, as on every beach.
type Sets = Record<string, Partial<Record<string, string>>[]>;
const { slots: SLOTS, sets: SETS, prints: OTHERS, rest: REST }: { slots: string[]; sets: Sets; prints: Sets[]; rest: Record<string, string> } = BEACH;

const _grey = new THREE.Color();
/** A row per print, kind and set, 16 slots wide. Bleached by the sun and the salt, not muddy: a little of the colour goes, the skin's most. */
function palette(kinds: HordeBase['kinds']): THREE.DataTexture {
  const rows = kinds.length * HORDE_SETS, data = new Uint8Array(16 * rows * PRINTS * 4).fill(255);
  const c = new THREE.Color();
  for (let p = 0; p < PRINTS; p++) kinds.forEach(({ name }, k) => {
    for (let s = 0; s < HORDE_SETS; s++) {
      SLOTS.forEach((slot, i) => {
        c.set((p ? OTHERS[p - 1][name]?.[s][slot] : undefined) ?? SETS[name]?.[s][slot] ?? REST[slot]);
        const grey = c.r * 0.3 + c.g * 0.6 + c.b * 0.1;
        c.lerp(_grey.setRGB(grey, grey, grey), i === 0 ? 0.6 : i === 1 ? 0.42 : 0.2).multiplyScalar(i === 0 ? 0.92 : i === 1 ? 0.72 : 0.84).convertLinearToSRGB();
        data.set([Math.round(c.r * 255), Math.round(c.g * 255), Math.round(c.b * 255), 255], ((p * rows + k * HORDE_SETS + s) * 16 + i) * 4);
      });
    }
  });
  const t = new THREE.DataTexture(data, 16, rows * PRINTS, THREE.RGBAFormat);
  t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

// Whose a face is (tools/beach_layout.py): 0 both looks', 1 the first's, 2 the second's; 3 both's, on the second it is that one's
// suit. The first look has the kind's first two sets of colours. A face of the look it isn't is drawn into one point: nothing.
const WHOSE = /* glsl */ `
float bSort = mod(cWhat.x, 16.0), bWho = floor(cWhat.x / 16.0) - step(14.5, bSort);
bool bSecond = fract(aLook.w) > 0.5;
bHidden = bSecond ? bWho == 1.0 : bWho == 2.0;
vOwn = floor((cWhat.y + 2.0) / 64.0) - 1.0;
vLayer = cWhat.y - 64.0 * (vOwn + 1.0);
vSlot = bSort > 14.5 ? 31.0 : bSort;
if (bWho == 3.0 && bSecond) {
  vSlot = 2.0;
  vLayer = 8.0;
  vOwn = vOwn < 2.5 ? 2.0 : 4.0;
}`;
// Sand instead of earth: thick on the feet, thinner and thinner up the legs, a little here and there where one lay in it. It lies in
// grains: one noise in space says how much of it there is about, a fine one where; from afar only how much is left.
const NOISE = /* glsl */ `
float zHash(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}
float zNoise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  vec2 o = vec2(0.0, 1.0);
  return mix(mix(mix(zHash(i), zHash(i + o.yxx), f.x), mix(zHash(i + o.xyx), zHash(i + o.yyx), f.x), f.y),
    mix(mix(zHash(i + o.xxy), zHash(i + o.yxy), f.x), mix(zHash(i + o.xyy), zHash(i + o.yyy), f.x), f.y), f.z);
}`;
const SAND = /* glsl */ `
float zWide = max(length(dFdx(vRest)), length(dFdy(vRest))); // metres a pixel
float zFar = smoothstep(0.0012, 0.006, zWide);
float zLow = 1.0 - smoothstep(0.0, 0.6, vRest.y);
bool zSkinny = cSlot == 0, zEye = cSlot == 31 && vLayer > 9.5, zDark = cSlot == 10 && vRest.y > 0.2; // (straps, glass, the dark inside a robe: not the soles)
float zHow = (zNoise(vRest * 11.0 + vRow * 7.3) - 0.5) * 0.95 - (zSkinny ? 0.30 : cSlot == 1 ? 0.42 : cSlot == 11 ? 0.8 : 0.38) + 0.95 * zLow * zLow;
float zGrain = mix(0.6 * zNoise(vRest * 190.0) + 0.4 * zNoise(vRest * 470.0), 0.5, zFar);
float zMud = zEye || zDark ? 0.0 : smoothstep(-0.07 - 0.22 * zFar, 0.10 + 0.22 * zFar, zHow + (zGrain - 0.5) * 1.5) * (zSkinny ? 0.8 : 0.66);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.46, 0.365, 0.25) * (0.7 + 0.6 * zGrain), zMud);`;

// The other prints: stripes, checks, zigzags in the pattern's place on the swimwear, seamless all round, finer than a pixel only their
// mean. A bikini and a swimsuit (vOwn 1 and 2) and the trunks (8); the wetsuit, the shirt and the robe have other colours only.
const PRINTED = /* glsl */ `
if (uPrint > 0.5 && (cSlot == 2 || cSlot == 3) && (abs(vOwn - 1.5) < 0.6 || vOwn > 7.5)) {
  float pBig = vOwn > 1.5 ? 0.6 : 1.0, pWide = 24.0 * pBig * max(length(dFdx(vRest)), length(dFdy(vRest)));
  vec2 pAt = vec2(atan(vRest.x, vRest.z) / 6.2831853 * (vOwn > 1.5 ? 18.0 : 28.0), vRest.y * 24.0 * pBig), pTri = abs(fract(pAt) - 0.5) * 2.0;
  float pZig = abs(fract(pAt.y + abs(fract(pAt.x) - 0.5) * 0.9) - 0.5) * 2.0;
  vec3 pOn = mix(smoothstep(0.499 - pWide * 2.0, 0.501 + pWide * 2.0, vec3(pTri, pZig)), vec3(0.5), smoothstep(0.3, 0.8, pWide));
  cPic.a = uPrint < 1.5 ? pOn.y : uPrint < 2.5 ? 0.5 * (pOn.x + pOn.y) : pOn.z;
}`;

function material(base: HordeBase, kind: number, pal: THREE.Texture, own: THREE.Texture, shared: { colour: THREE.Texture; normal: THREE.Texture }, print: { value: number }, joints?: number[][]): THREE.MeshStandardMaterial {
  const capped = CAPPED.includes(base.kinds[kind].name);
  const m = hordeMaterial(base, kind, pal, shared.colour, shared.normal, joints);
  const usual = m.onBeforeCompile;
  m.onBeforeCompile = (shader, renderer) => {
    usual.call(m, shader, renderer);
    shader.uniforms.uBeach = { value: own };
    shader.uniforms.uPrint = print;
    let v = shader.vertexShader;
    v = inShader(v, 'flat varying float vLayer;', 'flat varying float vLayer;\nflat varying float vOwn;\nuniform float uPrint;\nbool bHidden;');
    v = inShader(v, 'vSlot = cWhat.x > 30.5 && cWhat.x < 31.5 ? 31.0 : mod(cWhat.x, 16.0);\nvLayer = cWhat.y;', WHOSE);
    // Under a cap no hair begins: the skin round it hasn't its shade.
    if (capped) v = inShader(v, 'vRow = uKind', 'if (bSecond && vSlot < 0.5) { vTone = 0.5; vStrand = vec3(0.0); }\nvRow = uKind');
    v = inShader(v, 'vRow = uKind', `vRow = uPrint * ${base.kinds.length * HORDE_SETS}.0 + uKind`);
    shader.vertexShader = inShader(v, 'transformed = (zSkin * vec4(transformed, 1.0)).xyz;', 'transformed = bHidden ? vec3(0.0) : (zSkin * vec4(transformed, 1.0)).xyz;');
    let f = shader.fragmentShader;
    f = inShader(f, 'flat varying float vLayer;', /* glsl */ `flat varying float vLayer;
flat varying float vOwn;
uniform float uPrint;
uniform mediump sampler2DArray uBeach;
varying vec2 vAt;${NOISE}
// A place in the pictures: the beach crew's own, or the villagers'
vec4 bPicture() {
  if (vOwn < -0.5) return texture(uColour, vec3(vAt, vLayer));
  if (vOwn < 6.5) return texture(uBeach, vec3(vAt, vOwn));
  vec4 print = texture(uBeach, vec3(vAt * (vOwn < 7.5 ? 2.787 : 9.15), vOwn)); // a printed cloth repeats: this often on what its garment's picture spans
  return vec4(texture(uColour, vec3(vAt, vLayer)).rgb * print.rgb * 2.0, print.a);
}
vec4 bAround(float lod) { return vOwn > -0.5 && vOwn < 6.5 ? textureLod(uBeach, vec3(vAt, vOwn), lod) : textureLod(uColour, vec3(vAt, vLayer), lod); }`).replace('varying vec2 vAt;\n// Taken inside', '// Taken inside');
    f = inShader(f, 'vec4 cPic = texture(uColour, vec3(vAt, vLayer));', `vec4 cPic = bPicture();${PRINTED}\n  if (vOwn > -0.5 && (cSlot == 2 || cSlot == 3)) cBase = mix(cBase, texelFetch(uPal, ivec2(6, int(vRow + 0.5)), 0).rgb, cPic.a); // its pattern`);
    f = inShader(f, 'textureLod(uColour, vec3(vAt, vLayer), log2(max(cPx1, 1.0)) + 3.5)', 'bAround(log2(max(cPx1, 1.0)) + 3.5)');
    f = inShader(f, 'texture(uNormal, vec3(vAt, vLayer)).xyz * 2.0 - 1.0', '(vOwn > -0.5 && vOwn < 6.5 ? vec3(0.0, 0.0, 1.0) : texture(uNormal, vec3(vAt, vLayer)).xyz * 2.0 - 1.0)');
    f = inShader(f, 'texture(uColour, vec3(vAt + vFold.xy, vLayer)).a', '(vOwn > -0.5 ? texture(uBeach, vec3(vAt + vFold.xy, vOwn)).a : texture(uColour, vec3(vAt + vFold.xy, vLayer)).a)');
    shader.fragmentShader = inShader(f, EARTH, SAND);
  };
  m.customProgramCacheKey = () => `horde-beach${capped ? '-capped' : ''}`;
  return m;
}

/** Whose second look wears a cap or a hood over all of its hair (tools/crowd_beach.py CAPPED): that is the first look's alone. */
const CAPPED = ['shirt', 'overall'];
function hairOfTheFirst(geo: THREE.BufferGeometry): void {
  const w = geo.attributes.cWhat as THREE.BufferAttribute;
  for (let i = 0; i < w.count; i++) if (w.getX(i) === 1 && w.getY(i) > 15.5 && w.getY(i) < 20.5 && w.getY(i) !== 18) w.setX(i, 1 + 16);
}

/** The shapes and materials by kind, in the usual horde's order; null for who isn't one of them (the runner). `usual`: what that horde is
 * drawn with, once it is there; without it there is no beach crew either. `print`: which print they have on (printOf). */
export async function loadBeach(usual: Promise<HordeBase | null>, renderer: THREE.WebGLRenderer, print: { value: number }): Promise<(HordeKind | null)[] | null> {
  const [gltf, own, shared, base] = await Promise.all([new GLTFLoader().loadAsync(URL_GLB).then(withHair), loadArray(URL_PICTURES, renderer), crowdPictures(renderer), usual]);
  if (!own || !shared || !base) return null;
  own.wrapS = own.wrapT = THREE.RepeatWrapping;
  own.anisotropy = 4;
  own.needsUpdate = true;
  const pal = palette(base.kinds);
  const plain = (s: string) => s.replace(/_\d+$/, '').replace(/[._\s]/g, '').replace('Clavicle', 'Shoulder').toLowerCase();
  return base.kinds.map(({ name, bones }, k) => {
    const [near, mid] = [`zombie_${name}`, `zombie_${name}_mid`].map((n) => gltf.scene.getObjectByName(n) as THREE.Mesh | undefined);
    if (!near || !mid) return null;
    const names = bones.map(plain);
    const shapes = [near, mid].map((src) => crowdGeometry(src, (b) => names.indexOf(plain(b)))) as [THREE.BufferGeometry, THREE.BufferGeometry];
    if (CAPPED.includes(name)) shapes.forEach(hairOfTheFirst);
    // As WHOSE has it in the shader.
    for (const geo of shapes) shareShape(geo, (i) => Math.floor(geo.attributes.cWhat.getX(i) / 16) - (geo.attributes.cWhat.getX(i) % 16 > 14.5 ? 1 : 0));
    return { shapes, material: material(base, k, pal, own, shared, print, near.userData.joints as number[][] | undefined) };
  });
}
