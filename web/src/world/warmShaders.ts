import * as THREE from 'three';
import { AskedOnce, kindOf, lightOf } from './askedOnce';

/**
 * Shaders compiled in the background before their first use. A shader program is compiled when something is first
 * drawn with it, and that first draw waits for it: on this PC the ambient occlusion's, the sky's light maps' and the
 * ground shading's bakes held the page up for about 1.6 s of the loading, one after another. Asked for early with
 * `renderer.compile` (no drawing), they compile alongside the rest of the loading where the browser can
 * (KHR_parallel_shader_compile), and the first draw finds them ready. three keeps each program by its source and
 * settings, so a program made here is the one the draw takes, as long as the settings match: the same material, the
 * same kind of object, the same lights, and drawn into a texture (`toScreen` false) or onto the screen.
 */

/** A small texture to compile into: a program only knows whether it draws into one, not which. */
let into: THREE.WebGLRenderTarget | null = null;

function withTarget(renderer: THREE.WebGLRenderer, toScreen: boolean, compile: () => void): void {
  const was = renderer.getRenderTarget();
  const face = renderer.getActiveCubeFace();
  const level = renderer.getActiveMipmapLevel();
  renderer.setRenderTarget(toScreen ? null : (into ??= new THREE.WebGLRenderTarget(1, 1)));
  try {
    compile();
  } finally {
    renderer.setRenderTarget(was, face, level);
  }
}

/**
 * Things nobody sees, hung in `parent` from the start: for what is only made when something happens in play (a shot at a
 * car, a pane of glass, a zombie's drop). Its shader is then built with the world's, as three compiles hidden things too
 * and world/drawAhead.ts draws each once; made as it first showed, the frame waited for it (0.1 to 2 s on a busy PC).
 */
export function hangSpares(parent: THREE.Object3D, ...spares: THREE.Mesh[]): void {
  for (const m of spares) {
    m.visible = false;
    m.userData.ignoreRay = true;
    m.raycast = () => {};
    parent.add(m);
  }
}

/** The part of three's bookkeeping that says whether a material's program is ready to use. */
interface Programs {
  properties: { get(m: THREE.Material): { currentProgram?: { isReady(): boolean } } };
}

/** What each renderer was asked for already (world/askedOnce.ts). */
const askedOf = new WeakMap<THREE.WebGLRenderer, AskedOnce>();

/**
 * `renderer.compileAsync` that leaves the page alone: three asks at once whether the programs are ready, and that
 * question waits in the browser's graphics process behind the translating of all of them (up to 2.5 s for the world's
 * 130 on a first visit, the start screen standing still). Here the question comes after `done`, a wait that doesn't
 * stop the page (startWarm.ts chipDone). Only what wasn't asked for before is (world/askedOnce.ts); what was is waited
 * for all the same.
 */
export function compileWaiting(renderer: THREE.WebGLRenderer, root: THREE.Object3D, camera: THREE.Camera, scene: THREE.Scene, done: () => Promise<unknown>): Promise<void> {
  const { properties } = renderer as unknown as Programs;
  let once = askedOf.get(renderer);
  if (!once) askedOf.set(renderer, (once = new AskedOnce((m) => !properties.get(m).currentProgram)));
  const { fresh, known } = once.take(root, lightOf(renderer, scene, root, camera));
  const part = { // stands for `root`: only the new things of it, and its own lights
    traverse: (look: (o: THREE.Object3D) => void) => fresh.forEach(look),
    traverseVisible: (look: (o: THREE.Object3D) => void) => void (root !== scene && root.traverseVisible(look)),
  } as unknown as THREE.Object3D;
  const left = renderer.compile(part, camera, scene) as Set<THREE.Material>; // at once: the caller's target is set now
  for (const m of known) left.add(m);
  return (async () => {
    await done();
    for (;;) {
      for (const m of left) if (properties.get(m).currentProgram?.isReady() !== false) left.delete(m);
      if (!left.size) return;
      await new Promise((r) => setTimeout(r, 10));
    }
  })();
}

