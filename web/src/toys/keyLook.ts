import * as THREE from 'three';
import { BACK, BLACK, DEEP, FRONT, HIGH, isBlack, keyAt, LOW, SHORT, TOP, WIDE } from './keyPose';
import { dressed, fed, LightRound, ours, palette, plainOf, Shape, type Stuff, type Uniforms } from './roomMade';
import { ROW } from './tunes';

/**
 * The keys of the keyboard on the Sparrenhof's stage (toys/keys.ts): sixty-one of them, each going down by itself, in the
 * place of the café's own white slab. While you play: a soft light on the key that comes next in the tune and on the one
 * under your hand, and behind the ten keys of the number row their numbers, where no hand covers them.
 */

const MADE: readonly Stuff[] = [['#dedcd4', 'gloss', 0.26, 0], ['#141416', 'gloss', 0.3, 0], ['#18191b', 'gloss', 0.42, 0], ['#7a1f22', 'cloth', 0.95, 0]];
const [WHITE, EBONY, CASE, FELT] = [0, 1, 2, 3];
/** m between two keys; a white key's rounded front edge; how much narrower a black key is on top, and further back at its front */
const GAP = 0.0016;
const EDGE = 0.0016;
const SLIM = 0.0021;
const SLOPE = 0.0055;
/** How wide a black key is, and how far each of them is off the middle between its neighbours (C# D# F# G# A#) */
const NARROW = 0.0148;
const OFF: Record<number, number> = { 1: -0.0018, 3: 0.0018, 6: -0.0024, 8: 0, 10: 0.0024 };
/** The case's top (tools/sparrenhof_things.py keyboard), and the panel and cheeks round the keys */
const DECK = 0.86;
const PANEL = 0.887;
/** s a key takes to go down, and to come back */
const DOWN = 0.028;
const UP = 0.07;
/** The light: on the next key of the tune, on the key under your hand; and its colours */
const NEXT = 0.72;
const HERE = 0.34;
const AMBER = new THREE.Color(0.46, 0.17, 0.012);
const PALE = new THREE.Color(0.5, 0.42, 0.28);
const MARK = new THREE.Color(0.2, 0.19, 0.17);
const LIT = new THREE.Color(0.85, 0.36, 0.03);

/** Of the café's own: its slab of keys and what is drawn on it. */
export const inKeys = (t: readonly THREE.Vector3[]): boolean => t.every((p) => Math.abs(p.x) < 0.4825 && p.y > 0.8525 && p.y < 0.878 && p.z > 0.0185 && p.z < 0.1465);

/** Made a part at a time (`more`), so that no frame waits for all of it. */
export class KeyLook {
  /** On the keyboard's own plan */
  readonly root = new THREE.Group();
  private readonly todo: (() => void)[];
  private readonly made: { dispose(): void }[] = [];
  private keys!: THREE.Mesh;
  /** Of each key: its first corner and how many, how far down it is and is to be (0 to 1) */
  private readonly of = new Map<number, { first: number; many: number; y: Float32Array; is: number; to: number }>();
  private next!: THREE.Mesh;
  private here!: THREE.Mesh;
  private marks!: THREE.Mesh;
  private on: { next: number | null; here: number | null; marks: boolean } = { next: null, here: null, marks: false };
  private lit = { next: 0, here: 0, marks: 0 };
  private clock = 0;

  /** `from`: the café's mesh its keyboard is part of; `to`: from it to the keyboard's plan. Null when it is no such mesh. */
  static on(from: THREE.Mesh, to: THREE.Matrix4): KeyLook | null {
    const u = fed(plainOf(from.material as THREE.Material));
    return u && from.geometry.attributes.lit && from.geometry.attributes.more ? new KeyLook(from, to, u) : null;
  }

