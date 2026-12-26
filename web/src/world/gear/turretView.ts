import * as THREE from 'three';
import { LOOT } from '../../../shared/loot.mjs';
import { muzzleFlash } from '../effects';
import { mood } from '../mood';
import { ShotLight } from '../shotLight';
import { Glow, type GlowSheet } from './glow';
import { clamp, GLOW, joint, land, seeded, slope, soft, step, type GearBatch, type GearHost, type Look } from './kit';
import { gearSound } from './sounds';

/**
 * The turrets as they look and move, for Medium and up (world/rewards.ts says which are up; the server says at whom each
 * shoots). A folded machine is set down with a thump, its legs swing out and slide to the ground under each foot, slope
 * and stairs included, the gun swings level, the ammunition box clicks on its tray and the sensor lifts its head. While
 * nothing comes it looks round in small jerks. It turns to a zombie with weight, its barrel slides back with each shot,
 * the belt moves and runs out with its rounds, its cases bounce on the ground, and a barrel that shot long glows and
 * smokes. When its rounds are gone it clicks on nothing, sinks, folds and falls over, and is gone.
 *
 * One small lamp on its head says whose it is by its colour (green yours, red the other side's) and how it is by its
 * rhythm: ready, slow as breathing (the other side's: a short blink each second); firing, steady; nearly empty, two short blinks and a rest (yours amber then).
 *
 * Numbers as tools/gear/turret.py has them, in the game's axes: the gun along -z, right +x, up +y.
 */

const HUB_UP = 0.078, TRUNNION = 0.135;
const LEG_R = 0.056, BRACE_ON = 0.165, BRACE_L = 0.165, COLLAR_R = 0.047, SHIN = 0.342, SOLE = 0.026;
const SIDES = [0, (Math.PI * 2) / 3, (Math.PI * 4) / 3]; // the first leg ahead
/** It is drawn at this much of its built size: about 1 m to the top of its head, its muzzle 0.8 m up */
const SIZE = 1.26;
/** Its sensor head against the rest: large enough to read from afar */
const HEAD = 1.3;
/** Its hub over the ground as it stands open, and folded; its legs' angle then; m a shin slides at most */
const OPEN = 0.46, SHUT = 0.375, SPREAD = 0.698, CLOSED = 0.07, SLIDE = 0.305;
const ROUNDS = 9;
/** s from its last round until it is gone */
const FAREWELL = 4.6;
const RED = 0.22; // the share of its rounds under which it says it is nearly empty

interface Foot { y: number; n: THREE.Vector3 }
interface Turret {
  id: number;
  at: THREE.Vector3;
  set: number;
  age: number;
  /** s since its rounds ran out, or -1 */
  gone: number;
  yaw: number;
  yawSpeed: number;
  pitch: number;
  pitchSpeed: number;
  want: number;
  wantPitch: number;
  /** its head's own turn on the mast */
  look: number;
  lookWant: number;
  nextLook: number;
  since: number;
  rounds: number;
  /** 0 to 1: how hot its barrel is */
  heat: number;
  wisp: number;
  /** m its barrel is back; how far the belt has still to move (rounds) */
  back: number;
  belt: number;
  /** its shake: an angle and its speed, along its aim */
  nod: number;
  nodSpeed: number;
  flame: number;
  /** a shot not yet drawn */
  flash: boolean;
  light: ShotLight;
  feet: Foot[];
  hub: number;
  spread: number;
  soft: boolean;
  mat: string | undefined;
  open: number;
  normal: THREE.Vector3;
  fall: number;
  paint: number;
  friend: boolean;
  said: number;
  random: () => number;
}

const M = Array.from({ length: 12 }, () => new THREE.Matrix4());
const v = new THREE.Vector3();
const w = new THREE.Vector3();
const look: Look = {};
const WARM = new THREE.Color('#ffb060');
const OURS = new THREE.Color('#58ff86');
const THEIRS = new THREE.Color('#ff4a38');
const turnBy = (from: number, to: number): number => Math.atan2(Math.sin(to - from), Math.cos(to - from));

/** How a machine stands: what its parts are drawn from. */
interface Pose { hub: number; spread: number; pitch: number; yaw: number; look: number; nose: number; back: number; box: number; feet: readonly Foot[] | null; rounds: number; shift: number }

