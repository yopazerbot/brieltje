import * as THREE from 'three';
import type { Part } from './bandSynth';
import { KIT_AT, STICK, struckOf, type Struck } from './drumPose';
import { fed, lathe, lifted, LightRound, near, ours, palette, plainOf, Shape, toward, type Stuff, type Uniforms } from './roomMade';

/**
 * What moves of the drums on the Sparrenhof's stage (toys/drums.ts): the café's own cymbals, taken out of its model so that
 * they rock when they are struck, the two sticks that lay on its snare drum, and under the bass drum a pedal with its
 * beater. And a soft ring of light round what you would strike next.
 */

const MADE: readonly Stuff[] = [['#c9ae84', 'wood', 0.5, 0], ['#b9bcbe', 'metal', 0.3, 1], ['#1b1b1d', 'paint', 0.6, 0], ['#d8d2c4', 'cloth', 0.95, 0]];
const [WOOD, STEEL, BLACK, FELT] = [0, 1, 2, 3];
/** The two loose sticks of the café's: from the one end to the other (tools/sparrenhof_things.py drums) */
type Spot = readonly [number, number, number];
const LOOSE: readonly (readonly [Spot, Spot])[] = [[[-0.42, 0.665, -0.06], [-0.3, 0.672, 0.3]], [[-0.37, 0.665, -0.04], [-0.28, 0.672, 0.3]]];
/** The hats: how much higher the upper one hangs than the café has it, shut (their rims went through each other) and open */
const SHUT = 0.0225;
const OPEN = 0.019;
/** The pedal's axle (y, z), its beater's length, and how far back that waits (rad) */
const AXLE = [0.15, 0.022] as const;
const BEATER = 0.17;
const COCKED = 0.72;
/** How a cymbal rocks: swings a second, how soon it dies down (1/s), how far a full blow pushes it (rad) */
const ROCK: Record<'hat' | 'crash' | 'ride', readonly [number, number, number]> = { hat: [3.1, 5, 0.035], crash: [1.35, 0.75, 0.24], ride: [1.05, 0.9, 0.1] };
const GLOW = new THREE.Color(1, 0.46, 0.1);

type Name = keyof typeof ROCK;
/** Whether a corner is one of cymbal `n`'s. */
function inCymbal(n: Name, p: THREE.Vector3): boolean {
  const { mid, up, r } = KIT_AT[n];
  if (n === 'hat') {
    // The upper of the two: at their rims it is the lower one.
    const far = Math.hypot(p.x - mid[0], p.z - mid[2]);
    return far < r + 0.012 && p.y > 0.796 && p.y < 0.87 && (far > 0.1 ? p.y < 0.82 : p.y > 0.82);
  }
  _v.copy(p).sub(_m.set(...mid));
  const h = _v.dot(_n.set(...up));
  return Math.abs(h) < 0.05 && _v.addScaledVector(_n, -h).length() < r + 0.012;
}
const CYMBALS = Object.keys(ROCK) as Name[];
const inLoose = (p: THREE.Vector3): boolean => LOOSE.some(([a, b]) => {
  _m.set(...a);
  _n.set(...b).sub(_m);
  const long = _n.length();
  const t = _v.copy(p).sub(_m).dot(_n.divideScalar(long));
  return t > -0.02 && t < long + 0.02 && _v.addScaledVector(_n, -t).length() < 0.009;
});
/** Of the café's own: what makes room for ours. */
export const inKit = (t: readonly THREE.Vector3[]): boolean => t.every(inLoose) || CYMBALS.some((n) => t.every((p) => inCymbal(n, p)));

interface Cymbal {
  mesh: THREE.Mesh;
  name: Name;
  to: THREE.Matrix4;
  /** How far it is tipped (rad, about x and z) and how fast */
  a: [number, number];
  v: [number, number];
}

/** Made a part at a time (`more`), so that no frame waits for all of it. */
export class DrumLook {
  /** On the kit's own plan */
  readonly root = new THREE.Group();
  /** The sticks, in the world: lying on the snare drum while nobody has them */
  sticks!: [THREE.Mesh, THREE.Mesh];
  private readonly cymbals: Cymbal[] = [];
  private beater!: THREE.Mesh;
  private ring!: THREE.Mesh;
  private readonly todo: (() => void)[];
  private readonly glow: THREE.MeshBasicMaterial;
  private readonly palette: THREE.DataTexture;
  private readonly material: THREE.Material;
  private readonly made: THREE.BufferGeometry[] = [];
  private on: Struck | null = null;
  private lit = 0;
  private flash = 0;
  private open = 0;
  private kick = 0;

  /** `from`: the café's mesh its kit is part of; `to`: from it to the kit's plan. Null when it is no such mesh. */
  static on(from: THREE.Mesh, to: THREE.Matrix4): DrumLook | null {
    const u = fed(plainOf(from.material as THREE.Material));
    return u && from.geometry.attributes.lit && from.geometry.attributes.more ? new DrumLook(from, to, u) : null;
  }

