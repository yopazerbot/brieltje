import * as THREE from 'three';
import { gpuName, guessFromName } from '../graphics';
import { daylight } from './daylight';
import { snowCover } from './snowCover';
import { noonSunHeight, dayNow } from './season';
import type { Foot } from './spiritLimbs';
import { loadSpiritModel, type SpiritLevel, type SpiritModel } from './spiritModel';
import { meetBody } from './spiritPaint';
import { SLEEP, SpiritPose, smooth, type Footing, type Mood, type Strike, type StrikeKind } from './spiritPose';
import { eyeMaterial, hairMaterial, heartMaterial, patchMaterial, SPLATS, spiritUniforms, woodMaterial } from './spiritSkin';

/**
 * The Brook Spirit, as it is drawn: an old pollard willow from the bank that gets up. Its arms are grown wood (one ends
 * in a torn-out root ball full of stones, one in a hand of roots), its face the burrs of its crown, a plank and fence
 * wire are grown into its back, and in the split of its stem, behind six plates of bark, hangs a light.
 *
 * It takes inputs and draws what they say; the fight itself (world/spiritFight.ts, shared/brookSpirit.mjs) sets them:
 *   open     its plates stand open and the light can be hit; shut, only thin lines of light are left between them
 *   shield   its lights are lit: the plates are pressed shut
 *   anger    0..1: the light goes from green-white to amber, the rods on its head stand up and shiver
 *   health   0..1: its rods snap off one by one, light comes through its bark
 *   tell     the strike it winds up for; asleep, down, under, fade: see the fields
 *
 * How it moves: world/spiritPose.ts. Its model and maps: world/spiritModel.ts. Its materials: world/spiritSkin.ts.
 * Draw calls: stem, limbs, what hangs and swings, the light, the eyes; on Medium and up its shadow (two), on Low and
 * phones a soft dark patch on the ground instead.
 */

export type SpiritLook = 'low' | 'high';

/** Beyond these (m) the middle and the far model are drawn; Low never draws the near one. */
const LEVELS = { high: [22, 80], low: [0, 34] } as const;

/** The light inside it: cold green-white, and amber when angered (linear). */
const COLD = new THREE.Color('#b9ffd0');
const AMBER = new THREE.Color('#ff9a32');

/**
 * Whether its point light suits this graphics chip: a graphics card, not an integrated chip, where it costs about
 * 0.6 ms a frame (it lights every lit pixel on the screen). For the constructor's `withLight`.
 */
export function spiritLightFits(renderer: THREE.WebGLRenderer): boolean {
  const q = guessFromName(gpuName(renderer));
  return q === 'high' || q === 'ultra';
}

let lamp: THREE.PointLight | null = null;

/**
 * Its point light, made once and put in the scene with no strength: call at the game's start (where spiritLightFits
 * says it suits the chip). Three compiles every lit material again whenever the scene's number of lights changes; with
 * this light in the scene from the start, making, showing or hiding the creature changes nothing there. The creature
 * then moves it to its heart and lights it each frame, and turns it off when it fades out or is disposed of. Without
 * it, a creature with `withLight` brings a light of its own (and that recompile when it appears).
 */
export function prepareSpiritLight(scene: THREE.Scene): THREE.PointLight {
  if (!lamp) {
    lamp = new THREE.PointLight(COLD, 0, 20, 2);
    lamp.name = 'brook-spirit-light';
    lamp.userData.ignoreRay = true;
  }
  if (lamp.parent !== scene) scene.add(lamp);
  return lamp;
}

/** That light, where it is in the scene (a blast borrows it while the creature is away, world/blastLight.ts). */
export const spiritLamp = (): THREE.PointLight | null => (lamp?.parent ? lamp : null);

/** The model and its maps for a look, fetched once each; null if they can't be. */
export const loadBrookSpirit = (look: SpiritLook, renderer?: THREE.WebGLRenderer): Promise<SpiritModel | null> => loadSpiritModel(look === 'low', renderer);

