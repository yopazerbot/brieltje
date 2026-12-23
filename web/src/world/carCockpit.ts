import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { Car } from './car';
import { cabinOf, wheelAxes, HAND_TURN_IN, SEAT_X, type Cabin } from './carPeople';

/**
 * From behind the wheel (Yoshi, 23 Dec 2026: "see what can improve regarding shooting, driving and flying"): V at the
 * wheel or in the passenger seat goes from behind the car to your own eyes in it, and back, as in the open-world games;
 * remembered for the visit. The cabins were made to be looked into from the street, so what they miss from inside is
 * made here, only for the car you sit in and only while you look from it:
 *
 * - the lining: the body is a shell drawn on its outside alone, so from the seat you looked straight through its roof
 *   and pillars. The same shapes are drawn once more from their inside, in a dark cloth (the glass roof as tinted glass);
 * - the steering wheel turns: its triangles are found round the hub and drawn on a pivot of their own;
 * - your own arms on it (world/carPeople.ts headless), and a screen in the dash with the speed and the gear;
 * - your head: it leans against braking and a bend, a little, looks into a turn, and trembles a hair at speed.
 *
 * Nothing goes over the network: the others see the car as they did.
 */

const KEY = 'briel.carView'; // briel.*, as the privacy policy names the settings
/** The eyes from the seat's point: up along the back (m), and forward of it (m). */
const EYE_UP = 0.74;
const EYE_AHEAD = 0.1;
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
/** Parts of the model whose inside is the lining: the Teslas' roof rails are their black gloss, an everyday car's window seals its `Street`. */
const SHELL = new Set(['Paint', 'Trim', 'GlassDark', 'LampGlass', 'Street']);
/** The inside mirror: under the top of the windscreen, by the model's own glass (m, in the cabin's frame). A van has a wall behind. */
const MIRROR: Record<string, [number, number]> = {
  'proc:street-hatch': [1.215, -0.42],
  'proc:street-estate': [1.205, -0.57],
  '/models/model-y.glb': [1.4, -0.43],
  '/models/model-3.glb': [1.235, -0.38],
};

const lining = new THREE.MeshStandardMaterial({ name: 'CarLining', color: '#38383a', roughness: 0.95, metalness: 0, side: THREE.BackSide });
const roofGlass = new THREE.MeshStandardMaterial({ name: 'CarRoofGlass', color: '#050709', roughness: 0.08, metalness: 0, side: THREE.BackSide, transparent: true, opacity: 0.6, depthWrite: false });

const mirrorShell = new THREE.MeshStandardMaterial({ name: 'CarMirrorShell', color: '#17181a', roughness: 0.6 });
const mirrorGlass = new THREE.MeshStandardMaterial({ name: 'CarMirrorGlass', color: '#9aa2a9', roughness: 0.06, metalness: 1 });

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

/**
 * The corners of `g` in two lists: the steering wheel's triangles (all three within `rim` of the hub's axis and close to
 * its plane) and the rest. `to` brings the geometry into the cabin's frame. Null when the wheel isn't in it.
 */
export function wheelSplit(g: THREE.BufferGeometry, to: THREE.Matrix4, hub: THREE.Vector3, axis: THREE.Vector3, rim: number): { turn: number[]; still: number[] } | null {
  const p = g.getAttribute('position');
  const near = new Uint8Array(p.count);
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).applyMatrix4(to).sub(hub);
    const along = v.dot(axis);
    if (along > -0.055 && along < 0.06 && v.lengthSq() - along * along < (rim + 0.03) ** 2) near[i] = 1;
  }
  const index = g.index;
  const n = index ? index.count : p.count;
  const turn: number[] = [];
  const still: number[] = [];
  for (let i = 0; i < n; i += 3) {
    const t = index ? [index.getX(i), index.getX(i + 1), index.getX(i + 2)] : [i, i + 1, i + 2];
    (near[t[0]] && near[t[1]] && near[t[2]] ? turn : still).push(...t);
  }
  return turn.length > 60 ? { turn, still } : null;
}

