import * as THREE from 'three';
import { phone } from '../device';
import { snowOn, snowy } from './snowCover';

/**
 * The gutter bands and kerbs of a street model as stones laid one after the other: a dark joint every metre and a
 * shade for each stone, as the generated streets' kerbs have (world/roadDetail.ts). The model has them as one plain
 * ribbon. How far along its piece a spot lies is worked out once from the triangles, which follow the street from
 * station to station (tools/molenhoek.py `ribbon`, `riser`). A phone or tablet gets the colour alone.
 */

/** m: a stone's length */
const STONE = 1;

/** The model's bluish greys were picked against the concrete picture's old yellow (world/concreteTone.ts). */
const GREY = [1.08, 1, 0.86] as const;

const PARS = /* glsl */ `
varying vec2 vStone; // metres along its piece, the piece's own number
float stoneHash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}`;

const LOOK = /* glsl */ `
  {
    float along = vStone.x / ${STONE.toFixed(1)};
    float px = max(fwidth(along), 1e-4);
    float near = 1.0 - smoothstep(0.12, 0.4, px);
    float gap = min(fract(along), 1.0 - fract(along));
    float own = stoneHash(vec2(floor(along), floor(vStone.y + 0.5)));
    diffuseColor.rgb *= mix(1.0, 0.86 + 0.26 * own, near);
    diffuseColor.rgb *= 1.0 - 0.62 * near * clamp((0.006 - gap) / px + 0.5, 0.0, 1.0);
  }`;

/** `mesh`: a street model's edging on its own (world/streetModel.ts), placed; its material is copied. */
export function kerbStones(mesh: THREE.Mesh): void {
  const from = mesh.material as THREE.MeshStandardMaterial;
  const m = from.clone();
  m.color.setRGB(m.color.r * GREY[0], m.color.g * GREY[1], m.color.b * GREY[2]);
  mesh.material = m;
  if (phone) return void snowy(m);
  const g = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
  mesh.updateWorldMatrix(true, false);
  const pos = g.attributes.position;
  const stone = new Float32Array(pos.count * 2);
  const p = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  for (let t = 0; t + 2 < pos.count; t += 3) {
    p.forEach((v, i) => v.fromBufferAttribute(pos, t + i).applyMatrix4(mesh.matrixWorld).setY(0));
    // The way the street runs: the triangle's longest side is the strip's diagonal; the next one lies along the street.
    const sides = [0, 1, 2].map((i) => ({ i, d: p[(i + 1) % 3].clone().sub(p[i]) })).sort((a, b) => b.d.length() - a.d.length());
    const way = sides[1].d;
    // The same way round for both triangles of a piece, and for its neighbours.
    if (way.x < 0 || (way.x === 0 && way.z < 0)) way.negate();
    if (way.lengthSq() < 1e-6) continue;
    way.normalize();
    const s = p.map((v) => v.dot(way));
    const least = Math.min(...s);
    const piece = Math.round((p[0].x + p[1].x + p[2].x) / 6) * 1.7 + Math.round((p[0].z + p[1].z + p[2].z) / 6);
    s.forEach((v, i) => stone.set([v - least, Math.round(piece)], (t + i) * 2));
  }
  g.setAttribute('stone', new THREE.BufferAttribute(stone, 2));
  mesh.geometry = g;

  const before = from.onBeforeCompile;
  const key = from.customProgramCacheKey();
  m.onBeforeCompile = (shader, renderer) => {
    before.call(m, shader, renderer);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 stone;\nvarying vec2 vStone;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvStone = stone;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${PARS}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${LOOK}`);
    snowOn(shader); // the stones' tops go white with the street beside them (world/snowCover.ts)
  };
  m.customProgramCacheKey = () => `${key}|kerb-stones`;
}
