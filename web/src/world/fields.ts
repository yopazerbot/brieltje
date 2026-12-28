import * as THREE from 'three';
import type { Prism } from './houseData';
import { groundNoise } from './groundNoise';
import { wind } from './wind';
import { FOREST_BOUNCE, FOREST_COMMON, FOREST_FLOOR, forestUniforms } from './forestFloor';

/**
 * Rows in the fields, by the crop the farmers declared on
 * each this year (tools/crops.py, the Flemish agricultural parcels): maize harvested to stubble in
 * rows 75 cm apart, winter cereal coming up in fine green lines where the summer's wheat and barley
 * stood, fodder beet and chicory still in, broad leaves in rows 45 cm apart, leeks in blue-green rows
 * on their ridges, the nurseries' tagetes as a dense low cover with the last orange flowers, green
 * cover crops, and the tree and shrub nurseries round Lede in their rows, avenue trees 2 m apart and
 * hedge plants 60 cm, green, turning or brown. A field without a declaration gets ploughed land in
 * furrows, stubble or sown rows by its surface on the photo (tools/street.py) and its place.
 *
 * Drawn in the fields' shader (no extra geometry or textures): stripes across the field's long side,
 * with a slope in the shading so furrows and rows catch the light. Where the rows get narrower than
 * a couple of pixels they fade into their average colour, so far fields don't shimmer. What stays from further
 * off, from a roof or the air, is drawn at the scale of metres: the sprayer's tramlines in winter cereal and beet,
 * the combine's swaths on stubble, the plough's lands and dead furrows, patches of damper and drier soil, and each
 * field a shade of its own, so neighbouring fields of one crop don't merge into one patch. Along every
 * field's edge weeds and grass creep in, as the ground's shading says (world/groundShade.ts).
 *
 * It is the same for everyone and in every tile: it follows from the data and the field's place.
 *
 * And from the date (world/season.ts leafYear, through world/wind.ts): the above is the end of October and November;
 * through the year each crop goes round as it does here, each field on a day of its own. Maize stands green in summer,
 * dries to straw-yellow in September, is cut to stubble by late October and ploughed over the winter; winter cereal
 * comes up in fine lines in the autumn, fills its rows in spring, turns gold in July and lies as straw stubble until
 * it is drilled again; beet and chicory grow from May until they are lifted, from October to December; the ploughed
 * fields with nothing declared carry a root crop in summer; leeks are lifted by mid-April and planted again in summer;
 * tagetes flowers in late summer and is ploughed in by Christmas; the nurseries' young trees are in leaf from May,
 * turn in the autumn and are bare in winter (the beech hedge plants keep their brown leaves); the cover crops and the
 * rough grass are frost-browned in the depth of winter. Five more numbers a pixel to pick the state, no geometry.
 * With the rows off (phones) the fields still take each crop's colour of the day, without the rows.
 */

const FIELDS = new Set(['field_soil', 'field_dark', 'field_crop', 'forest']);
/** The kinds of row, as the shader numbers them. */
const NONE = 0;
const PLOUGHED = 1;
const STUBBLE = 2;
const SOWN = 3;
const NURSERY = 4;
const BEET = 5;
const LEEK = 6;
const TAGETES = 7;
const COVER = 8;
/** The woods' floor: no rows, fallen leaves. */
const FOREST = 9;

/**
 * Each declared crop's kind of row, and where it has them its own number (a nursery's row spacing,
 * 0 for 55 cm to 1 for 2 m; a cover crop's roughness) and the colour of its leaves (0 evergreen dark,
 * 0.35 green, 0.6 turning yellow, 1 the brown that beech hedge plants keep all winter).
 */
const CROPS: Record<string, [number, number?, number?]> = {
  maize: [STUBBLE],
  cereal: [SOWN],
  beet: [BEET],
  leek: [LEEK],
  tagetes: [TAGETES],
  cover: [COVER, 0.2],
  fauna: [COVER, 0.85],
  avenue: [NURSERY, 0.85, 0.55],
  fruit: [NURSERY, 0.6, 0.62],
  shrubs: [NURSERY, 0.3, 0.08],
  roses: [NURSERY, 0.17, 0.3],
  hedgeplants: [NURSERY, 0.05, 0.85],
};

/** The declared nurseries' crops, in the order of their reach (`nurseryReach`): by their row spacing, narrowest first. */
export const NURSERY_CROPS = ['hedgeplants', 'roses', 'shrubs', 'fruit', 'avenue'];

/**
 * Metres from the eye within which a declared nursery's young trees and shrubs stand as models (world/nursery.ts), one
 * per crop in the order of NURSERY_CROPS: there the flat rows give way to the soil of the row they stand in, growing
 * back as the plants shrink away. 0 (Low, phones): the flat rows everywhere.
 */
export const nurseryReach = { value: [0, 0, 0, 0, 0] };

/** A declared nursery's rows as the shader draws them: the rows' direction and spacing (m), the middle of row n at (n + 0.5) * spacing across. */
export interface NurseryRows {
  crop: string;
  /** Along the rows (a unit vector on the plan, x and z) */
  dir: [number, number];
  /** Across the rows: (-dir z, dir x) */
  perp: [number, number];
  spacing: number;
  /** The field's own number (0 to 99, the same for all its pieces) */
  own: number;
}