/** An attack being wound up for: `left` s of its `len` to go until it lands at `at` (the world). */
export interface SpiritTell {
  kind: StrikeKind;
  at: THREE.Vector3;
  left: number;
  len: number;
}
export type SpiritThud = 'step' | 'slam' | 'dig' | 'fall';

const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));
const ease = (a: number, b: number, rate: number, dt: number): number => a + (b - a) * (1 - Math.exp(-rate * dt));
/** s it takes to get up. */
const WAKES = 3;
/** s its rearing up takes. */
const ROAR = 2.2;
/** s after a strike landed that the body is still in it. */
const AFTER = 1.8;

export class BrookSpirit {
  /** Where its light hangs when it stands. rotation.y turns it; its front is +z. */
  readonly group = new THREE.Group();
  open = 0;
  shield = 0;
  anger = 0;
  /** 0..1: gone altogether at 1 */
  fade = 0;
  health = 1;
  /** The height of the ground under it in the world; null for not known. */
  ground: number | null = null;
  /** The attack it is winding up for, or null. */
  tell: SpiritTell | null = null;
  /** Asleep: an old pollard on the bank, its eyes shut. */
  asleep = false;
  /** 0..1: brought down. */
  down = 0;
  /** 0..1: gone into the ground. */
  under = 0;
  /** 0..1: running with its head down. */
  charge = 0;
  /** 0..1: rooted for good (beaten): a willow in leaf. */
  rooted = 0;
  /** 0..1 each: its club arm and its hand arm hang limp. */
  limpL = 0;
  limpR = 0;
  /** Bark plates still on (bits 0 to 5). */
  plates = 63;
  /** Where it looks (the world), or null. */
  watch: THREE.Vector3 | null = null;
  /** How deep it stands in the brook, m. */
  soak = 0.5;
  /** The ground's height in the world at (x, z), for its feet; without it they stand at `ground`. */
  floor: ((x: number, z: number) => number) | null = null;
  /** Moves a foot's spot out of what stands there (the trees' trunks). */
  clear: ((p: THREE.Vector3) => void) | null = null;
  /** Its weight on the ground: a foot planted, a blow landed, dug in, or the whole of it fallen. */
  onThud: (kind: SpiritThud, at: THREE.Vector3) => void = () => {};

  readonly pose: SpiritPose;
  private body = new THREE.Group();
  private skeleton: THREE.Skeleton;
  private stem: THREE.SkinnedMesh;
  private limb: THREE.SkinnedMesh;
  private hair: THREE.SkinnedMesh;
  private casters: THREE.SkinnedMesh[] = [];
  private heart: THREE.Mesh;
  private eyes: THREE.Mesh;
  private patch: THREE.Mesh;
  private patchDark: { value: number };
  private light: THREE.PointLight | null = null;
  private look: SpiritLook = 'high';
  private level: SpiritLevel | null = null;

  private u = spiritUniforms();
  private glow = { value: 1 };
  private eyeU = { uOpen: { value: 0 }, uGlow: { value: 1 }, uLook: { value: new THREE.Vector2() } };
  private mood: Mood = { asleep: 0, open: 0, anger: 0, down: 0, roar: 0, charge: 0, limpL: 0, limpR: 0 };
  private strike: Strike = { kind: 'slam', at: new THREE.Vector3(), left: 0, len: 1 };
  private striking = false;
  private landed = true;
  private roarT = -1;
  private fallen = false;
  private hurtT = 0;
  private time = Math.random() * 100;
  private blink = 3;
  private shook = 1;
  private leaves = 0.1;
  private placed = false;

  private velocity = new THREE.Vector3();
  private lastPos = new THREE.Vector3();
  private swing = new THREE.Vector3();
  private swingV = new THREE.Vector3();
  private chest = new THREE.Vector3();
  private lastChest = new THREE.Vector3();
  private watched = new THREE.Vector3();
  private tmp = new THREE.Vector3();
  private tmp2 = new THREE.Vector3();
  private q = new THREE.Quaternion();
  private lightColor = new THREE.Color();
  private lent = new THREE.Color();
  private splat = 0;
  /** How far its light reaches up to the arm it lifts, 0 to 1, and which arm that is (the hand's, else the club's) */
  private reach = 0;
  private reaching = false;
  private dries: number[] = new Array<number>(SPLATS).fill(0);
  /** Its light's colour now (linear) */
  get tint(): THREE.Color {
    return this.lightColor;
  }
  private one = new THREE.Vector3(1, 1, 1);
  private bone: Record<string, number> = {};
  private footing: Footing;

