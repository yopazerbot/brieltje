import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { bar, box, part } from './gardenProps';
import { ballSprigs } from './hedgeCards';
import { reflectionSkips } from './reflections';
import { BOARD, CUT, DRAWN, GAMES, MURAL, random, TILES, yardGames, yardSheet, type Rect } from './schoolYardArt';
import { snowy } from './snowCover';

/**
 * Signs of children at the school (tools/school.py builds it, and leaves the playground nearly bare): crayon pictures and paper
 * snowflakes on the windows, a chalkboard, a clock, school bags by a door, box balls in pots, a painted road and a
 * caterpillar of numbers on the concrete, and by the shed scooters, a cage of balls and a mural of painted hands.
 * All of it is made up. Medium and up (a phone never fetches this file; hidden on Low), drawn within REACH metres.
 *
 * Not walked against, as the back gardens' things (world/gardenProps.ts): the football's own list of what stands in its
 * way is the same on every preset (shared/ball.mjs), so what is here keeps to the walls.
 *
 * Two frames, as the builder has them: along the long block's wall (x along it from the street, z into the building, so
 * the yard is at -z) and along the pavilion's (x along it, z out into the yard).
 */
const REACH = 150;
const LONG = { at: [475.4, -796.68], to: [481.64, -840.06] } as const;
const PAVILION = { at: [452.56, -810.06], to: [455.68, -830.85], deep: 6.85, from: 3.4, long: 21.02 } as const;
/** The windows' middles along each wall (tools/school.py), their width, foot and head; the long wall's from past the hall (world/lanHall.ts), whose windows have nothing of the children's */
const LONG_WINDOWS = { at: [28.8, 32.2, 35.6, 41.2], half: 1.2, low: 1.35, high: 2.6 };
const PAVILION_WINDOWS = { at: [2.1, 4.9, 7.7, 12.8, 15.6], half: 1, low: 0.8, high: 2.2 };
/** How far the panes lie back in the wall, less a hair */
const PANE = 0.152;

type Ground = (x: number, z: number) => number;

/** A flat picture w by h, its middle at (x, y, z), facing +z or (`back`) -z, turned by `turn` in its plane. */
function picture(r: Rect, w: number, h: number, [x, y, z]: [number, number, number], back: boolean, turn = 0): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(w, h);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) ? r[2] : r[0], uv.getY(i) ? r[3] : r[1]);
  g.rotateZ(turn);
  if (back) g.rotateY(Math.PI);
  return g.translate(x, y, z);
}

/** One to three things on each half of each window, the same on every visit. */
function onWindows(w: typeof LONG_WINDOWS, z: number, back: boolean, seed: number): THREE.BufferGeometry[] {
  const r = random(seed);
  const out: THREE.BufferGeometry[] = [];
  for (const at of w.at) {
    if (r() < 0.12) continue; // a bare one now and then
    const mine = DRAWN.map((t) => [r(), t]).sort((a, b) => a[0] - b[0]); // no drawing twice on a window
    const cut = r() < 0.55; // snowflakes and stars, or a class's crayon pictures in a row
    for (const side of [-1, 1]) {
      const n = cut ? 1 + Math.floor(r() * 3) : 2;
      for (let k = 0; k < n; k++) {
        const x = at + side * (0.22 + ((k + 0.5) / n) * (w.half - 0.34));
        const tile = cut ? CUT[Math.floor(r() * CUT.length)] : mine.pop()![1];
        const size = cut ? 0.24 + r() * 0.14 : 0.4;
        const y = cut ? w.low + 0.25 + r() * (w.high - w.low - 0.55) : w.low + 0.42 + (r() - 0.5) * 0.06;
        out.push(picture(TILES[tile], size, size, [x, y, z], back, (r() - 0.5) * (cut ? 0.9 : 0.09)));
      }
    }
  }
  return out;
}

const put = (parts: THREE.BufferGeometry[], x: number, y: number, z: number, turn: number, lean = 0): THREE.BufferGeometry =>
  mergeGeometries(parts).applyMatrix4(new THREE.Matrix4().makeRotationX(lean)).applyMatrix4(new THREE.Matrix4().makeRotationY(turn).setPosition(x, y, z));