  private constructor(from: THREE.Mesh, to: THREE.Matrix4, u: Uniforms) {
    const own = plainOf(from.material as THREE.Material);
    const fine = !(own as THREE.MeshBasicMaterial).isMeshBasicMaterial;
    this.palette = palette(u, MADE);
    this.material = ours(own, this.palette);
    const grain = (u.spGrain.value as number) || 0.001;
    const mesh = (g: THREE.BufferGeometry, m: THREE.Material): THREE.Mesh => {
      const o = new THREE.Mesh(g, m);
      o.castShadow = o.receiveShadow = fine;
      o.userData.ignoreRay = o.userData.ours = true;
      this.made.push(g);
      return o;
    };
    this.glow = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false });
    let kit: number[] = [];
    let light: LightRound;
    this.todo = [
      () => (kit = near(from, to, [0, 0.8, 0], 1.3)),
      ...CYMBALS.map((name) => () => {
        const g = lifted(from, to, kit, (t) => t.every((p) => inCymbal(name, p)));
        if (!g) return;
        const o = mesh(g, own);
        o.matrixAutoUpdate = false;
        this.root.add(o);
        this.cymbals.push({ mesh: o, name, to: to.clone(), a: [0, 0], v: [0, 0] });
      }),
      () => (light = new LightRound(from.geometry, to, [0, 0.75, 0.1], 0.9)),
      () => {
        const stick = light.dress(stickShape(fine), grain);
        this.sticks = [mesh(stick, this.material), mesh(stick, this.material)];
        this.root.add(mesh(light.dress(pedalShape(fine), grain), this.material));
        this.beater = mesh(light.dress(beaterShape(fine), grain), this.material);
        this.beater.position.set(0.04, AXLE[0], AXLE[1]);
        this.root.add(this.beater);
        this.ring = new THREE.Mesh(ringShape(), this.glow);
        this.ring.userData.ignoreRay = true;
        this.ring.renderOrder = 3;
        this.made.push(this.ring.geometry);
        this.root.add(this.ring);
        this.step(0);
      },
    ];
  }

  /** The next part, made; false when all are there. */
  more(): boolean {
    this.todo.shift()?.();
    return this.todo.length > 0;
  }

  /** The sticks back where the café has them. `place`: the kit's plan in the world. */
  rest(place: THREE.Matrix4): void {
    this.sticks.forEach((s, i) => {
      const [a, b] = LOOSE[i].map((p) => new THREE.Vector3(...p).applyMatrix4(place));
      const way = b.sub(a);
      const long = way.length();
      s.quaternion.setFromUnitVectors(_n.set(0, 0, 1), way.normalize());
      s.position.copy(a).addScaledVector(way, (long * STICK[1]) / (STICK[0] + STICK[1]));
    });
  }

  /** `part` was struck. */
  struck(part: Part, hard: number): void {
    const p = struckOf(part);
    if (part === 'bass') this.kick = 1;
    if (!p) return;
    if (p === this.on) this.flash = 1;
    const c = this.cymbals.find((e) => e.name === p);
    if (!c) return;
    // The edge where the stick lands goes down.
    const { mid, tip } = KIT_AT[p];
    const [dx, dz] = [tip[0] - mid[0], tip[2] - mid[2]];
    const d = Math.hypot(dx, dz) || 1;
    const by = ROCK[c.name][2] * hard * ROCK[c.name][0] * 2 * Math.PI;
    c.v[0] += (dz / d) * by;
    c.v[1] -= (dx / d) * by;
  }

  /** The ring round `part`; null: none. */
  round(part: Struck | null): void {
    if (part === this.on) return;
    this.on = part;
    this.lit *= 0.35;
    if (!part) return;
    const { mid, up, r, rim } = KIT_AT[part];
    _n.set(...up);
    this.ring.position.set(...mid).addScaledVector(_n, rim ? -rim + 0.008 : 0.009);
    this.ring.quaternion.setFromUnitVectors(_v.set(0, 1, 0), _n);
    this.ring.scale.set(r, 1, r);
  }

  /** The two hats: 0 shut to 1 open. */
  hats(open: number): void {
    this.open = open;
  }

  /** A frame of what moves by itself. */
  step(dt: number): void {
    this.lit += ((this.on ? 1 : 0) - this.lit) * (1 - Math.exp(-dt * 9));
    this.flash *= Math.exp(-dt * 7);
    this.glow.opacity = this.lit * (0.1 + 0.28 * this.flash);
    this.ring.visible = this.glow.opacity > 0.01;
    this.glow.color.copy(GLOW);
    this.kick = Math.max(0, this.kick - dt / 0.16);
    // Down on the skin at once, and back.
    this.beater.rotation.x = COCKED * (1 - Math.sin(Math.min(1, this.kick * 1.25) * Math.PI * 0.5) ** 2);
    for (const c of this.cymbals) {
      const [per, dies] = ROCK[c.name];
      const w = per * 2 * Math.PI;
      // In steps short enough for a slow frame.
      const n = Math.max(1, Math.ceil(dt / 0.02));
      for (let i = 0; i < n; i++) for (const k of [0, 1] as const) {
        c.v[k] += (-w * w * c.a[k] - 2 * dies * c.v[k]) * (dt / n);
        c.a[k] = Math.max(-0.6, Math.min(0.6, c.a[k] + c.v[k] * (dt / n)));
      }
      const [x, y, z] = KIT_AT[c.name].mid;
      const up = c.name === 'hat' ? SHUT - 0.022 + OPEN * this.open : 0;
      c.mesh.matrix.makeRotationFromEuler(_e.set(c.a[0], 0, c.a[1])).setPosition(x, y + up, z)
        .multiply(_t.makeTranslation(-x, -y + (c.name === 'hat' ? 0.022 : 0), -z)).multiply(c.to);
      c.mesh.matrixWorldNeedsUpdate = true;
    }
  }

  dispose(): void {
    for (const g of this.made) g.dispose();
    this.glow.dispose();
    this.material.dispose();
    this.palette.dispose();
    for (const s of this.sticks ?? []) s.removeFromParent();
    this.root.removeFromParent();
  }
}