/** The numbers the shader gets per vertex: direction x and z, kind and leaf colour, a number of its own (all -127 to 127). */
function rowCode(p: Prism): [number, number, number, number] {
  const ring = p.p[0];
  let best = 0;
  let dx = 1;
  let dz = 0;
  let cx = 0;
  let cz = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x0, z0] = ring[i];
    const [x1, z1] = ring[(i + 1) % ring.length];
    const len = Math.hypot(x1 - x0, z1 - z0);
    cx += x0 / ring.length;
    cz += z0 / ring.length;
    if (len > best) [best, dx, dz] = [len, (x1 - x0) / len, (z1 - z0) / len];
  }
  // A number from the field's middle (rounded to 10 m, so tiny shifts in the data don't change it). Where the data
  // has them, the whole field's direction and number (tools/street.py), so its pieces in other tiles draw the same rows.
  let h = Math.abs(Math.sin(Math.round(cx / 10) * 12.9898 + Math.round(cz / 10) * 78.233) * 43758.5453) % 1;
  if (p.r) {
    const a = (p.r[0] * Math.PI) / 180;
    [dx, dz] = [Math.cos(a), Math.sin(a)];
    h = p.r[1] / 100;
  }
  let own = Math.abs(Math.sin(h * 91.7) * 1000) % 1;
  let hue = Math.abs(Math.sin(h * 37.3) * 1000) % 1;
  let kind = NONE;
  const crop = p.c ? CROPS[p.c] : undefined;
  if (p.m === 'forest') kind = FOREST;
  else if (crop) {
    kind = crop[0];
    own = crop[1] ?? own;
    // Leaves of the declared nursery's kind, a little different from field to field.
    if (crop[2] !== undefined) hue = Math.min(1, Math.max(0, crop[2] + (hue - 0.5) * 0.2));
  } else if (p.m === 'field_crop') {
    // Half green on the photo and no crop declared: a paddock, a big garden gone rough, a plot beside the houses. Rough
    // grass going to seed in clumps, now and then a winter cereal. Never a nursery: those are declared (above), and
    // their rows of leaves, drawn flat, lay bright stripes across gardens and up to the houses' walls.
    kind = h < 0.78 ? COVER : SOWN;
    if (kind === COVER) own = 0.9 + 0.1 * own; // the shader's rough grass (over 0.88)
  } else kind = h < 0.45 ? PLOUGHED : h < 0.75 ? STUBBLE : SOWN;
  return [Math.round(dx * 127), Math.round(dz * 127), kind * 8 + Math.round(hue * 7), Math.round(own * 127)];
}

/**
 * Give a field's geometry its rows: their direction (along the field's longest side), the kind and a
 * leaf colour, and a number of its own (row spacing or colour within a kind), on every vertex. Every
 * block with the fields' material gets it (the woods' floor with no rows), so their meshes merge.
 */
export function fieldRows(g: THREE.BufferGeometry, p: Prism): void {
  if (!FIELDS.has(p.m)) return;
  const n = g.attributes.position.count;
  const a = new Int8Array(n * 4);
  const v = rowCode(p);
  for (let i = 0; i < n * 4; i += 4) a.set(v, i);
  g.setAttribute('row', new THREE.BufferAttribute(a, 4, true));
}

/**
 * A declared nursery's rows, worked out from the same numbers the shader reads (rounded as it gets them), so the young
 * trees stand exactly in the rows it draws. Null for any other block.
 */
export function nurseryRows(p: Prism): NurseryRows | null {
  if (!FIELDS.has(p.m) || !p.c || !NURSERY_CROPS.includes(p.c) || p.m === 'forest') return null;
  const [cx, cz, code, own] = rowCode(p);
  if (Math.floor(code / 8) !== NURSERY) return null;
  // As the shader: normalize(row.xy + vec2(1e-4, 0)), its spacing mix(0.55, 2.0, row.w).
  const x = cx / 127 + 1e-4;
  const z = cz / 127;
  const len = Math.hypot(x, z);
  const dir: [number, number] = [x / len, z / len];
  const w = own / 127;
  return { crop: p.c, dir, perp: [-dir[1], dir[0]], spacing: Math.fround(0.55 + (2.0 - 0.55) * w), own: p.r ? p.r[1] : Math.round(w * 99) };
}

/** A field as the shader draws it on the day of world/wind.ts: what the ground and the plants near you are made from (world/fieldGround.ts). */
export interface FieldToday {
  /** The kind the shader numbers: 1 ploughed, 2 maize stubble, 3 winter cereal, 4 nursery, 5 beet, 6 leek, 7 tagetes, 8 cover, 10 maize, 11 straw stubble */
  kind: number;
  grow: number;
  ripe: number;
  /** Bare soil: 0 in ridges, 1 flattened */
  worked: number;
  /** The field's own number (0 to 1) */
  lane: number;
  dir: [number, number];
  perp: [number, number];
  /** m between its rows; the middle of row n at (n + 0.5) * spacing across */
  spacing: number;
  /** The four numbers on each corner (`row`) */
  code: [number, number, number, number];
}

