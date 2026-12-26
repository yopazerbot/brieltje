import * as THREE from 'three';
import { wind } from './wind';
import { BARE_CUT, BARE_FRAGMENT_PARS, BARE_LOD, BARE_VERTEX, BARE_VERTEX_PARS, bareCrownTexture } from './bareCrown';
import { spruceShareGlsl } from './cardTrees';

/**
 * Leaves for the tree crowns, so they read as foliage instead of
 * smooth green balls. One small tile of clumps of leaves, worked out once when the game starts
 * (nothing to download, a third of a megabyte on the graphics chip): grey for how light each leaf
 * is, the gaps between the clumps dark as deep in a crown, and in its alpha how far into a clump a
 * point is.
 *
 * The material multiplies its colour by the grey, and where a crown turns away from the eye (its
 * outline) only the clumps' middles are drawn: the outline comes out ragged, clump by clump, whatever
 * the shape's few triangles. It is all opaque (cut, not blended), so nothing is drawn twice, and the
 * tile is laid on in metres, so a leaf is as big on a small tree as on a big one.
 *
 * A cut has a price: the graphics chip can no longer skip a crown's hidden pixels before working them
 * out. The leaves pay for it by taking the light as plain diffuse surfaces (leaves this rough hardly
 * gloss), which drops the gloss's sums and look-ups: in the thick of the woods the trees cost less
 * than the smooth balls did (DECISIONS.md, 2026-11-01).
 */

const SIZE = 256;
let tile: THREE.DataTexture | null = null;
/** The tile's average grey, to keep a crown about as light as without its leaves. */
let mean = 1;

/**
 * The leaf tile, made on first use: 256 px, seamless, about seven clumps of leaves across (a twig's
 * spray, what you make out of a crown from a few tens of metres), each of small leaves, lighter in its
 * middle and darker towards its edge, with deep shade between the clumps. The alpha follows the
 * clumps (with the leaves round their edges), so a cut outline is scalloped clump by clump even far
 * off, where the leaves themselves are a blur.
 */
export function leafTexture(): THREE.DataTexture {
  if (tile) return tile;
  let s = 9173;
  const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const grey = new Float32Array(SIZE * SIZE).fill(0.24);
  const depth = new Float32Array(SIZE * SIZE);
  const at = (x: number, y: number) => ((Math.round(y) % SIZE + SIZE) % SIZE) * SIZE + ((Math.round(x) % SIZE + SIZE) % SIZE);
  for (let c = 0; c < 80; c++) {
    const cx = rand() * SIZE;
    const cy = rand() * SIZE;
    const R = 13 + rand() * 9;
    // Each clump turned its own way to the light: some catch it, some don't.
    const lit = 0.62 + 0.38 * rand();
    // The clump's shaded body first (a later clump lies over an earlier one), then its leaves on it.
    for (let dy = -R; dy <= R; dy++) {
      for (let dx = -R; dx <= R; dx++) {
        const d = Math.hypot(dx, dy) / R;
        if (d >= 1) continue;
        const k = at(cx + dx, cy + dy);
        grey[k] = lit * (0.42 + 0.2 * (1 - d));
        depth[k] = Math.max(depth[k], Math.pow(1 - d, 0.6));
      }
    }
    for (let i = 0; i < 34; i++) {
      const a = rand() * Math.PI * 2;
      const d = Math.sqrt(rand()) * R * 0.95;
      const lx = cx + Math.cos(a) * d;
      const ly = cy + Math.sin(a) * d;
      const half = 3.5 + rand() * 2.5; // half its length, px
      const wide = half * (0.42 + rand() * 0.14);
      // Pointing outwards more or less, as leaves on a spray do.
      const turn = a + (rand() - 0.5) * 1.6;
      const ca = Math.cos(turn);
      const sa = Math.sin(turn);
      const shade = lit * (0.62 + 0.3 * (1 - d / R) + 0.18 * rand());
      const r = Math.ceil(half);
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          // Along the leaf (-1 at the stalk, 1 at the tip) and across it; it narrows to a point at both ends.
          const u = (dx * ca + dy * sa) / half;
          const v = (dy * ca - dx * sa) / wide;
          const edge = Math.pow(Math.max(0, 1 - u * u), 0.7);
          if (Math.abs(v) >= edge) continue;
          const inside = 1 - Math.abs(v) / edge;
          const k = at(lx + dx, ly + dy);
          // The leaf on top shows, a little darker towards its edge, so overlapping leaves keep their outlines.
          grey[k] = shade * (0.8 + 0.2 * Math.min(1, inside * 2.5));
          depth[k] = Math.max(depth[k], 0.25 * inside);
        }
      }
    }
  }
  const data = new Uint8Array(SIZE * SIZE * 4);
  let sum = 0;
  for (let k = 0; k < SIZE * SIZE; k++) {
    const g = Math.round(Math.min(1, grey[k]) * 255);
    sum += g / 255;
    data[k * 4] = data[k * 4 + 1] = data[k * 4 + 2] = g;
    data[k * 4 + 3] = Math.round(depth[k] * 255);
  }
  mean = sum / (SIZE * SIZE);
  tile = new THREE.DataTexture(data, SIZE, SIZE, THREE.RGBAFormat, THREE.UnsignedByteType);
  tile.wrapS = tile.wrapT = THREE.RepeatWrapping;
  tile.magFilter = THREE.LinearFilter;
  tile.minFilter = THREE.LinearMipmapLinearFilter;
  tile.generateMipmaps = true;
  tile.colorSpace = THREE.NoColorSpace;
  tile.needsUpdate = true;
  return tile;
}

