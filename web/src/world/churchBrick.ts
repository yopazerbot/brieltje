import type * as THREE from 'three';

/**
 * The church's brick (tools/church.py church_brick, its tint in world/modelTints.ts), as on Yoshi's photos of
 * 5 November: the tower a shade darker and browner than the nave (older, more weathered brick), and the bricks
 * not all one colour, some more orange, some browner, now and then a dark burnt one. Without a new export of the
 * model (that would lose its light layout and bake): in the material's shader, from the model's own frame and
 * the texture's own courses. No dirt, no green: only the brick's colour.
 */

/**
 * The tower's box in the model's frame (glTF: x along the church, y up, z across): its walls, cornices and gables,
 * from tools/church.py (TW_X0, TW_X1, TW_HW). Below 6.5 m the box stops at the tower's face, where the calvary
 * chapel's walls meet it; above, it takes the cornices' overhang.
 */
const TOWER = /* glsl */ `
  float cbTower = step(-18.45, vChurchP.x) * step(vChurchP.x, -13.45)
    * step(abs(vChurchP.z), vChurchP.y > 6.5 ? 2.45 : 2.27);`;

/**
 * The bricks of the texture (tools/textures.py standard_brick, nb_brick): a tile holds 8 bricks across and 27
 * courses up, every other course shifted half a brick (the odd ones counted from v = 0, as the texture is stored
 * upside down). Each brick gets a shade of its own; it fades where a brick is under about two pixels.
 */
const BRICKS = /* glsl */ `
  vec2 cbU = vMapUv * vec2(8.0, 27.0);
  float cbCourse = floor(cbU.y);
  vec2 cbCell = vec2(floor(cbU.x + 0.5 * mod(cbCourse, 2.0)), cbCourse);
  float cbSharp = 1.0 - smoothstep(0.3, 0.6, max(fwidth(cbU.x), fwidth(cbU.y)));
  float cbA = cbHash(cbCell);
  float cbB = cbHash(cbCell + 53.7);
  // Between a more orange and a browner brick, and one in twenty-five a dark burnt one.
  vec3 cbTone = mix(vec3(1.07, 1.03, 0.95), vec3(0.88, 0.85, 0.86), cbA);
  if (cbB > 0.96) cbTone *= vec3(0.72, 0.68, 0.7);
  diffuseColor.rgb *= mix(vec3(1.0), cbTone, cbSharp);`;

export function churchBrick(root: THREE.Object3D): void {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    const m = mesh.material as THREE.MeshStandardMaterial | undefined;
    // By the mesh's name: the material is already the game's tinted one (main.ts gameTextures), which has none.
    if (!mesh.isMesh || mesh.name !== 'church_brick' || !m || m.userData.churchBrick) return;
    m.userData.churchBrick = true;
    const before = m.onBeforeCompile;
    const key = m.customProgramCacheKey.bind(m);
    m.onBeforeCompile = (shader, renderer) => {
      before.call(m, shader, renderer);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vChurchP;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvChurchP = transformed;');
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
varying vec3 vChurchP;
float cbHash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
  {
    ${TOWER}
    diffuseColor.rgb *= mix(vec3(1.0), vec3(0.66, 0.64, 0.66), cbTower);
    #ifdef USE_MAP
    ${BRICKS}
    #endif
  }`,
        );
    };
    m.customProgramCacheKey = () => `${key()}|churchBrick`;
    m.needsUpdate = true;
  });
}