  /**
   * `withLight`: its point light on Medium and up. It lights every lit pixel on the screen a little; turning it on or
   * off later changes the scene's number of lights, which makes three.js compile every material again, so it is chosen
   * here.
   */
  constructor(private model: SpiritModel, look: SpiritLook = 'high', private withLight = true) {
    const { box, bones } = model;
    bones.forEach((b, i) => (this.bone[b.name] = i));
    this.pose = new SpiritPose(bones);
    this.pose.onStep = (_limb, at) => this.onThud('step', at);
    // The bones' matrices are worked out here, in the body's own space (not from a tree of objects).
    this.skeleton = new THREE.Skeleton(bones.map(() => new THREE.Bone()), bones.map((b) => new THREE.Matrix4().makeTranslation(-b.at.x, -b.at.y, -b.at.z)));
    const fine = !model.low;
    const skin = (g: THREE.BufferGeometry, m: THREE.Material): THREE.SkinnedMesh => {
      const mesh = new THREE.SkinnedMesh(g, m);
      box.decompose(mesh.position, mesh.quaternion, mesh.scale);
      mesh.bindMode = THREE.DetachedBindMode;
      mesh.bind(this.skeleton, box);
      mesh.frustumCulled = false;
      this.body.add(mesh);
      return mesh;
    };
    const first = model.parts.near ?? model.parts.mid!;
    this.stem = skin(first.stem, woodMaterial(model.maps.stem, this.u, fine));
    this.limb = skin(first.limb, woodMaterial(model.maps.limb, this.u, fine));
    this.hair = skin(model.hair, hairMaterial(this.u));
    this.stem.receiveShadow = this.limb.receiveShadow = this.hair.receiveShadow = true;
    if (fine) {
      // Its shadow: the middle model, drawn into the sun's map only.
      const unseen = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
      this.casters = [model.parts.mid!.stem, model.parts.mid!.limb].map((g) => {
        const m = skin(g, unseen);
        m.castShadow = true;
        return m;
      });
    }
    const hm = heartMaterial(this.u, this.glow);
    hm.uniforms.uBox.value.copy(box).premultiply(new THREE.Matrix4().makeTranslation(-model.heartAt.x, -model.heartAt.y, -model.heartAt.z));
    this.heart = new THREE.Mesh(model.heart, hm);
    this.eyes = new THREE.Mesh(eyeGeometry(model), eyeMaterial(this.u, this.eyeU));
    this.eyes.matrixAutoUpdate = false;
    this.heart.frustumCulled = this.eyes.frustumCulled = false;
    this.body.add(this.heart, this.eyes);
    const patch = patchMaterial();
    this.patchDark = patch.uniforms.uDark;
    this.patch = new THREE.Mesh(new THREE.PlaneGeometry(8.5, 8.5).rotateX(-Math.PI / 2), patch);
    this.patch.renderOrder = 1;
    this.patch.visible = !fine;
    this.group.add(this.body, this.patch);
    this.body.position.y = -model.heartAt.y;
    this.group.traverse((o) => {
      o.userData.ignoreRay = true;
      if ((o as THREE.Mesh).isMesh) o.raycast = () => {};
    });

    const g = this.group;
    const up = model.heartAt.y;
    this.footing = {
      yaw: 0,
      velocity: this.velocity,
      toWorld: (p) => p.applyQuaternion(g.quaternion).add(g.position).setY(p.y + g.position.y - up),
      toBody: (p) => {
        p.sub(g.position);
        p.y += up;
        return p.applyQuaternion(this.q.copy(g.quaternion).invert());
      },
      stand: (p) => this.stand(p),
    };
    this.setLook(look);
  }

