import * as THREE from 'three';
import { COVER_GLSL, coverUniforms, type CoverMap } from './coverMap';
import { slant } from './shelterMap';
import { windAt } from './wind';

/**
 * Falling snow (world/weather.ts turns it on), round the eye like the rain (world/rain.ts): flakes drifting down
 * slowly, swaying, each its own way. One draw call of points: each flake has a fixed spot in a box that moves with the
 * eye, the vertex shader lets it fall and sway and wraps it round the box, so the flakes keep their place in the world
 * as you walk through them. As the big games do it there are three boxes, one in the other: a few flakes right before
 * your eyes, ragged ones that turn over as they fall; a thick fall round you; and far off the fine rest, faint, one
 * behind another, which is what makes the air white. On Low and on phones only the middle one, and fewer.
 *
 * The air turns as it goes, so flakes near each other swerve together, and the wind (world/wind.ts) carries them. A
 * flake is lit by the whole sky: light before a wall, no lighter than the clouds before the clouds. They stop at what is
 * over them (world/coverMap.ts: roofs, canopies, shelters; fewer under a tree's crown), so from indoors the snow is seen
 * falling outside the windows. Snow makes no sound of its own: the world goes quieter (world/ambience.ts,
 * world/birdsong.ts).
 */

/** The boxes, from far to near: metres across (x, z) and high (y), a flake's size (m: the smallest, and how much more the biggest), and what share of the flakes. */
const BOXES = [
  { wide: 84, high: 28, size: [0.015, 0.016], share: 0.44 },
  { wide: 28, high: 14, size: [0.009, 0.019], share: 0.42 },
  { wide: 10.5, high: 7, size: [0.006, 0.011], share: 0.14 },
] as const;
/** On Low and on phones: bigger ones, so the few there are still read as snow. */
const PLAIN = { wide: 28, high: 14, size: [0.018, 0.022] } as const;
/** Metres a second the flakes fall. */
const SPEED = 1.15;
/** The fall wraps round after this many metres: a whole number of boxes down at each of the four speeds. Sideways: the widest box. */
const WRAP = 1344;
const ACROSS = 84;
/** How much of the wind's speed the flakes drift sideways with. */
const CARRY = 0.4;

