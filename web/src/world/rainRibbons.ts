import * as THREE from 'three';
import { COVER_GLSL } from './coverMap';
import { lampSpots, SLOTS } from './lampLight';
import { WASH_GLSL } from './washShader';

/**
 * The falling rain on Medium and up (world/rain.ts drives it; Low and phones keep its lines). As lines of one pixel a
 * streak was as bright and as wide at fifteen metres as at two, and hard at both ends: white needles. A real drop is two or
 * three millimetres wide and passes a point in a millisecond or two, so what an eye or a camera sees of it is a faint soft
 * streak, fainter with every metre, and rain is very many of them.
 *
 * Each streak is a ribbon of four corners turned to the eye, as wide as a drop. Where that is less than a pixel it is
 * drawn a pixel and a half wide and that much fainter, so nothing far off sparkles or breaks up. It is soft across, it
 * comes in and dies away along its length, and the ones right before the eye are wider and fainter, out of focus. Half of
 * them fall in a small box round the eye, where single streaks are seen; the others in the large box, for the depth.
 * Large drops fall faster and leave longer streaks than small ones.
 *
 * At night the street lamps light them (world/lampLight.ts, the lamps nearest the eye): the rain shows in the light under
 * a lamp, most where it falls between you and the lamp, as a drop throws the light behind it forward.
 *
 * One draw call. What is over them stops them, as in world/rain.ts.
 */

/** Metres: how wide a streak is, a large drop; how many pixels at least; its length against the lines' (world/rain.ts). */
const WIDE = 0.0026;
const PIXELS = 1.7;
const LONG = 0.75;
/** How much of the rain's strength one streak has, and how faint one gets for its distance (far rain is many behind one another). */
const STRENGTH = 0.42;
const FAINTEST = 0.4;
/** The small box round the eye is this many times smaller than the large one (whole numbers: the fall wraps in both). */
const NEAR_BOX = [3, 2, 3];
const NEAR_SHARE = 0.5;

