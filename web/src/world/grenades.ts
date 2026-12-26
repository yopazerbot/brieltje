import * as THREE from 'three';
import { anyPaint, paintball } from '../paintball';
import { sound } from '../sound';
import type { World } from './collision';
import { HAND, inHand } from './inHand';
import { waterLevel } from './water';
import SPEC from '../../shared/grenade.json';
import { LOOT } from '../../shared/loot.mjs';
import WEAPONS from '../../shared/weapons.json';

/**
 * Hand grenades (G, or R1 on the controller). Everyone carries two; a thrown one is back
 * after `back` seconds (shared/grenade.json, the server keeps the same count). A grenade
 * flies in an arc, bounces off walls, floors, doors and the ground with a clunk, rolls to a
 * stop and goes off when its fuse runs out. A fast one breaks a window and flies on.
 * Your own grenades go off here (main.ts tells the server); other players' fly from their
 * throw and are taken away when their blast arrives.
 * In paintball (paintball.ts) each is a paint balloon in a bright colour that bounces with a
 * squelch, and its blast is a splash of paint (effects.ts); it flies and counts the same.
 * The grenade launcher's grenades (launch) fly the same arc but go off where they first touch
 * anything: a wall, the ground, a pane, the water; at the latest after its `flight` or `range`.
 */
export const GRENADE = SPEC as { carry: number; back: number; fuse: number; speed: number; radius: number; damage: number };
/** The grenade launcher's grenade (shared/weapons.json): its longest flight (s) and reach (m). */
const LOB = (WEAPONS as { launcher: { lob: { flight: number; range: number } } }).launcher.lob;

const R = 0.045; // m, radius of the ball it collides as
const BOUNCE = 0.32; // share of the speed into a surface that comes back
const SLIDE = 0.72; // share of the speed along a surface kept on each bounce

const body = new THREE.MeshStandardMaterial({ color: '#434a36', roughness: 0.55, metalness: 0.2 });
const steel = new THREE.MeshStandardMaterial({ color: '#5f6366', roughness: 0.6, metalness: 0.7 }); // dull: close by in your hand its cap was a white dot
let template: THREE.Group | null = null;

/** Olive egg with a steel fuse cap and lever, 11 cm tall. */
function model(): THREE.Group {
  if (!template) {
    template = new THREE.Group();
    const shell = new THREE.Mesh(new THREE.SphereGeometry(R, 12, 9), body);
    shell.scale.set(1, 1.2, 1);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.016, 0.022, 8), steel);
    cap.position.y = R * 1.2 + 0.006;
    const lever = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.075, 0.006), steel);
    lever.position.set(0, R * 0.73, R * 0.82); // from the cap down along the shell
    lever.rotation.x = -0.45;
    template.add(shell, cap, lever);
    template.traverse((o) => {
      o.castShadow = true;
      o.userData.ignoreRay = true;
    });
  }
  return template.clone();
}

const UP = new THREE.Vector3(0, 1, 0);
let shellTemplate: THREE.Group | null = null;
/** The grenade launcher's grenade in flight: a 40 mm round head with a brass band, its nose along +y. */
function shell(): THREE.Group {
  if (!shellTemplate) {
    shellTemplate = new THREE.Group();
    const prof: [number, number][] = [[0, -0.035], [0.0188, -0.035], [0.0188, 0], [0.016, 0.012], [0.0105, 0.022], [0.004, 0.028], [0, 0.029]]; // radius, height
    const head = new THREE.Mesh(new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 12), body);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.0194, 0.0194, 0.006, 12), steel);
    band.position.y = -0.038;
    shellTemplate.add(head, band);
    shellTemplate.traverse((o) => {
      o.castShadow = true;
      o.userData.ignoreRay = true;
    });
  }
  return shellTemplate.clone();
}

const balloonShape = new THREE.SphereGeometry(R * 1.25, 14, 10).scale(1, 1.15, 1);
const knotShape = new THREE.ConeGeometry(R * 0.28, R * 0.5, 8).rotateX(Math.PI);
const balloons = new Map<string, THREE.MeshStandardMaterial>();
/** Paintball: a water balloon full of paint, in one of the paint colours, its knot on top. */
function balloon(): THREE.Group {
  const color = anyPaint();
  let mat = balloons.get(color);
  if (!mat) {
    mat = new THREE.MeshStandardMaterial({ color, roughness: 0.2 }); // shiny rubber
    balloons.set(color, mat);
  }
  const g = new THREE.Group();
  const knot = new THREE.Mesh(knotShape, mat);
  knot.position.y = R * 1.25 * 1.15 + R * 0.15;
  g.add(new THREE.Mesh(balloonShape, mat), knot);
  g.traverse((o) => {
    o.castShadow = true;
    o.userData.ignoreRay = true;
  });
  return g;
}

