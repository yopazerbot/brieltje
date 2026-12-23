import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { compileQuad } from './world/warmShaders';
import type { RidePace } from './ridePace';
import { OTHERS, type Moving } from './motionBlurPass';

/**
 * The motion blur at speed (src/motionBlurPass.ts says when). Two steps:
 *
 * 1. Where each pixel's point stood on the screen a moment ago (SHUTTER), from the scene's depth and how what you sit in
 *    moves. The game keeps no picture of every moving thing, so the few that would look wrong are given as boxes: your own
 *    car or helicopter doesn't move for you and stays sharp, and a car that drives along with you hardly smears.
 * 2. The picture averaged along that path. Your own car's pixels never smear into the road round it.
 *
 * Everything is worked out from the eye (not from the map's middle), so the numbers stay small and exact.
 */

/** s the picture is "exposed": three quarters of a frame at 60 a second, the same whatever the frame rate. */
const SHUTTER = 0.0125;
/** Of the car's own turning only this much: a view that smears whole in every bend makes people queasy. */
const TURN = 0.3;
/** The longest smear, in heights of the screen */
const LONGEST = 0.045;
const BOXES = OTHERS + 2; // your own (a helicopter's rotor is one more) and the others

const VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

const PATH = /* glsl */ `
uniform sampler2D tDepth;
uniform mat4 projInv;
uniform mat4 proj;
uniform mat3 camTurn;
uniform vec3 way;
uniform float turn;
uniform float aspect;
uniform mat4 box[${BOXES}];
uniform vec4 boxWay[${BOXES}];
uniform int boxes;
varying vec2 vUv;
void main() {
  float depth = texture2D(tDepth, vUv).x;
  vec4 p = projInv * vec4(vUv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
  vec3 r = camTurn * (p.xyz / p.w); // from the eye, along the map's axes
  vec3 moved = way;
  for (int i = 0; i < ${BOXES}; i++) {
    if (i >= boxes) break;
    vec3 q = abs((box[i] * vec4(r, 1.0)).xyz);
    if (max(q.x, max(q.y, q.z)) < 1.0) {
      if (boxWay[i].w > 0.5) { gl_FragColor = vec4(9.0, 9.0, 0.0, 1.0); return; } // your own: sharp, and kept out of the rest
      moved -= boxWay[i].xyz;
    }
  }
  if (depth >= 0.99999) moved = vec3(0.0); // the sky is too far to move
  vec3 was = r + moved;
  float c = cos(turn), s = sin(turn);
  was = vec3(c * was.x + s * was.z, was.y, c * was.z - s * was.x);
  vec4 q = proj * vec4(was * camTurn, 1.0); // times the matrix from the left: its inverse, for a turn
  vec2 path = q.w > 0.05 ? (vUv - (q.xy / q.w * 0.5 + 0.5)) * vec2(aspect, 1.0) : vec2(0.0);
  float l = length(path);
  if (l != l) { path = vec2(0.0); l = 0.0; }
  path *= min(1.0, ${LONGEST.toFixed(4)} / max(l, 1e-6));
  gl_FragColor = vec4(path / vec2(aspect, 1.0), 0.0, 1.0);
}`;

const SMEAR = /* glsl */ `
uniform sampler2D tScene;
uniform sampler2D tPath;
uniform vec2 size;
varying vec2 vUv;
void main() {
  vec4 here = texture2D(tScene, vUv);
  gl_FragColor = here;
  vec2 path = texture2D(tPath, vUv).xy;
  if (path.x > 5.0 || length(path * size) < 1.0) return;
  // A different start for every pixel, so few reads show as fine grain and not as copies of an edge.
  float start = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  vec3 sum = here.rgb;
  float n = 1.0;
  for (int i = 0; i < SAMPLE_COUNT; i++) {
    vec2 at = vUv + path * ((float(i) + start) / float(SAMPLE_COUNT) - 0.5);
    if (at.x < 0.0 || at.y < 0.0 || at.x > 1.0 || at.y > 1.0 || texture2D(tPath, at).x > 5.0) continue;
    vec3 c = texture2D(tScene, at).rgb;
    if (c.r != c.r || c.g != c.g || c.b != c.b) continue;
    sum += min(c, vec3(60000.0));
    n += 1.0;
  }
  gl_FragColor = vec4(min(sum / n, vec3(60000.0)), here.a);
}`;

const quad = (fragment: string, uniforms: Record<string, THREE.IUniform>, defines: Record<string, string> = {}) =>
  new FullScreenQuad(new THREE.ShaderMaterial({ vertexShader: VERTEX, fragmentShader: fragment, uniforms, defines, depthTest: false, depthWrite: false }));

