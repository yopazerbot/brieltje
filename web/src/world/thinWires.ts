import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Wires thinner than a pixel. A cable of 28 mm is one pixel wide at some 40 m; further off it only now and then fell on
 * a pixel's middle, and a line between two poles came out as a row of dashes that crawled as you moved. So a wire is
 * never drawn thinner than a pixel: the vertex shader widens it round its own middle, and it fades by as much as it was
 * widened, as a real one does with distance.
 *
 * The boards along a roof's edges, a flat roof's trim, a door's frame and a downpipe do the same (thin, thinMaterial):
 * 5 to 20 cm wide, they fell apart into white dots from some 40 m on, and seen from the air every roof had a dotted line
 * round it (25 Dec 2026).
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

/** A pixel's height for the picture being drawn now (a material's onBeforeRender). */
function measurePixel(renderer: THREE.WebGLRenderer, camera: THREE.Camera): void {
  const target = renderer.getRenderTarget();
  const high = target ? target.height : renderer.getDrawingBufferSize(size).y;
  wirePixel.value = 2 / (camera.projectionMatrix.elements[5] * Math.max(1, high));
}

/** Makes a material draw wireGeometry never thinner than a pixel. `thick`: the wire's, metres. */
export function wireMaterial(material: THREE.MeshStandardMaterial, thick: number): THREE.MeshStandardMaterial {
  material.transparent = true;
  material.depthWrite = false;
  material.userData.anyOrder = true; // dark lines, few of them over each other: world/tiles.ts may draw them in parts
  material.onBeforeRender = (renderer, _scene, camera) => measurePixel(renderer, camera);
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

/** Metres that stand for 1 in `thinOut` (16 bits a number). */
const REACH = 0.5;
/** Metres from the eye over which a roof's gutter gives way to the board behind it (thin's `behind`, thinMaterial's `near`). */
const GIVES_WAY = [58, 70] as const;
/** The gutters' zinc, which that board takes on. */
export const ZINC = '#8f9396';

/**
 * For a straight board, strip or slim box in a thinMaterial's mesh, `along` its length (a unit vector): each corner's way
 * out from the middle line of its own face (`thinOut`), by which that face is drawn a pixel wide where it shows narrower.
 * A face at a time: from the air a roof's far edge shows only its board's top, 6 cm deep and seen aslant. Null for a
 * piece that is never thin (every piece of the mesh needs the attribute). `behind`: how much of it a gutter hides close
 * by, whose colour it takes for that part once the gutter is gone.
 */
export function thin(g: THREE.BufferGeometry, along: THREE.Vector3 | null, behind = 0): THREE.BufferGeometry {
  const at = g.getAttribute('position');
  const out = new Int16Array(at.count * 4);
  if (along) {
    const normal = g.getAttribute('normal');
    const [p, n, way] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    /** Faces by the way they look: how far their corners reach across, from and to. */
    const faces = new Map<string, [number, number]>();
    const look = (i: number): string | null => {
      n.fromBufferAttribute(normal, i);
      way.crossVectors(n, along);
      return way.lengthSq() < 0.1 ? null : `${Math.round(n.x * 50)},${Math.round(n.y * 50)},${Math.round(n.z * 50)}`; // null: a board's sawn end
    };
    for (let i = 0; i < at.count; i++) {
      const face = look(i);
      if (!face) continue;
      const k = p.fromBufferAttribute(at, i).dot(way.normalize());
      const reach = faces.get(face);
      if (!reach) faces.set(face, [k, k]);
      else [reach[0], reach[1]] = [Math.min(reach[0], k), Math.max(reach[1], k)];
    }
    for (let i = 0; i < at.count; i++) {
      const face = look(i);
      if (!face) continue;
      const [low, high] = faces.get(face)!;
      const k = p.fromBufferAttribute(at, i).dot(way.normalize()) - (low + high) / 2;
      for (let q = 0; q < 3; q++) out[i * 4 + q] = Math.round((way.getComponent(q) * k * 32767) / REACH);
    }
  }
  if (behind) for (let i = 3; i < out.length; i += 4) out[i] = Math.round(behind * 32767);
  g.setAttribute('thinOut', new THREE.BufferAttribute(out, 4, true));
  return g;
}

/**
 * Makes a material draw the pieces that `thin` marked never narrower than a pixel, and as much fainter. It is drawn after
 * what is solid, so a faint line lets through what is really behind it: the wall, the roof, the sky. `near`: the whole of
 * it fades out over GIVES_WAY (a gutter, whose board shows it from there on).
 */
export function thinMaterial<T extends THREE.MeshStandardMaterial>(material: T, near = false): T {
  material.transparent = true;
  material.userData.anyOrder = true; // it hides what is behind it as a solid thing does: world/tiles.ts may draw it in parts
  const [first, drawn] = [material.onBeforeCompile, material.onBeforeRender];
  material.onBeforeRender = function (this: THREE.Material, renderer, scene, camera, geometry, object, group) {
    drawn.call(this, renderer, scene, camera, geometry, object, group);
    measurePixel(renderer, camera);
  };
  const givesWay = `smoothstep(${GIVES_WAY[0].toFixed(1)}, ${GIVES_WAY[1].toFixed(1)}, thinFar)`;
  const zinc = new THREE.Color(ZINC);
  material.onBeforeCompile = (shader, renderer) => {
    first.call(material, shader, renderer);
    shader.uniforms.wirePixel = wirePixel;
    shader.uniforms.thinNear = { value: near ? 1 : 0 };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 thinOut;\nuniform float wirePixel;\nuniform float thinNear;\nvarying float vThinCover;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        {
          vec3 thinWay = thinOut.xyz * ${REACH.toFixed(3)};
          mat4 thinView = modelViewMatrix;
          #ifdef USE_INSTANCING
            thinView = modelViewMatrix * instanceMatrix;
          #endif
          vec3 thinMid = (thinView * vec4(transformed - thinWay, 1.0)).xyz;
          float thinFar = max(0.1, -thinMid.z);
          vec3 thinOver = mat3(thinView) * thinWay;
          float thinWide = 2.0 * length(thinOver);
          float thinGrow = 1.0;
          if (thinWide > 0.002) {
            // How wide the face shows: its way across, along the picture's own way across the line it runs on.
            vec3 thinLine = cross(mat3(thinView) * normal, thinOver);
            vec3 thinAcross = cross(thinMid, thinLine);
            float thinShows = 2.0 * abs(dot(thinOver, thinAcross)) / max(1e-6, length(thinAcross));
            thinGrow = max(1.0, wirePixel * thinFar * ${LEAST.toFixed(3)} / max(thinShows, 0.1 * thinWide));
          }
          transformed += thinWay * (thinGrow - 1.0);
          vThinCover = 1.0 / thinGrow * (1.0 - thinNear * ${givesWay});
          #ifdef USE_COLOR
            vColor.rgb = mix(vColor.rgb, vec3(${zinc.r.toFixed(4)}, ${zinc.g.toFixed(4)}, ${zinc.b.toFixed(4)}), thinOut.w * ${givesWay});
          #endif
        }`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vThinCover;')
      .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.a *= vThinCover;');
  };
  const key = material.customProgramCacheKey.bind(material);
  material.customProgramCacheKey = () => `${key()}|thin`;
  return material;
}
