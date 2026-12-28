import * as THREE from 'three';
import type { Car } from './car';
import { insideLook, insideNow, lightCabin, type Inside } from './carInside';
import type { CarMirrors } from './carMirrors';
import { cabinOf, wheelAxes, HAND_TURN_IN, SEAT_X, type Cabin } from './carPeople';
import { CarRain, rainLook } from './carRain';
import { CarScreens, screenLook, type Chart } from './carScreens';
import { glass } from './glassLook';

/**
 * From behind the wheel (Yoshi, 23 Dec 2026: "see what can improve regarding shooting, driving and flying"): V at the
 * wheel or in the passenger seat goes from behind the car to your own eyes in it, and back, as in the open-world games;
 * remembered for the visit.
 *
 * The cars were made to be looked at from the street. From the seat the car is another model: its own painted body, and
 * within it the cabin made for these eyes (world/carInside.ts), with a wheel that turns under your hands (your own
 * figure's: world/carPeople.ts, headless), lit screens (world/carScreens.ts), mirrors that show what is behind you
 * (world/carMirrors.ts) and rain on the glass with the wipers going (world/carRain.ts). The rest of the car isn't drawn
 * meanwhile. Your head leans against braking and a bend, looks into a turn, and trembles a hair at speed.
 *
 * Nothing goes over the network: the others see the car as they did.
 */

