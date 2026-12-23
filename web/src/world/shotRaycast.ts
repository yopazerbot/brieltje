import * as THREE from 'three';
import { shotTree, type ShotMesh, type ShotTree } from './shotTree';

const prepared = new WeakSet<THREE.Mesh>();
const corners = (mesh: THREE.Mesh) => mesh.geometry.index?.count ?? mesh.geometry.getAttribute('position')?.count ?? 0;

/**
 * A big static mesh's shot index (a tree of boxes over its triangles), so a shot tests a few hundred of them, not all.
 * The tree is made from the mesh's numbers (world/shotTree.ts); until it is in, the mesh keeps three's own raycast, so a
 * shot before then still hits.
 *
 * Kept in typed arrays: the faces in leaf order (one permuted list), each node's box, its two children or its run of
 * faces. A leaf is searched by three's own raycast on a stand-in geometry over that one permuted list of triangles,
 * drawn from the leaf's start for its count, so every hit carries exactly what three's would.
 *
 * This reads the mesh's numbers for its tree: null for one that keeps three's raycast (small, moving, or with its own).
 */
function numbersOf(mesh: THREE.Mesh): ShotMesh | null {
  const geometry = mesh.geometry;
  const position = geometry.getAttribute('position');
  const count = corners(mesh);
  if (prepared.has(mesh) || !position || count < 6000 ||
      (mesh as THREE.SkinnedMesh).isSkinnedMesh || (mesh as THREE.InstancedMesh).isInstancedMesh ||
      Array.isArray(mesh.material) || Object.keys(geometry.morphAttributes).length ||
      ('usage' in position ? position.usage : position.data.usage) !== THREE.StaticDrawUsage ||
      mesh.raycast !== THREE.Mesh.prototype.raycast) return null;
  const part = 'data' in position ? position : null; // interleaved with the mesh's other numbers
  const array = part ? part.data.array : (position as THREE.BufferAttribute).array;
  const unit = position.normalized && !(array instanceof Float32Array) ? 2 ** (array.BYTES_PER_ELEMENT * 8 - (/^Int/.test(array.constructor.name) ? 1 : 0)) - 1 : 1;
  return { array, stride: part ? part.data.stride : position.itemSize, offset: part ? part.offset : 0, unit, index: geometry.index?.array ?? null, faces: Math.floor(count / 3) };
}

/** The tree put to use: the mesh's shots go through it from now on. */
function install(mesh: THREE.Mesh, geometry: THREE.BufferGeometry, { order, triangles, ...tree }: ShotTree): boolean {
  // The mesh may have changed while its tree was made: then it keeps three's raycast.
  if (mesh.geometry !== geometry || mesh.raycast !== THREE.Mesh.prototype.raycast || Array.isArray(mesh.material)) return false;
  const count = corners(mesh);
  // The triangles in leaf order: the stand-in's index (the vertices are the mesh's own, shared: nothing is rendered).
  const part = new THREE.BufferGeometry();
  for (const [name, attribute] of Object.entries(geometry.attributes)) part.setAttribute(name, attribute);
  part.setIndex(new THREE.BufferAttribute(triangles, 1));
  // Set per leaf from its box, never computed: computeBoundingSphere() would walk all the shared vertices.
  part.boundingBox = new THREE.Box3();
  part.boundingSphere = new THREE.Sphere();
  const stand = new THREE.Mesh<THREE.BufferGeometry, THREE.Material | THREE.Material[]>(part, mesh.material);
  const inverse = new THREE.Matrix4(), localRay = new THREE.Ray(), test = new THREE.Box3();
  const hits: THREE.Intersection[] = [];
  const stack: number[] = [];
  mesh.raycast = (raycaster, intersections) => {
    const start = Math.max(0, geometry.drawRange.start);
    const end = Math.min(count, geometry.drawRange.start + geometry.drawRange.count);
    if (end <= start) return;
    if (start % 3 || (Number.isFinite(end) && end % 3)) {
      THREE.Mesh.prototype.raycast.call(mesh, raycaster, intersections);
      return;
    }
    inverse.copy(mesh.matrixWorld).invert();
    localRay.copy(raycaster.ray).applyMatrix4(inverse);
    stack.length = 0;
    stack.push(0);
    while (stack.length) {
      const n = stack.pop()!;
      const b = tree.boxes;
      test.min.set(b[n * 6], b[n * 6 + 1], b[n * 6 + 2]);
      test.max.set(b[n * 6 + 3], b[n * 6 + 4], b[n * 6 + 5]);
      if (!localRay.intersectsBox(test)) continue;
      const left = tree.links[n * 4];
      if (left >= 0) {
        stack.push(tree.links[n * 4 + 1], left);
        continue;
      }
      part.boundingBox!.copy(test);
      test.getBoundingSphere(part.boundingSphere!);
      part.setDrawRange(tree.links[n * 4 + 2] * 3, tree.links[n * 4 + 3] * 3);
      stand.material = mesh.material;
      stand.matrixWorld.copy(mesh.matrixWorld);
      hits.length = 0;
      stand.raycast(raycaster, hits);
      for (const hit of hits) {
        const faceIndex = order[hit.faceIndex!];
        // Tiles alter their draw range as the camera moves: never hit a hidden triangle.
        if (faceIndex * 3 < start || faceIndex * 3 >= end) continue;
        hit.object = mesh;
        hit.faceIndex = faceIndex;
        intersections.push(hit);
      }
    }
  };
  prepared.add(mesh);
  return true;
}

