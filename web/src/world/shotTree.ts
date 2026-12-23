/**
 * The tree of boxes over a mesh's triangles that a shot is searched with (world/shotRaycast.ts), made from numbers alone:
 * on the page in small steps, or in a worker of its own (world/shotWorker.ts) while the page goes on loading.
 */

/** Where a mesh's corners are: three's position attribute as it lies in memory, and its index if it has one. */
export interface ShotMesh {
  array: ArrayLike<number>;
  /** Numbers from one corner to the next, and from the array's start to the first one. */
  stride: number;
  offset: number;
  /** What a whole number is divided by (a normalized attribute); 1 as it stands. */
  unit: number;
  index: ArrayLike<number> | null;
  faces: number;
}

export interface ShotTree {
  /** The faces in leaf order. */
  order: Uint32Array;
  /** Their corners in that order. */
  triangles: Uint32Array;
  /** Six numbers a node: its box. */
  boxes: Float32Array;
  /** Four a node: left and right child (-1 for a leaf), the start and the number of its faces in `order`. */
  links: Int32Array;
}

/** Faces in a leaf of the tree, and how deep it goes. */
const LEAF = 128;
const DEPTH = 24;
/** Steps of work between the points where a slice may stop (a yield every so many faces). */
const STEP = 8192;

export function* shotTree({ array, stride, offset, unit, index, faces }: ShotMesh): Generator<void, ShotTree> {
  const signed = unit !== 1 && (array instanceof Int8Array || array instanceof Int16Array || array instanceof Int32Array);
  const vertex = index ? (i: number) => index[i] : (i: number) => i;
  // As three's getComponent reads it (a signed normalized number no lower than -1).
  const at = (corner: number, axis: number) => {
    const v = array[corner * stride + offset + axis];
    return unit === 1 ? v : signed ? Math.max(v / unit, -1) : v / unit;
  };
  // Each face's bounds and centre, once (the tree's boxes are made from these, not from the corners again).
  const lo = new Float32Array(faces * 3);
  const hi = new Float32Array(faces * 3);
  const mid = new Float32Array(faces * 3);
  for (let f = 0; f < faces; f++) {
    const [p, q, r] = [vertex(f * 3), vertex(f * 3 + 1), vertex(f * 3 + 2)];
    for (let axis = 0; axis < 3; axis++) {
      const a = at(p, axis);
      const b = at(q, axis);
      const c = at(r, axis);
      lo[f * 3 + axis] = Math.min(a, b, c);
      hi[f * 3 + axis] = Math.max(a, b, c);
      mid[f * 3 + axis] = (a + b + c) / 3;
    }
    if (f % STEP === STEP - 1) yield;
  }
  const order = new Uint32Array(faces);
  for (let f = 0; f < faces; f++) order[f] = f;
  let boxes = new Float32Array(6 * 64);
  let links = new Int32Array(4 * 64);
  let nodes = 0;
  const node = (start: number, size: number) => {
    if (nodes * 6 >= boxes.length) {
      const b = new Float32Array(boxes.length * 2);
      b.set(boxes);
      boxes = b;
      const l = new Int32Array(links.length * 2);
      l.set(links);
      links = l;
    }
    links.set([-1, -1, start, size], nodes * 4);
    return nodes++;
  };
  const todo: [number, number][] = [[node(0, faces), 0]];
  let work = 0;
  while (todo.length) {
    const [n, depth] = todo.pop()!;
    const start = links[n * 4 + 2];
    const size = links[n * 4 + 3];
    const box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (let k = start; k < start + size; k++) {
      const f = order[k] * 3;
      for (let axis = 0; axis < 3; axis++) {
        if (lo[f + axis] < box[axis]) box[axis] = lo[f + axis];
        if (hi[f + axis] > box[axis + 3]) box[axis + 3] = hi[f + axis];
      }
      if (++work % STEP === 0) yield;
    }
    boxes.set(box, n * 6);
    if (size <= LEAF || depth >= DEPTH) continue;
    const sx = box[3] - box[0];
    const sy = box[4] - box[1];
    const sz = box[5] - box[2];
    const axis = sx >= sy && sx >= sz ? 0 : sy >= sz ? 1 : 2;
    const middle = (box[axis] + box[axis + 3]) / 2;
    // Split in place round the middle of the longest side (the faces left of it first).
    let i = start;
    let j = start + size - 1;
    while (i <= j) {
      if (mid[order[i] * 3 + axis] < middle) i++;
      else {
        const t = order[i];
        order[i] = order[j];
        order[j--] = t;
      }
      if (++work % STEP === 0) yield;
    }
    const left = i - start;
    if (left === 0 || left === size) continue; // all on one side: a leaf as it is
    const l = node(start, left);
    const r = node(i, size - left);
    links[n * 4] = l;
    links[n * 4 + 1] = r;
    todo.push([r, depth + 1], [l, depth + 1]);
  }
  const triangles = new Uint32Array(faces * 3);
  for (let k = 0; k < faces; k++) {
    const f = order[k] * 3;
    triangles[k * 3] = vertex(f);
    triangles[k * 3 + 1] = vertex(f + 1);
    triangles[k * 3 + 2] = vertex(f + 2);
    if (k % STEP === STEP - 1) yield;
  }
  return { order, triangles, boxes: boxes.slice(0, nodes * 6), links: links.slice(0, nodes * 4) };
}

/** The whole tree at once. */
export function wholeShotTree(mesh: ShotMesh): ShotTree {
  const job = shotTree(mesh);
  for (;;) {
    const step = job.next();
    if (step.done) return step.value;
  }
}
