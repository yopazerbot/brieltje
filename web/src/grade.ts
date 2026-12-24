import type * as THREE from 'three';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { compileQuad } from './world/warmShaders';

/**
 * The output pass (tone mapping and the screen's colour space, the last full-screen step before the
 * edge smoothing) with a light colour grade folded in, so the look costs no pass of its own: a touch
 * warmer, as an afternoon picture postcard, a little more colour where there is little (vibrance:
 * the grey streets and the sky gain some, red brick that is rich already hardly any), and a faint
 * vignette that darkens the corners by about a seventh. It works on the tone-mapped colours, so it
 * looks the same on every preset and with the eyes adapting indoors.
 *
 * And a softer foot (SHADE): the filmic curve three.js has presses the dark tones together far more than a camera does,
 * so a hedge or a dark brick wall in the shade came out black (12 to 20 of 255, where a photo has 40 to 60), and the days
 * had to be lit flat to keep the shade readable. The darker a tone, the more it comes back up; from the middle greys on
 * nothing changes. By day; the nights keep the depth they were tuned with (gradeShade).
 */

/** Warmer white: red up, blue down (on colours already tone mapped, 0 to 1). */
const WARM = [1.03, 1.0, 0.955];
/** How much more colour the least colourful surfaces get (0: none). */
const VIBRANCE = 0.22;
/** How much the darkest tones come up (times 1 + this), and the tone (linear, 0 to 1) at which half of it is left. */
const SHADE = 2.2;
const SHADE_HALF = 0.0065;
/** How much of that shows: 1 by day, 0 at night (main.ts, from the weather) */
export const gradeShade = { value: 1 };
/** How much darker the corners are (the edges' middles about a quarter of that). */
const VIGNETTE = 0.15;

/**
 * Before tone mapping: an iPhone stores a value past the half floats' end (65504) as infinity where this PC
 * clamps it, and infinity turns into NaN in the tone mapping, which the edge smoothing then spreads into black
 * blocks. A NaN that came in anyway is dropped first (min() of a NaN gives the other value on some chips, which
 * showed it white), then the rest is capped (a white so bright it stays white).
 */
const SAFE = /* glsl */ `
		if (bloomStrength > 0.0) gl_FragColor.rgb += texture2D(tBloom, vUv).rgb * bloomStrength; // the glow (src/bloom.ts)
		vec3 nanTest = gl_FragColor.rgb; // GLSL ES 1.00 (the pass's own) has no isnan(): only NaN differs from itself
		if (nanTest.r != nanTest.r || nanTest.g != nanTest.g || nanTest.b != nanTest.b) gl_FragColor.rgb = vec3(0.0);
		gl_FragColor.rgb = min(gl_FragColor.rgb, vec3(60000.0));
		gl_FragColor.a = 1.0; // a leaf's soft edge has less (world/softCut.ts): the page behind the picture would show through

		// tone mapping`;

const GRADE = /* glsl */ `
		// The grade: warmer, a little more colour where there is little, the corners a little darker.
		{
			vec3 c = gl_FragColor.rgb * vec3(${WARM.map((v) => v.toFixed(3)).join(', ')});
			float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
			float up = 1.0 + gradeShade * ${SHADE.toFixed(3)} / (1.0 + max(l, 0.0) / ${SHADE_HALF.toFixed(5)});
			c *= up;
			l *= up;
			float hi = max(c.r, max(c.g, c.b));
			float sat = (hi - min(c.r, min(c.g, c.b))) / max(hi, 1e-4);
			c = mix(vec3(l), c, 1.0 + ${VIBRANCE.toFixed(3)} * (1.0 - sat));
			vec2 q = vUv - 0.5;
			float r2 = dot(q, q) * 2.0; // 1 in the corners, 0.5 at the middle of each edge
			c *= 1.0 - ${VIGNETTE.toFixed(3)} * r2 * r2;
			gl_FragColor.rgb = max(c, 0.0);
		}

		// color space`;

/**
 * The output pass with the grade; the plain one if this version of three.js shapes its shader differently.
 * `bloom`: the glow round bright light (src/bloom.ts), added before the tone mapping and the checks above.
 */
export function gradedOutput(bloom?: { tBloom: { value: THREE.Texture | null }; bloomStrength: { value: number } }): OutputPass {
  const pass = new OutputPass();
  const stock = pass.material.fragmentShader;
  if (stock.includes('// tone mapping') && stock.includes('uniform sampler2D tDiffuse;')) {
    if (stock.includes('// color space')) pass.material.fragmentShader = stock.replace('// color space', GRADE);
    Object.assign(pass.material.uniforms, bloom ?? { tBloom: { value: null }, bloomStrength: { value: 0 } }, { gradeShade });
    pass.material.fragmentShader = pass.material.fragmentShader
      .replace('// tone mapping', SAFE)
      .replace('uniform sampler2D tDiffuse;', 'uniform sampler2D tDiffuse;\n\t\tuniform sampler2D tBloom;\n\t\tuniform float bloomStrength;\n\t\tuniform float gradeShade;');
  }
  pass.material.userData.stock = stock; // for the before-and-after checks in the dev build
  return pass;
}

/**
 * Its shader built ahead (world/warmShaders.ts). The pass only writes its settings (the tone mapping, the colour space)
 * as it draws, so it is asked to, with the drawing itself swapped for the building. `last`: it draws onto the screen.
 */
export function warmOutput(renderer: THREE.WebGLRenderer, pass: OutputPass, buffer: THREE.WebGLRenderTarget, last: boolean): void {
  const quad = (pass as unknown as { _fsQuad?: { render(r: THREE.WebGLRenderer): void } })._fsQuad;
  if (!quad) return;
  const clear = pass.clear;
  const before = renderer.getRenderTarget();
  quad.render = (r) => compileQuad(r, pass.material, last); // over the class's own, until it is taken off again
  pass.clear = false;
  try {
    pass.render(renderer, buffer, buffer, 0, false);
  } finally {
    delete (quad as { render?: unknown }).render;
    pass.clear = clear;
    renderer.setRenderTarget(before);
  }
}
