import * as THREE from 'three';

/**
 * A long mesh in pieces, by a grid of `size` metres on the plan, each its own small geometry with the same material,
 * name, in its parent's own metres. For things drawn only near by: a street's gutters and window frames came as one mesh of 667 m, shown
 * within 200 m of its middle, so at its ends the roofs had no ridge tiles right in front of you. The pieces are also
 * left out one by one when out of sight.
 */
export function inCells(mesh: THREE.Mesh, size: number): THREE.Mesh[] {
  const g = mesh.geometry;
  const pos = g.attributes.position;
  const count = g.index ? g.index.count : pos.count;
  const corner = (k: number) => (g.index ? g.index.getX(k) : k);
  mesh.updateMatrix();
  const cells = new Map<string, number[]>();
  const p = new THREE.Vector3();
  const mid = new THREE.Vector3();
  for (let t = 0; t + 2 < count; t += 3) {
    mid.set(0, 0, 0);
    for (let c = 0; c < 3; c++) mid.add(p.fromBufferAttribute(pos, corner(t + c)));
    mid.divideScalar(3).applyMatrix4(mesh.matrix);
    const key = `${Math.floor(mid.x / size)},${Math.floor(mid.z / size)}`;
    const cell = cells.get(key);
    if (cell) cell.push(t);
    else cells.set(key, [t]);
  }
  if (cells.size < 2) return [mesh];
  const out: THREE.Mesh[] = [];
  for (const starts of cells.values()) {
    // Its own corners only, so that its middle and its size are its own.
    const at = new Map<number, number>();
    const index: number[] = [];
    for (const t of starts) {
      for (let c = 0; c < 3; c++) {
        const i = corner(t + c);
        let k = at.get(i);
        if (k === undefined) at.set(i, (k = at.size));
        index.push(k);
      }
    }
    const own = new THREE.BufferGeometry();
    for (const [name, a] of Object.entries(g.attributes)) {
      const n = a.itemSize;
      const from = (a as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute ? (a as THREE.InterleavedBufferAttribute) : null;
      const array = from ? from.data.array : (a as THREE.BufferAttribute).array;
      const step = from ? from.data.stride : n;
      const shift = from ? from.offset : 0;
      const kept = new (array.constructor as new (length: number) => THREE.TypedArray)(at.size * n);
      for (const [i, k] of at) for (let c = 0; c < n; c++) kept[k * n + c] = array[i * step + shift + c];
      own.setAttribute(name, new THREE.BufferAttribute(kept, n, a.normalized));
    }
    own.setIndex(index);
    // In metres, off the node's scale: a packed mesh's is another along each axis, and a round bound taken through it
    // would be as large as the whole street (never out of sight).
    const metres = new Float32Array(at.size * 3);
    for (const [i, k] of at) p.fromBufferAttribute(pos, i).toArray(metres, k * 3);
    own.setAttribute('position', new THREE.BufferAttribute(metres, 3));
    own.applyMatrix4(mesh.matrix);
    const piece = new THREE.Mesh(own, mesh.material);
    piece.name = mesh.name;
    piece.userData = mesh.userData;
    piece.receiveShadow = mesh.receiveShadow;
    piece.castShadow = mesh.castShadow;
    piece.renderOrder = mesh.renderOrder;
    out.push(piece);
  }
  g.dispose();
  return out;
}
