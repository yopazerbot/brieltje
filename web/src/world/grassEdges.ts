import * as THREE from 'three';
import { inCovers, makingStrips, pathSides, type Edge } from './edgeStrips';
import { groundLayers, RANK, runSoon, type Pt } from './groundLayers';
import { groundNoise } from './groundNoise';
import type { GroundShade } from './groundShade';
import type { Prism } from './houseData';
export { vergeEdges } from './roadVerges';
export { pavingSeams } from './pavingSeams';
import { patchMeadowLook } from './meadowLook';
import { TORN_GLSL } from './edgeTear';

/**
 * The grass over the edges of loose ground, not on a phone: ploughed fields, crops, gravel yards, worn ground and gravel
 * paths ended against the lawn on a line cut with a knife, and so did the woods' floor. Along each of those edges, wherever
 * open grass lies beside it, a strip of the lawn itself is laid over the first few hands of the ground, its far side torn
 * into tufts and tongues, as grass grows into a path nobody edges and over the headland a plough leaves. So does a road's
 * earth verge where it has no kerb. Hard paving has a narrower seam of its own (world/pavingSeams.ts).
 */

/**
 * How far in the grass comes at most, how high it lies there over the lawn (that ground's own height and a few
 * centimetres of grass, so it stays over the creases between its points), and how close its points are (metres).
 */
const FIELD = { into: 0.9, lift: 0.08, step: 2.4 };
const GRAVEL = { into: 0.34, lift: 0.045, step: 1.2 };
/** Into a wood's leaves, along the tracks through it and the meadows round it: longer tongues, as grass thins out under the trees. */
const WOOD = { into: 1.6, lift: 0.08, step: 2.4 };
/** The bare patches in a meadow (world/yards.ts wearLonePatches); the farm tracks' ruts have a way of their own (world/farmTracks.ts). */
const WORN = { into: 0.6, lift: 0.045, step: 1 };
const LOOSE: Record<string, typeof FIELD> = { field_soil: FIELD, field_dark: FIELD, field_crop: FIELD, gravel: GRAVEL, forest: WOOD, track: WORN };
/** Metres from the eye the strips are drawn: further off the edge is a line anyway. */
export const REACH = 130;

/** Whether a spot lies in loose ground (a field, a wood, gravel, worn earth): no lawn there, though it claims none of it (world/groundLayers.ts). */
export function looseGround(prisms: Prism[]): (x: number, z: number) => boolean {
  return inCovers(prisms.filter((p) => LOOSE[p.m]).map((p) => (p.p as Pt[][]).filter((r, k) => k === 0 || r.length > 2)));
}

/** The strips' meshes, each a square of the map. `prisms`: every cover of the map, for a field and a wood claim no spot (world/groundLayers.ts), so only their outlines tell what lies beside another; `paths`: the gravel footpaths (a middle line, and half widths in turn); `verges`: the roads' (world/roadVerges.ts). Made between frames. */
export async function grassEdges(prisms: Prism[], paths: { p: number[]; w: number[] }[], verges: Edge[], height: (x: number, z: number) => number, grass: THREE.MeshStandardMaterial, shade: GroundShade, between: () => Promise<unknown>): Promise<THREE.Mesh[]> {
  const edges: Edge[] = [...verges];
  for (const p of prisms) {
    const how = LOOSE[p.m];
    if (!how) continue;
    const rings = (p.p as Pt[][]).filter((r, k) => k === 0 || r.length > 2);
    rings.forEach((line, k) => edges.push({ line, closed: true, gap: k > 0, ...how }));
  }
  for (const { p, w } of paths) for (const line of pathSides(p, (k, side) => w[2 * k + side])) edges.push({ line, closed: false, ...GRAVEL });
  const inLoose = looseGround(prisms);
  /** Open grass: no field, no wood, and nothing laid over the lawn there (world/groundLayers.ts: a speck of it isn't cut). */
  const open = (x: number, z: number) => {
    if (inLoose(x, z)) return false;
    const speck: Pt[] = [[x, z], [x + 0.03, z], [x, z + 0.03]];
    return groundLayers.cut(speck, RANK.field, Infinity)[0] === speck;
  };
  const material = grass.clone(); // the lawn's own pictures and colour, so where the strip starts it can't be seen
  Object.assign(material, { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 });
  shade.apply(material, 0.35, true);
  patchMeadowLook(material);
  const before = material.onBeforeCompile;
  const noise = { value: groundNoise() };
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    shader.uniforms.edgeNoise = noise;
    shader.uniforms.edgeArea = shade.uniforms.groundArea;
    shader.uniforms.edgeAreaAll = shade.uniforms.groundAreaAll;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 way;\nattribute vec2 lawn;\nvarying vec4 vWay;\nvarying vec2 vLawn;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWay = vec4(way, position.xz);\nvLawn = lawn;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec4 vWay;\nvarying vec2 vLawn;\nuniform vec3 edgeArea;\nuniform vec3 edgeAreaAll;\n' + TORN_GLSL)
      // The shading's image knows this spot as a field or a path: its tone is read on the lawn the grass grows from.
      .replace('diffuseColor.rgb *= mix(0.86, 1.1, gs.b);', `{
            vec2 lawnAll = (vLawn - edgeAreaAll.xy) / edgeAreaAll.z * 0.5 + 0.5;
            vec2 lawnHere = (vLawn - edgeArea.xy) / edgeArea.z * 0.5 + 0.5;
            vec2 tone = mix(texture2D(groundShadeAll, lawnAll).ba, texture2D(groundShade, lawnHere).ba, gsFine);
            gs.ba = tone;
          }
          diffuseColor.rgb *= mix(0.86, 1.1, gs.b);`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        {
          float soft = 0.06 + fwidth(vWay.x);
          diffuseColor.a *= smoothstep(-soft, soft, tornReach(vWay.zw) - vWay.x) * smoothstep(0.3, 0.7, vWay.y);
        }`);
  };
  const key = material.customProgramCacheKey.bind(material);
  material.customProgramCacheKey = () => `${key()}|edge`;
  const strips = await runSoon(makingStrips(edges, height, open), between, 8);
  return [...strips].map(([, geometry]) => {
    const pos = geometry.attributes.position as THREE.BufferAttribute;
    const uv = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) uv.set([pos.getX(i), -pos.getZ(i)], 2 * i); // as the lawn's (world/terrain.ts)
    geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'grass edge';
    mesh.receiveShadow = true;
    mesh.raycast = () => {};
    mesh.renderOrder = -1; // under the blades of grass and all else that is see-through
    return mesh;
  });
}