/** The parts of a machine that stay where they are while it works, for the room they take as one piece. */
export const STAND = ['base', 'collar', ...Array(3).fill(['leg', 'shin', 'foot', 'brace']).flat()] as string[];
/** Its stand: the part of it that stands still while it works. `root`: its foot at the origin, `SIZE` in it. */
function standOf(batch: GearBatch, root: THREE.Matrix4, s: Pose, level: number, l: Look): void {
  const hub = joint(M[1], root, 0, s.hub, 0);
  const a = s.spread;
  const [py, pz] = [LEG_R + BRACE_ON * Math.sin(a), -BRACE_ON * Math.cos(a)];
  const dy = py - COLLAR_R, low = pz - Math.sqrt(Math.max(1e-6, BRACE_L * BRACE_L - dy * dy));
  batch.put('base', hub, level, l);
  batch.put('collar', joint(M[2], hub, 0, low, 0), level, l);
  SIDES.forEach((side, i) => {
    const t = joint(M[3], hub, 0, 0, 0, 0, side);
    const leg = joint(M[4], t, 0, 0, -LEG_R, a);
    batch.put('leg', leg, level, l);
    const ground = s.feet?.[i].y ?? 0;
    const slide = clamp((s.hub - ground - SOLE) / Math.cos(a) - SHIN, 0, SLIDE);
    batch.put('shin', joint(M[5], leg, 0, -slide, 0), level, l);
    // The foot lies as the ground does; folded, it hangs in line with its leg.
    joint(M[6], leg, 0, -slide - SHIN, 0);
    const n = s.feet?.[i].n;
    const flat = step(0.12, 0.45, a);
    joint(M[7], M[6], 0, 0, 0, -a * flat + (n ? flat * Math.atan2(-(n.x * Math.sin(side) + n.z * Math.cos(side)) * -1, n.y) : 0));
    batch.put('foot', M[7], level, l);
    if (level < 2) batch.put('brace', joint(M[5], t, 0, low, -COLLAR_R, -Math.atan2(dy, pz - low)), level, l);
  });
}

/** Every part of a machine whose frame is `root`, into the batch; `still`: what stands as it stood, so that its stand is one piece. */
function assemble(batch: GearBatch, root: THREE.Matrix4, s: Pose, level: number, l: Look, lamp: Look, barrel: Look, still?: object): void {
  if (still && level) batch.whole(still, root, level, l, () => standOf(batch, root, s, level, l));
  else standOf(batch, root, s, level, l);
  const hub = joint(M[1], root, 0, s.hub, 0);
  const yoke = joint(M[8], hub, 0, HUB_UP, 0, 0, s.yaw);
  batch.put('yoke', yoke, level, l);
  batch.put('box', joint(M[2], yoke, 0.128, 0.022 + 0.02 * (1 - s.box), 0, 0, 0, -0.10 * (1 - s.box)), level, l);
  const gun = joint(M[9], yoke, 0, TRUNNION, 0, s.pitch);
  batch.put('gun', gun, level, l);
  batch.put('barrel', joint(M[2], gun, 0, 0, s.back), level, barrel);
  const head = joint(M[3], yoke, -0.074, 0.262, 0.018, s.nose, s.look, 0, HEAD);
  batch.put('sensor', head, level, l);
  batch.put('eye', head, level, lamp);
  if (level > 0) return;
  // The belt: what is left of it comes out of the box and goes in at the gun.
  for (let i = 0; i < ROUNDS; i++) {
    const u = (i + s.shift) / (ROUNDS - 1);
    if (u > 1 || ROUNDS - i > s.rounds) continue;
    const r = 1 - u;
    const x = 0.086 * r * r * r + 0.082 * 3 * u * r * r + 0.070 * 3 * u * u * r + 0.040 * u * u * u;
    const y = 0.164 * r * r * r + 0.230 * 3 * u * r * r + 0.205 * 3 * u * u * r + 0.153 * u * u * u;
    const tx = -0.004 * 3 * r * r - 0.012 * 6 * u * r - 0.030 * 3 * u * u, ty = 0.066 * 3 * r * r - 0.025 * 6 * u * r - 0.052 * 3 * u * u;
    batch.put('round', joint(M[5], yoke, x, y, 0, 0, 0, Math.atan2(ty, -tx)), level, l);
  }
}

