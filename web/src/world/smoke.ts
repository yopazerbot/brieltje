import * as THREE from 'three';
import { daylight } from './daylight';
import { mood } from './mood';
import { windAt } from './wind';

/**
 * Wood smoke from chimneys: at home the house across the street from the main house and the
 * bungalow (world/homeLife.ts), in the village two chimneys by the church square (main.ts). Each
 * puff is a small soft disc turned to the camera that rises, grows, drifts off with the wind (the
 * one wind of world/wind.ts, with its gusts) and fades; all of it in the vertex shader from one clock, one draw call for each
 * set of chimneys, no texture (the fragment shader draws the soft, lumpy edge). Puffs are
 * see-through and cost pixels, so Medium and up only. The puffs light nothing and take no light, so their colour
 * follows the weather (world/mood.ts): pale grey in the sun, greyer under a grey sky, dark and a little blue at night.
 */

const DAY = new THREE.Color(0.6, 0.62, 0.66);
const GREY = new THREE.Color(0.52, 0.53, 0.55);
const NIGHT = new THREE.Color(0.55, 0.6, 0.75); // times the night's light: moonlit

/** m/s: the sunny day's breeze on average (world/wind.ts): the drift the puffs were made for. */
const BREEZE = 2.5;
const PUFFS = 14; // per chimney
const LIFE = 9; // s from the chimney to gone

const vertexShader = /* glsl */ `
  attribute vec3 aSrc;
  attribute float aSeed;
  uniform float uTime;
  uniform float uOpacity;
  uniform vec3 uWind;
  varying vec2 vUv;
  varying float vAlpha;
  varying float vSeed;
  void main() {
    float age = fract(uTime / ${LIFE.toFixed(1)} + aSeed);
    vec3 p = aSrc + vec3(0.0, age * 3.0 + age * age * 1.2, 0.0) + uWind * (age * age * 5.0 + age * 1.2);
    p.x += sin(uTime * 0.7 + aSeed * 20.0) * 0.3 * age;
    p.z += cos(uTime * 0.6 + aSeed * 13.0) * 0.3 * age;
    vec4 mv = viewMatrix * vec4(p, 1.0);
    mv.xy += position.xy * (0.35 + age * 2.1);
    vUv = position.xy + 0.5;
    vAlpha = smoothstep(0.0, 0.08, age) * pow(1.0 - age, 1.4) * uOpacity;
    vSeed = aSeed;
    gl_Position = projectionMatrix * mv;
  }`;

const fragmentShader = /* glsl */ `
  uniform vec3 uColor;
  varying vec2 vUv;
  varying float vAlpha;
  varying float vSeed;
  void main() {
    vec2 q = vUv - 0.5;
    float r = length(q) * 2.0;
    float a = atan(q.y, q.x);
    float edge = 0.78 + 0.12 * sin(a * 3.0 + vSeed * 30.0) + 0.08 * sin(a * 5.0 - vSeed * 17.0);
    float m = smoothstep(edge, edge * 0.3, r);
    if (m <= 0.002) discard;
    gl_FragColor = vec4(uColor, m * vAlpha);
  }`;

/** The tops of the village's chimneys, x, y, z each: world/surroundings.ts adds those it builds. For world/villageSmoke.ts. */
export const chimneyTops: number[] = [];

/** Smoke or steam in the light there is now: see the note above. */
export const paleGrey = (out: THREE.Color): THREE.Color => out.copy(DAY).lerp(GREY, mood.overcast).lerp(NIGHT, mood.night).multiplyScalar(daylight());

export class Smoke {
  readonly mesh: THREE.Mesh;
  private time = { value: 0 };
  /** The middle of its chimneys */
  private centre = new THREE.Vector3();
  private wind = new THREE.Vector3();

  /** `chimneys`: the middle of each chimney's top; `opacity`: how thick a fresh puff is. */
  constructor(chimneys: THREE.Vector3[], opacity = 0.5) {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    const src: number[] = [];
    const seed: number[] = [];
    chimneys.forEach((c, j) => {
      this.centre.addScaledVector(c, 1 / chimneys.length);
      for (let i = 0; i < PUFFS; i++) {
        src.push(c.x, c.y + 0.1, c.z);
        seed.push((i + 0.37 * j + 0.2 * Math.sin(i * 12.9 + j)) / PUFFS);
      }
    });
    g.setAttribute('aSrc', new THREE.InstancedBufferAttribute(new Float32Array(src), 3));
    g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(new Float32Array(seed), 1));
    g.instanceCount = chimneys.length * PUFFS;
    this.mesh = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        uniforms: { uTime: this.time, uOpacity: { value: opacity }, uWind: { value: new THREE.Vector3(-0.95, 0.0, 0.3) }, uColor: { value: DAY.clone() } },
        vertexShader,
        fragmentShader,
        transparent: true,
        depthWrite: false,
      }),
    );
    this.mesh.frustumCulled = false; // placed by the shader
    this.mesh.renderOrder = 3;
    this.mesh.userData.ignoreRay = true;
  }

  update(dt: number): void {
    this.time.value += dt;
    const u = (this.mesh.material as THREE.ShaderMaterial).uniforms;
    // The one wind (world/wind.ts), with its gusts: 1 is the sunny day's breeze on average. Up nearly straight in a calm
    // dusk, laid flat in a gusty rain. Eased, so a plume swings over with a gust rather than snapping.
    const w = windAt(this.centre.x, this.centre.z);
    const k = 1 - Math.exp(-dt * 0.8);
    (u.uWind.value as THREE.Vector3).lerp(this.wind.set(w.x / BREEZE, 0, w.z / BREEZE), k);
    paleGrey(u.uColor.value as THREE.Color);
  }

  /** Drawn and worked out only within `reach` metres of its chimneys, and when `fine` (Medium and up, not a phone). */
  follow(dt: number, eye: THREE.Vector3, fine: boolean, reach = 250): void {
    this.mesh.visible = fine && eye.distanceTo(this.centre) < reach;
    if (this.mesh.visible) this.update(dt);
  }
}
