import * as THREE from 'three';
import { DOWN, downPitch, freeSide, ownShare } from '../downView';
import { stopsIn } from '../footMove';
import { typing } from '../keys';
import { backOff, facing, frameFor, Onto, turnOf, viewKey, type Frame, type Spin } from '../footView';
import type { Blow } from '../net/limp';
import { bodiesIn, type Body } from '../net/swat';
import type { WeaponId } from '../weapon';
import type { Point, World } from './collision';
import type { LadderHold } from './playground';
import { TakeOver } from './standIn';
import { Shoulder } from './shoulder';
import type { AtPlay, Holding, OnBench, OnSwing } from '../toys/held';
import type { Film } from '../toys/play';
import { RopeTip, turnOver } from '../toys/turnOver';
import { throwingHand } from './inHand';
import { rollOver, turned } from '../net/landRoll';

/**
 * On foot filmed from behind (Yoshi, 16 Dec 2026: "implement a good looking third-person view with great controls"), as
 * the open-world and over-the-shoulder games do it. V (the controller's R3, the View button on a phone) switches
 * between your own eyes and behind you, kept with the settings. The mouse only turns the camera, round you; the keys
 * move your figure, which turns the way it walks, with or without a gun (Yoshi: "more like GTA, so the mouse is not
 * turning the person, but only changing the view"). Aiming, a shot from the hip (for a moment) and flying turn it to where
 * you look; aiming brings the camera close over a shoulder, and the same key then changes shoulder. Through a scope you
 * look from your eyes.
 *
 * Controls: the camera turns exactly with the mouse or the stick (nothing is eased there, so aim is as sharp as from your
 * eyes); only its distance, its side and your figure's turn are eased. A wall brings it in at once and lets it out
 * gently; squeezed right up to you it goes into your eyes. A shot starts where you stand, along the crosshair's line
 * (weapon.ts shotNear), so nothing between the camera and you is hit.
 *
 * Your figure is the one the others see (net/avatars.ts). Cheap: one skinned figure, and a few look-ups along a line a frame.
 */

/** Seconds between the two views, and from another camera (a car's, a horse's) to this one. */
const SWAP_S = 0.32;
const HAND_S = 0.45;
/** The camera keeps this far from walls, and this far over the ground (m). */
const SKIN = 0.14;
const CLEAR = 0.22;
/** And, from your head's height up, this far over the top of a hedge or wall: nearer, its twigs fill the bottom of the picture (m). */
const OVER = 0.4;
/**
 * In a jump the camera rises this part of the way only (of the height over where you left the ground), so your figure
 * is seen leave the ground: followed all the way, only the world moved and the jump read as floating (Yoshi: "the
 * jumping looks like flying"). Down past where you left it, it follows all the way (off a wall you stay in view).
 */
const HOP_FOLLOW = 0.3;
/** Looked at behind the camera for room to fall back (m). */
const ROOM = 0.42;
/** Nearer to your eyes than this it goes into them; out again from the second (m). */
const TIGHT = [0.55, 0.8];
/** The camera sees you down to here: over your feet, and at least this far under your head when you crouch (m). */
const CHEST = [1.35, 0.35];

/**
 * Under a ceiling (Yoshi, 23 Dec 2026: "when entering the cafe or another house in third person, the camera is a lot in
 * the roof"): the way back from your head rises as you look down, so the ceiling stopped it right over you, or it gave up
 * and went into your eyes. Indoors it films from closer by (`dist` m) and hardly over your head (`lift`), and never
 * higher than `top` m over the floor or `gap` m under the ceiling: it slides along under there instead of stopping, the
 * look itself unchanged. With little room behind you it comes over your shoulder (`side` m, from `squeeze` m on) and may
 * come closer before it goes into your eyes (`tight`, as TIGHT). `reach`: a ceiling this high over your feet still counts (m).
 */
const INDOORS = { dist: 2.2, lift: 0.1, top: 2, gap: 0.42, side: 0.34, squeeze: [0.55, 1.5], tight: [0.4, 0.52], reach: 4.2, ease: 6 };

const ease = (u: number) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const soft = (dt: number, k: number) => 1 - Math.exp(-dt * k);