  /** Medium and up ('high') or Low and phones ('low'). A model for the one can't show the other's near model. */
  setLook(look: SpiritLook): void {
    this.look = look;
    for (const m of this.casters) m.visible = look === 'high';
    this.patch.visible = look === 'low' || !this.casters.length;
    this.model.hair.setDrawRange(0, look === 'low' ? this.model.hairLight : Infinity);
    if (look === 'high' && this.withLight && !this.light) {
      if (lamp) this.light = lamp; // the one put in the scene at the start (prepareSpiritLight): no recompile
      else {
        this.light = new THREE.PointLight(COLD, 0, 20, 2);
        this.body.add(this.light);
      }
    } else if (look === 'low' && this.light) this.lightOff();
    this.level = null;
  }

  /** Its light out: the shared one stays in the scene with no strength; one of its own goes. */
  private lightOff(): void {
    if (!this.light) return;
    if (this.light === lamp) lamp.intensity = 0;
    else {
      this.body.remove(this.light);
      this.light.dispose();
    }
    this.light = null;
  }

  /** `p` put on the ground, clear of the trunks. */
  private stand(p: THREE.Vector3): THREE.Vector3 {
    this.clear?.(p);
    p.y = this.floor ? this.floor(p.x, p.z) : (this.ground ?? this.group.position.y - this.model.heartAt.y);
    return p;
  }

  /** A flinch: it is knocked back from `at` (the world), and its light flares. */
  hurt(strength = 1, at?: THREE.Vector3): void {
    this.hurtT = Math.min(1.5, this.hurtT + strength);
    const d = at ? this.footing.toBody(this.tmp.copy(at)).sub(this.model.heartAt).normalize() : this.tmp.set(0, 0, 1);
    const sway = this.pose.sway;
    // A burst of hits doesn't add up without end.
    const give = (1.5 * strength) / (1 + 1.5 * (Math.abs(sway.z.speed) + Math.abs(sway.x.speed)));
    sway.push(-d.x * give, 0.1 * give, -d.z * give);
  }

  /**
   * Your paint on its bark (Medium and up), `r` m wide: where the shot from `eye` through `point` meets the body as it
   * stands now. It moves along with the bark and wears off after half a minute.
   */
  paint(eye: THREE.Vector3, point: THREE.Vector3, color: THREE.ColorRepresentation, r: number): boolean {
    if (this.model.low || !this.model.parts.far) return false;
    const from = this.body.worldToLocal(eye.clone());
    const ray = new THREE.Ray(from, this.body.worldToLocal(point.clone()).sub(from).normalize());
    const at = meetBody(this.model, Object.values(this.model.parts.far), ray, this.pose.at, this.pose.turn, this.pose.there);
    if (!at) return false;
    const i = this.splat++ % SPLATS;
    this.u.uPaint.value[i].set(at.x, at.y, at.z, r);
    const c = this.lent.set(color);
    this.u.uPaintIn.value[i].set(c.r, c.g, c.b, 1);
    this.dries[i] = 30;
    this.u.uPainted.value = Math.min(SPLATS, this.splat);
    return true;
  }

  /** The paint wears off. */
  private dry(dt: number): void {
    if (!this.u.uPainted.value) return;
    let wet = 0;
    this.dries.forEach((s, i) => {
      this.dries[i] = Math.max(0, s - dt);
      this.u.uPaintIn.value[i].w = Math.min(1, this.dries[i] / 4);
      if (this.dries[i] > 0) wet++;
    });
    if (!wet) this.u.uPainted.value = this.splat = 0;
  }

  /** It rears up, arms flung wide, and shakes itself: waking, and back up after a fall. */
  roar(): void {
    this.roarT = 0;
  }

  /** The light's middle in the world. */
  heartWorld(out: THREE.Vector3): THREE.Vector3 {
    return this.body.localToWorld(this.onBone('spine', out.copy(this.model.heartAt)));
  }

  /** How far the light shows now, 0..1. */
  get heartShown(): number {
    return this.mood.open * (1 - this.fade);
  }

