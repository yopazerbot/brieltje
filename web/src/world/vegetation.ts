import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * One connected canopy, with broad branch lobes and, on the full shape, smaller clusters of leaves on
 * them, with dips between: the outline breaks up into clusters instead of a smooth ball. Lighter
 * underneath than before (the sky's light comes through and between the leaves).
 */
export function treeCrown(seed: number, simple = false): THREE.BufferGeometry {
  let state = seed;
  const random = () => ((state = (state * 16807) % 2147483647) / 2147483647);
  const phase = random() * Math.PI * 2;
  const lobes = Array.from({ length: 7 }, (_, i) => {
    const a = phase + i * 2.39996;
    const y = -0.3 + random() * 1.05;
    const r = Math.sqrt(1 - y * y);
    return new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
  });
  // Clusters of leaves, about 20 degrees across, all over: only the full shape has the corners to show them.
  const clusters = Array.from({ length: simple ? 0 : 22 }, () => {
    const y = random() * 1.7 - 0.85;
    const a = random() * Math.PI * 2;
    const r = Math.sqrt(1 - y * y);
    return new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
  });
  // 980 triangles near, 180 far: no more than the old compound crowns.
  const source = new THREE.IcosahedronGeometry(1, simple ? 2 : 6);
  source.deleteAttribute('uv');
  source.deleteAttribute('normal');
  const geometry = mergeVertices(source);
  source.dispose();
  const pos = geometry.getAttribute('position');
  const colors = new Float32Array(pos.count * 3);
  const direction = new THREE.Vector3();
  const light = new THREE.Color('#677748');
  const dark = new THREE.Color('#2f4426');
  const color = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    direction.fromBufferAttribute(pos, i).normalize();
    let radius = 0.73;
    for (const lobe of lobes) radius += 0.19 * Math.pow(Math.max(0, direction.dot(lobe)), 7);
    let cluster = 0;
    for (const c of clusters) cluster = Math.max(cluster, Math.pow(Math.max(0, direction.dot(c)), 40));
    // Clusters stand out a little; between them the surface dips back towards the branches.
    radius += clusters.length ? 0.06 * cluster - 0.025 : 0;
    radius += 0.045 * Math.sin(direction.x * 5 + phase) * Math.sin(direction.z * 4 - phase);
    // Unequal shoulders and a tapered lower crown leave visible branch structure, not a ball on a pole.
    const lower = direction.y < -0.25 ? 1 + (direction.y + 0.25) * 0.18 : 1;
    const x = direction.x * radius * lower * 1.23;
    const y = direction.y * radius * 1.04 + 0.035 * Math.sin(direction.x * 3 + phase);
    const z = direction.z * radius * lower * 1.15;
    pos.setXYZ(i, x, y, z);
    // Darker deep in the dips, lighter on the clusters; underneath not as dark as before: the sky's light
    // comes through and between the leaves.
    const sky = THREE.MathUtils.smoothstep(direction.y, -0.8, 0.85);
    const patch = 0.96 + 0.04 * Math.sin(direction.x * 4 + direction.z * 3 + phase);
    const depth = clusters.length ? 0.88 + 0.16 * cluster : 1;
    color.copy(dark).lerp(light, 0.42 + sky * 0.58).multiplyScalar(patch * depth);
    colors.set([color.r, color.g, color.b], i * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

/** m: how far a tree's crown reaches from its trunk, whole (the laser scan's crown radius stops at 4.5 m: a tall tree's is wider). */
export const wholeCrown = (t: { h: number; r: number }): number => Math.min(7, Math.max(t.r, t.h * 0.26));

/**
 * How a tree stands as Low draws it, all by its place, so that it looks the same whichever tile or file it comes in: which of
 * the three shapes, and the copy of its crown and of its trunk. `crownR`: m from its trunk to its crown's side.
 */
export function smoothTree(t: { x: number; y: number; z: number; h: number }, crownR: number): { shape: number; crown: THREE.Matrix4; trunk: THREE.Matrix4 } {
  // A tall tree's crown is most of its height and wide (the woods' oaks, beeches and poplars of
  // 20 to 25 m start branching at a third of it). Trees up to about 15 m hardly change.
  const crownH = Math.min(t.h * 0.75, Math.max(crownR * 2.2, t.h * 0.6));
  const turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), (t.x * 7.3 + t.z * 3.1) % (Math.PI * 2));
  // Each crown its own: a little wider one way than the other, taller or flatter, leaning a few
  // degrees, all from its place (three shapes turned and stretched read as many).
  const h = (n: number) => {
    const v = Math.sin(t.x * (12.9898 + n) + t.z * (78.233 - n)) * 43758.5453;
    return v - Math.floor(v);
  };
  const lean = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(Math.cos(h(4) * 6.283), 0, Math.sin(h(4) * 6.283)), (h(3) - 0.5) * 0.14).multiply(turn);
  const size = new THREE.Vector3(crownR * (0.88 + 0.24 * h(1)), crownH * 0.6 * (0.9 + 0.2 * h(5)), crownR * (0.88 + 0.24 * h(2)));
  const girth = Math.max(1, t.h / 6.5); // a 25 m trunk about 75 cm across at the foot
  return {
    shape: Math.abs(Math.round(t.x * 7 + t.z * 13)) % 3,
    crown: new THREE.Matrix4().compose(new THREE.Vector3(t.x, t.y + t.h - crownH * 0.55, t.z), lean, size),
    trunk: new THREE.Matrix4().compose(new THREE.Vector3(t.x, t.y, t.z), turn, new THREE.Vector3(girth, t.h - crownH * 0.6, girth)),
  };
}