export interface OnFoot {
  x: number;
  z: number;
  feet: number;
  /** The height of your eyes, eased over steps and crouching (player.ts) */
  eyeY: number;
  yaw: number;
  pitch: number;
  crouching: boolean;
  flying: boolean;
  /** Feet over the ground (m) */
  air: number;
  alive: boolean;
  armed: boolean;
  aiming: boolean;
  /** Shot in the last moment (main.ts): the figure turns to where you look, as aiming */
  firing: boolean;
  /** The gun in your hands has a scope: aiming looks through it, from your eyes */
  scope: boolean;
  weapon: WeaponId;
  touch: boolean;
  /** Pulling yourself up onto a ledge (Player.ledgeHold): both hands on its edge, the gun put away meanwhile */
  ledge?: { x: number; y: number; z: number; dx: number; dz: number; w: number } | null;
  /** Out of your depth in a pond or ditch (Player.water): the figure swims */
  swimming?: boolean;
  /** In a drop (Player.chute): the keys steer it, so the figure keeps to where you look */
  dropping?: boolean;
  /** Wading: how deep the water you stand in is (m; 0 on dry land) */
  wade?: number;
  /** Someone close by, their eyes (net/swat.ts NOTICE): the figure looks at them now and then */
  notice?: THREE.Vector3 | null;
  /** A reload under way: how far it has got (0 to 1), or null (net/swat.ts RELOAD) */
  reload?: number | null;
  /** On the play tower's ladder (PlayTower.onLadder): the figure faces it and climbs */
  ladder?: LadderHold | null;
  /** Going down the play tower's slide (PlayTower.onSlide): the figure faces down it and sits */
  slide?: { slope: number; yaw: number; swing?: OnSwing; bench?: OnBench } | null;
  /** Turning over in the air above a trampoline (toys/toys.ts): how far (rad, + forward) */
  flip?: number;
  /** In a landing roll (Player.rolling): how far through it, and the way it goes: the figure goes over (net/landRoll.ts) */
  roll?: { k: number; yaw: number } | null;
  /** The speed the keys or the stick ask for (m/s, the world: player.ts) */
  wants?: { x: number; z: number };
  /** Going down in the knees for a jump (player.ts COIL) */
  coils?: boolean;
  /** Your speed has the weight of a body seen from behind (footMove.ts OWN) */
  heavy?: boolean;
  /** At a game with a place of its own (toys/play.ts), on a rope: the figure faces its way, its hands at it */
  play?: AtPlay | null;
  /** What you carry from the Christmas market (toys/treats.ts) */
  hold?: Holding | null;
  /** On a ladder or a rope (roofs/ways.ts): from your own eyes you see your arms and legs at it too */
  bodied?: boolean;
}

