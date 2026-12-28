import * as THREE from 'three';
import { sway } from '../camWeight';
import { typing } from '../keys';
import type { Body } from '../net/swat';
import type { Stood } from './bikeBoard';
import { Mounting, type Mounted } from './horseBoard';
import type { WeaponId } from '../weapon';
import type { World } from './collision';
import type { RiderFeel } from './horses';
import { RiderEyes, SPOTS } from './riderEyes';
import { TakeOver } from './standIn';

/**
 * On horseback filmed from behind (Yoshi, 12 Dec 2026: "Can we make horseriding third person?"): riding starts behind
 * and a little above you and the horse, low and wide as the open-world westerns film their riders; V (the controller's
 * R3, the View button on a phone) goes to the saddle's own view (world/horses.ts saddleView) and back, remembered for
 * the visit. The camera follows the horse's turns a moment late, backs off a little at a gallop, comes closer when a
 * wall, a hedge or the ground is in the way, and swings back behind you when you stop looking round. Holding aim takes
 * you into the saddle's view, at the gun's sights, while you hold it.
 *
 * Your figure is the one the others see (net/avatars.ts), sitting the horse as theirs do (net/swat.ts): it shows while
 * the camera is outside. Cheap: one skinned figure and a few look-ups along a line a frame; nothing on the graphics chip
 * besides the figure.
 */

export type HorseView = 'third' | 'first';

const KEY = 'briel.horseView'; // briel.*, as the privacy policy names the settings
/** Seconds to move between the two views. */
const SWAP_S = 0.45;
/** The point filmed over the horse's hooves (m): about the rider's shoulders. */
const AIM_H = 2.0;
/** How far behind (m), and how far above the line it looks along (m: the rider just under the crosshair): walking, and at a full gallop. */
const WALK = { dist: 5.2, lift: 1.05 };
const GALLOP = { dist: 6.3, lift: 1.2 };
/** Looking this much down from where you look (rad), so the horse's back and quarters stay in the picture. */
const TILT = 0.17;
/** At least this far over the ground under the camera (m). */
const CLEAR = 0.45;
/** The view widens this much at a full gallop (both views). */
const WIDEN = 0.08;

const ease = (u: number) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));
const lerp = (a: number, b: number, u: number) => a + (b - a) * u;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const angle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

function remembered(): HorseView {
  try {
    return sessionStorage.getItem(KEY) === 'first' ? 'first' : 'third';
  } catch {
    return 'third';
  }
}

/** The horse you ride, this frame (world/horses.ts ridden, with how much of a gallop it is). */
export interface Ridden {
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  jump: number;
  /** 0..1 */
  gallop: number;
  /** The horse's nose down (rad), and its lean to the right */
  rock: number;
  lean: number;
}

/** Your seat on it as drawn this frame (world/horses.ts mySeat). */
export interface OwnSeat {
  x: number;
  y: number;
  z: number;
  yaw: number;
  horse: RiderFeel;
}

/** Your own hands from the saddle: so much further out each (m), beside the crest, so that you see the reins run from them */
const APART = 0.035;
/** The rider's hips over the saddle (m; net/swat.ts RIDE) */
const HIPS_UP = 0.085;

export class HorseCam {
  /** Behind the horse or in the saddle, as last chosen this visit */
  mode: HorseView = remembered();
  /** Metres from the camera to you along the view while filmed from behind: a shot starts there (weapon.ts shotNear) */
  shotNear = 0;
  /** The view's width at speed, of the player's own (main.ts weapon.baseFov) */
  fovScale = 1;
  /** Playing on touch: a little closer, so you and the horse read on a phone's small screen (still above the thumbs' buttons) */
  touch = false;
  /** 0 in the saddle, 1 behind (eased) */
  private mix = 0;
  /** No gun up (main.ts): from the saddle you see your hands on the reins, your arms and the neck (world/riderEyes.ts) */
  reins = false;
  private own = 0; // how much the eyes are there, not at a gun's sights (eased)
  private head = new RiderEyes();
  private eyes = new THREE.PerspectiveCamera();
  /** The saddle from the horse's own place (m: ahead, up, to its left), as last drawn: it swings as the back goes up and down; and where the horse is this frame */
  private saddle = { ahead: 0, up: 1.45, side: 0 };
  private horse = { x: 0, y: 0, z: 0 };
  private riding = false;
  /** Where you stood as you got on, filmed from behind (main.ts); null out of your own eyes: in the saddle at once */
  from: Stood | null = null;
  /** Your figure there, in the middle of a step perhaps: the rider starts in its stance (world/standIn.ts) */
  stance: THREE.Object3D | null = null;
  private takes = new TakeOver();
  private ride: Mounting | null = null;
  private heading = 0;
  private dist = WALK.dist;
  private lift = WALK.lift;
  private jumpY = 0;
  private idle = 0;
  private keyV = false;
  private body: Body | null = null;
  private root = new THREE.Group();
  private p = new THREE.Vector3();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler(0, 0, 0, 'YXZ');

