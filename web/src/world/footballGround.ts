import * as THREE from 'three';
import FC from '../../shared/football.json';
import { airClear } from './airHaze';
import type { Pitch } from './lampLight';
import { PARK_BOX, PUDDLES, parkCanvas, pitchCanvas, twigCanvas } from './footballPaint';
import { grassMaterial } from './houseMeshes';
import { barkMaterial } from './leafCards';
import { mood } from './mood';
import { powerLeft } from './power';
import { snowy } from './snowCover';
import { terrain } from './terrain';
import type { Prism, VillageData } from './houseData';

/**
 * FC Smetlede's football ground by the Wellebeek, at the end of Schildekensstraat (Yoshi, 8 Nov 2026: "make this a
 * hotspot that is really nice and lively"). shared/football.json (tools/football_site.py) has the plan; the model
 * (tools/football.py, models/football.glb) the buildings, goals, rails, fences, nets and floodlight masts; this the
 * rest:
 * - the pitch: worn winter grass and its lines at the real sizes, painted on a canvas (world/footballPaint.ts) and laid
 *   over the levelled lawn (tools/terrain.py levels the ground there) as one decal;
 * - the car park (dark asphalt, two strips of gravel bays) and the lane from Schildekensstraat (light concrete) as
 *   village ground covers, draped on the relief and drawn in the village's tiles like the streets' (no cover of the
 *   open data lies there); its lamp posts as the village's; on Medium and up its wear and puddles as a decal over it;
 * - the trees round the ground the laser saw, as the village's trees, and a hedge along the clubhouse's back;
 * - the nets and the mesh fences: a mesh drawn in code, see-through;
 * - the floodlights, from dusk on (world/mood.ts `night`): the lamps' faces glow, a glow round each (the bloom
 *   picks it up) and the pitch is lit as one pool of light on the grass that brightens what is there (as the street
 *   lamps' pools: no real lights, so nothing else pays for it); the players and the goals on it have the same light
 *   from world/lampLight.ts (`flood`). Every value stays far under the half floats' end;
 * - a goal on its pitch (shared/ball.mjs 'fc') swells the net.
 * The training, the spectators and the sounds are world/footballLife.ts.
 */

type Site = typeof FC;
const S: Site = FC;
const U = S.u as [number, number];
const W = S.w as [number, number];
/** The game point (x, z) at (u, w) in the ground's frame. */
export function fcAt(u: number, w: number): [number, number] {
  return [S.centre[0] + U[0] * u + W[0] * w, S.centre[1] + U[1] * u + W[1] * w];
}
/** (u, w) of a game point. */
export function fcFrame(x: number, z: number): [number, number] {
  const dx = x - S.centre[0];
  const dz = z - S.centre[1];
  return [dx * U[0] + dz * U[1], dx * W[0] + dz * W[1]];
}
export const FC_SITE = S;

/** LED white, a little cool (linear). */
const LED = new THREE.Color(0.92, 0.96, 1.0);

const glowVertex = /* glsl */ `
  uniform float size;
  varying vec2 vUv;
  void main() {
    vUv = uv - 0.5;
    vec4 centre = modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
    centre.xy += position.xy * size;
    gl_Position = projectionMatrix * centre;
  }`;
const glowFragment = /* glsl */ `
  uniform vec3 color;
  uniform float strength;
  varying vec2 vUv;
  void main() {
    float r = length(vUv) * 2.0;
    float glow = (exp(-r * r * 10.0) * 3.0 + exp(-r * r * 2.0) * 0.4) * (1.0 - smoothstep(0.6, 1.0, r));
    gl_FragColor = vec4(color * glow * strength, 1.0);
  }`;
/** The floodlights' light over the night's own; and m from the pitch within which those on it have it too, and over which it comes in */
const FLOOD = 7;
const FLOOD_NEAR = 220;
const FLOOD_FADE = 60;
// The pitch under the floodlights: what is drawn there times one plus the light (as the street lamps' pools). From far off
// most of what is drawn there is haze, which the lamps don't light: `lawn` is the part that is the lawn itself. Without it
// the haze was lit eight times over, and the pitch was a white lozenge on the horizon in every view from the air.
const poolVertex = /* glsl */ `
  varying vec2 vUw;
  attribute vec2 uw;
  void main() {
    vUw = uw;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`;