/**
 * A flared foot, a trunk that leans and bends a little (each tree is turned its own way, so they lean every
 * which way), two tapering forks into the crown and a lower bough below it, all in the same bark draw: 60 triangles.
 * `coarse` (Low and phones): the trunk alone, with five sides in two lengths, 20 triangles.
 */
export function treeTrunk(coarse = false): THREE.BufferGeometry {
  // Open: the foot stands in the ground and the top in the crown.
  const stem = new THREE.CylinderGeometry(0.035, 0.1, 1, coarse ? 5 : 7, coarse ? 2 : 3, true).translate(0, 0.5, 0);
  const pos = stem.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const flare = 1 + 0.3 * Math.pow(1 - y, 6);
    pos.setXYZ(i, pos.getX(i) * flare + 0.07 * Math.sin(y * 2.5) * y + 0.045 * y * y,
      y, pos.getZ(i) * flare + 0.035 * Math.sin(y * 4) * y);
  }
  stem.computeVertexNormals();
  const parts = [stem];
  const bough = (a: THREE.Vector3, b: THREE.Vector3, r0: number, r1: number) => {
    const branch = new THREE.CylinderGeometry(r1, r0, a.distanceTo(b), 3, 1, true);
    branch.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()));
    branch.translate(...a.clone().add(b).multiplyScalar(0.5).toArray());
    parts.push(branch);
  };
  if (!coarse) {
    for (const sign of [-1, 1]) bough(new THREE.Vector3(0.05, 0.58 + sign * 0.05, 0), new THREE.Vector3(sign * 0.65, 1.12, sign * 0.22), 0.045, 0.012);
    bough(new THREE.Vector3(0.03, 0.44, 0), new THREE.Vector3(-0.2, 0.74, 0.55), 0.03, 0.008);
  }
  const geometry = mergeGeometries(parts);
  parts.forEach((part) => part.dispose());
  const vertices = geometry.getAttribute('position');
  const colors = new Float32Array(vertices.count * 3);
  for (let i = 0; i < vertices.count; i++) {
    const shade = 1 - 0.5 * THREE.MathUtils.smoothstep(vertices.getY(i), 0.3, 1.1);
    colors.fill(shade, i * 3, i * 3 + 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geometry;
}
