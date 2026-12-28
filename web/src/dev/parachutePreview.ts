import * as THREE from 'three';
import { DROP, dropStep, type DropFlight, type DropInput } from '../../shared/parachute.mjs';
import { Avatars } from '../net/avatars';
import { bodyReady, setFigureDetail, type Body } from '../net/swat';
import { DropView } from '../world/dropView';
import { lessWalk } from '../world/lessWalk';
import { Parachutes } from '../world/parachutes';

/**
 * A separate page for the drop (web/parachute-preview.html, only on the dev server: the build leaves it out): the game's own
 * figures, parachutes and drop camera (world/parachutes.ts, world/dropView.ts), flown by the game's own rules
 * (shared/parachute.mjs) over some fields, without the rest of the game. So what you see here is what you see there.
 *
 * `window.parachute.film(...)` flies one drop on an even clock and gives strips of it, a picture every so many moments from
 * each side: how it moves is judged from those (tools/parachute/strips.mjs).
 *
 * URL options: ?look=b1s2o1c3h2 (the figure: net/looks.ts)  ?n=16 (parachutes)  ?cam=drop|side|front|ground  ?q=low|high
 *              ?up=<m> (where it begins)  ?hud=0
 */

type Cam = 'drop' | 'side' | 'front' | 'ground';
const CAMS: Cam[] = ['drop', 'side', 'front', 'ground'];
const COLOURS = ['#e0733a', '#3a86e0', '#d64045', '#2fa36b', '#c9a227', '#8e5bd6', '#e05aa6', '#1fb3b8'];
/** The everyday woman and man, and the two in combat clothes. */
const LOOKS: Record<string, string> = { woman: 'b1s2o1c3h2', man: 'b0s2o1c5h0', soldier: 'b0s3o2c0', soldierw: 'b1s1o2c2h3' };
const FOV = 72; // the game's own
const RUN_OUT = { time: 0.7, speed: 1.7 }; // the steps out of the glide, as src/player.ts has them

const params = new URLSearchParams(location.search);
const num = (k: string, d: number) => (params.has(k) && Number.isFinite(Number(params.get(k))) ? Number(params.get(k)) : d);
const low = params.get('q') === 'low';
const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const canvas = byId<HTMLCanvasElement>('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.95;
renderer.shadowMap.enabled = true;
renderer.setPixelRatio(low ? 0.55 : Math.min(2, devicePixelRatio));
const scene = new THREE.Scene();
lessWalk(scene);
const camera = new THREE.PerspectiveCamera(FOV, 1, 0.05, 3000);
const sky = new THREE.HemisphereLight('#e8f1f8', '#8c8c6c', 2.6);
const sun = new THREE.DirectionalLight('#fff1dc', 3.4);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.01;
Object.assign(sun.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 0.1, far: 24 });
scene.add(sky, sun, sun.target);

/** By day, or by the moon. */
function light(night: boolean): void {
  scene.background = new THREE.Color(night ? '#0b1220' : '#b4c6d4');
  sky.intensity = night ? 0.25 : 2.6;
  sun.intensity = night ? 0.5 : 3.4;
  sun.color.set(night ? '#9db6e8' : '#fff1dc');
}

/** Fields, for the height and the speed. */
function fields(): void {
  const c = document.createElement('canvas');
  c.width = c.height = 1024;
  const g = c.getContext('2d')!;
  let seed = 5;
  const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 64; i++) {
    const x = (i % 8) * 128, y = Math.floor(i / 8) * 128;
    g.fillStyle = ['#5d6b3c', '#6d5b42', '#74804a', '#5a4d38', '#828a58', '#4f6136'][Math.floor(next() * 6)];
    g.fillRect(x, y, 128, 128);
    g.fillStyle = '#0002';
    for (let z = 0; z < 16; z++) g.fillRect(x, y + z * 8, 128, 3);
  }
  const map = new THREE.CanvasTexture(c);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  map.repeat.set(10, 10);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(2400, 2400), new THREE.MeshStandardMaterial({ map, roughness: 1 }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);
}