/**
 * Light a standard material's fragment shader as leaves take it: as plain diffuse surfaces (leaves this
 * rough hardly gloss, a few percent), the sun, the sky and the surroundings' light all in full, without
 * the gloss's sums and look-ups. `through`: how much of the sun shines through a leaf lit from behind
 * (thin leaves glow yellow-green against the light; 0 for none). `wood`: a GLSL global, 1 where the pixel is a twig, which
 * lets nothing through and takes less of the sun.
 */
export function leafLight(fragmentShader: string, through: number | string = 0, wood = ''): string {
  return fragmentShader
    .replace(
      '#include <lights_physical_pars_fragment>',
      `#include <lights_physical_pars_fragment>
      void RE_Direct_Leaf(const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight) {
        float leafSun = dot(geometryNormal, directLight.direction);
        ${through !== 0
          ? `// Lit from behind, the light through the leaves: yellower, strongest looking towards the sun.
        float leafBack = max(0.0, -leafSun) * (0.35 + 0.65 * max(0.0, dot(-geometryViewDir, directLight.direction)));
        reflectedLight.directDiffuse += leafBack * ${typeof through === 'number' ? through.toFixed(3) : through}${wood && ` * (1.0 - ${wood})`} * directLight.color * BRDF_Lambert(material.diffuseContribution) * vec3(1.25, 1.3, 0.55);`
          : ''}
        ${wood && `// Twigs are round and stand in each other's shade: no side of a bare crown takes the sun as a ball does.
        leafSun = mix(leafSun, 0.1 + 0.3 * saturate(leafSun), ${wood});`}
        reflectedLight.directDiffuse += saturate(leafSun) * directLight.color * BRDF_Lambert(material.diffuseContribution);
      }
      void RE_IndirectSpecular_Leaf(const in vec3 radiance, const in vec3 irradiance, const in vec3 clearcoatRadiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight) {
        reflectedLight.indirectDiffuse += material.diffuseContribution * irradiance * RECIPROCAL_PI;
      }
      #undef RE_Direct
      #define RE_Direct RE_Direct_Leaf
      #undef RE_IndirectSpecular
      #define RE_IndirectSpecular RE_IndirectSpecular_Leaf`,
    )
    .replace(
      '#include <lights_fragment_maps>',
      `#if defined(USE_ENVMAP) && defined(ENVMAP_TYPE_CUBE_UV)
      iblIrradiance += getIBLIrradiance(geometryNormal);
      #endif`,
    );
}