export class FootCam {
  /** Filmed from behind (the setting, settings.ts thirdPerson): main.ts sets it and is told when the key changes it */
  third = false;
  onThird: (third: boolean) => void = () => {};
  /** Metres from the camera to you along the view: a shot starts there (weapon.ts shotNear) */
  shotNear = 0;
  /** The way the keys or the stick ask you to go (a yaw), or null for none: your figure turns there at once (main.ts) */
  wish: number | null = null;
  /** Over your right shoulder (1) or your left (-1) */
  side: 1 | -1 = 1;
  /** A game's own camera (toys/play.ts, main.ts): it films you from there, whichever way you play */
  film: Film | null = null;
  private active = false;
  /** 0 in your eyes, 1 behind you */
  private mix = 0;
  private open = true;
  private f: Frame = { dist: 3, side: 0.3, lift: 0.1 };
  /** How far under a ceiling you are (0 to 1, eased), and how high the camera may go there (over your feet, m) */
  private under = 0;
  private top: number = INDOORS.top;
  /** The share of the way back the walls leave, eased outwards only */
  private room = 1;
  /** How much it films over your shoulder for want of room (0 to 1, eased) */
  private squeeze = 0;
  /** Your eyes' height where you left the ground, and how far the camera stays under them in a jump (HOP_FOLLOW) */
  private rest = NaN;
  private hop = 0;
  /** Beaten (downView.ts): how far it is over to filming you lying there, which side it films from and goes to, how far towards the body it looks, when it looks for room again (s) */
  private fallen = 0;
  private round = 0;
  private roundTo = 0;
  private lying = { x: 0, y: 0, z: 0, share: 1 };
  private lookIn = 0;
  private shoulder = 1;
  /** Aiming, the free shoulder when a wall is at yours (world/shoulder.ts) */
  private over = new Shoulder();
  private key = false;
  // Your figure: which way it faces, its speed from where it was, its height eased over steps.
  private face = 0;
  private spin: Spin = { v: 0, to: NaN };
  /** The ground under each of your figure's feet (net/swat.ts FOOTING) */
  private hands: [THREE.Vector3, THREE.Vector3] = [new THREE.Vector3(), new THREE.Vector3()];
  /** Both hands on a ledge's edge, a shoulder's width apart across the way onto it. */
  private hold(l: NonNullable<OnFoot['ledge']>): { hands: [THREE.Vector3, THREE.Vector3]; w: number } {
    // Across the way onto it: (dz, -dx) is to the left of (dx, dz), the left hand.
    this.hands[0].set(l.x + l.dz * 0.22, l.y + 0.03, l.z - l.dx * 0.22);
    this.hands[1].set(l.x - l.dz * 0.22, l.y + 0.03, l.z + l.dx * 0.22);
    return { hands: this.hands, w: l.w };
  }
  readonly footing = (x: number, z: number, y: number) => this.soft?.(x, z, y) ?? this.world.groundAt(x, z, y + 0.3, 0.6).y;
  /** A trampoline's mat under those feet, as deep as they are in it (toys/toys.ts); null: the ground as ever. */
  soft: ((x: number, z: number, y: number) => number | null) | null = null;
  /** The figure faces its own way now (not where you look): the others are told it (main.ts, the state's `fy`) */
  private own = false;
  /** The way your figure faces while it walks its own way (filmed from behind, not aiming): null when it faces where you look. */
  get facing(): number | null {
    return this.own ? this.face : null;
  }
  /** A mirror near you shows you (world/roomMirror.ts): your figure moves on while you look out of your own eyes, to be seen in there alone */
  mirrored = false;
  /** Another figure of you gets off a bike, out of a car or lands a parachute: yours waits unseen where you stand, its feet and hands already as they will be */
  waits = false;
  /** That other figure, as long as it is drawn (main.ts): yours takes over in its stance (world/standIn.ts) */
  standIn: THREE.Object3D | null = null;
  private takes = new TakeOver();
  private onto = new Onto();
  /** Tipped with a swing's ropes, and upright again off it. */
  private ropes = new RopeTip();
  private posed = false;
  /** Where its feet and hands are as last posed; undefined while it isn't. */
  get limbs(): ReturnType<NonNullable<Body['limbs']>> | undefined {
    return this.posed ? this.body?.limbs?.() : undefined;
  }
  /** Your figure as last posed (a horse's rider takes over from it: world/horseCam.ts); null while it isn't. */
  get stance(): THREE.Object3D | null {
    return this.posed ? this.body?.root ?? null : null;
  }
  /** How much of your figure is drawn (a thin screen with the camera right by it) */
  private share = 1;
  private at = { x: NaN, y: 0, z: 0 };
  /** Where your figure will come to stand (Pose.rest), and how fast it went a frame ago */
  private stand = { x: 0, z: 0 };
  /** That, while you do: for the figure of you that lands under your parachute too (main.ts). Null: you go on. */
  rests: { x: number; z: number } | null = null;
  private went = 0;
  private v = { x: 0, y: 0, z: 0 };
  private body: Body | null = null;
  private pelvis: THREE.Object3D | null = null;
  private look = '';
  readonly root = new THREE.Group();
  // Where the camera was last drawn, for coming from another one.
  private last = { p: new THREE.Vector3(NaN, 0, 0), q: new THREE.Quaternion() };
  private hand = 0;
  private from = { p: new THREE.Vector3(), q: new THREE.Quaternion() };
  private readonly eyes = new THREE.PerspectiveCamera();
  private readonly eye = new THREE.Vector3();
  private readonly p = new THREE.Vector3();
  private readonly q = new THREE.Quaternion();
  private readonly e = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly d = new THREE.Vector3();

  /** `figure` builds your figure as the others see it, `looks` names its look (made again when that changes); `holder` carries it. */
  constructor(private figure: () => Body, private looks: () => string, holder: THREE.Object3D, private world: World) {
    this.root.visible = false;
    holder.add(this.root);
    window.addEventListener('keydown', (e) => {
      if (e.repeat || e.ctrlKey || e.altKey || e.metaKey || typing(e) || !this.active) return;
      if (e.code === 'KeyV') this.key = true;
    });
  }

  /** The view key was pressed since the last frame (on foot). */
  takeKey(): boolean {
    const k = this.key;
    this.key = false;
    return k;
  }

  /** The view key: behind you or your eyes; aiming from behind, the other shoulder than it films over now. */
  press(aiming: boolean): void {
    const was = this.third;
    const swap = aiming && this.outside;
    ({ third: this.third, side: this.side } = viewKey(this.third, swap, swap && this.over.other ? (-this.side as 1 | -1) : this.side));
    if (swap) this.over.picked();
    if (this.third !== was) this.onThird(this.third);
  }

  /** Filmed from outside now: your figure shows, the gun in your hands doesn't. */
  get outside(): boolean {
    return this.active && (this.mix > 0.45 || (this.film?.w ?? 0) > 0.45);
  }

  /** Playing from behind, with the room for it: your figure's weight shows in how it goes (player.ts filmed). With a wall at your back it is in your eyes. */
  get films(): boolean {
    return this.third && this.outside;
  }

  /** How far behind you it films: 0 in your eyes, 1 all the way (camWeight.ts, with the two below). */
  get behind(): number {
    return this.active ? ease(this.mix) : 0;
  }