const avatars = new Avatars();
const parachutes = new Parachutes();

/** Somebody in a drop: yours, filmed by the game's drop camera, or another player as their page would show them. */
class Jumper {
  readonly holder = new THREE.Group();
  readonly name: string;
  readonly colour: string;
  readonly view: DropView | null;
  body: Body | null = null;
  x = 0;
  z = 0;
  feet = 0;
  yaw = 0;
  pitch = -0.6;
  chute: number | null = 0;
  canopy: number | null = null;
  steer = 0;
  private flight: DropFlight = { t: 0, open: null, vx: 0, vz: 0, vy: 0, air: 0 };
  private run = 0;
  private out = { x: 0, z: 0 };

  constructor(name: string, colour: string, yours: boolean) {
    this.name = name;
    this.colour = colour;
    this.view = yours ? new DropView((c) => avatars.figure(name, c), this.holder, () => 0) : null;
    if (this.view) Object.assign(this.view, { fov: () => FOV });
    else this.holder.add((this.body = avatars.figure(name, colour)).root);
    scene.add(this.holder);
  }

  get air(): number {
    return this.feet;
  }

  start(x: number, feet: number, z: number, yaw: number): void {
    parachutes.stow(this.name);
    Object.assign(this, { x, z, feet, yaw, pitch: -0.6, chute: 0, canopy: null, steer: 0, run: 0 });
    this.flight = { t: 0, open: null, vx: 0, vz: 0, vy: 0, air: feet };
    this.view?.begin();
  }

  /** The camera a player has before the drop's comes over it: their own eyes, and down, one behind them (about where world/footCam.ts is). */
  eyes(use: THREE.PerspectiveCamera): void {
    const back = this.chute === null ? 2.9 : 0, side = back ? 0.45 : 0, sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
    use.position.set(this.x + sin * back + cos * side, this.feet + 1.7, this.z + cos * back - sin * side);
    use.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
    use.fov = FOV;
    if (this.view) this.view.stays = true;
  }

  /** One frame of what src/player.ts and main.ts do with a drop. */
  step(dt: number, keys: DropInput): void {
    const { flight } = this;
    if (this.chute !== null) {
      this.chute += dt;
      flight.t += dt;
      this.steer += ((this.canopy === null ? 0 : keys.moveX ?? 0) - this.steer) * (1 - Math.exp(-dt * 4));
      if (this.canopy !== null) this.yaw -= this.steer * DROP.turn * dt;
      flight.air = this.feet;
      dropStep(flight, keys, this.yaw, dt);
      this.canopy = flight.open;
      this.feet += flight.vy * dt;
      if (this.feet <= 0) {
        this.feet = 0;
        const v = Math.hypot(flight.vx, flight.vz);
        this.run = v > 0.4 ? RUN_OUT.time : 0;
        this.out = { x: (flight.vx / (v || 1)) * RUN_OUT.speed, z: (flight.vz / (v || 1)) * RUN_OUT.speed };
        this.chute = this.canopy = null;
      }
    } else {
      this.run = Math.max(0, this.run - dt);
      const k = this.run > 0 ? 1 : 0;
      flight.vx += (this.out.x * k - flight.vx) * (1 - Math.exp(-dt * 10));
      flight.vz += (this.out.z * k - flight.vz) * (1 - Math.exp(-dt * 10));
    }
    this.x += flight.vx * dt;
    this.z += flight.vz * dt;
    this.holder.position.set(this.x, this.feet, this.z);
    this.holder.rotation.y = this.yaw;
    if (this.view) this.body = this.view.own(this.colour, this.chute !== null);
    const down = this.chute === null, sin = Math.sin(this.yaw), cos = Math.cos(this.yaw), vx = down ? flight.vx : 0, vz = down ? flight.vz : 0;
    this.body?.animate(dt, {
      speed: Math.hypot(vx, vz), forward: -vx * sin - vz * cos, side: vx * cos - vz * sin, armed: false, alive: true, crouch: false, flying: false, pitch: 0, weapon: 'pistol',
      yaw: this.yaw, air: this.air, vy: 0, seat: null, far: camera.position.distanceTo(this.holder.position), chute: !down || parachutes.wears(this.name),
    });
    parachutes.fly(this.name, this.holder, this.body, this.colour, !down, this.canopy !== null, this.air, dt, camera.position, this.pitch,
      this.view ? { open: this.canopy, ahead: keys.moveY ?? 0, side: keys.moveX ?? 0, dive: !!keys.dive, outside: true } : null);
  }

