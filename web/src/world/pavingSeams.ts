import * as THREE from 'three';
import { inCovers } from './edgeStrips';
import { groundLayers, RANK, runSoon, type Pt } from './groundLayers';
import { groundNoise } from './groundNoise';
import type { GroundShade } from './groundShade';
import type { Prism, RoofSpec } from './houseData';
import { patchMeadowLook } from './meadowLook';
import { BANK, BARE, makingSeams, type Paved } from './seamStrips';

/**
 * Where hard paving meets the lawn, near you and not on a phone. Drives, paths, terraces and pavements ended on a line cut
 * with a knife, a few centimetres over the grass, with their side showing. Along each edge that has open grass beside it:
 *
 * - the turf climbs to the paving over its last hand (the lawn's own pictures and colour, so nothing shows where it starts);
 * - tufts hang over the edge by up to 5 cm, here and there, none along other stretches;
 * - a line of soil and shadow under them, half a centimetre to two wide, fainter from some metres on: with teeth of 8 cm and a
 *   black line round them the edge looked like torn paper from across the street;
 * - where the lawn has a corner between two paths, somebody cuts it: bare earth, torn at its rim.
 *
 * No moss, and nothing along a wall: a side that a house stands on has no strip.
 */

/** Metres from the eye the strips are drawn, and over which they fade before that: what they show is centimetres wide. */
export const SEAMS_REACH = 46;
const FADE = [26, 40];
/** Hard paving among the open data's covers. */
const HARD = /^(pave_|forecourt$|concrete$)/;

/**
 * The strips' meshes, each a square of the map. `prisms`: every cover of the map with its walls; `roofs`: every house's;
 * `streets`: the streets' own edges (world/roadDetail.ts pavedEdges); `base`: how high the ground lies under the covers; `height`:
 * the lawn's; `loose`: whether a spot is a field, a wood or gravel (world/grassEdges.ts).
 */
