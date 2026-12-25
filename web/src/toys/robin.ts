import * as THREE from 'three';
import { bow, clear } from '../world/airWay';
import { SONGS } from '../world/birdsong';
import { sound } from '../sound';
import { closedWing, faceParts, feathers, HIP, legs, merged, NECK, openWing, SHOULDER, skin, step01, tail } from './robinModel';
import { flutter } from './toySound';

/**
 * The robin that keeps you company: sit still on a bench by day for a while (toys/rest.ts) and one flies in, lands on the
 * ground before you, hops nearer, looks at you with its head on one side, pecks, sings, and with room on the bench comes up
 * beside you. Get up, or let someone walk past close by, and it is off. Yours alone, as all small birds are here
 * (world/birds.ts); made in code (toys/robinModel.ts), fetched the first time it comes.
 */

/** What it asks of the world (world/collision.ts World). */
interface Ground {
  groundAt(x: number, z: number, feet: number, stepUp: number): { y: number };
  boxFree(cx: number, cz: number, yaw: number, halfL: number, halfW: number, y0: number, y1: number): boolean;
}
/** Who sits there: the hips, the way they look (a camera's yaw), the floor before them, and the free end of the bench beside them. */
export interface Sitter {
  x: number;
  z: number;
  yaw: number;
  floor: number;
  beside: [number, number, number] | null;
}

type V3 = THREE.Vector3;
const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const mix = (a: number, b: number, k: number): number => a + (b - a) * k;
const any = (a: number, b: number): number => a + Math.random() * (b - a);

type Doing = 'away' | 'in' | 'here' | 'out';

export class Robin {
  readonly group = new THREE.Group();
  private readonly bow = new THREE.Group();
  private readonly head = new THREE.Group();
  private readonly skin: THREE.Mesh;
  /** The skin as it was made, for its neck to turn (`crane`) */
  private readonly rest: { p: Float32Array; n: Float32Array };
  private craned = [0, 0, 0];
  private readonly folded: THREE.Mesh;
  private readonly wings: THREE.Mesh[];
  private doing: Doing = 'away';
  private clock = 0;
  /** s until it comes (again) */
  private wait = 0;
  private since = 0;
  private stay = 0;
  private path: [V3, V3, V3] = [v3(), v3(), v3()];
  private fly = { t: 0, long: 1 };
  private yaw = 0;
  private hop: { from: V3; to: V3; t: number; long: number; high: number; yaw0: number; yaw1: number } | null = null;
  private nextHop = 0;
  private peck = { t: 9, times: 0 };
  private look = { yaw: 0, roll: 0, at: 0 };
  private song = { next: 0, until: 0 };
  /** On the bench beside you, and whether it has been there this visit */
  private up = false;
  private came = false;
  /** It has just come down before you (the line on the screen) */
  onCome: () => void = () => {};