const vertexShader = /* glsl */ `
  attribute vec4 seed; // its spot in the box, and which box (the whole part) with a number of its own
  uniform vec4 boxes[3]; // across, high, a flake's size and how much more
  uniform vec3 eye;
  uniform float fall;
  uniform vec2 drift;
  uniform float time;
  uniform float scale;
  varying float vAlpha;
  varying float vLit;
  varying vec4 vShape; // how far it has turned (cos, sin), how flat it is seen, how big (pixels)
  varying vec2 vLumps;
  ${COVER_GLSL}
  void main() {
    vec4 b = boxes[int(seed.w)];
    float own = fract(seed.w);
    float k = own * 6.2832;
    vec3 box = b.xyx;
    // The flake's place, falling and swaying (each its own pace), carried by the wind, wrapped into the box round the eye.
    vec3 p = seed.xyz * box;
    p.y -= fall * (0.75 + 0.125 * floor(fract(own * 13.7) * 4.0)); // four speeds
    float loose = min(1.0, b.x / 28.0);
    p.x += (sin(time * (0.5 + 0.3 * fract(own * 7.1)) + k) * 0.6 + sin(time * (2.1 + 1.7 * fract(own * 3.7)) + k * 3.0) * 0.07) * loose + drift.x;
    p.z += (cos(time * (0.4 + 0.3 * fract(own * 5.3)) + k * 1.7) * 0.5 + cos(time * (1.9 + 1.5 * fract(own * 9.7)) + k * 2.0) * 0.07) * loose + drift.y;
    vec3 corner = eye - box * 0.5;
    vec3 world = corner + mod(p - corner, box);
    // Fade out towards the box's sides and top, so flakes don't pop in and out at its edges.
    vec2 off = abs(world.xz - eye.xz) / (box.xz * 0.5);
    float edge = 1.0 - smoothstep(0.7, 1.0, max(off.x, off.y));
    edge *= 1.0 - smoothstep(0.7, 1.0, abs(world.y - eye.y) / (box.y * 0.5));
    // The air turns as it goes: those near each other swerve together.
    float u = world.x * 0.23 + world.z * 0.14 + time * 0.37;
    float v = world.z * 0.26 - world.x * 0.12 + world.y * 0.31 - time * 0.29;
    world += vec3(sin(u) + 0.5 * sin(v * 2.1 + 1.3), 0.4 * sin(u * 1.7 + v), cos(v) + 0.5 * cos(u * 1.9 + 0.7)) * 0.42 * loose;
    // Not under what is over it (world/coverMap.ts; unknown cells: none indoors); under a crown fewer get through.
    vec4 c = coverOver(world.xz);
    float show = c.a > 0.5 ? step(c.r, world.y) : 1.0 - coverAt.w;
    if (c.a > 0.5 && world.y < c.g && fract(own * 41.3) > 0.35) show = 0.0;
    vec4 view = viewMatrix * vec4(world, 1.0);
    float away = max(0.05, -view.z);
    float r = fract(own * 3.1);
    float size = (b.z + b.w * r * r) * scale / away; // most of them small
    // Under a pixel and a half it stays that, fainter (a smaller dot would flicker); right before the eye it is a blur.
    vAlpha = edge * clamp(size / 1.7, 0.12, 1.0) * exp(-0.018 * away) * smoothstep(0.18, 0.9, away);
    vLit = 0.72 + 0.4 * fract(own * 23.9);
    float turn = k * 5.0 + time * (fract(own * 17.3) - 0.5) * 3.0;
    vShape = vec4(cos(turn), sin(turn), 0.55 + 0.45 * abs(cos(time * (0.7 + 1.6 * fract(own * 29.1)) + k)), size);
    vLumps = vec2(fract(own * 51.7), fract(own * 67.1)) * 2.0 - 1.0;
    gl_PointSize = clamp(size * 1.35, 1.7, 34.0); // its ragged edge too
    gl_Position = show > 0.5 && vAlpha > 0.01 ? projectionMatrix * view : vec4(0.0, 0.0, 2.0, 1.0);
  }`;

const fragmentShader = /* glsl */ `
  uniform vec3 color;
  uniform float opacity;
  varying float vAlpha;
  varying float vLit;
  varying vec4 vShape;
  varying vec2 vLumps;
  void main() {
    vec2 q = gl_PointCoord * 2.0 - 1.0;
    float d = length(q);
    if (vShape.w > 3.5) {
      // Big enough to have a shape: a few lumps of crystals hanging together, turning over as they fall.
      q = vec2(q.x * vShape.x - q.y * vShape.y, (q.x * vShape.y + q.y * vShape.x) / vShape.z);
      vec2 a = vec2(0.42, 0.18 * vLumps.x), b = vec2(-0.3, 0.4 * vLumps.y), c = vec2(-0.12 + 0.3 * vLumps.x, -0.45);
      float lumps = min(min(length(q - a) / 0.52, length(q - b) / 0.5), min(length(q - c) / 0.46, length(q) / 0.6));
      d = mix(d, lumps, smoothstep(3.5, 7.0, vShape.w));
    }
    float a = (1.0 - smoothstep(0.3, 1.0, d)) * vAlpha * opacity;
    if (a < 0.01) discard;
    gl_FragColor = vec4(color * vLit, a);
  }`;

export class Snow {
  readonly mesh: THREE.Points;
  private cover = coverUniforms();
  private uniforms = {
    boxes: { value: BOXES.map(() => new THREE.Vector4()) },
    eye: { value: new THREE.Vector3() },
    fall: { value: 0 },
    drift: { value: new THREE.Vector2() },
    time: { value: 0 },
    scale: { value: 800 },
    color: { value: new THREE.Color(1, 1, 1) },
    opacity: { value: 0 },
    ...this.cover,
  };
  /** m/s the flakes are carried sideways now (eased towards the wind's) */
  private carry = new THREE.Vector2();
  private want = new THREE.Vector2();
  private geometry = new THREE.BufferGeometry();
  private count = 0;
  /** 0 to 1: how hard it snows (the weather's), and how much of it is seen (out of doors) */
  private amount = 0;
  private seen = 0;
  private size = new THREE.Vector2();