  /** `figure` builds your figure as the others see it; `holder` carries it (the scene). */
  constructor(private figure: () => Body, holder: THREE.Object3D, private world: World) {
    this.root.visible = false;
    holder.add(this.root);
    window.addEventListener('keydown', (e) => {
      if (e.code !== 'KeyV' || e.repeat || e.ctrlKey || e.altKey || e.metaKey || typing(e) || !this.riding) return;
      this.keyV = true;
    });
  }

  /** V was pressed on horseback since the last frame (the team game's call for help waits while you ride: ui/tactics.ts). */
  takeKey(): boolean {
    const k = this.keyV;
    this.keyV = false;
    return k;
  }

  /** The other view, remembered for this visit. */
  toggle(): void {
    this.mode = this.mode === 'third' ? 'first' : 'third';
    try {
      sessionStorage.setItem(KEY, this.mode);
    } catch {
      // a private window without storage: remembered until the page closes
    }
  }

  /** Filmed from outside now: your figure shows, the gun in your hands doesn't. */
  get outside(): boolean {
    return this.riding && this.mix > 0.45;
  }

  /** From the saddle, with your own arms and the reins in view. */
  get inside(): boolean {
    return this.riding && this.reins && this.own > 0.6 && this.mix < 0.06;
  }

  /** Riding: the camera at work (for the dev checks). */
  get active(): boolean {
    return this.riding;
  }