const vertexShader = /* glsl */ `
  attribute vec3 seed;
  uniform vec3 box;
  uniform vec3 eye;
  uniform vec3 move;
  uniform vec3 moveSmall;
  uniform vec3 moveSlow;
  uniform vec3 streak;
  uniform vec3 streakSlow;
  uniform vec3 color;
  uniform vec3 lampColor;
  uniform float opacity;
  uniform float pixel;
  uniform vec4 lampSpots[ ${SLOTS} ];
  varying vec2 vAt;
  varying vec4 vLight;
  ${COVER_GLSL}
  ${WASH_GLSL}
  vec3 inBox(vec3 p, vec3 side) {
    vec3 corner = eye - side * 0.5;
    return corner + mod(p - corner, side);
  }
  void main() {
    // Three numbers of its own: near or far, large or small, how bright.
    vec3 own = fract(seed.zxy * vec3(37.31, 53.17, 91.73) + seed * 11.13);
    vec3 side = own.x < ${NEAR_SHARE.toFixed(2)} ? box / vec3(${NEAR_BOX.map((n) => n.toFixed(1)).join(', ')}) : box;
    bool small = own.y < 0.55;
    vec3 p = inBox(seed * box + (small ? moveSmall : move), side);
    p.xz += washRain(p); // a helicopter's rotor wash drives the drops under it outward (world/washShader.ts)
    vec4 c = coverOver(p.xz);
    // Not under what is over it (unknown cells: none indoors), and not in or under a tree's crown.
    float show = c.a > 0.5 ? step(c.r, p.y) * step(c.g, p.y) : 1.0 - coverAt.w;
    vec3 up = streak * ${LONG.toFixed(2)} * (small ? 0.62 : 1.0) * (0.8 + 0.4 * own.z);
    float bright = small ? 0.75 : 1.0;
    // Some drops fall slowly instead where they are under a crown: shaken from the leaves, larger, slower.
    if (fract(seed.x * 91.7 + seed.z * 13.3) < 0.3) {
      vec3 q = inBox(seed.zxy * box + moveSlow, side);
      q.xz += washRain(q);
      vec4 d = coverOver(q.xz);
      if (d.a > 0.5 && q.y < d.g && q.y > d.r) {
        p = q;
        show = 1.0;
        up = streakSlow;
        bright = 1.5;
      }
    }
    float along = position.y;
    vec3 world = p + up * along;
    world.xz += washRain(world) - washRain(p); // the tail higher, pushed less: the streak slants outward
    vec3 toEye = eye - world;
    float far = length(toEye);
    // As wide as a drop, at least so many pixels, and that much fainter; close by out of focus.
    float drop = ${WIDE.toFixed(4)} * (1.0 + smoothstep(2.0, 0.6, far));
    float wide = max(drop, pixel * far * ${PIXELS.toFixed(1)});
    vec3 across = cross(up, toEye);
    world += across / max(length(across), 1e-4) * position.x * wide * 0.5;
    float alpha = bright * ${STRENGTH.toFixed(2)} * max(${FAINTEST.toFixed(2)}, ${WIDE.toFixed(4)} / wide) * smoothstep(0.5, 2.4, far);
    // Fade out towards the box's sides and top, so drops don't pop in and out at its edges.
    vec2 off = abs(world.xz - eye.xz) / (side.xz * 0.5);
    alpha *= 1.0 - smoothstep(0.6, 1.0, max(off.x, off.y));
    alpha *= 1.0 - smoothstep(0.6, 1.0, abs(world.y - eye.y) / (side.y * 0.5));
    vec3 light = color;
    if (lampSpots[0].w > 0.0) {
      vec3 look = -toEye / max(far, 1e-3);
      float glow = 0.0;
      for (int i = 0; i < ${SLOTS}; i ++) {
        vec4 lamp = lampSpots[i];
        if (lamp.w <= 0.0) break; // the slots are filled from the first
        vec3 to = lamp.xyz - world;
        float d2 = dot(to, to);
        float d = sqrt(d2);
        // Down from the lamp's head only; brighter where the drop hangs between the eye and the lamp.
        glow += lamp.w / (d2 + 1.5) * smoothstep(0.05, 0.45, to.y / d) * (0.3 + 1.7 * pow(max(dot(look, to / d), 0.0), 5.0));
      }
      light += lampColor * min(glow, 6.0);
    }
    vAt = vec2(position.x, along);
    vLight = vec4(light, min(1.0, alpha * opacity));
    gl_Position = show > 0.5 && alpha > 0.003 ? projectionMatrix * viewMatrix * vec4(world, 1.0) : vec4(0.0, 0.0, 2.0, 1.0);
  }`;

const fragmentShader = /* glsl */ `
  varying vec2 vAt;
  varying vec4 vLight;
  void main() {
    float across = 1.0 - vAt.x * vAt.x;
    float along = smoothstep(0.0, 0.18, vAt.y) * (1.0 - smoothstep(0.3, 1.0, vAt.y));
    gl_FragColor = vec4(vLight.rgb, vLight.a * across * along);
  }`;

/** The ribbons, none yet (`setRibbons`); `uniforms` are the rain's own, shared with its lines. */
export function rainRibbons(uniforms: Record<string, THREE.IUniform>): THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial> {
  const mesh = new THREE.Mesh(new THREE.InstancedBufferGeometry(), new THREE.ShaderMaterial({
    uniforms: { ...uniforms, lampSpots, lampColor: { value: new THREE.Color(1.0, 0.66, 0.34) } },
    vertexShader, fragmentShader, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide,
  }));
  mesh.name = 'rain ribbons';
  mesh.frustumCulled = false; // round the eye, wherever it is
  mesh.visible = false;
  mesh.renderOrder = 50;
  mesh.raycast = () => {}; // never in the way of a shot
  mesh.userData.noAO = true;
  return mesh;
}

/** As many ribbons as `n`, each with a place of its own in the box. */
export function setRibbons(mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>, n: number): void {
  if ((mesh.geometry.getAttribute('seed')?.count ?? 0) === n) return;
  mesh.geometry.dispose();
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  const seed = new Float32Array(n * 3);
  for (let i = 0; i < seed.length; i++) seed[i] = Math.random();
  g.setAttribute('seed', new THREE.InstancedBufferAttribute(seed, 3));
  g.instanceCount = n;
  mesh.geometry = g;
}