/** A stick along z, held at 0: its tip ahead, thinner towards it, a bead at the end. */
function stickShape(fine: boolean): Shape {
  const s = new Shape();
  const [tip, end] = STICK;
  lathe(s, [[-end - 0.002, 0.0002], [-end, 0.0052], [-end + 0.004, 0.0072], [tip * 0.45, 0.0072], [tip - 0.02, 0.0036], [tip - 0.012, 0.0038], [tip - 0.006, 0.0056], [tip - 0.001, 0.0044], [tip + 0.0005, 0.0002]], fine ? 10 : 6, WOOD);
  return s;
}

/** The pedal under the bass drum: a plate your foot is on, its frame and axle. */
function pedalShape(fine: boolean): Shape {
  const s = new Shape();
  const bar = (a: readonly [number, number, number], b: readonly [number, number, number], r: number, made: number, sides = fine ? 8 : 5): void => {
    const one = new Shape();
    const long = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    lathe(one, [[0, 0.0002], [0, r], [long, r], [long, 0.0002]], sides, made);
    s.put(one, toward(a, b));
  };
  const X = 0.04;
  // The plate, its heel by the player, up to the axle; the foot board under it.
  const plate = new Shape();
  plate.box([-0.042, -0.004, 0], [0.042, 0.004, 0.24], STEEL);
  for (let i = 1; i < 6; i++) plate.box([-0.034, 0.004, 0.02 + i * 0.034], [0.034, 0.0062, 0.032 + i * 0.034], BLACK, 1, '-y');
  s.put(plate, new THREE.Matrix4().makeRotationX(0.21).setPosition(X, 0.066, 0.035));
  s.box([X - 0.05, 0.001, 0.2], [X + 0.05, 0.013, 0.31], BLACK, 0.8, '-y');
  for (const e of [-1, 1]) bar([X + e * 0.062, 0.002, AXLE[1]], [X + e * 0.062, AXLE[0] + 0.012, AXLE[1]], 0.0075, STEEL);
  bar([X - 0.07, AXLE[0], AXLE[1]], [X + 0.07, AXLE[0], AXLE[1]], 0.0055, STEEL);
  bar([X, 0.068, 0.04], [X, AXLE[0], AXLE[1] + 0.012], 0.004, STEEL);
  return s;
}

/** Its beater, hanging from the axle at 0: a rod up, and a felt head. */
function beaterShape(fine: boolean): Shape {
  const s = new Shape();
  const rod = new Shape();
  lathe(rod, [[-0.02, 0.0002], [-0.02, 0.0036], [BEATER + 0.012, 0.0036], [BEATER + 0.012, 0.0002]], fine ? 7 : 5, STEEL);
  s.put(rod, toward([0, 0, 0], [0, 1, 0]));
  const head = new Shape();
  lathe(head, [[-0.034, 0.0002], [-0.034, 0.016], [-0.028, 0.0205], [0.012, 0.0205], [0.018, 0.016], [0.018, 0.0002]], fine ? 12 : 7, FELT);
  s.put(head, new THREE.Matrix4().makeTranslation(0, BEATER, -0.036 + 0.002));
  return s;
}

/** A flat ring round 0, 1 m from its middle at its brightest, soft to both sides. */
function ringShape(): THREE.BufferGeometry {
  const N = 56;
  const rings = [[0.8, 0], [0.93, 1], [0.985, 0.7], [1.05, 0]];
  const p: number[] = [], c: number[] = [], ix: number[] = [];
  rings.forEach(([r, a], k) => {
    for (let i = 0; i <= N; i++) {
      const t = (i / N) * 2 * Math.PI;
      p.push(Math.cos(t) * r, 0, Math.sin(t) * r);
      c.push(1, 1, 1, a);
      if (k && i) {
        const [x, y] = [(k - 1) * (N + 1) + i, k * (N + 1) + i];
        ix.push(x - 1, x, y, x - 1, y, y - 1);
      }
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(c, 4));
  g.setIndex(ix);
  return g;
}

const _v = new THREE.Vector3();
const _n = new THREE.Vector3();
const _m = new THREE.Vector3();
const _e = new THREE.Euler();
const _t = new THREE.Matrix4();