interface Live {
  mesh: THREE.Group;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  spin: THREE.Vector3;
  age: number;
  /** Whose it is; null for yours */
  by: string | null;
  still: boolean;
  /** In a pond or a ditch: it sinks slowly */
  wet: boolean;
  /** A grenade launcher's: where it left the muzzle (it goes off on first contact) */
  lob: THREE.Vector3 | null;
  /** Touched something: it goes off (yours) or waits for its blast (another's) */
  hit: boolean;
  /** Just thrown: from where it is to the hand it is still drawn in (world/inHand.ts) */
  hold: THREE.Vector3 | null;
  /** How large it was in your own hand (1: as it flies) */
  size: number;
}

export class Grenades {
  readonly group = new THREE.Group();
  /** One of yours went off at `at`; `lob`: one from the grenade launcher. */
  onExplode: (at: THREE.Vector3, lob: boolean) => void = () => {};
  /** One of yours hit window pane `index` fast at `at`, coming from `from`: true when it broke (the grenade flies on). */
  onPane: (index: number, at: THREE.Vector3, from: THREE.Vector3) => boolean = () => false;
  /** One (anyone's) went into the water at `at` at `speed` m/s: a plop (world/splashes.ts). */
  onWater: (at: THREE.Vector3, speed: number) => void = () => {};
  /** Where the hand is of who throws one (null: you), false when that isn't in the picture. */
  hand: (by: string | null, out: THREE.Vector3) => boolean = () => false;
  /** From your own eyes: one of yours is put where you see your hand have it, which draws it itself (weapon.ts inHand); false when you don't. */
  mine: (one: THREE.Object3D) => boolean = () => false;
  private live: Live[] = [];
  /** When each of your grenades is back, on this clock (seconds); in your pocket once passed */
  private back: number[] = Array(GRENADE.carry).fill(0);
  /** Spare grenades found in Zombies (shared/loot.mjs: the kit's `nades`); they don't come back */
  extra = 0;
  private lastThrow = -Infinity;
  private clock = 0;
  private next = new THREE.Vector3();
  private n = new THREE.Vector3();
  private t = new THREE.Vector3();

  constructor(private world: World) {}

  /** Grenades in your pocket. */
  get count(): number {
    return this.back.filter((t) => this.clock >= t).length;
  }

  /** Seconds until the next one is back (0 with all of them in your pocket). */
  get nextIn(): number {
    const waiting = this.back.filter((t) => t > this.clock);
    return waiting.length ? Math.min(...waiting) - this.clock : 0;
  }

  /** All of them back (after respawning). */
  refill(): void {
    this.back.fill(0);
  }

  /**
   * Throw one of yours from `from` at `vel` (m/s): 'own' (one of the regular ones), 'spare' (none of those
   * back: one of the `extra` found in Zombies, at least LOOT.nadeGap after the last throw, as the server
   * counts it), or false when you have none.
   */
  throw(from: THREE.Vector3, vel: THREE.Vector3): 'own' | 'spare' | false {
    const i = this.back.findIndex((t) => this.clock >= t);
    if (i < 0 && !(this.extra > 0 && this.clock - this.lastThrow >= LOOT.nadeGap / 1000)) return false;
    if (i >= 0) this.back[i] = this.clock + GRENADE.back;
    else this.extra--;
    this.lastThrow = this.clock;
    this.add(from, vel, null);
    return i >= 0 ? 'own' : 'spare';
  }

  /** The one thrown last, as it is drawn. */
  get last(): THREE.Object3D | null {
    return this.live.at(-1)?.mesh ?? null;
  }

  /** Someone else threw one. */
  thrown(by: string, from: THREE.Vector3, vel: THREE.Vector3): void {
    this.add(from, vel, by);
  }

  /**
   * Fire one of yours from the grenade launcher: from `from` at `vel` (m/s); from `eye` instead when a wall is
   * closer than the muzzle. It goes off where it first touches anything. Where it left, for the server.
   */
  launch(from: THREE.Vector3, vel: THREE.Vector3, eye?: THREE.Vector3): THREE.Vector3 {
    const start = eye && (this.world.blocked(eye, from) || this.world.collide(eye, from, R)) ? eye.clone() : from.clone();
    this.add(start, vel, null, true);
    return start;
  }