/** A child's scooter along x, standing on y 0. */
function scooter(colour: string): THREE.BufferGeometry[] {
  const wheel = (x: number) => part(new THREE.TorusGeometry(0.075, 0.022, 6, 14), '#1d1e20', new THREE.Matrix4().makeTranslation(x, 0.097, 0));
  return [
    wheel(-0.33), wheel(0.33),
    box(0.44, 0.03, 0.11, [-0.05, 0.1, 0], colour),
    box(0.4, 0.004, 0.09, [-0.05, 0.117, 0], '#26282a'), // the grip
    bar([0.17, 0.1, 0], [0.29, 0.2, 0], 0.035, colour),
    bar([0.33, 0.1, 0], [0.24, 0.74, 0], 0.03, '#9a9ea2', true),
    bar([0.24, 0.74, -0.17], [0.24, 0.74, 0.17], 0.026, '#9a9ea2', true),
    bar([0.24, 0.74, -0.18], [0.24, 0.74, -0.1], 0.036, colour, true),
    bar([0.24, 0.74, 0.1], [0.24, 0.74, 0.18], 0.036, colour, true),
  ];
}

/** A school bag, its back to z 0, its front to -z. */
function bag(colour: string, trim: string): THREE.BufferGeometry[] {
  const soft = (w: number, h: number, d: number, at: [number, number, number], c: string) => part(new RoundedBoxGeometry(w, h, d, 3, Math.min(w, h, d) * 0.38), c, new THREE.Matrix4().makeTranslation(...at));
  return [
    soft(0.27, 0.36, 0.15, [0, 0.18, -0.085], colour),
    soft(0.215, 0.17, 0.07, [0, 0.115, -0.165], colour), // the front pocket
    box(0.2, 0.012, 0.012, [0, 0.185, -0.2], trim), // its zip
    box(0.24, 0.014, 0.01, [0, 0.285, -0.161], trim),
    box(0.05, 0.03, 0.006, [0, 0.12, -0.203], '#c9ccd0'), // a strip that shines in headlights
    bar([-0.08, 0.35, -0.04], [-0.1, 0.03, -0.005], 0.032, '#24272b'), // the straps
    bar([0.08, 0.35, -0.04], [0.1, 0.03, -0.005], 0.032, '#24272b'),
    part(new THREE.TorusGeometry(0.035, 0.008, 5, 10, Math.PI), '#24272b', new THREE.Matrix4().makeTranslation(0, 0.352, -0.07)),
  ];
}

/** A cage of balls, 1.1 m along x. */
function balls(r: () => number): THREE.BufferGeometry[] {
  const out: THREE.BufferGeometry[] = [];
  const [w, h, d] = [0.55, 0.72, 0.3];
  for (const x of [-w, w]) for (const z of [-d, d]) out.push(bar([x, 0, z], [x, h, z], 0.03, '#7f858a'));
  for (const y of [0.1, h]) {
    for (const z of [-d, d]) out.push(bar([-w, y, z], [w, y, z], 0.025, '#7f858a'));
    for (const x of [-w, w]) out.push(bar([x, y, -d], [x, y, d], 0.025, '#7f858a'));
  }
  for (let k = 1; k < 9; k++) for (const z of [-d, d]) out.push(bar([-w + (k * w) / 4.5, 0.1, z], [-w + (k * w) / 4.5, h, z], 0.008, '#8b9196'));
  for (let k = 0; k < 11; k++) {
    const low = k < 7;
    const size = 0.1 + r() * 0.025;
    const x = low ? -0.42 + ((k % 4) + (k > 3 ? 0.5 : 0)) * 0.24 : -0.33 + (k - 7) * 0.22;
    out.push(part(new THREE.SphereGeometry(size, 14, 10), ['#c4472f', '#e0b23a', '#3f78b4', '#e8e4da', '#57985a', '#d2763a'][k % 6],
      new THREE.Matrix4().makeTranslation(x, low ? 0.22 : 0.4, low ? (k > 3 ? 0.12 : -0.12) : (r() - 0.5) * 0.12)));
  }
  return out;
}

class SchoolYard {
  readonly group = new THREE.Group();
  private middle = new THREE.Vector3();

