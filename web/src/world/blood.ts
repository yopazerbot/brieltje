import * as THREE from 'three';
import { noShoot } from '../../shared/zones.mjs';

/**
 * Blood, in the evening's part for sixteen and older and only with the host's tick for it (server/part2.mjs; Yoshi: "Blood
 * is ok for 16+"). The game's state says `blood`; a page alone never has it, a children's game neither, and with the paint
 * look there is none at all: paint wins. Each player can switch it off for themselves (settings.ts showBlood).
 *
 * What there is: a short dark red splash where a shot or a swipe hits a zombie or a player (effects.ts blood), spatters on
 * the wall and the ground behind them (here), a few drops on a zombie's clothes (world/zombies.ts paint, `stains`). What
 * there is not: limbs that come off, wounds, pools, a red screen, any of it on villagers, animals or the school's grounds.
 *
 * The spatters are one instanced draw call, MOST at the most (the oldest makes room), that dry from dark red to brown and
 * fade after STAY seconds. Both are worked out on the graphics chip, so they cost nothing a frame.
 */

export const MOST = 64;
/** s a spatter stays, and s it takes to fade after that; s it takes to dry */
export const STAY = 20;
export const FADE = 4;
const DRY = 12;
/** m behind who was hit that a wall still gets some, and how far on what falls to the ground lands */
export const REACH = 3.5;
const FALL = [0.3, 1.4] as const;
/** At most so many a frame: a shotgun's eight pellets land together. */
const A_FRAME = { splash: 3, wall: 2, ground: 1 };
/** Drops on one zombie's clothes, their colour and how big (m) */
const STAINS = 4;
const STAIN = { color: new THREE.Color('#4a0a07'), size: 0.17 };
const FRESH = new THREE.Color('#640c08');
const DRIED = new THREE.Color('#2c0d08');

const clock = { value: 0 };