  /** Where its hands and its eyes are now (the world): for what it throws, for sounds and for the hit boxes. */
  handWorld(right: boolean, out: THREE.Vector3): THREE.Vector3 {
    return this.body.localToWorld(this.pose.hand(right, out));
  }
  headWorld(out: THREE.Vector3): THREE.Vector3 {
    return this.body.localToWorld(this.onBone('head', out.set(0, 4.0, 1.1)));
  }
  /** A point of the body as modelled, carried along by a bone (the body's own space). */
  private onBone(name: string, p: THREE.Vector3): THREE.Vector3 {
    const i = this.bone[name];
    return p.sub(this.model.bones[i].at).applyQuaternion(this.pose.turn[i]).add(this.pose.at[i]);
  }
  /** The same for anyone outside, in the world. */
  pointWorld(name: string, p: THREE.Vector3): THREE.Vector3 {
    return this.body.localToWorld(this.onBone(name, p));
  }

  /** The strike it winds up for, and the moment after it landed. */
  private timeStrike(dt: number): Strike | null {
    const s = this.strike;
    const tell = this.tell;
    if (tell) {
      if (!this.striking || tell.kind !== s.kind || tell.left > s.left + 0.3) this.landed = false;
      this.striking = true;
      s.kind = tell.kind;
      s.left = Math.max(tell.left, 0.001);
      s.len = tell.len;
      this.footing.toBody(s.at.copy(tell.at));
      if (tell.left < 0.02) this.land();
      return s;
    }
    if (this.striking) {
      this.striking = false;
      // Broken off (it was brought down): nothing lands.
      if (s.left < 0.3) {
        this.land();
        s.left = 0;
      } else s.left = -AFTER;
    }
    if (s.left <= 0 && s.left > -AFTER) {
      s.left -= dt;
      return s;
    }
    return null;
  }

  private land(): void {
    if (this.landed) return;
    this.landed = true;
    const s = this.strike;
    const sway = this.pose.sway;
    const spot = this.body.localToWorld(this.tmp.copy(s.at));
    if (s.kind === 'slam') {
      sway.push(0, -1.4, 0.8);
      this.onThud('slam', this.stand(this.body.localToWorld(this.pose.hand(false, this.tmp2))));
    } else if (s.kind === 'roots') {
      sway.push(0, -1.6, 0.4);
      for (const r of [false, true]) this.onThud(r ? 'dig' : 'slam', this.stand(this.body.localToWorld(this.pose.hand(r, this.tmp2))));
    } else if (s.kind === 'wave') {
      sway.push(Math.sign(s.at.x) * -1.2, -1, 0.6);
      this.onThud('slam', this.stand(spot));
    } else if (s.kind === 'throw') sway.push(-0.6, 0, 1.4);
    else if (s.kind === 'rain') sway.push(0, 1.2, 0);
  }

