import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const painted = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.65 });
const inOne = painted.clone(); // for a model in one mesh (paintWhole): it follows its joints, so it has a shader of its own

/**
 * A model that is turned by its joints (the clowns, the horses): one mesh per joint, its
 * materials' colours painted on the vertices, so it costs one draw call a joint instead of one
 * per material on it. `recolor` gives some materials (by name) another colour, such as a
 * horse's coat. Parts with a texture (the strongman's leopard print) stay as they are.
 */
export function paintJoints(root: THREE.Object3D, joints: string[], recolor: Record<string, THREE.ColorRepresentation> = {}): void {
  root.updateMatrixWorld(true);
  for (const name of joints) {
    const joint = root.getObjectByName(name);
    if (!joint) continue;
    const meshes = onJoint(joint, joints);
    if (!meshes.length) continue;
    const toJoint = joint.matrixWorld.clone().invert();
    const parts = meshes.map((m) => piece(m.geometry.index ? m.geometry.toNonIndexed() : m.geometry, m, toJoint, recolor));
    const mesh = new THREE.Mesh(mergeGeometries(parts), painted);
    mesh.castShadow = true;
    mesh.userData.ignoreRay = true;
    for (const m of meshes) {
      if (m === joint) {
        // The joint is itself a mesh: keep it as the node, without its own drawing.
        m.geometry = new THREE.BufferGeometry();
      } else m.removeFromParent();
    }
    joint.add(mesh);
  }
}

/** The meshes without a picture that hang on `joint`, as far as the next of `joints`. */
function onJoint(joint: THREE.Object3D, joints: string[]): THREE.Mesh[] {
  const meshes: THREE.Mesh[] = [];
  const collect = (o: THREE.Object3D) => {
    if (o instanceof THREE.Mesh && !(o.material as THREE.MeshStandardMaterial).map) meshes.push(o);
    for (const c of o.children) if (!joints.includes(c.name)) collect(c);
  };
  collect(joint);
  return meshes;
}

/** The shape `src` of a mesh in the frame of its joint, its material's colour painted on it. */
function piece(src: THREE.BufferGeometry, m: THREE.Mesh, toJoint: THREE.Matrix4, recolor: Record<string, THREE.ColorRepresentation> = {}): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', src.attributes.position.clone());
  g.setAttribute('normal', src.attributes.normal.clone());
  g.applyMatrix4(toJoint.clone().multiply(m.matrixWorld));
  const mat = m.material as THREE.MeshStandardMaterial;
  const c = new THREE.Color(recolor[mat.name] ?? mat.color ?? '#ffffff');
  const colors = new Float32Array(g.attributes.position.count * 3);
  for (let i = 0; i < colors.length; i += 3) colors.set([c.r, c.g, c.b], i);
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return g;
}

/**
 * As paintJoints, but the whole model in one mesh that follows its joints: one draw call however many joints it has, and
 * each corner worked out once. What hangs on a joint in `apart` keeps a mesh of its own, so it can be hidden. The model
 * itself is not drawn: its copies are (repainted).
 */
export function paintWhole(root: THREE.Object3D, joints: string[], apart: string[]): void {
  const round = new THREE.Box3().setFromObject(root).getBoundingSphere(new THREE.Sphere());
  round.radius *= 1.2; // whatever its joints do
  paintJoints(root, apart);
  const bones = joints.filter((n) => !apart.includes(n)), paints: [string, number][] = [], parts: THREE.BufferGeometry[] = [];
  bones.forEach((name, k) => {
    const joint = root.getObjectByName(name)!, toJoint = joint.matrixWorld.clone().invert();
    for (const m of onJoint(joint, joints)) {
      const g = piece(m.geometry, m, toJoint), n = g.attributes.position.count, of = new Uint8Array(n * 4), whole = new Uint8Array(n * 4);
      for (let i = 0; i < n * 4; i += 4) [of[i], whole[i]] = [k, 255];
      g.setIndex(m.geometry.index);
      g.setAttribute('skinIndex', new THREE.BufferAttribute(of, 4));
      g.setAttribute('skinWeight', new THREE.BufferAttribute(whole, 4, true));
      parts.push(g);
      paints.push([(m.material as THREE.Material).name, n]);
      if (m === joint) {
        m.geometry = new THREE.BufferGeometry(); // the joint is itself a mesh: it stays as the node
        m.layers.disableAll();
      } else m.removeFromParent();
    }
  });
  const mesh = new THREE.SkinnedMesh(mergeGeometries(parts), inOne);
  mesh.castShadow = true;
  mesh.boundingSphere = round;
  mesh.userData = { ignoreRay: true, bones, paints };
  root.add(mesh);
}

/** Another of a model in one mesh (paintWhole), some of its materials (by name) in other colours: the shapes are shared, so it holds only its colours. */
export function repainted(root: THREE.Object3D, recolor: Record<string, THREE.ColorRepresentation>): THREE.Object3D {
  const copy = root.clone(true), mesh = copy.getObjectByProperty('isSkinnedMesh', true) as THREE.SkinnedMesh, from = mesh.geometry;
  const colors = Float32Array.from(from.attributes.color.array), { bones, paints } = mesh.userData as { bones: string[]; paints: [string, number][] };
  let at = 0;
  for (const [name, count] of paints) {
    if (recolor[name] !== undefined) {
      const c = new THREE.Color(recolor[name]);
      for (let i = at; i < at + count; i++) colors.set([c.r, c.g, c.b], i * 3);
    }
    at += count;
  }
  const g = (mesh.geometry = new THREE.BufferGeometry().setIndex(from.index));
  for (const name of ['position', 'normal', 'skinIndex', 'skinWeight']) g.setAttribute(name, from.attributes[name]);
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const own = bones.map((n) => copy.getObjectByName(n) as THREE.Bone);
  mesh.bind(new THREE.Skeleton(own, own.map(() => new THREE.Matrix4())), new THREE.Matrix4()); // each corner is in its joint's own frame
  return copy;
}