  /** How high your figure's hips are over its feet as last drawn (m): its bounce. Null: it isn't drawn. */
  get hips(): number | null {
    return this.root.visible && this.pelvis ? this.pelvis.getWorldPosition(this.d).y - this.root.position.y : null;
  }

  /** Free room right behind the camera (m): none with its back to a wall. */
  free = 0;

  /** Where your eyes are (the camera is elsewhere). */
  get eyePoint(): THREE.Vector3 {
    return this.eye;
  }

  /**
   * What you look at from your own eyes: at the point under the crosshair `reach` m ahead of you. For doors and things
   * within arm's length; the camera itself while it is in your eyes.
   */
  sight(camera: THREE.PerspectiveCamera, reach = 2): THREE.PerspectiveCamera {
    if (!this.outside) return camera;
    camera.getWorldDirection(this.d);
    this.p.copy(camera.position).addScaledVector(this.d, this.shotNear + reach);
    this.eyes.position.copy(this.eye);
    this.eyes.up.set(0, 1, 0);
    this.eyes.lookAt(this.p);
    this.eyes.updateMatrixWorld();
    return this.eyes;
  }

  /** Each frame on foot, after the player has set the camera in their eyes (player.ts): films you from behind instead, or eases between. */
  follow(dt: number, camera: THREE.PerspectiveCamera, s: OnFoot): void {
    if (!this.active) {
      this.active = true;
      this.key = false;
      this.mix = this.third ? 1 : 0;
      this.room = 1;
      this.open = true;
      this.face = s.yaw;
      this.spin = { v: 0, to: NaN };
      this.at.x = NaN;
      Object.assign(this.f, frameFor({ ...s, speed: 0 }));
      // From a car's or a horse's camera close by: eased over, no cut.
      if (this.third && this.last.p.distanceTo(camera.position) < 14) this.glide();
    }
    this.eye.copy(camera.position);
    const speed = Math.hypot(this.v.x, this.v.z);
    const want = frameFor({ ...s, speed });
    const down = !s.alive && this.third;
    if (down) Object.assign(want, { dist: DOWN.dist, side: 0 });
    if (Math.hypot(s.x - this.at.x, s.z - this.at.z) > 3) {
      // Somewhere else at once (a respawn, a trip): it is there behind you, nothing left to ease.
      this.upright();
      this.room = 1;
      Object.assign(this.f, want);
    }
    this.fallen += ((down ? 1 : 0) - this.fallen) * soft(dt, DOWN.ease);
    if (down) this.toLying(dt, s);
    else if (this.fallen < 0.002) this.upright();
    const w = this.fallen;
    const k = soft(dt, s.aiming ? 14 : 7);
    const roof = s.alive && !s.flying ? this.world.ceilingAbove(s.x, s.z, 0.1, s.feet + 1.2, s.feet + INDOORS.reach) : null;
    this.under += ((roof === null ? 0 : 1) - this.under) * soft(dt, INDOORS.ease);
    if (roof !== null) this.top += (Math.min(INDOORS.top, roof - s.feet - INDOORS.gap) - this.top) * soft(dt, 10);
    const inside = s.aiming ? 0 : this.under;
    this.f.dist += (want.dist + (Math.min(want.dist, INDOORS.dist) - want.dist) * inside - this.f.dist) * k;
    this.f.side += (want.side - this.f.side) * k;
    this.f.lift += (want.lift + (INDOORS.lift - want.lift) * inside - this.f.lift) * k;

    // A jump: the camera stays behind a little (HOP_FOLLOW), and catches up gently once you land.
    const grounded = s.air < 0.03 || s.flying || !s.alive;
    if (grounded || !Number.isFinite(this.rest)) this.rest = s.eyeY;
    const hop = grounded ? 0 : (1 - HOP_FOLLOW) * clamp(s.eyeY - this.rest, 0, 1.5);
    this.hop += (hop - this.hop) * (grounded ? soft(dt, 8) : 1);
    // Down, you see yourself lying there: filmed over your figure, not from the eyes that sink with you.
    const to = this.lying;
    const pivotY = s.eyeY + this.f.lift - this.hop;
    const pitch = s.pitch + (downPitch(s.pitch) - s.pitch) * w;
    const yaw = s.yaw + this.round * w;
    const cp = Math.cos(pitch);
    const dx = -Math.sin(yaw) * cp, dy = Math.sin(pitch), dz = -Math.cos(yaw) * cp;
    const rx = Math.cos(yaw), rz = -Math.sin(yaw);
    const stood = Math.max(s.feet + 0.5, pivotY);
    const head = { x: s.x + to.x * w, y: stood + (s.feet + to.y + DOWN.over - stood) * w, z: s.z + to.z * w };
    // Little room behind you indoors: over the shoulder.
    const tight = inside * (1 - ease((this.room * this.f.dist - INDOORS.squeeze[0]) / (INDOORS.squeeze[1] - INDOORS.squeeze[0])));
    this.squeeze += (tight - this.squeeze) * soft(dt, 8);
    // Under the ceiling it goes no higher (eased with the way in and out).
    const most = this.under < 0.02 ? Infinity : Math.max(head.y, s.feet + this.top) + 6 * (1 - this.under) ** 2;
    const spot = (v: number, side: number, dist = this.f.dist) => ({ x: head.x + rx * side - dx * v * dist, y: Math.min(most, head.y - dy * v * dist), z: head.z + rz * side - dz * v * dist });
    // Your chest in view too, not only your head: with your back to a hedge the way back from your head went just over it,
    // and the picture was the hedge's far side with your helmet above it (the start on the main house's side path).
    const chest = s.alive ? { x: s.x, y: Math.min(s.feet + CHEST[0], head.y - CHEST[1]), z: s.z } : null;
    // Filmed `off` m to the side and `dist` m back: the share of each the walls leave.
    const roomFor = (off: number, dist = this.f.dist) => {
      // Beside your head first: a wall at your shoulder brings it back over you.
      const clear = backOff((v) => {
        const p = spot(0, off * v);
        return !this.shut(head, p, 0.07) && !this.world.touching(p.x, p.z, p.y - 0.1, p.y + 0.1, 0.1);
      }, 4);
      const base = spot(0, off * clear);
      const back = backOff((v) => {
        const p = spot(v, off * clear, dist);
        if (p.y < this.world.groundAt(p.x, p.z, p.y + 0.6, 0).y + CLEAR) return false;
        if (chest && this.shut(chest, p)) return false;
        return !this.shut(base, p) && !this.world.touching(p.x, p.z, p.y - (p.y > head.y - 0.1 ? OVER + (SKIN - OVER) * this.under : SKIN), p.y + SKIN, SKIN);
      });
      return { clear, back };
    };
    // Aiming with a wall at your shoulder: over the free one (world/shoulder.ts).
    const other = this.over.pick(dt, s.aiming && s.alive && this.third && !s.scope, this.f.side > 0.05, (o) => {
      const r = roomFor(want.side * (o ? -this.side : this.side), want.dist);
      return r.clear * r.back;
    });
    this.shoulder += ((other ? -this.side : this.side) - this.shoulder) * soft(dt, 9);
    const off = (this.f.side + INDOORS.side * this.squeeze) * this.shoulder;
    const { clear, back: room } = roomFor(off);
    const side = off * clear;
    // Down, a post between would throw it about: it glides in. Else in at once, out gently.
    if (down && this.room - room > 0.12) this.glide();
    this.room = room < this.room ? room : this.room + (room - this.room) * soft(dt, 5);
    const b = spot(this.room, side);
    const near = Math.hypot(b.x - head.x, b.y - head.y, b.z - head.z);
    const least = down ? [0.35, 0.45] : this.under > 0.5 ? INDOORS.tight : TIGHT;
    this.open = near > (this.open ? least[0] : least[1]);
    const out = this.third && this.open && !(s.aiming && s.scope && s.alive) ? 1 : 0;
    this.mix = clamp(this.mix + Math.sign(out - this.mix) * (dt / SWAP_S), 0, 1);
    const m = ease(this.mix);
    // Room for it to fall back into as you set off (camWeight.ts).
    const past = { x: b.x - dx * ROOM, y: b.y - dy * ROOM, z: b.z - dz * ROOM };
    this.free = this.room < 0.995 || this.shut(b, past) ? 0 : ROOM - 0.1;
    this.shotNear = 0;
    if (m <= 0) {
      this.hand = 0;
      return this.filmed(camera);
    }
    this.p.set(b.x, b.y, b.z);
    this.q.setFromEuler(this.e.set(pitch, yaw, 0));
    camera.position.lerp(this.p, m);
    camera.quaternion.slerp(this.q, m);
    if (this.hand > 0) {
      this.hand = Math.max(0, this.hand - dt);
      const h = ease(1 - this.hand / HAND_S);
      this.p.copy(camera.position);
      camera.position.copy(this.from.p).lerp(this.p, h);
      this.q.copy(camera.quaternion);
      camera.quaternion.copy(this.from.q).slerp(this.q, h);
    }
    this.shotNear = Math.max(0, (s.x - camera.position.x) * dx + (this.eye.y - camera.position.y) * dy + (s.z - camera.position.z) * dz);
    this.filmed(camera);
  }