const poolFragment = /* glsl */ `
  uniform vec3 color;
  uniform float strength;
  uniform float lawn;
  uniform vec4 box;
  uniform vec4 masts[4];
  varying vec2 vUw;
  void main() {
    // Even over the pitch, softer towards the rail and fading beyond it; a little more near each mast's aim.
    float inU = 1.0 - smoothstep(box.x, box.y, abs(vUw.x));
    float inW = 1.0 - smoothstep(box.z, box.w, abs(vUw.y));
    float hot = 0.0;
    for (int i = 0; i < 4; i++) {
      vec2 d = (vUw - masts[i].xy) / masts[i].zw;
      hot += exp(-dot(d, d));
    }
    float light = inU * inW * (0.72 + 0.28 * min(hot, 1.5));
    gl_FragColor = vec4(color * light * strength * lawn * ${FLOOD.toFixed(1)}, 1.0);
  }`;
/** How bright the unlit lawn is beside the haze, by night and at dusk alike: both have their light from the same sky. */
const LAWN = 0.15;

/** A see-through mesh: `cell` metres a hole, wires `wire` metres thick, in `color`; one tile of the canvas is `tile` metres. */
function meshTexture(size: number, tile: number, cell: number, wire: number, color: string, diamond: boolean): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, size, size);
  g.strokeStyle = color;
  const k = size / tile;
  g.lineWidth = Math.max(1.2, wire * k);
  const n = Math.round(tile / cell);
  const step = size / n;
  g.beginPath();
  if (diamond) {
    for (let i = -n; i <= 2 * n; i++) {
      g.moveTo(i * step, 0);
      g.lineTo(i * step + size, size);
      g.moveTo(i * step, 0);
      g.lineTo(i * step - size, size);
    }
  } else {
    for (let i = 0; i <= n; i++) {
      g.moveTo(i * step, 0);
      g.lineTo(i * step, size);
      g.moveTo(0, i * step);
      g.lineTo(size, i * step);
    }
  }
  g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1 / tile, 1 / tile);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/**
 * Give the pitch's paint the lawn's own blades (its picture and its relief, loaded for the lawn already): the paint has
 * a pixel every 5 cm, the blades show closer by. The picture only makes the paint lighter and darker round its mean.
 */
function grassGrain(m: THREE.MeshStandardMaterial, lawn: THREE.MeshStandardMaterial): void {
  const uniforms = { fcGrass: { value: lawn.map }, fcRelief: { value: lawn.normalMap }, fcRepeat: { value: lawn.map!.repeat.x } };
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vFcGround;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vFcGround = position.xz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vFcGround;\nuniform sampler2D fcGrass;\nuniform sampler2D fcRelief;\nuniform float fcRepeat;')
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
  vec2 fcUv = vFcGround * fcRepeat;
  vec3 fcMean = textureLod(fcGrass, fcUv, 9.0).rgb;
  float fcLift = dot(texture2D(fcGrass, fcUv).rgb, vec3(0.33)) / max(dot(fcMean, vec3(0.33)), 0.01);
  float fcLift2 = dot(texture2D(fcGrass, fcUv.yx * 0.37 + 0.3).rgb, vec3(0.33)) / max(dot(fcMean, vec3(0.33)), 0.01);
  diffuseColor.rgb *= clamp(mix(1.0, fcLift, 0.95) * mix(1.0, fcLift2, 0.35), 0.25, 2.2);`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
  vec2 fcTilt = texture2D(fcRelief, vFcGround * fcRepeat).xy * 2.0 - 1.0;
  normal = normalize(normal + (viewMatrix * vec4(fcTilt.x, 0.0, fcTilt.y, 0.0)).xyz * 0.7);`,
      );
  };
  m.customProgramCacheKey = () => 'football pitch grain';
}