  private constructor(from: THREE.Mesh, to: THREE.Matrix4, u: Uniforms) {
    const own = plainOf(from.material as THREE.Material);
    const fine = !(own as THREE.MeshBasicMaterial).isMeshBasicMaterial;
    const colours = palette(u, MADE);
    const material = ours(own, colours);
    this.made.push(colours, material);
    const grain = (u.spGrain.value as number) || 0.001;
    let light: LightRound;
    let above: Above;
    const shape = new Shape();
    this.todo = [
      () => {
        light = new LightRound(from.geometry, to, [0, 0.87, 0.06], 0.75);
        above = new Above(from.geometry, to);
      },
      () => {
        for (let n = LOW; n <= HIGH; n++) {
          const first = shape.c.length;
          (isBlack(n) ? ebony : ivory)(shape, n, fine);
          const many = shape.c.length - first;
          this.of.set(n, { first, many, y: Float32Array.from({ length: many }, (_, i) => shape.p[3 * (first + i) + 1]), is: 0, to: 0 });
        }
        surround(shape);
      },
      () => {
        const g = dressed(shape, grain, light.room, (i, lit, more) => {
          const [x, y, z] = [shape.n[3 * i], shape.n[3 * i + 1], shape.n[3 * i + 2]];
          // From the front there is only the curtain behind you to shine on a key: its edge has half of what its top has.
          if (y > 0.6) above.lay(shape.p[3 * i], shape.o[i] * (y > 0.9 ? 1 : 0.5), lit, more, 4 * i);
          else light.lay(x, y, z, shape.o[i], lit, more, 4 * i);
        });
        (g.attributes.position as THREE.BufferAttribute).setUsage(THREE.DynamicDrawUsage);
        this.keys = new THREE.Mesh(g, material);
        this.keys.castShadow = false;
        this.keys.receiveShadow = fine;
        this.keys.userData.ignoreRay = this.keys.userData.ours = true;
        this.made.push(g);
        this.root.add(this.keys);
      },
      () => {
        const patch = glow();
        const quad = (colour: THREE.Color): THREE.Mesh => {
          const m = new THREE.MeshBasicMaterial({ color: colour, vertexColors: true, transparent: true, opacity: 0, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
          const o = new THREE.Mesh(patch, m);
          o.userData.ignoreRay = o.userData.ours = true;
          o.renderOrder = 2;
          o.visible = false;
          this.made.push(m);
          this.root.add(o);
          return o;
        };
        this.made.push(patch);
        this.next = quad(AMBER);
        this.here = quad(PALE);
      },
      () => {
        const [g, map] = numbers();
        const m = new THREE.MeshBasicMaterial({ map, vertexColors: true, transparent: true, opacity: 0, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
        this.marks = new THREE.Mesh(g, m);
        this.marks.userData.ignoreRay = this.marks.userData.ours = true;
        this.marks.renderOrder = 3;
        this.marks.visible = false;
        this.made.push(g, map, m);
        this.root.add(this.marks);
      },
    ];
  }

  /** The next part, made; false when all are there. */
  more(): boolean {
    this.todo.shift()?.();
    return this.todo.length > 0;
  }

  /** Key `n` is down, or up again. */
  key(n: number, down: boolean): void {
    const k = this.of.get(n);
    if (k) k.to = down ? 1 : 0;
  }

  /** Every key up. */
  rest(): void {
    for (const k of this.of.values()) k.to = 0;
  }

  /** What is lit: the next key of the tune, the key under your hand; and whether the numbers show. */
  show(next: number | null, here: number | null, marks: boolean): void {
    // Moved on: it comes up anew on the next one, the same key twice too (`again`).
    if (next !== this.on.next) {
      this.lit.next = 0;
      const c = this.marks.geometry.attributes.color as THREE.BufferAttribute;
      ROW.forEach((n, i) => {
        const { r, g, b } = n === next ? LIT : MARK;
        for (let k = 0; k < 4; k++) c.setXYZ(4 * i + k, r, g, b);
      });
      c.needsUpdate = true;
    }
    if (here !== this.on.here) this.lit.here = Math.min(this.lit.here, 0.4);
    this.on = { next, here: here === next ? null : here, marks };
  }

  /** The key that comes next is the same once more: its light starts again. */
  again(): void {
    this.lit.next = 0;
  }

  /** A frame of what moves by itself. */
  step(dt: number): void {
    this.clock += dt;
    const pos = this.keys.geometry.attributes.position as THREE.BufferAttribute;
    const a = pos.array as Float32Array;
    for (const k of this.of.values()) {
      if (k.is === k.to) continue;
      k.is = k.to > k.is ? Math.min(k.to, k.is + dt / DOWN) : Math.max(k.to, k.is - dt / UP);
      for (let i = 0; i < k.many; i++) {
        const at = 3 * (k.first + i);
        a[at + 1] = k.y[i] - DEEP * k.is * (0.22 + (0.78 * (a[at + 2] - BACK)) / (FRONT - BACK));
      }
      pos.addUpdateRange(3 * k.first, 3 * k.many);
      pos.needsUpdate = true;
    }
    const e = (from: number, to: number, rate: number) => from + (to - from) * (1 - Math.exp(-dt * rate));
    this.lit.next = e(this.lit.next, this.on.next === null ? 0 : 1, 10);
    this.lit.here = e(this.lit.here, this.on.here === null ? 0 : 1, 12);
    this.lit.marks = e(this.lit.marks, this.on.marks ? 1 : 0, 6);
    // It breathes, slowly, so that the eye finds it.
    this.lay(this.next, this.on.next, NEXT * this.lit.next * (0.86 + 0.14 * Math.sin(this.clock * 4.2)));
    this.lay(this.here, this.on.here, HERE * this.lit.here);
    const m = this.marks.material as THREE.MeshBasicMaterial;
    m.opacity = 0.9 * this.lit.marks;
    this.marks.visible = m.opacity > 0.01;
  }

  private lay(o: THREE.Mesh, n: number | null, light: number): void {
    (o.material as THREE.MeshBasicMaterial).opacity = light;
    o.visible = n !== null && light > 0.01;
    if (n === null) return;
    const black = isBlack(n);
    const z = black ? SHORT - SLOPE : FRONT - EDGE;
    o.position.set(middle(n), (black ? BLACK : TOP) + 0.0003, BACK);
    o.scale.set(black ? NARROW - 2 * SLIM : WIDE - GAP, 1, z - BACK);
  }

  dispose(): void {
    for (const m of this.made) m.dispose();
    this.root.removeFromParent();
  }
}

/** The middle of key `n` as it is made: a black one is a little off. */
const middle = (n: number): number => keyAt(n) + (OFF[n % 12] ?? 0);

/** A white key: its top, a rounded front edge, its front and its sides (a neighbour that is down shows them). */
function ivory(s: Shape, n: number, fine: boolean): void {
  const [x0, x1] = [keyAt(n) - (WIDE - GAP) / 2, keyAt(n) + (WIDE - GAP) / 2];
  // Between the black ones less light comes in.
  const open = (z: number): number => (z < SHORT ? 0.74 : 1);
  const edge = fine ? EDGE : 0;
  const top = (z0: number, z1: number) => s.face([[x0, TOP, z1], [x1, TOP, z1], [x1, TOP, z0], [x0, TOP, z0]], [0, 1, 0], WHITE, (p) => (p[2] < SHORT + 0.001 ? open(p[2] - 0.002) : 1));
  top(BACK, SHORT);
  top(SHORT, FRONT - edge);
  if (fine) s.face([[x0, TOP - edge, FRONT], [x1, TOP - edge, FRONT], [x1, TOP, FRONT - edge], [x0, TOP, FRONT - edge]], [0, 0.7071, 0.7071], WHITE);
  s.face([[x0, DECK - 0.008, FRONT], [x1, DECK - 0.008, FRONT], [x1, TOP - edge, FRONT], [x0, TOP - edge, FRONT]], [0, 0.66, 0.75], WHITE);
  for (const [x, d] of [[x0, -1], [x1, 1]]) {
    const q = [[x, DECK - 0.008, FRONT], [x, DECK - 0.008, BACK], [x, TOP, BACK], [x, TOP, FRONT - edge]] as [number, number, number][];
    s.face(d > 0 ? q : [q[1], q[0], q[3], q[2]], [d, 0, 0], WHITE, 0.3);
  }
}

/** A black key: narrower on top, sloping at its front. */
function ebony(s: Shape, n: number): void {
  const x = middle(n);
  const [w, t] = [NARROW / 2, NARROW / 2 - SLIM];
  const [z, f] = [SHORT, SHORT - SLOPE];
  const y = DECK;
  s.face([[x - t, BLACK, f], [x + t, BLACK, f], [x + t, BLACK, BACK], [x - t, BLACK, BACK]], [0, 1, 0], EBONY);
  s.face([[x - w, y, z], [x + w, y, z], [x + t, BLACK, f], [x - t, BLACK, f]], [0, 0.25, 0.968], EBONY, 0.9);
  for (const d of [-1, 1]) {
    const q = [[x + d * w, y, z], [x + d * w, y, BACK], [x + d * t, BLACK, BACK], [x + d * t, BLACK, f]] as [number, number, number][];
    s.face(d > 0 ? q : [q[1], q[0], q[3], q[2]], [d * 0.97, 0.24, 0], EBONY, 0.7);
  }
}

/** Round the keys: the panel behind them, a cheek on each side, a strip of felt where they come out. */
function surround(s: Shape): void {
  const X = 0.4805;
  s.box([-0.515, DECK, -0.012], [0.515, PANEL, BACK - 0.0012], CASE, 1, '-y');
  for (const e of [-1, 1]) s.box([Math.min(e * X, e * 0.515), DECK, BACK - 0.0012], [Math.max(e * X, e * 0.515), PANEL - 0.004, FRONT + 0.003], CASE, 1, '-y -z');
  s.box([-X, TOP + 0.0004, BACK - 0.0012], [X, TOP + 0.0022, BACK + 0.0012], FELT, 0.7, '-y -z');
}

/** A soft patch of light, one by one (x -0.5 to 0.5, z 0 to 1): full at the front, gone at the back. */
function glow(): THREE.BufferGeometry {
  const zs = [0.12, 0.5, 0.96, 1], ax = [0, 0.75, 1, 0.55];
  const xs = [-0.5, -0.4, 0.4, 0.5], side = [0.35, 1, 1, 0.35];
  const p: number[] = [], c: number[] = [], ix: number[] = [];
  zs.forEach((z, k) => xs.forEach((x, i) => {
    p.push(x, 0, z);
    c.push(1, 1, 1, ax[k] * side[i]);
    if (!k || !i) return;
    const v = 4 * k + i;
    ix.push(v - 1, v, v - 4, v - 1, v - 4, v - 5);
  }));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(c, 4));
  g.setIndex(ix);
  return g;
}

/** What falls on the café's own keys from above, along the keyboard: on one end more than on the other. Of each stretch the brightest: the dark lines between its keys lie in their shade. */
class Above {
  private readonly at: readonly { x: number; v: number[] }[];

  constructor(g: THREE.BufferGeometry, to: THREE.Matrix4) {
    const { position: pos, normal, lit, more } = g.attributes as Record<string, THREE.BufferAttribute>;
    const bins = Array.from({ length: 12 }, () => ({ x: 0, v: [0, 0, 0, 0, 0, 0], most: 0 }));
    const p = new THREE.Vector3();
    const n = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      p.fromBufferAttribute(pos, i).applyMatrix4(to);
      if (!inKeys([p]) || n.fromBufferAttribute(normal, i).transformDirection(to).y < 0.9) continue;
      const b = bins[Math.min(11, Math.max(0, Math.floor((p.x / 0.965 + 0.5) * 12)))];
      const v = [0, 1, 2, 3].map((k) => (lit.array[i * lit.itemSize + k] / 255) ** 2);
      const all = v[0] + v[1] + v[2] + v[3];
      if (all <= b.most) continue;
      Object.assign(b, { x: p.x, most: all, v: [...v, ...[0, 1].map((k) => (more.array[i * more.itemSize + k] / 255) ** 2)] });
    }
    this.at = bins.filter((b) => b.most);
  }

  /** On a face at `x`, dimmed by `ao`: into the corner's bytes at `o`. */
  lay(x: number, ao: number, lit: Uint8Array, more: Uint8Array, o: number): void {
    const { at } = this;
    if (!at.length) return;
    const j = at.findIndex((b) => b.x > x);
    const b = at[j < 0 ? at.length - 1 : j];
    const a = at[j < 0 ? at.length - 1 : Math.max(0, j - 1)];
    const k = b.x > a.x ? Math.max(0, Math.min(1, (x - a.x) / (b.x - a.x))) : 0;
    for (let i = 0; i < 6; i++) {
      const byte = Math.min(255, Math.round(255 * Math.sqrt((a.v[i] + (b.v[i] - a.v[i]) * k) * ao)));
      if (i < 4) lit[o + i] = byte;
      else more[o + i - 4] = byte;
    }
  }
}

/** The number each key of the row has, on the strip behind it. */
function numbers(): [THREE.BufferGeometry, THREE.CanvasTexture] {
  const E = 64;
  const c = document.createElement('canvas');
  c.width = E * ROW.length;
  c.height = E;
  const d = c.getContext('2d')!;
  d.fillStyle = '#fff';
  d.font = `700 ${E * 0.98}px "Alegreya Sans", system-ui, sans-serif`;
  d.textAlign = 'center';
  d.textBaseline = 'alphabetic';
  const p: number[] = [], uv: number[] = [], ix: number[] = [];
  const [w, z0, z1] = [0.0118, -0.008, 0.0156];
  const y = PANEL + 0.0004;
  ROW.forEach((n, i) => {
    d.fillText(String((i + 1) % 10), E * (i + 0.5), E * 0.83);
    const x = keyAt(n);
    p.push(x - w, y, z1, x + w, y, z1, x + w, y, z0, x - w, y, z0);
    const [u0, u1] = [i / ROW.length, (i + 1) / ROW.length];
    uv.push(u0, 0, u1, 0, u1, 1, u0, 1);
    ix.push(4 * i, 4 * i + 1, 4 * i + 2, 4 * i, 4 * i + 2, 4 * i + 3);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(ROW.flatMap(() => [0, 1, 2, 3].flatMap(() => MARK.toArray())), 3));
  g.setIndex(ix);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return [g, map];
}
