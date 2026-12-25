import { figureLights } from './figureLook';

/**
 * Hair that shines as hair does, on the players in everyday clothes (net/everyday.ts) and the villagers near by
 * (world/crowd.ts); Medium and up.
 *
 * Hair lights up in bands across its strands, not in a round spot as a ball does. So each lock (tools/hair_cards.py)
 * carries the way its strands run, and the light goes by that (Kajiya and Kay's way, with Scheuermann's two shifted
 * highlights, as games have done it since): a tight, white one from the strands' outside, and a broad one in the hair's
 * own colour from inside them. With the sun behind the head the edge glows. Deep between the locks it is dark.
 */
export const HAIR_VERT_PARS = /* glsl */ `
// How much sky it sees; which way its strands run (two numbers); its own tone. 1 where it is no lock. On skin the second is less
// where the finest hairs of a hairline shade it, the third where the stubble of its picture is gone (a bald crown).
attribute vec4 cLock;
varying vec3 vStrand;
varying float vTone;
`;

/** After the skinning: `turn` turns a direction `s` with the bones (and the instance). */
export const hairVert = (turn: string): string => /* glsl */ `
vSky = cLock.x;
vTone = cLock.w > 0.998 ? 0.5 * cLock.y : cLock.w;
vStrand = vec3(1.0 - cLock.z, 0.0, 0.0);
if (cLock.w < 0.998) {
  vec2 e = cLock.yz * 2.0 - 1.0;
  vec3 s = vec3(e, 1.0 - abs(e.x) - abs(e.y));
  if (s.z < 0.0) s.xy = (1.0 - abs(s.yx)) * vec2(s.x < 0.0 ? -1.0 : 1.0, s.y < 0.0 ? -1.0 : 1.0);
  vStrand = normalMatrix * (${turn});
}
`;

export const HAIR_FRAG = /* glsl */ `
varying vec3 vStrand;
varying float vTone;
float figShift = 0.0, figFar = 0.0; // 1 where a lock is no wider than a pixel or two
vec3 figWay = vec3(0.0, 1.0, 0.0);
// Hair in the light is not its colour on a card: red hair is darker and browner, or it shines orange, and light hair a
// little paler, or it is gold.
vec3 hairOwn(vec3 c) {
  float red = smoothstep(0.56, 0.74, 1.0 - c.g / max(1e-3, c.r));
  c.gb = max(c.gb, c.r * vec2(0.38, 0.22));
  return mix(c, vec3(dot(c, vec3(0.3, 0.6, 0.1))), 0.2 * smoothstep(0.01, 0.06, c.g) * (1.0 - red)) * (1.0 - 0.45 * red);
}
`;

const CUT = 'if (vLayer > 9.5 && cPic.a * (1.0 + 0.3 * max(0.0, log2(max(cPx.x, cPx.y)))) < 0.42) discard;';
/**
 * The strands' edges. Seen from close by each strand has its own; from further off a pixel holds many of them, and what
 * counts is how many: with several samples a pixel (High and Ultra, world/softCut.ts) as much of it is filled, so a
 * hairline thins out instead of ending in blocks. A little noise stands in for the steps between so few samples.
 */
const SOFT = /* glsl */ `if (vLayer > 9.5) {
    float cFar = max(0.0, log2(max(cPx.x, cPx.y)));
    float cHas = cPic.a * (1.0 + 0.3 * cFar);
    float cMany = cSlot == 1 ? smoothstep(0.2, 1.6, cFar) : 0.0;
    float cGrain = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy) + 97.0 * vTone, vec2(0.06711056, 0.00583715)))) - 0.5; // another for each lock, so two of them never leave the same gaps
#ifdef ALPHA_TO_COVERAGE
    diffuseColor.a = mix(clamp((cHas - 0.42) / clamp(fwidth(cHas) * 1.5, 0.05, 1.0) + 0.5, 0.0, 1.0), clamp(cPic.a * 1.25 + cGrain * 0.2, 0.0, 1.0), cMany);
    if (diffuseColor.a < 0.1) discard;
#else
    if (cHas < 0.42 + cGrain * 0.3 * cMany) discard;
#endif
  }`;
