import type { Plugin } from 'vite';

/**
 * Fewer kinds of the same shader out of three.js. three writes another shader for every combination of settings, also
 * where the picture is the same either way. A browser keeps about 6 MB of finished shaders and throws the oldest out
 * (Chromium's and Edge's program cache): a start that asks for more than fits finds next to nothing back on the next visit,
 * and the graphics driver makes all of them again (a second start took 52 s where it had taken 18). So the build changes a
 * few lines of three (the same version always, package-lock.json; a line that isn't there stops the build, and so does a build
 * that never meets three's file):
 *
 * - What is seen from one side takes the shader for two sides: from its front they do the same.
 * - The fourth number of a colour per corner is only read where something can be seen through (or `colorAlpha` is set on the
 *   material: a shader of ours that keeps something else in it).
 * - A material's name stays out of the text: the same shader under another name counted as another one.
 * - The back of what is see-through takes the same shader as its front (three draws the two one after the other): the backs are
 *   picked by which faces are left out, not by turning them round. Nor is the shader looked up anew for each of the two, each frame.
 * - Glass and lacquer made with three's physical material that use nothing of it (no coat, no sheen, plain glass's own 1.5) take the
 *   standard one: the numbers are the same.
 * - "Seen through or not" and "how much it glares at a low angle" (world/noGlare.ts) are numbers, not other shaders.
 * - High's and Ultra's sun shadow is left out of every lit shader while the sun says so (`plainShadow`; main.ts plainSun).
 * - three's own lit shader, with no line of ours in it, always reads a colour per corner; a number says to count it as white where
 *   the material has none. (Never more than 15 of the 16 attributes one may have; with our lines in it, it stays as it was.)
 * - A material's own settings (`defines`) count in the order of their names, whichever was set first.
 * - How many lamps there are is only said to a shader that light falls on, how many suns and shadows never to one that draws depths:
 *   each came once more for every scene with other lights (the café's two lamps are off on Low).
 * - "It has normals" is only said to a shader that asks: the shadow maps' and the unlit ones came twice over it.
 * What a material or the sun says of itself for this (`colorAlpha`, `glareEdge`) stands in its `userData`: a copy of it takes that along.
 *
 * Left out on purpose, as what a rule goes by must stand in the material alone, not in the thing it is on:
 * - The shader without shadows for a thing that takes none. It made 13 more shaders for the same total size, and a stand-in that
 *   asks for a shader ahead of time without `receiveShadow` got one its thing is never drawn with: late in play.
 * - White for every thing without colours per corner or copy. It saved 11 shaders, and pushed the zombies' over the 16 attributes.
 *
 * `npm run dev` runs three as it comes: more shaders, the same picture.
 */
const RULES = /* js */ `
/** (web/leanThree.ts) Whether the fourth number of a colour per corner can be seen in the picture. */
function readsColorAlpha( material ) {

	return material.isMeshStandardMaterial !== true || material.transparent === true || material.alphaTest > 0 || material.alphaHash === true || material.alphaToCoverage === true || material.userData.colorAlpha === true;

}

/** (web/leanThree.ts) three's physical material with nothing of its own in use. */
function plainPhysical( material ) {

	return material.isMeshPhysicalMaterial === true && material.ior === 1.5 && material.specularIntensity === 1 && material.specularColor.r === 1 && material.specularColor.g === 1 && material.specularColor.b === 1 && ! material.specularIntensityMap && ! material.specularColorMap
		&& ! ( material.clearcoat > 0 || material.sheen > 0 || material.transmission > 0 || material.iridescence > 0 || material.anisotropy > 0 || material.dispersion > 0 || material.retroreflectivity > 0 );

}

/** (web/leanThree.ts) Whether its shader is three's own as it comes. */
function unpatched( material ) {

	return material.isMeshStandardMaterial === true && ! Object.hasOwn( material, 'onBeforeCompile' );

}

function standardDefines( material ) {

	const { PHYSICAL, ...defines } = material.defines;
	return defines;

}

/** (web/leanThree.ts) Whether light falls on it at all (three's own materialNeedsLights). */
function isLit( material ) {

	return material.isMeshStandardMaterial === true || material.isMeshLambertMaterial === true || material.isMeshPhongMaterial === true || material.isMeshToonMaterial === true ||
		material.isShadowMaterial === true || material.lights === true;

}

/** (web/leanThree.ts) A material's own settings in the order of their names: one switched off and on again came last, and made another shader of the same one. */
function inOrder( defines ) {

	if ( defines === undefined ) return defines;
	const names = Object.keys( defines );
	if ( names.every( ( n, i ) => i === 0 || names[ i - 1 ] < n ) ) return defines;
	return Object.fromEntries( names.sort().map( ( n ) => [ n, defines[ n ] ] ) );

}
`;