const folded: Pose = { hub: SHUT, spread: CLOSED, pitch: 1.36, yaw: 0, look: 0, nose: 1.25, back: 0, box: 1, feet: null, rounds: 0, shift: 0 };
/** A folded one, as a reward lies or stands there: `root` its foot. */
export function foldedTurret(batch: GearBatch, root: THREE.Matrix4, level: number, l: Look): void {
  assemble(batch, root, folded, level, l, l, l);
}
/** One standing open and still (on the stall). */
const still: Pose = { hub: OPEN, spread: SPREAD, pitch: 0.06, yaw: 0, look: 0, nose: 0, back: 0, box: 1, feet: null, rounds: ROUNDS, shift: 0 };
export function openTurret(batch: GearBatch, root: THREE.Matrix4, level: number, l: Look): void {
  assemble(batch, root, still, level, l, l, l);
}

export class TurretView {
  private readonly list = new Map<number, Turret>();
  /** The last thing in its own frame: for where its muzzle is */
  private readonly muzzleZ: number;
  private clock = 0;

  /** Muzzle flames, one for each that fires */
  private readonly flames: ReturnType<typeof muzzleFlash>[] = [];

  constructor(private batch: GearBatch, private host: GearHost, private glow: GlowSheet, private group: THREE.Group) {
    this.muzzleZ = batch.box('barrel').min.z;
  }

  get size(): number {
    return this.list.size;
  }

  /** The turrets up now ([id, x, y, z, yaw as set up, owner]). `quiet`: the game ended, those gone just go. */
  set(list: [number, number, number, number, number, string][], quiet: boolean): void {
    const ids = new Set(list.map((t) => t[0]));
    for (const [id, t] of this.list) {
      if (ids.has(id) || t.gone >= 0) continue;
      if (quiet) this.list.delete(id);
      else this.spend(t);
    }
    if (quiet) for (const [id, t] of this.list) if (t.gone >= 0) this.list.delete(id);
    for (const [id, x, y, z, yaw, owner] of list) {
      if (this.list.has(id)) continue;
      // Another set up where one lies folding: that one goes at once.
      for (const [old, t] of this.list) if (t.gone >= 0 && Math.hypot(t.at.x - x, t.at.z - z) < 1) this.list.delete(old);
      this.list.set(id, this.make(id, x, y, z, yaw, owner));
    }
  }

  private make(id: number, x: number, y: number, z: number, yaw: number, owner: string): Turret {
    const random = seeded(id);
    const floor = this.host.floor(x, z, y);
    const t: Turret = {
      id, at: new THREE.Vector3(x, y, z), set: yaw, age: 0, gone: -1, yaw: 0, yawSpeed: 0, pitch: 0, pitchSpeed: 0, want: 0, wantPitch: 0, look: 0, lookWant: 0, nextLook: 1.5,
      since: 99, rounds: LOOT.turretRounds, heat: 0, wisp: 0, back: 0, belt: 0, nod: 0, nodSpeed: 0, flame: 0, flash: false, light: new ShotLight(), feet: [], hub: OPEN, spread: SPREAD,
      soft: soft(floor.mat), mat: floor.mat, open: this.host.roofed(x, y + 1, z) ? 0 : 1, normal: new THREE.Vector3(0, 1, 0), fall: random() * 6.283, paint: this.host.paint() ? 1 : 0, friend: this.host.friend(owner), said: 0, random,
    };
    // Each foot on its own ground: the hub so high that every shin reaches, none further than it slides.
    const reach = (side: number, hub: number, a: number): number => {
      let r = LEG_R + (hub - SOLE) * Math.tan(a), g = 0;
      for (let k = 0; k < 3; k++) {
        const [px, pz] = [x - Math.sin(yaw + side) * r * SIZE, z - Math.cos(yaw + side) * r * SIZE];
        g = clamp((this.host.floor(px, pz, y + 0.1).y - y) / SIZE, -0.3, 0.3);
        r = LEG_R + (hub - g - SOLE) * Math.tan(a);
      }
      return g;
    };
    let g = SIDES.map((side) => reach(side, OPEN, SPREAD));
    const [least, most] = [Math.min(...g), Math.max(...g)];
    // As high as the lowest foot lets it, and high enough for the highest.
    t.hub = clamp(OPEN + (least + most) / 2, most + SOLE + (SHIN + 0.004) * Math.cos(SPREAD), least + SOLE + (SHIN + SLIDE) * Math.cos(SPREAD));
    g = SIDES.map((side) => reach(side, t.hub, SPREAD));
    t.feet = SIDES.map((side, i) => {
      const r = (LEG_R + (t.hub - g[i] - SOLE) * Math.tan(SPREAD)) * SIZE;
      const [px, pz] = [x - Math.sin(yaw + side) * r, z - Math.cos(yaw + side) * r];
      const n = slope(this.host, px, pz, y + g[i] * SIZE, 0.05, new THREE.Vector3());
      // Into its own frame: turned back by how it stands.
      return { y: g[i], n: n.applyAxisAngle(UP, -yaw) };
    });
    return t;
  }

