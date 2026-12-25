import * as THREE from 'three';

/**
 * The folds in a sleeve and a trouser leg, by how far the elbow or the knee in it is bent (Medium and up, everybody with
 * real clothes: world/crowd.ts, world/horde.ts, world/santaPerson.ts, net/everyday.ts, net/officerReal.ts).
 *
 * The clothes were smooth tubes that bent like rubber hose. Big games lay wrinkles over them that come in with the joint's
 * angle, and so do we: tools/crowd_folds.py lets real cloth bend in a simulation and keeps five moments of it for the elbow
 * and five for the knee, and three for a trunk whose chest turns over its hips, as it does at every step. A point needs to
 * know only how far along its limb it lies and how far round it; the shader measures the joint's angle and which way it bends
 * from the two bones' matrices, so the folds sit in the crook whatever the pose, turn with the forearm, and grow and fade as
 * the limb moves. One small stack of pictures for all garments and all bodies.
 */
const URL = '/models/crowd/folds.glb';
/** The angles (degrees) of the pictures: `LIMBS` in tools/crowd_folds.py. */
export const FOLD_ANGLES = { arm: [12, 35, 60, 85, 102], leg: [10, 35, 60, 85, 104], trunk: [-9, 0, 9] } as const;
export const FOLD_LEAN = 1.4;
const LEGS = FOLD_ANGLES.arm.length, TRUNK = LEGS + FOLD_ANGLES.leg.length;
export const FOLD_LAYERS = TRUNK + FOLD_ANGLES.trunk.length;

/** The file's pictures: slope round the limb, slope along it, height, light; four bytes a pixel, layer after layer. */
export function foldsFrom(file: ArrayBuffer): { size: number; pixels: Uint8Array<ArrayBuffer> } {
  const v = new DataView(file), head = v.getUint32(12, true);
  const { extras } = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 20, head))) as { extras: { size: number } };
  const size = extras.size, half = size / 2, raw = new Uint8Array(file, 28 + head);
  let from = 0;
  // Each number was written beside what its neighbours let expect.
  const plane = (n: number): Uint8Array => {
    const a = new Uint8Array(n * n);
    for (let y = 0, i = 0; y < n; y++) {
      for (let x = 0; x < n; x++, i++) a[i] = raw[from++] + (x ? a[i - 1] : 0) + (y ? a[i - n] : 0) - (x && y ? a[i - n - 1] : 0);
    }
    return a;
  };
  const pixels = new Uint8Array(size * size * 4 * FOLD_LAYERS);
  const steep = Array.from({ length: FOLD_LAYERS * 2 }, () => plane(size));
  const soft = Array.from({ length: FOLD_LAYERS * 2 }, () => plane(half));
  for (let l = 0, o = 0; l < FOLD_LAYERS; l++) {
    const [a, b, c, d] = [steep[l * 2], steep[l * 2 + 1], soft[l * 2], soft[l * 2 + 1]];
    for (let y = 0; y < size; y++) {
      const v0 = Math.min(half - 1, Math.max(0, (y + 0.5) / 2 - 0.5)), y0 = Math.floor(v0), y1 = Math.min(half - 1, y0 + 1), fy = v0 - y0;
      for (let x = 0; x < size; x++, o += 4) {
        const u0 = (x + 0.5) / 2 - 0.5, x0 = Math.floor(u0), fx = u0 - x0, i = (x0 + half) % half, j = (x0 + 1) % half; // round the limb it goes on
        const mid = (p: Uint8Array) => (p[y0 * half + i] * (1 - fx) + p[y0 * half + j] * fx) * (1 - fy) + (p[y1 * half + i] * (1 - fx) + p[y1 * half + j] * fx) * fy;
        pixels[o] = a[y * size + x];
        pixels[o + 1] = b[y * size + x];
        pixels[o + 2] = Math.round(mid(c));
        pixels[o + 3] = Math.round(mid(d));
      }
    }
  }
  return { size, pixels };
}

let asked = false;
/** Fetches the folds, once, for what the figures' materials share (world/figureTone.ts); until they are there (or if they can't be had) the clothes are smooth. */
export function loadFolds(to: { figFolds: { value: THREE.Texture | null }; figFolded: { value: number } }): void {
  if (asked) return;
  asked = true;
  void fetch(URL).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status))))).then((file) => {
    const { size, pixels } = foldsFrom(file);
    const t = new THREE.DataArrayTexture(pixels, size, size, FOLD_LAYERS);
    t.wrapS = THREE.RepeatWrapping;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 4;
    t.needsUpdate = true;
    to.figFolds.value = t;
    to.figFolded.value = 1;
  }).catch((e) => console.warn('clothFolds: no folds', e));
}

