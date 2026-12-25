import garden from '../data/field_house.json';

/**
 * The one lawn that still lies in the mower's neat stripes, light and dark by the way the blades lean: the house on the field
 * side's (world/fieldHouse.ts), as its reference images show. The other gardens' stripes have grown out to a trace since the
 * last cut (world/groundShade.ts). Which stripe a spot lies in, the ground's shading knows; this only says where they stand out.
 */
const ring = garden.lawns[0].p[0];
const box = [Math.min(...ring.map((p) => p[0])), Math.max(...ring.map((p) => p[0])), Math.min(...ring.map((p) => p[1])), Math.max(...ring.map((p) => p[1]))].map((v) => v.toFixed(2));

/** GLSL: 1 where the spot `at` (x, z) lies on that lawn. */
const on = (at: string): string => `step(${box[0]}, ${at}.x) * step(${at}.x, ${box[1]}) * step(${box[2]}, ${at}.y) * step(${at}.y, ${box[3]}) * step(0.56, gs.a)`;

/** GLSL: what a spot `at` of the grass is times: `stripe` 0 (dark) to 1 (light), `winter` 0 to 1 (fainter then). 1 off that lawn. */
export const mownStripes = (at: string, stripe: string, winter: string): string => `mix(1.0, mix(0.7, 1.0, ${stripe}), ${on(at)} * (1.0 - 0.45 * ${winter}))`;

/** GLSL: how tall its blades stand against the other lawns': freshly mown, they are short. */
export const mownShort = (at: string): string => `mix(1.0, 0.6, ${on(at)})`;