/** The camera of the full-screen passes (as three's FullScreenQuad). */
const flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

/**
 * A geometry with corners, as a full-screen pass's quad and the light maps' planes have: whether a geometry has
 * positions is part of a program's settings (an empty one, as three's own PMREM compile uses, makes another program).
 */
const corners = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-1, 3, 0, -1, -1, 0, 3, -1, 0], 3));

const withNormals = new THREE.BufferGeometry().setAttribute('position', corners.attributes.position).setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3));

/**
 * What is drawn into the shadow maps in a way nothing at the start is, for its shader (main.ts precompileShadows): a
 * room's walls that are only there for their shadow (corners alone; world/cafeRooms.ts, world/homeRooms.ts), the
 * Christmas market's stalls in the same way, their boards seen from both sides (world/marketFine.ts), and a walking
 * thing with a picture on it (the reindeer in their winter coats: world/santaTeam.ts).
 */
export function shadowSpares(): THREE.Object3D[] {
  const wall = new THREE.Mesh(corners, new THREE.MeshDepthMaterial({ side: THREE.BackSide }));
  const stall = new THREE.Mesh(corners, new THREE.MeshDepthMaterial({ side: THREE.DoubleSide }));
  const picture = new THREE.DataTexture(new Uint8Array(4), 1, 1);
  const coat = new THREE.SkinnedMesh(withNormals, new THREE.MeshDepthMaterial({ side: THREE.DoubleSide, map: picture }));
  return [wall, stall, coat];
}

/** For what is drawn on its own into a picture in play (world/snowTracks.ts): resolves when its shader is ready, made beside the page instead of in the frame that needs it. */
export function readyInto(renderer: THREE.WebGLRenderer, mesh: THREE.Mesh): Promise<unknown> {
  let ready: Promise<unknown> | undefined;
  withTarget(renderer, false, () => (ready = renderer.compileAsync(mesh, flat)));
  return Promise.resolve(ready).catch(() => undefined);
}

/** A full-screen pass's material, as its quad draws it (no lights, a geometry with corners). */
export function compileQuad(renderer: THREE.WebGLRenderer, material: THREE.Material, toScreen = false): void {
  withTarget(renderer, toScreen, () => renderer.compile(new THREE.Mesh(corners, material), flat));
}

/**
 * A material that draws the scene's own meshes in a pass from elsewhere (world/grassTufts.ts), for each kind of mesh it
 * can meet: copies or not, in colours of their own or not, with or without normals. three makes another program for
 * each, and the first of a kind came into such a pass in the middle of play (the ditches' water, a street's trees).
 * `fog`: the scene's, which is part of a program's settings whether the material has any or not.
 */
export function compileKinds(renderer: THREE.WebGLRenderer, material: THREE.Material, copies: boolean, fog: THREE.Scene['fog']): void {
  const all = new THREE.Scene();
  all.fog = fog;
  for (const geo of [corners, withNormals]) {
    all.add(new THREE.Mesh(geo, material));
    if (!copies) continue;
    const plain = new THREE.InstancedMesh(geo, material, 1);
    const coloured = new THREE.InstancedMesh(geo, material, 1);
    coloured.setColorAt(0, new THREE.Color());
    all.add(plain, coloured);
  }
  withTarget(renderer, false, () => renderer.compile(all, flat));
}

/** What of `scene` is shown, as the drawing finds it, but every level of a level of detail (LOD): the camera of each drawing picks one. */
function shownIn(scene: THREE.Object3D): Set<THREE.Object3D> {
  const shown = new Set<THREE.Object3D>();
  const walk = (o: THREE.Object3D, level = false) => {
    if (!o.visible && !level) return;
    shown.add(o);
    const lod = (o as THREE.LOD).isLOD && (o as THREE.LOD).autoUpdate;
    for (const c of o.children) walk(c, lod);
  };
  walk(scene);
  return shown;
}