const KEY = 'briel.carView'; // briel.*, as the privacy policy names the settings
/** The eyes from the seat's point: up along the back (m), and forward of it (m). */
const EYE_UP = 0.74;
const EYE_AHEAD = 0.1;
/** m higher where the seat is drawn up to the wheel: over the bonnet */
const EYE_CLOSE = 0.03;
/** and never further than this behind the wheel's hub (m): a seat laid back would fill the view with your own sleeves */
const EYE_WHEEL = 0.48;
/** The eyes go this much with a turned head (m), clear of the shoulder. */
const EYE_TURN = 0.09;
/** rad the head turns at most: up, down and to a side; the view looks this much down by itself (rad). */
const HEAD = { up: 0.7, down: 0.9, yaw: 1.9 };
const DOWN = 0.07;
/** s without looking round before the head comes back, and how fast it does (1/s) */
const IDLE = 1.5;
const BACK = 3;
const _eye = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _n = new THREE.Matrix4();
const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _up = new THREE.Vector3();
const _axis = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _head = new THREE.Quaternion();
const _e = new THREE.Euler(0, 0, 0, 'YXZ');

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** The corners of `g` without the triangles that lie wholly where `gone` says (`to`: from its own axes to the cabin's); null when there are none. */
export function without(g: THREE.BufferGeometry, to: THREE.Matrix4, gone: (p: THREE.Vector3) => boolean): number[] | null {
  const p = g.getAttribute('position');
  const v = new THREE.Vector3();
  const off = new Uint8Array(p.count);
  for (let i = 0; i < p.count; i++) if (gone(v.fromBufferAttribute(p, i).applyMatrix4(to))) off[i] = 1;
  const n = g.index ? g.index.count : p.count;
  const keep: number[] = [];
  for (let i = 0; i < n; i += 3) {
    const t = g.index ? [g.index.getX(i), g.index.getX(i + 1), g.index.getX(i + 2)] : [i, i + 1, i + 2];
    if (!off[t[0]] || !off[t[1]] || !off[t[2]]) keep.push(...t);
  }
  return keep.length < n ? keep : null;
}

/** `g` with other corners, sharing its points. */
function withIndex(g: THREE.BufferGeometry, index: number[]): THREE.BufferGeometry {
  const out = new THREE.BufferGeometry();
  for (const name of Object.keys(g.attributes)) out.setAttribute(name, g.attributes[name]);
  out.setIndex(index);
  out.boundingSphere = g.boundingSphere;
  return out;
}

/** Where the eyes of who sits there are, in the cabin's frame. */
export function eyeIn(cabin: Cabin, passenger: boolean, out: THREE.Vector3): THREE.Vector3 {
  const { seat } = cabin;
  const back = seat.z + EYE_UP * Math.sin(seat.recline) - EYE_AHEAD;
  return out.set((passenger ? 1 : -1) * (cabin.x ?? SEAT_X), seat.y + EYE_UP * Math.cos(seat.recline) + (cabin.close ? EYE_CLOSE : 0), Math.min(back, cabin.hub.z + EYE_WHEEL));
}

/** A part of the car whose own door mirror is taken off: the corners left, and the shape they were taken from. */
interface Bared {
  obj: THREE.Mesh;
  keep: number[];
  from: THREE.BufferGeometry;
  rest: THREE.BufferGeometry;
}

/** What the page lends the cabin. */
export interface CockpitDeps {
  /** "Camera movement" is off, or less motion asked for */
  calm: () => boolean;
  /** The mirrors' pictures (main.ts puts them before the scene's) */
  mirrors: CarMirrors;
  /** Compiles what an object needs, beside the page's work */
  prepare: (o: THREE.Object3D) => Promise<unknown>;
  chart: Chart;
  /** Left out of the pictures the windows and the car paint mirror: the car you sit in */
  notInGlass: THREE.Object3D[];
  /** Medium and up */
  fine: () => boolean;
  /** Which way is up on the map */
  heading: () => number;
  /** The colour of the air */
  haze: () => THREE.Color;
}

export class CarCockpit {
  /** You look from the seat (when the car you are in has a cabin). */
  on: boolean;
  private car: Car | null = null;
  private cabin: Cabin | null = null;
  /** In the cabin's frame, on the car's own body, so its springs carry it */
  private root: THREE.Group | null = null;
  private readonly wheel = new THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>(new THREE.BufferGeometry(), insideLook());
  /** Everything of the car from outside but its paint: on no layer while you look from the seat */
  private outside: { o: THREE.Object3D; mask: number }[] = [];
  private bared: Bared[] = [];
  private screens: CarScreens | null = null;
  private rain: CarRain | null = null;
  private ready = new Set<Inside>();
  private readying = new Set<Inside>();
  private yaw = 0;
  private pitch = 0;
  private idle = 0;
  private lean = new THREE.Vector3();
  private clock = 0;
  private behind = false;

  constructor(private readonly deps: CockpitDeps) {
    for (const o of [this.wheel]) own(o);
    let was = '';
    try {
      was = sessionStorage.getItem(KEY) ?? '';
    } catch { /* no storage: from behind */ }
    this.on = was === 'seat';
  }

  /** Whether you look from the seat of `car` now. */
  inside(car: Car): boolean {
    return this.on && this.car === car && !!this.root;
  }

  /** You look out of a cabin now: its corners have their shade in them (main.ts: less of the screen's) */
  get sat(): boolean {
    return !!this.root;
  }

  /** The inside of the car you are in, once it is in and its shaders are built. */
  private get cab(): Inside | null {
    const inside = this.car && this.cabin ? insideNow(this.car.spec.model) : null;
    if (!inside || this.ready.has(inside)) return inside;
    if (!this.readying.has(inside)) {
      this.readying.add(inside);
      const g = new THREE.Group();
      const room = new THREE.Mesh(inside.room, insideLook());
      room.receiveShadow = room.castShadow = true;
      g.add(room, new THREE.Mesh(inside.panes[0].geometry, rainLook()), new THREE.Mesh(inside.mirrors[0].geometry, new THREE.MeshBasicMaterial({ map: new THREE.Texture(), fog: false })));
      const flat = Object.values(inside.screens)[0];
      if (flat) g.add(new THREE.Mesh(flat.geometry, screenLook(new THREE.Texture())));
      void this.deps.prepare(g).then(() => this.ready.add(inside));
    }
    return null;
  }

  toggle(): void {
    this.on = !this.on;
    this.yaw = this.pitch = 0;
    this.lean.set(0, 0, 0);
    try {
      sessionStorage.setItem(KEY, this.on ? 'seat' : 'behind');
    } catch { /* remembered for as long as the page is open */ }
    if (!this.on) this.unfit();
  }

  /**
   * In a car this frame, before it is moved: the look (`turn`, `tilt` in rad). True when you look from its seat: then
   * `place` puts the camera there once the cars are drawn (it would trail the cabin by a frame here).
   */
  look(car: Car, dt: number, turn: number, tilt: number, behind: boolean): boolean {
    if (this.car !== car) {
      this.leave();
      this.car = car;
      this.cabin = cabinOf(car);
    }
    if (!this.cabin || !this.cab || !this.on) return false; // (asked for as you get in, wherever you look from)
    this.behind = behind;
    this.yaw = clamp(this.yaw - turn, -HEAD.yaw, HEAD.yaw);
    this.pitch = clamp(this.pitch + tilt, -HEAD.down, HEAD.up); // the mouse up looks up, as on foot
    this.idle = turn || tilt ? 0 : this.idle + dt;
    if (this.idle > IDLE && Math.abs(car.speed) > 1) {
      const k = 1 - Math.exp(-dt * BACK);
      this.yaw -= this.yaw * k;
      this.pitch -= this.pitch * k;
    }
    return true;
  }

  /** Once the cars are drawn: the camera at your eyes in the cabin, what the cabin misses fitted; `jolt` a knock's shake. False when its full model isn't in yet. */
  place(camera: THREE.PerspectiveCamera, dt: number, passenger: boolean, jolt = 0): boolean {
    const car = this.car;
    const cabin = this.cabin;
    const inside = this.cab;
    if (!this.on || !car || !cabin || !inside) return false;
    const frame = car.cabin(_m);
    if (!frame) return false;
    if (!this.root) this.fit(car, cabin, inside, frame);
    if (!this.root) return false;
    this.keep();
    // The wheel, as the hands go round with it (world/carPeople.ts).
    wheelAxes(cabin, _up, _axis);
    this.wheel.quaternion.setFromAxisAngle(_axis, HAND_TURN_IN * car.wheelTurn);
    lightCabin(this.deps.fine());
    this.screens?.show({
      kmh: Math.round(Math.abs(car.speed) * 3.6), gear: car.speed < -0.3 ? 'R' : Math.abs(car.speed) < 0.3 && !car.pulling ? 'P' : 'D',
      power: clamp(car.pull[0] / 6, -0.33, 1), x: car.x, z: car.z, yaw: this.deps.heading(), night: glass.night.value as number,
    }, dt);
    this.rain?.update(dt, car.speed, true, this.deps.haze(), car.wear?.damage.windscreen);

    const d = Math.min(Math.max(dt, 0), 0.1);
    this.clock += d;
    const v = Math.abs(car.speed);
    const fast = clamp((v - 1) / 6, 0, 1);
    const calm = this.deps.calm();
    // The head goes on as the car brakes and out of a bend, softly, and comes back.
    const [along, across] = car.pull;
    _w.set(calm ? 0 : clamp(-across * 0.0045, -0.04, 0.04), 0, calm ? 0 : clamp(along * 0.005, -0.05, 0.04));
    this.lean.lerp(_w, 1 - Math.exp(-d * 5));
    eyeIn(cabin, passenger, _v).add(this.lean);
    _v.x -= EYE_TURN * Math.sin(this.yaw);
    _v.z -= EYE_TURN * (1 - Math.cos(this.yaw));
    camera.position.copy(_v).applyMatrix4(frame);
    frame.decompose(_w, _q, _s);
    const into = calm ? 0 : 0.14 * car.wheelTurn * fast;
    const t = this.clock;
    const buzz = calm ? 0 : 0.0011 * clamp((v - 14) / 26, 0, 1) + 0.01 * jolt;
    _e.set(
      this.pitch - (cabin.down ?? DOWN) + buzz * (Math.sin(t * 61) + Math.sin(t * 43)),
      this.yaw + into + (this.behind ? Math.PI : 0),
      calm ? 0 : buzz * Math.sin(t * 37) - 0.0022 * clamp(across, -8, 8),
    );
    camera.quaternion.copy(_q).multiply(_head.setFromEuler(_e));
    camera.updateMatrixWorld(true);
    return true;
  }

  /** Out of the car: its model as it was. */
  leave(): void {
    this.unfit();
    this.car = null;
    this.cabin = null;
    this.yaw = this.pitch = 0;
    this.lean.set(0, 0, 0);
  }

  private fit(car: Car, cabin: Cabin, inside: Inside, frame: THREE.Matrix4): void {
    const parts: THREE.Mesh[] = [];
    const walk = (o: THREE.Object3D): void => {
      if (o.name === 'Far' || /^Wheel_/.test(o.name)) return;
      if (o instanceof THREE.LineSegments) this.outside.push({ o, mask: o.layers.mask });
      else if (o instanceof THREE.Mesh && o.userData.part) {
        parts.push(o);
        if (o.userData.part !== 'Paint') this.outside.push({ o, mask: o.layers.mask });
      }
      for (const k of o.children) walk(k);
    };
    walk(car.group);
    const holder = parts[0]?.parent;
    if (!holder) return;
    holder.updateWorldMatrix(true, false);
    const root = (this.root = new THREE.Group());
    root.matrixAutoUpdate = false;
    root.matrix.copy(_n.copy(holder.matrixWorld).invert().multiply(frame));
    const look = insideLook();
    const room = own(new THREE.Mesh(inside.room, look));
    this.wheel.geometry = inside.wheel;
    this.wheel.position.copy(inside.hub);
    root.add(room, this.wheel);
    const paint = parts.find((o) => o.userData.part === 'Paint');
    if (paint && inside.painted) root.add(own(new THREE.Mesh(inside.painted, paint.material)));
    this.screens = new CarScreens(inside, this.deps.chart);
    this.rain = new CarRain(inside, this.deps.fine, wiperBlack);
    this.deps.mirrors.fit(inside, mirrorSky, eyeIn(cabin, false, _eye));
    root.add(this.screens.group, this.rain.group, this.deps.mirrors.group);
    holder.add(root);
    // The street's model has door mirrors of its own: off, where the cabin's stand.
    const { old } = inside;
    if (old) {
      const inv = frame.clone().invert();
      const half = -inside.front;
      for (const obj of parts) {
        if (obj.userData.part !== 'Paint') continue;
        obj.updateWorldMatrix(true, false);
        const keep = without(obj.geometry, new THREE.Matrix4().multiplyMatrices(inv, obj.matrixWorld), (p) => Math.abs(p.x) > old.x && p.z + half > old.z0 && p.z + half < old.z1 && p.y > old.y);
        if (!keep) continue;
        const rest = withIndex(obj.geometry, keep);
        this.bared.push({ obj, keep, from: obj.geometry, rest });
        obj.geometry = rest;
      }
    }
    this.shut(true);
    this.deps.mirrors.aside = (door, draw) => {
      // A door mirror sees the car's own flank, as it is from outside; the inside one the seats and the rear window.
      const { mine } = this;
      const shown = mine?.visible;
      if (mine) mine.visible = false;
      if (door) {
        this.shut(false);
        for (const o of root.children) if (o !== this.deps.mirrors.group) o.visible = false;
      }
      draw();
      if (door) {
        this.shut(true);
        for (const o of root.children) o.visible = true;
      }
      if (mine) mine.visible = shown!;
    };
    this.deps.notInGlass.push(car.group);
    car.inside = true;
  }

  /** Your own figure (main.ts): not in the mirrors, headless as it is. */
  mine: THREE.Object3D | null = null;

  /** What is only seen from the street: away (true) or as it was. */
  private shut(away: boolean): void {
    for (const { o, mask } of this.outside) o.layers.mask = away ? 0 : mask;
  }

  /** A dent gives a part a geometry of its own (world/carDamage.ts): without its mirror too. */
  private keep(): void {
    for (const b of this.bared) {
      if (b.obj.geometry === b.rest) continue;
      b.from = b.obj.geometry;
      b.rest = withIndex(b.from, b.keep);
      b.obj.geometry = b.rest;
    }
  }

  private unfit(): void {
    this.shut(false);
    this.outside = [];
    for (const b of this.bared) if (b.obj.geometry === b.rest) b.obj.geometry = b.from;
    this.bared = [];
    this.screens?.dispose();
    this.rain?.dispose();
    this.screens = this.rain = null;
    this.deps.mirrors.unfit();
    this.deps.mirrors.aside = (_, draw) => draw();
    this.root?.removeFromParent();
    this.root = null;
    if (!this.car) return;
    const { notInGlass } = this.deps;
    const i = notInGlass.indexOf(this.car.group);
    if (i >= 0) notInGlass.splice(i, 1);
    this.car.inside = false;
  }
}

/** One of the cabin's own things: in the sun and its shade, no ray stops on it. */
function own<T extends THREE.Mesh>(o: T): T {
  o.castShadow = o.receiveShadow = true;
  o.userData.ignoreRay = true;
  o.raycast = () => {};
  return o;
}

const wiperBlack = new THREE.MeshStandardMaterial({ name: 'CarWiper', color: '#0c0d0e', roughness: 0.55 });
/** The mirrors without a picture of their own (Low): the sky's */
const mirrorSky = new THREE.MeshStandardMaterial({ name: 'CarMirrorGlass', color: '#9aa2a9', roughness: 0.06, metalness: 1 });