  /** Each frame, before drawing. `camera`: which model. */
  update(dt: number, camera: THREE.Camera): void {
    dt = Math.min(dt, 0.1);
    this.time += dt;
    const t = this.time;
    const m = this.mood;
    const fade = clamp01(this.fade);
    m.open = ease(m.open, clamp01(this.open) * (1 - clamp01(this.shield)), this.open > m.open ? 6 : 9, dt);
    m.anger = ease(m.anger, clamp01(this.anger), 1.5, dt);
    const sleep = this.asleep || this.rooted > 0 ? 1 : 0;
    // It gets up over WAKES s, in stages (world/spiritPose.ts SLEEP), and settles over half as long again.
    m.asleep = this.placed ? clamp01(m.asleep + (sleep ? dt / (1.5 * WAKES) : -dt / WAKES)) : sleep;
    m.down = ease(m.down, clamp01(this.down), this.down > m.down ? 5 : 2, dt);
    m.charge = ease(m.charge, clamp01(this.charge), 6, dt);
    m.limpL = ease(m.limpL, clamp01(this.limpL), 5, dt);
    m.limpR = ease(m.limpR, clamp01(this.limpR), 5, dt);
    this.roarT = this.roarT < 0 || this.roarT > ROAR ? -1 : this.roarT + dt;
    m.roar = this.roarT < 0 ? 0 : smooth(this.roarT, 0, 0.45) * (1 - smooth(this.roarT, ROAR - 0.7, ROAR));
    this.hurtT = Math.max(0, this.hurtT - dt * 3);
    const hurt = Math.sin(Math.min(1, this.hurtT) * Math.PI * 0.5);
    if (m.down > 0.75 && !this.fallen) {
      this.fallen = true;
      this.pose.sway.push(0, -1.2, 0);
      this.onThud('fall', this.stand(this.tmp.copy(this.group.position)));
    } else if (m.down < 0.3) this.fallen = false;

    // How it moves over the ground.
    const pos = this.group.position;
    if (this.placed && dt > 0) this.velocity.lerp(this.tmp.copy(pos).sub(this.lastPos).setY(0).divideScalar(dt).clampLength(0, 9), 1 - Math.exp(-6 * dt));
    if (pos.distanceToSquared(this.lastPos) > 16) {
      this.velocity.set(0, 0, 0);
      this.pose.gait.reset();
    }
    this.lastPos.copy(pos);
    this.footing.yaw = this.group.rotation.y;
    this.group.updateMatrixWorld();

    this.pose.strike = this.timeStrike(dt);
    this.pose.sunk = this.under * 5.6;
    this.pose.watch = this.watch ? this.footing.toBody(this.watched.copy(this.watch)) : null;
    this.pose.update(dt, m, this.footing);
    this.write();

    this.shine(t, dt, m, hurt, fade);
    this.swings(dt, m, t);
    this.eye(dt, m, hurt);

    // Which model.
    const dist = camera.getWorldPosition(this.tmp).distanceTo(pos);
    const [near, mid] = LEVELS[this.look];
    const level: SpiritLevel = dist > mid ? 'far' : dist > near || !this.model.parts.near ? 'mid' : 'near';
    if (level !== this.level) {
      this.level = level;
      const p = this.model.parts[level]!;
      this.stem.geometry = p.stem;
      this.limb.geometry = p.limb;
    }
    this.u.uThick.value = THREE.MathUtils.clamp(dist * 0.0013, 0, 0.09); // never under a pixel wide
    if (this.patch.visible) {
      this.patch.position.y = -this.model.heartAt.y + 0.04;
      this.patchDark.value = 0.5 * (1 - fade) * (1 - smooth(this.under, 0, 0.5)) * (0.5 + 0.5 * daylight());
    }
    this.group.visible = fade < 1;
    this.placed = true;
  }

  /** The bones' matrices. */
  private write(): void {
    const p = this.pose;
    this.skeleton.bones.forEach((b, i) => b.matrixWorld.compose(p.at[i], p.turn[i], p.there[i] ? this.one : this.tmp.setScalar(1e-4)));
    for (let i = 0; i < 6; i++) p.there[this.bone[`plate${i}`]] = (this.plates >> i) & 1;
    this.eyes.matrix.multiplyMatrices(this.skeleton.bones[this.bone.head].matrixWorld, this.skeleton.boneInverses[this.bone.head]);
  }