export class MotionBlur {
  private path = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType, format: THREE.RGFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false, depthBuffer: false,
  });
  private u = {
    tDepth: { value: null as THREE.Texture | null }, projInv: { value: new THREE.Matrix4() }, proj: { value: new THREE.Matrix4() }, camTurn: { value: new THREE.Matrix3() },
    way: { value: new THREE.Vector3() }, turn: { value: 0 }, aspect: { value: 1 }, boxes: { value: 0 },
    box: { value: Array.from({ length: BOXES }, () => new THREE.Matrix4()) }, boxWay: { value: Array.from({ length: BOXES }, () => new THREE.Vector4()) },
  };
  private find = quad(PATH, this.u);
  private smears = [12, 16].map((n) => quad(SMEAR, { tScene: { value: null }, tPath: { value: null }, size: { value: new THREE.Vector2(1, 1) } }, { SAMPLE_COUNT: String(n) }));
  private eye = new THREE.Vector3();
  private at = new THREE.Matrix4();
  private part = new THREE.Matrix4();
  private spin = new THREE.Euler(0, 0, 0, 'YXZ');

  warm(renderer: THREE.WebGLRenderer): void {
    for (const q of [this.find, ...this.smears]) compileQuad(renderer, q.material as THREE.Material);
  }

  setSize(width: number, height: number): void {
    this.path.setSize(Math.max(1, Math.round(width)), Math.max(1, Math.round(height)));
  }

  follow(camera: THREE.PerspectiveCamera, pace: RidePace, amount: number, own: Moving, others: Moving[]): void {
    const time = SHUTTER * amount;
    const u = this.u;
    u.way.value.set(pace.vx, pace.vy, pace.vz).multiplyScalar(time);
    u.turn.value = pace.turn * time * TURN;
    u.boxes.value = 0;
    camera.getWorldPosition(this.eye);
    this.box(own, own.width + 0.5, own.length + 0.3, 0.05, own.height + 0.25, 0, true);
    if (own.slab) this.box(own, own.slab.r * 2, own.slab.r * 2, own.slab.y - 0.35, own.slab.y + 0.45, 0, true);
    for (const o of others.slice(0, OTHERS)) this.box(o, o.width + 0.3, o.length + 0.2, 0.06, o.height + 0.15, time, false);
  }

  /** One box round a car, from `low` to `high` above its floor, that moves by its own speed over `time`. */
  private box(m: Moving, width: number, length: number, low: number, high: number, time: number, own: boolean): void {
    const i = this.u.boxes.value++;
    this.at.makeRotationFromEuler(this.spin.set(m.pitch, m.yaw, m.roll, 'YXZ')).setPosition(m.x - this.eye.x, m.y - this.eye.y, m.z - this.eye.z);
    this.part.makeScale(width / 2, (high - low) / 2, length / 2).setPosition(0, (low + high) / 2, 0);
    this.u.box.value[i].multiplyMatrices(this.at, this.part).invert();
    // Its nose points to -Z at yaw 0.
    this.u.boxWay.value[i].set(-Math.sin(m.yaw) * m.speed * time, 0, -Math.cos(m.yaw) * m.speed * time, own ? 1 : 0);
  }

  render(renderer: THREE.WebGLRenderer, write: THREE.WebGLRenderTarget, scene: THREE.Texture, depth: THREE.Texture, camera: THREE.PerspectiveCamera, ultra: boolean): void {
    const before = renderer.getRenderTarget();
    const autoClear = renderer.autoClear;
    renderer.autoClear = false;
    const u = this.u;
    u.tDepth.value = depth;
    u.proj.value.copy(camera.projectionMatrix);
    u.projInv.value.copy(camera.projectionMatrixInverse);
    u.camTurn.value.setFromMatrix4(camera.matrixWorld);
    u.aspect.value = camera.aspect;
    renderer.setRenderTarget(this.path);
    this.find.render(renderer);
    const smear = this.smears[ultra ? 1 : 0];
    const s = (smear.material as THREE.ShaderMaterial).uniforms;
    s.tScene.value = scene;
    s.tPath.value = this.path.texture;
    s.size.value.set(this.path.width, this.path.height);
    renderer.setRenderTarget(write);
    smear.render(renderer);
    renderer.autoClear = autoClear;
    renderer.setRenderTarget(before);
  }

  dispose(): void {
    this.path.dispose();
    for (const q of [this.find, ...this.smears]) {
      q.material.dispose();
      q.dispose();
    }
  }
}