  /** Someone else fired one from the grenade launcher. */
  launched(by: string, from: THREE.Vector3, vel: THREE.Vector3): void {
    this.add(from, vel, by, true);
  }

  /** Their grenade went off (at `at`, when told): take it away, the one of theirs nearest the blast (else the oldest). */
  landed(by: string, at?: THREE.Vector3): void {
    let i = -1;
    for (let k = 0; k < this.live.length; k++) {
      if (this.live[k].by !== by) continue;
      if (i < 0 || (at && this.live[k].pos.distanceToSquared(at) < this.live[i].pos.distanceToSquared(at))) i = k;
      if (!at) break;
    }
    if (i >= 0) this.remove(i);
  }

  update(dt: number): void {
    this.clock += dt;
    for (let i = this.live.length - 1; i >= 0; i--) {
      const g = this.live[i];
      g.age += dt;
      // Others' grenades wait for their blast from the server (at most 2 s more). The launcher's go off on first
      // contact, or in the air at the end of their flight or reach; another's that touched something stays there
      // until its blast comes (landed).
      const done = !g.lob ? g.age >= GRENADE.fuse + (g.by ? 2 : 0)
        : g.by ? g.age >= LOB.flight + 2
        : g.hit || g.age >= LOB.flight || g.pos.distanceTo(g.lob) >= LOB.range;
      if (done) {
        const at = g.pos.clone();
        this.remove(i);
        if (!g.by) this.onExplode(at, !!g.lob);
        continue;
      }
      if (!g.still && !g.hit) this.fly(g, dt);
      g.mesh.position.copy(g.pos);
      if (g.lob && !paintball.on) {
        if (!g.hit && g.vel.lengthSq() > 0.01) g.mesh.quaternion.setFromUnitVectors(UP, this.t.copy(g.vel).normalize());
        continue;
      }
      if (g.hold && g.age < HAND.goes) continue; // no tumbling in the hand
      g.mesh.rotation.x += g.spin.x * dt;
      g.mesh.rotation.y += g.spin.y * dt;
      g.mesh.rotation.z += g.spin.z * dt;
    }
  }

  /** Once the figures are posed: one just thrown is drawn in the hand until the arm lets go, then comes over to its own way. */
  inHands(): void {
    for (const g of this.live) {
      if (!g.hold) continue;
      const left = inHand(g.age);
      if (left === 1) {
        g.mesh.visible = true;
        if (!g.by && this.mine(g.mesh)) {
          g.mesh.visible = false;
          g.hold.copy(g.mesh.position).sub(g.pos);
          g.size = g.mesh.scale.x;
          g.mesh.position.copy(g.pos);
        } else if (this.hand(g.by, this.t)) g.hold.copy(this.t).sub(g.pos);
        else g.hold = null; // nobody there to see
      } else {
        g.mesh.visible = true;
        g.mesh.scale.setScalar(1 + (g.size - 1) * left);
      }
      if (left === 0) g.hold = null;
      if (g.hold) g.mesh.position.addScaledVector(g.hold, left);
    }
  }

  /** Medium and up, once a game with the Zombies' gear began: the grenade as it lies in the street there (world/gear/) */
  look: (() => THREE.Group) | null = null;

  private add(from: THREE.Vector3, vel: THREE.Vector3, by: string | null, lob = false): void {
    const mesh = paintball.on ? balloon() : lob ? shell() : this.look?.() ?? model();
    mesh.position.copy(from);
    this.group.add(mesh);
    // A launcher's grenade doesn't tumble: it keeps its nose along its flight (update).
    const spin = lob ? new THREE.Vector3() : new THREE.Vector3(-8 - Math.random() * 4, (Math.random() - 0.5) * 4, (Math.random() - 0.5) * 3);
    this.live.push({ mesh, pos: from.clone(), vel: vel.clone(), spin, age: 0, by, still: false, wet: false, lob: lob ? from.clone() : null, hit: false, hold: lob ? null : new THREE.Vector3(), size: 1 });
  }

  private remove(i: number): void {
    this.live[i].mesh.removeFromParent();
    this.live.splice(i, 1);
  }