/** The same sums as fieldState and the start of the rows' shader below, with the shader's own precision. Null: no field. */
export function fieldToday(p: Prism): FieldToday | null {
  if (!FIELDS.has(p.m) || p.m === 'forest') return null;
  const code = rowCode(p), [cx, cz, crop, own] = code;
  const f = Math.fround, fract = (v: number) => f(v - Math.floor(v));
  const a = fract(f(own * f(0.1031))), b = fract(f(crop * f(0.1031))), far = f(33.33);
  const d = f(f(f(a * f(b + far)) + f(b * f(a + far))) + f(a * f(a + far)));
  const lane = fract(f(f(f(a + d) + f(b + d)) * f(a + d)));
  const [A, B, C] = [wind.yearA.value, wind.yearB.value, wind.yearC.value];
  let kind = Math.floor(crop / 8), grow = 1, ripe = 0, worked = 0;
  if (kind === STUBBLE) {
    if (lane < B.z) kind = lane < A.w ? PLOUGHED : STUBBLE;
    else [kind, grow, ripe] = [10, B.x, B.y];
  } else if (kind === SOWN) {
    if (lane < A.z) kind = 11;
    else [grow, ripe] = [A.x, A.y];
  } else if (kind === BEET) {
    if (lane < C.x) [kind, worked] = [PLOUGHED, lane < A.w ? 0 : 1];
    else grow = B.w;
  } else if (kind === PLOUGHED) {
    if (lane >= B.z) [kind, grow] = [BEET, B.w];
  } else if (kind === LEEK) {
    if (lane >= C.y) [kind, worked] = [PLOUGHED, 1];
  } else if (kind === TAGETES) {
    if (lane >= C.z) kind = PLOUGHED;
  }
  const x = cx / 127 + 1e-4, z = cz / 127, len = Math.hypot(x, z);
  const dir: [number, number] = [x / len, z / len];
  const spacing = kind === 10 || kind === STUBBLE || kind === LEEK ? 0.75 : kind === 11 || kind === SOWN ? 0.14 : kind === PLOUGHED ? 0.34
    : kind === NURSERY ? 0.55 + 1.45 * (own / 127) : kind === BEET ? 0.48 : kind === TAGETES ? 0.25 : 0.125;
  return { kind, grow, ripe, worked, lane, dir, perp: [-dir[1], dir[0]], spacing, code };
}

/**
 * The ground near you stands up in ridges and clods (world/fieldGround.ts). Its corners carry `fieldLift`: how high the
 * ridges and large clods stand, how high the small clods, and how the clods slope there (along x and z), for their light.
 * `reach` x, y: from and to how many m from the eye it sinks back into the level field; z, w: the small clods. The clods'
 * light fades over a longer way (from 0.3 x), or their shade ended in a ring round you. `up` 0 under snow. The field
 * itself has no `fieldLift`, which a chip reads as 0. `leeks`: m from the eye within which leeks stand as plants
 * (world/fieldPlants.ts), 0 for nowhere: the flat row gives way to the ridge's earth.
 */
export const fieldRelief = { reach: { value: new THREE.Vector4(1, 2, 1, 2) }, up: { value: 1 }, leeks: { value: 0 } };

/**
 * What stands on a field today (vertex shader, the same on every corner of a field, so worked out once a corner rather
 * than once a pixel): from the field's crop (its row code) and the date (world/season.ts leafYear, through
 * world/wind.ts), `vFieldState` = (kind, grow, ripe, worked) and `vFieldLane`, the field's own number. A share of the
 * fields done (harvested, ploughed) is the fields whose own number lies below it, so each field changes on a day of
 * its own; the number by a hash without sin(), so every graphics chip agrees on which fields those are. kind as the
 * shader numbers them, and 10 maize standing, 11 cereal stubble; grow how far the crop has grown, ripe how far it has
 * ripened; worked, for bare soil, 0 ploughed in ridges to 1 flattened (lifted, harrowed).
 */
export const FIELD_STATE_GLSL = /* glsl */ `
  uniform vec4 fieldYearA;
  uniform vec4 fieldYearB;
  uniform vec4 fieldYearC;
  flat varying vec4 vFieldState;
  flat varying float vFieldLane;
  void fieldState(vec4 row) {
    float code = floor(row.z * 127.0 + 0.5);
    float kind = floor(code / 8.0);
    vec3 p = fract(vec3(floor(row.w * 127.0 + 0.5), code, floor(row.w * 127.0 + 0.5)) * 0.1031);
    p += dot(p, p.yzx + 33.33);
    float lane = fract((p.x + p.y) * p.z);
    float grow = 1.0;
    float ripe = 0.0;
    float worked = 0.0;
    if (kind > 1.5 && kind < 2.5) {
      // Maize: standing in summer, stubble after the harvest, ploughed over the winter.
      if (lane < fieldYearB.z) kind = lane < fieldYearA.w ? 1.0 : 2.0;
      else { kind = 10.0; grow = fieldYearB.x; ripe = fieldYearB.y; }
    } else if (kind > 2.5 && kind < 3.5) {
      // Winter cereal: growing, ripening, cut to stubble in summer, drilled again in the autumn.
      if (lane < fieldYearA.z) kind = 11.0;
      else { grow = fieldYearA.x; ripe = fieldYearA.y; }
    } else if (kind > 4.5 && kind < 5.5) {
      // Beet and chicory: growing from the spring, lifted in the autumn and early winter, then bare or ploughed.
      if (lane < fieldYearC.x) { kind = 1.0; worked = lane < fieldYearA.w ? 0.0 : 1.0; }
      else grow = fieldYearB.w;
    } else if (kind > 0.5 && kind < 1.5) {
      // Ploughed with nothing declared: a root crop (potatoes) on it in the summer, lifted when the maize is cut.
      if (lane >= fieldYearB.z) { kind = 5.0; grow = fieldYearB.w; }
    } else if (kind > 5.5 && kind < 6.5) {
      if (lane >= fieldYearC.y) { kind = 1.0; worked = 1.0; } // the leeks lifted: bare until they go in again
    } else if (kind > 6.5 && kind < 7.5) {
      if (lane >= fieldYearC.z) kind = 1.0; // the tagetes ploughed in after the frosts, sown again in June
    }
    vFieldState = vec4(kind, grow, ripe, worked);
    vFieldLane = lane;
  }`;

/** Rows on (1) or off (0) at once, for the graphics settings. */
export const rowDetail = { value: 1 };

