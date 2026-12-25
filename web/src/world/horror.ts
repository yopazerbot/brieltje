import * as THREE from 'three';
import { arenaOf } from '../../shared/arenas.mjs';
import { bigOf } from '../../shared/zombies.mjs';
import { footstep, surfaceOf } from '../footsteps';
import { sound } from '../sound';
import type { ModeView } from '../ui/games';
import type { Bells } from './bells';
import { fogOf, powerOf, shareOut, turns } from './horrorPlan';
import { powerLeft } from './power';
import type { StreetLights } from './streetLights';
import type { Torch } from './torch';

/**
 * Horror night: how the Zombies game looks and sounds in the evening's part for sixteen and older, when the host ticked it
 * (server/part2.mjs; the game's state says `horror`, a page alone never has it). Nothing jumps at anybody and nobody
 * screams: the dark closes in, and you hear what you cannot place.
 *
 * - It is night, whatever the weather was, with fog that thickens with the waves (world/weather.ts hold, setMist).
 * - The street lamps round the place go out one by one, some every wave, all of them by the sixth (world/horrorPlan.ts):
 *   each with a small sound of its own, from where it stands. The houses' windows and the church's floodlights follow.
 *   What is left is the torches. A lamp goes out once and stays out: nothing flickers, so nothing here flashes.
 * - The zombies' eyes catch your torch (`Glints`): two points in the fog before you see who they belong to. Your team's
 *   torches show as a light at their hands.
 * - Before a wave with a big one the church bell tolls (world/bells.ts).
 * - Now and then steps behind you, coming closer. They stop when you look.
 *
 * All of it is drawn and heard here, from the wave the server tells: no message of its own, one draw call.
 */

/** m round the place's middle: its lamps (further off the fog hides them). */
const LAMPS_R = 220;
/** The toll before a big wave: strokes, and s from one to the next. */
const TOLL = [4, 4.4] as const;
/** Steps behind you: s from one time to the next, how many, s apart, and from how far to how near (m). */
const STEPS = { every: [50, 110], many: [5, 8], gap: 0.62, from: 10, to: 3.6 } as const;
/** m: with somebody or a zombie this near behind you there is no need for them. */
const ALONE = 16;
/** m: eyes and torches are drawn up to here, and where they start to fade. */
const GLINT_FAR = 46;
const GLINT_FADE = 30;
/** cos of the torch's edge (world/torch.ts BEAM) and of its middle */
const EDGE = Math.cos(0.42);
const MIDDLE = Math.cos(0.12);
const EYES = new THREE.Color(0.95, 1.0, 0.62);
const TORCH = new THREE.Color(1.0, 0.84, 0.58);
const MOST = 160;

const vertex = /* glsl */ `
  attribute vec4 at; // where, and its size (m)
  attribute vec3 tint;
  uniform float pixel; // m a metre away: the least it is drawn, so it never falls between the screen's pixels
  varying vec2 vUv;
  varying vec3 vTint;
  void main() {
    vUv = position.xy * 2.0;
    vTint = tint;
    vec4 c = viewMatrix * vec4(at.xyz, 1.0);
    float far = max(-c.z, 0.1);
    c.xyz *= 1.0 - min(0.09, 0.3 * far) / far; // a little nearer than the face it is on
    c.xy += position.xy * max(at.w, pixel * far);
    gl_Position = projectionMatrix * c;
  }`;