  leave(): void {
    parachutes.stow(this.name);
    scene.remove(this.holder);
    this.body?.dispose?.();
  }
}

/** The camera on `j` from the side `cam` names, `far` m away. */
const AROUND: Record<string, [number, number, number]> = { side: [1, 0.12, 0], left: [-1, 0.12, 0], front: [0, 0.02, -1], below: [0, -1, 0.02], above: [0, 1, 0.02], back: [0, 0.25, 1], quarter: [0.7, 0.1, -0.7] };
function look(j: Jumper, cam: string, far: number, use: THREE.PerspectiveCamera): void {
  const hips = j.body?.root.getObjectByName('Body')?.getWorldPosition(new THREE.Vector3()) ?? j.holder.position.clone().setY(j.feet + 0.9);
  const [x, y, z] = AROUND[cam], sin = Math.sin(j.yaw), cos = Math.cos(j.yaw);
  use.position.set(hips.x + (x * cos + z * sin) * far, Math.max(0.3, hips.y + y * far), hips.z + (-x * sin + z * cos) * far);
  use.up.set(0, 1, 0);
  if (Math.abs(y) === 1) use.up.set(-sin, 0, -cos);
  use.lookAt(hips);
}
function shine(j: Jumper): void {
  sun.target.position.set(j.x, j.feet + 1, j.z);
  sun.position.set(j.x + 4.5, j.feet + 11.5, j.z + 4);
  sun.target.updateMatrixWorld();
}