/**
 * What `renderer.render(scene, camera)` would compile, without drawing: only what it would draw (shown, with its
 * parents, on the camera's layers, its material visible), with the scene's override material in place of each
 * material that allows it (renderer.compile alone leaves the override out, and compiles hidden things too).
 */
export function compileDrawn(renderer: THREE.WebGLRenderer, scene: THREE.Object3D, camera: THREE.Camera, toScreen = false): void {
  const over = (scene as THREE.Scene).isScene ? (scene as THREE.Scene).overrideMaterial : null;
  const shown = shownIn(scene);
  const kept: [{ material?: THREE.Material | THREE.Material[] | null }, THREE.Material | THREE.Material[]][] = [];
  const pick = (m: THREE.Material) => (over && m.allowOverride ? over : m);
  scene.traverse((o) => {
    const d = o as THREE.Object3D & { material?: THREE.Material | THREE.Material[] | null; isMesh?: boolean; isPoints?: boolean; isLine?: boolean; isSprite?: boolean };
    if (!d.material || !(d.isMesh || d.isPoints || d.isLine || d.isSprite)) return;
    const own = d.material;
    kept.push([d, own]);
    if (!shown.has(o) || !o.layers.test(camera.layers)) d.material = null;
    else if (Array.isArray(own)) d.material = own.map(pick);
    else d.material = own.visible ? pick(own) : null;
  });
  try {
    withTarget(renderer, toScreen, () => renderer.compile(scene, camera));
  } finally {
    for (const [d, m] of kept) d.material = m;
  }
}

/**
 * The ambient occlusion's shaders (they alone held the graphics test up for half a second), as soon as its chunk is in
 * (src/aoPass.ts): it draws into textures.
 */
export function warmAO(renderer: THREE.WebGLRenderer, ao: { gtaoMaterial: THREE.Material; pdMaterial: THREE.Material; copyMaterial: THREE.Material; blendMaterial: THREE.Material }): void {
  for (const m of [ao.gtaoMaterial, ao.pdMaterial, ao.copyMaterial, ao.blendMaterial]) compileQuad(renderer, m);
}

/** The edge smoothing's shaders, as soon as its chunk is in (src/lazyPasses.ts): its last step onto the screen (it is the last pass). */
export function warmEdges(renderer: THREE.WebGLRenderer, smaa: object): void {
  const s = smaa as { _materialEdges?: THREE.Material; _materialWeights?: THREE.Material; _materialBlend?: THREE.Material };
  for (const m of [s._materialEdges, s._materialWeights]) if (m) compileQuad(renderer, m);
  if (s._materialBlend) compileQuad(renderer, s._materialBlend, true);
}

/** Shaders asked for in play: so long at a time (ms, one thing's at the least). */
const PORTION_MS = 40;

/**
 * Low's own versions of the world's shaders, for a computer on Auto that wants to step down to Low in play (main.ts
 * warmLow). Low changes the shaders' settings of most of the world: the sun's shadows, the fine wear
 * (world/bakedLight.ts), the rooms behind the windows (world/windows.ts), the roofs' relief (world/roofRelief.ts) and
 * more. Made by the first picture on Low, that picture took 51 s on a weak laptop chip; asked for all at once they held
 * the page for 6 to 7 s there. So this gives a function that asks for a small portion each time it is called, and says
 * whether there is more. First what is shown, then what was drawn before and is hidden now: the simple things that only
 * Low shows, and what comes into view later. `low` switches the whole preset (true: to Low; false: back) round each
 * portion, in one task, so no picture is drawn on the other one; that takes 13 ms. Each material keeps the shaders it has
 * had: three finds them again by their settings.
 */