/** Draw the rows with the fields' material (chained after what it already has: the ground's shading). Once: again, nothing changes. */
export function patchFields(material: THREE.MeshStandardMaterial): void {
  if (material.userData.rows) return;
  material.userData.rows = true;
  Object.assign(material, { defaultAttributeValues: { fieldLift: [0, 0, 0, 0] } }); // where a corner carries none, whatever the chip had there before
  const noise = { value: groundNoise() }; // the woods' floor (world/groundNoise.ts)
  const before = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    shader.uniforms.rowDetail = rowDetail;
    shader.uniforms.fieldNoise = noise;
    Object.assign(shader.uniforms, forestUniforms);
    shader.uniforms.windTime = wind.time;
    shader.uniforms.nurseryReach = nurseryReach;
    shader.uniforms.fieldReach = fieldRelief.reach;
    shader.uniforms.fieldUp = fieldRelief.up;
    shader.uniforms.leeksReach = fieldRelief.leeks;
    Object.assign(shader.uniforms, { fieldYearA: wind.yearA, fieldYearB: wind.yearB, fieldYearC: wind.yearC, fieldYearD: wind.yearD, fieldYearE: wind.yearE });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nattribute vec4 row;\nattribute vec4 fieldLift;\nuniform vec4 fieldReach;\nuniform float fieldUp;\nvarying vec4 vRow;\nvarying vec2 vFieldXZ;\nvarying float vFieldY;\n${FIELD_STATE_GLSL}`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        if (fieldLift.x > 0.0) objectNormal = normalize(objectNormal - vec3(fieldLift.z, 0.0, fieldLift.w) * fieldUp * (1.0 - smoothstep(fieldReach.x * 0.3, fieldReach.y, distance(cameraPosition.xz, (modelMatrix * vec4(position, 1.0)).xz))));`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvRow = row;\nvFieldXZ = (modelMatrix * vec4(transformed, 1.0)).xz;
        if (fieldLift.x > 0.0) {
          float fieldAway = distance(cameraPosition.xz, vFieldXZ);
          transformed.y += mix(-0.04, fieldLift.x + fieldLift.y * (1.0 - smoothstep(fieldReach.z, fieldReach.w, fieldAway)), fieldUp * (1.0 - smoothstep(fieldReach.x, fieldReach.y, fieldAway)));
        }\nvFieldY = (modelMatrix * vec4(transformed, 1.0)).y;\nfieldState(row);`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform float rowDetail;\nuniform vec4 fieldReach;\nuniform float leeksReach;\nuniform float nurseryReach[5];\nuniform vec4 fieldYearA;\nuniform vec4 fieldYearB;\nuniform vec4 fieldYearC;\nuniform vec4 fieldYearD;\nuniform vec4 fieldYearE;\nflat varying vec4 vFieldState;\nflat varying float vFieldLane;\nuniform sampler2D fieldNoise;\nvarying vec4 vRow;\nvarying vec2 vFieldXZ;\nvarying float vFieldY;\n${FOREST_COMMON}`)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float fieldSlope = 0.0;
        vec3 fieldAcross = vec3(0.0);
        vec3 fieldTilt = vec3(0.0); // the fallen leaves' own tilt, near by (view space)
        float fieldUnder = 0.0; // how much of the sun the crowns hold back here (the woods' floor), for their light's bounce
        float fieldPlant = 0.0; // how much of it plants cover: matte, and the soil's clods don't show through
        float fieldCode = floor(vRow.z * 127.0 + 0.5);
        float fieldKind = floor(fieldCode / 8.0);
        float fieldHue = mod(fieldCode, 8.0) / 7.0;
        // The soil's picture is 3 m wide, and from the air it lay over a field as a grid: further off it gives way to its
        // own middle colour, its relief to the level field (below).
        float fieldFar = fieldKind > 0.5 && fieldKind < 8.5 && rowDetail > 0.5 ? 0.9 * smoothstep(20.0, 80.0, length(vViewPosition)) : 0.0;
        #ifdef USE_MAP
        if (fieldFar > 0.0) diffuseColor.rgb *= mix(vec3(1.0), textureLod(map, vMapUv, 12.0).rgb / max(sampledDiffuseColor.rgb, vec3(0.004)), fieldFar);
        #endif
        // The texture without the field's tint, to colour soil and plants from.
        vec3 texel = diffuseColor.rgb / max(vColor.rgb, vec3(0.05));
        float texelLum = dot(texel, vec3(0.3, 0.55, 0.15));
        if (fieldKind > 8.5) {
          ${FOREST_FLOOR}
        } else if (fieldKind > 0.5 && rowDetail < 0.5) {
          // Rows off (phones): each crop's colour of the day over the soil, one mix, nothing else.
          vec3 soil = vColor.g > vColor.r ? texel * vec3(0.42, 0.32, 0.21) : diffuseColor.rgb;
          float kind = vFieldState.x;
          float grow = vFieldState.y;
          float ripe = vFieldState.z;
          vec3 crop = soil;
          float cover = 0.0;
          if (kind < 1.5) {
            cover = 0.0;
          } else if (kind < 2.5) {
            crop = texel * vec3(1.05, 0.92, 0.66);
            cover = 0.45;
          } else if (kind < 3.5) {
            crop = mix(mix(vec3(0.07, 0.12, 0.03), vec3(0.075, 0.14, 0.035), grow), vec3(0.34, 0.26, 0.1), ripe);
            cover = grow;
          } else if (kind < 4.5) {
            float hue = fieldHue > 0.3 ? mix(0.3, fieldHue, fieldYearD.x) : fieldHue;
            crop = hue < 0.35 ? mix(vec3(0.05, 0.1, 0.045), vec3(0.13, 0.19, 0.07), hue / 0.35) : mix(vec3(0.13, 0.19, 0.07), vec3(0.24, 0.135, 0.068), (hue - 0.35) / 0.65);
            if (vRow.w > 0.45) crop = mix(crop, vec3(0.11, 0.09, 0.07), 0.8 * min(1.0, fieldYearD.y / 0.62));
            cover = 0.5;
          } else if (kind < 5.5) {
            crop = mix(vec3(0.045, 0.1, 0.03), vec3(0.1, 0.17, 0.05), fieldHue);
            cover = 0.72 * grow;
          } else if (kind < 6.5) {
            crop = vec3(0.07, 0.1, 0.075);
            cover = 0.4;
          } else if (kind < 7.5) {
            crop = mix(mix(vec3(0.05, 0.09, 0.03), vec3(0.17, 0.1, 0.045), 0.08 * fieldYearE.x), vec3(0.5, 0.18, 0.02), 0.17 * fieldYearC.w);
            cover = 1.0;
          } else if (kind < 8.5) {
            crop = mix(vRow.w > 0.88 ? vec3(0.11, 0.115, 0.05) : vec3(0.08, 0.14, 0.04), vec3(0.12, 0.105, 0.055), fieldYearD.z * (vRow.w > 0.88 ? 0.35 : 0.5));
            cover = 0.92 + 0.08 * vRow.w;
          } else if (kind < 10.5) {
            crop = mix(vec3(0.05, 0.11, 0.03), vec3(0.24, 0.19, 0.08), ripe);
            cover = 0.9 * grow;
          } else {
            crop = texel * vec3(1.3, 1.15, 0.75);
            cover = 0.8;
          }
          diffuseColor.rgb = mix(soil, crop, cover);
          fieldPlant = cover;
        } else if (fieldKind > 0.5) {
          vec2 dir = normalize(vRow.xy + vec2(1e-4, 0.0));
          vec2 perp = vec2(-dir.y, dir.x);
          float across = dot(vFieldXZ, perp);
          float along = dot(vFieldXZ, dir);
          float own = vRow.w;
          // Soil fields keep their own soil; on crop fields (tinted green) it is a middling brown.
          vec3 soil = vColor.g > vColor.r ? texel * vec3(0.42, 0.32, 0.21) : diffuseColor.rgb;
          // What stands on the field today, by its crop and the date (fieldState in the vertex shader, the same for the
          // whole field).
          float fieldLane = vFieldLane;
          float kind = vFieldState.x;
          float grow = vFieldState.y;
          float ripe = vFieldState.z;
          float worked = vFieldState.w;
          float spacing = kind > 9.5 ? (kind < 10.5 ? 0.75 : 0.14) : kind < 1.5 ? 0.34 : kind < 2.5 ? 0.75 : kind < 3.5 ? 0.14 : kind < 4.5 ? mix(0.55, 2.0, own)
            : kind < 5.5 ? 0.48 : kind < 6.5 ? 0.75 : kind < 7.5 ? 0.25 : 0.125;
          float s = across / spacing;
          float f = fract(s);
          // Rows narrower than about three pixels fade into their average (px: rows per pixel).
          float px = fwidth(s);
          float fade = clamp((0.38 - px) * 4.5, 0.0, 1.0);
          float tri = abs(f - 0.5) * 2.0; // 0 on a row's middle, 1 between rows
          float side = f < 0.5 ? -1.0 : 1.0;
          if (kind < 1.5) {
            // Ploughed: ridges and furrows, a little uneven along their length (flattened once lifted or harrowed).
            float ridge = 1.0 - tri;
            float lumps = 0.5 + 0.5 * sin(along * 3.1 + across * 0.7) * sin(along * 1.7 - own * 9.0);
            diffuseColor.rgb = soil * mix(1.0, mix(mix(0.72, 0.93, worked), mix(1.12, 1.03, worked), ridge) * mix(0.92, 1.05, lumps), fade);
            // Rounded by the weather, not cut: level on the ridge and in the furrow. As a saw's teeth one whole side of every row
            // turned its back to a low sun, and the field lay striped in black.
            fieldSlope = side * 0.42 * smoothstep(0.0, 0.3, tri) * smoothstep(1.0, 0.7, tri) * (1.0 - 0.75 * worked) * fade;
          } else if (kind < 2.5) {
            // Maize stubble: a row of cut stalks every 75 cm, straw between.
            vec3 straw = texel * vec3(1.05, 0.92, 0.66);
            float stalks = along / 0.17;
            float stalk = smoothstep(0.12, 0.04, tri) * step(fract(stalks), 0.35) * clamp((0.3 - fwidth(stalks)) * 5.0, 0.0, 1.0);
            float litter = 0.35 + 0.25 * sin(along * 5.3 + across * 2.1);
            vec3 c = mix(soil, straw, litter);
            c = mix(c, straw * 0.8, stalk);
            diffuseColor.rgb = mix(mix(soil, straw, 0.45), c, fade);
            fieldSlope = side * 0.25 * smoothstep(0.5, 0.1, tri) * fade;
          } else if (kind < 3.5) {
            // Winter wheat: fine green lines over the soil in late autumn (grow 0.2), the rows filling and closing in
            // spring, a little lusher, then gold before the harvest.
            vec3 shoot = mix(mix(vec3(0.07, 0.12, 0.03), vec3(0.075, 0.14, 0.035), grow), vec3(0.34, 0.26, 0.1), ripe);
            float wide = max(0.0, grow - 0.2) * 0.75;
            float line = smoothstep(0.4 + wide, 0.15 + wide, tri);
            diffuseColor.rgb = mix(mix(soil, shoot, grow), mix(soil, shoot, line * min(0.95, grow * 3.0)), fade);
            fieldPlant = grow;
          } else if (kind > 10.5) {
            // Cereal stubble: pale straw over the soil in the drill rows, the chopped straw lying between.
            vec3 straw = texel * vec3(1.3, 1.15, 0.75);
            float litter = 0.8 + 0.2 * sin(along * 4.1 + across * 2.9) * sin(along * 1.3 - across * 0.4);
            vec3 c = mix(straw * litter, straw * 0.78, smoothstep(0.35, 0.1, tri));
            diffuseColor.rgb = mix(mix(soil, straw, 0.8), mix(soil, c, 0.88), fade);
            fieldPlant = 0.6;
          } else if (kind > 9.5) {
            // Maize: rows 75 cm apart, the young plants widening until the rows close in July, drying to straw-yellow
            // in September before the harvest.
            vec3 leaf = mix(vec3(0.05, 0.11, 0.03), vec3(0.24, 0.19, 0.08), ripe);
            float clumps = 0.65 + 0.35 * sin(along * 9.0 + own * 9.0) * sin(along * 3.7 + across);
            float band = smoothstep(0.1 + 2.1 * grow, 0.02 + 0.6 * grow, tri) * (0.8 + 0.2 * clumps); // closed over the soil when grown
            vec3 c = mix(soil, leaf * mix(0.7, 1.2, clumps * (1.0 - tri)), band);
            diffuseColor.rgb = mix(mix(soil, leaf, 0.9 * grow), c, fade);
            fieldSlope = side * 0.6 * band * smoothstep(0.0, 0.35, tri) * fade;
            fieldPlant = mix(0.9 * grow, band, fade);
          } else if (kind < 4.5) {
            // A nursery: rows of young trees or shrubs, bare soil between. Their leaves by the kind (fieldHue),
            // every row a little different by its number.
            float row = floor(s);
            float leafHue = clamp(fieldHue + (fract(sin(row * 12.9898 + own * 7.0) * 43758.5453) - 0.5) * 0.18, 0.0, 1.0);
            // Green in summer, the turning and brown kinds too; turning from late September as the trees (wind.autumn).
            if (leafHue > 0.3) leafHue = mix(0.3, leafHue, fieldYearD.x);
            vec3 leaf = leafHue < 0.35 ? mix(vec3(0.05, 0.1, 0.045), vec3(0.13, 0.19, 0.07), leafHue / 0.35)
              : leafHue < 0.6 ? mix(vec3(0.13, 0.19, 0.07), vec3(0.3, 0.26, 0.06), (leafHue - 0.35) / 0.25)
              : mix(vec3(0.3, 0.26, 0.06), vec3(0.24, 0.135, 0.068), (leafHue - 0.6) / 0.4);
            // Avenue and fruit trees (the widest rows) are bare by late November: a haze of grey-brown twigs and pale
            // canes over the row, the odd yellow leaf; in leaf again in May (the leaves fallen: wind.bare).
            if (own > 0.45) leaf = mix(leaf, mix(vec3(0.11, 0.09, 0.07), leaf, 0.2) * (0.85 + 0.3 * leafHue), min(1.0, fieldYearD.y / 0.62));
            float band = smoothstep(0.62, 0.42, tri);
            float gaps = 0.75 + 0.25 * sin(along * 2.6 / spacing + own * 20.0);
            // Near by the young trees and shrubs stand in these rows as models (world/nursery.ts): the flat leaves give
            // way to the darker, hoed soil of the row they stand in, as the models grow in from the edge of their reach.
            float standAt = own < 0.11 ? nurseryReach[0] : own < 0.23 ? nurseryReach[1] : own < 0.45 ? nurseryReach[2] : own < 0.72 ? nurseryReach[3] : nurseryReach[4];
            float standing = standAt > 0.0 ? smoothstep(standAt, standAt * 0.72, distance(cameraPosition, vec3(vFieldXZ.x, vFieldY, vFieldXZ.y))) : 0.0;
            leaf = mix(leaf, soil * 0.78, standing);
            diffuseColor.rgb = mix(mix(soil, leaf, 0.5), mix(soil, leaf * mix(gaps, 1.0, standing), band), fade);
            fieldSlope = side * 0.9 * smoothstep(0.62, 0.3, tri) * smoothstep(0.0, 0.3, tri) * fade;
            fieldPlant = mix(mix(0.5, band, fade), 0.45 * band, standing); // under the plants: their fallen leaves, matte
          } else if (kind < 5.5) {
            // Beet (and chicory): broad leaves in rows 48 cm apart, nearly closing over the soil once grown (July).
            vec3 leaf = mix(vec3(0.045, 0.1, 0.03), vec3(0.1, 0.17, 0.05), fieldHue);
            float clumps = 0.65 + 0.35 * sin(along * 12.0 + own * 9.0) * sin(along * 4.7 + across);
            float band = smoothstep(0.15 + 0.77 * grow, 0.05 + 0.5 * grow, tri) * (0.8 + 0.2 * clumps);
            vec3 c = mix(soil, leaf * mix(0.75, 1.25, clumps * (1.0 - tri)), band);
            diffuseColor.rgb = mix(mix(soil, leaf, 0.72 * grow), c, fade);
            fieldSlope = side * 0.55 * band * smoothstep(0.0, 0.35, tri) * fade;
            fieldPlant = mix(0.72 * grow, band, fade);
          } else if (kind < 6.5) {
            // Leeks: earthed-up ridges 75 cm apart, a narrow blue-green row of leaves along their tops.
            vec3 leek = vec3(0.07, 0.1, 0.075) * (0.8 + 0.2 * texelLum / 0.13);
            float band = smoothstep(0.5, 0.22, tri) * (0.8 + 0.2 * sin(along * 31.0 + own * 5.0));
            // Near by they stand here as plants: under them the ridge's own earth, a little darker in their shade.
            float standing = leeksReach > 0.0 ? smoothstep(leeksReach, leeksReach * 0.7, distance(cameraPosition, vec3(vFieldXZ.x, vFieldY, vFieldXZ.y))) : 0.0;
            vec3 c = mix(soil * mix(0.8, 1.05, 1.0 - tri), mix(leek, soil * 0.7, standing), band);
            diffuseColor.rgb = mix(mix(soil, leek, 0.4), c, fade);
            fieldSlope = side * 0.25 * smoothstep(0.0, 0.3, tri) * smoothstep(1.0, 0.7, tri) * fade;
            fieldPlant = mix(0.55, max(band, 0.4), fade) * (1.0 - 0.7 * standing);
          } else if (kind < 7.5) {
            // Tagetes: a dense low cover, dark green, in drill rows 25 cm apart, with orange and yellow flowers (a few
            // in every 9 cm square at the end of October, more in late summer: fieldYearC.w) and, from September, some
            // plants going brown (fieldYearE.x). Far off only their share remains.
            vec3 leaf = vec3(0.05, 0.09, 0.03) * (0.7 + 0.3 * texelLum / 0.13);
            vec2 cell = vec2(along, across) / 0.09;
            float near = clamp((0.4 - max(fwidth(cell.x), fwidth(cell.y))) * 4.0, 0.0, 1.0);
            vec3 p3 = fract(floor(cell).xyx * 0.1031);
            p3 += dot(p3, p3.yzx + 33.33);
            float pick = fract((p3.x + p3.y) * p3.z);
            float dot9 = step(1.0 - 0.6 * fieldYearC.w, pick) * smoothstep(0.34, 0.26, length(fract(cell) - 0.5));
            float bloom = mix(0.2 * fieldYearC.w, dot9, near);
            float dead = mix(0.13, smoothstep(0.08, 0.065, texelLum), near) * fieldYearE.x;
            vec3 c = mix(leaf * mix(0.85, 1.1, 1.0 - tri), vec3(0.17, 0.1, 0.045), dead * 0.6);
            vec3 flower = mix(vec3(0.5, 0.15, 0.02), vec3(0.55, 0.32, 0.03), step(0.88, pick));
            diffuseColor.rgb = mix(c, flower, bloom * 0.85);
            fieldPlant = 1.0;
          } else {
            // A cover crop sown in rows 12.5 cm apart (oats, mustard): dense and green. A game cover (own high)
            // is rougher: taller patches going to seed, brown among the green, in clumps of a few metres. Two reads
            // of the noise tile, turned against each other, not a product of waves: that laid the clumps on a
            // lattice, a field of diamonds from the air.
            vec3 leaf = vec3(0.08, 0.14, 0.04) * (0.7 + 0.3 * texelLum / 0.13);
            float seedAt = texture2D(fieldNoise, vec2(along, across) / 9.3 + own * 5.0).r * 0.6
              + texture2D(fieldNoise, mat2(0.809, 0.588, -0.588, 0.809) * vFieldXZ / 23.0 + 0.4).r * 0.4;
            float seedy = smoothstep(0.45, 0.65, 0.5 + (seedAt - 0.5) * 1.6 + (texelLum - 0.13) * 2.0);
            if (fieldFar > 0.0) {
              // From the air those reads came back every 9 and 23 m, brown spots in rows from hedge to hedge: further off the
              // clumps run together into soft stretches of some tens of metres, by two slow reads each turned its own way.
              float slow = texture2D(fieldNoise, mat2(0.4848, 0.8746, -0.8746, 0.4848) * vFieldXZ / 83.0 + own * 3.7).r * 0.55
                + texture2D(fieldNoise, mat2(0.9563, 0.2924, -0.2924, 0.9563) * vFieldXZ / 197.0 + 0.61).r * 0.45;
              seedAt = mix(seedAt, slow, fieldFar);
              seedy = mix(seedy, 0.8 * smoothstep(0.25, 0.85, slow), fieldFar);
            }
            float seed = own * seedy;
            vec3 c = mix(leaf * mix(0.9, 1.06, smoothstep(0.5, 0.0, tri) * fade), vec3(0.2, 0.14, 0.07), seed);
            if (own > 0.88) {
              // Rough grass on a plot no farmer declared (own over 0.88): never sown, so no drill rows; olive tussocks
              // and dead straw between them, mottled at a stride's scale rather than in flat blotches.
              float tussock = mix(texture2D(fieldNoise, vFieldXZ / 1.7 + 0.13).r, 0.5, fieldFar);
              // Its blades, some centimetres apart (from a few metres off they run together to their mean).
              float blades = texture2D(fieldNoise, vFieldXZ / 0.42 + 0.71).r;
              vec3 grass = vec3(0.07, 0.105, 0.035) * (0.75 + 0.5 * tussock) * (0.8 + 0.2 * texelLum / 0.13) * (0.55 + 0.9 * blades);
              vec3 straw = vec3(0.16, 0.14, 0.075) * (0.8 + 0.4 * texelLum / 0.13);
              c = mix(grass, straw, 0.6 * smoothstep(0.35, 0.75, 0.5 + (seedAt - 0.5) * 1.2 + (tussock - 0.5) * 0.6));
            }
            // In the depth of winter (the grass's winter, fieldYearD.z) the frost has the cover crop and the rough grass:
            // flattened, olive and straw-brown.
            c = mix(c, vec3(0.12, 0.105, 0.055) * (0.8 + 0.4 * texelLum / 0.13), fieldYearD.z * (own > 0.88 ? 0.35 : 0.5));
            diffuseColor.rgb = mix(c, soil, 0.08 * (1.0 - own));
            fieldPlant = 1.0;
          }
          // Seen from further off, from a roof or from the air, where the rows themselves have faded: what the tractor
          // and the combine leave behind, metres apart, and patches of a few dozen metres (damper and drier soil, thicker
          // and thinner growth). Lines narrower than a pixel keep only their share of it, so nothing shimmers.
          float fieldPx = max(fwidth(across), 1e-3); // metres a pixel, across the rows
          // Two reads at scales that never meet (61 and 157 m), each turned its own way: one alone repeated every 70 m
          // along the map's axes, a grid of soft blotches across a big field from the air.
          float fieldPatch = texture2D(fieldNoise, vec2(along, across) / 61.0 + own * 3.1).r * 0.6
            + texture2D(fieldNoise, mat2(0.914, -0.407, 0.407, 0.914) * vFieldXZ / 157.0 + 0.23).r * 0.4;
          diffuseColor.rgb *= mix(0.9, 1.07, 0.5 + (fieldPatch - 0.5) * 1.4);
          if (kind > 2.5 && kind < 3.5 && grow > 0.05 || kind > 4.5 && kind < 5.5 && grow > 0.05) {
            // Winter cereal and beet: tramlines, the pair of wheel tracks the sprayer follows, 1.8 m apart, every 18 to
            // 27 m by the width of the farmer's boom; bare soil in them.
            float tramStep = 18.0 + floor(fieldLane * 4.0) * 3.0;
            float tramAt = abs(abs((fract(across / tramStep + own) - 0.5) * tramStep) - 0.9);
            float track = min(clamp((0.25 + 0.5 * fieldPx - tramAt) / fieldPx, 0.0, 1.0), 0.5 / fieldPx);
            diffuseColor.rgb = mix(diffuseColor.rgb, soil * 0.92, track * 0.85);
            fieldPlant *= 1.0 - track * 0.8;
          } else if (kind > 1.5 && kind < 2.5 || kind > 10.5) {
            // Stubble: the combine's swaths, a header's width apart (6 to 9 m), lighter and darker by turns.
            float swath = 6.0 + fieldLane * 3.0;
            float swathFade = clamp(1.0 - fieldPx * 3.0 / swath, 0.0, 1.0);
            diffuseColor.rgb *= 1.0 + 0.07 * swathFade * sin((across / swath + own) * 6.2832);
          } else if (kind < 1.5 && worked < 0.5) {
            // Ploughed: the plough's lands, 20 to 30 m, each thrown its own way (lighter and darker by turns), a dead
            // furrow between them.
            float land = 20.0 + fieldLane * 10.0;
            float landAt = across / land + own;
            float furrow = abs(fract(landAt) - 0.5) * land;
            float dead = min(clamp((0.35 + 0.5 * fieldPx - (land * 0.5 - furrow)) / fieldPx, 0.0, 1.0), 0.7 / fieldPx);
            diffuseColor.rgb *= (mod(floor(landAt), 2.0) < 0.5 ? 0.95 : 1.04) * (1.0 - dead * 0.35);
          }
          fieldAcross = normalize((viewMatrix * vec4(perp.x, 0.0, perp.y, 0.0)).xyz);
        }
        if (fieldKind > 0.5 && fieldKind < 8.5) {
          // Each field a little lighter or darker, warmer or greener than its neighbours of the same crop, as fields are
          // from the air (also with the rows off, on a phone).
          float fieldTone = fract(sin(vRow.w * 127.0 * 41.3 + fieldCode * 7.1) * 2531.7);
          diffuseColor.rgb *= mix(vec3(0.9, 0.92, 0.94), vec3(1.09, 1.06, 1.0), fieldTone);
        }
        // Weeds and grass along the edge, ragged (the ground's shading: world/groundShade.ts).
        float weeds = clamp(1.0 - gs.a * 2.0, 0.0, 1.0);
        weeds = smoothstep(0.2, 0.65, weeds + (texelLum - 0.13) * 2.5 * step(0.02, weeds));
        vec3 weed = mix(vec3(0.045, 0.056, 0.022), vec3(0.13, 0.122, 0.056), smoothstep(0.07, 0.19, texelLum)); // the verge's own olive, not a lime
        diffuseColor.rgb = mix(diffuseColor.rgb, weed, weeds);
        fieldSlope *= 1.0 - weeds;
        fieldPlant = mix(fieldPlant, 1.0, weeds);`,
      )
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 1.0, fieldPlant);')
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        normal = normalize(mix(normal, nonPerturbedNormal, max(fieldPlant * 0.7, fieldFar)));
        if (fieldSlope != 0.0) normal = normalize(normal + fieldAcross * fieldSlope);
        normal = normalize(normal + fieldTilt);`,
      )
      // Leaves don't mirror the sky as bare soil does (before the ground's shading, which comes after this).
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        #if NUM_DIR_LIGHTS > 0
        // Rough earth against the sun shows the sides its clods keep in the shade. Near you they stand there; beyond their
        // reach the level field is darkened as much, or a dark ring went along with whoever walks over it.
        if (fieldKind > 0.5 && fieldKind < 8.5 && rowDetail > 0.5) {
          vec3 fieldEye = normalize(vViewPosition), fieldSun = directionalLights[0].direction;
          float fieldInto = dot(fieldEye - nonPerturbedNormal * dot(fieldEye, nonPerturbedNormal), fieldSun - nonPerturbedNormal * dot(fieldSun, nonPerturbedNormal));
          float fieldShade = 1.0 + 0.75 * min(fieldInto, 0.0) * (1.0 - fieldPlant) * smoothstep(fieldReach.x * 0.3, fieldReach.y, distance(cameraPosition.xz, vFieldXZ));
          reflectedLight.directDiffuse *= fieldShade;
          reflectedLight.directSpecular *= fieldShade;
          reflectedLight.indirectSpecular *= fieldShade;
        }
        #endif
        reflectedLight.directSpecular *= 1.0 - 0.75 * fieldPlant;
        reflectedLight.indirectSpecular *= 1.0 - 0.75 * fieldPlant;
        ${FOREST_BOUNCE}`,
      );
  };
  const key = material.customProgramCacheKey.bind(material);
  material.customProgramCacheKey = () => `${key()}|rows`;
  material.needsUpdate = true;
}