// ---- The page.
const held = { left: false, right: false, flare: false };
const down = new Set<string>();
for (const id of ['left', 'right', 'flare'] as const) {
  const b = byId(id);
  b.addEventListener('pointerdown', () => (held[id] = true));
  for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(ev, () => (held[id] = false));
}
let cam: Cam = CAMS.find((c) => c === params.get('cam')) ?? 'drop';
let count = Math.max(1, Math.min(32, Math.round(num('n', 1))));
let night = false;
let filming = false;
let jumpers: Jumper[] = [];
const label = () => {
  byId('cam').textContent = `Camera: ${cam}`;
  byId('crowd').textContent = count === 1 ? 'x16' : 'x1';
  byId('lod').textContent = night ? 'Night' : 'Day';
};
const swing = () => ((cam = CAMS[(CAMS.indexOf(cam) + 1) % CAMS.length]), label());
const spot = (i: number): [number, number, number, number] => {
  const a = i * 2.4, d = i ? 8 + 5 * Math.sqrt(i) : 0;
  return [Math.cos(a) * d, num('up', DROP.height) - (i % 5) * 6, Math.sin(a) * d, 0];
};
function again(): void {
  for (const j of jumpers) j.leave();
  jumpers = Array.from({ length: count }, (_, i) => new Jumper(i ? Object.keys(LOOKS)[i % 4] + i : 'you', COLOURS[i % COLOURS.length], i === 0));
  jumpers.forEach((j, i) => j.start(...spot(i)));
}
byId('cam').addEventListener('click', swing);
byId('reset').addEventListener('click', again);
byId('crowd').addEventListener('click', () => ((count = count === 1 ? 16 : 1), label(), again()));
byId('lod').addEventListener('click', () => (light((night = !night)), label()));
byId('quality').addEventListener('click', () => (location.search = `?${new URLSearchParams({ ...Object.fromEntries(params), q: low ? 'high' : 'low' })}`));
addEventListener('keydown', (e) => (down.add(e.code), e.code === 'KeyR' && again(), e.code === 'KeyV' && swing()));
addEventListener('keyup', (e) => down.delete(e.code));
canvas.addEventListener('pointermove', (e) => {
  const j = jumpers[0];
  if (!e.buttons || !j) return;
  if (j.canopy === null) j.yaw -= e.movementX * 0.005;
  j.pitch = Math.max(-1.3, Math.min(0.6, j.pitch - e.movementY * 0.005));
});
function size(): void {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener('resize', size);

const on = (...codes: string[]) => (codes.some((c) => down.has(c)) ? 1 : 0);
let was = performance.now();
const times: number[] = [];
function tick(now: number): void {
  requestAnimationFrame(tick);
  const dt = Math.min(0.05, (now - was) / 1000);
  was = now;
  const you = jumpers[0];
  if (filming || !you) return;
  jumpers.forEach((j, i) => {
    const t = now / 1000 + i * 3, open = j.canopy !== null;
    j.step(dt, i ? { moveX: Math.sin(t * 0.7) > 0.6 ? 1 : Math.sin(t * 0.7) < -0.6 ? -1 : 0, moveY: Math.sin(t * 0.45) > 0.3 ? 1 : 0 } : {
      moveX: on('KeyD', 'ArrowRight') + Number(held.right) - on('KeyA', 'KeyQ', 'ArrowLeft') - Number(held.left),
      moveY: on('KeyW', 'KeyZ', 'ArrowUp') - on('KeyS', 'ArrowDown') - Number(held.flare && open), dive: !!on('KeyC', 'ControlLeft'), open: !!on('Space') || held.flare,
    });
  });
  parachutes.sweep();
  you.eyes(camera);
  you.view!.update(dt, camera, you, true);
  if (you.body) you.body.root.visible = true;
  if (cam === 'ground') {
    camera.position.set(14, 1.7, -20);
    camera.lookAt(you.x, you.feet + 2, you.z);
  } else if (cam !== 'drop') {
    look(you, cam, 4.5, camera);
  }
  camera.updateProjectionMatrix();
  shine(you);
  renderer.render(scene, camera);
  times.push(dt * 1000);
  if (times.length > 90) times.shift();
  const { calls, triangles } = renderer.info.render, ms = times.reduce((a, b) => a + b, 0) / times.length;
  window.parachuteStats = { ms, calls, triangles, programs: renderer.info.programs?.length ?? 0, parachutes: jumpers.length };
  byId('stats').textContent = `${ms.toFixed(1)} ms\n${calls} draws · ${(triangles / 1000).toFixed(1)}k triangles`;
  byId('hud').textContent = `${you.chute === null ? 'on the ground' : you.canopy === null ? 'free fall' : 'under the canopy'} · ${you.feet.toFixed(0)} m\nWASD, Space, C · V camera · R again`;
}

// ---- Strips.
export interface Film {
  /** One of LOOKS, or the code of a look */
  who?: string;
  /** Seconds in all, from when it is filmed, and pictures a second */
  s: number;
  from?: number;
  fps?: number;
  /** What is asked when: from each moment (s) on; `turn` rad/s to the left */
  hold?: [number, DropInput & { turn?: number }][];
  /** Put this high (m) at a moment (s) */
  low?: [number, number];
  /** 'drop' (the game's own camera, `near` of its picture round the figure: 1 all of it) and any of AROUND, `far` m away */
  views?: string[];
  near?: number;
  far?: number;
  cell?: [number, number];
  cols?: number;
  night?: boolean;
  colour?: string;
  /** As another player's page shows them */
  other?: boolean;
}
/** Strips of a drop on an even clock, one for each view: each picture with its moment on it (a JPEG as a data URL). */
function film(f: Film): Record<string, string> {
  filming = true;
  Object.assign(parachutes, { pace: 0, sew: Infinity }); // it runs faster than the clock
  for (const j of jumpers) j.leave();
  jumpers = [];
  const { fps = 10, from = 0, views = ['drop', 'side'], cell: [w, h] = [260, 260], cols = 10, near = 0.42, far = 4.4 } = f, dt = 1 / 60;
  const who = f.who ?? 'woman';
  if (!LOOKS[who] && who !== 'you') avatars.setLook(who, who);
  light(!!f.night);
  const j = new Jumper(who, f.colour ?? COLOURS[0], !f.other), every = Math.round(60 / fps), shots = Math.ceil(((f.s - from) * 60) / every);
  j.start(0, num('up', 150), 0, 0);
  const W = Math.max(640, w), H = Math.round((W * h) / w), use = new THREE.PerspectiveCamera(34, W / H, 0.05, 3000), eye = new THREE.PerspectiveCamera(FOV, 1.6, 0.05, 3000), at = new THREE.Vector3();
  const sheets = views.map(() => Object.assign(document.createElement('canvas'), { width: w * Math.min(cols, shots), height: h * Math.ceil(shots / cols) }));
  const ratio = renderer.getPixelRatio();
  renderer.setPixelRatio(1);
  renderer.setSize(W, H, false);
  let keys: DropInput & { turn?: number } = {}, k = 0;
  for (let i = 0, step = 0; i < f.s * 60; i++) {
    const t = i * dt;
    while (f.hold?.[step] && f.hold[step][0] <= t + 1e-6) keys = f.hold[step++][1];
    if (f.low && Math.abs(t - f.low[0]) < dt / 2) j.feet = f.low[1];
    j.yaw += (keys.turn ?? 0) * dt;
    const sight = j.canopy === null ? -0.6 : j.feet < 12 ? -0.16 : -0.26;
    j.pitch += (sight - j.pitch) * (1 - Math.exp(-dt * 2));
    camera.position.copy(eye.position); // what is near is drawn in full
    j.step(dt, keys);
    parachutes.sweep();
    j.eyes(eye);
    j.view?.update(dt, eye, j, true);
    if (j.body) j.body.root.visible = true;
    if (i < from * 60 || Math.round(i - from * 60) % every) continue;
    shine(j);
    views.forEach((v, n) => {
      let c = use;
      if (v === 'drop' && j.view) {
        c = eye;
        c.updateProjectionMatrix();
        c.updateMatrixWorld(true);
        at.set(j.x, j.feet + 0.95, j.z).project(c);
        const fh = H / near, fw = fh * c.aspect;
        c.setViewOffset(fw, fh, near === 1 ? (fw - W) / 2 : (at.x * 0.5 + 0.5) * fw - W / 2, near === 1 ? 0 : (0.5 - at.y * 0.5) * fh - H / 2, W, H);
      } else look(j, v === 'drop' ? 'back' : v, far, use);
      renderer.render(scene, c);
      c.clearViewOffset();
      const g = sheets[n].getContext('2d')!, x = (k % cols) * w, y = Math.floor(k / cols) * h;
      g.drawImage(canvas, 0, 0, W, H, x, y, w, h);
      g.fillStyle = '#000a';
      g.fillRect(x, y, 34, 14);
      g.fillStyle = '#fff';
      g.fillText(t.toFixed(2), x + 4, y + 10);
    });
    k++;
  }
  j.leave();
  renderer.setPixelRatio(ratio);
  size();
  light(night);
  filming = false;
  return Object.fromEntries(views.map((v, n) => [v, sheets[n].toDataURL('image/jpeg', 0.9)]));
}

declare global {
  interface Window {
    parachuteStats?: Record<string, number>;
    parachute?: { film: typeof film; again: typeof again };
  }
}

if (params.get('hud') === '0') document.body.classList.add('bare');
light(false);
fields();
size();
label();
setFigureDetail(renderer, low);
avatars.setCasual(true);
for (const [name, code] of Object.entries(LOOKS)) {
  avatars.setLook(name, code);
  for (let i = 1; i < 32; i++) avatars.setLook(name + i, code);
}
avatars.setLook('you', params.get('look') ?? LOOKS.woman);
Promise.all([parachutes.load(), bodyReady(0), bodyReady(1)])
  .then(() => Promise.all(['you', ...Object.keys(LOOKS)].map((n) => avatars.wearing(n))))
  .then(() => {
    window.parachute = { film, again };
    again();
    requestAnimationFrame(tick);
  })
  .catch((e) => (byId('hud').textContent = `Could not load: ${String(e)}`));