  /** Whether something stands between a and b, a shut door's leaf or a window's glass too: behind it the camera would film an empty room. */
  private shut(a: Point, b: Point, step = 0.08): boolean {
    return this.world.blocked(a, b, step) || this.world.crossed(a, b);
  }

  /** Over from where it was last drawn to where it is now, in HAND_S. */
  private glide(): void {
    this.hand = HAND_S;
    this.from.p.copy(this.last.p);
    this.from.q.copy(this.last.q);
  }

  private upright(): void {
    this.fallen = this.round = this.roundTo = this.lookIn = 0;
    Object.assign(this.lying, { x: 0, y: 0, z: 0, share: 1 });
  }

  /** Beaten: what it looks at (the body, once it has fallen away from where you stood), and from which side it has room to. */
  private toLying(dt: number, s: OnFoot): void {
    const to = this.lying;
    const b = this.body?.lies;
    const [x, y, z] = b ? [b.x - s.x, b.y - s.feet, b.z - s.z] : [0, 0, 0];
    if ((this.lookIn -= dt) <= 0) {
      this.lookIn = DOWN.every;
      // A body against a wall: from a little nearer to where you stood, which is free.
      const free = (k: number) => !this.world.touching(s.x + x * k, s.z + z * k, s.feet + y * k + DOWN.over - 0.1, s.feet + y * k + DOWN.over + 0.1, 0.16);
      to.share = [1, 0.75, 0.5, 0.25].find(free) ?? 0;
      const from = { x: s.x + x * to.share, y: s.feet + y * to.share + DOWN.over, z: s.z + z * to.share };
      const pitch = downPitch(s.pitch);
      const back = (side: number, v: number) => {
        const m = v * DOWN.dist * Math.cos(pitch);
        return { x: from.x + Math.sin(s.yaw + side) * m, y: from.y - Math.sin(pitch) * v * DOWN.dist, z: from.z + Math.cos(s.yaw + side) * m };
      };
      const room = (side: number) => {
        const far = backOff((v) => {
          const p = back(side, v);
          return !this.shut(from, p) && !this.world.touching(p.x, p.z, p.y - SKIN, p.y + SKIN, SKIN);
        });
        return far * DOWN.dist * (this.world.narrowBeside(from, back(side, far), DOWN.beside) ? DOWN.cut : 1);
      };
      this.roundTo = freeSide(this.roundTo, room);
      // Squeezed where it is (a wall at your back): straight over there from where it was, not along the wall.
      if (this.roundTo !== this.round && room(this.round) < DOWN.squeezed) {
        this.round = this.roundTo;
        this.fallen = this.mix = this.room = 1;
        Object.assign(to, { x: x * to.share, y: y * to.share, z: z * to.share });
        this.glide();
      }
    }
    const k = soft(dt, 6);
    to.x += (x * to.share - to.x) * k;
    to.y += (y * to.share - to.y) * k;
    to.z += (z * to.share - to.z) * k;
    this.round += turnOf(this.roundTo - this.round) * soft(dt, DOWN.round);
  }