/** The limbs: left arm, right arm, left leg, right leg, and the trunk; the page's bones hold them by these names in the figures' files (a player's hips are its "Body"). */
const LIMBS = [['UpperArmL', 'LowerArmL'], ['UpperArmR', 'LowerArmR'], ['UpperLegL', 'LowerLegL'], ['UpperLegR', 'LowerLegR'], ['Chest', 'Hips']];
const BODY = 4;
/** So far (metres) above and below a joint the limb turns: `bent` in tools/crowd_folds.py. */
const BEND = 0.06;
/** Which colour slots (tools/crowd.py) are cloth that folds: tops and trousers; and a skirt, a picture's lower part, doesn't by the legs in it. */
const TOP = 2, BOTTOM = 3, SKIRT = 5;

/** A figure with its arms and legs straight down, for a file that doesn't say where the joints are. */
const STANDING = LIMBS.flatMap(() => [[0, 1, 0], [0, 0, 0], [0, -1, 0]]);
/** Each limb's three joints in a file: some have none for the trunk. */
const jointsOf = (joints: number[][], l: number): number[][] => (joints.length >= l * 3 + 3 ? joints : STANDING).slice(l * 3, l * 3 + 3);

/** How the limbs lie in the figure's file: of each the upper part's way down, that part's front, the lower part's way and its front. */
export function limbWays(joints: number[][] = STANDING): THREE.Vector3[] {
  return LIMBS.flatMap((_, l) => {
    const [a, b, c] = jointsOf(joints, l).map((v) => new THREE.Vector3().fromArray(v));
    return [b.clone().sub(a), c.sub(b)].flatMap((way) => {
      way.normalize();
      const front = new THREE.Vector3(0, 0, 1);
      return [way, front.addScaledVector(way, -front.dot(way)).normalize()];
    });
  });
}

/**
 * Where on its limb each point of the clothes lies: `cLimb` (how far along, how far round, how loose; bytes) and `cJoint` (the
 * two bones, and which limb it is, from 1; 0 for none). `joints`: shoulder, elbow, wrist of either arm, hip, knee and ankle of
 * either leg, armpits, waist and hem of the trunk, as the file has them. `bone`: a bone's number in the figure's shader.
 *
 * A limb is a tube with rings from its top (-1) over its joint (0) to its end (1); near the joint they turn from the upper
 * part's way to the lower part's, as in the tool. A point belongs to the ring in whose plane it lies.
 */
export function addLimbs(geo: THREE.BufferGeometry, joints: number[][], bone: (name: string) => number): void {
  const { position, cWhat, skinIndex, skinWeight } = geo.attributes;
  const at = new Uint8Array(position.count * 4), of = new Uint8Array(position.count * 4);
  const ways = limbWays(joints), mine = LIMBS.map((l) => l.map((n) => bone(n)));
  if (mine[BODY][1] < 0) mine[BODY][1] = bone('Body');
  const limbs = LIMBS.map((_, l) => {
    const [a, b, c] = jointsOf(joints, l).map((v) => new THREE.Vector3().fromArray(v));
    return { b, long: [a.distanceTo(b), b.distanceTo(c)], u: ways[l * 4], w: ways[l * 4 + 2], front: [ways[l * 4 + 1], ways[l * 4 + 3]], ends: [new THREE.Line3(a, b), new THREE.Line3(b, c)] };
  });
  const p = new THREE.Vector3(), d = new THREE.Vector3(), way = new THREE.Vector3(), front = new THREE.Vector3(), side = new THREE.Vector3();
  /** Leaves in `way` how the ring at `t` runs down the limb, in `d` the point from its middle; gives how far the point lies below it. */
  const below = ({ b, long, u, w }: (typeof limbs)[number], t: number): number => {
    const s = t * long[t < 0 ? 0 : 1];
    way.lerpVectors(u, w, THREE.MathUtils.smoothstep(s, -BEND, BEND));
    d.copy(p).sub(b).addScaledVector(way, -s);
    return d.dot(way.normalize());
  };
  for (let i = 0; i < position.count; i++) {
    const slot = Math.round(cWhat.getX(i));
    if (slot !== TOP && slot !== BOTTOM) continue;
    p.fromBufferAttribute(position, i);
    // The limb that moves it most; what no arm and no leg does is the trunk's, and a top's lower end is too.
    let limb = BODY, held = 0.5, rest = 1;
    for (let l = 0; l < BODY; l++) {
      if (slot === TOP && l > 1) break;
      let w = 0;
      for (let c = 0; c < 4; c++) if (mine[l].includes(skinIndex.getComponent(i, c))) w += skinWeight.getComponent(i, c);
      rest -= w;
      if (w > held) (limb = l), (held = w);
    }
    if (limb === BODY) held = rest;
    if (slot === BOTTOM && Math.round(cWhat.getY(i)) === SKIRT) held = 0;
    const on = limbs[limb];
    let low = -1, high = 1;
    for (let k = 0; k < 14; k++) {
      const mid = (low + high) / 2;
      if (below(on, mid) > 0) low = mid;
      else high = mid;
    }
    const along = (low + high) / 2;
    below(on, along);
    front.lerpVectors(on.front[0], on.front[1], THREE.MathUtils.smoothstep(along * on.long[along < 0 ? 0 : 1], -BEND, BEND));
    front.addScaledVector(way, -front.dot(way)).normalize();
    const round = Math.atan2(d.dot(side.crossVectors(way, front)), d.dot(front)) / (2 * Math.PI);
    at[i * 4] = Math.round((along * 0.5 + 0.5) * 255);
    at[i * 4 + 1] = Math.round((round + 1) * 256) & 255;
    at[i * 4 + 2] = Math.round(255 * Math.min(1, Math.max(0, (held - 0.5) / 0.35)));
    of.set([mine[limb][0], mine[limb][1], limb + 1, 0], i * 4);
  }
  // Where a face goes from one limb to another its corners' places have nothing to do with each other: no folds there.
  const ix = geo.index!;
  const edge = new Uint8Array(position.count);
  for (let k = 0; k < ix.count; k += 3) {
    const [a, b, c] = [ix.getX(k), ix.getX(k + 1), ix.getX(k + 2)];
    if (of[a * 4 + 2] !== of[b * 4 + 2] || of[b * 4 + 2] !== of[c * 4 + 2]) edge[a] = edge[b] = edge[c] = 1;
  }
  edge.forEach((e, i) => void (e && (at[i * 4 + 2] = 0)));
  geo.setAttribute('cLimb', new THREE.BufferAttribute(at, 4, true));
  geo.setAttribute('cJoint', new THREE.BufferAttribute(of, 4));
}

