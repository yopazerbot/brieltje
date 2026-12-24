import * as THREE from 'three';
import sizes from '../../public/textures/sizes.json';
import { spruceShareGlsl } from './cardTrees';
import { loadTexture, textureReady } from './textureFiles';

/**
 * The woods' floor at the end of November, in the fields' shader (world/fields.ts, the woods' kind): what lies on it
 * and the sun that reaches it through the crowns.
 *
 * From afar, leaf litter in drifts of a few metres and patches of tens to hundreds (drier and lighter, damper and
 * darker), moss in cushions, lighter and warmer under the broad-leaved trees (beech, oak, birch) than the red-brown
 * needles under the spruces of the Sparrenhof's wood (world/cardTrees.ts spruceShareGlsl: spruces, but for the
 * broad-leaved trees right round the café).
 * Every read of the noise tile (world/groundNoise.ts) is turned its own way and at a scale the others never meet, so
 * nothing repeats on a grid seen from the air.
 *
 * On Medium and up (`woodDetail`), the fallen leaves themselves: oak, beech, birch and hazel, thousands of them modelled
 * over one another with twigs and acorns between them (tools/litter.py), as a picture and the way each leaf faces. That
 * square is laid twice, turned and at another scale, and which of the two lies on top changes every metre or so along
 * the leaves' own edges, so the same leaves never lie in a row. They lie in drifts: heaped here, and there so thin that
 * the dark mould shows between them; fewer on moss and under the spruces, where fine needles lie instead. (Until 24 Dec
 * 2026 each leaf was worked out by the shader, one to a square of a grid: from standing height they read as dots.)
 *
 * Sun flecks: the ground's bake (world/groundShade.ts) holds how much sun comes through the crowns on average (a share
 * under half-bare broad-leaved crowns, little under spruce). Here that share is laid out in flecks: a patch of the
 * floor is in the sun or not, as many patches as the share says, each an ellipse stretched along the sun's way as a
 * low sun draws them, swaying a little with the wind in the crowns (world/wind.ts time). Where a fleck is smaller
 * than a pixel the bake's mean stays. Only the ground's shading (`gs`) changes, so the real-time shadow map's handover
 * and the weather act on it as before.
 *
 * Low and phones keep the far look (`woodDetail` 0) and never fetch the leaves' pictures.
 */

const nothing = new THREE.DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1);
nothing.needsUpdate = true;
/** `woodDetail`: leaves and sun flecks, 1 on Medium and up; `litterOn`: 1 once the leaves' two pictures are in. */
export const forestUniforms = {
  woodDetail: { value: 0 },
  litterOn: { value: 0 },
  litterMap: { value: nothing as THREE.Texture },
  litterNormal: { value: nothing as THREE.Texture },
};
let asked = false;

/** Leaves and sun flecks on or off (main.ts applyQuality); the leaves' pictures are fetched the first time they are on. */
export function setWoodDetail(on: boolean, renderer: THREE.WebGLRenderer): void {
  forestUniforms.woodDetail.value = on ? 1 : 0;
  if (!on || asked) return;
  asked = true;
  const [map, normal] = [loadTexture('litter_color', true, renderer), loadTexture('litter_normal', false, renderer)];
  for (const t of [map, normal]) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); // seen from standing height, always at a slant
  }
  void Promise.all([textureReady(map), textureReady(normal)]).then((ok) => {
    if (!ok.every(Boolean)) return;
    forestUniforms.litterMap.value = map;
    forestUniforms.litterNormal.value = normal;
    forestUniforms.litterOn.value = 1;
  });
}

/** Before main: the uniforms. */
export const FOREST_COMMON = /* glsl */ `
uniform float woodDetail;
uniform float litterOn;
uniform sampler2D litterMap;
uniform sampler2D litterNormal;
uniform float windTime;`;

/**
 * After the light, before the ground's shading (world/groundShade.ts): the crowns lit by the sun above send some of it
 * down again, a soft green-gold, where they hold the sun back. The ground's sky light (gs.g) then dims it as the rest.
 */
