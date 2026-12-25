import * as THREE from 'three';
import { CUT, needles, type Fir } from './firTree';
import type { Grown, Seedling } from './firGrow';
import { reflectionSkips } from './reflections';
import { snowOn } from './snowCover';
import { softCut } from './softCut';
import { SHADOW_LAYER } from './tiles';

/**
 * The big Christmas tree from close by, on Medium and up (world/christmas.ts brings it in, by a dynamic import: a phone
 * never has it): the crown grown again on the same branches, limb by limb and twig by twig (world/firGrow.ts, in a worker
 * beside the game), some 57,000 triangles in one draw. From SWAP m on the tree is the light crown of world/firTree.ts again.
 * That one also throws the shadow, and stands in the puddles and the panes, while this one is what you see.
 *
 * At night the needles round each of its lights are lit by it: worked out once, a number a corner; no real light.
 */

/** m from the trunk: this crown up to there, the light one from there on, with some play between. */
const SWAP = 40;
const PLAY = 4;

function material(map: THREE.Texture): THREE.MeshStandardMaterial {
  const m = softCut(new THREE.MeshStandardMaterial({ map, alphaTest: CUT, side: THREE.DoubleSide, vertexColors: true, roughness: 0.84 }));
  m.onBeforeCompile = (shader) => {
    needles(shader, 'vLamp');
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float lamp;\nvarying float vLamp;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLamp = lamp;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vLamp;')
      // Snow lies on the upper side of a spray, whichever way its needles catch the light, and along its twigs: the pale
      // young tips stick out of it, and from below the boughs stay green.
      .replace('#include <color_fragment>', '#include <color_fragment>\nfloat firSnow = smoothstep( 0.0, 0.3, dot( normalize( cross( dFdx( vViewPosition ), dFdy( vViewPosition ) ) ), viewMatrix[ 1 ].xyz ) )\n  * ( 0.4 + 0.6 * smoothstep( 0.012, 0.045, sampledDiffuseColor.g ) ) * ( 1.0 - 0.75 * smoothstep( 0.06, 0.12, sampledDiffuseColor.g ) );')
      // Under its needles a fir is paler and greyer: two white lines along each of them.
      .replace('#include <color_fragment>', '#include <color_fragment>\nif ( ! gl_FrontFacing ) diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.9, 1.05, 1.0 ) * dot( diffuseColor.rgb, vec3( 0.3, 0.6, 0.1 ) ), 0.28 );');
    snowOn(shader, 'firSnow', 0.92);
    // And the needles show through it.
    shader.fragmentShader = shader.fragmentShader.replace('#include <lights_physical_fragment>', 'diffuseColor.rgb *= mix( 1.0, 0.68 + 0.32 * smoothstep( 0.01, 0.06, sampledDiffuseColor.g ), firSnow * snowCover );\n#include <lights_physical_fragment>');
  };
  m.customProgramCacheKey = () => 'firFine';
  return m;
}

async function beside(from: Seedling): Promise<Grown> {
  const worker = new Worker(new URL('./firWorker.ts', import.meta.url), { type: 'module' });
  try {
    return await new Promise<Grown>((resolve, reject) => {
      worker.onmessage = (e: MessageEvent<{ grown?: Grown; failed?: string }>) => (e.data.grown ? resolve(e.data.grown) : reject(new Error(e.data.failed)));
      worker.onerror = () => reject(new Error('worker'));
      worker.postMessage({ ...from, cut: CUT });
    });
  } finally {
    worker.terminate();
  }
}
/** On the page itself, where a worker has no canvas. */
async function here(from: Seedling): Promise<Grown> {
  const { grow, SHEET } = await import('./firGrow');
  const canvas = Object.assign(document.createElement('canvas'), { width: SHEET, height: SHEET });
  return grow(from, canvas.getContext('2d', { willReadFrequently: true })!, CUT);
}

export class FirFine {
  private mesh: THREE.Mesh | null = null;
  private ready = false;
  private near = false;
  /** The needles with their picture, for the garlands on the market's stalls (world/marketFine.ts): there once the crown is. */
  readonly needles: Promise<THREE.Material>;

  /** `bulbs`: the lights on the tree (x, y, z each), in its own frame, the first `strung` of them on one string. */
  constructor(private fir: Fir, bulbs: Float32Array, strung: number, precompile: (root: THREE.Object3D) => unknown) {
    const baubles = new Float32Array(fir.baubles.at.flatMap((b) => [b.x, b.y, b.z, b.w]));
    const from = { limbs: fir.spots.limbs, bulbs, strung, baubles };
    this.needles = beside(from).catch(() => here(from)).then(async (g) => {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(g.position, 3));
      geometry.setAttribute('normal', new THREE.BufferAttribute(g.normal, 3));
      geometry.setAttribute('uv', new THREE.BufferAttribute(g.uv, 2));
      geometry.setAttribute('color', new THREE.BufferAttribute(g.color, 3));
      geometry.setAttribute('lamp', new THREE.BufferAttribute(g.lamp, 1));
      geometry.setIndex(new THREE.BufferAttribute(g.index, 1));
      geometry.computeBoundingSphere();
      const [top] = g.levels, map = new THREE.DataTexture(top.data as Uint8Array<ArrayBuffer>, top.width, top.height, THREE.RGBAFormat, THREE.UnsignedByteType);
      map.mipmaps = g.levels as typeof map.mipmaps;
      map.generateMipmaps = false;
      map.magFilter = THREE.LinearFilter;
      map.minFilter = THREE.LinearMipmapLinearFilter;
      map.anisotropy = 8;
      map.colorSpace = THREE.SRGBColorSpace;
      map.needsUpdate = true;
      const mesh = (this.mesh = new THREE.Mesh(geometry, material(map)));
      mesh.name = 'christmas-fir-fine';
      mesh.receiveShadow = true;
      mesh.userData.ignoreRay = true;
      mesh.raycast = () => {};
      mesh.visible = false;
      fir.group.add(mesh);
      reflectionSkips.objects.add(mesh);
      await precompile(mesh);
      this.ready = true;
      return mesh.material as THREE.Material;
    });
  }

  /** Each frame: how far the eye is (m), and whether the preset has it. */
  update(far: number, wanted: boolean): void {
    if (!this.mesh || !this.ready) return;
    this.near = wanted && far < SWAP + (this.near ? PLAY : 0);
    this.mesh.visible = this.near;
    // The light crown stays for the shadow and the reflections alone.
    this.fir.needles.layers.set(this.near ? SHADOW_LAYER : 0);
  }
}
