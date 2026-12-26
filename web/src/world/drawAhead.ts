/**
 * Everything drawn once ahead of play, a few things at a time (src/main.ts compileWorld).
 *
 * A shader program that is compiled and linked (warmShaders.ts, three's compileAsync) isn't finished: the graphics driver
 * makes its own version for the chip the first time something is drawn with it, and the picture's textures go to the chip
 * then too. On a first visit the world's first whole frame asked that of some 150 programs at once. The browser draws
 * everything through one process, so the whole page stood still meanwhile: 3 to 6 s at a time on this PC, two or three
 * times before play (24 Dec 2026), while the player picked a character on it. Here each program gets one mesh drawn with
 * it, a few at a time, and the chip is waited for in between with the page going on (startWarm.ts chipDone). How many go
 * together follows how long the last ones took.
 *
 * Nothing is seen of it: it draws into `target`, a picture nobody shows. The meshes are picked out by a camera layer of
 * their own, so nothing of the scene changes for anyone else, also not when a frame is drawn in between.
 */
import * as THREE from 'three';

/** The layer the meshes being drawn ahead are on for that moment (the game's own: world/tiles.ts, world/grassTufts.ts). */
const LAYER = 29;
/** What a handful may take (ms): over it the next is half as big, under a third of it twice as big. */
const HANDFUL_MS = 60;
const MOST = 24;

type Drawn = THREE.Mesh & { isSprite?: boolean; isLine?: boolean; isPoints?: boolean; isInstancedMesh?: boolean; count?: number; instanceMatrix?: { count: number }; isSkinnedMesh?: boolean; instanceColor?: unknown };
interface Kept { get(o: unknown): { currentProgram?: { id: number; isReady?: () => boolean }; __webglTexture?: unknown } }

/** What makes one drawing need another program or another state of the chip than the next; null when its program isn't made yet. */
function kind(m: Drawn, mat: THREE.Material, kept: Kept): string | null {
  const program = kept.get(mat).currentProgram;
  if (!program || program.isReady?.() === false) return null; // drawn now, the page would wait for it
  return [program.id, mat.side, mat.blending, mat.transparent, mat.depthWrite, mat.alphaToCoverage, !!m.isInstancedMesh, !!m.isSkinnedMesh, !!m.instanceColor, m.receiveShadow, Object.keys(m.geometry.attributes).join()].join('|');
}

/** The kinds drawn so far: asked again later (the village is in), only what is new gets drawn. */
const drawnKinds = new Set<string>();

/**
 * One mesh for every kind of drawing in `scene` that wasn't drawn yet, shown or not (what stands near you comes into view
 * later), and every picture on them. Not what stands under something hidden with a lamp in it: shown for a moment, the
 * lamp would be one of the scene's, and every program is made for a number of lamps.
 */
export function samples(scene: THREE.Object3D, kept: Kept, had: Set<string> = drawnKinds): { meshes: Drawn[]; textures: THREE.Texture[] } {
  const meshes = new Set<Drawn>();
  const textures = new Set<THREE.Texture>();
  const looked = new Set<THREE.Material>();
  const walk = (o: THREE.Object3D): void => {
    if (!o.visible && hasLight(o)) return;
    const m = o as Drawn;
    // One with no copies now (the trees behind you) is drawn with one: turn round, and it has some.
    if ((m.isMesh || m.isSprite || m.isLine || m.isPoints) && m.geometry?.attributes.position && !(m.isInstancedMesh && !m.instanceMatrix?.count)) {
      for (const mat of Array.isArray(m.material) ? m.material : [m.material]) {
        const k = mat?.visible ? kind(m, mat, kept) : null;
        if (k === null) continue;
        if (!had.has(k)) {
          had.add(k);
          meshes.add(m);
        }
        if (looked.has(mat)) continue;
        looked.add(mat);
        for (const v of Object.values(mat)) if ((v as THREE.Texture | null)?.isTexture) textures.add(v as THREE.Texture);
      }
    }
    for (const c of o.children) walk(c);
  };
  walk(scene);
  return { meshes: [...meshes], textures: [...textures] };
}
function hasLight(o: THREE.Object3D): boolean {
  return !!(o as THREE.Light).isLight || o.children.some(hasLight);
}

export interface Ahead {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.Camera;
  target: THREE.WebGLRenderTarget;
  /** Things outside the scene that will be in it: put there for the moment of their drawing */
  extra?: THREE.Object3D[];
  /** Just those: they come in while the game is on, the scene itself was drawn long ago */
  only?: boolean;
  /** Waits until the chip is done, the page going on (startWarm.ts chipDone) */
  done: () => Promise<unknown>;
  /** Programs are still being made: what gets ready meanwhile is drawn at once, until this is over */
  making?: Promise<unknown>;
  /** No longer wanted: play begins */
  stop?: () => boolean;
}

/** While programs are being made: looked for new ones this often (ms). */
const LOOK_MS = 120;
let turn: Promise<unknown> = Promise.resolve();

/** Draws one of each kind, a handful at a time; asked twice, one after the other. Gives back how many kinds it drew. */
export function drawAhead(a: Ahead): Promise<number> {
  const mine = turn.catch(() => undefined).then(() => drawAll(a));
  turn = mine;
  return mine;
}

