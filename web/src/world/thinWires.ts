import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Wires thinner than a pixel. A cable of 28 mm is one pixel wide at some 40 m; further off it only now and then fell on
 * a pixel's middle, and a line between two poles came out as a row of dashes that crawled as you moved. So a wire is
 * never drawn thinner than a pixel: the vertex shader widens it round its own middle, and it fades by as much as it was
 * widened, as a real one does with distance.
 */

/** GLSL uniform: how high one pixel is a metre from the eye, in metres. Set for the picture being drawn. */
const wirePixel = { value: 0.002 };
const size = new THREE.Vector2();
/** The least a wire is drawn, in pixels: a little over one, or a slanting one still drops a pixel here and there. */
const LEAST = 1.15;

/** A wire `thick` metres across through `pts`, straight between them; each corner knows its way out from the middle (`wireOut`). */
export function wireGeometry(pts: THREE.Vector3[], thick: number): THREE.BufferGeometry {
  const along = new THREE.Vector3(1, 0, 0);
  const d = new THREE.Vector3();
  const q = new THREE.Quaternion();
  const parts: THREE.BufferGeometry[] = [];
  for (let k = 0; k + 1 < pts.length; k++) {
    d.subVectors(pts[k + 1], pts[k]);
    const long = d.length();
    if (long < 1e-6) continue;
    q.setFromUnitVectors(along, d.divideScalar(long));
    const g = new THREE.BoxGeometry(long, thick, thick);
    const at = g.getAttribute('position');
    const out = new Float32Array(at.count * 3);
    const v = new THREE.Vector3();
    for (let i = 0; i < at.count; i++) v.set(0, at.getY(i), at.getZ(i)).applyQuaternion(q).toArray(out, i * 3);
    g.setAttribute('wireOut', new THREE.BufferAttribute(out, 3));
    g.applyQuaternion(q);
    g.translate((pts[k].x + pts[k + 1].x) / 2, (pts[k].y + pts[k + 1].y) / 2, (pts[k].z + pts[k + 1].z) / 2);
    parts.push(g);
  }
  const whole = mergeGeometries(parts);
  for (const g of parts) g.dispose();
  return whole;
}

/** Makes a material draw wireGeometry never thinner than a pixel. `thick`: the wire's, metres. */
export function wireMaterial(material: THREE.MeshStandardMaterial, thick: number): THREE.MeshStandardMaterial {
  material.transparent = true;
  material.depthWrite = false;
  material.onBeforeRender = (renderer, _scene, camera) => {
    const target = renderer.getRenderTarget();
    const high = target ? target.height : renderer.getDrawingBufferSize(size).y;
    wirePixel.value = 2 / (camera.projectionMatrix.elements[5] * Math.max(1, high));
  };
  material.onBeforeCompile = (shader) => {
    shader.uniforms.wirePixel = wirePixel;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 wireOut;\nuniform float wirePixel;\nvarying float vWireCover;')
      .replace(
        '#include <begin_vertex>',
        `vec3 wireMid = position - wireOut;
        float wireFar = max(0.1, -(modelViewMatrix * vec4(wireMid, 1.0)).z);
        float wireGrow = max(1.0, wirePixel * wireFar * ${(LEAST / thick).toFixed(3)});
        vec3 transformed = wireMid + wireOut * wireGrow;
        vWireCover = 1.0 / wireGrow;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vWireCover;')
      .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.a *= vWireCover;');
  };
  material.customProgramCacheKey = () => `thinWire|${thick}`;
  return material;
}