/**
 * Give an instanced material the leaves: its colour times the leaf tile's grey, and a ragged outline.
 * The tile is laid on from three sides in the shape's own space (stretched with the copy, so it sways
 * with it), blended by which way the surface faces: no seams and no pinching anywhere on a ball, for
 * two more reads of the small tile. `metres`: how far one tile reaches; `ragged`: how much of the
 * outline is cut away; `through`: the sun through the leaves from behind (leafLight).
 *
 * On the tree crowns (tiles of 2 m and more) the gaps
 * between the clumps on the underside also open a little, so a crown seen from under it shows specks of
 * sky through its leaves instead of a dark, smooth ceiling.
 *
 * `falling`: the crown loses its leaves by the date (world/wind.ts `bare`, from world/season.ts leafYear), as the leaf
 * cards do on Medium and up (world/leafCards.ts), for the smooth crowns of Low and the phones, which have no branches
 * to show. By the end of November about half the trees have lost over half their leaves (a number from the tree's
 * place); in winter every crown but the evergreens is bare: limbs and twigs from a drawn picture, seen through the shell
 * (world/bareCrown.ts), the sky and the trunk showing between, and no leaf left. The
 * evergreens (holly, the odd conifer: one crown in sixteen) are as many as the spruces where the Medium and up trees
 * have them, in the Sparrenhof's wood (world/cardTrees.ts spruceShareGlsl), so that wood stays green and the broad-leaved
 * trees round the café and along the roads go bare.
 */
