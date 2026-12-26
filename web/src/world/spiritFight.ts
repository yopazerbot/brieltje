import * as THREE from 'three';
import DATA from '../../shared/brookSpirit.json';
import {
  actLength,
  blastSpirit, CLUB, HAND, hurtSpirit, lightsOf, newSpirit, readSpirit, spiritLook, spiritPart, spiritView, stepSpirit,
  type SpiritData, type SpiritEvent, type SpiritKind, type SpiritState, type SpiritTrunk, type SpiritView,
} from '../../shared/brookSpirit.mjs';
import { trunkRadius, type TreeSpot } from '../../shared/trees.mjs';
import type { Target } from '../controls/aimAssist';
import { t } from '../i18n';
import { GUN_PAINT, paintball } from '../paintball';
import { key, type Control } from '../shortcuts';
import { SpiritLine, type SpiritTone } from '../ui/spiritLine';
import { chipDone, type ChipQueue } from '../startWarm';
import { gunModel, gunsReady, SPECS, type WeaponId } from '../weapon';
import { BrookSpirit, loadBrookSpirit, prepareSpiritLight, spiritLightFits, type SpiritTell, type SpiritThud } from './brookSpirit';
import { daylight } from './daylight';
import { asFloats, drawAhead } from './drawAhead';
import { hitBoxMaterial } from './hitBox';
import type { Prism } from './houseData';
import { snowCover } from './snowCover';
import type { SnowPrints } from './snowPrints';
import { SpiritFx, type FxPose } from './spiritFx';
import { SpiritSign } from './spiritSign';
import { SpiritSound, type SpiritCue } from './spiritSound';
import type { Splashes } from './splashes';
import { compileWaiting } from './warmShaders';
import { waterLevel } from './water';

/**
 * The Brook Spirit's fight on the page: the creature in the wood by the brook (world/brookSpirit.ts draws it), its
 * hit boxes, its lights among the trees, its tells and pools (world/spiritFx.ts), the sign on the lane, its sound
 * (world/spiritSound.ts) and its one line (ui/spiritLine.ts). Two runners, one picture:
 * - Alone, the page runs the fight (shared/brookSpirit.mjs) with you as its only fighter while you are armed, on
 *   foot and near: its hits hurt you here (main.ts soloHurt), your shots and blasts hurt it here. Beaten, it takes root
 *   as a willow with the grenade launcher at its foot; walk into it to take it.
 * - Together the server runs it: the page only draws what `sp` and `spe` say (smoothed between the five `sp` a
 *   second), and tells the server which parts each of your shots hit (`sphit`). It never decides a hit's effect.
 *   Its launcher too is the server's (server/spiritLauncher.mjs): drawn lying where `sgl` and `welcome.spirit.gl` say,
 *   in your hands only when the server says it is yours (`sgl` left), with the server's count.
 * Both draw from the same view (spiritView alone, readSpirit together), so they look and sound the same.
 *
 * Open world only: nothing in a room (no `welcome.spirit`) or while any game is played (Zombies alone too).
 */

/** The pictures on everything under `root`. */
function mapsOf(root: THREE.Object3D): Set<THREE.Texture> {
  const seen = new Set<THREE.Texture>();
  root.traverse((o) => {
    const mats = (o as THREE.Mesh).material;
    for (const m of Array.isArray(mats) ? mats : mats ? [mats] : []) {
      for (const v of Object.values(m as unknown as Record<string, unknown>)) if (v instanceof THREE.Texture) seen.add(v);
      const u = (m as THREE.ShaderMaterial).uniforms;
      if (u) for (const k of Object.keys(u)) if (u[k].value instanceof THREE.Texture) seen.add(u[k].value);
    }
  });
  return seen;
}

export const SPIRIT = DATA as unknown as SpiritData;
/** Your name in the fight alone */
const ME = 'me';
/** m: the line shows within this of the grove's middle */
const LINE_NEAR = 60;
/**
 * m: its model is fetched and the look made (its shaders compiled, hidden) within MAKE, shown within SHOW, hidden past
 * HIDE. Its light is in the scene from the start (prepareSpiritLight), so showing it compiles nothing more.
 */
const MAKE = 400;
const SHOW = 260;
const HIDE = 290;
/**
 * Its hit boxes (m), as it is drawn: the stem stops shots (part -1: bark flies, nothing counts), its open light sticks
 * out of the stem's front by FORWARD so it is hit from the front and the sides, never through its back.
 */
const STEM = { r: 0.72, high: 3.5 };
const HEAD_R = 0.8;
const FORWARD = 0.42;
/** rad/s its body turns at most */
const TURNS = 2.4;
/** Which way it faces asleep: over the brook, to the path */
const REST_YAW = 1.75;
/** s a launcher's line stays */
const SAY = 4.5;

/** What the game tells the fight. */
export interface SpiritHost {
  scene: THREE.Scene;
  renderer: THREE.WebGLRenderer;
  /** For compiling the look's shaders before it first shows */
  camera: THREE.Camera;
  /** The ground's height in the world at (x, z) */
  ground: (x: number, z: number) => number;
  /** The ring's trees (house_shell.json surroundings): the trunks are cover */
  trees: readonly TreeSpot[];
  /** A block in the world (the sign's post) */
  addBlock: (p: Prism) => void;
  send: (m: Record<string, unknown>) => void;
  /** Alone: it hurt you, `damage` from (x, z) */
  hurt: (damage: number, x: number, z: number) => void;
  /** It came down hard near you: the view shakes a little (0..1) */
  shake: (strength: number) => void;
  /** Rings and spray where it steps in the brook, prints where it steps in the snow */
  splashes: Splashes;
  prints: SnowPrints;
  /** Alone: a hit of yours counted (the hit marker) */
  marker: () => void;
  /** The grenade launcher into your hands with `n` grenades (0: out of them) */
  giveLauncher: (n: number) => void;
  /** Together: the launcher you hold has `n` grenades left, as the server counts them */
  launcherLeft: (n: number) => void;
}

/** You, each frame. */
export interface SpiritMe {
  x: number;
  feet: number;
  z: number;
  /** Alive, armed, on foot, not flying, not in a drop: it fights you (alone) */
  fighter: boolean;
  /** Action or Paintball (not Explore) */
  armed: boolean;
  flying: boolean;
  connected: boolean;
  /** A game is on (Zombies alone too): it is not there */
  game: boolean;
  control: Control;
  /** The Low preset or a phone */
  low: boolean;
}

const HEART_PARTS = new Set(['open', 'stun']);
const UNDER = new Set(['sink', 'under', 'rise']);
/** Its arms' parts in a hit (shared/brookSpirit.mjs): after the heart and the lights */
const ARM = SPIRIT.lights.length + 1;
const UP = new THREE.Vector3(0, 1, 0);
const KINDS = new Set<string>(['slam', 'throw', 'roots', 'wave', 'charge', 'rain']);

/** Whether the heart takes hits in view `v` (the server's rule, shared/brookSpirit.mjs heartOpen, without the grace). */
function heartOpenIn(v: SpiritView): boolean {
  if (v.lights !== 0) return false;
  if (v.mode === 'fight') return HEART_PARTS.has(v.act);
  if (v.mode === 'mend') return !UNDER.has(v.act);
  return false;
}