/** Slivers of a Tesla's door trim that reach in under the windscreen (black on black from outside, spikes from the seat): the corners without them, or null. */
export function withoutSlivers(g: THREE.BufferGeometry, to: THREE.Matrix4): number[] | null {
  const p = g.getAttribute('position');
  const v = new THREE.Vector3();
  const over = new Uint8Array(p.count);
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).applyMatrix4(to);
    if (Math.abs(v.x) < 0.56 && v.y > 1.15 && v.z < 0.1 && v.z > -0.6) over[i] = 1;
  }
  const n = g.index ? g.index.count : p.count;
  const keep: number[] = [];
  for (let i = 0; i < n; i += 3) {
    const t = g.index ? [g.index.getX(i), g.index.getX(i + 1), g.index.getX(i + 2)] : [i, i + 1, i + 2];
    if (!over[t[0]] && !over[t[1]] && !over[t[2]]) keep.push(...t);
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

/** The screen in the dash: the speed and the gear, drawn when they change. */
class Dash {
  private readonly c = document.createElement('canvas');
  private readonly map: THREE.CanvasTexture;
  readonly mesh: THREE.Mesh;
  private shown = '';

  constructor(w: number, h: number, private wide: boolean) {
    this.c.width = wide ? 512 : 384;
    this.c.height = Math.round((this.c.width * h) / w);
    this.map = new THREE.CanvasTexture(this.c);
    this.map.colorSpace = THREE.SRGBColorSpace;
    this.map.anisotropy = 4;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ color: '#000000', roughness: 0.85, envMapIntensity: 0.3, emissive: '#ffffff', emissiveMap: this.map, emissiveIntensity: 0.55 }));
    this.mesh.userData.ignoreRay = true;
  }

  show(kmh: number, gear: string): void {
    const word = `${kmh} ${gear}`;
    if (word === this.shown) return;
    this.shown = word;
    const { width: w, height: h } = this.c;
    const g = this.c.getContext('2d')!;
    g.fillStyle = '#0b0e13';
    g.fillRect(0, 0, w, h);
    const left = this.wide ? w * 0.36 : w;
    // The speed, large, its unit under it.
    g.textAlign = 'center';
    g.textBaseline = 'alphabetic';
    g.fillStyle = '#f3f5f8';
    g.font = `600 ${Math.round(h * 0.34)}px "Alegreya Sans", sans-serif`;
    g.fillText(String(kmh), left / 2, h * 0.5);
    g.font = `500 ${Math.round(h * 0.1)}px "Alegreya Sans", sans-serif`;
    g.fillStyle = '#8f98a6';
    g.fillText('km/h', left / 2, h * 0.63);
    // The gears, the one it is in lit.
    const step = left * 0.16;
    ['P', 'R', 'N', 'D'].forEach((k, i) => {
      g.fillStyle = k === gear ? '#f3f5f8' : '#4a515c';
      g.fillText(k, left / 2 + (i - 1.5) * step, h * 0.86);
    });
    if (this.wide) {
      // The lane ahead, seen from over the car, and the car in it.
      const mid = left + (w - left) / 2;
      const road = g.createLinearGradient(0, h * 0.1, 0, h);
      road.addColorStop(0, '#131820');
      road.addColorStop(1, '#222934');
      g.fillStyle = road;
      g.fillRect(left, 0, w - left, h);
      g.strokeStyle = '#7d8797';
      g.lineWidth = 3;
      for (const s of [-1, 1]) {
        g.beginPath();
        g.moveTo(mid + s * w * 0.035, h * 0.12);
        g.lineTo(mid + s * w * 0.2, h);
        g.stroke();
      }
      g.fillStyle = '#c9d0da';
      g.beginPath();
      g.roundRect(mid - w * 0.045, h * 0.56, w * 0.09, h * 0.27, 9);
      g.fill();
      g.fillStyle = '#1a1f28';
      g.fillRect(mid - w * 0.034, h * 0.62, w * 0.068, h * 0.055);
    }
    this.map.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.map.dispose();
  }
}