  /** Its rounds are out: it stays a while on this page alone, and folds up. */
  private spend(t: Turret): void {
    t.gone = 0;
    t.rounds = 0;
    t.said = 0;
  }

  /**
   * Turret `id` shot at a zombie at `at` (its chest, or null), `rounds` left. Where its muzzle is, or null with no such
   * turret.
   */
  fire(id: number, at: THREE.Vector3 | null, rounds: number): THREE.Vector3 | null {
    const t = this.list.get(id);
    if (!t || t.gone >= 0) return null;
    const axis = t.at.y + (t.hub + HUB_UP + TRUNNION) * SIZE;
    if (at) {
      t.want = turnBy(t.set, Math.atan2(-(at.x - t.at.x), -(at.z - t.at.z)));
      t.wantPitch = clamp(Math.atan2(at.y - axis, Math.hypot(at.x - t.at.x, at.z - t.at.z)), -0.6, 0.8);
      // The server turned it before it let it shoot: what is still to turn here goes quickly.
      const off = turnBy(t.yaw, t.want);
      if (Math.abs(off) > 0.35) t.yaw += off - Math.sign(off) * 0.35;
    }
    t.since = 0;
    t.rounds = rounds;
    t.back = 0.028;
    t.belt = 1;
    t.nodSpeed += 0.55;
    t.flame = 1;
    t.flash = true;
    t.light.shot();
    t.heat = Math.min(1, t.heat + 0.034);
    const yaw = t.set + t.yaw, c = Math.cos(t.pitch), long = (-this.muzzleZ + 0.02) * SIZE;
    const muzzle = new THREE.Vector3(t.at.x - Math.sin(yaw) * c * long, axis + Math.sin(t.pitch) * long, t.at.z - Math.cos(yaw) * c * long);
    if (!t.paint) {
      // Out of its left side, up and a little back, each its own way.
      const [rx, rz] = [Math.cos(yaw), -Math.sin(yaw)];
      v.set(t.at.x - rx * 0.05 * SIZE, axis, t.at.z - rz * 0.05 * SIZE);
      const side = -(1.5 + Math.random() * 0.8), ahead = -0.3 - Math.random() * 0.5;
      w.set(rx * side - Math.sin(yaw) * ahead, 1.3 + Math.random() * 0.8, rz * side - Math.cos(yaw) * ahead);
      this.host.eject(v, w);
    }
    return muzzle;
  }

  clear(): void {
    this.list.clear();
  }

  /** The warmest firing one near `eye`, for the one lamp there is: where, and how strong (0 to 1). */
  lamp(eye: THREE.Vector3, out: THREE.Vector3): number {
    let best = 0;
    for (const t of this.list.values()) {
      const k = Math.max(t.light.warmth * 0.75, t.light.flame) * (1 - t.paint) * (1 - step(16, 34, eye.distanceTo(t.at)));
      if (k <= best) continue;
      best = k;
      const yaw = t.set + t.yaw;
      out.set(t.at.x - Math.sin(yaw) * 0.95, t.at.y + 0.95, t.at.z - Math.cos(yaw) * 0.95);
    }
    return best;
  }

