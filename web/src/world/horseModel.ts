import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { keptFile } from './keptFile';

/**
 * The horse's model (horse.glb), fetched once for the herd (world/horses.ts) and Sinterklaas's grey
 * (world/sinterklaas.ts). Each gets a copy of its own to paint and pose; the copies share the model's
 * shapes until they are painted.
 */
const horse = keptFile(() => new GLTFLoader().loadAsync('/models/horse.glb'));
const copy = (gltf: GLTF): THREE.Object3D => gltf.scene.clone(true);
/** Fails when it can't be fetched now (world/keptFile.ts). */
export const horseModel = (): Promise<THREE.Object3D> => horse.now().then(copy);
/** Once it can be had, also when the first try failed. */
export const horseInTime = (): Promise<THREE.Object3D> => horse.when().then(copy);