export function leafy(material: THREE.MeshStandardMaterial, metres: number, ragged = 0.7, through = 0.45, falling = false): void {
  const holes = metres >= 2;
  const map = { value: leafTexture() };
  const before = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    shader.uniforms.leafMap = map;
    if (falling) {
      shader.uniforms.leafBare = wind.bare;
      shader.uniforms.bareMap = { value: bareCrownTexture() };
    }
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vLeafAt;\nvarying vec3 vLeafFacing;${falling ? `\nuniform float leafBare;\nvarying float vLeafBare;\n${BARE_VERTEX_PARS}` : ''}`).replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      vLeafAt = position / ${metres.toFixed(3)};
      #ifdef USE_INSTANCING
      vLeafAt *= vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
      #endif
      vLeafFacing = normal;
      ${falling
        ? `${BARE_VERTEX}
      vLeafBare = 0.0;
      #ifdef USE_INSTANCING
      {
        // A number from the tree's place, by a hash without sin() (sin() this far from the origin differs between
        // graphics chips, and was coarse enough to keep too many crowns in leaf): as on the leaf cards, about half the
        // trees have lost over half their leaves by late November, all of them by early December.
        vec3 bP = fract(floor(instanceMatrix[3].xzx * 2.0) * 0.1031);
        bP += dot(bP, bP.yzx + 33.33);
        float bHash = fract((bP.x + bP.y) * bP.z);
        float bBase = smoothstep(0.4, 1.0, fract(bHash * 7.31));
        vLeafBare = leafBare <= 0.62 ? bBase * leafBare : mix(bBase * 0.62, 1.0, (leafBare - 0.62) / 0.38);
        #if defined(USE_COLOR) || defined(USE_INSTANCING_COLOR)
        float bLum = dot(vColor.rgb, vec3(0.3, 0.59, 0.11));
        if (bHash < max(0.06, ${spruceShareGlsl('instanceMatrix[3].xz')})) {
          // The evergreens keep their leaves all year, the dull olive green of a spruce, and never turn. The ball is drawn up
          // into a spruce's cone, in uneven tiers, as they stand on Medium and up (world/cardTrees.ts spruceCrown).
          vLeafBare = 0.0;
          vColor.rgb = vec3(0.047, 0.07, 0.033) * clamp(bLum / 0.14, 0.7, 1.3);
          float bUp = clamp((position.y + 0.77) / 1.58, 0.0, 1.0); // (from its foot to its top: world/vegetation.ts treeCrown)
          float bCone = 0.8 * pow(1.0 - bUp, 0.9) * (1.14 - 0.3 * fract(bUp * 4.3 + bHash * 40.0)) / max(length(position.xz), 0.28);
          transformed *= vec3(bCone, 1.0, bCone);
          transformed.y = bUp * 2.1 - 1.06;
          vLeafAt *= vec3(bCone, 1.3, bCone);
          vColor.rgb *= 0.72 + 0.4 * bUp; // darker low down, where the tiers above keep the light off
          vec3 bOut = normalize(vec3(position.x, 0.42 * length(position.xz) + 0.04, position.z) * 0.8 + normal * 0.2);
          vLeafFacing = bOut;
          #ifndef FLAT_SHADED
          bOut /= vec3(dot(instanceMatrix[0].xyz, instanceMatrix[0].xyz), dot(instanceMatrix[1].xyz, instanceMatrix[1].xyz), dot(instanceMatrix[2].xyz, instanceMatrix[2].xyz));
          vNormal = normalize(normalMatrix * (mat3(instanceMatrix) * bOut));
          #endif
        } else {
          // Bare: grey-brown twigs.
          vColor.rgb = mix(vColor.rgb, vec3(0.13, 0.11, 0.095) * clamp(bLum / 0.14, 0.8, 1.2), smoothstep(0.35, 0.9, vLeafBare));
        }
        #endif
      }
      #endif`
        : ''}`,
    );
    shader.fragmentShader = leafLight(shader.fragmentShader, through, falling ? 'leafWood' : '')
      .replace('#include <common>', `#include <common>\nuniform sampler2D leafMap;\nvarying vec3 vLeafAt;\nvarying vec3 vLeafFacing;${falling ? `\nvarying float vLeafBare;\nfloat leafWood = 0.0;\n${BARE_FRAGMENT_PARS}` : ''}`)
      .replace(
        '#include <map_fragment>',
        `${falling ? `float bareLod = ${BARE_LOD};
        if (vLeafBare > 0.995) {
          // Quite bare: the drawn limbs and twigs only.
          if (bareWood(bareLod) < ${BARE_CUT.toFixed(2)}) discard;
          leafWood = 1.0;
        } else {` : ''}
        vec3 leafSide = vLeafFacing * vLeafFacing;
        leafSide *= leafSide;
        leafSide /= leafSide.x + leafSide.y + leafSide.z;
        vec4 leafTexel = texture2D(leafMap, vLeafAt.zy) * leafSide.x + texture2D(leafMap, vLeafAt.xz) * leafSide.y + texture2D(leafMap, vLeafAt.xy) * leafSide.z;
        // Towards the outline (the surface turning away from the eye) only the clumps' middles stay.
        float leafEdge = 1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition)));
        float leafCut = smoothstep(0.42, 0.95, leafEdge) * ${ragged.toFixed(3)};
        ${holes
          ? `// Underneath (seen only from below): the gaps between the clumps let the sky through here and there.
        float leafThin = smoothstep(0.55, 0.85, (0.5 + 0.5 * sin(vLeafAt.x * 2.3 + vLeafAt.y * 0.7) * sin(vLeafAt.z * 1.9 - vLeafAt.y * 0.9)));
        leafCut = max(leafCut, 0.035 * leafThin * smoothstep(-0.45, -0.85, vLeafFacing.y));`
          : ''}
        ${falling
          ? `bool leafGone = leafTexel.a < leafCut;
        if (vLeafBare > 0.0) {
          // Falling: twig-sized bits (about 6 cm) of the leaves gone, first towards the outline and between the clumps,
          // and the limbs and twigs behind them to be seen.
          float bCell = fract(sin(dot(floor(vLeafAt * 50.0), vec3(12.9898, 78.233, 37.719))) * 43758.5453);
          float bKeep = bCell * 0.65 + leafTexel.a * 0.35 - leafEdge * 0.25;
          leafGone = leafGone || bKeep < vLeafBare * mix(0.72, 1.05, smoothstep(0.6, 1.0, vLeafBare));
          if (leafGone && bareWood(bareLod) < ${BARE_CUT.toFixed(2)}) discard;
        } else if (leafGone) discard;
        if (leafGone) {
          diffuseColor.rgb = vec3(0.13, 0.11, 0.095);
          leafWood = 1.0;
        } else diffuseColor.rgb *= leafTexel.r * ${(1 / mean).toFixed(3)};
        }`
          : `if (leafTexel.a < leafCut) discard;
        diffuseColor.rgb *= leafTexel.r * ${(1 / mean).toFixed(3)};`}`,
      );
  };
  const key = material.customProgramCacheKey.bind(material);
  material.customProgramCacheKey = () => `${key()}|leafy${metres}|${ragged}|${through}${falling ? '|falling3' : ''}`;
  material.needsUpdate = true;
}
