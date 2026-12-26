import * as THREE from 'three';
import { mood } from './mood';
import { chimneyTops, paleGrey } from './smoke';
import { burning, modelChimneys, REACH, stoveOf, STOVES, stovesLit } from './stoves';
import { wind, windAt } from './wind';

/**
 * Thin wood smoke from the village's chimneys in cold weather: by day from a few, on a winter evening from about one house
 * in three that has a chimney, in summer from none. Which ones burn is fixed by their place, so a street looks the same to
 * everyone and each time you come back. (The four thicker plumes by the church square and at home are world/smoke.ts.)
 *
 * One draw call for all: the nearest STOVES of them, PUFFS soft discs each, moved in the vertex shader from one clock; the
 * list is made again only when you have walked on or the evening has come nearer. Medium and up, not on a phone.
 */
const PUFFS = 9;
/** Wood smoke by day against paleGrey(): thin as it is, it only shows where it is darker than the clouds behind. By night it is paler than the sky. */
const WOOD = new THREE.Color(0.5, 0.54, 0.62);
const PALE = new THREE.Color(1, 1, 1);
/** m walked before the list is made again */
const WALKED = 15;

const vertexShader = /* glsl */ `
  attribute vec3 aSrc;
  attribute vec2 aSeed;
  uniform float uTime;
  uniform float uFar;
  uniform vec3 uWind;
  varying vec2 vUv;
  varying float vAlpha;
  varying float vTurn;
  void main() {
    float age = fract(uTime / 8.0 + aSeed.x);
    float own = aSeed.y;
    vec3 p = aSrc + vec3(0.0, age * 2.6 + age * age * 1.4, 0.0) + uWind * (age * age * 5.0 + age * 1.4);
    p.x += sin(uTime * 0.7 + own * 20.0 + age * 5.0) * 0.28 * age;
    p.z += cos(uTime * 0.6 + own * 13.0 + age * 4.0) * 0.28 * age;
    vec4 mv = viewMatrix * vec4(p, 1.0);
    mv.xy += position.xy * (0.24 + age * 1.7);
    vUv = position.xy * 2.0;
    vAlpha = smoothstep(0.0, 0.06, age) * pow(1.0 - age, 1.6) * (0.48 + 0.18 * own);
    vAlpha *= 1.0 - smoothstep(0.7, 1.0, distance(aSrc.xz, cameraPosition.xz) / uFar);
    vTurn = own * 40.0 + aSeed.x * 30.0;
    gl_Position = projectionMatrix * mv;
  }`;

const fragmentShader = /* glsl */ `
  uniform vec3 uColor;
  varying vec2 vUv;
  varying float vAlpha;
  varying float vTurn;
  void main() {
    float a = atan(vUv.y, vUv.x);
    float edge = 0.8 + 0.1 * sin(a * 3.0 + vTurn) + 0.07 * sin(a * 5.0 - vTurn * 0.6);
    float m = 1.0 - smoothstep(edge * 0.25, edge, length(vUv));
    if (m * vAlpha < 0.003) discard;
    gl_FragColor = vec4(uColor, m * vAlpha);
  }`;

export class VillageSmoke {
  readonly mesh: THREE.Mesh;
  private src = new THREE.InstancedBufferAttribute(new Float32Array(STOVES * PUFFS * 3), 3).setUsage(THREE.DynamicDrawUsage);
  private seed = new THREE.InstancedBufferAttribute(new Float32Array(STOVES * PUFFS * 2), 2).setUsage(THREE.DynamicDrawUsage);
  private uniforms = { uTime: { value: 0 }, uFar: { value: REACH }, uWind: { value: new THREE.Vector3() }, uColor: { value: new THREE.Color() } };
  private g = new THREE.InstancedBufferGeometry();
  private check = 0;
  private from = new THREE.Vector2(Infinity, Infinity);
  private lit = -1;
  private known = 0;

  /** `models`: the village's, for the hand-made houses' chimneys. */
  constructor(models: readonly THREE.Object3D[]) {
    modelChimneys(models, chimneyTops);
    this.g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
    this.g.setIndex([0, 1, 2, 0, 2, 3]);
    this.g.setAttribute('aSrc', this.src);
    this.g.setAttribute('aSeed', this.seed);
    this.g.instanceCount = 0;
    this.mesh = new THREE.Mesh(this.g, new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader, fragmentShader, transparent: true, depthWrite: false }));
    this.mesh.name = 'village smoke';
    this.mesh.frustumCulled = false; // round the eye on all sides, placed by the shader
    this.mesh.renderOrder = 3;
    this.mesh.userData.ignoreRay = true;
  }

  /** Each frame. `fine`: Medium and up, not a phone. */
  follow(dt: number, eye: THREE.Vector3, fine: boolean): void {
    if ((this.check -= dt) <= 0) {
      this.check = 1;
      const lit = fine ? stovesLit(wind.bare.value, mood.snow, mood.night, mood.overcast) : 0;
      if (Math.abs(lit - this.lit) > 0.03 || Math.hypot(eye.x - this.from.x, eye.z - this.from.y) > WALKED || this.known !== chimneyTops.length) {
        [this.lit, this.known] = [lit, chimneyTops.length];
        this.from.set(eye.x, eye.z);
        this.fill();
      }
    }
    this.mesh.visible = fine && this.g.instanceCount > 0;
    if (!this.mesh.visible) return;
    this.uniforms.uTime.value = (this.uniforms.uTime.value + dt) % 4000; // 500 whole lives
    const w = windAt(eye.x, eye.z);
    // 2.5 m/s is the sunny day's breeze, as in world/smoke.ts; eased, so the plumes swing over with a gust.
    this.uniforms.uWind.value.lerp(this.to.set(w.x / 2.5, 0, w.z / 2.5), 1 - Math.exp(-dt * 0.8));
    paleGrey(this.uniforms.uColor.value).multiply(this.tint.lerpColors(WOOD, PALE, mood.night));
  }

  private to = new THREE.Vector3();
  private tint = new THREE.Color();

  private fill(): void {
    const { at, far } = burning(chimneyTops, this.from.x, this.from.y, this.lit);
    let n = 0;
    for (const c of at) {
      const [x, y, z] = [chimneyTops[3 * c], chimneyTops[3 * c + 1], chimneyTops[3 * c + 2]];
      const own = stoveOf(z, x);
      for (let i = 0; i < PUFFS; i++, n++) {
        this.src.setXYZ(n, x, y + 0.08, z);
        this.seed.setXY(n, (i + 0.35 * Math.sin(i * 12.9 + own * 50) + own * 7) / PUFFS, own);
      }
    }
    this.uniforms.uFar.value = far;
    this.g.instanceCount = n;
    this.src.needsUpdate = this.seed.needsUpdate = true;
  }
}