const smooth = (x: number): number => {
  const k = Math.min(1, Math.max(0, x));
  return k * k * (3 - 2 * k);
};
const bits = (m: number) => {
  let n = 0;
  for (let i = 0; i < 8; i++) n += (m >> i) & 1;
  return n;
};
const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
/** A place [x, z] on the ground from a message, or null. */
const place = (o: unknown): { x: number; z: number } | null => {
  const p = o as { x?: unknown; z?: unknown } | null;
  return p && typeof p === 'object' && fin(p.x) && fin(p.z) && Math.abs(p.x) < 1e5 && Math.abs(p.z) < 1e5 ? { x: p.x, z: p.z } : null;
};
/** The ends of its roots' or its wave's lines from a message: one to three, each within its own reach of `from`. */
const ends = (o: unknown, from: { x: number; z: number }): [number, number][] | null => {
  if (!Array.isArray(o) || o.length < 1 || o.length > 3) return null;
  const out = o.map((q) => (Array.isArray(q) && q.length === 2 && fin(q[0]) && fin(q[1]) && Math.hypot(q[0] - from.x, q[1] - from.z) < 40 ? ([q[0], q[1]] as [number, number]) : null));
  return out.every((q) => q !== null) ? (out as [number, number][]) : null;
};
const spot = (o: unknown): { x: number; y: number; z: number } | null => {
  const p = o as { x?: unknown; y?: unknown; z?: unknown } | null;
  return p && typeof p === 'object' && fin(p.x) && fin(p.y) && fin(p.z) && [p.x, p.y, p.z].every((v) => Math.abs(v) < 1e5) ? { x: p.x, y: p.y, z: p.z } : null;
};

export class SpiritFight {
  readonly d = SPIRIT;
  readonly fx: SpiritFx;
  readonly sound = new SpiritSound();
  readonly line = new SpiritLine();
  readonly sign: SpiritSign;
  /** The look, once made (it loads its model on the way to the wood) */
  look: BrookSpirit | null = null;
  private making = false;
  private lookLow: boolean | null = null;
  /** Alone: the fight and its own clock (ms; it stands still while `held`, for pictures) */
  sim: SpiritState = newSpirit(SPIRIT);
  clock = 0;
  held = false;
  /** Together: the server's last view (checked), and where it is drawn (smoothed) */
  wire: SpiritView | null = null;
  private wireAt = new THREE.Vector3();
  private wireVel = new THREE.Vector3();
  private drawn = new THREE.Vector3();
  private hurtAt = -Infinity;
  /** Together: the server said nothing of it on joining (a room): it is not there */
  room = false;
  private together = false;
  private readonly trunks: SpiritTrunk[];
  private readonly lightSpots = lightsOf(SPIRIT);
  readonly heartBox: THREE.Mesh;
  /** Its stem and its head: shots stop on them (part -1) */
  readonly stemBox: THREE.Mesh;
  readonly headBox: THREE.Mesh;
  /** Its arms, two pieces each (parts ARM + CLUB and ARM + HAND while they can be hit, else -1) */
  readonly armBoxes: THREE.Mesh[];
  /** Its light, in the scene from the start on a graphics card (null on a chip it does not suit) */
  private readonly lamp: THREE.PointLight | null;
  private readonly lit: boolean;
  /** Dev build: the look's own stand-in is at the grove (main.ts briel.spiritLook): this one stands aside */
  quiet = false;
  readonly lightBoxes: THREE.Mesh[];
  private heart = new THREE.Vector3();
  private readonly fxPose: FxPose = { heart: this.heart, fx: 0, fz: 1, hold: new THREE.Vector3(), held: 0, tint: new THREE.Color(0.45, 1, 0.62) };
  /** Which way it is drawn facing; NaN: not drawn yet */
  private yaw = NaN;
  /** When it fell asleep, was beaten, woke (s on the fight's clock) */
  private since = 0;
  private later: { at: number; run: () => void }[] = [];
  private knocked = 0;
  private watched = new THREE.Vector3();
  private a = new THREE.Vector3();
  private b = new THREE.Vector3();
  private readonly tell: SpiritTell = { kind: 'slam', at: new THREE.Vector3(), left: 0, len: 1 };
  private prev: { mode: string; act: string; phase: number; lights: number; limp: number; hurtAt: number } | null = null;
  private lastShot: THREE.Vector3 | null = null;
  private pending = new Map<WeaponId, Map<number, number>>();
  private flushing = false;
  /** The launcher lying at its foot (together: where the server says) */
  drop: { x: number; y: number; z: number; until: number; group: THREE.Group } | null = null;
  private says: { text: string; until: number }[] = [];
  /** Together: the grenades of the launcher the server says you hold, or null */
  private mine: number | null = null;
  private meAt = { x: 0, z: 0 };
  private control: Control = 'kbm';
  private pings: number[] = [];
  private engaged = false;
  /** Called when you start or stop fighting it alone (main.ts shows your health meanwhile) */
  onEngaged: (on: boolean) => void = () => {};
  /** Dev build: a fake server for the checks together (tools/dev/spirit_shots.mjs) */
  fake: { sent: Record<string, unknown>[] } | null = null;
  /** For the checks: where you were, what the last view was */
  last: { dist: number; view: SpiritView | null; absent: boolean } = { dist: Infinity, view: null, absent: false };

  constructor(private readonly host: SpiritHost) {
    const g = SPIRIT.grove;
    const reach = g.leash + 10;
    this.trunks = host.trees.filter((tr) => Math.hypot(tr.x - g.x, tr.z - g.z) <= reach).map((tr) => ({ x: tr.x, z: tr.z, r: trunkRadius(tr.h) }));
    this.fx = new SpiritFx(SPIRIT, this.lightSpots, host.ground, this.trunks);
    this.fx.onLand = (at) => {
      this.sound.cue('land', at);
      this.quake(at, 16, 0.35);
    };
    this.fx.group.visible = false;
    host.scene.add(this.fx.group);
    // The hit boxes: the open heart, each lit light, its stem, head and arms (the look's own meshes take no rays).
    const ball = new THREE.SphereGeometry(1, 12, 8);
    this.heartBox = new THREE.Mesh(ball, hitBoxMaterial);
    this.heartBox.scale.setScalar(SPIRIT.heart.r);
    this.heartBox.userData.spirit = 0;
    this.heartBox.visible = false;
    this.lightBoxes = this.lightSpots.map((_, i) => {
      const m = new THREE.Mesh(ball, hitBoxMaterial);
      m.scale.setScalar(SPIRIT.light.r);
      m.userData.spirit = i + 1;
      m.visible = false;
      return m;
    });
    const box = (g: THREE.BufferGeometry, part: number): THREE.Mesh => {
      const m = new THREE.Mesh(g, hitBoxMaterial);
      m.userData.spirit = part;
      m.visible = false;
      return m;
    };
    this.stemBox = box(new THREE.CylinderGeometry(STEM.r, STEM.r * 0.85, STEM.high, 10), -1);
    this.headBox = box(ball, -1);
    this.headBox.scale.setScalar(HEAD_R);
    const piece = new THREE.CylinderGeometry(SPIRIT.arms.r, SPIRIT.arms.r, 1, 8);
    this.armBoxes = [0, 1, 2, 3].map(() => box(piece, -1));
    host.scene.add(this.heartBox, this.stemBox, this.headBox, ...this.armBoxes, ...this.lightBoxes);
    this.lit = spiritLightFits(host.renderer);
    this.lamp = this.lit ? prepareSpiritLight(host.scene) : null;
    const s = SPIRIT.sign;
    this.sign = new SpiritSign(s, host.ground(s.x, s.z));
    host.scene.add(this.sign.group);
    host.addBlock(this.sign.block());
  }

