import * as THREE from 'three';
import { inRow, RADIUS, ROWS } from './partyShade';
import { dressed, fed, lathe, LightRound, lifted, near, ours, palette, plainOf, Shape, toward, type Stuff, type Uniforms } from './roomMade';

/**
 * What there is to see of the party's switch in the Sparrenhof's hall (toys/party.ts), hung up by the game: a painted iron
 * box on the wall with a long lever at its side and a small lamp over it, and a mirror ball that turns, in the place of the
 * café's own, which can't. Drawn with the café's own material: its light, and the room in what shines (toys/roomMade.ts).
 */

const MADE: readonly Stuff[] = [
  ['#35493f', 'paint', 0.46, 0], ['#d3d6d8', 'metal', 0.24, 1], ['#a32a22', 'gloss', 0.22, 0], ['#1b1b1d', 'paint', 0.5, 0], ['#ff9a35', 'lamp', 0.4, 0], ['#3a2c1c', 'gloss', 0.3, 0],
  ['#ccd3d6', 'mirror', 0.05, 1], ['#26282b', 'metal', 0.5, 1],
];
const [BOX, STEEL, KNOB, DARK, LIT, OUT, MIRROR, CORE] = [0, 1, 2, 3, 4, 5, 6, 7];

/** The box: half as wide and high, how far it comes out of the wall, its edges broken (m) */
const HALF = [0.078, 0.118] as const;
const DEEP = 0.074;
const EDGE = 0.009;
/** The lever: where it turns (beside the box), how long it is, its knob; how it stands when it is off and on (rad up from straight out) */
const PIVOT = [0.094, -0.012, 0.045] as const;
const LONG = 0.185;
const BALL = 0.0215;
const UP = 0.98;
const DOWN = -0.82;
const angleOf = (k: number): number => UP + (DOWN - UP) * k;
/** The lamp over the box */
const LAMP = [0, 0.152, 0.03] as const;

/** Where the lever's knob is, `k` over (0 off, 1 on), on the switch's plan (x to the right, y up from its middle, z out of the wall). */
export const knobAt = (k: number, out: THREE.Vector3): THREE.Vector3 => out.set(PIVOT[0], PIVOT[1] + LONG * Math.sin(angleOf(k)), PIVOT[2] + LONG * Math.cos(angleOf(k)));

/** Of the café's own ball: its mirrors, not the cap it hangs from (nor the garland of the winter months beside it); its middle at the plan's. */
export const inBall = (t: readonly THREE.Vector3[]): boolean => t.every((p) => Math.abs(p.length() - RADIUS) < 0.003) && t.some((p) => Math.hypot(p.x, p.z) > 0.032);

/** A painted iron box with broken edges, its back at the wall. */
function box(s: Shape): void {
  const [w, h] = HALF, [a, b] = [w - EDGE, h - EDGE], z = DEEP, y = DEEP - EDGE;
  s.face([[-a, -b, z], [a, -b, z], [a, b, z], [-a, b, z]], [0, 0, 1], BOX);
  const r = Math.SQRT1_2;
  s.face([[a, -b, z], [w, -b, y], [w, b, y], [a, b, z]], [r, 0, r], BOX);
  s.face([[-w, -b, y], [-a, -b, z], [-a, b, z], [-w, b, y]], [-r, 0, r], BOX);
  s.face([[-a, b, z], [a, b, z], [a, h, y], [-a, h, y]], [0, r, r], BOX);
  s.face([[-a, -h, y], [a, -h, y], [a, -b, z], [-a, -b, z]], [0, -r, r], BOX);
  for (const [x, k] of [[w, 1], [-w, -1]] as const) {
    s.face(k > 0 ? [[x, -b, y], [x, -b, 0], [x, b, 0], [x, b, y]] : [[x, -b, 0], [x, -b, y], [x, b, y], [x, b, 0]], [k, 0, 0], BOX, 0.8);
    // The corners between them.
    for (const [q, j] of [[b, 1], [-b, -1]] as const) {
      const [p0, p1, p2] = [[x, q, y], [k * a, q, z], [k * a, j * h, y]] as [number, number, number][];
      s.face(k * j > 0 ? [p0, p2, p1] : [p0, p1, p2], [k * 0.577, j * 0.577, 0.577], BOX);
      const side: [number, number, number][] = [[x, q, 0], [x, q, y], [k * a, j * h, y], [k * a, j * h, 0]];
      s.face(k * j > 0 ? side : side.reverse(), [k * r, j * r, 0], BOX, 0.8);
    }
  }
  s.face([[-a, h, y], [a, h, y], [a, h, 0], [-a, h, 0]], [0, 1, 0], BOX, 0.8);
  s.face([[-a, -h, 0], [a, -h, 0], [a, -h, y], [-a, -h, y]], [0, -1, 0], BOX, 0.7);
  // Its lid: a seam round it, and four screws.
  const lid = 0.0012, [c, d] = [a - 0.008, b - 0.008];
  for (const [x0, y0, x1, y1] of [[-c, -d, c, -d + 0.0022], [-c, d - 0.0022, c, d], [-c, -d, -c + 0.0022, d], [c - 0.0022, -d, c, d]]) s.face([[x0, y0, z + lid * 0.3], [x1, y0, z + lid * 0.3], [x1, y1, z + lid * 0.3], [x0, y1, z + lid * 0.3]], [0, 0, 1], DARK, 0.5);
  for (const [x, q] of [[c - 0.012, d - 0.012], [-c + 0.012, d - 0.012], [c - 0.012, -d + 0.012], [-c + 0.012, -d + 0.012]]) {
    const screw = new Shape();
    lathe(screw, [[0, 0.0052], [0.0022, 0.0046], [0.0032, 0]], 10, STEEL);
    s.take(screw, x, q, z);
  }
}