  /** Its light: how it burns, what it lights. */
  private shine(t: number, dt: number, m: Mood, hurt: number, fade: number): void {
    const night = 1 - daylight();
    const gone = 1 - smooth(fade, 0.6, 1);
    this.lightColor.copy(COLD).lerp(AMBER, m.anger);
    this.u.uLight.value.copy(this.lightColor);
    this.u.uTime.value = t % 1000;
    this.dry(dt);
    // Never even: it gutters like a flame in a draught, over a slow double beat.
    const beatT = (t * (0.62 + 0.5 * m.anger)) % 1;
    const beat = 1 + 0.30 * Math.exp(-(((beatT - 0.05) / 0.05) ** 2)) + 0.18 * Math.exp(-(((beatT - 0.24) / 0.06) ** 2));
    const gutter = 1 + 0.10 * Math.sin(t * 7.3) * Math.sin(t * 3.1) + 0.06 * Math.sin(t * 17.7) * Math.sin(t * 5.3);
    const dim = (1 - 0.92 * smooth(m.asleep, 0.3, 0.8)) * gone;
    const wound = 1 - clamp01(this.health);
    // By day the light has to stand against the sun; at night the same strength would only be white.
    this.glow.value = (0.9 + 1.7 * m.open + 2 * hurt + 1.0 * m.roar) * (1 + 0.8 * (1 - night)) * beat * gutter * dim;
    this.u.uInner.value = (0.35 + 1.0 * m.open + 1.2 * hurt + 0.6 * m.roar) * (1 + 1.4 * (1 - night)) * beat * gutter * dim;
    this.u.uCrack.value = (0.10 + 0.5 * wound + 0.35 * m.anger + 0.9 * hurt) * beat * dim * (0.6 + 0.4 * (1 - night));
    // (A third less at night on the bark round it: the opening itself has to stand out.)
    this.u.uEdge.value = (0.05 + 0.05 * m.anger + 0.12 * m.open + 0.2 * hurt) * beat * dim * (1.8 - 1.13 * night);
    this.heart.position.copy(this.onBone('spine', this.tmp.copy(this.model.heartAt)));
    this.heart.quaternion.copy(this.pose.turn[this.bone.spine]);
    this.heart.scale.setScalar((0.9 + 0.14 * m.open + 0.1 * hurt) * (0.94 + 0.06 * beat));
    if (this.light) {
      this.light.color.copy(this.lightColor);
      // What it lifts for a blow or a throw is black against a night sky: its light reaches up to it.
      const lifts = this.striking && (this.strike.kind === 'slam' || this.strike.kind === 'throw');
      this.reach = ease(this.reach, lifts ? 1 : 0, 5, dt);
      if (lifts) this.reaching = this.strike.kind === 'throw';
      this.light.intensity = (0.35 + 2.4 * night + (10 - 4 * night) * m.open + 4 * hurt + 5 * m.roar + 8 * night * this.reach) * beat * gutter * dim * (this.group.parent && fade < 1 && this.under < 0.7 ? 1 : 0);
      this.onBone('spine', this.light.position.copy(this.model.heartAt).add(this.tmp.set(0.1, -1.2, 2.9)));
      if (this.reach > 0.01) this.light.position.lerp(this.pose.hand(this.reaching, this.tmp).add(this.tmp2.set(0, -0.2, 1.7)), 0.8 * this.reach);
      this.body.localToWorld(this.light.position);
      if (this.light !== lamp) this.body.worldToLocal(this.light.position);
    }
    // Snow stays on its back while it sleeps, and shakes off as it moves.
    const still = m.asleep > 0.6 ? 1 : 0.42 * (1 - m.roar);
    this.shook = ease(this.shook, still, still > this.shook ? 0.02 : 0.5, dt);
    this.u.uLoad.value = snowCover.value > 0 ? this.shook : 1;
    this.u.uSoak.value.set(this.soak, 1 - 0.5 * m.asleep);
    this.u.uSleep.value = smooth(m.asleep, 0.3, 0.9);
  }