  update(dt: number, eye: THREE.Vector3): void {
    this.clock += dt;
    let n = 0;
    for (const t of this.list.values()) {
      if (t.flame <= 0.35 || t.paint || t.gone >= 0) continue;
      // Drawn small: many shots in a row (world/shotLight.ts).
      let f = this.flames[n++];
      if (!f) {
        f = muzzleFlash(0.34);
        this.flames.push(f);
        this.group.add(f);
      }
      const yaw = t.set + t.yaw, long = (-this.muzzleZ + 0.01) * SIZE, c = Math.cos(t.pitch);
      f.position.set(t.at.x - Math.sin(yaw) * c * long, t.at.y + (t.hub + HUB_UP + TRUNNION) * SIZE + Math.sin(t.pitch) * long, t.at.z - Math.cos(yaw) * c * long);
      f.rotation.set(t.pitch, yaw, 0, 'YXZ');
      if (t.flash) f.fire(false);
      t.flash = false;
      f.visible = true;
    }
    for (; n < this.flames.length; n++) this.flames[n].visible = false;
    for (const t of this.list.values()) {
      t.age += dt;
      t.since += dt;
      if (t.gone >= 0) {
        t.gone += dt;
        if (t.gone > FAREWELL) {
          this.list.delete(t.id);
          continue;
        }
      }
      this.move(t, dt, eye);
      this.draw(t, eye);
    }
  }

  /** Once, as `now` passes `when` (s): the moments of setting up and folding that sound and raise dust. */
  private once(t: Turret, now: number, when: number, bit: number, run: () => void): void {
    if (now < when || t.said & bit) return;
    t.said |= bit;
    run();
  }

  private move(t: Turret, dt: number, eye: THREE.Vector3): void {
    const { host } = this;
    const near = eye.distanceTo(t.at) < 26;
    if (t.gone < 0) {
      const a = t.age;
      this.once(t, a, 0.13, 1, () => {
        gearSound.setDown(t.at, t.soft);
        host.dust(t.at, t.mat, 0.12);
      });
      this.once(t, a, 0.24, 2, () => SIDES.forEach((_, i) => gearSound.slide(t.at, i * 0.07, 0.8)));
      this.once(t, a, 0.62, 4, () => {
        gearSound.setDown(t.at, t.soft, 0.6);
        if (near) for (const [i, side] of SIDES.entries()) host.dust(this.footAt(t, i, side, v), t.mat, 0);
      });
      this.once(t, a, 0.80, 8, () => gearSound.click(t.at, 0, 1, 1900));
      this.once(t, a, 0.98, 16, () => gearSound.click(t.at, 0, 0.7));
      this.once(t, a, 1.14, 32, () => gearSound.ready(t.at));
    } else {
      this.once(t, t.gone, 0.28, 1, () => gearSound.dry(t.at));
      this.once(t, t.gone, 0.62, 2, () => gearSound.dry(t.at));
      this.once(t, t.gone, 0.95, 4, () => gearSound.runDown(t.at));
      this.once(t, t.gone, 2.2, 8, () => SIDES.forEach((_, i) => gearSound.slide(t.at, i * 0.09, 0.7)));
      this.once(t, t.gone, 3.2, 16, () => {
        gearSound.setDown(t.at, t.soft, 0.9);
        host.dust(w.set(t.at.x + Math.sin(t.fall) * 0.5, t.at.y, t.at.z + Math.cos(t.fall) * 0.5), t.mat, 0.1);
      });
      this.once(t, t.gone, FAREWELL - 0.22, 32, () => host.puff(w.set(t.at.x + Math.sin(t.fall) * 0.4, t.at.y + 0.12, t.at.z + Math.cos(t.fall) * 0.4)));
    }
    const awake = t.gone < 0 && t.age > LOOT.turretArm / 1000;
    const idle = t.since > 1.5;
    if (awake && idle) {
      t.nextLook -= dt;
      if (t.nextLook <= 0) {
        // A jerk: the head first, the gun after it, and then it holds still and listens.
        t.nextLook = 0.7 + t.random() * 1.7;
        const to = clamp(t.want + (t.random() - 0.5) * 1.5, -0.85, 0.85);
        const by = Math.abs(to - t.want);
        t.lookWant = clamp((to - t.want) * 1.4, -0.7, 0.7);
        t.want = to;
        t.wantPitch = (t.random() - 0.55) * 0.12;
        if (near) gearSound.servo(t.at, 0.1 + by * 0.35, 0.2);
      }
      if (t.nextLook < 0.5) t.lookWant = 0;
    } else if (awake) t.lookWant = 0;
    // Its weight: it starts slowly, turns fast, and swings a hair past where it stops.
    const stiff = idle ? 95 : 260, damp = 2 * 0.62 * Math.sqrt(stiff);
    for (let left = dt; left > 1e-5;) {
      const h = Math.min(left, 0.012);
      left -= h;
      t.yawSpeed = clamp(t.yawSpeed + (turnBy(t.yaw, t.want) * stiff - t.yawSpeed * damp) * h, -7, 7);
      t.yaw += t.yawSpeed * h;
      t.pitchSpeed += ((t.wantPitch - t.pitch) * stiff - t.pitchSpeed * damp) * h;
      t.pitch += t.pitchSpeed * h;
      t.nodSpeed += (-t.nod * 900 - t.nodSpeed * 22) * h;
      t.nod += t.nodSpeed * h;
    }
    t.look += (t.lookWant - t.look) * (1 - Math.exp(-dt * 16));
    t.back *= Math.exp(-dt * 17);
    t.belt = Math.max(0, t.belt - dt * 9);
    t.flame = Math.max(0, t.flame - dt / 0.07);
    t.light.update(dt, t.flame);
    // Heat goes off slowly; the rain takes it quicker, and it steams.
    const rain = mood.rain * t.open;
    t.heat = Math.max(0, t.heat - dt * (0.035 + 0.05 * rain));
    t.wisp -= dt;
    if (!t.paint && t.wisp <= 0 && near && ((t.heat > 0.3 && (t.since > 0.45 || rain > 0.2)) || (t.gone >= 0.3 && t.gone < 2))) {
      t.wisp = 0.11 + Math.random() * 0.12 + (1 - t.heat) * 0.25;
      const yaw = t.set + t.yaw, long = -this.muzzleZ * SIZE * (0.45 + 0.55 * Math.random());
      const sunk = t.gone >= 0 ? this.pose(t).hub : t.hub;
      host.wisp(w.set(t.at.x - Math.sin(yaw) * long, t.at.y + (sunk + HUB_UP + TRUNNION + 0.02) * SIZE + Math.sin(this.pose(t).pitch) * long, t.at.z - Math.cos(yaw) * long), rain > 0.2, 0.6 + 0.6 * t.heat);
    }
  }