  /** Over to a game's own camera, as far as it has you. */
  private filmed(camera: THREE.PerspectiveCamera): void {
    const f = this.film;
    if (!f || f.w <= 0 || f.stays) return;
    camera.position.lerp(f.p, ease(f.w));
    camera.quaternion.slerp(f.q, ease(f.w));
  }

  /** How wide that camera sees, once the weapon has set the view's own (main.ts). */
  lens(camera: THREE.PerspectiveCamera): void {
    const f = this.film;
    if (!f || f.w <= 0 || f.stays) return;
    camera.fov += (f.fov - camera.fov) * ease(f.w);
    camera.updateProjectionMatrix();
  }

  /**
   * Every frame, after the camera is where it will be drawn from: your figure where you stand (`s`), or away with it
   * (`s` null: not on foot). `elsewhere`: the drop's camera films you, with a figure of its own.
   */
  pose(dt: number, camera: THREE.PerspectiveCamera, s: OnFoot | null, elsewhere = false): void {
    this.last.p.copy(camera.position);
    this.last.q.copy(camera.quaternion);
    if (!s) return this.release();
    // Its speed from where it was (a teleport isn't a run), as the others' figures take it.
    const jumped = Number.isNaN(this.at.x) || Math.hypot(s.x - this.at.x, s.z - this.at.z) > 3;
    const k = soft(dt, 12);
    const per = jumped || dt <= 0 ? 0 : 1 / dt;
    this.v.x += ((s.x - this.at.x || 0) * per - this.v.x) * k;
    this.v.z += ((s.z - this.at.z || 0) * per - this.v.z) * k;
    this.v.y += (clamp((s.feet - this.at.y) * per, -20, 20) - this.v.y) * Math.min(1, k * 2);
    // No key held and slowing down as feet do (not while a parachute's glide runs out): it comes to stand that much further on.
    const went = Math.hypot(s.x - this.at.x || 0, s.z - this.at.z || 0) * per;
    const rests = this.wish === null && !jumped && s.air <= 0 && !s.flying && !s.swimming && !s.ledge && !s.ladder && !s.slide && (went < 0.15 || went < this.went - 4 * dt);
    if (rests) {
      const on = went > 0.01 ? (stopsIn(went, s.heavy) * per) / went : 0;
      this.stand.x = s.x + (s.x - this.at.x) * on;
      this.stand.z = s.z + (s.z - this.at.z) * on;
    }
    this.rests = rests ? this.stand : null;
    this.went = went;
    this.at.x = s.x;
    this.at.y = s.feet;
    this.at.z = s.z;
    this.own = false;
    const own1 = !!s.bodied && s.alive && !elsewhere && !this.outside; // from your own eyes, your own arms and legs
    const filmed = this.third || this.outside || own1;
    const seen = this.posed;
    const shown = this.root.visible;
    const other = this.standIn;
    if (!elsewhere) this.standIn = null;
    this.posed = false;
    if (!filmed) {
      this.root.visible = false;
      this.face = s.yaw;
      this.spin = { v: 0, to: NaN };
      if (!this.mirrored) return;
    }
    const eyes = !!s.hold && !this.third; // carrying something, seen out of your own eyes: the figure goes with them
    const withView = !filmed || s.aiming || s.firing || s.flying || s.dropping || eyes;
    this.own = !withView && s.alive;
    const was = jumped ? NaN : this.face;
    const turns = withView || jumped || dt <= 0 || !seen ? null : this.body?.turns ?? null;
    if (s.alive && turns !== null) {
      // Turning round as a person does, it faces as they did, and goes on from there (net/moves.ts).
      Object.assign(this.spin, { v: turnOf(turns - this.face) / dt, to: this.wish ?? this.spin.to, since: 0 });
      this.face = turns;
    } else if (s.alive) this.face = jumped ? s.yaw : facing(this.face, s.yaw, this.v.x, this.v.z, withView, dt, this.spin, s.swimming || s.ledge ? null : this.wish);
    const own = s.ladder ?? s.slide ?? s.play;
    // On the ladder facing it, on the slide down it.
    if (s.alive && own) this.face = this.onto.turn(own.yaw, true, was, dt);
    else {
      if (eyes) this.face = s.yaw;
      this.onto.turn(this.face, false, NaN, dt); // off it, its own turn goes on from there
    }
    if (jumped || own) this.spin = { v: 0, to: NaN };
    const look = `${this.looks()}|${bodiesIn()}`;
    if (!this.body || look !== this.look) this.build(look);
    this.root.visible = (this.outside || own1) && !elsewhere && s.play?.hidden !== true; // (at the pool table it is out of the picture while you aim)
    this.posed = this.root.visible || (elsewhere ? this.waits : this.mirrored);
    if (!this.posed) return;
    // Back in the picture: out of a car the feet still held on where you got in, both legs stretched 70 cm behind for half a
    // second (measured 25 Dec 2026). They let go by themselves only from 1,5 m on.
    if (!seen) this.body!.afresh?.();
    if (other && this.root.visible && !shown) this.takes.from(other);
    // Over a kerb or a stair its feet go up with your eyes, not in one frame; in a jump and as it comes down exactly (eased
    // under 10 cm it lagged 6 cm behind on the way up and caught up in one frame, and sank on for a tenth of a second after).
    const gap = s.feet - this.root.position.y;
    const y = jumped || s.air > 0 || Math.abs(gap) > 0.6 || s.ladder || s.slide || s.play?.hang ? s.feet : this.root.position.y + gap * soft(dt, 20); // on the ladder or slide exactly, and down off a rope: eased it lags
    this.root.position.set(s.x, y, s.z);
    this.root.rotation.set(0, this.face, 0, 'YXZ');
    if (eyes) s.hold!.see?.(camera);
    const speed = Math.min(8, Math.hypot(this.v.x, this.v.z));
    const sin = Math.sin(this.face), cos = Math.cos(this.face);
    this.body!.animate(dt, {
      speed, forward: -this.v.x * sin - this.v.z * cos, side: this.v.x * cos - this.v.z * sin, armed: s.armed && !s.ledge, aim: s.aiming && !s.ledge, alive: s.alive,
      crouch: s.crouching, flying: s.flying, pitch: withView ? s.pitch : 0, weapon: s.weapon, yaw: this.face, air: s.air, vy: this.v.y,
      look: withView ? null : { yaw: turnOf(s.yaw - this.face), pitch: s.pitch },
      ground: this.footing,
      wish: s.wants,
      coil: s.coils,
      rest: this.rests,
      swim: !!s.swimming && !s.flying,
      wade: s.flying ? 0 : s.wade ?? 0,
      notice: s.notice ?? null,
      reload: s.reload ?? null,
      ladder: s.ladder ?? null,
      slide: s.slide ?? null,
      play: s.play ?? null,
      hold: s.hold ?? null,
      flip: s.flip || (s.roll ? turned(s.roll.k) : 0),
      headless: own1,
      grab: s.ledge ? this.hold(s.ledge) : null,
      seat: null, far: camera.position.distanceTo(this.root.position),
    });
    this.takes.blend(dt, this.body!.root);
    // The camera right up against you: a thin screen, not the inside of your own jacket.
    const c = camera.position;
    const lies = s.alive ? null : this.body!.lies;
    const up = lies ? lies.y + 0.15 : clamp(c.y, y + 0.2, y + (s.crouching ? 1.1 : 1.6));
    this.share = own1 || (this.film?.w ?? 0) > 0 ? 1 : ownShare(Math.hypot(c.x - (lies?.x ?? s.x), c.y - up, c.z - (lies?.z ?? s.z)));
    this.body!.see?.(this.share);
    this.ropes.tip(this.root, s.slide?.swing?.a ?? null, dt); // on a swing posed as at rest, then turned with the ropes
    if (s.flip) turnOver(this.root, this.face, s.flip);
    else if (s.roll && s.alive) rollOver(this.root, this.face, s.roll, s.feet);
  }