  /** The rods on its head are its mood; what is limp hangs behind its own movement. */
  private swings(dt: number, m: Mood, t: number): void {
    const inv = this.q.copy(this.pose.turn[this.bone.chest]).invert();
    this.chest.copy(this.pose.at[this.bone.head]);
    this.body.localToWorld(this.chest);
    const v = this.tmp.set(0, 0, 0);
    if (this.placed && dt > 0) v.copy(this.chest).sub(this.lastChest).divideScalar(dt).clampLength(0, 8);
    this.lastChest.copy(this.chest);
    this.footing.yaw = this.group.rotation.y;
    v.applyQuaternion(this.tmpQ.copy(this.group.quaternion).invert());
    // A loose spring after the body's own speed, in the body's space.
    this.swingV.addScaledVector(this.tmp2.copy(v).multiplyScalar(-0.22).sub(this.swing), 60 * dt).multiplyScalar(Math.exp(-5 * dt));
    this.swing.addScaledVector(this.swingV, dt);
    const s = this.u.uSwing.value.copy(this.swing);
    s.y -= 0.5; // and down
    s.applyQuaternion(inv);
    // Asleep and dripping: over and down; angry: up; charging: laid back; brought down: forward over its face.
    const lift = 0.35 + 0.55 * m.anger + 0.5 * m.roar + 0.8 * this.rooted;
    const mood = this.u.uMood.value;
    mood.x = 0.08 * Math.sin(t * 0.7);
    // (Asleep straight up, as a pollard's crown is; they shiver without a wind before anything else moves.)
    mood.y = THREE.MathUtils.lerp(lift, 0.9, smooth(m.asleep, 0.2, 0.7)) - 1.2 * m.down;
    mood.z = -2.3 * m.charge + 0.9 * m.down - 0.25 * m.anger;
    const stirs = this.asleep || this.rooted ? 0 : smooth(m.asleep, 0.35, 0.6) * (1 - smooth(m.asleep, 0.97, 1));
    mood.w = 0.10 * m.anger + 0.55 * m.roar + 0.25 * m.charge + 0.7 * stirs;
    // Leaves: a few last yellow ones in winter, most of them in summer.
    const summer = clamp01((noonSunHeight(dayNow()) - 0.45) / 0.45); // the noon sun: 0.27 at midwinter, 1.09 at midsummer
    this.leaves = ease(this.leaves, Math.max(0.07 + 0.75 * summer, 0.95 * this.rooted), this.placed ? 0.6 : 1000, dt);
    this.u.uRods.value.set(1 - 0.86 * (1 - clamp01(this.health)) * (1 - this.rooted), this.leaves);
  }
  private tmpQ = new THREE.Quaternion();

  private eye(dt: number, m: Mood, hurt: number): void {
    this.blink -= dt;
    if (this.blink < -0.16) this.blink = 2.5 + Math.random() * 5;
    const shut = this.blink < 0 ? 1 : 0;
    const e = this.eyeU;
    e.uOpen.value = ease(e.uOpen.value, (1 - smooth(m.asleep, SLEEP.eyes[0], SLEEP.eyes[1])) * (1 - 0.6 * m.down) * (1 - shut) * (1 - this.fade), 22, dt);
    e.uGlow.value = (1.3 + 0.9 * m.anger + 1.5 * hurt + 1.5 * m.roar) * (1 + 0.7 * daylight());
    if (this.pose.watch) {
      const p = this.tmp.copy(this.pose.watch).sub(this.pose.at[this.bone.head]).applyQuaternion(this.q.copy(this.pose.turn[this.bone.head]).invert()).normalize();
      e.uLook.value.x = ease(e.uLook.value.x, THREE.MathUtils.clamp(p.x * 1.6, -1, 1), 12, dt);
      e.uLook.value.y = ease(e.uLook.value.y, THREE.MathUtils.clamp((p.y + 0.3) * 1.6, -1, 1), 12, dt);
    } else e.uLook.value.multiplyScalar(Math.exp(-3 * dt));
  }

  dispose(): void {
    this.lightOff();
    this.group.removeFromParent();
    this.skeleton.dispose();
    for (const o of [this.stem, this.limb, this.hair, this.heart, this.eyes, this.patch, ...this.casters]) (o.material as THREE.Material).dispose();
    this.eyes.geometry.dispose();
    this.patch.geometry.dispose();
  }
}

/** A small light deep in each eye's hole. */
function eyeGeometry(model: SpiritModel): THREE.BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const mid: number[] = [];
  const idx: number[] = [];
  for (const e of model.eyes) {
    const r = e.r * 0.5;
    const ball = new THREE.SphereGeometry(r, 14, 10);
    const base = pos.length / 3;
    const c = e.at.clone().addScaledVector(e.d, -e.r * 0.62);
    const p = ball.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      pos.push(p.getX(i) + c.x, p.getY(i) + c.y, p.getZ(i) + c.z);
      nor.push(p.getX(i) / r, p.getY(i) / r, p.getZ(i) / r);
      mid.push(c.x, c.y, c.z, r);
    }
    for (const i of ball.getIndex()!.array) idx.push(i + base);
    ball.dispose();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('aMid', new THREE.Float32BufferAttribute(mid, 4));
  g.setIndex(idx);
  return g;
}

export type { Foot, StrikeKind };
