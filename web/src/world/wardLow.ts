import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { inShader, shareShape } from './beachShape';
import type { HordeBase, HordeKind } from './horde';

/**
 * The night shift (world/ward.ts) on Low: light figures without pictures or strands of hair, each point in its own colour, as the
 * plain figures are (tools/crowd_ward.py makes the shapes, tools/ward_maps.py colours them). No more triangles and no more draws
 * than those, one small file, fetched during the wave before theirs.
 */
const URL_GLB = '/models/crowd_ward_low.glb';

/** The shapes and the material by kind, in `kinds`' order; null for who isn't one of them (the runner). `plain`: the plain figures' material. */
export async function loadWardLow(kinds: HordeBase['kinds'], plain: THREE.MeshStandardMaterial, blood: { value: number }): Promise<(HordeKind | null)[]> {
  const gltf = await new GLTFLoader().loadAsync(URL_GLB);
  const name = (s: string) => s.replace(/_\d+$/, '').replace(/[._\s]/g, '').replace('Clavicle', 'Shoulder').toLowerCase();
  // Two looks share a shape: a point says whose it is and has a colour for either, and how stained it is on each (of 15, times 16).
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: plain.roughness, metalness: 0, side: THREE.DoubleSide });
  material.userData.colorAlpha = true; // the fourth number says how stained a point is (web/leanThree.ts)
  material.onBeforeCompile = (shader, renderer) => {
    plain.onBeforeCompile(shader, renderer);
    shader.uniforms.uBlood = blood;
    let v = inShader(shader.vertexShader, '#include <common>', '#include <common>\nattribute vec4 aSecond;\nuniform float uBlood;');
    v = inShader(v, '#include <color_vertex>', `#include <color_vertex>
bool bSecond = fract(aLook.w) > 0.5;
float bFlags = floor(aSecond.a * 255.0 + 0.5), nStain = bSecond ? floor(bFlags / 16.0) / 15.0 : color.a;
if (bSecond) vColor.rgb = aSecond.rgb;
vec3 nMuck = mix(vec3(0.085, 0.052, 0.024), vec3(0.150, 0.215, 0.040), step(0.5, fract(position.y * 2.3 + position.x * 1.7 + 0.2)));
vColor.rgb = mix(vColor.rgb, mix(nMuck, vec3(0.120, 0.012, 0.010), uBlood), nStain);
vColor.a = 1.0;`);
    shader.vertexShader = inShader(v, 'transformed = (zSkin * vec4(transformed, 1.0)).xyz;', `transformed = (zSkin * vec4(transformed, 1.0)).xyz;
if (mod(floor(aSecond.a * 255.0 + 0.5), 4.0) == (bSecond ? 1.0 : 2.0)) transformed = vec3(0.0); // the other look's`);
  };
  material.customProgramCacheKey = () => 'zombie-skin-ward';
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
