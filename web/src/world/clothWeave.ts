/**
 * What the figures' clothes are made of, seen from close by (Medium and up, world/crowd.ts): denim, canvas, poplin, wool and
 * knitting.
 *
 * As big games do it, a garment's own picture (tools/cloth_paint.py) holds what is that garment's: its seams, its folds, where
 * it is worn. Its threads come from a small picture that repeats all over it (net/figureFine.ts), far finer than its own could
 * be, and the same few for every garment there is. Near by they lean the light and darken what lies between them; further off
 * they average out by themselves, and what is left of them there is how matt the cloth is and how unevenly it was spun.
 */
export interface Cloth {
  /** Which threads, and how many metres a repeat of them is wide */
  threads: 'twill' | 'plain' | 'knit';
  wide: number;
  /** How deep their relief is, and how much of its colour goes between them */
  deep: number;
  dark: number;
  /** Denim: dyed threads run down over white ones that run across. How much light those add where they show. */
  white: number;
  /** Yarn is never even: how much lighter or darker one place is than the next */
  uneven: number;
  /** The light that comes back from where the dye is worn off, on top of twice its colour */
  worn: number;
  rough: number;
  /** Fibres that stand out of it and catch the light along its edge (net/figureLook.ts figFuzz) */
  fuzz: number;
}

export const CLOTHS = {
  denim: { threads: 'twill', wide: 0.016, deep: 0.9, dark: 0, white: 0.05, uneven: 0.34, worn: 0.07, rough: 0.86, fuzz: 0.7 },
  canvas: { threads: 'twill', wide: 0.015, deep: 1, dark: 0.3, white: 0, uneven: 0.2, worn: 0.04, rough: 0.82, fuzz: 0.7 },
  poplin: { threads: 'plain', wide: 0.012, deep: 0.8, dark: 0.25, white: 0, uneven: 0.1, worn: 0, rough: 0.78, fuzz: 0.6 },
  wool: { threads: 'twill', wide: 0.016, deep: 0.7, dark: 0.25, white: 0, uneven: 0.2, worn: 0, rough: 0.88, fuzz: 1.3 },
  knit: { threads: 'knit', wide: 0.036, deep: 1, dark: 0.5, white: 0, uneven: 0.18, worn: 0, rough: 0.95, fuzz: 1.6 },
} as const satisfies Record<string, Cloth>;
type Of = keyof typeof CLOTHS | null;

/**
 * The first ten pictures of the stack (tools/crowd_layout.py): how many metres each is wide, and which cloth lies in it: of the
 * top, of the trousers or the skirt, and of what keeps its own colour. The shoes' two have none, beside the football kit in one.
 */
export const WORN: readonly [metres: number, top: Of, bottom: Of, own: Of][] = [
  [1.7279, 'poplin', 'denim', null], // a shirt and its trousers
  [1.237, 'knit', null, null], // a jumper
  [1.2944, 'poplin', null, null], // a striped shirt
  [1.3872, 'canvas', null, 'poplin'], // a jacket, open over a shirt
  [1.7113, null, 'wool', 'poplin'], // a suit, a shirt and a tie
  [1.2375, 'poplin', 'wool', null], // a blouse and a skirt
  [1.65, 'poplin', 'canvas', null], // work clothes
  [1, null, null, null],
  [3.66, 'poplin', 'poplin', null], // a football kit
  [1.1508, null, 'denim', null], // jeans
];
/** Which of them is the pair of jeans. */
const JEANS = 9;
/** The unevenness of yarn, a repeat of it in metres */
const YARN = 0.128;

const names = Object.keys(CLOTHS) as Exclude<Of, null>[];
/** For a material's defines: whoever it dresses wears the jeans' cut in this cloth, neither faded nor with copper thread (an officer, Santa). */
export const trousersOf = (cloth: keyof typeof CLOTHS): Record<string, number> => ({ FIGURE_TROUSERS: names.indexOf(cloth) });
const f = (x: number) => (Number.isInteger(x) ? `${x}.0` : String(x));
const each = (type: string, of: string[]) => `${type}[${of.length}](${of.map((v) => `${type}(${v})`).join(', ')})`;

/** Of the fragment shader, before its main: the table. `fine`: which layer of net/figureFine.ts is what. */
export const weaveFrag = (fine: Record<Cloth['threads'] | 'yarn', number>, lean: number): string => /* glsl */ `
// Which threads and how many repeats to a metre, how steep they lean, how rough
const vec4 WEAVE[${names.length}] = ${each('vec4', names.map((n) => CLOTHS[n]).map((c) => [fine[c.threads], +(1 / c.wide).toFixed(3), +(c.deep * lean).toFixed(3), c.rough].map(f).join(', ')))};
// How dark between them, how white, how uneven, how light where worn
const vec4 WEAVE_TONE[${names.length}] = ${each('vec4', names.map((n) => CLOTHS[n]).map((c) => [c.dark, c.white, c.uneven, c.worn].map(f).join(', ')))};
const float WEAVE_FUZZ[${names.length}] = ${each('float', names.map((n) => f(CLOTHS[n].fuzz)))};
const ivec3 WEAVE_OF[${WORN.length}] = ${each('ivec3', WORN.map(([, ...of]) => of.map((o) => (o ? names.indexOf(o) : -1)).join(', ')))};
const float WEAVE_WIDE[${WORN.length}] = ${each('float', WORN.map(([m]) => f(m)))};
vec4 cThreads = vec4(0.5, 0.5, 0.0, 0.5);
bool weaveOther(int layer, int slot) {
#ifdef FIGURE_TROUSERS
  return layer == ${JEANS} && slot == 3;
#else
  return false;
#endif
}
// Which cloth is in a place of the pictures, -1 for none. Knitting without a picture (-2) has its places in repeats of the stitches.
int weaveOf(int layer, int slot) {
#ifdef FIGURE_TROUSERS
  if (weaveOther(layer, slot)) return FIGURE_TROUSERS;
#endif
  if (layer == -2) return ${names.indexOf('knit')};
  if (layer < 0 || layer > ${WORN.length - 1}) return -1;
  return slot == 2 ? WEAVE_OF[layer].x : slot == 3 ? WEAVE_OF[layer].y : slot == 31 ? WEAVE_OF[layer].z : -1;
}
// The threads at a place, and the colour \`base\` with them in it.
vec3 woven(int of, int layer, vec2 at, vec3 base) {
  vec4 how = WEAVE[of], tone = WEAVE_TONE[of];
  float wide = layer < 0 ? 0.06 : WEAVE_WIDE[layer];
  cThreads = texture(figFine, vec3(at * (layer < 0 ? 1.0 : wide * how.y), how.x));
  float yarn = texture(figFine, vec3(at * wide * ${f(+(1 / YARN).toFixed(3))}, ${f(fine.yarn)})).a - 0.5, low = 0.5 - cThreads.a;
  base *= (1.0 - 2.0 * tone.x * low) * (1.0 + 2.0 * tone.z * yarn);
  return max(base * 0.3, base + 2.0 * tone.y * low);
}
`;