/** What to look for, how often it is there, and what comes in its place. */
export const CHANGES: [string, number, string][] = [
  ['function WebGLPrograms( ', 1, `${RULES}\nfunction WebGLPrograms( `],
  ['geometry.attributes.color.itemSize === 4', 2, 'geometry.attributes.color.itemSize === 4 && readsColorAlpha( material )'],
  ['doubleSided: material.side === DoubleSide,', 1, 'doubleSided: material.side !== BackSide || material.isMeshStandardMaterial === true,'],
  ['flipSided: material.side === BackSide,', 1, 'flipSided: material.side === BackSide && material.isMeshStandardMaterial !== true,'],
  ['let flipSided = ( material.side === BackSide );', 1, 'let flipSided = ( material.side === BackSide && material.isMeshStandardMaterial !== true );'],
  ['function setMaterial( material, frontFaceCW ) {\n', 1, 'function setMaterial( material, frontFaceCW ) {\n\n\t\tsetCullFace( material.side === BackSide && material.isMeshStandardMaterial === true ? CullFaceFront : CullFaceBack );\n'],
  // (the material's version went up twice a frame for each see-through thing with two sides)
  ...['BackSide', 'FrontSide'].map((side): [string, number, string] => [`material.side = ${side};\n\t\t\t\tmaterial.needsUpdate = true;`, 2, `material.side = ${side};\n\t\t\t\tmaterial.needsUpdate = material.isMeshStandardMaterial !== true;`]),
  ['shaderType: material.type,', 1, "shaderType: plainPhysical( material ) ? 'MeshStandardMaterial' : material.type,"],
  ['defines: material.defines,', 1, 'defines: inOrder( plainPhysical( material ) ? standardDefines( material ) : material.defines ),'],
  ['opaque: material.transparent === false && material.blending === NormalBlending && material.alphaToCoverage === false,', 1,
    'opaque: material.isMeshStandardMaterial !== true && material.transparent === false && material.blending === NormalBlending && material.alphaToCoverage === false,\n\t\t\topaqueK: material.transparent === false && material.blending === NormalBlending && material.alphaToCoverage === false ? 1 : 0,'],
  ['#ifdef OPAQUE\\ndiffuseColor.a = 1.0;\\n#endif', 1, '#ifdef OPAQUE\\ndiffuseColor.a = 1.0;\\n#elif defined( STANDARD )\\ndiffuseColor.a = mix( diffuseColor.a, 1.0, opaqueK );\\n#endif'],
  ['uniform float opacity;\\n#ifdef IOR\\n', 1, 'uniform float opacity;\\nuniform float opaqueK;\\nuniform float glareEdge;\\n#ifdef IOR\\n'],
  ['diffuseColor.rgb, metalnessFactor );\\n\\tmaterial.specularF90 = 1.0;\\n#endif', 1, 'diffuseColor.rgb, metalnessFactor );\\n\\tmaterial.specularF90 = glareEdge;\\n#endif'],
  ['envMapIntensity: { value: 1 }\n\t\t\t}\n\t\t] ),\n\n\t\tvertexShader: ShaderChunk.meshphysical_vert', 1, 'envMapIntensity: { value: 1 },\n\t\t\t\topaqueK: { value: 0 },\n\t\t\t\tglareEdge: { value: 1 },\n\t\t\t\tcolorless: { value: 0 }\n\t\t\t}\n\t\t] ),\n\n\t\tvertexShader: ShaderChunk.meshphysical_vert'],
  ['uniforms.roughness.value = material.roughness;\n', 1, 'uniforms.roughness.value = material.roughness;\n\t\tuniforms.opaqueK.value = properties.get( material ).opaqueK;\n\t\tuniforms.glareEdge.value = material.userData.glareEdge !== undefined ? material.userData.glareEdge : 1;\n\t\tuniforms.colorless.value = material.vertexColors === true ? 0 : 1;\n'],
  ['materialProperties.instancingColor = parameters.instancingColor;', 1, 'materialProperties.instancingColor = parameters.instancingColor;\n\t\t\tmaterialProperties.opaqueK = parameters.opaqueK;'],
  ["'#define SHADER_NAME ' + parameters.shaderName,", 4, "'',"],
  ['vertexNormals: !! geometry.attributes.normal,', 1, 'vertexNormals: !! geometry.attributes.normal && ( material.isMeshStandardMaterial === true || material.isMeshLambertMaterial === true || material.isMeshPhongMaterial === true || material.isMeshToonMaterial === true || material.isShadowMaterial === true || material.lights === true ),'],
  ['numPointLights: lights.point.length,', 1, 'numPointLights: isLit( material ) ? lights.point.length : 0,'],
  ['numDirLights: lights.directional.length,', 1, 'numDirLights: material.isMeshDepthMaterial === true ? 0 : lights.directional.length,'],
  ['numHemiLights: lights.hemi.length,', 1, 'numHemiLights: material.isMeshDepthMaterial === true ? 0 : lights.hemi.length,'],
  ['shadowMapEnabled: renderer.shadowMap.enabled && shadows.length > 0,', 1, 'shadowMapEnabled: renderer.shadowMap.enabled && shadows.length > 0 && material.isMeshDepthMaterial !== true,'],
  ['vertexColors: material.vertexColors,', 1, 'vertexColors: material.vertexColors || unpatched( material ),'],
  ['#elif defined( USE_COLOR )\\n\\tvColor.rgb *= color;\\n#endif', 1, '#elif defined( USE_COLOR ) && defined( STANDARD )\\n\\tvColor.rgb *= mix( color, vec3( 1.0 ), colorless );\\n#elif defined( USE_COLOR )\\n\\tvColor.rgb *= color;\\n#endif'],
  ['defined( USE_BATCHING_COLOR )\\n\\tvarying vec4 vColor;\\n#endif";\n\nvar color_vertex', 1, 'defined( USE_BATCHING_COLOR )\\n\\tvarying vec4 vColor;\\n#endif\\n#if defined( USE_COLOR ) && defined( STANDARD )\\n\\tuniform float colorless;\\n#endif";\n\nvar color_vertex'],
  ['let numDirectionalShadows = 0;', 1, 'let numDirectionalShadows = 0;\n\t\tlet plainSun = false;'],
  ['numDirectionalShadows ++;', 1, 'numDirectionalShadows ++;\n\t\t\t\t\tif ( light.userData.plainShadow === true ) plainSun = true;'],
  ['hash.numDirectionalShadows !== numDirectionalShadows ||', 1, 'hash.numDirectionalShadows !== numDirectionalShadows ||\n\t\t\thash.plainSun !== plainSun ||'],
  ['hash.numDirectionalShadows = numDirectionalShadows;', 1, 'hash.numDirectionalShadows = numDirectionalShadows;\n\t\t\thash.plainSun = state.plainSun = plainSun;'],
  ['numDirLightShadows: lights.directionalShadowMap.length,', 1, 'numDirLightShadows: material.isMeshDepthMaterial === true ? 0 : lights.directionalShadowMap.length,\n\t\t\tplainSun: lights.plainSun === true && ( material.isMeshStandardMaterial === true || material.isMeshLambertMaterial === true ),'],
  ['array.push( parameters.numDirLightShadows );', 1, 'array.push( parameters.numDirLightShadows );\n\t\tarray.push( parameters.plainSun );'],
  ["parameters.premultipliedAlpha ? '#define PREMULTIPLIED_ALPHA' : '',", 1, "parameters.premultipliedAlpha ? '#define PREMULTIPLIED_ALPHA' : '',\n\t\t\tparameters.plainSun ? '#define SUN_PLAIN' : '',"],
];

/** three's own text with the changes in it. */
export function lean(code: string): string {
  for (const [from, times, to] of CHANGES) {
    const parts = code.split(from);
    if (parts.length !== times + 1) throw new Error(`leanThree: "${from}" is ${parts.length - 1} times in three.js, not ${times}: look at web/leanThree.ts again`);
    code = parts.join(to);
  }
  return code;
}

export function leanThree(): Plugin {
  let met = false;
  return {
    name: 'lean-three',
    apply: 'build',
    enforce: 'pre',
    buildStart() {
      met = false;
    },
    transform(code, id) {
      if (!/[\\/]three[\\/]build[\\/]three\.module\.js$/.test(id.split('?')[0])) return null;
      met = true;
      return { code: lean(code), map: null };
    },
    // (three in a file of another name, say: the game would run, with all of its shaders again, and nobody would know)
    buildEnd(error) {
      if (!error && !met) throw new Error("leanThree: three.js' own file (three/build/three.module.js) never came by, so nothing in it was changed: look at web/leanThree.ts again");
    },
  };
}