  /** ms on the fight's clock: the page's own together, the fight's alone */
  get now(): number {
    return this.together ? performance.now() : this.clock;
  }

  /** `welcome.spirit` on joining somewhere: missing in a room. Checked as `sp` (readSpirit); its launcher `gl` as `sgl` drop. */
  welcome(spirit: unknown): void {
    this.runner(true); // a welcome is the server's: together from now (before the next frame says so)
    this.room = !spirit || typeof spirit !== 'object';
    this.wire = null;
    this.prev = null;
    this.fx.clear();
    this.takeAway();
    this.mine = null; // the guns come with the welcome: the server hands the launcher back if it is still yours
    if (this.room) return;
    this.receive(spirit);
    const gl = (spirit as { gl?: unknown }).gl;
    if (gl && typeof gl === 'object' && 'ms' in gl) this.launcher({ ...(gl as Record<string, unknown>), e: 'drop' });
  }

  /** A message of the fight from the server: `sp`, `spe`, `sgl`. Anything malformed is ignored. */
  message(m: unknown): void {
    if (!m || typeof m !== 'object') return;
    const k = (m as { t?: unknown }).t;
    if (k === 'sp') this.receive(m);
    else if (k === 'spe') this.effect(m as Record<string, unknown>);
    else if (k === 'sgl') this.launcher(m as Record<string, unknown>);
  }

  /**
   * Together, `sgl`: the launcher lies somewhere (`drop`), someone else took it (`taken`), yours has `n` left (`left`,
   * to you alone: the first one puts it in your hands), or it is gone. Fields checked before use; names only as text.
   */
  private launcher(m: Record<string, unknown>): void {
    const paint = paintball.on;
    switch (m.e) {
      case 'drop': {
        const at = spot(m);
        if (!at || !fin(m.ms) || m.ms < 0 || m.ms > SPIRIT.launcher.lie * 1000) return;
        this.outOfHands();
        this.leave(at, m.ms);
        return;
      }
      case 'taken': {
        const d = this.drop;
        const near = !!d && Math.hypot(this.meAt.x - d.x, this.meAt.z - d.z) < LINE_NEAR;
        this.takeAway();
        if (near && typeof m.name === 'string' && m.name.length > 0 && m.name.length <= 40) this.say(t(paint ? 'sgl.takenPaint' : 'sgl.taken', { name: m.name }));
        return;
      }
      case 'left': {
        if (!fin(m.n) || m.n < 0 || m.n > SPIRIT.launcher.rounds) return;
        const n = Math.floor(m.n);
        if (n === 0) {
          if (this.mine !== null) this.say(t(paint ? 'sgl.emptyPaint' : 'sgl.empty'));
          this.outOfHands();
          return;
        }
        if (this.mine === null) {
          this.takeAway();
          this.host.giveLauncher(n);
          this.gift(n);
        } else this.host.launcherLeft(n);
        this.mine = n;
        return;
      }
      case 'gone':
        this.takeAway();
        this.outOfHands();
        return;
      default:
    }
  }

  /** Together: the launcher out of your hands (it fell, it is empty, it is gone). */
  private outOfHands(): void {
    if (this.mine !== null) this.host.giveLauncher(0);
    this.mine = null;
  }

  /** One line for a moment (the launcher's). */
  private say(text: string): void {
    this.says = [{ text, until: performance.now() / 1000 + SAY }];
  }

  /** The launcher just came into your hands with `n` grenades: the line, then how to fire it. */
  private gift(n: number): void {
    const c = this.control;
    this.says = [
      { text: t(paintball.on ? 'sgl.takenYouPaint' : 'sgl.takenYou', { n }), until: performance.now() / 1000 + SAY },
      { text: t(`sgl.hint.${c}` as 'sgl.hint.kbm', { shoot: key('shoot', c), weapons: key('weapons', c) }), until: 0 },
    ];
  }

  private receive(m: unknown): void {
    const now = performance.now();
    const v = readSpirit(m, now);
    if (!v) return;
    const old = this.wire;
    // A counted heart hit shows as its health going down while it can be hit.
    if (old && v.hp < old.hp - 1e-6 && (heartOpenIn(old) || heartOpenIn(v))) this.hurtAt = now;
    if (old && v.mode !== 'gone' && v.mode !== 'asleep' && old.mode === v.mode) {
      const dt = Math.max(0.05, (now - old.at) / 1000);
      this.wireVel.set(v.x - old.x, 0, v.z - old.z).divideScalar(dt);
      if (v.act !== 'drift' || this.wireVel.length() > 4) this.wireVel.set(0, 0, 0);
      // It runs in a straight line and gets there when its time is up.
      if (v.act === 'run' && v.ms > 30) this.wireVel.set(v.tx - v.x, 0, v.tz - v.z).divideScalar(v.ms / 1000).clampLength(0, 12);
    } else this.wireVel.set(0, 0, 0);
    v.hurtAt = this.hurtAt;
    this.wire = v;
    this.wireAt.set(v.x, v.y, v.z);
  }

  /** `spe`: one-shot effects; fields checked before use, names never drawn but as text. */
  private effect(m: Record<string, unknown>): void {
    const time = this.now / 1000;
    switch (m.e) {
      case 'throw': {
        const from = spot(m.from);
        const to = spot(m.to);
        if (!from || !to || !fin(m.ms) || m.ms < 0 || m.ms > 10000) return;
        this.thrown(from, to, m.ms, time);
        return;
      }
      case 'slam': {
        const from = place(m.from);
        const to = place(m.to);
        if (from && to && Math.hypot(to.x - from.x, to.z - from.z) < 40) this.fx.slam(from, to, time);
        return;
      }
      case 'roots':
      case 'wave': {
        const from = place(m.from);
        const to = from && ends(m.to, from);
        if (from && to) this.ran(m.e, from, to, time);
        return;
      }
      case 'crash': {
        const at = place(m);
        if (at) this.crashed(at, time);
        return;
      }
      case 'limp':
        if (m.i === CLUB || m.i === HAND) this.gaveWay(m.i, time);
        return;
      case 'cap':
        this.capped();
        return;
      default:
        // 'light', 'burst', 'beaten', 'back': drawn from the state (`sp`) as it changes.
        return;
    }
  }

  // ---- What the fight made happen, drawn and heard (alone and together alike).