  constructor() {
    const material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader,
      fragmentShader,
      transparent: true,
      depthWrite: false,
      fog: false,
    });
    this.mesh = new THREE.Points(this.geometry, material);
    this.mesh.name = 'snow';
    this.mesh.frustumCulled = false; // round the eye, wherever it is
    this.mesh.visible = false;
    this.mesh.renderOrder = 50;
    this.mesh.raycast = () => {}; // never in the way of a shot
    this.mesh.userData.noAO = true;
  }

  /** How many flakes, from the graphics preset. `plain`: Low and phones, the middle box alone. */
  setCount(n: number, plain: boolean): void {
    if (n === this.count) return;
    this.count = n;
    this.uniforms.boxes.value.forEach((v, i) => {
      const b = plain ? PLAIN : BOXES[i];
      v.set(b.wide, b.high, b.size[0], b.size[1]);
    });
    const seed = new Float32Array(n * 4);
    const [far, mid] = plain ? [0, n] : [Math.round(n * BOXES[0].share), Math.round(n * (BOXES[0].share + BOXES[1].share))];
    for (let i = 0; i < n; i++) seed.set([Math.random(), Math.random(), Math.random(), (i < far ? 0 : i < mid ? 1 : 2) + Math.random() * 0.999], i * 4);
    this.geometry.dispose();
    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); // not read: the draw count
    this.geometry.setAttribute('seed', new THREE.BufferAttribute(seed, 4));
    this.mesh.geometry = this.geometry;
  }

  /** The cover map the flakes stop at (world/coverMap.ts). */
  setCover(map: CoverMap): void {
    this.cover.coverMap.value = map.texture;
    this.cover.coverAt.value = map.at.value;
  }

  /** How hard it snows, 0 (none) to 1. */
  set(amount: number): void {
    this.amount = amount;
  }

  /**
   * Each frame: the eye, whether it is indoors (where the cover map knows nothing yet a flake counts as under a roof),
   * the light on them, and the renderer (its height in pixels sets how large a flake is drawn).
   */
  update(dt: number, eye: THREE.Vector3, indoors: boolean, brightness: number, renderer: THREE.WebGLRenderer): void {
    this.seen += (this.amount - this.seen) * (1 - Math.exp(-dt * 3));
    if (this.seen < 0.01 && !this.amount) this.seen = 0;
    this.mesh.visible = this.seen > 0.01;
    this.cover.coverAt.value.w = indoors ? 1 : 0;
    if (!this.mesh.visible) return;
    const u = this.uniforms;
    u.eye.value.copy(eye);
    u.fall.value = (u.fall.value + dt * SPEED) % WRAP;
    // Carried by the wind at the eye (world/wind.ts), a share of it: flakes drift, they don't fly.
    const w = windAt(eye.x, eye.z);
    this.carry.lerp(this.want.set(w.x * CARRY, w.z * CARRY), 1 - Math.exp(-dt * 0.7));
    slant.snow.set(this.carry.x / SPEED, this.carry.y / SPEED); // the bare ground under a roof drifts with it (world/shelterMap.ts)
    u.drift.value.set((u.drift.value.x + this.carry.x * dt) % ACROSS, (u.drift.value.y + this.carry.y * dt) % ACROSS);
    u.time.value = (u.time.value + dt) % 10000;
    // Pixels per metre at a metre off, for the usual field of view (72 degrees high).
    u.scale.value = renderer.getDrawingBufferSize(this.size).y / (2 * Math.tan((36 * Math.PI) / 180));
    u.opacity.value = 0.92 * this.seen;
    u.color.value.setRGB(1, 1, 1).multiplyScalar(brightness);
  }
}