  /** Move one grenade by dt in steps of at most 4 cm, so it can't pass through a wall or a pane. */
  private fly(g: Live, dt: number): void {
    const steps = Math.min(30, Math.max(1, Math.ceil((g.vel.length() * dt) / 0.04)));
    const h = dt / steps;
    let floor = false;
    const level = waterLevel(g.pos.x, g.pos.z);
    for (let s = 0; s < steps; s++) {
      if (level !== null && !g.wet && g.pos.y < level) {
        // Into the water: a plop, and from now on the water holds it back and it sinks slowly.
        g.wet = true;
        this.onWater(new THREE.Vector3(g.pos.x, level, g.pos.z), g.vel.length());
        if (g.lob) {
          // A launcher's grenade goes off at the water's face.
          g.pos.y = level;
          g.hit = true;
          return;
        }
      }
      if (g.wet) {
        g.vel.multiplyScalar(Math.exp(-h * 3.5));
        g.vel.y += 9.81 * 0.6 * h; // what the water bears of its weight
        g.spin.multiplyScalar(Math.exp(-h * 3));
      }
      g.vel.y -= 9.81 * h;
      this.next.copy(g.pos).addScaledVector(g.vel, h);
      const hit = this.world.collide(g.pos, this.next, R);
      if (!hit) {
        g.pos.copy(this.next);
        continue;
      }
      if (g.lob) {
        // A launcher's grenade: it goes off here, where it touched (yours: main.ts tells the server).
        if (!g.by && hit.index >= 0) this.onPane(hit.index, this.next, g.pos);
        g.hit = true;
        return;
      }
      if (!g.by && hit.index >= 0 && g.vel.length() > 6 && this.onPane(hit.index, this.next, g.pos)) {
        g.vel.multiplyScalar(0.8);
        g.pos.copy(this.next);
        continue;
      }
      // Bounce (it stays where it was, which was free): part of the speed into the surface
      // comes back, sliding along it loses some. Slow ones just stop against it.
      this.n.set(hit.nx, hit.ny, hit.nz);
      const into = -g.vel.dot(this.n);
      if (into > 0) {
        if (into > 1.2) this.clunk(g.pos, Math.min(1, into / 8), hit.index === -1);
        this.t.copy(g.vel).addScaledVector(this.n, into).multiplyScalar(SLIDE);
        g.vel.copy(this.t).addScaledVector(this.n, into > 0.8 ? into * BOUNCE : 0);
        g.spin.multiplyScalar(0.6).add(this.t.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(into * 2));
      }
      if (hit.ny > 0.7) floor = true;
    }
    if (floor) {
      // Rolling on a floor: it slows down and comes to rest.
      const k = Math.exp(-dt * 2.2);
      g.vel.x *= k;
      g.vel.z *= k;
      g.spin.set(g.vel.z / R, g.spin.y * k, -g.vel.x / R).multiplyScalar(0.5);
      if (g.vel.lengthSq() < 0.04) {
        g.still = true;
        g.vel.set(0, 0, 0);
      }
    }
  }

  /** A dull knock with a little ring of metal; softer on grass. A paint balloon: a rubbery squelch, bending up in pitch. */
  private clunk(at: THREE.Vector3, loud: number, soft: boolean): void {
    const ctx = sound.context();
    const dest = ctx && sound.at(at.x, at.y, at.z, 2);
    if (!ctx || !dest) return;
    const t = ctx.currentTime;
    if (paintball.on) {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.setValueAtTime(110, t);
      o.frequency.exponentialRampToValueAtTime(240, t + 0.12);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.35 * loud, t);
      g.gain.exponentialRampToValueAtTime(0.0005, t + 0.16);
      o.connect(g).connect(dest);
      o.start(t);
      o.stop(t + 0.18);
      return;
    }
    for (const [f, len, gain] of soft ? [[140, 0.07, 0.25]] : [[190, 0.09, 0.3], [1250 + Math.random() * 200, 0.12, 0.05]]) {
      const o = ctx.createOscillator();
      o.type = 'triangle';
      o.frequency.setValueAtTime(f, t);
      o.frequency.exponentialRampToValueAtTime(f * 0.6, t + len);
      const g = ctx.createGain();
      g.gain.setValueAtTime(gain * loud, t);
      g.gain.exponentialRampToValueAtTime(0.0005, t + len);
      o.connect(g).connect(dest);
      o.start(t);
      o.stop(t + len + 0.02);
    }
  }
}
