import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { Prism, Ring } from './houseData';
import { sharedTexture } from './houseMeshes';
import { useStreaks } from './rainStreaks';
import { toneRoofGeometry } from './roofTone';
import { toneBrickGeometry } from './brickTone';
import { paintedBrick } from './paintedBrick';

/**
 * The houses round Smetlede's church square and along the street to the school: our own Blender models
 * (tools/town/town.py, from tools/town/houses.json), in place of the blocks the open data gives them.
 * Those blocks stay for walking and driving into; the model names their outlines (`replaces`), so the
 * village leaves them out of the drawing, and brings blocks of its own for what is new (bollards,
 * planters, benches, the chip shop's counter and annex, the bus shelter, the beds and notice boards by the
 * church).
 *
 * A light shade is baked: the model's colours per vertex carry each surface's colour times a soft contact
 * shadow and the sun's shadow under eaves and in reveals, worked out in Blender. So it needs no real-time
 * shadow (it neither casts into nor samples the sun's shadow map, which only covers the house anyway). Its
 * normals are kept (as bytes): the ambient occlusion on High reads them, and took the houses for fully
 * shaded without them.
 *
 * Draw calls: eight near (brick, render, roof tiles, trim, the shrubs' leaves, glass, the bus shelter's clear glass,
 * drawn see-through after the rest, and the rain's streaks under the sills, world/rainStreaks.ts), two more for the
 * café's door leaves and ground-floor glass (drawn only from 60 m off, world/keet.ts), three far. Within FAR m of the
 * square (230, from the model) the full copy is drawn; beyond it a simple copy of the same volumes,
 * the windows as dark patches; beyond the village's draw distance nothing (the tiles hide it).
 *
 * Textures: town_brick and town_roof (Poly Haven, CC0; tools/town/textures.py), fetched with the
 * model once the village loads; the render takes the game's plaster texture.
 */

/** Metres per texture tile (the UVs are in metres). */
const TILE: Record<string, number> = { town_brick: 1.4, town_roof: 3.6, plaster: 3.2 };
/** The model stores its vertex colours divided by this (painted brick is lighter than the brick texture's mean). */
const COLOR_SCALE = 1.6;
/** town_brick's mean colour, linear (tools/town/town.py TEXMEAN) */
const BRICK_MEAN = [0.891, 0.728, 0.626] as const;

/** The game's textures (world/houseMeshes.ts), fetched once for the town and the rest: at the town's tile size. */
function texture(name: string, kind: 'color' | 'normal' | 'rough', renderer: THREE.WebGLRenderer): THREE.Texture {
  return sharedTexture(name, kind, renderer, TILE[name] ?? 2);
}