  /** `groundAt`: the relief's height on the map. */
  build(groundAt: Ground, winter: boolean): void {
    if (this.group.children.length) return;
    const long = this.frame(LONG.at, LONG.to);
    const [px, pz] = this.unit(PAVILION.at, PAVILION.to);
    // The pavilion's wall on the yard: its line moved out by the building's depth, from past its glass entrance.
    const start: [number, number] = [PAVILION.at[0] + px * PAVILION.from - pz * PAVILION.deep, PAVILION.at[1] + pz * PAVILION.from + px * PAVILION.deep];
    const pavilion = this.frame(start, [start[0] + px, start[1] + pz]);
    this.group.add(long, pavilion);
    // Each wall's own zero, as the builder has it: the ground's mean along it and 4 cm.
    const mean = (f: THREE.Object3D, from: number, to: number, n: number, z: number) => {
      let s = 0;
      for (let i = 0; i < n; i++) s += this.ground(f, from + ((to - from) * i) / (n - 1), z, groundAt);
      return s / n + 0.04;
    };
    const base = mean(long, 3, 42.83, 8, -0.3);
    const low = mean(pavilion, 1 - PAVILION.from, PAVILION.long - 1 - PAVILION.from, 6, 0.3);
    const yard = (x: number, z: number) => this.ground(long, x, z, groundAt) + 0.03; // the concrete lies 3 cm over the relief
    const sheet = yardSheet(winter);
    const pasted = new THREE.MeshStandardMaterial({ map: sheet, alphaTest: 0.5, roughness: 0.95, color: '#d8d8d8' });
    const things = snowy(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62 }));
    const r = random(9071);

    // The long block: the windows, the board between two of them, the clock over the door, bags beside it.
    const flat = onWindows(LONG_WINDOWS, PANE, true, 311);
    flat.push(picture(BOARD, 0.8, 0.8, [8.7, 1.2, -0.045], true));
    const shed = 32.0; // the shed's wall across the yard's end
    const mural = picture(MURAL, 3.1, 1.95, [0, 0, 0], false).rotateY(-Math.PI / 2).translate(shed, yard(shed, -15.4) + 1.2, -15.4);
    flat.push(mural);
    this.lift(flat, base, mural);
    this.add(long, mergeGeometries(flat), pasted);
    const solid: THREE.BufferGeometry[] = [];
    const wall = (g: THREE.BufferGeometry) => solid.push(g.translate(0, base, 0));
    for (const [w, h, x, y] of [[0.9, 0.05, 8.7, 1.62], [0.9, 0.05, 8.7, 0.78], [0.05, 0.89, 8.27, 1.2], [0.05, 0.89, 9.13, 1.2]]) wall(box(w, h, 0.06, [x, y, -0.03], '#8a6a48'));
    wall(box(0.8, 0.8, 0.03, [8.7, 1.2, -0.02], '#28332f'));
    const round = (radius: number, deep: number, z: number, colour: string) => part(new THREE.CylinderGeometry(radius, radius, deep, 28).rotateX(Math.PI / 2), colour, new THREE.Matrix4().makeTranslation(20.1, 2.95, z));
    wall(round(0.23, 0.07, -0.035, '#2c2f33'));
    wall(round(0.205, 0.074, -0.035, '#f0eee6'));
    for (let k = 0; k < 12; k++) {
      const a = (k * Math.PI) / 6;
      wall(bar([20.1 + Math.sin(a) * 0.16, 2.95 + Math.cos(a) * 0.16, -0.075], [20.1 + Math.sin(a) * 0.185, 2.95 + Math.cos(a) * 0.185, -0.075], 0.012, '#26282b'));
    }
    wall(bar([20.1, 2.95, -0.077], [20.1 + 0.09, 2.95 + 0.05, -0.077], 0.018, '#26282b'));
    wall(bar([20.1, 2.95, -0.079], [20.1 + 0.02, 2.95 + 0.155, -0.079], 0.012, '#26282b'));
    [['#2f5f94', '#d8a636'], ['#a83a4c', '#e2dccd'], ['#3f7a55', '#20262a'], ['#5a4a86', '#d98a3a'], ['#2b2f36', '#4f9fc0']].forEach(([c, trim], k) => {
      const x = k < 3 ? 11.78 + k * 0.33 : 14.1 + (k - 3) * 0.38;
      solid.push(put(bag(c, trim), x, yard(x, -0.1), -0.02, (r() - 0.5) * 0.3, 0.1));
    });
    // By the shed, under the mural
    ['#b8402f', '#2f6fa8', '#d9a62e', '#4d8f52'].forEach((c, k) => {
      const z = -17.0 + k * 0.42;
      solid.push(put(scooter(c), shed - 0.55, yard(shed - 0.5, z), z, (r() - 0.5) * 0.14, 0.16));
    });
    solid.push(put(balls(r), shed - 0.5, yard(shed - 0.5, -13.9), -13.9, Math.PI / 2));
    // Pots by the doors
    const pots: [number, number][] = [[24.65, -0.42], [27.15, -0.42], [37.2, -0.42], [39.6, -0.42]];
    for (const [x, z] of pots) {
      const y = yard(x, z);
      solid.push(part(new THREE.CylinderGeometry(0.23, 0.17, 0.4, 18), '#6a6d70', new THREE.Matrix4().makeTranslation(x, y + 0.2, z)));
      solid.push(part(new THREE.CylinderGeometry(0.205, 0.205, 0.02, 18), '#2d231b', new THREE.Matrix4().makeTranslation(x, y + 0.395, z)));
      solid.push(part(new THREE.SphereGeometry(0.2, 12, 9), '#171d10', new THREE.Matrix4().makeTranslation(x, y + 0.6, z)));
    }
    this.add(long, mergeGeometries(solid), things).castShadow = true;
    const sprigs = ballSprigs();
    const green = new THREE.InstancedMesh(sprigs.geometry, sprigs.material, pots.length);
    const m = new THREE.Matrix4();
    pots.forEach(([x, z], i) => green.setMatrixAt(i, m.makeScale(0.25, 0.25, 0.25).setPosition(x, yard(x, z) + 0.6, z)));
    green.computeBoundingSphere();
    this.finish(green);
    long.add(green);

    // The painted games, laid over the relief
    const paint = new THREE.PlaneGeometry(GAMES.long, GAMES.wide, 40, 14).rotateX(-Math.PI / 2).translate(3 + GAMES.long / 2, 0, -5.2 - GAMES.wide / 2);
    const p = paint.attributes.position;
    for (let i = 0; i < p.count; i++) p.setY(i, yard(p.getX(i), p.getZ(i)) + 0.016);
    paint.computeVertexNormals();
    const games = new THREE.MeshStandardMaterial({ map: yardGames(), transparent: true, depthWrite: false, roughness: 0.9, opacity: 0.7, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    this.add(long, paint, snowy(games)).renderOrder = 1;

    // The pavilion's windows
    const theirs = onWindows(PAVILION_WINDOWS, -PANE, false, 877);
    this.lift(theirs, low);
    this.add(pavilion, mergeGeometries(theirs), pasted);

    this.middle.set(16, base, -9).applyMatrix4(long.matrix);
    this.group.name = 'school yard';
    reflectionSkips.objects.add(this.group); // not in the reflections (world/reflections.ts)
  }

  update(eye: THREE.Vector3, low: boolean): void {
    this.group.visible = !low && eye.distanceTo(this.middle) < REACH;
  }

  private unit(a: readonly [number, number], b: readonly [number, number]): [number, number] {
    const n = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return [(b[0] - a[0]) / n, (b[1] - a[1]) / n];
  }

  /** A frame on the map with x from a to b; its heights are the map's. */
  private frame(a: readonly [number, number], b: readonly [number, number]): THREE.Group {
    const [x, z] = this.unit(a, b);
    const g = new THREE.Group();
    g.position.set(a[0], 0, a[1]);
    g.rotation.y = Math.atan2(-z, x);
    g.updateMatrix();
    return g;
  }

  private ground(f: THREE.Object3D, x: number, z: number, groundAt: Ground): number {
    const v = new THREE.Vector3(x, 0, z).applyMatrix4(f.matrix);
    return groundAt(v.x, v.z);
  }

  private lift(list: THREE.BufferGeometry[], by: number, but?: THREE.BufferGeometry): void {
    for (const g of list) if (g !== but) g.translate(0, by, 0);
  }

  private add(to: THREE.Object3D, g: THREE.BufferGeometry, m: THREE.Material): THREE.Mesh {
    const mesh = new THREE.Mesh(g, m);
    this.finish(mesh);
    to.add(mesh);
    return mesh;
  }

  private finish(mesh: THREE.Mesh): void {
    mesh.receiveShadow = true;
    mesh.userData.ignoreRay = true;
    mesh.raycast = () => {};
  }
}

export const schoolYard = new SchoolYard();
