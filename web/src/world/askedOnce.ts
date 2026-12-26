import type * as THREE from 'three';

/**
 * Which things of a scene still need their shader asked for (world/warmShaders.ts compileWaiting). The start asks for the
 * whole scene's shaders five times over, as parts of it come in, and three then goes through the settings of every one of
 * its thousands of things again, also of those whose shader was asked for the first time: over a second of the page's own
 * time in a start. Here a material that hasn't changed, on the same kind of thing, in a scene with the same lights, fog
 * and sky, is asked for once.
 */
type Drawn = THREE.Object3D & { material?: THREE.Material | THREE.Material[] | null; geometry: THREE.BufferGeometry } & Record<'isMesh' | 'isPoints' | 'isLine' | 'isSprite' | 'isInstancedMesh' | 'isBatchedMesh' | 'isSkinnedMesh', boolean | undefined> & { instanceColor?: unknown; morphTexture?: unknown; _colorsTexture?: unknown };

/** What of a thing itself goes into its shader's settings (three's WebGLPrograms getParameters). */
export function kindOf(o: THREE.Object3D): string {
  const d = o as Drawn;
  const a = d.geometry?.attributes ?? {};
  const m = d.geometry?.morphAttributes ?? {};
  let bits = 0;
  if (d.isInstancedMesh) bits |= 1 | (d.instanceColor ? 2 : 0) | (d.morphTexture ? 4 : 0);
  if (d.isBatchedMesh) bits |= 8 | (d._colorsTexture ? 16 : 0);
  if (d.isSkinnedMesh) bits |= 32;
  if (a.position) bits |= 64;
  if (a.normal) bits |= 128;
  if (a.tangent) bits |= 256;
  if (a.uv) bits |= 512;
  if (a.uv1) bits |= 1024;
  if (a.uv2) bits |= 2048;
  if (a.uv3) bits |= 4096;
  if (a.color) bits |= 8192 | (a.color.itemSize === 4 ? 16384 : 0);
  if (d.isPoints) bits |= 32768;
  const morphs = m.position ?? m.normal ?? m.color;
  return morphs ? `${bits}|${m.position?.length},${m.normal?.length},${m.color?.length}` : `${bits}`;
}

/**
 * What of a material goes into them. Its version changes with `needsUpdate`; the rest is for what is set on it without
 * (a picture that came in, a change of its shader): asking again then finds the new one, as asking for everything did.
 */
export function stateOf(m: THREE.Material): unknown[] {
  const s = m as THREE.MeshPhysicalMaterial & { defines?: Record<string, unknown>; vertexShader?: string; fragmentShader?: string };
  let maps = 0;
  const pictures = [s.map, s.normalMap, s.roughnessMap, s.metalnessMap, s.aoMap, s.lightMap, s.emissiveMap, s.alphaMap, s.bumpMap, s.envMap, s.transmissionMap, s.specularColorMap];
  for (let i = 0; i < pictures.length; i++) if (pictures[i]) maps |= 1 << i;
  let defines = '';
  for (const k in s.defines) defines += `${k}=${s.defines[k]};`;
  return [
    m.version, m.onBeforeCompile, Object.hasOwn(m, 'customProgramCacheKey') ? m.customProgramCacheKey() : '', maps, defines, s.vertexShader, s.fragmentShader,
    m.side, m.transparent, m.blending, m.forceSinglePass, m.alphaTest > 0, m.alphaHash, m.alphaToCoverage, m.vertexColors, m.premultipliedAlpha, m.dithering, m.toneMapped, s.fog, s.flatShading,
    s.transmission > 0, s.clearcoat > 0, s.sheen > 0, s.iridescence > 0, s.anisotropy > 0, s.dispersion > 0,
  ];
}

/** What of the scene and of what is drawn into goes into them: the lights by kind, the sky, the fog, the shadows, the picture drawn into. */
export function lightOf(renderer: THREE.WebGLRenderer, scene: THREE.Scene, root: THREE.Object3D, camera: THREE.Camera): string {
  const count = new Map<string, number>();
  const look = (o: THREE.Object3D): void => {
    if (!(o as THREE.Light).isLight || !o.layers.test(camera.layers)) return;
    const k = `${o.type}${o.castShadow ? '+' : ''}${(o as THREE.SpotLight).map ? 'm' : ''}${o.userData.plainShadow ? 'p' : ''}`;
    count.set(k, (count.get(k) ?? 0) + 1);
  };
  scene.traverseVisible(look);
  if (root !== scene) root.traverseVisible(look);
  const into = renderer.getRenderTarget();
  const lights = [...count].map(([k, n]) => `${k}${n}`).sort().join();
  return [lights, scene.environment?.uuid, scene.fog?.name, scene.fog && ('density' in scene.fog ? 'exp' : 'line'), renderer.shadowMap.enabled, renderer.shadowMap.type, into ? 'in' : renderer.toneMapping, renderer.localClippingEnabled].join('|');
}

interface Known {
  state: unknown[];
  kinds: Set<string>;
}

export class AskedOnce {
  private under = new Map<string, WeakMap<THREE.Material, Known>>();

  /** three let go of the material's shaders (it was disposed of), so it is asked for anew. */
  private gone: (m: THREE.Material) => boolean;

  constructor(gone: (m: THREE.Material) => boolean) {
    this.gone = gone;
  }

  /** The things under `root` whose shaders weren't asked for yet under `light`; the materials of the others. Counts them as asked for. */
  take(root: THREE.Object3D, light: string): { fresh: THREE.Object3D[]; known: Set<THREE.Material> } {
    let asked = this.under.get(light);
    if (!asked) this.under.set(light, (asked = new WeakMap()));
    const looked = new Map<THREE.Material, Known>(); // each material's state is read once a round
    const fresh: THREE.Object3D[] = [];
    const known = new Set<THREE.Material>();
    root.traverse((o) => {
      const d = o as Drawn;
      if (!d.material || !(d.isMesh || d.isPoints || d.isLine || d.isSprite)) return;
      const kind = kindOf(o);
      let isNew = false;
      const list = Array.isArray(d.material) ? d.material : [d.material];
      for (const m of list) {
        let k = looked.get(m);
        if (!k) {
          const state = stateOf(m);
          const was = asked.get(m);
          k = was && !this.gone(m) && was.state.every((v, i) => v === state[i]) ? was : { state, kinds: new Set() };
          asked.set(m, k);
          looked.set(m, k);
        }
        if (!k.kinds.has(kind)) {
          k.kinds.add(kind);
          isNew = true;
        }
      }
      if (isNew) fresh.push(o);
      else for (const m of list) known.add(m);
    });
    return { fresh, known };
  }
}