const fragment = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vTint;
  void main() {
    float r = dot(vUv, vUv);
    gl_FragColor = vec4(vTint * (exp(-r * 9.0) * 2.2 + exp(-r * 2.6) * 0.3) * (1.0 - smoothstep(0.55, 1.0, r)), 1.0);
  }`;

/** Points of light turned to the eye, all in one draw call: the zombies' eyes and the others' torches. */
class Glints {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private at = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4).setUsage(THREE.DynamicDrawUsage);
  private tint = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 3), 3).setUsage(THREE.DynamicDrawUsage);
  private n = 0;

  constructor() {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute('at', this.at);
    g.setAttribute('tint', this.tint);
    g.instanceCount = 0;
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: { pixel: { value: 0.0016 } }, vertexShader: vertex, fragmentShader: fragment, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    }));
    this.mesh.name = 'horror glints';
    this.mesh.frustumCulled = false;
    this.mesh.raycast = () => {}; // never in the way of a shot
    this.mesh.userData.noAO = true;
    this.mesh.renderOrder = 61;
    this.mesh.visible = false;
  }

  begin(): void {
    this.n = 0;
  }
  add(p: THREE.Vector3, size: number, color: THREE.Color, strength: number): void {
    if (this.n >= MOST || strength < 0.01) return;
    this.at.setXYZW(this.n, p.x, p.y, p.z, size);
    this.tint.setXYZ(this.n, color.r * strength, color.g * strength, color.b * strength);
    this.n++;
  }
  /** `pixel`: a pixel's size a metre away. */
  end(pixel: number): void {
    this.mesh.visible = this.n > 0;
    this.mesh.geometry.instanceCount = this.n;
    this.mesh.material.uniforms.pixel.value = pixel * 1.5;
    if (!this.n) return;
    for (const [a, size] of [[this.at, 4], [this.tint, 3]] as const) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, this.n * size);
      a.needsUpdate = true;
    }
  }
}

export interface HorrorDeps {
  lamps: StreetLights;
  bells: Bells;
  /** The zombies' heads as they are placed for a shot (world/zombies.ts `hits`): a group each, its body first, then its head. */
  heads: THREE.Group;
  /** The torch on your gun; null: none here (a phone), and then it stays lighter. */
  torch: Torch | null;
  /** The other players here: where (their feet), which way they look, up and on foot or not. */
  others: () => Iterable<{ at: THREE.Vector3; yaw: number; alive: boolean; car: boolean }>;
  /** The ground at a place, near a height. */
  groundAt: (x: number, z: number, y: number) => { y: number; mat?: string };
  /** The last lamp went out. */
  dark: () => void;
}

export class HorrorNight {
  private glints = new Glints();
  readonly mesh = this.glints.mesh;
  /** A horror night is being played here. */
  on = false;
  /** The fog wanted (world/weather.ts setMist). */
  fog = 0;
  private wave = 0;
  private phase = '';
  private since = 0;
  private place = '';
  /** The lamps round the place in the order they go out; which are out now */
  private near: ReturnType<typeof turns> = [];
  private out = new Set<number>();
  private known = -1;
  private share = 0;
  private said = false;
  private tolled = 0;
  /** Steps behind you: s to the next time, the steps left, s to the next one */
  private stepIn = 40;
  private steps = 0;
  private stepsOf = 0;
  private stepAt = 0;
  private side = 1;
  private v = new THREE.Vector3();
  private w = new THREE.Vector3();
  private look = new THREE.Vector3();
  private flat = new THREE.Vector3();
  private grey = new THREE.Vector3();

  constructor(private deps: HorrorDeps) {}

  private get torch(): boolean {
    return !!this.deps.torch;
  }

  /** The game as the server tells it (main.ts followGame); true as a horror night begins. */
  follow(view: ModeView): boolean {
    const on = view.kind === 'zombies' && view.horror === true && view.phase !== 'done';
    const begins = on && !this.on;
    if (begins) this.begin();
    if (!on && this.on) this.end();
    if (!on) return false;
    const wave = view.zombies?.wave ?? 0;
    const phase = view.phase ?? '';
    // How long this wave has been on: from when this page saw it begin; one that came in the middle takes it as long ago.
    if (wave !== this.wave || phase !== this.phase) {
      const began = phase === 'wave' && this.phase === 'break';
      this.since = began ? 0 : Infinity;
      if (phase === 'break' && bigOf(wave + 1) > 0 && this.tolled !== wave + 1 && this.phase !== '') {
        this.tolled = wave + 1;
        this.deps.bells.toll(...TOLL);
      }
      if (wave < this.wave) (this.said = false), (this.tolled = 0); // a room that begins again: its lamps are back
      this.wave = wave;
      this.phase = phase;
    }
    const place = arenaOf(view.zombies?.place).id;
    if (place !== this.place) {
      this.place = place;
      this.known = -1; // its lamps: looked up again
    }
    this.fog = fogOf(wave || 1, this.torch);
    return begins;
  }

  private begin(): void {
    this.on = true;
    this.wave = 0;
    this.phase = '';
    this.place = '';
    this.said = false;
    this.tolled = 0;
    this.stepIn = 40 + Math.random() * 40;
    this.steps = 0;
  }

  private end(): void {
    this.on = false;
    this.fog = 0;
    this.share = 0;
    this.steps = 0;
  }

  /** The lamps round the place, once they are there (the village comes in after the start). */
  private find(): void {
    if (this.deps.lamps.count === this.known) return;
    const heads = this.deps.lamps.heads();
    this.known = heads.length;
    const a = arenaOf(this.place) as { center?: number[]; home?: number[] };
    const [x, z] = a.center ?? a.home ?? [0, 0];
    this.near = turns(heads, x, z, LAMPS_R);
  }

  /**
   * Every frame. `eye`: the camera; `density`: the scene's fog; `you`: your feet and whether you are up, on foot and in the
   * fight; `height`: the picture's, in pixels.
   */
  update(dt: number, eye: THREE.PerspectiveCamera, density: number, you: { x: number; y: number; z: number; up: boolean }, height: number): void {
    this.since += dt;
    const want = this.on ? shareOut(this.wave, this.phase === 'wave' ? this.since : Infinity, this.torch) : 0;
    this.share = want;
    powerLeft.value += Math.max(-dt / 5, Math.min(dt / 5, powerOf(want) - powerLeft.value));
    this.switchLamps(want, eye.position);
    if (!this.on) {
      if (this.mesh.visible) this.glints.begin(), this.glints.end(0);
      return;
    }
    this.eyes(eye, this.deps.torch?.level ?? 0, density, height);
    this.behind(dt, eye, you);
  }

  /** The lamps whose turn it is, out or back; two a frame at most (each writes a part of the pools' sheet). */
  private switchLamps(share: number, ear: THREE.Vector3): void {
    if (this.on) this.find();
    let left = 2;
    for (const i of this.out) {
      if (left <= 0) return;
      const l = this.near.find((q) => q.i === i);
      if (l && l.n < share) continue;
      this.deps.lamps.cut(i, false);
      this.out.delete(i);
      left--;
    }
    if (!this.on) return;
    for (const l of this.near) {
      if (l.n >= share) break;
      if (this.out.has(l.i)) continue;
      if (left-- <= 0) return;
      this.deps.lamps.cut(l.i, true);
      this.out.add(l.i);
      if (this.since > 0 && this.since < Infinity && Math.hypot(l.x - ear.x, l.z - ear.z) < 70) lampDies(l);
    }
    if (share >= 1 && !this.said && this.near.length && this.out.size >= this.near.length && this.phase === 'wave') {
      this.said = true;
      this.deps.dark();
    }
  }

  /** The zombies' eyes in your torch, and the others' torches. */
  private eyes(eye: THREE.PerspectiveCamera, beam: number, density: number, height: number): void {
    const { v, w, look, flat, grey } = this;
    this.glints.begin();
    eye.getWorldDirection(look);
    const from = eye.position;
    const clear = (d: number) => Math.exp(-((d * density) ** 2)) * (1 - THREE.MathUtils.smoothstep(d, GLINT_FADE, GLINT_FAR));
    if (beam > 0.05) {
      for (const g of this.deps.heads.children) {
        const [body, head] = g.children as THREE.Mesh[];
        if (!head?.visible) continue;
        v.copy(head.position); // their group stands at the middle of the world, and a head moves in it
        const d = v.distanceTo(from);
        if (d > GLINT_FAR || d < 1) continue;
        w.copy(v).sub(from).divideScalar(d);
        const lit = THREE.MathUtils.smoothstep(w.dot(look), EDGE, MIDDLE);
        if (lit <= 0) continue;
        const yaw = body.rotation.y, size = head.scale.x;
        flat.set(Math.sin(yaw), 0, Math.cos(yaw)); // the way it faces
        const facing = THREE.MathUtils.smoothstep(-flat.dot(w), 0.3, 0.75);
        if (facing <= 0) continue;
        const much = 2.4 * beam * lit * facing * clear(d) * (0.35 + 0.65 * THREE.MathUtils.smoothstep(d, 3, 10));
        grey.set(flat.z, 0, -flat.x); // across the face
        for (const s of [-1, 1]) {
          v.copy(head.position).addScaledVector(flat, 0.1 * size).addScaledVector(grey, 0.033 * size * s);
          v.y += 0.02 * size;
          this.glints.add(v, 0.034 * size, EYES, much);
        }
      }
    }
    for (const o of this.deps.others()) {
      if (!o.alive || o.car) continue;
      flat.set(-Math.sin(o.yaw), 0, -Math.cos(o.yaw)); // a player's yaw 0 looks to -z
      v.copy(o.at).addScaledVector(flat, 0.45);
      v.y += 1.25;
      const d = v.distanceTo(from);
      if (d > GLINT_FAR || d < 1.2) continue;
      w.copy(v).sub(from).divideScalar(d);
      const at = Math.max(0, -flat.dot(w)); // it shines your way
      this.glints.add(v, 0.16 + 0.5 * at ** 6, TORCH, (0.5 + 3 * at ** 4) * clear(d));
    }
    this.glints.end((2 * Math.tan((eye.fov * Math.PI) / 360)) / Math.max(1, height));
  }

  /** Steps behind you, while nothing is there: they come closer, and stop when you turn round. */
  private behind(dt: number, eye: THREE.PerspectiveCamera, you: { x: number; y: number; z: number; up: boolean }): void {
    const { look, flat, v } = this;
    eye.getWorldDirection(look);
    flat.set(-look.x, 0, -look.z).normalize(); // straight behind
    if (!this.steps) {
      this.stepIn -= dt;
      if (this.stepIn > 0 || !you.up) return;
      if (this.company(you, flat)) {
        this.stepIn = 8; // not alone back there: later
        return;
      }
      this.stepIn = STEPS.every[0] + Math.random() * (STEPS.every[1] - STEPS.every[0]);
      this.steps = this.stepsOf = STEPS.many[0] + Math.floor(Math.random() * (STEPS.many[1] - STEPS.many[0] + 1));
      this.stepAt = 0;
      this.side = Math.random() < 0.5 ? -1 : 1;
      this.back.copy(flat);
    }
    if (!you.up || flat.dot(this.back) < 0.2) { // you looked round: nothing there
      this.steps = 0;
      return;
    }
    this.stepAt -= dt;
    if (this.stepAt > 0) return;
    this.stepAt = STEPS.gap * (0.92 + Math.random() * 0.16);
    const k = 1 - (this.steps - 1) / Math.max(1, this.stepsOf - 1);
    const off = STEPS.from + (STEPS.to - STEPS.from) * k;
    this.steps--;
    // Along the way it began, a little to one side of you.
    v.set(you.x, you.y, you.z).addScaledVector(this.back, off);
    v.x += this.back.z * 1.3 * this.side;
    v.z -= this.back.x * 1.3 * this.side;
    const ground = this.deps.groundAt(v.x, v.z, you.y + 1);
    footstep(surfaceOf(ground.mat), 0.5 + 0.3 * k, { x: v.x, y: Number.isFinite(ground.y) ? ground.y : you.y, z: v.z });
  }
  private back = new THREE.Vector3();

  /** Somebody, or one of them, is behind you or close by. */
  private company(you: { x: number; z: number }, back: THREE.Vector3): boolean {
    const near = (x: number, z: number) => {
      const dx = x - you.x, dz = z - you.z, d = Math.hypot(dx, dz);
      return d < 5 || (d < ALONE && (dx * back.x + dz * back.z) / d > 0.2);
    };
    for (const o of this.deps.others()) if (o.alive && near(o.at.x, o.at.z)) return true;
    for (const g of this.deps.heads.children) {
      const head = g.children[1];
      if (head?.visible && near(head.position.x, head.position.z)) return true;
    }
    return false;
  }

  /** What it does now (the dev build's checks). */
  state(): Record<string, unknown> {
    return { on: this.on, wave: this.wave, phase: this.phase, since: this.since, share: +this.share.toFixed(3), fog: +this.fog.toFixed(3), power: +powerLeft.value.toFixed(3), lamps: this.near.length, out: this.out.size, glints: this.mesh.geometry.instanceCount, steps: this.steps };
  }
  /** The dev build: the steps behind you, now. */
  stepsNow(): void {
    this.stepIn = 0;
  }
}

/** A street lamp giving out, heard from where it stands: a tick in its box, its hum dying away. Quiet, no bang. */
function lampDies(at: { x: number; y: number; z: number }): void {
  const c = sound.context();
  const out = c && sound.at(at.x, at.y, at.z, 6, true, 'walls');
  if (!c || !out) return;
  const t = c.currentTime + 0.02;
  const g = c.createGain();
  g.connect(out);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.5, t + 0.004);
  g.gain.exponentialRampToValueAtTime(0.09, t + 0.05);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 1.1);
  // The mains' hum (100 Hz and its overtones), falling a little as it goes.
  for (const [f, a] of [[100, 0.5], [200, 0.35], [400, 0.16], [1600, 0.05]]) {
    const o = c.createOscillator();
    o.type = f === 1600 ? 'square' : 'sawtooth';
    o.frequency.setValueAtTime(f, t);
    o.frequency.exponentialRampToValueAtTime(f * 0.72, t + 1.1);
    const og = c.createGain();
    og.gain.value = a * 0.5;
    o.connect(og).connect(g);
    o.start(t);
    o.stop(t + 1.15);
  }
}
