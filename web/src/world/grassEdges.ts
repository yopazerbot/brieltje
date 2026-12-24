import * as THREE from 'three';
import { inRings, makingStrips, pathSides, type Edge } from './edgeStrips';
import { groundLayers, RANK, runSoon, type Pt } from './groundLayers';
import { groundNoise } from './groundNoise';
import type { GroundShade } from './groundShade';
import type { Prism } from './houseData';
export { vergeEdges } from './roadVerges';
import { patchMeadowLook } from './meadowLook';

/**
 * The grass over the edges of loose ground, not on a phone: ploughed fields, crops, gravel yards and gravel paths ended
 * against the lawn on a line cut with a knife. Along each of those edges, wherever open grass lies beside it, a strip of
 * the lawn itself is laid over the first few hands of the ground, its far side torn into tufts and tongues, as grass
 * grows into a path nobody edges and over the headland a plough leaves. So does a road's earth verge where it has no
 * kerb. Hard paving keeps its clean line.
 */

/**
 * How far in the grass comes at most, how high it lies there over the lawn (that ground's own height and a few
 * centimetres of grass, so it stays over the creases between its points), and how close its points are (metres).
 */
const FIELD = { into: 0.9, lift: 0.08, step: 2.4 };
const GRAVEL = { into: 0.34, lift: 0.045, step: 1.2 };
const LOOSE: Record<string, typeof FIELD> = { field_soil: FIELD, field_dark: FIELD, field_crop: FIELD, gravel: GRAVEL };
/** Metres from the eye the strips are drawn: further off the edge is a line anyway. */
export const REACH = 130;

/** The strips' meshes, each a square of the map. `paths`: the gravel footpaths (a middle line, and half widths in turn); `verges`: the roads' (world/roadVerges.ts). Made between frames. */
export async function grassEdges(prisms: Prism[], paths: { p: number[]; w: number[] }[], verges: Edge[], height: (x: number, z: number) => number, grass: THREE.MeshStandardMaterial, shade: GroundShade, between: () => Promise<unknown>): Promise<THREE.Mesh[]> {
  const edges: Edge[] = [...verges];
  const loose: Pt[][] = [];
  for (const p of prisms) {
    const how = LOOSE[p.m];
    if (!how) continue;
    edges.push({ line: p.p[0] as Pt[], closed: true, ...how });
    loose.push(p.p[0] as Pt[]);
  }
  for (const { p, w } of paths) for (const line of pathSides(p, (k, side) => w[2 * k + side])) edges.push({ line, closed: false, ...GRAVEL });
  const inLoose = inRings(loose);
  /** Open grass: no field, and nothing laid over the lawn there (world/groundLayers.ts: a speck of it isn't cut). */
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
      .replace('#include <common>', '#include <common>\nvarying vec4 vWay;\nvarying vec2 vLawn;\nuniform sampler2D edgeNoise;\nuniform vec3 edgeArea;\nuniform vec3 edgeAreaAll;')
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
          float tongue = texture2D(edgeNoise, vWay.zw * 0.11).r;
          float tuft = texture2D(edgeNoise, vWay.zw * 0.47 + 0.3).r;
          float blade = texture2D(edgeNoise, vWay.zw * vec2(3.1, 2.7) + 0.6).r;
          float reach = tongue * 0.5 + tuft * 0.4 + (blade - 0.5) * 0.36 - 0.02;
          float soft = 0.06 + fwidth(vWay.x);
          diffuseColor.a *= smoothstep(-soft, soft, reach - vWay.x) * smoothstep(0.3, 0.7, vWay.y);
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