/** The pitch's paint as a texture, `k` pixels a metre (pitchCanvas). */
function paintTexture(k: number): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(pitchCanvas(k));
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.flipY = false;
  tex.anisotropy = 8;
  return tex;
}

/**
 * Metres from the pitch's middle within which its paint is drawn in full (FINE pixels a metre, COARSE on Low and on a
 * phone), and beyond which that picture is let go again: further off a small one (FAR) looks the same, the full one
 * (2120 by 1220 pixels, about 14 MB on the graphics chip) was built at the start for every player, wherever they were.
 * The training starts at 230 m (world/footballLife.ts).
 */
const PAINT_NEAR = 260;
const PAINT_GONE = 330;
const FINE = 20;
const COARSE = 10;
const FAR = 5;
/** The car park's picture, pixels a metre (594 by 1404 at 18: 4.4 MB with its smaller copies). */
const PARK_K = 18;

/** The goal nets' resting scale and their swell after a goal. */
interface Net {
  mesh: THREE.Object3D;
  at: number;
}

export class FootballGround {
  readonly group = new THREE.Group();
  private lampMat: THREE.MeshStandardMaterial | null = null;
  private glows: THREE.InstancedMesh | null = null;
  private pool: THREE.Mesh | null = null;
  private uniforms = { color: { value: LED.clone() }, strength: { value: 0 }, size: { value: 1.5 } };
  private poolUniforms = {
    color: { value: LED.clone() },
    strength: { value: 0 },
    lawn: { value: 1 },
    box: { value: new THREE.Vector4(S.length / 2 - 1, S.length / 2 + 7, S.width / 2 - 1, S.width / 2 + 6) },
    masts: { value: [0, 1, 2, 3].map(() => new THREE.Vector4(0, 0, 1, 1)) },
  };
  private nets = new Map<string, Net>();
  /** The willows' trunks: in their plain colours on Low, in the trees' bark above it */
  private trunks: { mesh: THREE.Mesh; plain: THREE.Material; bark: THREE.Material } | null = null;
  private clock = 0;
  /** The pitch's paint, its far picture, and the full one with its pixels a metre (0: none) */
  private paint: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> | null = null;
  private farPaint: THREE.Texture | null = null;
  private paintK = 0;
  /** The car park's wear and its puddles (not on Low nor a phone), painted once somebody is near */
  private park: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> | null = null;
  private puddles: THREE.Mesh | null = null;
  /** How bright the floodlights are now, 0 to 1 (world/footballLife.ts reads it: the evening training). */
  lit = 0;
  /** Their light on what stands on the pitch, for world/streetLights.ts `flood`: where, and how many times the night's own it is now */
  readonly pitchAt: Pitch;
  flood = 0;
  /** The ground's level (the origin's ground, house.ground plus the relief there). */
  readonly y: number;

  /** `coarse`: the pitch's paint at COARSE pixels a metre (Low, a phone), asked again as the preset changes */
  constructor(private ground: number, private phone: boolean, private coarse: () => boolean = () => phone, private renderer?: THREE.WebGLRenderer) {
    this.group.name = 'football ground';
    this.y = ground + terrain.height(S.centre[0], S.centre[1]);
    this.pitchAt = { x: S.centre[0], y: this.y, z: S.centre[1], way: [U[0], U[1]], half: [S.length / 2 + 2, S.width / 2 + 2] };
    this.group.add(this.pitch());
  }