function material(name: string, extras: { texture?: string; normalScale?: number; roughness?: number }, renderer: THREE.WebGLRenderer): THREE.Material {
  const glass = name.endsWith('glass');
  if (name.endsWith('clear')) {
    // Clear glass (the bus shelter's): see-through, both sides, behind everything solid.
    return new THREE.MeshStandardMaterial({
      color: new THREE.Color(COLOR_SCALE, COLOR_SCALE, COLOR_SCALE),
      vertexColors: true,
      roughness: 0.05,
      metalness: 0.1,
      envMapIntensity: 1.6,
      transparent: true,
      opacity: 0.2,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
  }
  const m = new THREE.MeshStandardMaterial({
    color: new THREE.Color(COLOR_SCALE, COLOR_SCALE, COLOR_SCALE),
    vertexColors: true,
    roughness: glass ? 0.06 : (extras.roughness ?? 0.85),
    metalness: glass ? 0.1 : 0,
    envMapIntensity: glass ? 1.6 : 1,
  });
  if (extras.texture) {
    m.map = texture(extras.texture, 'color', renderer);
    m.normalMap = texture(extras.texture, 'normal', renderer);
    m.normalScale.setScalar(extras.normalScale ?? 1);
    m.roughnessMap = texture(extras.texture, 'rough', renderer);
    m.roughness = 1;
  }
  if (extras.texture === 'town_brick') paintedBrick(m, BRICK_MEAN);
  return m;
}

/**
 * The town's houses on their spot. The returned object carries `landmark: 'town'`, the outlines it replaces
 * (`replaces`, Ring[]) and its new blocks for walking into (`blocks`, Prism[] in the game's heights).
 */
export async function loadTown(renderer: THREE.WebGLRenderer, ground: (x: number, z: number) => number): Promise<THREE.Object3D> {
  const gltf = await new GLTFLoader().loadAsync('/models/town.glb');
  const scene = gltf.scene;
  const root = scene.children.find((o) => o.userData.origin) ?? scene;
  const [ox, oz] = root.userData.origin as [number, number];
  scene.position.set(ox, ground(ox, oz), oz);
  const near = new THREE.Group();
  const far = new THREE.Group();
  const shared = new Map<string, THREE.Material>();
  for (const mesh of [...root.children] as THREE.Mesh[]) {
    if (!mesh.isMesh) continue;
    const name = mesh.name;
    const key = name.replace(/^(near|far)_/, '');
    if (key === 'streaks') {
      // The rain's streaks under the sills, drawn over the walls (world/rainStreaks.ts).
      (mesh.material as THREE.Material).dispose();
      useStreaks(mesh, COLOR_SCALE);
      near.add(mesh);
      continue;
    }
    const mat = shared.get(name) ?? material(key, (mesh.material as THREE.Material).userData, renderer);
    // The café's ground-floor door leaves and window glass (tools/town/town.py `walkin`): near it the walk-in
    // (world/walkIn.ts) draws its own doors and panes in their place.
    if (name.startsWith('near_shut_')) mat.userData.shut = true;
    if (name.startsWith('near_corner_')) mat.userData.corner = true; // the same of the corner café (world/cafeRooms.ts)
    shared.set(name, mat);
    (mesh.material as THREE.Material).dispose();
    mesh.material = mat;
    mesh.castShadow = mesh.receiveShadow = false;
    if (!mesh.geometry.getAttribute('normal')) mesh.geometry.computeVertexNormals(); // an older model without normals
    if (key === 'roof') toneRoofGeometry(mesh.geometry, mesh.updateMatrix() ?? mesh.matrix); // clay reds as on the street (world/roofTone.ts)
    if (key === 'brick') toneBrickGeometry(mesh.geometry, COLOR_SCALE, BRICK_MEAN, 0.65); // and the walls (world/brickTone.ts)
    // Shots and other rays take the near copy, however far: its hidden far copy's walls have no openings, and stood in
    // front of the café's windows (world/rayShown.ts looks at the mesh's own visibility, not its LOD's).
    if (name.startsWith('far_')) mesh.userData.ignoreRay = true;
    (name.startsWith('far_') ? far : near).add(mesh);
  }
  const lod = new THREE.LOD();
  lod.addLevel(near, 0);
  lod.addLevel(far, (root.userData.far as number | undefined) ?? 230);
  root.add(lod);
  scene.userData.landmark = 'town';
  scene.userData.replaces = JSON.parse((root.userData.replaces as string | undefined) ?? '[]') as Ring[];
  const solids = JSON.parse((root.userData.solids as string | undefined) ?? '[]') as [Ring, number][];
  scene.userData.blocks = solids.map(([ring, h]): Prism => {
    const g = Math.min(...ring.map(([x, z]) => ground(x, z)));
    return { m: 'concrete', y0: g - 0.2, y1: g + h, p: [ring], n: 'town' };
  });
  // Its own trees (the young tree in its island by the church), drawn as the village's trees with their season
  // (main.ts takes the models' `trees`), standing on the ground here.
  const trees = JSON.parse((root.userData.trees as string | undefined) ?? '[]') as { x: number; z: number; h: number; r: number; k?: number }[];
  scene.userData.trees = trees.map((t) => ({ ...t, y: ground(t.x, t.z) }));
  return scene;
}