function* indexJob(mesh: THREE.Mesh): Generator<void, boolean> {
  const numbers = numbersOf(mesh);
  if (!numbers) return false;
  const geometry = mesh.geometry;
  return install(mesh, geometry, yield* shotTree(numbers));
}

/** Index one static map mesh at once (false: it keeps three's own raycast). */
export function prepareShotMesh(mesh: THREE.Mesh): boolean {
  const job = indexJob(mesh);
  for (;;) {
    const step = job.next();
    if (step.done) return step.value;
  }
}

/** At most this long (ms) for one mesh's tree from the worker; then the rest is made on the page. */
const WORKER_MAX = 20000;

/**
 * The meshes' trees made in a worker, one after another (one mesh's numbers are copied at a time: a phone's memory).
 * Resolves with the meshes left to do on the page: none, or those from where the worker failed.
 */
async function indexInWorker(meshes: THREE.Mesh[]): Promise<THREE.Mesh[]> {
  let worker: Worker;
  try {
    worker = new Worker(new URL('./shotWorker.ts', import.meta.url), { type: 'module' });
  } catch {
    return meshes;
  }
  try {
    for (let i = 0; i < meshes.length; i++) {
      const mesh = meshes[i];
      const numbers = numbersOf(mesh);
      if (!numbers) continue;
      const geometry = mesh.geometry;
      const copy = { ...numbers, array: (numbers.array as Float32Array).slice(), index: numbers.index && (numbers.index as Uint32Array).slice() };
      const tree = await new Promise<ShotTree | null>((resolve) => {
        const late = setTimeout(() => resolve(null), WORKER_MAX);
        const end = (t: ShotTree | null) => (clearTimeout(late), resolve(t));
        worker.onmessage = (e: MessageEvent<ShotTree>) => end(e.data);
        worker.onerror = () => end(null);
        worker.postMessage(copy, [copy.array.buffer, ...(copy.index ? [copy.index.buffer] : [])]);
      });
      if (!tree) return meshes.slice(i);
      install(mesh, geometry, tree);
    }
    return [];
  } finally {
    worker.terminate();
  }
}

/**
 * Index every big static mesh under `root`, on another core (it took over a second of the start on the page). Each mesh
 * keeps three's raycast until its own index is done. Without a worker it is made on the page: `pace` says when the next
 * slice may run and for how long (ms) (src/startWarm.ts: flat out before play, a little a frame after).
 */
export async function prepareShotRaycasts(root: THREE.Object3D, pace: () => Promise<number>): Promise<void> {
  const meshes: THREE.Mesh[] = [];
  root.traverse((o) => { if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh); });
  const left = await indexInWorker(meshes);
  if (!left.length) return;
  let until = performance.now() + (await pace());
  for (const mesh of left) {
    const job = indexJob(mesh);
    while (!job.next().done) if (performance.now() >= until) until = performance.now() + (await pace());
  }
}