export function lowVariants(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, low: (on: boolean) => void): () => boolean {
  const queue: THREE.Object3D[] = [];
  const line = (): void => {
    const asked = new Map<THREE.Material, Set<string>>();
    const add = (o: THREE.Object3D, was: boolean): void => {
      const { material } = o as THREE.Mesh;
      if (!material || !o.layers.test(camera.layers)) return;
      const kind = kindOf(o);
      const fresh = [material].flat().filter((m) => m.visible && !asked.get(m)?.has(kind) && (!was || (renderer.properties.get(m) as { programs?: Map<string, unknown> }).programs?.size));
      for (const m of fresh) asked.set(m, (asked.get(m) ?? new Set()).add(kind));
      if (fresh.length) queue.push(o);
    };
    const shown = shownIn(scene);
    for (const o of shown) add(o, false);
    scene.traverse((o) => void (shown.has(o) || add(o, true)));
  };
  let next = -1;
  return () => {
    low(true);
    try {
      if (next < 0) line(); // (as Low has it: which materials there are changes with it)
      next = Math.max(next, 0);
      const until = performance.now() + PORTION_MS;
      const part = { // stands for the scene: the next ones in the line, until the time is up
        traverse(look: (o: THREE.Object3D) => void) {
          do {
            if (next < queue.length) look(queue[next++]);
          } while (next < queue.length && performance.now() < until);
        },
        traverseVisible() {}, // (the lights are the scene's own)
      } as unknown as THREE.Object3D;
      withTarget(renderer, false, () => renderer.compile(part, camera, scene)); // the scene is drawn into the composer's targets, not onto the screen
    } finally {
      low(false);
    }
    return next < queue.length;
  };
}

interface PmremInside {
  _setSize?: (cubeSize: number) => void;
  _allocateTargets?: () => THREE.WebGLRenderTarget;
  _ggxMaterial?: THREE.Material | null;
  _equirectMaterial?: THREE.Material | null;
  _compileMaterial?: (m: THREE.Material) => void;
}

/**
 * The sky's light maps' shaders (three's PMREMGenerator) for a photo `width` pixels across, compiled while the photo
 * still downloads: a generator of the same size makes the same shaders. Kept for the session, as another sky's photo
 * comes in with the weather in the middle of play: three deletes a program once its last material is let go of, and
 * the night's light maps built them anew (0.4 s).
 */
export function warmSkyLight(renderer: THREE.WebGLRenderer, width: number): () => void {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const inside = pmrem as unknown as PmremInside;
  let target: THREE.WebGLRenderTarget | null = null;
  try {
    // The photo onto the maps' texture: three makes its material in compileEquirectangularShader, whose own compile
    // is left out (an empty geometry: not the program the maps take).
    if (typeof inside._compileMaterial === 'function') inside._compileMaterial = () => undefined;
    pmrem.compileEquirectangularShader();
    if (inside._equirectMaterial) compileQuad(renderer, inside._equirectMaterial);
    // The blur's shader holds the maps' size: only three's own steps make it (a later three without them: skipped).
    if (typeof inside._setSize === 'function' && typeof inside._allocateTargets === 'function') {
      inside._setSize(width / 4);
      target = inside._allocateTargets();
      if (inside._ggxMaterial) compileQuad(renderer, inside._ggxMaterial);
    }
  } catch {
    // only a head start: the light maps compile it themselves if this didn't
  }
  return () => target?.dispose();
}

/**
 * Resolves once every program asked for up to now is built (not those asked for meanwhile: the village goes on adding
 * its own), the page going on (`pause` between the looks), or after `max` ms. What is drawn before then waits on the page's own thread for all that stands before it in the queue.
 */
export async function programsBuilt(renderer: THREE.WebGLRenderer, pause: () => Promise<unknown>, max = 8000): Promise<void> {
  const until = performance.now() + max;
  const built = (p: unknown) => (p as { isReady?: () => boolean }).isReady?.() ?? true; // three's own, over KHR_parallel_shader_compile
  let left: unknown[] = [...(renderer.info.programs ?? [])];
  while ((left = left.filter((p) => !built(p))).length && performance.now() < until) await pause();
}