  /**
   * Each frame on horseback, after the saddle's view has set the camera (world/horses.ts saddleView): films you from
   * behind instead, or eases between the two. `look` is the saddle's look round (rad, from the horse's way), which it
   * shares, so a switch keeps where you look; `looked`: the mouse or the stick moved this frame.
   */
  follow(dt: number, camera: THREE.PerspectiveCamera, h: Ridden, look: { yaw: number; pitch: number }, aiming: boolean, looked: boolean): void {
    if (!this.riding) {
      this.riding = true;
      this.mix = this.from && this.mode === 'third' ? 1 : 0; // filmed from behind on foot already: it stays so
      this.own = this.reins ? 1 : 0;
      this.heading = h.yaw;
      this.jumpY = h.jump;
      this.idle = 0;
      this.dist = WALK.dist;
      this.lift = WALK.lift;
    }
    const want = this.mode === 'third' && !aiming ? 1 : 0;
    this.mix = clamp(this.mix + Math.sign(want - this.mix) * (dt / SWAP_S), 0, 1);
    const g = clamp(h.gallop, 0, 1);
    this.fovScale += (1 + WIDEN * g - this.fovScale) * (1 - Math.exp(-dt * 2));
    // Behind you again once you stop looking round on the move.
    this.idle = looked ? 0 : this.idle + dt;
    if (this.mode === 'third' && this.idle > 1.4 && Math.abs(h.speed) > 1) {
      const f = 1 - Math.exp(-dt * 1.2);
      look.yaw -= look.yaw * f;
      look.pitch -= look.pitch * f;
    }
    // The camera's own heading follows the horse's a moment late: a turn shows its side.
    this.heading += angle(h.yaw - this.heading) * (1 - Math.exp(-Math.min(dt, 0.1) * 3.2));
    const k = 1 - Math.exp(-dt * 2.5);
    const far = this.touch ? 0.94 : 1;
    this.dist += (lerp(WALK.dist, GALLOP.dist, g) * far - this.dist) * k;
    this.lift += (lerp(WALK.lift, GALLOP.lift, g) - this.lift) * k;
    this.jumpY += (h.jump - this.jumpY) * (1 - Math.exp(-dt * 6));
    const b = ease(this.mix);
    this.shotNear = 0;
    Object.assign(this.horse, { x: h.x, y: h.y + h.jump, z: h.z });
    const free = this.reins && !aiming, was = ease(this.own);
    if (this.mix >= 1) this.own = free ? 1 : 0;
    else if (!free || this.mode === 'first') {
      // The gun comes up, or goes down again: the eyes move, where you look stays.
      this.own = clamp(this.own + (free ? dt : -dt) / SWAP_S, 0, 1);
      look.pitch += (ease(this.own) - was) * SPOTS.horse.down;
    }
    if (this.own > 0 && b < 1) {
      const { ahead, up, side } = this.saddle, s = Math.sin(h.yaw), c = Math.cos(h.yaw);
      this.head.place(this.eyes, dt, { x: h.x + s * ahead + c * side, y: h.y + h.jump + up + HIPS_UP, z: h.z + c * ahead - s * side, yaw: h.yaw + Math.PI, pitch: -h.rock, roll: h.lean }, { yaw: look.yaw, tilt: look.pitch }, SPOTS.horse, sway.by <= 0);
      const o = ease(this.own);
      camera.position.lerp(this.eyes.position, o);
      camera.quaternion.slerp(this.eyes.quaternion, o);
    } else this.head.rest();
    if (b <= 0) return;
    const yaw = this.heading + Math.PI + look.yaw;
    const pitch = clamp(look.pitch - TILT, -1.0, 0.9);
    const cp = Math.cos(pitch);
    const dx = -Math.sin(yaw) * cp, dy = Math.sin(pitch), dz = -Math.cos(yaw) * cp;
    const target = { x: h.x, y: h.y + AIM_H + this.jumpY * 0.6, z: h.z };
    const wanted = { x: target.x - dx * this.dist, y: target.y - dy * this.dist + this.lift, z: target.z - dz * this.dist };
    // A wall or a hedge between you and the camera: it comes closer.
    const c = Math.max(0.15, this.world.clearance(target, wanted) - 0.3 / this.dist);
    this.p.set(target.x + (wanted.x - target.x) * c, target.y + (wanted.y - target.y) * c, target.z + (wanted.z - target.z) * c);
    this.p.y = Math.max(this.p.y, this.world.groundAt(this.p.x, this.p.z, this.p.y + 2, 0).y + CLEAR);
    // Under a roof or a ceiling (a carport, a room someone rode into): below it, not in the floor above.
    const roof = this.world.ceilingAbove(this.p.x, this.p.z, 0.2, h.y + 1.2, this.p.y + 0.3);
    if (roof !== null) this.p.y = Math.min(this.p.y, roof - 0.25);
    this.q.setFromEuler(this.e.set(pitch, yaw, 0));
    camera.position.lerp(this.p, b);
    camera.quaternion.slerp(this.q, b);
    // Where you sit along the view from here: a shot starts there.
    const fx = -Math.sin(yaw) * cp, fz = -Math.cos(yaw) * cp;
    this.shotNear = Math.max(0, (target.x - camera.position.x) * fx + (target.y - camera.position.y) * dy + (target.z - camera.position.z) * fz);
  }