/** One part of the car with something of ours on it: its lining, or the wheel taken out of it. */
interface Fitted {
  obj: THREE.Mesh;
  lining?: THREE.Mesh;
  /** The corners of the wheel and of the rest, and the car's own geometry they were taken from */
  split?: { turn: number[]; still: number[]; from: THREE.BufferGeometry; rest: THREE.BufferGeometry; wheel: THREE.Mesh | null };
}

export class CarCockpit {
  /** You look from the seat (when the car you are in has a cabin). */
  on: boolean;
  private car: Car | null = null;
  private cabin: Cabin | null = null;
  private fitted: Fitted[] = [];
  private readonly pivot = new THREE.Group();
  private readonly held = new THREE.Group();
  private dash: Dash | null = null;
  private lines: THREE.Object3D[] = [];
  private yaw = 0;
  private pitch = 0;
  private idle = 0;
  private lean = new THREE.Vector3();
  private clock = 0;
  private behind = false;

  constructor(private calm: () => boolean) {
    this.held.matrixAutoUpdate = false;
    this.pivot.add(this.held);
    let was = '';
    try {
      was = sessionStorage.getItem(KEY) ?? '';
    } catch { /* no storage: from behind */ }
    this.on = was === 'seat';
  }

  /** Whether you look from the seat of `car` now. */
  inside(car: Car): boolean {
    return this.on && this.car === car && !!this.cabin;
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
    if (!this.on || !this.cabin) return false;
    this.behind = behind;
    this.yaw = clamp(this.yaw - turn, -HEAD.yaw, HEAD.yaw);
    this.pitch = clamp(this.pitch - tilt, -HEAD.down, HEAD.up);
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
    if (!this.on || !car || !cabin) return false;
    const frame = car.cabin(_m);
    if (!frame) return false;
    if (!this.fitted.length) this.fit(car, cabin, frame);
    this.keep();
    // The wheel, as the hands go round with it (world/carPeople.ts).
    wheelAxes(cabin, _up, _axis);
    this.pivot.quaternion.setFromAxisAngle(_axis, HAND_TURN_IN * car.wheelTurn);
    this.dash?.show(Math.round(Math.abs(car.speed) * 3.6), car.speed < -0.3 ? 'R' : Math.abs(car.speed) < 0.3 && !car.pulling ? 'P' : 'D');

    const d = Math.min(Math.max(dt, 0), 0.1);
    this.clock += d;
    const v = Math.abs(car.speed);
    const fast = clamp((v - 1) / 6, 0, 1);
    const calm = this.calm();
    // The head goes on as the car brakes and out of a bend, softly, and comes back.
    const [along, across] = car.pull;
    _w.set(calm ? 0 : clamp(-across * 0.0045, -0.04, 0.04), 0, calm ? 0 : clamp(along * 0.005, -0.05, 0.04));
    this.lean.lerp(_w, 1 - Math.exp(-d * 5));
    const { seat } = cabin;
    const c = Math.cos(seat.recline);
    const s = Math.sin(seat.recline);
    _v.set((passenger ? 1 : -1) * (cabin.x ?? SEAT_X), seat.y + EYE_UP * c, Math.min(seat.z + EYE_UP * s - EYE_AHEAD, cabin.hub.z + EYE_WHEEL)).add(this.lean);
    _v.x -= EYE_TURN * Math.sin(this.yaw);
    _v.z -= EYE_TURN * (1 - Math.cos(this.yaw));
    camera.position.copy(_v).applyMatrix4(frame);
    frame.decompose(_w, _q, _s);
    const into = calm ? 0 : 0.14 * car.wheelTurn * fast;
    const t = this.clock;
    const buzz = calm ? 0 : 0.0011 * clamp((v - 14) / 26, 0, 1) + 0.01 * jolt;
    _e.set(
      this.pitch - DOWN + buzz * (Math.sin(t * 61) + Math.sin(t * 43)),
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

  private fit(car: Car, cabin: Cabin, frame: THREE.Matrix4): void {
    const inv = frame.clone().invert();
    wheelAxes(cabin, _up, _axis);
    const axis = _axis.clone();
    const parts: THREE.Mesh[] = [];
    const walk = (o: THREE.Object3D): void => {
      if (o.name === 'Far' || /^Wheel_/.test(o.name)) return;
      if (o instanceof THREE.LineSegments) this.lines.push(o);
      else if (o instanceof THREE.Mesh && o.userData.part) parts.push(o);
      for (const k of o.children) walk(k);
    };
    walk(car.group);
    // Everything of ours that turns or shows hangs in the cabin's frame, on the part's own body, so the springs carry it.
    const holder = parts[0]?.parent;
    if (!holder) return;
    holder.updateWorldMatrix(true, false);
    const toHolder = _n.copy(holder.matrixWorld).invert().multiply(frame);
    const place = new THREE.Group();
    place.matrixAutoUpdate = false;
    place.matrix.copy(toHolder);
    place.add(this.pivot);
    holder.add(place);
    this.pivot.position.copy(cabin.hub);
    this.root = place;
    for (const obj of parts) {
      const part = obj.userData.part as string;
      const one: Fitted = { obj };
      if (SHELL.has(part)) {
        one.lining = new THREE.Mesh(obj.geometry, part === 'GlassDark' ? roofGlass : lining);
        one.lining.userData.ignoreRay = true;
        one.lining.raycast = () => {};
        one.lining.renderOrder = part === 'GlassDark' ? 1 : 0;
        obj.add(one.lining);
      }
      if (part === 'Interior' || part === 'Trim' || part === 'Screen' || /^Street(?!Glass)/.test(part)) {
        obj.updateWorldMatrix(true, false);
        const to = new THREE.Matrix4().multiplyMatrices(inv, obj.matrixWorld);
        const cut = wheelSplit(obj.geometry, to, cabin.hub, axis, cabin.rim);
        if (cut) {
          const wheel = new THREE.Mesh(withIndex(obj.geometry, cut.turn), obj.material);
          wheel.userData.ignoreRay = true;
          wheel.raycast = () => {};
          wheel.matrixAutoUpdate = false;
          wheel.matrix.makeTranslation(-cabin.hub.x, -cabin.hub.y, -cabin.hub.z).multiply(to);
          this.held.add(wheel);
          one.split = { ...cut, from: obj.geometry, rest: withIndex(obj.geometry, cut.still), wheel };
          obj.geometry = one.split.rest;
        } else if (part === 'Trim') {
          const still = withoutSlivers(obj.geometry, to);
          if (still) {
            one.split = { turn: [], still, from: obj.geometry, rest: withIndex(obj.geometry, still), wheel: null };
            obj.geometry = one.split.rest;
            if (one.lining) one.lining.geometry = one.split.rest;
          }
        }
      }
      if (part === 'Screen') this.screen(obj, inv, place);
      if (one.lining || one.split) this.fitted.push(one);
    }
    if (car.spec.model.startsWith('proc:street-')) {
      // The everyday cars' screen: a black pane beside the wheel (tools/car_details.py dashboard), leaning back 12 degrees.
      this.dash = new Dash(0.226, 0.118, true);
      this.dash.mesh.rotation.x = -0.21;
      this.dash.mesh.position.set(0, cabin.hub.y + 0.0165, cabin.hub.z - 0.1318);
      place.add(this.dash.mesh);
    }
    const at = MIRROR[car.spec.model];
    if (at) {
      const m = new THREE.Group();
      const shell = new THREE.Mesh(new RoundedBoxGeometry(0.235, 0.066, 0.024, 3, 0.011), mirrorShell);
      const glass = new THREE.Mesh(new THREE.PlaneGeometry(0.218, 0.05), mirrorGlass);
      glass.position.z = 0.0125;
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.009, 0.09, 8), mirrorShell);
      stem.position.set(0, 0.05, -0.02);
      stem.rotation.x = 0.35;
      m.add(shell, glass, stem);
      m.position.set(0, at[0], at[1]);
      m.rotation.set(0.12, -0.38, 0, 'YXZ'); // towards the driver
      place.add(m);
      this.mirror = m;
    }
    for (const l of this.lines) l.visible = false;
    car.inside = true;
  }