/** Four patterns of drops thrown along +x: thick at the left where they begin, thin and drawn out to the right. */
function sheet(): THREE.CanvasTexture {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S * 2;
  const g = c.getContext('2d')!;
  let seed = 71;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  g.fillStyle = '#ffffff';
  for (let cell = 0; cell < 4; cell++) {
    const x0 = (cell % 2) * S, y0 = Math.floor(cell / 2) * S + S / 2;
    for (let i = 0; i < 46; i++) {
      const t = rand() ** 1.4; // how far along
      const wide = (0.05 + 0.24 * t) * S;
      const r = S * (0.004 + (i < 6 ? 0.034 : 0.014) * (1 - 0.7 * t) * (0.35 + rand()));
      const x = x0 + S * (0.13 + 0.72 * t), y = y0 + (rand() + rand() - 1) * wide;
      g.beginPath();
      g.ellipse(x, y, r * (1 + 2.2 * t * rand()), r, Math.atan2(y - y0, x - x0 - S * 0.05) * 0.8, 0, Math.PI * 2);
      g.fill();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 4;
  return t;
}

const glsl = (c: THREE.Color) => `vec3(${c.r.toFixed(5)}, ${c.g.toFixed(5)}, ${c.b.toFixed(5)})`;

function drying(material: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  material.onBeforeCompile = (s) => {
    s.uniforms.uClock = clock;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aMark; // its cell of the sheet, and when it fell\nuniform float uClock;\nvarying vec2 vAge;')
      .replace('#include <uv_vertex>', `#include <uv_vertex>\nvMapUv = vMapUv * 0.5 + aMark.xy;\nfloat age = uClock - aMark.z;\nvAge = vec2(smoothstep(0.5, ${DRY}.0, age), 1.0 - smoothstep(${STAY}.0, ${STAY + FADE}.0, age));`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vAge;')
      .replace('#include <map_fragment>', `#include <map_fragment>\ndiffuseColor.rgb = mix(${glsl(FRESH)}, ${glsl(DRIED)}, vAge.x);\ndiffuseColor.a *= vAge.y;`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(0.3, 0.92, vAge.x);');
  };
  return material;
}

export interface BloodDeps {
  /** The splash itself: a few drops the way the shot goes (world/effects.ts). */
  splash: (at: THREE.Vector3, way: THREE.Vector3) => void;
  /** Height of the ground or floor under (x, z), looking down from y */
  groundAt: (x: number, z: number, y: number) => number;
}

/** Whether there is blood on this page now: the game's own word for it (a real true), never with paint, and not for who has it off. */
export const bleeds = (flag: unknown, paint: boolean, shown: boolean): boolean => flag === true && !paint && shown;

export class Blood {
  readonly mesh: THREE.InstancedMesh;
  readonly stain = STAIN;
  private readonly deps: BloodDeps;
  private active = false;
  private marks: THREE.InstancedBufferAttribute;
  private next = 0;
  private left = { ...A_FRAME };
  /** Until when (the clock) the newest of them is seen: nothing is drawn after that */
  private until = 0;
  private stained = new Map<number, number>();
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private s = new THREE.Vector3();
  private at = new THREE.Vector3();
  private x = new THREE.Vector3();
  private y = new THREE.Vector3();
  private n = new THREE.Vector3();
  private w = new THREE.Vector3();

  constructor(deps: BloodDeps) {
    this.deps = deps;
    const geo = new THREE.PlaneGeometry(1, 1);
    this.marks = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 3).fill(-1e9), 3).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aMark', this.marks);
    this.mesh = new THREE.InstancedMesh(geo, drying(new THREE.MeshStandardMaterial({ map: sheet(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })), MOST);
    this.mesh.name = 'blood';
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    this.mesh.userData.ignoreRay = true;
    this.mesh.raycast = () => {};
  }

  get on(): boolean {
    return this.active;
  }
  /** Off: what lay there is gone at once. */
  set on(on: boolean) {
    if (on === this.active) return;
    this.active = on;
    if (!on) this.clear();
  }

  clear(): void {
    this.mesh.count = 0;
    this.next = 0;
    this.stained.clear();
  }

  /** A shot of yours went `way` into someone at `at`; `behind`: the wall there, if one is near enough (weapon.ts onFlesh). */
  shot(at: THREE.Vector3, way: THREE.Vector3, behind: { point: THREE.Vector3; normal: THREE.Vector3 } | null): void {
    if (!this.active || noShoot(at.x, at.z)) return;
    if (this.left.splash-- > 0) this.deps.splash(at, way);
    if (behind && this.left.wall-- > 0 && !noShoot(behind.point.x, behind.point.z)) {
      const off = behind.point.distanceTo(at);
      if (off < REACH) this.mark(behind.point, behind.normal, way, 0.34 + 0.16 * off);
    }
    this.drop(at, way);
  }

  /** Someone else's shot, a turret's or a zombie's swipe: the splash and what falls to the ground. */
  struck(at: THREE.Vector3, way: THREE.Vector3): void {
    if (!this.active || noShoot(at.x, at.z)) return;
    if (this.left.splash-- > 0) this.deps.splash(at, way);
    this.drop(at, way);
  }

  /** Zombie `id` was hit: whether it gets another drop on its clothes. */
  stains(id: number): boolean {
    const n = this.stained.get(id) ?? 0;
    if (!this.active || n >= STAINS) return false;
    this.stained.set(id, n + 1);
    return true;
  }

  /** What falls to the ground behind them, on the slope it falls on. */
  private drop(at: THREE.Vector3, way: THREE.Vector3): void {
    if (this.left.ground-- <= 0) return;
    const flat = Math.hypot(way.x, way.z);
    if (flat < 0.05) return;
    const off = FALL[0] + Math.random() * (FALL[1] - FALL[0]);
    const x = at.x + (way.x / flat) * off, z = at.z + (way.z / flat) * off;
    const y = this.deps.groundAt(x, z, at.y);
    if (!(at.y - y > 0.05 && at.y - y < 2.6) || noShoot(x, z)) return; // thrown over an edge: it falls out of sight
    const e = 0.2;
    const dx = this.deps.groundAt(x + e, z, y + 0.3) - this.deps.groundAt(x - e, z, y + 0.3), dz = this.deps.groundAt(x, z + e, y + 0.3) - this.deps.groundAt(x, z - e, y + 0.3);
    this.n.set(Math.abs(dx) < 0.3 ? -dx : 0, 2 * e, Math.abs(dz) < 0.3 ? -dz : 0).normalize(); // a step beside it is no slope
    this.mark(this.w.set(x, y + 0.008, z), this.n, way, 0.42 + 0.2 * Math.random());
  }

  /** A spatter at `point` on a surface facing `normal`, thrown along `way`, `size` m long. */
  private mark(point: THREE.Vector3, normal: THREE.Vector3, way: THREE.Vector3, size: number): void {
    const along = this.x.copy(way).addScaledVector(normal, -way.dot(normal));
    if (along.lengthSq() < 0.02) along.set(Math.random() - 0.5, -0.6, Math.random() - 0.5).addScaledVector(normal, -along.dot(normal)); // straight on: mostly down
    along.normalize();
    this.y.crossVectors(normal, along).normalize();
    this.q.setFromRotationMatrix(this.m.makeBasis(along, this.y, normal));
    const s = size * (0.85 + 0.3 * Math.random());
    // It begins where it hit: the pattern's thick end is at its left.
    this.at.copy(point).addScaledVector(normal, 0.004).addScaledVector(along, s * 0.34);
    const i = this.next;
    this.next = (this.next + 1) % MOST;
    this.mesh.count = Math.max(this.mesh.count, i + 1);
    this.mesh.setMatrixAt(i, this.m.compose(this.at, this.q, this.s.set(s, s * (0.7 + 0.3 * Math.random()), s)));
    const cell = Math.floor(Math.random() * 4);
    this.marks.setXYZ(i, (cell % 2) * 0.5, Math.floor(cell / 2) * 0.5, clock.value);
    this.until = clock.value + STAY + FADE;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.marks.needsUpdate = true;
  }

  /** Every frame, as the game's state and your own settings have it now: whether there is blood on this page. */
  step(dt: number, flag: unknown, paint: boolean, shown: boolean): boolean {
    this.on = bleeds(flag, paint, shown);
    this.update(dt);
    return this.active;
  }

  update(dt: number): void {
    clock.value += dt;
    Object.assign(this.left, A_FRAME);
    if (this.mesh.count && clock.value > this.until) this.clearMarks();
    if (this.stained.size > 200) this.stained.clear(); // long gone
  }
  private clearMarks(): void {
    this.mesh.count = 0;
    this.next = 0;
  }
}