const steps = (name: string, a: readonly number[]) => `float ${name}(float x) { return ${a.slice(1, -1).map((v, i) => `x < ${v}.0 ? ${i}.0 + clamp((x - ${a[i]}.0) / ${v - a[i]}.0, 0.0, 1.0) : `).join('')}${a.length - 2}.0 + clamp((x - ${a[a.length - 2]}.0) / ${a[a.length - 1] - a[a.length - 2]}.0, 0.0, 1.0); }`;

/** Of the vertex shader; a figure without `cJoint` (the ones far off) has no folds. */
export const FOLD_VERT_PARS = /* glsl */ `
attribute vec4 cLimb;
attribute vec4 cJoint;
uniform vec3 uLimb[20];
uniform float figFolded;
varying vec4 vFold;
varying float vFoldAt;
${steps('foldArm', FOLD_ANGLES.arm)}
${steps('foldLeg', FOLD_ANGLES.leg)}
`;
/** `bone`: the matrix of a bone by its number, as this figure's shader has it. */
export const foldVert = (bone: (number: string) => string): string => /* glsl */ `
vFold = vec4(1.0, 0.0, 0.0, 0.0);
vFoldAt = 0.0;
int foldOf = int(cJoint.z + 0.5) * 4 - 4;
if (foldOf >= 0 && figFolded > 0.0) {
  mat3 foldA = mat3(${bone('cJoint.x')}), foldB = mat3(${bone('cJoint.y')});
  vec3 foldU = normalize(foldA * uLimb[foldOf]), foldL = normalize(foldB * uLimb[foldOf + 2]);
  float foldBend = degrees(acos(clamp(dot(foldU, foldL), -1.0, 1.0)));
  // Where the crook is, from each part's own front; nearly straight, where it always is: an elbow's before, a knee's behind.
  vec3 toL = foldL * foldA, toU = -(foldU * foldB);
  float foldUse = foldOf < 8 ? 0.06 : -0.06;
  vec2 inA = normalize(vec2(dot(toL, uLimb[foldOf + 1]) + foldUse, dot(toL, cross(uLimb[foldOf], uLimb[foldOf + 1]))));
  vec2 inB = normalize(vec2(dot(toU, uLimb[foldOf + 3]) + foldUse, dot(toU, cross(uLimb[foldOf + 2], uLimb[foldOf + 3]))));
  float foldY = cLimb.x * 2.0 - 1.0;
  vec2 inn = normalize(mix(inA, inB, smoothstep(-0.2, 0.2, foldY)) + vec2(0.0, 1e-4));
  if (foldOf == 16) { // the trunk: how far the hips are turned under the chest; the hem slides, the cloth goes along with half of it
    vec3 foldF = foldA * uLimb[17], foldG = foldB * uLimb[19];
    inn = vec2(1.0, 0.0);
    foldBend = -0.5 * degrees(atan(dot(cross(foldF, foldG), foldL), dot(foldF, foldG)));
  }
  vec2 foldP = vec2(cos(cLimb.y * 6.2587), sin(cLimb.y * 6.2587)); // a byte: 255 of the 256 steps round
  bool foldRight = foldOf == 4 || foldOf == 12; // not the same picture twice side by side
  vFold = vec4(dot(foldP, inn), inn.x * foldP.y - inn.y * foldP.x, foldRight ? foldY * 0.92 - 0.03 : foldY, cLimb.z * figFolded * (foldOf == 16 ? mix(0.3, 1.0, smoothstep(0.5, 6.0, abs(foldBend))) : mix(0.4, 1.0, smoothstep(4.0, 40.0, foldBend))));
  vFoldAt = foldOf < 8 ? foldArm(foldBend) : foldOf < 16 ? ${LEGS}.0 + foldLeg(foldBend) : ${TRUNK + 1}.0 + clamp(foldBend / ${FOLD_ANGLES.trunk[2]}.0, -1.0, 1.0);
}
`;

