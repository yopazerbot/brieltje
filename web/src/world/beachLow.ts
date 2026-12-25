import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { inShader, shareShape } from './beachShape';
import type { HordeBase, HordeKind } from './horde';

/**
 * The beach crew (world/beach.ts) on Low: light figures without pictures or strands of hair, each point in its own colour, as the
 * plain figures are (tools/crowd_beach.py makes the shapes, tools/beach_maps.py colours them). No more triangles and no more
 * draws than those, one small file, fetched only when the host has switched the beach crew on.
 */
const URL_GLB = '/models/crowd_beach_low.glb';

/** The shapes and the material by kind, in `kinds`' order; null for who isn't one of them (the runner). `plain`: the plain figures' material. */
export async function loadBeachLow(kinds: HordeBase['kinds'], plain: THREE.MeshStandardMaterial): Promise<(HordeKind | null)[]> {
  const gltf = await new GLTFLoader().loadAsync(URL_GLB);
  const name = (s: string) => s.replace(/_\d+$/, '').replace(/[._\s]/g, '').replace('Clavicle', 'Shoulder').toLowerCase();
  // Two looks share a shape: a point says whose it is and has a colour for either.
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: plain.roughness, metalness: 0, side: THREE.DoubleSide });
  material.onBeforeCompile = (shader, renderer) => {
    plain.onBeforeCompile(shader, renderer);
    let v = inShader(shader.vertexShader, '#include <common>', '#include <common>\nattribute vec4 aSecond;');
    v = inShader(v, '#include <color_vertex>', `#include <color_vertex>
bool bSecond = fract(aLook.w) > 0.5;
if (bSecond) vColor.rgb = aSecond.rgb;`);
    shader.vertexShader = inShader(v, 'transformed = (zSkin * vec4(transformed, 1.0)).xyz;', `transformed = (zSkin * vec4(transformed, 1.0)).xyz;
if (mod(floor(aSecond.a * 255.0 + 0.5), 4.0) == (bSecond ? 1.0 : 2.0)) transformed = vec3(0.0); // the other look's`);
  };
  material.customProgramCacheKey = () => 'zombie-skin-beach';
  return kinds.map(({ name: kind, bones }) => {
    const names = bones.map(name);
    const shapes = [`zombie_${kind}`, `zombie_${kind}_mid`].map((n) => {
      const src = gltf.scene.getObjectByName(n) as THREE.Mesh | undefined;
      if (!src) return null;
      const from = src.geometry.attributes, geo = new THREE.BufferGeometry();
      for (const [to, a] of [['position', 'position'], ['normal', 'normal'], ['color', 'color'], ['aSecond', '_second'], ['skinWeight', 'skinWeight']]) geo.setAttribute(to, from[a]);
      const map = (src.userData.bones as string[]).map((b) => Math.max(0, names.indexOf(name(b))));
      const joint = from.skinIndex, ids = new Uint8Array(joint.count * 4);
      for (let i = 0; i < joint.count; i++) for (let c = 0; c < 4; c++) ids[i * 4 + c] = map[joint.getComponent(i, c)] ?? 0;
      geo.setAttribute('skinIndex', new THREE.BufferAttribute(ids, 4));
      geo.setIndex(src.geometry.index);
      shareShape(geo, (i) => Math.round(from._second.getW(i) * 255) % 4);
      return geo;
    });
    return shapes[0] && shapes[1] ? { shapes: [shapes[0], shapes[1]], material } : null;
  });
}
