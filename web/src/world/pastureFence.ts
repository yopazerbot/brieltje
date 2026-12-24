import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Prism } from './houseData';
import { board } from './houseTrim';
import { softCut } from './softCut';

/**
 * The fences round the pastures (tools/pasture_fences.mjs puts them in the village's data, a block with `w`): three
 * strands of galvanised wire from post to post, and a tubular steel gate. The posts are the village's own
 * (world/surroundings.ts buildPosts). A block like any fence: you hop over it, a car goes through the wires.
 */
const WIRES = [0.36, 0.71, 1.06]; // m over the ground
let wires: THREE.Material | null = null;

/** The wires, in a picture one metre high that repeats: the top one lies 6 cm over the metre. */
export function strandMaterial(): THREE.Material {
  if (wires) return wires;
  const c = document.createElement('canvas');
  c.width = 4;
  c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff';
  for (const y of WIRES) g.fillRect(0, 256 - Math.round((y % 1) * 256), 4, 2);
  const alpha = new THREE.CanvasTexture(c);
  alpha.wrapS = alpha.wrapT = THREE.RepeatWrapping;
  alpha.anisotropy = 4;
  // A low cut: on Low, which cuts instead of blending, a wire stays a pixel wide to some 35 m instead of 8.
  const m = new THREE.MeshStandardMaterial({ color: '#a2a5a2', alphaMap: alpha, alphaTest: 0.12, roughness: 0.6, metalness: 0.15 });
  // A wire is round: from any side it shows something of its lit top. Lit as the flat block it is drawn on, its shaded
  // side was the very green of the grass behind it, posts without a fence.
  m.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
	normal = normalize( ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz + 0.6 * normalize( vViewPosition ) );`);
  };
  m.customProgramCacheKey = () => 'strand';
  wires = softCut(m, 'veil');
  return wires;
}

export const gateMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.55 });
const STEEL = new THREE.Color('#a4a9ab');
const TUBE = 0.042;

/** A gate over its block's line: five rails, closer together at the foot, two uprights and a brace; it follows the slope. */
export function gateGeometry(p: Prism, groundAt: (x: number, z: number) => number): THREE.BufferGeometry {
  const r = p.p[0];
  const a = [(r[0][0] + r[3][0]) / 2, (r[0][1] + r[3][1]) / 2];
  const b = [(r[1][0] + r[2][0]) / 2, (r[1][1] + r[2][1]) / 2];
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const [ya, yb] = [groundAt(a[0], a[1]), groundAt(b[0], b[1])];
  const at = (s: number, y: number) => new THREE.Vector3(a[0] + (b[0] - a[0]) * (s / length), ya + (yb - ya) * (s / length) + y, a[1] + (b[1] - a[1]) * (s / length));
  const n = new THREE.Vector3(-(b[1] - a[1]) / length, 0, (b[0] - a[0]) / length);
  const [from, to] = [0.12, length - 0.12]; // the hinges and the latch, a hand from the posts
  const tube = (p0: THREE.Vector3, p1: THREE.Vector3, w = TUBE) => board(p0, p1, n, w, w, STEEL);
  const rails = [0.2, 0.37, 0.56, 0.79, 1.08];
  return mergeGeometries([
    ...rails.map((y) => tube(at(from, y), at(to, y))),
    ...[from, to].map((s) => tube(at(s, rails[0]), at(s, rails[4]))),
    tube(at(from, rails[0]), at(to * 0.55, rails[4]), 0.03),
    ...[[0, rails[1]], [0, rails[4]], [length, rails[3]]].map(([s, y]) => tube(at(s, y), at(s ? to : from, y), 0.03)),
  ]);
}