export const FOREST_BOUNCE = /* glsl */ `
        #if NUM_DIR_LIGHTS > 0
          reflectedLight.indirectDiffuse += directionalLights[0].color * fieldUnder * vec3(0.2, 0.185, 0.11) * BRDF_Lambert(material.diffuseColor);
        #endif`;

/** In the fields' colour, for the woods' kind: sets the colour, the plants' share and the leaves' tilt, and the sun flecks in gs.r. */
export const FOREST_FLOOR = /* glsl */ `
          vec2 fP = vFieldXZ;
          float fPx = max(fwidth(fP.x), fwidth(fP.y)); // metres a pixel
          float fA = texture2D(fieldNoise, mat2(0.951, -0.309, 0.309, 0.951) * fP / 7.3).r;
          float fB = texture2D(fieldNoise, mat2(0.682, 0.731, -0.731, 0.682) * fP / 1.9 + 0.31).r;
          float fC = texture2D(fieldNoise, mat2(0.276, -0.961, 0.961, 0.276) * fP / 26.0 + 0.57).r;
          float fM = texture2D(fieldNoise, mat2(0.848, 0.53, -0.53, 0.848) * fP / 173.0 + 0.19).r;
          // Under the spruces (most of the trees there are, world/cardTrees.ts treeKind).
          float conifer = ${spruceShareGlsl('fP')};
          vec3 litter = mix(mix(vec3(0.105, 0.068, 0.042), vec3(0.15, 0.1, 0.062), fB), mix(vec3(0.078, 0.05, 0.034), vec3(0.11, 0.07, 0.045), fB), conifer);
          // Damp old drifts, and over tens to hundreds of metres drier and damper ground.
          float fTone = mix(1.0, 0.55, smoothstep(0.58, 0.9, fA) * 0.75) * (0.8 + 0.4 * fM);
          litter *= fTone;
          float mossy = smoothstep(0.6, 0.85, fC * 0.55 + fA * 0.3 + fM * 0.15 + conifer * 0.08);
          vec3 c = mix(litter, vec3(0.04, 0.075, 0.018) * (0.75 + 0.5 * fB), mossy * 0.85);
          float fLeaves = litterOn * woodDetail;
          if (fLeaves > 0.0) {
            // The leaves' square twice, the second turned and its leaves a little smaller; on top, now the one, now the
            // other, changing along the edges of the leaves (the lighter of the two lies higher).
            const mat2 fTurn = mat2(0.643, 0.766, -0.766, 0.643);
            vec2 uvA = fP / ${sizes.litter.toFixed(2)};
            vec2 uvB = fTurn * fP / (${sizes.litter.toFixed(2)} * 0.87) + 0.37;
            vec3 leafA = texture2D(litterMap, uvA).rgb;
            vec3 leafB = texture2D(litterMap, uvB).rgb;
            vec3 upA = texture2D(litterNormal, uvA).xyz * 2.0 - 1.0;
            vec3 upB = texture2D(litterNormal, uvB).xyz * 2.0 - 1.0;
            float highA = dot(leafA, vec3(0.3, 0.55, 0.15)) / 0.0845;
            float highB = dot(leafB, vec3(0.3, 0.55, 0.15)) / 0.0845;
            float fTop = smoothstep(0.4, 0.6, fB + (highB - highA) * 0.22);
            vec3 leaf = mix(leafA, leafB, fTop);
            float high = mix(highA, highB, fTop);
            vec2 fSlope = mix(upA.xy / max(upA.z, 0.35), (upB.xy / max(upB.z, 0.35)) * fTurn, fTop);
            // Drifts of a metre or three: heaped, or so thin that only the odd leaf lies on the mould.
            float fDrift = texture2D(fieldNoise, mat2(0.469, 0.883, -0.883, 0.469) * fP / 11.0 + 0.73).r * 0.65 + fB * 0.35;
            float fThick = smoothstep(0.2, 0.55, fDrift) * (1.0 - 0.72 * conifer) * (1.0 - 0.7 * mossy);
            float fFar = clamp(fPx / 0.05, 0.0, 1.0); // where the leaves run together, so do heaps and gaps
            float fWide = mix(0.12, 0.9, fFar);
            float fCover = smoothstep(-fWide, fWide, high - mix(1.75, 0.05, fThick));
            // Drier and lighter on top of a heap, a cooler brown in the damp; as a whole no lighter than from afar.
            vec3 fallen = leaf * fTone * mix(vec3(0.86, 0.9, 0.96), vec3(1.16, 1.06, 0.93), smoothstep(0.25, 0.8, fDrift + (fA - 0.5) * 0.3));
            vec3 mould = c * mix(0.62, 0.85, conifer);
            if (conifer > 0.01) {
              // Needles under the spruces: fine streaks lying every way.
              float fN1 = texture2D(fieldNoise, mat2(0.6, 0.8, -0.8, 0.6) * fP * vec2(16.0, 1.3) + 0.21).r;
              float fN2 = texture2D(fieldNoise, mat2(0.97, -0.24, 0.24, 0.97) * fP * vec2(1.3, 16.0) + 0.67).r;
              float fNeedle = smoothstep(0.5, 0.78, max(fN1, fN2)) * clamp((0.03 - fPx) / 0.02, 0.0, 1.0);
              mould *= 1.0 + (fNeedle * 0.75 - 0.15) * conifer;
            }
            c = mix(c, mix(mould, fallen, fCover), fLeaves);
            fieldTilt = (viewMatrix * vec4(fSlope.x, 0.0, fSlope.y, 0.0)).xyz * (0.2 + 0.6 * fCover) * fLeaves;
          }
          diffuseColor.rgb = c * mix(0.85 + 0.3 * clamp(texelLum / 0.13, 0.0, 1.5), 1.15, fLeaves); // the soil's clods, where no leaves lie on them
          fieldPlant = 1.0;
          // The sun through the crowns, in flecks (see world/forestFloor.ts).
          fieldUnder = 1.0 - gs.r;
          if (woodDetail > 0.0) {
            vec2 fSun = vec2(0.6, 0.8);
            float fLong = 2.0;
            #if NUM_DIR_LIGHTS > 0
              vec3 fSunW = (vec4(directionalLights[0].direction, 0.0) * viewMatrix).xyz;
              fSun = normalize(fSunW.xz + vec2(1e-4, 0.0));
              fLong = clamp(1.0 / max(fSunW.y, 0.05), 1.0, 3.5);
            #endif
            vec2 fq = vec2(dot(fP, fSun) / fLong, dot(fP, vec2(-fSun.y, fSun.x)));
            float fSway = sin(windTime * 1.3 + dot(fP, vec2(0.11, 0.07))) * 0.05 + sin(windTime * 2.9 + fP.x * 0.21) * 0.025;
            float fn = texture2D(fieldNoise, fq / 1.7 + vec2(fSway, 0.0) + 0.17).r * 0.62
              + texture2D(fieldNoise, mat2(0.809, 0.588, -0.588, 0.809) * fq / 0.63 - vec2(0.0, fSway * 1.7) + 0.53).r * 0.38;
            float fu = smoothstep(0.26, 0.74, fn);
            float fEdge = 0.1 + fwidth(fu); // the sun's disc blurs a fleck's edge over a hand's width
            float fleck = smoothstep(1.0 - gs.r - fEdge, 1.0 - gs.r + fEdge, fu);
            float fIn = smoothstep(0.01, 0.06, gs.r) * smoothstep(0.99, 0.9, gs.r);
            float fSmall = clamp((0.3 - fwidth(fq.y / 0.63)) * 4.0, 0.0, 1.0); // the flecks bigger than a few pixels
            gs.r = mix(gs.r, fleck, fIn * fSmall * woodDetail);
          }`;
