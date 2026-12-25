import * as THREE from 'three';
import { TREE_LAMPS, treeLamps } from './treeLamps';

/**
 * Trees lit from below at night (Yoshi, 16 Nov 2026: home 4's two young trees, "Ground spotlights"): a spotlight sunk
 * in the ground before each tree (drawn in the model, tools/kapellenhoek_home.py) shines up its trunk into the
 * underside of its crown; and the wall lantern over the front door glows. The model names them in its extras:
 * `uplights` ({ at: the spot's lens, tree: the trunk's x and z, h: the tree's height, r: its crown's radius, k: how
 * strong its beam is, 1 where it isn't given }) and
 * `lantern` (its glass's middle), all in the game's heights.
 *
 * No real lights, as the street lamps (world/streetLights.ts): each lens and the lantern a small round glow turned to
 * the eye, added onto what is drawn; the beam itself is in the trees' own shaders (world/treeLamps.ts), for the lamps
 * nearest the eye. One draw call for all, on every preset. Hidden by day. Every value far under what half floats hold.
 */

/** Warm white of the spots and the lantern (linear). */
const WARM = new THREE.Color(1.0, 0.74, 0.46);
/** A lamp's strength at night (its light a metre up is about three quarters of that), and how far off it still counts (m). */
const BEAM = 9;
const REACH: [number, number] = [90, 130];

const glowVertex = /* glsl */ `
  attribute float glowSize;
  varying vec2 vUv;
  void main() {
    vUv = uv - 0.5;
    vec4 centre = modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
    centre.z += 0.2; // a little towards the eye: not cut by the wall or the soil it sits in
    centre.xy += position.xy * glowSize; // turned to the eye
    gl_Position = projectionMatrix * centre;
  }`;
const glowFragment = /* glsl */ `
  uniform vec3 color;
  uniform float strength;
  varying vec2 vUv;
  void main() {
    float r = length(vUv) * 2.0;
    float glow = (exp(-r * r * 14.0) * 2.4 + exp(-r * r * 3.0) * 0.3) * (1.0 - smoothstep(0.6, 1.0, r));
    gl_FragColor = vec4(color * glow * strength, 1.0);
  }`;
interface Uplight {
  at: [number, number, number];
  tree: [number, number];
  h: number;
  r: number;
  k?: number;
}

export class Uplights {
  readonly group = new THREE.Group();
  private uniforms = { color: { value: WARM.clone() }, strength: { value: 0 } };
  private spots: Uplight[] = [];
  private lanterns: [number, number, number][] = [];
  private glows: THREE.InstancedMesh | null = null;
  private dirty = false;

  constructor() {
    this.group.name = 'uplights';
    this.group.visible = false;
  }

  /** A model's spotlights and lantern (its extras `uplights` and `lantern`), if it has any. */
  add(model: THREE.Object3D): void {
    const spots = model.userData.uplights as Uplight[] | undefined;
    const lantern = model.userData.lantern as [number, number, number] | undefined;
    const ok = (v: unknown, n: number) => Array.isArray(v) && v.length === n && v.every((x) => Number.isFinite(x));
    for (const s of spots ?? []) if (ok(s.at, 3) && ok(s.tree, 2) && s.h > 0 && s.r > 0) this.spots.push(s);
    if (ok(lantern, 3)) this.lanterns.push(lantern!);
    this.dirty = true;
  }

  /** All models are in: the lights made now, unseen, for their shaders to be built before the first night (main.ts). */
  ready(): THREE.Group {
    if (this.dirty) this.build();
    return this.group;
  }

  /** Each frame: the night, 0 (day) to 1, and where the eye is. */
  update(night: number, eye: THREE.Vector3): void {
    this.group.visible = night > 0.01 && (this.spots.length > 0 || this.lanterns.length > 0);
    const near = this.group.visible ? this.spots.map((s) => ({ s, d: Math.hypot(s.at[0] - eye.x, s.at[2] - eye.z) })).sort((a, b) => a.d - b.d).slice(0, TREE_LAMPS) : [];
    treeLamps.treeLamp.value.forEach((v, i) => {
      const l = near[i];
      if (l) v.set(...l.s.at, BEAM * (l.s.k ?? 1) * night * (1 - THREE.MathUtils.smoothstep(l.d, ...REACH)));
      else v.w = 0;
    });
    if (!this.group.visible) return;
    if (this.dirty) this.build();
    this.uniforms.strength.value = night;
  }

  private build(): void {
    this.dirty = false;
    if (this.glows) {
      this.group.remove(this.glows);
      this.glows.geometry.dispose();
    }
    const m = new THREE.Matrix4();
    // The glows: each spot's lens, small, and the lantern's glass, larger.
    const n = this.spots.length + this.lanterns.length;
    const plane = new THREE.PlaneGeometry(1, 1);
    const sizes = new Float32Array(n);
    plane.setAttribute('glowSize', new THREE.InstancedBufferAttribute(sizes, 1));
    this.glows = new THREE.InstancedMesh(plane, new THREE.ShaderMaterial({
      uniforms: this.uniforms, vertexShader: glowVertex, fragmentShader: glowFragment,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    }), n);
    this.spots.forEach((s, i) => {
      this.glows!.setMatrixAt(i, m.makeTranslation(s.at[0], s.at[1], s.at[2]));
      sizes[i] = 0.22;
    });
    this.lanterns.forEach((l, i) => {
      this.glows!.setMatrixAt(this.spots.length + i, m.makeTranslation(l[0], l[1], l[2]));
      sizes[this.spots.length + i] = 0.5;
    });
    const mesh = this.glows;
    mesh.frustumCulled = false; // a few quads, placed in the shader
    mesh.raycast = () => {}; // never in the way of a shot
    mesh.userData.noAO = true;
    mesh.userData.ignoreRay = true;
    mesh.renderOrder = 60;
    this.group.add(mesh);
  }
}