  private thrown(from: { x: number; y: number; z: number }, to: { x: number; y: number; z: number }, ms: number, time: number): void {
    const hand = this.look ? this.look.handWorld(true, this.a) : this.a.set(from.x, from.y, from.z);
    this.fx.thrown(hand, to, ms, time);
  }

  private ran(kind: 'roots' | 'wave', from: { x: number; z: number }, to: [number, number][], time: number): void {
    const at = { x: from.x, y: this.host.ground(from.x, from.z) + 0.5, z: from.z };
    if (kind === 'roots') {
      this.fx.roots(from, to, time);
      const far = Math.max(...to.map(([x, z]) => Math.hypot(x - from.x, z - from.z)));
      this.sound.cue('crack', at, far / SPIRIT.attacks.roots.speed);
    } else {
      this.fx.wave(from, { x: to[0][0], z: to[0][1] }, time);
      this.sound.cue('wave', at);
      const w = waterLevel(from.x, from.z);
      for (let i = 0; i < 5; i++) this.host.splashes.plunge(from.x + (Math.random() - 0.5) * 3, from.z + (Math.random() - 0.5) * 3, w ?? at.y - 0.4, 8);
    }
  }

  private crashed(at: { x: number; z: number }, time: number): void {
    const p = this.look?.group.position ?? this.heart;
    const d = Math.hypot(at.x - p.x, at.z - p.z) || 1;
    this.fx.crash(at.x, at.z, (at.x - p.x) / d, (at.z - p.z) / d, snowCover.value, time);
    this.a.set(at.x, this.host.ground(at.x, at.z) + 2, at.z);
    this.sound.cue('crash', this.a);
    this.look?.hurt(1.5, this.a);
    this.quake(this.a, 26, 0.5);
  }

  /** An arm gives way: it hangs. */
  private gaveWay(arm: number, time: number): void {
    if (!this.look) return;
    const at = this.look.pointWorld(arm === CLUB ? 'foreL' : 'foreR', this.elbow(arm, this.a));
    for (let i = 0; i < 3; i++) this.fx.chips(at, Math.random() - 0.5, Math.random() - 0.5, 4, time);
    this.sound.cue('snap', at);
    this.look.hurt(1, at);
  }
  private elbow(arm: number, out: THREE.Vector3): THREE.Vector3 {
    return arm === CLUB ? out.set(-2.36, 2.08, 0.5) : out.set(2.52, 2.22, 0.32);
  }

  /** The ground shakes under you: `most` close by, nothing past `far` m. */
  private quake(at: { x: number; z: number }, far: number, most: number): void {
    const near = 1 - Math.hypot(at.x - this.meAt.x, at.z - this.meAt.z) / far;
    if (near > 0) this.host.shake(near * most);
  }

  private capped(): void {
    this.fx.burst(this.heart, 'cap', this.now / 1000);
    this.sound.cue('cap');
  }

  /** One pellet or bullet of yours hit part `part` (weapon.ts onSpiritHit). */
  shot(part: number, point: THREE.Vector3, w: WeaponId): void {
    this.lastShot = point.clone();
    const time = this.now / 1000;
    if (part === 0 || (part > 0 && part < ARM)) this.fx.burst(point, 'glint', time);
    else {
      // Its bark: chips fly off back the way the shot came (paint sticks instead), a knock. On its stem nothing counts.
      const d = Math.hypot(this.eye.x - point.x, this.eye.z - point.z) || 1;
      if (paintball.on && w !== 'laser') this.look?.paint(this.eye, point, GUN_PAINT[w], w === 'shotgun' ? 0.17 : 0.26);
      else if (!paintball.on) this.fx.chips(point, (this.eye.x - point.x) / d, (this.eye.z - point.z) / d, part > 0 ? 1.5 : 1, time);
      if (time > this.knocked + 0.07 || time < this.knocked) {
        this.knocked = time;
        this.sound.cue('knock', point);
      }
      this.look?.hurt(part > 0 ? 0.14 : 0.05, point);
      if (part === -1) return;
    }
    if (!Number.isInteger(part) || part < 0 || part > ARM + HAND || this.last.absent) return;
    const spec = SPECS[w];
    if (!spec || spec.rocket || spec.lob || spec.body <= 0) return;
    if (!this.together) {
      const r = hurtSpirit(this.sim, ME, part, spec.body, this.clock);
      if (r.dealt > 0) this.host.marker();
      this.events(r.events);
      return;
    }
    // Together: counted per part for this shot, sent once its pellets are all in (they come in one go).
    let parts = this.pending.get(w);
    if (!parts) this.pending.set(w, (parts = new Map()));
    parts.set(part, (parts.get(part) ?? 0) + 1);
    if (!this.flushing) {
      this.flushing = true;
      queueMicrotask(() => this.flush());
    }
  }

  /** Where your eye was at the last frame: which way chips fly */
  private eye = new THREE.Vector3();