  private footAt(t: Turret, i: number, side: number, out: THREE.Vector3): THREE.Vector3 {
    const r = (LEG_R + (t.hub - t.feet[i].y - SOLE) * Math.tan(SPREAD)) * SIZE;
    return out.set(t.at.x - Math.sin(t.set + side) * r, t.at.y + t.feet[i].y * SIZE, t.at.z - Math.cos(t.set + side) * r);
  }

  private readonly now: Pose = { ...folded };
  /** How it stands at this moment of setting up, working or folding. */
  private pose(t: Turret): Pose {
    const s = this.now;
    s.feet = t.feet;
    s.rounds = t.rounds;
    s.shift = t.belt > 0 ? 1 - t.belt : 0;
    s.back = t.back;
    s.look = t.look;
    s.nose = 0;
    s.box = 1;
    s.yaw = t.yaw;
    s.pitch = t.pitch + t.nod * 0.02;
    s.hub = t.hub;
    s.spread = SPREAD;
    if (t.gone < 0 && t.age < 1.3) {
      const a = t.age;
      const out = step(0.18, 0.60, a);
      s.spread = CLOSED + (SPREAD - CLOSED) * (out + 0.05 * Math.sin(Math.PI * step(0.5, 0.8, a)));
      s.hub = SHUT + (t.hub - SHUT) * out;
      const level = land(0.48, 0.80, a, 0.05);
      s.pitch = folded.pitch * (1 - level) + s.pitch * level;
      s.box = a < 0.5 ? 1 : land(0.66, 0.80, a, 0.1); // it jumps on its tray as the gun comes down
      s.nose = folded.nose * (1 - step(0.84, 1.0, a));
      s.rounds = a > 0.9 ? t.rounds : 0;
    } else if (t.gone >= 0) {
      const a = t.gone;
      const drop = land(0.75, 1.25, a, 0.18);
      s.pitch = t.pitch + (-0.42 - t.pitch) * drop;
      s.nose = -0.5 * land(0.95, 1.45, a, 0.15);
      // It sinks on its knees, then draws its legs in and the barrel up.
      const sink = step(1.1, 2.0, a);
      const shut = step(2.15, 2.85, a);
      s.hub = (t.hub - 0.07 * sink) * (1 - shut) + SHUT * shut;
      s.spread = (SPREAD + 0.03 * sink) * (1 - shut) + CLOSED * shut;
      s.pitch = s.pitch * (1 - shut) + folded.pitch * shut;
      s.nose = s.nose * (1 - shut) + folded.nose * shut;
      s.yaw = t.yaw * (1 - step(1.9, 2.5, a));
      s.back = 0;
    }
    return s;
  }