  /** Whether a foot of your figure came down in the last picture, filmed from outside: your footsteps sound with it. */
  get stepped(): boolean | null {
    return this.outside && this.root.visible ? (this.body?.footfall ?? null) : null;
  }

  /** Your figure's muzzle flash, when filmed from outside: where the muzzle is (for the smoke), else null. */
  flash(): THREE.Vector3 | null {
    return this.outside && this.body ? this.body.flash() : null;
  }

  /** You were hurt (`by`: from where): your figure flinches, as the others' do when hit; and falls that way if it was the last. */
  flinch(by?: Blow): void {
    this.body?.flinch?.(by);
  }


  /** Where the hand is that your figure throws with; false through your own eyes. */
  handAt(out: THREE.Vector3): boolean {
    return this.outside && this.root.visible && throwingHand(this.root, out);
  }

  /** You threw a grenade: your figure throws (net/swat.ts THROW). */
  throwNade(): void {
    this.body?.throwNade?.();
  }

  /** You kicked a football, `hard` 0 to 1: your figure's leg goes through it (net/kickPose.ts). */
  kickBall(hard: number): void {
    this.body?.kickBall?.(hard);
  }

  /** The gun in your figure's hands while filmed from outside (world/effects.ts casing), else null. */
  gun(): THREE.Object3D | null {
    return this.outside ? (this.body?.gun?.() ?? null) : null;
  }