/** The villagers' eyes go by their number; a player's by what goes with the skin and the hair (everyday.ts irisOf), in the palette. */
const EYES = /vec3 cEye = [^;]+;/;
/** The hair's colour as the palette has it, and the stubble a scalp has of it in its picture. */
const CARD = 'texelFetch(uPal, ivec2(1, int(vRow + 0.5)), 0).rgb';
const STUBBLE = `${CARD} * 0.7, cHairy * 0.9);`;
/** The clothes' colour (world/crowd.ts CROWD_COLOUR) with such edges, a tone of its own for each lock, and the dark between them. */
export const hairColour = (colour: string, player = false): string => {
  if (!colour.includes(CUT) || !colour.includes(STUBBLE) || !EYES.test(colour)) console.warn('hairLook: the colour shader changed, hair keeps its hard edges');
  const soft = colour.replace(CUT, SOFT).replace(STUBBLE, `hairOwn(${CARD}) * 0.7, cHairy * 0.9 * (1.0 - vStrand.x));`);
  return `${player ? soft.replace(EYES, 'vec3 cEye = texelFetch(uPal, ivec2(5, 0), 0).rgb * 3.0;') : soft}
bool cHair = cSlot == 1 && vLayer > 15.5;
vec3 cCard = ${CARD}, cOwn = hairOwn(cCard);
cCard.gb = max(cCard.gb, cCard.r * vec2(0.38, 0.22)); // (as cBase has it)
if (cHair) {
  cDull = 0.0; // its own light has this in it
  float cPart = dot(cBase, vec3(1.0)) / max(1e-4, dot(cCard, vec3(0.84))) - 1.0; // this strand against the hair as a whole
  // From some metres off each lock's own tone, dark and glint read as stitches, and short hair as a knitted cap: they go towards those of the hair round it.
  figFar = smoothstep(4.2, 6.2, log2(max(cPx1, 1.0))); // (a lock is 128 points of the picture wide)
  cPart *= 1.0 - 0.6 * figFar;
  figShift = clamp(cPart, -1.0, 1.0) * 0.14;
  // Light hair glows from strand to strand: less dark between them than in dark hair.
  float cFair = smoothstep(0.03, 0.4, dot(cOwn, vec3(0.3, 0.6, 0.1)));
  diffuseColor.rgb = cOwn * 0.84 * (1.0 + cPart * mix(1.0, 0.72, cFair));
  float cDeep = mix(smoothstep(0.05, 0.85, vSky), 0.42 + 0.5 * vSky, 0.75 * figFar), cTone = (vTone - 0.5) * (1.0 - 0.3 * figFar);
  diffuseColor.rgb *= mix(mix(0.22, 0.45, cFair), 1.0, cDeep) * (1.0 + cTone * mix(0.56, 0.44, cFair)) * mix(vec3(1.04, 1.0, 0.95), vec3(0.97, 1.0, 1.02), cTone + 0.5);
} else if (cSlot == 0) {
  // At a hairline the finest hairs, as a shade of its colour on the skin.
  if (vTone < 0.499) diffuseColor.rgb = mix(diffuseColor.rgb, cOwn * 0.62, (1.0 - 2.0 * vTone) * mix(1.0, smoothstep(0.35, 0.75, cPores.a), 0.35));
} else if (cSlot == 1 || (cSlot == 10 && vLayer > 9.5)) {
  // Brows are darker than fair hair, and less yellow, and lighter than black hair; lashes go some way with them, never far: white ones were a line of light on a shut lid.
  float cFair = smoothstep(0.03, 0.4, dot(cOwn, vec3(0.3, 0.6, 0.1)));
  vec3 cBrow = cOwn * dot(diffuseColor.rgb, vec3(1.0)) / max(1e-4, dot(cCard, vec3(1.0)));
  cBrow = mix(cBrow, dot(cBrow, vec3(0.3, 0.6, 0.1)) * vec3(1.18, 0.98, 0.72), 0.55 * cFair);
  diffuseColor.rgb = cSlot == 1 ? cBrow * mix(1.25, 0.5, cFair) * vec3(1.05, 1.0, 0.9) : mix(vec3(0.012, 0.009, 0.007), min(cOwn * 0.3, vec3(0.04, 0.036, 0.032)), 0.6);
}`;
};

/** After the normal. */
export const HAIR_WAY = /* glsl */ `
if (cHair) {
  normal *= faceDirection; // a lock is seen from both sides; its light is the head's
  bool cLoose = dot(vStrand, vStrand) > 0.01;
  figWay = cLoose ? vStrand : (viewMatrix * vec4(0.0, -1.0, 0.0, 0.0)).xyz; // a smooth cap's hair falls
  if (!cLoose) figWay -= normal * dot(figWay, normal);
  figWay = normalize(figWay + vec3(1e-5));
}
`;

/** After the sky (CROWD_SKY): what is mirrored along strands is spread out thin; in brows as well, or black ones are blue under the sky. */
export const HAIR_SKY = 'if (figHair > 0.5 || cSlot == 1) reflectedLight.indirectSpecular *= 0.3;';

const LIGHT = /* glsl */ `
if ( figHair > 0.5 ) {
  float hNL = dot( geometryNormal, directLight.direction );
  float hIn = saturate( ( hNL + 0.35 ) / 1.35 ); // light goes into hair and comes out a little further on
  vec3 hHalf = normalize( directLight.direction + geometryViewDir );
  float hA = dot( normalize( figWay + geometryNormal * ( figShift + 0.1 ) ), hHalf );
  float hB = dot( normalize( figWay + geometryNormal * ( figShift - 0.12 ) ), hHalf );
  float hOut = pow( max( 0.0, 1.0 - hA * hA ), mix( 42.0, 16.0, figFar ) ) * ( 1.0 - 0.4 * figFar ), hThrough = pow( max( 0.0, 1.0 - hB * hB ), mix( 9.0, 5.0, figFar ) ) * ( 1.0 - 0.25 * figFar );
  vec3 hOwn = material.diffuseContribution;
  float hSide = smoothstep( -0.25, 0.6, hNL );
  if ( vLayer > 19.5 && vAt.y > 0.5 && vAt.y < 0.75 ) { hOut *= 0.3; hThrough *= 0.7; } // short hair stands every which way: no sheen all over it
  float hEdge = 1.0 - saturate( dot( geometryNormal, geometryViewDir ) );
  float hBack = pow( saturate( - dot( geometryViewDir, directLight.direction ) ), 3.0 ) * hEdge * hEdge;
  vec3 hLight = figCool( directLight.color );
  reflectedLight.directSpecular += hLight * ( hSide * ( hOut * 0.022 + hThrough * 0.32 * hOwn ) + hBack * ( hOwn * 0.7 + 0.01 ) );
  reflectedLight.directDiffuse += hLight * hIn * 0.8 * BRDF_Lambert( hOwn );
  return;
}
`;
const START = /void RE_Direct_Physical\([^)]*\)\s*\{/;
if (!START.test(figureLights)) console.warn('hairLook: three.js light chunk changed, hair keeps the plain light');
/** The figures' light with hair's in it. */
export const hairLights = figureLights.replace(START, (s) => s + LIGHT);