  private flush(): void {
    this.flushing = false;
    for (const [w, parts] of this.pending) {
      const most = Math.max(1, SPECS[w]?.pellets ?? 1);
      const h = [...parts].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([p, n]) => [p, Math.min(n, most)] as [number, number]);
      if (h.length) this.send({ t: 'sphit', w, h });
    }
    this.pending.clear();
  }

  private send(m: Record<string, unknown>): void {
    if (this.fake) this.fake.sent.push(m);
    else this.host.send(m);
  }

  /** Alone: your blast (a grenade, the launcher's, a rocket) at `at`. Together the server works blasts out itself. */
  blast(at: THREE.Vector3, radius: number, damage: number): void {
    if (this.together || this.last.absent) return;
    const r = blastSpirit(this.sim, at.x, at.y, at.z, radius, damage, ME, this.clock);
    if (r.dealt > 0) this.host.marker();
    this.events(r.events);
  }

  /** Alone: what the fight made happen. */
  private events(ev: SpiritEvent[]): void {
    const time = this.clock / 1000;
    for (const e of ev) {
      if (e.type === 'hit') {
        if (e.name === ME) this.host.hurt(e.damage, e.x, e.z);
      } else if (e.type === 'throw') this.thrown(e.from, e.to, e.ms, time);
      else if (e.type === 'slam') this.fx.slam(e.from, e.to, time);
      else if (e.type === 'roots' || e.type === 'wave') this.ran(e.type, e.from, e.to, time);
      else if (e.type === 'crash') this.crashed(e, time);
      else if (e.type === 'limp') this.gaveWay(e.arm, time);
      else if (e.type === 'cap') this.capped();
      else if (e.type === 'beaten') this.leave(e.drop);
    }
  }

  /**
   * Beaten, it leaves the grenade launcher lying at its foot, on a low glowing ring, for `ms` (together where
   * the server says: on the ground there, or on the floor it fell on when that is higher).
   */
  private leave(at: { x: number; y: number; z: number }, ms = SPIRIT.launcher.lie * 1000): void {
    this.takeAway();
    const floor = this.host.ground(at.x, at.z);
    const y = at.y > floor + 0.5 ? at.y : floor;
    const group = new THREE.Group();
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.72, 40), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 2.0, 1.75), transparent: true, opacity: 0.75, depthWrite: false, blending: THREE.AdditiveBlending }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.04;
    const gun = new THREE.Group();
    gun.add(gunModel('launcher'));
    void gunsReady.then((ok) => {
      if (ok) gun.clear().add(gunModel('launcher'));
      gun.traverse((o) => (o.userData.ignoreRay = true));
    });
    gun.position.y = 0.4;
    gun.rotation.set(0, 0.6, 0.25); // tilted a little, slowly turning over its ring
    gun.scale.setScalar(1.5);
    group.add(ring, gun);
    group.position.set(at.x, y, at.z);
    group.traverse((o) => (o.userData.ignoreRay = true));
    this.host.scene.add(group);
    this.drop = { x: at.x, y, z: at.z, until: this.now + ms, group };
    this.fx.drop = { x: at.x, y, z: at.z };
  }

  private takeAway(): void {
    if (!this.drop) return;
    this.drop.group.removeFromParent();
    this.drop.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && m.geometry.type === 'RingGeometry') {
        m.geometry.dispose();
        (m.material as THREE.Material).dispose();
      }
    });
    this.drop = null;
    this.fx.drop = null;
  }

  /** The launcher lying turns over its ring. Alone: walked into it, armed and on foot, it is yours (together the server says). */
  private stepDrop(me: SpiritMe, dt: number): void {
    const d = this.drop;
    if (!d) return;
    const now = this.now;
    if (now >= d.until) {
      this.takeAway();
      return;
    }
    d.group.children[1].position.y = 0.4 + Math.sin(now / 600) * 0.04;
    d.group.children[1].rotation.y += dt * 0.4;
    if (this.together) return;
    const L = SPIRIT.launcher;
    if (!me.fighter || Math.hypot(me.x - d.x, me.z - d.z) > L.across / 2 + 0.35 || Math.abs(me.feet - d.y) > L.high) return;
    this.takeAway();
    this.host.giveLauncher(L.rounds);
    this.gift(L.rounds);
  }

  /** The aim assist's targets (controls/aimAssist.ts): the open heart and the lit lights, within 60 m. */
  assistTargets(eye: { x: number; y: number; z: number }): Target[] {
    const out: Target[] = [];
    if (this.last.absent) return out;
    if (this.heartBox.visible && this.heartBox.position.distanceTo(eye as THREE.Vector3) < 60) {
      const p = this.heartBox.position;
      out.push({ id: -1, foot: { x: p.x, y: p.y - 0.3, z: p.z }, top: { x: p.x, y: p.y + 0.3, z: p.z }, radius: SPIRIT.heart.r });
    }
    this.lightBoxes.forEach((b, i) => {
      if (!b.visible) return;
      const p = b.position;
      out.push({ id: -2 - i, foot: { x: p.x, y: p.y - 0.2, z: p.z }, top: { x: p.x, y: p.y + 0.2, z: p.z }, radius: SPIRIT.light.r });
    });
    return out;
  }

  /** It is awake and you are near: the controller's aim assist may help (main.ts). */
  get assisting(): boolean {
    const v = this.last.view;
    return !!v && !this.last.absent && this.last.dist < LINE_NEAR && (v.mode === 'fight' || v.mode === 'mend');
  }

  /** Joined or left (`together`): the other runner starts from nothing. */
  private runner(together: boolean): void {
    if (together === this.together) return;
    this.together = together;
    this.sim = newSpirit(SPIRIT);
    this.wire = null;
    this.room = false;
    this.prev = null;
    this.hurtAt = -Infinity;
    this.takeAway();
    this.outOfHands(); // together it was the server's: not kept for playing alone
    this.fx.clear();
  }

  /** Each frame, after you moved. */
  update(dt: number, camera: THREE.Camera, me: SpiritMe): void {
    camera.getWorldPosition(this.eye);
    this.runner(me.connected || !!this.fake);
    const together = this.together;
    const g = SPIRIT.grove;
    const dist = Math.hypot(me.x - g.x, me.z - g.z);
    this.meAt = { x: me.x, z: me.z };
    this.control = me.control;
    const absent = me.game || (together && this.room);
    this.last.dist = dist;
    this.last.absent = absent;
    if (!together && !this.held) this.clock += Math.min(dt, 0.25) * 1000;
    const now = this.now;
    const time = now / 1000;

    // Alone: the fight steps here, with you as its fighter (none while a game is on: it sleeps again).
    if (!together) {
      if (absent) {
        if (this.sim.mode !== 'asleep') {
          this.sim = newSpirit(SPIRIT);
          this.fx.clear();
          this.prev = null;
        }
        this.takeAway();
      } else if (!this.held) {
        const fighters = me.fighter ? [{ name: ME, x: me.x, y: me.feet, z: me.z }] : [];
        this.events(stepSpirit(this.sim, fighters, this.clock, Math.min(dt, 0.25), Math.random, this.trunks));
      }
    }
    let v: SpiritView | null = absent ? null : together ? this.wire : spiritView(this.sim, this.clock);
    if (v && together) v = this.smooth(v, dt);
    this.last.view = v;

    // The look: made on the way to the wood, shown near, hidden far off.
    if (!this.look && !this.making && dist < MAKE && !absent) this.make(me.low);
    const look = this.look;
    const show = !!v && !absent && !this.quiet && dist < (look?.group.visible ? HIDE : SHOW);
    if (look) {
      if (this.lookLow !== me.low) {
        // Low's model has no near one and other maps: the other look is made anew (its files are fetched once).
        look.dispose();
        this.look = null;
        this.making = false;
        return;
      }
      if (look.group.visible && !show && this.lamp) this.lamp.intensity = 0; // hidden: its light goes out with it
      look.group.visible = show;
    }
    this.fx.low = me.low;
    this.fx.group.visible = show;
    const day = daylight();
    if (v && show) {
      const L = spiritLook(v, now, SPIRIT);
      if (look) {
        look.group.position.set(L.x, this.host.ground(L.x, L.z) + SPIRIT.up, L.z);
        this.face(look, v, L.facing, dt);
        look.open = L.open;
        look.shield = L.shield;
        look.anger = L.anger;
        this.pose(look, v, now, L.fade, dt);
        look.ground = this.host.ground(L.x, L.z);
        look.update(dt, camera);
        look.heartWorld(this.heart);
      } else this.heart.set(L.x, L.y, L.z);
      this.transitions(v, now);
      const due = this.later.filter((q) => time >= q.at);
      if (due.length) this.later = this.later.filter((q) => time < q.at);
      for (const q of due) q.run();
    } else {
      this.prev = null;
      this.yaw = NaN;
      this.later.length = 0;
    }
    const q = this.fxPose;
    q.fx = Math.sin(look?.group.rotation.y ?? 0);
    q.fz = Math.cos(look?.group.rotation.y ?? 0);
    this.fx.update(dt, show ? v : null, now, time, q, show && dist < 140, day, this.eye);

    // The hit boxes: the heart while it can be hit (alone the fight's own rule, with its grace), each lit light.
    const heartOn = !!v && show && (together ? heartOpenIn(v) : spiritPart(this.sim, 0, this.clock) !== null);
    this.heartBox.visible = heartOn;
    if (heartOn) this.heartBox.position.copy(this.heart).add(this.a.set(q.fx * FORWARD, 0, q.fz * FORWARD));
    this.boxes(show && look?.group.visible ? look : null, v);
    this.lightBoxes.forEach((b, i) => {
      const lit = !!v && show && ((v.lights >> i) & 1) === 1;
      b.visible = lit;
      if (lit) b.position.copy(this.fx.lanterns.at[i]);
    });

    // Its sound, from where it is drawn.
    const awake = !!v && (v.mode === 'fight' || v.mode === 'mend');
    const camDist = v ? camera.position.distanceTo(this.heart) : Infinity;
    this.sound.update(camDist, this.heart.x, this.heart.y, this.heart.z, awake, v ? spiritLook(v, now, SPIRIT).anger : 0, show && !!v && v.mode !== 'gone');
    if (v && show) this.pingLights(v, time);

    this.stepDrop(me, dt);
    const engaged = !together && !absent && awake && me.armed && dist < LINE_NEAR;
    if (engaged !== this.engaged) {
      this.engaged = engaged;
      this.onEngaged(engaged);
    }
    this.drawLine(v, me, dist, absent);
  }

  /** Its body turns as fast as two tons of wood does; it comes up, wakes and appears facing where it should. */
  private face(look: BrookSpirit, v: SpiritView, to: number, dt: number): void {
    const still = v.mode === 'asleep' || v.mode === 'gone' || v.mode === 'apart';
    if (v.mode === 'asleep') this.yaw = REST_YAW;
    else if (Number.isNaN(this.yaw) || v.act === 'under') this.yaw = to;
    else if (!still) {
      const d = Math.atan2(Math.sin(to - this.yaw), Math.cos(to - this.yaw));
      const most = TURNS * dt * Math.min(1, 0.35 + Math.abs(d) * 1.4);
      this.yaw += Math.max(-most, Math.min(most, d));
    }
    look.group.rotation.y = this.yaw;
  }

  /** Its stem, head and arms where they are drawn. An arm that can be hit is its part; everything else only stops shots. */
  private boxes(look: BrookSpirit | null, v: SpiritView | null): void {
    const on = !!look && !!v && look.under < 0.6;
    this.stemBox.visible = this.headBox.visible = on;
    for (const m of this.armBoxes) m.visible = on;
    if (!on || !look || !v) return;
    const low = look.pointWorld('hips', this.a.set(0, 0.7, -0.75));
    const high = look.pointWorld('chest', this.b.set(0.02, 4.0, 0.25));
    this.between(this.stemBox, low, high, STEM.high);
    this.headBox.position.copy(look.headWorld(this.a));
    const hits = v.mode === 'fight' && !UNDER.has(v.act);
    for (const arm of [CLUB, HAND]) {
      const limp = ((v.limp >> arm) & 1) === 1;
      const part = hits && !limp ? ARM + arm : -1;
      const side = arm === CLUB ? 'L' : 'R';
      const root = look.pointWorld(`upper${side}`, arm === CLUB ? this.a.set(-1.18, 3.38, 0.15) : this.a.set(1.12, 3.34, 0.12));
      const joint = look.pointWorld(`fore${side}`, this.elbow(arm, this.b));
      const upper = this.armBoxes[arm * 2];
      const lower = this.armBoxes[arm * 2 + 1];
      this.between(upper, root, joint, 1);
      this.between(lower, joint, look.handWorld(arm === HAND, this.a), 1);
      upper.userData.spirit = lower.userData.spirit = part;
    }
  }
  /** A box `long` m high stood between two points. */
  private between(m: THREE.Mesh, p: THREE.Vector3, q: THREE.Vector3, long: number): void {
    m.position.addVectors(p, q).multiplyScalar(0.5);
    const l = p.distanceTo(q);
    m.scale.set(1, l / long, 1);
    m.quaternion.setFromUnitVectors(UP, this.dir.subVectors(q, p).divideScalar(l || 1));
  }
  private dir = new THREE.Vector3();

  /** Together: between two `sp` (5 a second) it glides, never jumps; a rise elsewhere or a reset is a jump. */
  private smooth(v: SpiritView, dt: number): SpiritView {
    const ahead = Math.min(0.3, (performance.now() - v.at) / 1000);
    const tx = this.wireAt.x + this.wireVel.x * ahead;
    const tz = this.wireAt.z + this.wireVel.z * ahead;
    const far = Math.hypot(tx - this.drawn.x, tz - this.drawn.z) > 4 || Math.abs(this.wireAt.y - this.drawn.y) > 3;
    if (far || this.prev === null) this.drawn.set(tx, this.wireAt.y, tz);
    else {
      const k = 1 - Math.exp(-dt * 7);
      this.drawn.x += (tx - this.drawn.x) * k;
      this.drawn.y += (this.wireAt.y - this.drawn.y) * k;
      this.drawn.z += (tz - this.drawn.z) * k;
    }
    return { ...v, x: this.drawn.x, y: this.drawn.y, z: this.drawn.z };
  }

  /**
   * Its model fetched (KTX2 maps through the renderer), the look made, and its shaders compiled while it is still out of
   * sight, so it appears without a stutter.
   */
  private async make(low: boolean): Promise<void> {
    this.making = true;
    const [model, { Fray }] = await Promise.all([loadBrookSpirit(low ? 'low' : 'high', this.host.renderer), import('./spiritFray')]);
    this.fx.prepare(Fray, low);
    if (!model) return; // no model: the fight still runs, its lights and tells show
    const look = new BrookSpirit(model, low ? 'low' : 'high', this.lit);
    this.lookLow = low;
    look.floor = this.host.ground;
    look.clear = (p) => {
      for (const tr of this.trunks) {
        const dx = p.x - tr.x;
        const dz = p.z - tr.z;
        const d = Math.hypot(dx, dz);
        const r = tr.r + 0.45;
        if (d < r) {
          p.x = tr.x + (d > 0.01 ? dx / d : 1) * r;
          p.z = tr.z + (d > 0.01 ? dz / d : 0) * r;
        }
      }
    };
    look.onThud = (kind, at) => this.thud(kind, at);
    look.group.visible = false;
    look.group.position.set(SPIRIT.rest.x, SPIRIT.rest.y + SPIRIT.up, SPIRIT.rest.z);
    this.host.scene.add(look.group);
    // A bone's number as a float: read from a byte, the chip makes one more version of the shader in the first picture.
    look.group.traverse((o) => {
      const geo = (o as THREE.Mesh).geometry;
      if (geo) asFloats(geo);
    });
    // Its shaders and the fight's, made while all of it stays hidden (three compiles hidden things too): shown for it,
    // the game's own pictures drew it meanwhile and stood still. As the game draws them: straight to the screen, and into
    // the effects' target (linear colour; a throwaway one of 1 x 1 stands for it).
    const { renderer: r, scene, camera } = this.host;
    const into = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
    const done = () => chipDone(r.getContext() as unknown as ChipQueue);
    try {
      look.group.updateMatrixWorld(true);
      this.fx.group.updateMatrixWorld(true);
      const was = r.getRenderTarget();
      const ready: Promise<unknown>[] = [];
      for (const target of [null, into]) {
        r.setRenderTarget(target);
        for (const g of [look.group, this.fx.group]) ready.push(low ? r.compileAsync(g, camera, scene) : compileWaiting(r, g, camera, scene, done));
      }
      r.setRenderTarget(was);
      await Promise.all(ready);
      // Then each drawn once where nobody looks, its maps onto the chip a few at a time.
      if (!low) await drawAhead({ renderer: r, scene, camera, target: into, done });
      for (const t of mapsOf(look.group)) r.initTexture(t);
    } catch {
      // not made ahead: it is made when it is first drawn
    } finally {
      into.dispose();
    }
    this.look = look;
  }

  /** What it does, for its limbs (the look times the whole blow on it): winding up, asleep, brought down, gone under. */
  private pose(look: BrookSpirit, v: SpiritView, now: number, fade: number, dt: number): void {
    const awake = v.mode === 'fight' || v.mode === 'mend';
    const len = actLength(SPIRIT, v) || 1;
    const left = Math.min(len, Math.max(0, (v.ms - (now - v.at)) / 1000));
    const t = len - left;
    if (awake && KINDS.has(v.act)) {
      this.tell.at.set(v.tx, this.host.ground(v.tx, v.tz), v.tz);
      look.tell = Object.assign(this.tell, { kind: v.act as SpiritKind, len, left });
    } else look.tell = null;
    look.asleep = v.mode === 'asleep';
    look.health = awake ? v.hp : 1;
    look.limpL = awake && v.limp & 1 ? 1 : 0;
    look.limpR = awake && v.limp & 2 ? 1 : 0;
    look.charge = awake && v.act === 'run' ? 1 : 0;
    // Beaten: down on its knees, then it straightens up and takes root as a willow in leaf. Before it is back on the bank
    // it goes into the ground there, and comes up as a tree on the bank.
    const beaten = v.mode === 'apart' || v.mode === 'gone';
    look.down = (v.mode === 'apart' && t < 1.5) || (v.mode === 'fight' && v.act === 'stun') ? 1 : 0;
    look.rooted = v.mode === 'gone' ? 1 : beaten ? smooth((t - 1.3) / 3) : 0;
    const woke = now / 1000 - this.since;
    look.under = awake && UNDER.has(v.act) ? fade : v.mode === 'gone' ? 1 - Math.min(1, left / 3.5) : v.mode === 'asleep' && woke < 4 ? 1 - Math.max(0, woke) / 4 : 0;
    look.fade = 0;
    // Its bark breaks as it goes on: a low plate gone in the second part of the fight, two in the third.
    look.plates = !awake || v.phase < 2 ? 63 : v.phase === 2 ? 63 - 16 : 63 - 48;
    // It looks at who hurt it last or stands nearest (the fight's own choice), at a head's height.
    look.watch = awake ? this.watched.set(v.wx, this.host.ground(v.wx, v.wz) + 1.6, v.wz) : null;
    // Wet up to where it stood in the brook, drying slowly above it.
    const water = waterLevel(v.x, v.z);
    const deep = water === null ? 0.35 : 0.6 + Math.max(0, water - this.host.ground(v.x, v.z));
    look.soak += (deep - look.soak) * (1 - Math.exp(-dt * (deep > look.soak ? 3 : 0.03)));
    // What it tears out of the ground and throws.
    const w = t / len;
    this.fxPose.tint.copy(look.tint);
    this.fxPose.held = v.act === 'throw' && awake ? smooth((w - 0.2) / 0.22) : 0;
    if (this.fxPose.held > 0) look.handWorld(true, this.fxPose.hold);
  }

  /** Its weight coming down: dust and leaves, a trodden spot, a print in the snow, a splash in the brook, a thud. */
  private thud(kind: SpiritThud, at: THREE.Vector3): void {
    const step = kind === 'step';
    const time = this.now / 1000;
    const water = waterLevel(at.x, at.z);
    const f = this.fx.fray;
    if (water !== null && water > at.y - 0.1) {
      this.host.splashes.plunge(at.x, at.z, water, step ? 3.5 : 9);
    } else {
      this.fx.dust(at, step ? 0.45 : kind === 'dig' ? 0.7 : 1, time);
      f?.bits.fling('leaf', this.fx.low ? 1 : step ? 6 : 14, at.x, at.y + 0.08, at.z, 0.45, step ? 2.2 : 4, 0, 0.7, 0, 0.8);
      f?.bits.fling('earth', this.fx.low ? 1 : step ? 3 : 12, at.x, at.y + 0.08, at.z, 0.35, step ? 1.8 : 4.5, 0, 1, 0, 0.6);
      f?.treads?.put(at.x, at.z, this.yaw, step ? 0.62 : 0.95, time);
      if (step) this.host.prints.print('players', 'hoof', at.x, at.y, at.z, this.yaw + Math.PI, 3.6);
    }
    if (kind !== 'dig') this.sound.cue(step ? 'step' : 'slam', at);
    if (kind !== 'dig') this.quake(at, step ? 9 : 22, step ? 0.05 : 0.3);
  }

  /** The sounds and flashes of what changed since the last frame (alone and together alike). */
  private transitions(v: SpiritView, now: number): void {
    const p = this.prev;
    const left = Math.max(0, (v.ms - (now - v.at)) / 1000);
    const time = now / 1000;
    const awake = v.mode === 'fight' || v.mode === 'mend';
    if (p) {
      if (v.mode !== p.mode) {
        if (v.mode === 'mend') this.sound.cue('mend');
        this.since = time;
        if (v.mode === 'apart') {
          this.sound.cue('end');
          this.fx.burst(this.heart, 'apart', time);
          this.look?.hurt(1.5);
        }
        if (v.mode === 'fight' && p.mode === 'asleep') {
          // It wakes: the wood creaks as its bough comes loose, its club tears out of the bank, it rears up and calls.
          this.sound.cue('creak', null, 1.7);
          this.later.push(
            { at: time + 1.5, run: () => this.sound.cue('tear') },
            { at: time + 2.3, run: () => this.tornOut() },
          );
        }
      }
      if (awake && v.phase !== p.phase && v.phase > p.phase) this.plateOff(time);
      if (awake && v.act !== p.act) {
        if (p.act === 'stun') {
          this.sound.cue('roar'); // back on its legs, angrier
          this.look?.roar();
        }
        const at = { x: v.tx, y: this.host.ground(v.tx, v.tz) + 0.5, z: v.tz };
        if (v.act === 'slam' || v.act === 'roots') this.sound.cue('creak', null, left);
        else if (v.act === 'throw') this.sound.cue('tear');
        else if (v.act === 'wave') this.sound.cue('draw', null, left);
        else if (v.act === 'charge') this.sound.cue('paw', null, left);
        else if (v.act === 'rain') {
          this.sound.cue('call');
          this.sound.cue('pool', at, left);
        } else if (v.act === 'rise') this.sound.cue('rise', null, left);
        else if ((v.act === 'open' || v.act === 'stun') && v.lights === 0) this.sound.cue('open', null, left);
      }
      if (awake && v.lights !== p.lights) {
        if (p.lights === 0) this.sound.cue('shell');
        for (let i = 0; i < 8; i++) {
          const was = (p.lights >> i) & 1;
          const is = (v.lights >> i) & 1;
          const at = this.fx.lanterns.at[i];
          if (!at) continue;
          if (is && !was) this.sound.cue('chime', at);
          if (was && !is) {
            this.fx.burst(at, 'light', time);
            this.sound.cue('out', at);
          }
        }
        if (v.lights === 0) {
          this.fx.burst(this.heart, 'shell', time);
          this.sound.cue('burst');
          this.look?.hurt(1.2);
        }
      }
      if (v.hurtAt !== p.hurtAt && Number.isFinite(v.hurtAt)) {
        this.sound.cue('hit');
        this.look?.hurt(0.6, this.lastShot ?? undefined);
      }
    }
    this.prev = { mode: v.mode, act: v.act, phase: v.phase, lights: v.lights, limp: v.limp, hurtAt: v.hurtAt };
  }

  /** Waking: its club and its feet come out of the bank, and it rears up. */
  private tornOut(): void {
    const look = this.look;
    if (!look) return;
    const time = this.now / 1000;
    for (const right of [false, true]) {
      const p = look.handWorld(right, this.a);
      const y = this.host.ground(p.x, p.z);
      if (!right) this.fx.fray?.bits.fling('earth', this.fx.low ? 10 : 40, p.x, y + 0.2, p.z, 0.8, 6, 0, 1, 0, 0.5, 1.4);
      this.fx.dust({ x: p.x, y, z: p.z }, 1.2, time);
    }
    this.fx.fray?.bits.fling('leaf', this.fx.low ? 8 : 30, this.heart.x, this.heart.y + 1.5, this.heart.z, 1.4, 2.5, 0, 0.5, 0, 0.9);
    this.sound.cue('roar');
    look.roar();
    this.quake(this.heart, 30, 0.35);
  }

  /** A plate of its bark breaks off as the fight goes into its next part. */
  private plateOff(time: number): void {
    const h = this.heart;
    const q = this.fxPose;
    this.a.set(h.x + q.fx * 0.8, h.y - 0.6, h.z + q.fz * 0.8);
    for (let i = 0; i < 4; i++) this.fx.chips(this.a, q.fx + Math.random() - 0.5, q.fz + Math.random() - 0.5, 5, time);
    this.sound.cue('snap', this.a);
  }

  /** Lit lights ping softly every 3 s, each at its own moment: findable by ear. */
  private pingLights(v: SpiritView, time: number): void {
    for (let i = 0; i < 8; i++) {
      const slot = Math.floor((time + i * 0.41) / 3);
      if (((v.lights >> i) & 1) && this.pings[i] !== undefined && slot !== this.pings[i]) this.sound.cue('ping', this.fx.lanterns.at[i]);
      this.pings[i] = slot;
    }
  }

  /** The one line: within 60 m only, and the launcher's lines a moment after taking it. */
  private drawLine(v: SpiritView | null, me: SpiritMe, dist: number, absent: boolean): void {
    const now = performance.now() / 1000;
    while (this.says.length && this.says[0].until && now > this.says[0].until) this.says.shift();
    if (this.says.length) {
      const s = this.says[0];
      if (!s.until) s.until = now + SAY + 2; // the hint, after the first line
      this.line.set(s.text, 'gift');
      return;
    }
    if (!v || absent || dist > LINE_NEAR) {
      this.line.set(null);
      return;
    }
    const n = Math.max(1, Math.ceil(v.hp * 100));
    const awake = v.mode === 'fight' || v.mode === 'mend';
    let text: string | null = null;
    let tone: SpiritTone = 'calm';
    if (this.drop && v.mode === 'gone') {
      text = t(paintball.on ? 'sgl.dropPaint' : 'sgl.drop');
      tone = 'gift';
    } else if (v.mode === 'gone') {
      const left = Math.max(0, v.ms - (this.now - v.at));
      const s = Math.ceil(left / 1000);
      text = t('spirit.gone', { time: `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` });
    } else if (v.mode === 'asleep') text = t(me.armed ? 'spirit.asleep' : 'spirit.asleepExplore');
    else if (awake && me.armed && me.flying) text = t('srv.spFly');
    else if (awake && me.armed && dist > SPIRIT.grove.leash) text = t('srv.spFar');
    else if (awake && v.lights !== 0) {
      text = t('spirit.shell', { k: bits(v.lights) });
      tone = 'shell';
    } else if (v.mode === 'mend') text = t('spirit.mend');
    else if (v.mode === 'fight' && HEART_PARTS.has(v.act)) {
      text = t('spirit.open', { n });
      tone = 'open';
    } else if (v.mode === 'fight') {
      text = t('spirit.fight', { n });
      tone = 'fight';
    }
    this.line.set(text, tone);
  }
}