  /** Where your figure's muzzle is while filmed from outside (weapon.ts: tracers, rockets and beams leave it), else null. */
  muzzle(): THREE.Vector3 | null {
    return this.outside ? (this.body?.muzzle?.() ?? null) : null;
  }

  /** Draw a mirror's picture (`draw`) with your figure in it, also when you look out of its eyes. */
  inMirror(draw: () => void): void {
    const was = this.root.visible;
    this.root.visible = this.posed;
    this.body?.see?.(1);
    try {
      draw();
    } finally {
      this.root.visible = was;
      this.body?.see?.(this.share);
    }
  }

  /** Your figure made ahead: a game that films you is near (toys/play.ts). */
  ready(): void {
    const look = `${this.looks()}|${bodiesIn()}`;
    if (!this.body || look !== this.look) this.build(look);
  }

  private build(look: string): void {
    const was = this.body;
    this.drop();
    const body = this.figure();
    if (was) body.goesOn?.(was);
    // Never in the way of a shot or a look-up: no hit boxes (you are never hit by your own shots).
    for (const hit of body.hits) hit.removeFromParent();
    body.hits.length = 0;
    body.root.traverse((o) => (o.userData.ignoreRay = true));
    this.root.add(body.root);
    this.body = body;
    this.pelvis = body.root.getObjectByName('Body') ?? null;
    this.look = look;
  }

  private drop(): void {
    if (!this.body) return;
    this.body.root.removeFromParent();
    this.body.dispose?.();
    if (!this.body.shared) this.body.root.traverse((o) => o instanceof THREE.Mesh && o.geometry.dispose());
    this.body = this.pelvis = null;
  }

  private release(): void {
    this.active = false;
    this.mix = 0;
    this.shotNear = 0;
    this.key = false;
    this.hand = 0;
    this.root.visible = this.posed = false;
    this.at.x = NaN; // on foot again anywhere: no run to there
  }
}