  private draw(t: Turret, eye: THREE.Vector3): void {
    const far = eye.distanceTo(t.at);
    if (far > 140) return;
    const s = this.pose(t);
    const root = M[0];
    let [y, size] = [t.at.y, SIZE];
    let tip = 0;
    if (t.gone < 0) {
      // Set down from a hand's height, a little askew.
      const down = land(0, 0.13, t.age, 0.04);
      y += 0.34 * (1 - down);
      tip = 0.16 * (1 - down);
    } else {
      tip = 1.50 * land(2.7, 3.2, t.gone, 0.05);
      size *= 1 - step(FAREWELL - 0.2, FAREWELL, t.gone);
    }
    // Falling: over its own foot, the way it was always going to; working, the whole of it rocks with each shot.
    const way = t.gone < 0 ? t.set + t.yaw : t.fall;
    const rock = t.gone < 0 ? -t.nod * 0.012 : 0;
    tipped.setFromAxisAngle(v.set(-Math.cos(way), 0, Math.sin(way)), -tip + rock);
    turned.setFromAxisAngle(UP, t.set);
    root.compose(w.set(t.at.x, y + 0.055 * Math.min(1, tip) * SIZE, t.at.z), tipped.multiply(turned), v.setScalar(size));
    look.paint = t.paint;
    look.open = t.open * Math.min(1, 0.25 + t.age / 45);
    const share = t.rounds / LOOT.turretRounds;
    lamp.paint = 0;
    lamp.open = 0;
    const beat = this.clock % 1.5;
    const low = share <= RED;
    lamp.hue = !t.friend ? GLOW.red : low ? GLOW.amber : GLOW.green;
    lamp.glow = t.gone >= 0 ? (t.gone < 0.9 ? 0.8 : 0)
      : t.age < LOOT.turretArm / 1000 ? 0
      : low ? (beat < 0.16 || (beat > 0.34 && beat < 0.5) ? 1 : 0.05)
      : t.since < 0.6 ? 1
      : !t.friend ? (t.age % 1.1 < 0.14 ? 1 : 0.12) // the other side's: a short blink, for who can't tell red from green
      : 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(t.age * 1.9)) ** 2;
    barrel.paint = t.paint;
    barrel.open = look.open;
    barrel.glow = t.paint ? 0 : step(0.38, 1, t.heat) * 0.75;
    barrel.hue = GLOW.heat;
    assemble(this.batch, root, s, this.batch.level(t.at.x, t.at.y, t.at.z), look, lamp, barrel, t.gone < 0 && t.age > 1.3 ? t : undefined);
    if (lamp.glow > 0.06) {
      v.set(0, 0.074, 0).applyMatrix4(M[3]);
      const from = 0.05 + 0.011 * v.distanceTo(eye); // as large on the screen from afar: whose it is and how it is
      this.glow.put(Glow.glint, v.x, v.y, v.z, from, from, !t.friend ? THEIRS : low ? WARM : OURS, lamp.glow * (0.22 + 0.9 * mood.night));
    }
    // Its fire on the ground before it: warm and steady while it shoots quickly (world/shotLight.ts), more of it at night.
    const warm = Math.max(t.light.flame, 0.7 * t.light.warmth) * (1 - t.paint);
    if (warm > 0.02 && far < 60) {
      const yaw = t.set + t.yaw;
      this.glow.put(Glow.pool, t.at.x - Math.sin(yaw) * 0.9, t.at.y + 0.02, t.at.z - Math.cos(yaw) * 0.9, 1.7, 1.7, WARM, warm * (0.05 + 0.34 * mood.night), t.feet[0].n);
    }
  }

  /** Dev build: how the first one stands (the checks and the films). */
  peek(): Record<string, number> | null {
    const t = this.list.values().next().value;
    return t ? { age: t.age, gone: t.gone, yaw: t.yaw, pitch: t.pitch, heat: t.heat, rounds: t.rounds, hub: t.hub } : null;
  }
}
const UP = new THREE.Vector3(0, 1, 0);
const tipped = new THREE.Quaternion();
const turned = new THREE.Quaternion();
const lamp: Look = {};
const barrel: Look = {};