  /**
   * After the horses are drawn this frame: your figure in the saddle, as the others see you (net/avatars.ts), or, off
   * the horse (`seat` null), the camera's state let go, and the figure once it stands where you do (`stood`; null: at once).
   */
  pose(dt: number, seat: OwnSeat | null, p: { yaw: number; pitch: number; armed: boolean; aim: boolean; weapon: WeaponId; eye: THREE.Vector3 }, stood: Stood | null = null): void {
    if (!seat) {
      const m = stood && this.leaving ? this.ride!.off(dt, stood) : null;
      this.letGo();
      if (m) this.draw(dt, m, p);
      else this.release();
      if (this.ride?.ends) this.root.visible = false; // your figure on foot has taken over (main.ts)
      return;
    }
    if (!this.body) {
      this.build();
      if (this.from && this.stance) this.takes.from(this.stance);
    }
    this.stance = null;
    this.ride ??= new Mounting(seat, this.from ?? { x: seat.x, y: seat.y, z: seat.z, yaw: p.yaw }, !this.from);
    const m = this.ride.on(dt, seat);
    const dx = seat.x - this.horse.x, dz = seat.z - this.horse.z, s = Math.sin(seat.yaw), c = Math.cos(seat.yaw);
    Object.assign(this.saddle, { ahead: dx * s + dz * c, up: seat.y - this.horse.y, side: dx * c - dz * s });
    this.root.visible = this.outside || (this.inside && m.w >= 1);
    if (this.root.visible) this.draw(dt, m, p);
  }

  /** Your figure on its way off the horse, or as it still sits there in the frame you got off. */
  get leaving(): boolean {
    return this.root.visible && !!this.body && !!this.ride && this.ride.slow && !this.ride.ends;
  }

  /** Your figure on the horse. */
  get rider(): THREE.Object3D | null {
    return this.body?.root ?? null;
  }

  private draw(dt: number, m: Mounted, p: { yaw: number; pitch: number; armed: boolean; aim: boolean; weapon: WeaponId; eye: THREE.Vector3 }): void {
    const { seat } = m;
    const inside = this.inside, yaw = inside ? seat.yaw + Math.PI : p.yaw; // from its own eyes your body goes with the horse, not with your look
    this.root.position.copy(m.at);
    this.root.rotation.set(0, yaw, 0, 'YXZ');
    this.body!.animate(dt, {
      speed: Math.abs(seat.horse.speed), forward: 0, side: 0, armed: p.armed && !inside, aim: p.aim, alive: true, crouch: false, flying: false,
      pitch: inside ? 0 : p.pitch, weapon: p.weapon, yaw, air: 0, vy: 0, seat: seat.yaw + Math.PI, far: p.eye.distanceTo(this.root.position),
      horse: inside ? { ...seat.horse, own: { lean: this.head.leans(0.05 + 0.25 * seat.horse.gallop, SPOTS.horse), ahead: SPOTS.horse.seat[0] * (1 - this.head.bow) - 0.3 * (seat.horse.nod ?? 0), up: SPOTS.horse.seat[1] * (1 - this.head.bow), apart: APART, ...this.head.arms(SPOTS.horse) } } : seat.horse, ride: m.w,
      headless: inside, arms: inside ? this.head.arms(SPOTS.horse) : null,
    });
    this.takes.blend(dt, this.body!.root);
  }

  /** The gun in your figure's hands while filmed from outside (world/effects.ts casing), else null. */
  gun(): THREE.Object3D | null {
    return this.outside ? (this.body?.gun?.() ?? null) : null;
  }

  /** Your figure's muzzle flash, when filmed from outside: where the muzzle is (for the smoke), else null. */
  flash(): THREE.Vector3 | null {
    return this.outside && this.body ? this.body.flash() : null;
  }

  private build(): void {
    const body = this.figure();
    // Never in the way of a shot or a look-up: no hit boxes (you are never hit by your own shots).
    for (const hit of body.hits) hit.removeFromParent();
    body.hits.length = 0;
    body.root.traverse((o) => (o.userData.ignoreRay = true));
    this.root.add(body.root);
    this.body = body;
  }

  private letGo(): void {
    this.riding = false;
    this.mix = this.own = 0;
    this.head.rest();
    this.fovScale = 1;
    this.shotNear = 0;
    this.keyV = false;
    this.from = null;
  }

  private release(): void {
    this.ride = null;
    this.root.visible = false;
    if (!this.body) return;
    this.body.root.removeFromParent();
    this.body.dispose?.();
    if (!this.body.shared) this.body.root.traverse((o) => o instanceof THREE.Mesh && o.geometry.dispose());
    this.body = null;
  }
}