export async function pavingSeams(prisms: Prism[], roofs: RoofSpec[], streets: Paved[], base: number, height: (x: number, z: number) => number, loose: (x: number, z: number) => boolean, grass: THREE.MeshStandardMaterial, shade: GroundShade, between: () => Promise<unknown>): Promise<THREE.Mesh[]> {
  const edges: Paved[] = [...streets];
  for (const p of prisms) {
    // Laid on the ground: the same block higher up is a lintel or a roof's slab.
    if (!HARD.test(p.m) || p.y1 > base + 0.2 || p.y1 < base) continue;
    (p.p as Pt[][]).forEach((line, k) => {
      if (line.length > 2) edges.push({ line, closed: true, gap: k > 0, lift: p.y1 - base });
    });
  }
  const walls = inCovers([...prisms.filter((p) => /^nb_(?!roof|hedge)/.test(p.m) && p.y1 > base + 1).map((p) => p.p as Pt[][]), ...roofs.map((r) => [r.p as Pt[]])]);
  /** Open grass: no house, no loose ground, and nothing laid over the lawn there (world/groundLayers.ts: a speck of it isn't cut). */
  const open = (x: number, z: number) => {
    if (loose(x, z) || walls(x, z)) return false;
    const speck: Pt[] = [[x, z], [x + 0.03, z], [x, z + 0.03]];
    return groundLayers.cut(speck, RANK.field, Infinity)[0] === speck;
  };
  const material = grass.clone();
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
      .replace('#include <common>', '#include <common>\nattribute vec4 way;\nattribute vec2 lawn;\nvarying vec3 vWay;\nvarying vec3 vSeamAt;\nvarying vec2 vLawn;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWay = way.xyz;\nvSeamAt = vec3(position.xz, distance(position, cameraPosition));\nvLawn = lawn;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWay;\nvarying vec3 vSeamAt;\nvarying vec2 vLawn;\nuniform vec3 edgeArea;\nuniform vec3 edgeAreaAll;\nuniform sampler2D edgeNoise;\nfloat seamBare = 0.0;\nfloat seamTurf = 1.0;\nfloat seamGrain = 0.5;')
      // The shading's image knows this spot as paving: its tone is read on the lawn the grass grows from (as world/grassEdges.ts).
      .replace('diffuseColor.rgb *= mix(0.86, 1.1, gs.b);', `{
            vec2 lawnAll = (vLawn - edgeAreaAll.xy) / edgeAreaAll.z * 0.5 + 0.5;
            vec2 lawnHere = (vLawn - edgeArea.xy) / edgeArea.z * 0.5 + 0.5;
            vec2 tone = mix(texture2D(groundShadeAll, lawnAll).ba, texture2D(groundShade, lawnHere).ba, gsFine);
            gs.ba = tone;
          }
          diffuseColor.rgb *= mix(0.86, 1.1, gs.b);
          // Earth where the corner is worn and in the gap: over the lawn's colour, under its light.
          vec3 seamSoil = vec3(0.1, 0.075, 0.05) * (0.7 + 0.6 * seamGrain);
          diffuseColor.rgb = mix(diffuseColor.rgb, seamSoil, seamBare);
          diffuseColor.rgb = mix(vec3(0.045, 0.035, 0.023), diffuseColor.rgb, seamTurf);`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        {
          float d = vWay.x, px = fwidth(vWay.x);
          float tuft = texture2D(edgeNoise, vSeamAt.xy * 0.83).r;
          float blade = texture2D(edgeNoise, vSeamAt.xy * vec2(4.7, 4.1) + 0.37).r;
          seamGrain = blade;
          // The worn corner: from its rim on the lawn to the paving, with no turf left to hang over.
          float rim = vWay.z * ${BARE.toFixed(2)} * (0.3 + 0.9 * tuft + 0.35 * (blade - 0.5));
          seamBare = vWay.z > 0.0 ? smoothstep(-0.02 - px, 0.04 + px, rim + min(d, 0.0)) : 0.0;
          float over = mix((tuft - 0.45) * 0.06 + (blade - 0.5) * 0.045, -0.01, seamBare);
          float gap = 0.004 + 0.016 * texture2D(edgeNoise, vSeamAt.xy * 1.7 + 0.6).r;
          seamTurf = 1.0 - smoothstep(over - 0.008 - px, over + 0.008 + px, d);
          float dark = mix(0.75, 0.3, smoothstep(3.0, 11.0, vSeamAt.z)) * (1.0 - smoothstep(over + gap, over + gap + 0.012 + px, d));
          // Out on the lawn only the bare earth shows; on the last hand all of the turf, which hides the paving's side.
          float shown = d < ${(-BANK).toFixed(2)} ? seamBare : mix(seamBare, 1.0, smoothstep(${(-BANK).toFixed(2)}, ${(-BANK + 0.03).toFixed(2)}, d));
          diffuseColor.a *= shown * max(seamTurf, dark) * smoothstep(0.3, 0.7, vWay.y) * (1.0 - smoothstep(${FADE[0].toFixed(1)}, ${FADE[1].toFixed(1)}, vSeamAt.z));
        }`);
  };
  const key = material.customProgramCacheKey.bind(material);
  material.customProgramCacheKey = () => `${key()}|seam`;
  const strips = await runSoon(makingSeams(edges, height, open), between, 8);
  return [...strips].map(([, geometry]) => {
    const pos = geometry.attributes.position as THREE.BufferAttribute;
    const uv = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) uv.set([pos.getX(i), -pos.getZ(i)], 2 * i); // as the lawn's (world/terrain.ts)
    geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'paving seam';
    mesh.receiveShadow = true;
    mesh.raycast = () => {};
    mesh.renderOrder = -1; // under the blades of grass and all else that is see-through
    mesh.userData.reach = SEAMS_REACH;
    return mesh;
  });
}
