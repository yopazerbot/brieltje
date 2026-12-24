import * as THREE from 'three';
import { phone } from '../device';

/**
 * Painted brick on a model whose walls share one brick picture (the church square, world/townCentre.ts). Its picture has
 * redder and bluer bricks, and a white wall is made by a tint that undoes the picture's mean: the bricks came through it
 * pink and blue. Paint covers brick and joint alike, so where the wall's own colour is a white or a pale grey the picture
 * gives only half its light and dark. Bare brick stays as it is. Not on a phone.
 *
 * `mean`: the picture's mean colour (linear), which the walls' colours were divided by.
 */
export function paintedBrick(material: THREE.MeshStandardMaterial, mean: readonly [number, number, number]): void {
  if (phone) return;
  const before = material.onBeforeCompile;
  const key = material.customProgramCacheKey.bind(material);
  const vec = `vec3(${mean.map((v) => v.toFixed(3)).join(', ')})`;
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <alphamap_fragment>',
      `#if defined( USE_MAP ) && defined( USE_COLOR )
      {
        const vec3 pbL = vec3(0.2126, 0.7152, 0.0722);
        vec3 pbWall = diffuse * vColor.rgb * ${vec};
        float pbMax = max(pbWall.r, max(pbWall.g, pbWall.b));
        float pbClay = smoothstep(0.12, 0.35, (pbMax - min(pbWall.r, min(pbWall.g, pbWall.b))) / max(pbMax, 1e-3));
        float pbPaint = (1.0 - pbClay) * smoothstep(0.35, 0.6, dot(pbWall, pbL));
        diffuseColor.rgb = mix(diffuseColor.rgb, pbWall * mix(1.0, dot(sampledDiffuseColor.rgb, pbL) / dot(${vec}, pbL), 0.5), pbPaint);
      }
      #endif
      #include <alphamap_fragment>`,
    );
  };
  material.customProgramCacheKey = () => `${key()}|painted`;
}