  /** Into the village's data before its tiles are built: the car park and the lane as ground covers, and the trees. */
  addToVillage(data: VillageData): void {
    const cover = (m: string, ring: number[][]): Prism => ({ m, y0: -0.16, y1: -0.08, d: 8, p: [ring.map(([x, z]) => [x, z] as [number, number])] });
    const prisms = (data.prisms ??= []);
    // The gravel bays (shared/football.json `parking`) are holes in the asphalt: the paving under them would win.
    const { bays, lamps } = S.parking;
    const strips = bays.map((b) => [fcAt(b.u0, b.w0), fcAt(b.u1, b.w0), fcAt(b.u1, b.w1), fcAt(b.u0, b.w1)]);
    for (const r of S.surfaces.asphalt) {
      const park = cover('rd_asphalt', r);
      park.p.push(...strips.map((q) => [...q].reverse()));
      prisms.push(park);
    }
    for (const q of strips) prisms.push({ ...cover('gravel', q), y0: -0.15, y1: -0.075 });
    for (const [u, w, side] of lamps) {
      const [x, z] = fcAt(u, w);
      (data.poles ??= []).push({ x, z, y: this.ground + terrain.height(x, z), arm: [U[0] * side, U[1] * side], k: 'post' });
    }
    // A clipped hedge behind the clubhouse and the stand, with a gap to walk through, and one along the south edge.
    for (const [u0, w0, u1, w1, h] of [[-54, 44.2, -8, 43.4, 1.5], [-5.6, 43.4, 50, 42.6, 1.5], [58.6, -36.4, 72.6, -36.9, 1.25]]) {
      const len = Math.hypot(u1 - u0, w1 - w0);
      const nu = (-(w1 - w0) / len) * 0.38;
      const nw = ((u1 - u0) / len) * 0.38;
      const n = Math.ceil(len / 8);
      for (let i = 0; i < n; i++) {
        const at = (t: number, side: number) => fcAt(u0 + ((u1 - u0) * t) / n + nu * side, w0 + ((w1 - w0) * t) / n + nw * side);
        prisms.push({ m: 'nb_hedge', y0: -0.15, y1: h, d: 8, p: [[at(i, -1), at(i + 1, -1), at(i + 1, 1), at(i, 1)]] });
      }
    }
    for (const r of S.surfaces.concrete) prisms.push(cover('rd_concrete', r));
    for (const t of S.trees) data.trees.push({ x: t.x, z: t.z, y: this.ground + terrain.height(t.x, t.z) + t.y + 0.1, h: t.h, r: t.r });
  }