/**
 * Dev build only (main.ts window.briel.spirit; the build leaves it out): the state for the checks, the clock held
 * for pictures, a fake server for the checks together, the sounds by numbers.
 */
export function spiritDev(f: SpiritFight, render: (kind: SpiritCue | 'presence') => Promise<{ peak: number; rms: number; audible: number; nodes: number }>) {
  return {
    fight: f,
    state() {
      const v = f.last.view;
      const s = f.sim;
      return {
        together: !!f.fake, dist: f.last.dist, absent: f.last.absent, view: v && { ...v, pools: v.pools.length },
        sim: { mode: s.mode, act: s.act, phase: s.phase, hp: Math.round(s.hp), max: s.max, budget: s.budget, shell: s.shell, target: s.target, aim: s.aim, x: s.x, y: s.y, z: s.z, until: s.until, since: s.since, bolts: s.bolts, pools: s.pools },
        clock: f.clock, held: f.held,
        heart: f.heartBox.visible ? f.heartBox.position.toArray() : null,
        lights: f.lightBoxes.map((b) => (b.visible ? b.position.toArray() : null)),
        drop: f.drop && { x: f.drop.x, y: f.drop.y, z: f.drop.z, left: f.drop.until - f.now },
        look: !!f.look, heartShown: f.look?.heartShown ?? 0, nodes: f.sound.nodes,
      };
    },
    /** Hold the fight's clock alone (the picture stays as it is; the look still breathes). */
    hold(on: boolean) {
      f.held = on;
    },
    /** Alone: change the fight's state for a picture (e.g. { hp: 900 }). */
    set(fields: Record<string, unknown>) {
      Object.assign(f.sim, fields);
    },
    reset() {
      f.sim = newSpirit(SPIRIT);
    },
    /** Pretend to be together: what the page would send is kept in `sent`; feed() plays the server. */
    fake(on: boolean) {
      f.fake = on ? { sent: [] } : null;
    },
    feed(m: unknown) {
      if (m && typeof m === 'object' && 'welcome' in m) f.welcome((m as { welcome: unknown }).welcome);
      else f.message(m);
    },
    sent: () => f.fake?.sent ?? [],
    sound: (kind: SpiritCue | 'presence') => render(kind).then(({ peak, rms, audible, nodes }) => ({ peak, rms, audible, nodes })),
  };
}