async function drawAll({ renderer, scene, camera, target, extra = [], only = false, done, making, stop = () => false }: Ahead): Promise<number> {
  const kept = (renderer as unknown as { properties: Kept }).properties;
  const eye = camera.clone() as THREE.Camera;
  eye.layers.set(LAYER);
  let busy = !!making;
  void making?.catch(() => undefined).then(() => (busy = false));
  let count = 0;
  // Pictures and meshes each at their own pace: a big picture says nothing about a mesh.
  const pictures = new Handful(4);
  const things = new Handful(2);
  for (;;) {
    const more = busy;
    const { meshes, textures } = only ? samples(new THREE.Group(), kept) : samples(scene, kept);
    for (const one of extra) {
      const also = samples(one, kept);
      meshes.push(...also.meshes);
      textures.push(...also.textures);
    }
    // The pictures first: they are most of what goes to the chip.
    const fresh = textures.filter((x) => x.version > 0 && x.image && !(x as THREE.Texture & { isRenderTargetTexture?: boolean }).isRenderTargetTexture && kept.get(x).__webglTexture === undefined);
    for (const some of pictures.of(fresh)) {
      if (stop()) return count;
      await pictures.time(async () => {
        for (const x of some) renderer.initTexture(x);
        await done();
      });
    }
    for (const some of things.of(meshes)) {
      if (stop()) return count;
      await things.time(async () => {
        for (const o of extra) scene.add(o);
        try {
          drawThese(renderer, scene, eye, target, some);
        } finally {
          scene.remove(...extra);
        }
        await done();
      });
      count += some.length;
    }
    if (!more || stop()) return count;
    if (!meshes.length) await new Promise((r) => setTimeout(r, LOOK_MS));
  }
}

/**
 * For a shape that comes in while the game is on: its whole numbers read as fractions (a bone's number in a byte) made
 * floats. The graphics process can't hand such bytes to a shader as they are: inside the first draw it makes one more
 * version of the shader that turns them, some 100 ms in which nothing at all is drawn. Floats fit the version made ahead,
 * for 3 bytes more per number. What is in behind the waiting screen is drawn once there and can stay in bytes.
 */
export function asFloats(geo: THREE.BufferGeometry): void {
  for (const [name, a] of Object.entries(geo.attributes)) {
    if (!(a instanceof THREE.BufferAttribute) || a.normalized || a.gpuType !== THREE.FloatType) continue;
    if (a instanceof THREE.InstancedBufferAttribute || a instanceof THREE.Float16BufferAttribute) continue;
    const whole = [Uint8Array, Int8Array, Uint16Array, Int16Array].some((kind) => a.array instanceof kind);
    if (whole) geo.setAttribute(name, new THREE.BufferAttribute(Float32Array.from(a.array), a.itemSize));
  }
}

/** So many at a time as go in about HANDFUL_MS. */
export class Handful {
  size: number;
  constructor(size: number) {
    this.size = size;
  }
  *of<T>(list: T[]): Generator<T[]> {
    for (let i = 0; i < list.length;) {
      const some = list.slice(i, i + this.size);
      i += some.length;
      yield some;
    }
  }
  async time(job: () => Promise<unknown>): Promise<void> {
    const t = performance.now();
    await job();
    const ms = performance.now() - t;
    if (ms > HANDFUL_MS) this.size = Math.max(1, this.size >> 1);
    else if (ms < HANDFUL_MS / 3) this.size = Math.min(MOST, this.size * 2);
  }
}

/** One frame with only `some` in it, wherever they stand, under the scene's own lights. */
function drawThese(renderer: THREE.WebGLRenderer, scene: THREE.Scene, eye: THREE.Camera, target: THREE.WebGLRenderTarget, some: Drawn[]): void {
  const lights: THREE.Object3D[] = [];
  const hidden = new Set<THREE.Object3D>();
  scene.traverseVisible((o) => (o as THREE.Light).isLight && lights.push(o));
  const culled = some.map((m) => m.frustumCulled);
  const none = some.filter((m) => m.isInstancedMesh && m.count === 0);
  for (const m of none) m.count = 1;
  for (const o of [...lights, ...some]) o.layers.enable(LAYER);
  for (const m of some) {
    m.frustumCulled = false;
    for (let o: THREE.Object3D | null = m; o; o = o.parent) if (!o.visible) hidden.add(o);
  }
  for (const o of hidden) o.visible = true;
  const was = renderer.getRenderTarget();
  const { autoUpdate, needsUpdate } = renderer.shadowMap;
  const back = scene.background;
  renderer.shadowMap.autoUpdate = renderer.shadowMap.needsUpdate = false;
  scene.background = null;
  renderer.setRenderTarget(target);
  try {
    renderer.render(scene, eye);
  } finally {
    renderer.setRenderTarget(was);
    scene.background = back;
    renderer.shadowMap.autoUpdate = autoUpdate;
    renderer.shadowMap.needsUpdate = needsUpdate;
    for (const o of hidden) o.visible = false;
    for (const o of [...lights, ...some]) o.layers.disable(LAYER);
    some.forEach((m, i) => (m.frustumCulled = culled[i]));
    for (const m of none) m.count = 0;
  }
}