  /** The model (tools/football.py) once loaded: the nets' and fences' mesh, the lamps. */
  dress(model: THREE.Object3D): void {
    const goalNet = meshTexture(this.phone ? 128 : 256, 1.2, 0.12, 0.012, '#f2f2ee', false);
    const fence = meshTexture(this.phone ? 128 : 256, 1.0, 0.05, 0.004, '#2f4a33', true);
    const ballNet = meshTexture(this.phone ? 128 : 256, 1.5, 0.125, 0.01, '#1e2420', false);
    const twigs = new THREE.CanvasTexture(twigCanvas(this.phone ? 128 : 512));
    twigs.colorSpace = THREE.SRGBColorSpace;
    twigs.flipY = false; // as the model's own pictures lie
    twigs.anisotropy = 4;
    // In one pass: three draws a two-sided see-through mesh twice (its back faces, then its front), and the nets and
    // fences are big on the screen near the pitch (6.5 ms of a frame on High on the integrated Radeon). Their sides are
    // one colour, so the order they blend in doesn't show. Not cut out (alphaTest): far off the wires' mipmaps fade, and
    // cut out the fences would break up into dashes there.
    const seeThrough = (map: THREE.Texture, color: string, opacity: number) =>
      new THREE.MeshStandardMaterial({ map, color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide, roughness: 0.9, forceSinglePass: true });
    const byName: Record<string, THREE.Material> = {
      fb_net: seeThrough(goalNet, '#ffffff', 1),
      fb_fence: seeThrough(fence, '#ffffff', 0.95),
      fb_ballnet: seeThrough(ballNet, '#ffffff', 0.9),
      fb_twigs: seeThrough(twigs, '#b9ae9c', 1),
    };
    const lamps: number[][] = (model.children.find((o) => o.userData.lamps)?.userData.lamps as number[][] | undefined) ?? [];
    model.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const m = mesh.material as THREE.MeshStandardMaterial;
      const swap = byName[m.name];
      if (swap) {
        mesh.material = swap;
        mesh.castShadow = false;
        mesh.renderOrder = 5;
        mesh.userData.noAO = true;
      }
      if (m.name === 'fb_willow' && !this.phone) {
        // The trees' own bark on Medium and up (its pictures come with theirs); the colour per vertex is for without.
        const bark = barkMaterial();
        bark.color.setScalar(4.2);
        this.trunks = { mesh, plain: m, bark };
      }
      if (m.name === 'fb_lamp') {
        this.lampMat = m;
        m.emissive = LED.clone();
        m.emissiveIntensity = 0;
      }
      if (mesh.name.startsWith('fb_goalnet_')) this.nets.set(mesh.name.slice('fb_goalnet_'.length), { mesh, at: -1 });
    });
    // The glows round the lamps (their places in the model's frame, the model's origin on the ground).
    if (lamps.length) {
      const additive = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false } as const;
      const glows = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: glowVertex, fragmentShader: glowFragment, ...additive }), lamps.length);
      const m4 = new THREE.Matrix4();
      lamps.forEach(([x, y, z, dx, dy, dz], i) => glows.setMatrixAt(i, m4.makeTranslation(model.position.x + x + dx * 0.12, model.position.y + y + dy * 0.12, model.position.z + z + dz * 0.12)));
      glows.frustumCulled = false;
      glows.raycast = () => {};
      glows.renderOrder = 60;
      glows.userData.noAO = true;
      this.glows = glows;
      this.group.add(glows);
      // Where each mast's lamps aim on the pitch, for the pool's brighter patches.
      const aims = lamps.map(([x, y, z, dx, dy, dz]) => {
        const t = dy < -0.05 ? y / -dy : 30;
        return fcFrame(model.position.x + x + dx * t, model.position.z + z + dz * t);
      });
      for (let i = 0; i < 4; i++) {
        const pair = aims.slice(i * 2, i * 2 + 2);
        if (!pair.length) continue;
        const u = pair.reduce((a, p) => a + p[0], 0) / pair.length;
        const w = pair.reduce((a, p) => a + p[1], 0) / pair.length;
        this.poolUniforms.masts.value[i].set(u, w, 22, 16);
      }
    }
  }

  /** A goal on the ground's pitch: that goal's net swells. */
  goal(id: string): void {
    const net = this.nets.get(id);
    if (net) net.at = this.clock;
  }

  /** Each frame; `eye`: where the camera is (the pitch's paint in full near it). */
  update(dt: number, eye?: THREE.Vector3): void {
    this.clock += dt;
    if (this.trunks) this.trunks.mesh.material = this.coarse() ? this.trunks.plain : this.trunks.bark;
    if (eye && this.paint) {
      const d = Math.hypot(eye.x - S.centre[0], eye.z - S.centre[1]);
      const k = d < PAINT_NEAR ? (this.coarse() ? COARSE : FINE) : d > PAINT_GONE ? 0 : this.paintK;
      if (k !== this.paintK) this.paintWith(k);
      this.wearPark(d < PAINT_NEAR && !this.coarse(), d > PAINT_GONE || this.coarse());
    }
    if (this.park && this.puddles) {
      // In the rain the whole car park shines with puddles of its own (world/wetGround.ts): these go, the wear shows less.
      const wet = Math.min(1, mood.wet * 2.5);
      this.park.material.opacity = 1 - 0.5 * wet;
      const left = 1 - Math.max(wet, Math.min(1, mood.snow * 4));
      this.puddles.visible = left > 0.02;
      (this.puddles.material as THREE.Material).opacity = left;
    }
    // On from dusk (the street lamps come on at the same ramp), full by night.
    const on = Math.min(1, Math.max(0, (mood.night - 0.03) / 0.22)) * powerLeft.value;
    this.lit = on;
    this.uniforms.strength.value = on;
    this.poolUniforms.strength.value = on;
    const far = eye ? Math.hypot(eye.x - S.centre[0], eye.z - S.centre[1]) : Infinity;
    // Half of the lawn's: with all of it white shorts, the balls and the goalposts burned out.
    this.flood = on * FLOOD * 0.5 * Math.min(1, Math.max(0, (FLOOD_NEAR + FLOOD_FADE - far) / FLOOD_FADE));
    if (this.pool) this.pool.visible = on > 0.01;
    if (this.glows) this.glows.visible = on > 0.01;
    if (this.lampMat) this.lampMat.emissiveIntensity = on * 6;
    for (const net of this.nets.values()) {
      const t = this.clock - net.at;
      let s = 1;
      if (net.at >= 0 && t < 1.6) s = 1 + 0.32 * Math.sin(Math.min(t / 0.12, 1) * Math.PI * 0.5) * Math.exp(-t * 3.2) * (t < 0.12 ? 1 : Math.cos((t - 0.12) * 11));
      net.mesh.scale.set(s, 1 + (s - 1) * 0.25, 1 + (s - 1) * 0.15);
    }
  }

  /** The pitch's paint at `k` pixels a metre (0: the far picture); a full one before is let go. */
  private paintWith(k: number): void {
    const mat = this.paint!.material;
    if (mat.map !== this.farPaint) mat.map?.dispose();
    mat.map = k ? paintTexture(k) : this.farPaint;
    this.paintK = k;
  }

  /** The car park's wear laid down (`on`) or let go again (`off`). */
  private wearPark(on: boolean, off: boolean): void {
    if (on && !this.park) {
      const map = new THREE.CanvasTexture(parkCanvas(PARK_K));
      map.colorSpace = THREE.SRGBColorSpace;
      map.flipY = false;
      map.anisotropy = 8;
      const decal = { transparent: true, depthWrite: false, polygonOffset: true } as const;
      this.park = new THREE.Mesh(
        this.quad(PARK_BOX.u0, PARK_BOX.u1, PARK_BOX.w0, PARK_BOX.w1, 0.02, PARK_BOX),
        snowy(new THREE.MeshStandardMaterial({ map, roughness: 0.93, polygonOffsetFactor: -2, polygonOffsetUnits: -4, ...decal }), { amount: 0.8 }),
      );
      this.park.name = 'football car park';
      this.puddles = new THREE.Mesh(this.puddleShapes(), new THREE.MeshStandardMaterial({ color: '#2b2822', vertexColors: true, roughness: 0.05, polygonOffsetFactor: -3, polygonOffsetUnits: -6, ...decal }));
      this.puddles.name = 'football puddles';
      [this.park, this.puddles].forEach((m, i) => {
        m!.receiveShadow = true;
        m!.renderOrder = 2 + i;
        m!.raycast = () => {};
        m!.userData.noAO = true;
        this.group.add(m!);
      });
    } else if (off && this.park && this.puddles) {
      this.park.material.map?.dispose();
      for (const m of [this.park, this.puddles]) {
        this.group.remove(m);
        m.geometry.dispose();
        (m.material as THREE.Material).dispose();
      }
      this.park = this.puddles = null;
    }
  }

  /** The puddles: uneven rounds, see-through at the rim (the fourth number of their colour per vertex). */
  private puddleShapes(): THREE.BufferGeometry {
    const pos: number[] = [];
    const colour: number[] = [];
    const index: number[] = [];
    const N = 28;
    for (const [u, w, a, b, turn] of PUDDLES) {
      const first = pos.length / 3;
      const put = (r: number, t: number, alpha: number) => {
        const wave = 1 + 0.2 * Math.sin(t * 2 + u) + 0.13 * Math.sin(t * 3 + w) + 0.07 * Math.sin(t * 7 + u * w);
        const p = Math.cos(t) * a * r * wave;
        const q = Math.sin(t) * b * r * wave;
        const [x, z] = fcAt(u + p * Math.cos(turn) - q * Math.sin(turn), w + p * Math.sin(turn) + q * Math.cos(turn));
        pos.push(x, this.ground + terrain.height(x, z) + 0.024, z);
        colour.push(1, 1, 1, alpha);
      };
      put(0, 0, 0.62);
      for (const [r, alpha] of [[0.6, 0.6], [0.86, 0.34], [1.12, 0]]) for (let i = 0; i < N; i++) put(r, (i / N) * Math.PI * 2, alpha);
      for (let i = 0; i < N; i++) {
        const j = (i + 1) % N;
        index.push(first, first + 1 + j, first + 1 + i);
        for (const ring of [0, N]) {
          const [p, q] = [first + 1 + ring + i, first + 1 + ring + j];
          index.push(p, q, p + N, q, q + N, p + N);
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(colour, 4));
    g.setIndex(index);
    return g;
  }

  /** A sheet over the ground from (u0, w0) to (u1, w1), `lift` over it; its picture spans `box`. */
  private quad(u0: number, u1: number, w0: number, w1: number, lift: number, box: { u0: number; u1: number; w0: number; w1: number }, extra = false): THREE.BufferGeometry {
    const pos: number[] = [];
    const uv: number[] = [];
    const uw: number[] = [];
    const n = 8;
    for (let j = 0; j <= n; j++) {
      for (let i = 0; i <= n; i++) {
        const u = u0 + ((u1 - u0) * i) / n;
        const w = w0 + ((w1 - w0) * j) / n;
        const [x, z] = fcAt(u, w);
        pos.push(x, this.ground + terrain.height(x, z) + lift, z);
        uv.push((u - box.u0) / (box.u1 - box.u0), (w - box.w0) / (box.w1 - box.w0));
        uw.push(u, w);
      }
    }
    const index: number[] = [];
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const a = j * (n + 1) + i;
        index.push(a, a + n + 1, a + 1, a + 1, a + n + 1, a + n + 2);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    if (extra) g.setAttribute('uw', new THREE.Float32BufferAttribute(uw, 2));
    g.setIndex(index);
    g.computeVertexNormals();
    // Facing up whichever way the frame turns.
    if ((g.attributes.normal as THREE.BufferAttribute).getY(0) < 0) {
      g.setIndex(index.map((_, i, a) => a[i - (i % 3) + [0, 2, 1][i % 3]]));
      g.computeVertexNormals();
    }
    return g;
  }

  /** The pitch's decal over the lawn and the floodlights' pool over it. */
  private pitch(): THREE.Object3D {
    const { rail } = S;
    const out = new THREE.Group();
    const tex = paintTexture(FAR);
    this.farPaint = tex;
    const paint = new THREE.Mesh(
      this.quad(rail.u0, rail.u1, rail.w0, rail.w1, 0.012, rail),
      new THREE.MeshStandardMaterial({ map: tex, transparent: true, depthWrite: false, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }),
    );
    if (this.renderer && !this.phone) grassGrain(paint.material, grassMaterial(this.renderer));
    snowy(paint.material); // lying snow covers the paint as it does the lawn round it
    this.paint = paint;
    paint.name = 'football pitch';
    paint.receiveShadow = true;
    paint.renderOrder = 2; // after the lawn under it
    paint.raycast = () => {};
    paint.userData.noAO = true;
    out.add(paint);
    const pool = new THREE.Mesh(
      this.quad(rail.u0 - 4, rail.u1 + 4, rail.w0 - 4, rail.w1 + 3, 0.02, rail, true),
      new THREE.ShaderMaterial({
        uniforms: this.poolUniforms,
        vertexShader: poolVertex,
        fragmentShader: poolFragment,
        transparent: true,
        depthWrite: false,
        fog: false,
        blending: THREE.CustomBlending,
        blendEquation: THREE.AddEquation,
        blendSrc: THREE.DstColorFactor,
        blendDst: THREE.OneFactor,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -6,
      }),
    );
    pool.name = 'football floodlit';
    pool.renderOrder = 60;
    pool.raycast = () => {};
    pool.onBeforeRender = (_renderer, scene, camera) => {
      const eye = camera.matrixWorld.elements;
      const clear = scene.fog instanceof THREE.FogExp2 ? airClear(Math.hypot(eye[12] - S.centre[0], eye[14] - S.centre[1]), scene.fog.density, eye[13]) : 1;
      this.poolUniforms.lawn.value = (clear * LAWN) / (clear * LAWN + 1 - clear);
      (pool.material as THREE.ShaderMaterial).uniformsNeedUpdate = true;
    };
    pool.userData.noAO = true;
    pool.visible = false;
    this.pool = pool;
    out.add(pool);
    return out;
  }
}