  private root: THREE.Object3D | null = null;
  private mirror: THREE.Object3D | null = null;

  /** Our own picture on the car's screen: on its face towards the seats. */
  private screen(obj: THREE.Mesh, inv: THREE.Matrix4, place: THREE.Object3D): void {
    const to = new THREE.Matrix4().multiplyMatrices(inv, obj.matrixWorld);
    const g = obj.geometry;
    const p = g.getAttribute('position');
    const corner = (i: number) => new THREE.Vector3().fromBufferAttribute(p, g.index ? g.index.getX(i) : i).applyMatrix4(to);
    const n = g.index ? g.index.count : p.count;
    const face = new THREE.Vector3();
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i < n; i += 3) {
      const [a, b, c] = [corner(i), corner(i + 1), corner(i + 2)];
      const area = b.clone().sub(a).cross(c.clone().sub(a));
      if (area.z <= 0.7 * area.length()) continue; // only what looks to the back
      face.add(area);
      pts.push(a, b, c);
    }
    if (!pts.length || face.lengthSq() === 0) return;
    face.normalize();
    const right = new THREE.Vector3(1, 0, 0).addScaledVector(face, -face.x).normalize();
    const up = face.clone().cross(right);
    const lo = new THREE.Vector3(Infinity, Infinity, 0);
    const hi = new THREE.Vector3(-Infinity, -Infinity, -Infinity);
    for (const q of pts) {
      const [x, y, z] = [q.dot(right), q.dot(up), q.dot(face)];
      lo.set(Math.min(lo.x, x), Math.min(lo.y, y), 0);
      hi.set(Math.max(hi.x, x), Math.max(hi.y, y), Math.max(hi.z, z));
    }
    this.dash = new Dash((hi.x - lo.x) * 0.95, (hi.y - lo.y) * 0.92, true);
    const m = this.dash.mesh;
    m.quaternion.setFromRotationMatrix(_n.makeBasis(right, up, face));
    m.position.copy(right).multiplyScalar((lo.x + hi.x) / 2).addScaledVector(up, (lo.y + hi.y) / 2).addScaledVector(face, hi.z + 0.002);
    place.add(m);
  }

  /** A dent gives a part a geometry of its own (world/carDamage.ts): the lining and the wheel follow it. */
  private keep(): void {
    for (const f of this.fitted) {
      const s = f.split;
      if (s && f.obj.geometry !== s.rest) {
        s.rest.dispose();
        s.wheel?.geometry.dispose();
        s.from = f.obj.geometry;
        s.rest = withIndex(s.from, s.still);
        if (s.wheel) s.wheel.geometry = withIndex(s.from, s.turn);
        f.obj.geometry = s.rest;
      }
      if (f.lining) f.lining.geometry = f.obj.geometry;
    }
  }

  private unfit(): void {
    for (const f of this.fitted) {
      f.lining?.removeFromParent();
      if (f.split) {
        if (f.obj.geometry === f.split.rest) f.obj.geometry = f.split.from;
        f.split.wheel?.removeFromParent();
      }
    }
    this.fitted = [];
    for (const l of this.lines) l.visible = true;
    this.lines = [];
    this.dash?.dispose();
    this.dash = null;
    this.mirror?.traverse((o) => o instanceof THREE.Mesh && o.geometry.dispose());
    this.mirror = null;
    this.root?.removeFromParent();
    this.root = null;
    if (this.car) this.car.inside = false;
  }
}