/** The same for a figure with bones of three.js's own. */
export const FOLD_SKINNED = foldVert((b) => `getBoneMatrix(${b}) * bindMatrix`);

/** Of the fragment shader. */
export const FOLD_FRAG_PARS = /* glsl */ `
uniform mediump sampler2DArray figFolds;
varying vec4 vFold;
varying float vFoldAt;
float cFoldLight = 1.0;
`;
/**
 * After the clothes' own relief: leans the normal by the folds and says how much light gets into them. `cCloth` and `cFace` are
 * world/crowd.ts CROWD_NORMAL's. On a thigh and a shin trousers lie closer than at the knee: the folds there are a third
 * flatter and only half as dark in their hollows, or they look like stains.
 */
export const FOLD_NORMAL = /* glsl */ `
vec4 foldX = dFdx(vFold), foldY = dFdy(vFold);
if (vFold.w > 0.004 && cCloth && cFace > 0.0) {
  if (figPlain == vec3(0.0)) figPlain = normal;
  float foldR = 6.2831853 * max(dot(vFold.xy, vFold.xy), 1e-4);
  vec2 foldAt = vec2(atan(vFold.y, vFold.x) / 6.2831853, vFold.z * 0.5 + 0.5);
  vec2 foldDx = vec2((vFold.x * foldX.y - vFold.y * foldX.x) / foldR, foldX.z * 0.5), foldDy = vec2((vFold.x * foldY.y - vFold.y * foldY.x) / foldR, foldY.z * 0.5);
  float foldNo = min(floor(vFoldAt + 0.001), ${FOLD_LAYERS - 2}.0);
  vec4 foldIs = mix(textureGrad(figFolds, vec3(foldAt, foldNo), foldDx, foldDy), textureGrad(figFolds, vec3(foldAt, foldNo + 1.0), foldDx, foldDy), clamp(vFoldAt - foldNo, 0.0, 1.0));
  float foldEase = vFoldAt < ${TRUNK}.0 - 0.5 ? smoothstep(0.12, 0.42, abs(vFold.z)) : 0.0;
  vec2 foldLean = (foldIs.xy * 2.0 - 1.0) * ${FOLD_LEAN.toFixed(1)} * vFold.w * (1.0 - 0.34 * foldEase);
  if (figEven == vec3(0.0)) figEven = normal;
  vec3 foldQ0 = dFdx(-vViewPosition), foldQ1 = dFdy(-vViewPosition), foldP1 = cross(foldQ1, figPlain), foldP0 = cross(figPlain, foldQ0);
  vec3 foldT = foldP1 * foldDx.x + foldP0 * foldDy.x, foldB = foldP1 * foldDx.y + foldP0 * foldDy.y;
  normal = normalize(normal - foldT * (foldLean.x * inversesqrt(max(dot(foldT, foldT), 1e-20))) - foldB * (foldLean.y * inversesqrt(max(dot(foldB, foldB), 1e-20))));
  cFoldLight = mix(1.0, foldIs.w, vFold.w * (1.0 - 0.5 * foldEase));
}
`;
/** Of the lights, with world/crowd.ts CROWD_SKY: a fold's bottom gets less of what comes from all round, and a little less of a lamp's.
 * Its own two sides still light it: with none at all the hollow of an elbow was a black smudge. */
export const FOLD_SKY = /* glsl */ `
reflectedLight.indirectDiffuse *= 0.3 + 0.7 * cFoldLight;
reflectedLight.indirectSpecular *= cFoldLight * cFoldLight;
reflectedLight.directDiffuse *= 0.4 + 0.6 * cFoldLight;
reflectedLight.directSpecular *= cFoldLight;
`;