/** Made a part at a time (`more`), so that no frame waits for all of it. */
export class PartyLook {
  /** On the switch's own plan, on the wall */
  readonly root = new THREE.Group();
  /** Both of them, until they hang in their places */
  readonly all = new THREE.Group();
  /** The mirror ball: at its middle, turning */
  readonly ball: THREE.Mesh;
  private readonly todo: (() => void)[];
  private readonly made: { dispose(): void }[] = [];
  private lever: THREE.Mesh | null = null;
  private readonly colours: THREE.DataTexture;
  /** The lamp's glass in the colours, lit and not */
  private readonly glass: readonly (readonly [Uint8Array, Uint8Array])[];
  private on: boolean | null = null;

  /** `from`: the café's mesh the ball is part of; `to`: from it to the switch's plan, `mid`: to the ball's. Null when it is no such mesh. */
  static on(from: THREE.Mesh, to: THREE.Matrix4, mid: THREE.Matrix4): PartyLook | null {
    const u = fed(plainOf(from.material as THREE.Material));
    return u && from.geometry.attributes.lit && from.geometry.attributes.more ? new PartyLook(from, to, mid, u) : null;
  }

  private constructor(from: THREE.Mesh, to: THREE.Matrix4, mid: THREE.Matrix4, u: Uniforms) {
    const own = plainOf(from.material as THREE.Material);
    const fine = !(own as THREE.MeshBasicMaterial).isMeshBasicMaterial;
    this.colours = palette(u, MADE);
    const bytes = this.colours.image.data as Uint8Array;
    this.glass = [OUT, LIT].map((i) => [bytes.slice(4 * i, 4 * i + 4), bytes.slice(4 * (256 + i), 4 * (256 + i) + 4)] as const);
    this.turnOn(false);
    const material = ours(own, this.colours);
    this.made.push(this.colours, material);
    const grain = (u.spGrain.value as number) || 0.001;
    this.ball = new THREE.Mesh(new THREE.BufferGeometry(), material);
    this.ball.visible = false;
    this.all.add(this.root, this.ball);
    const mesh = (g: THREE.BufferGeometry, m: THREE.Mesh = new THREE.Mesh(g, material)): THREE.Mesh => {
      m.geometry = g;
      m.receiveShadow = fine;
      m.userData.ignoreRay = m.userData.ours = true;
      this.made.push(g);
      return m;
    };
    this.todo = [
      () => {
        const light = new LightRound(from.geometry, to, [0, 0, 0.1], 1.6);
        const s = new Shape();
        box(s);
        // Up the wall to the beams, in a pipe with its clips; the lamp on a stem out of it.
        const pipe = new Shape();
        lathe(pipe, [[0, 0.0085], [1.285, 0.0085]], 9, BOX);
        s.put(pipe, toward([-0.04, HALF[1] - 0.004, 0.014], [-0.04, 2, 0.014]));
        for (const y of [0.32, 0.76, 1.2]) s.box([-0.058, y, 0], [-0.022, y + 0.014, 0.025], STEEL);
        const lamp = new Shape();
        lathe(lamp, [[0, 0.019], [0.014, 0.019], [0.016, 0.0145]], 16, STEEL);
        lathe(lamp, [[0.016, 0.0145], [0.026, 0.0125], [0.033, 0.0075], [0.036, 0]], 14, LIT);
        s.box([-0.012, HALF[1] - 0.004, 0.018], [0.012, LAMP[1] + 0.01, LAMP[2]], BOX);
        s.put(lamp, new THREE.Matrix4().makeTranslation(...LAMP));
        // The lever's bearing on the box's side.
        const hub = new Shape();
        lathe(hub, [[HALF[0] - 0.001, 0.021], [HALF[0] + 0.008, 0.021], [HALF[0] + 0.011, 0.017], [HALF[0] + 0.011, 0]], 18, STEEL);
        s.put(hub, toward([0, PIVOT[1], PIVOT[2]], [1, PIVOT[1], PIVOT[2]]));
        this.root.add(mesh(light.dress(s, grain)));
        const l = new Shape();
        const arm = new Shape();
        lathe(arm, [[0, 0.0155], [0.001, 0.0155]], 16, STEEL);
        const wide = 0.006;
        l.put(arm, toward([wide, 0, 0], [2, 0, 0]));
        const rod = new Shape();
        lathe(rod, [[0, 0.0078], [LONG - BALL, 0.006]], 10, STEEL);
        l.take(rod, 0, 0, 0);
        const knob = new Shape();
        const rings = fine ? 9 : 6;
        lathe(knob, Array.from({ length: rings + 1 }, (_, i): [number, number] => [LONG - BALL * Math.cos((i / rings) * Math.PI), Math.max(0.0001, BALL * Math.sin((i / rings) * Math.PI))]), fine ? 16 : 10, KNOB);
        l.take(knob, 0, 0, 0);
        this.lever = mesh(light.dress(l, grain));
        this.lever.position.set(...PIVOT);
        this.root.add(this.lever);
        this.pull(0);
      },
      () => {
        if (!fine) return;
        // Small flat mirrors on a dark ball, each as lit as the café's own nearest one.
        const old = lifted(from, mid, near(from, mid, [0, 0, 0], RADIUS + 0.02), inBall);
        const light = old && new LightRound(old, new THREE.Matrix4().copy(mid), [0, 0, 0], 1);
        old?.dispose();
        if (!light) return;
        const s = new Shape();
        const p = (lat: number, a: number, r: number): [number, number, number] => [r * Math.cos(lat) * Math.cos(a), r * Math.sin(lat), r * Math.cos(lat) * Math.sin(a)];
        for (let i = 0; i < ROWS; i++) {
          const [lo, hi] = [i, i + 1].map((k) => (k / ROWS - 0.5) * Math.PI + (k === i ? 0.006 : -0.006));
          const n = inRow(i);
          for (let j = 0; j < n; j++) {
            const [b0, b1] = [(j + 0.045) / n, (j + 0.955) / n].map((k) => k * 2 * Math.PI);
            const mid_ = p((lo + hi) / 2, (b0 + b1) / 2, 1);
            s.face([p(lo, b1, RADIUS), p(lo, b0, RADIUS), p(hi, b0, RADIUS), p(hi, b1, RADIUS)], mid_, MIRROR);
          }
        }
        const core = new Shape();
        lathe(core, Array.from({ length: 13 }, (_, i): [number, number] => [-(RADIUS - 0.004) * Math.cos((i / 12) * Math.PI), Math.max(0.0001, (RADIUS - 0.004) * Math.sin((i / 12) * Math.PI))]), 20, CORE);
        s.put(core, toward([0, 0, 0], [0, 1, 0]));
        mesh(dressed(s, grain, light.room, (i, lit, more) => light.lay(s.n[3 * i], s.n[3 * i + 1], s.n[3 * i + 2], s.o[i], lit, more, 4 * i)), this.ball);
        this.ball.visible = true;
      },
    ];
  }

  /** The next part, made; false when all are there. */
  more(): boolean {
    this.todo.shift()?.();
    return this.todo.length > 0;
  }

  /** The lever: 0 up (off) to 1 down (on). */
  pull(k: number): void {
    if (this.lever) this.lever.rotation.x = -angleOf(k);
  }

  /** The lamp over the box, lit or not. */
  turnOn(on: boolean): void {
    if (on === this.on) return;
    this.on = on;
    const to = this.colours.image.data as Uint8Array, [colour, rough] = this.glass[on ? 1 : 0];
    to.set(colour, 4 * LIT);
    to.set(rough, 4 * (256 + LIT));
    this.colours.needsUpdate = true;
  }

  dispose(): void {
    for (const m of this.made) m.dispose();
    this.root.removeFromParent();
    this.ball.removeFromParent();
  }
}