  constructor(private world: Ground) {
    const map = feathers();
    const coat = new THREE.MeshStandardMaterial({ vertexColors: true, map, roughness: 0.82 });
    const vane = new THREE.MeshStandardMaterial({ vertexColors: true, map, roughness: 0.82, side: THREE.DoubleSide });
    const plain = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 });
    const mesh = (g: THREE.BufferGeometry, m: THREE.Material) => {
      const o = new THREE.Mesh(g, m);
      o.castShadow = o.receiveShadow = true;
      o.userData.ignoreRay = true;
      return o;
    };
    this.skin = mesh(skin(), coat);
    const p = this.skin.geometry.attributes.position as THREE.BufferAttribute;
    p.setUsage(THREE.DynamicDrawUsage);
    this.rest = { p: Float32Array.from(p.array), n: Float32Array.from(this.skin.geometry.attributes.normal.array) };
    this.folded = mesh(merged([closedWing(-1), closedWing(1)]), vane);
    this.wings = [-1, 1].map((s) => {
      const w = mesh(openWing(s), vane);
      w.position.set(s * SHOULDER.x, SHOULDER.y - HIP, SHOULDER.z);
      return w;
    });
    const face = faceParts();
    const own = [mesh(face.beak, plain), mesh(face.eyes, new THREE.MeshStandardMaterial({ color: '#0c0a09', roughness: 0.06 }))];
    for (const o of own) o.position.set(-NECK.x, -NECK.y, -NECK.z);
    this.head.rotation.order = 'YXZ';
    this.head.position.set(NECK.x, NECK.y - HIP, NECK.z);
    this.head.add(...own);
    this.bow.position.y = HIP;
    const back = mesh(tail(), plain);
    for (const o of [this.skin, this.folded, back]) o.position.y = -HIP;
    this.bow.add(this.skin, back, this.folded, ...this.wings, this.head);
    this.group.add(this.bow, mesh(legs(), plain));
    this.group.name = 'robin';
    this.group.visible = false;
  }

  /** Here, before you or beside you. */
  get here(): boolean {
    return this.doing === 'here';
  }

  /** Each frame. `to`: who sits still, or null (they got up, night fell, it rains); `alarm`: someone comes too near, a shot. */
  update(dt: number, to: Sitter | null, alarm = false): void {
    this.clock += dt;
    if (this.doing === 'away') {
      this.wait -= dt;
      if (to && !alarm && this.wait <= 0) this.come(to);
      return;
    }
    this.since += dt;
    if (this.doing === 'in' || this.doing === 'out') {
      if (!to && this.doing === 'in') this.leave(v3(this.path[2].x, this.path[2].y, this.path[2].z));
      this.flying(dt);
      return;
    }
    if (!to || alarm || this.since > this.stay) {
      this.leave(to ? v3(to.x, to.floor, to.z) : null);
      return;
    }
    this.about(dt, to);
  }

  /** A place on the ground before the bench where it can land, and a clear way down to it. */
  private come(to: Sitter): void {
    this.wait = 6;
    for (let i = 0; i < 14; i++) {
      const [q, r] = [to.yaw + any(-0.75, 0.75), any(1.7, 2.7)];
      const [x, z] = [to.x - Math.sin(q) * r, to.z - Math.cos(q) * r];
      const y = this.ground(x, z, to.floor);
      if (y === null) continue;
      const way = to.yaw + any(-0.7, 0.7);
      const from = v3(x - Math.sin(way) * any(11, 15), y + any(3, 5), z - Math.cos(way) * 13);
      const at = v3(x, y, z);
      const mid = from.clone().lerp(at, 0.6);
      mid.y = y + 1.1;
      if (!this.clear(from, mid, at)) continue;
      this.start('in', from, mid, at, 6.2);
      Object.assign(this, { since: 0, stay: any(38, 60), up: false, came: false });
      return;
    }
  }

  private leave(from: V3 | null): void {
    const at = this.group.position.clone();
    const back = from ? Math.atan2(at.x - from.x, at.z - from.z) : this.yaw;
    let best: [V3, V3] | null = null;
    for (let i = 0; i < 24 && !best; i++) {
      // The way it was sent first, then any way round, higher and higher over what stands there.
      const q = back + (i < 9 ? any(-0.9, 0.9) : any(-Math.PI, Math.PI));
      const up = i < 9 ? 0 : (i - 8) * 1.6;
      const end = v3(at.x + Math.sin(q) * 17, at.y + any(4.5, 7) + up, at.z + Math.cos(q) * 17);
      const mid = at.clone().lerp(end, i < 9 ? 0.4 : 0.1);
      mid.y = at.y + 0.9 + up;
      if (this.clear(at, mid, end)) best = [mid, end];
    }
    // Walled in on every side: straight up, where the sky is (it only ever comes to one who sits out of doors).
    best ??= [at.clone().setY(at.y + 15), at.clone().setY(at.y + 32)];
    this.start('out', at, best[0], best[1], 8);
    flutter(0.8, at);
  }

  private start(doing: Doing, a: V3, b: V3, c: V3, speed: number): void {
    this.doing = doing;
    this.path = [a, b, c];
    this.fly = { t: 0, long: a.distanceTo(c) / speed };
    this.hop = null;
    this.group.visible = true;
  }

  /** Nothing in its way: no house, not in by an open door of one either, and no trunk or fence (world/airWay.ts). */
  private clear(a: V3, b: V3, c: V3): boolean {
    return clear((x, z) => this.world.groundAt(x, z, 1e4, 0).y, bow(a, b, c), (...box) => this.world.boxFree(...box));
  }

  private along(s: number, a: V3, b: V3, c: V3, out: V3): V3 {
    const u = 1 - s;
    return out.set(u * u * a.x + 2 * u * s * b.x + s * s * c.x, u * u * a.y + 2 * u * s * b.y + s * s * c.y, u * u * a.z + 2 * u * s * b.z + s * s * c.z);
  }

  /** The ground it can stand on at (x, z), level with `floor`; null: none. */
  private ground(x: number, z: number, floor: number): number | null {
    const y = this.world.groundAt(x, z, floor + 0.05, 0.12).y;
    return Math.abs(y - floor) < 0.3 && this.world.boxFree(x, z, 0, 0.09, 0.09, y + 0.03, y + 0.5) ? y : null;
  }

  private flying(dt: number): void {
    const f = this.fly;
    f.t += dt;
    const k = Math.min(1, f.t / f.long);
    // Slower as it comes down; faster and faster as it leaves.
    const s = this.doing === 'in' ? 1 - (1 - k) ** 1.7 : k ** 1.35;
    const was = this.group.position.clone();
    this.along(s, ...this.path, this.group.position);
    const d = this.group.position.clone().sub(was);
    if (d.lengthSq() > 1e-8) this.yaw = Math.atan2(d.x, d.z);
    const end = this.doing === 'in' ? step01(0.72, 0.97, k) : 0;
    // Beating in bursts, up on its tail with quick wide beats just before it lands.
    const burst = this.doing === 'out' || end > 0 || Math.sin(f.t * 5) > -0.45;
    this.beat(burst ? 1 : 0, 0.95 + end * 0.35);
    this.bow.rotation.set(mix(0.85, -0.5, end) - (this.doing === 'out' ? 0.35 : 0), 0, 0);
    this.group.rotation.y = this.yaw;
    this.head.rotation.set(-this.bow.rotation.x * 0.7, 0, 0);
    this.crane();
    if (k < 1) return;
    if (this.doing === 'out') {
      this.doing = 'away';
      this.wait = any(25, 50);
      this.group.visible = false;
      return;
    }
    this.doing = 'here';
    this.nextHop = this.clock + any(0.7, 1.3);
    this.song.next = this.clock + any(3, 6);
    flutter(0.5, this.group.position);
    if (!this.came) this.onCome();
    this.came = true;
  }

  /** The skin follows its head: turned about the neck, less and less towards the breast. */
  private crane(): void {
    const { x: pitch, y: yaw, z: roll } = this.head.rotation;
    if (Math.abs(pitch - this.craned[0]) + Math.abs(yaw - this.craned[1]) + Math.abs(roll - this.craned[2]) < 0.004) return;
    this.craned = [pitch, yaw, roll];
    const g = this.skin.geometry;
    const to = [g.attributes.position.array as Float32Array, g.attributes.normal.array as Float32Array];
    const from = [this.rest.p, this.rest.n];
    for (let i = 0; i < from[0].length; i += 3) {
      const w = step01(0.064, 0.0885, from[0][i + 1]);
      if (w === 0) continue;
      const [sx, cx, sy, cy, sz, cz] = [Math.sin(pitch * w), Math.cos(pitch * w), Math.sin(yaw * w), Math.cos(yaw * w), Math.sin(roll * w), Math.cos(roll * w)];
      for (let k = 0; k < 2; k++) {
        const o = k ? [0, 0, 0] : [NECK.x, NECK.y, NECK.z];
        let [x, y, z] = [from[k][i] - o[0], from[k][i + 1] - o[1], from[k][i + 2] - o[2]];
        [x, y] = [x * cz - y * sz, x * sz + y * cz];
        [y, z] = [y * cx - z * sx, y * sx + z * cx];
        [x, z] = [x * cy + z * sy, z * cy - x * sy];
        to[k].set([x + o[0], y + o[1], z + o[2]], i);
      }
    }
    g.attributes.position.needsUpdate = g.attributes.normal.needsUpdate = true;
  }

  /** The wings: beating (`out` 1), held close for a moment (0), or folded on its back when it stands. */
  private beat(out: number, wide: number): void {
    const a = out ? Math.sin(this.clock * 2 * Math.PI * 13) * wide + 0.25 : -0.9;
    this.wings.forEach((w, i) => {
      w.visible = true;
      w.rotation.set(0, (i ? 1 : -1) * (out ? 0 : 1.1), (i ? 1 : -1) * a);
    });
    this.folded.visible = !out;
  }

  /** Standing there: hopping nearer, pecking, looking at you, singing. */
  private about(dt: number, to: Sitter): void {
    const p = this.group.position;
    for (const w of this.wings) w.visible = false;
    this.folded.visible = true;
    const now = this.clock;
    let [bow, lift] = [0, 0];
    if (this.hop) {
      const h = this.hop;
      h.t += dt;
      const k = Math.min(1, h.t / h.long);
      p.lerpVectors(h.from, h.to, k);
      lift = h.high * 4 * k * (1 - k);
      p.y = mix(h.from.y, h.to.y, step01(0, 0.7, k)) + lift;
      this.yaw = h.yaw0 + Math.atan2(Math.sin(h.yaw1 - h.yaw0), Math.cos(h.yaw1 - h.yaw0)) * step01(0, 0.6, k);
      bow = 0.25 * Math.sin(Math.PI * k);
      if (h.high > 0.2) {
        this.beat(1, 1.15); // up onto the bench: with its wings
        this.folded.visible = false;
      }
      if (k >= 1) {
        this.hop = null;
        this.nextHop = now + (Math.random() < 0.45 ? any(0.08, 0.2) : any(0.9, 2.6));
      }
    } else if (this.peck.times > 0) {
      this.peck.t += dt;
      const k = this.peck.t / 0.3;
      bow = 1.15 * Math.sin(Math.PI * Math.min(1, k));
      if (k >= 1.25) Object.assign(this.peck, { t: 0, times: this.peck.times - 1 });
    } else if (now > this.nextHop && now > this.song.until) {
      this.move(to);
    }
    // Its head from side to side in quick turns; now and then on one side, to look at you with one eye.
    if (now > this.look.at) {
      const you = Math.atan2(to.x - p.x, to.z - p.z) - this.yaw;
      const at = Math.atan2(Math.sin(you), Math.cos(you));
      const you2 = Math.random() < 0.45 && Math.abs(at) < 2;
      this.look = { yaw: you2 ? Math.max(-1.1, Math.min(1.1, at + (Math.random() < 0.5 ? 0.6 : -0.6))) : any(-1, 1), roll: you2 ? any(-0.35, 0.35) : 0, at: now + any(0.45, 1.7) };
    }
    const singing = now < this.song.until;
    if (!singing && !this.hop && now > this.song.next) this.sing();
    const ease = 1 - Math.exp(-dt * 26);
    const throb = singing ? 0.1 * Math.sin(now * 41) : 0;
    this.head.rotation.y += ((singing ? this.look.yaw * 0.3 : this.look.yaw) - this.head.rotation.y) * ease;
    this.head.rotation.z += (this.look.roll - this.head.rotation.z) * ease;
    this.head.rotation.x += ((singing ? -0.45 : 0) + bow * 0.35 + throb - this.head.rotation.x) * ease;
    this.crane();
    this.bow.rotation.x = bow + (singing ? -0.12 : 0) + 0.02 * Math.sin(now * 5.5);
    // Breathing, plumped up against the cold.
    const plump = 1 + 0.018 * Math.sin(now * 9) + (singing ? 0.02 * Math.sin(now * 37) : 0);
    this.bow.scale.set(plump, 1, plump);
    this.group.rotation.y = this.yaw;
  }

  private move(to: Sitter): void {
    const p = this.group.position;
    if (this.up) {
      // On the bench: it turns round on the spot, or goes back down after a while.
      this.nextHop = this.clock + any(1.5, 4);
      this.hop = { from: p.clone(), to: p.clone(), t: 0, long: 0.13, high: 0.012, yaw0: this.yaw, yaw1: this.yaw + any(-1.2, 1.2) };
      return;
    }
    if (to.beside && this.since > 13 && Math.random() < 0.4) {
      const end = v3(to.beside[0], to.beside[1], to.beside[2]);
      if (this.world.boxFree(end.x, end.z, 0, 0.08, 0.08, end.y + 0.05, end.y + 0.4) && end.distanceTo(p) < 3.2) {
        this.up = true;
        flutter(0.45, p);
        this.hop = { from: p.clone(), to: end, t: 0, long: 0.42 + end.distanceTo(p) * 0.09, high: 0.3, yaw0: this.yaw, yaw1: Math.atan2(end.x - p.x, end.z - p.z) };
        return;
      }
    }
    if (Math.random() < 0.34) {
      Object.assign(this.peck, { t: 0, times: 1 + Math.floor(Math.random() * 3) });
      this.nextHop = this.clock + any(0.4, 1);
      return;
    }
    // A hop: nearer to you while it is far, else round about.
    const you = Math.atan2(to.x - p.x, to.z - p.z);
    const far = Math.hypot(to.x - p.x, to.z - p.z);
    for (let i = 0; i < 6; i++) {
      const way = (far > 1.35 ? you + any(-0.8, 0.8) : far < 0.95 ? you + Math.PI + any(-0.9, 0.9) : this.yaw + any(-1.7, 1.7));
      const long = any(0.09, 0.2);
      const [x, z] = [p.x + Math.sin(way) * long, p.z + Math.cos(way) * long];
      const y = this.ground(x, z, to.floor);
      if (y === null || Math.hypot(to.x - x, to.z - z) < 0.75) continue;
      this.hop = { from: p.clone(), to: v3(x, y, z), t: 0, long: any(0.13, 0.17), high: any(0.02, 0.04), yaw0: this.yaw, yaw1: way };
      return;
    }
    this.nextHop = this.clock + 1;
  }

  private sing(): void {
    const ctx = sound.context();
    const p = this.group.position;
    const out = sound.at(p.x, p.y + 0.1, p.z, 2.2);
    const long = any(1.1, 1.8);
    this.song = { until: this.clock + long, next: this.clock + long + any(4, 9) };
    if (ctx && out) SONGS.robin(ctx, out, ctx.currentTime + 0.05);
  }
}
