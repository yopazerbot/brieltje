import * as THREE from 'three';

/**
 * The light of a quad's lamps on the ground (world/carLights.ts). A car's is a flat shape that tilts with the car: right on
 * a road. Over the track's rolls and banks the ground came up through it and cut it off, in straight edges with square
 * corners right under the front wheel (seen on film, 26 Dec 2026). This one lies on the ground as it is, wide as the beam
 * is there, and starts at the bumper. A slope that faces the lamps takes more of it, one that turns away less, and what lies
 * behind a crest next to none. The same material as the cars' own, so no program of its own; one draw call while lit.
 */

/** Rows ahead (closer together near the quad) and columns across it. */
const ROWS = 40, COLS = 10;
/** m it lies over the ground, and how much nearer to the eye it is drawn: a part of the way there, so at the same place on the screen but before a lip or a heap of leaves that stands a little higher than it. */
const LIFT = 0.05, NEARER = 0.03;
/** The ground's height is asked for once per spot of a grid this wide (m), and kept for the last SPOTS x SPOTS of them. */
const GRID = 0.4, SPOTS = 64;
/** The lamps' height over the ground (m), the most a slope takes of what the flat does, and what is left behind a crest. */
const LAMP = 0.7, MOST = 1.5, BEHIND = 0.06;

/** How high the ground is at (x, z), for a car at height `y`. */
export type Ground = (x: number, z: number, y: number) => number;

/** The ground's heights round a car, asked for once and kept. */
export class Heights {
  private at = new Float32Array(SPOTS * SPOTS);
  private of = new Int32Array(SPOTS * SPOTS * 2).fill(0x7fffffff);
  asked = 0;

  constructor(private ground: Ground) {}

  private spot(i: number, k: number, y: number): number {
    const n = (i & (SPOTS - 1)) + (k & (SPOTS - 1)) * SPOTS;
    if (this.of[n * 2] !== i || this.of[n * 2 + 1] !== k) {
      this.of[n * 2] = i;
      this.of[n * 2 + 1] = k;
      this.at[n] = this.ground(i * GRID, k * GRID, y);
      this.asked++;
    }
    return this.at[n];
  }

  get(x: number, z: number, y: number): number {
    const u = x / GRID, w = z / GRID, i = Math.floor(u), k = Math.floor(w), a = u - i, b = w - k;
    return (this.spot(i, k, y) * (1 - a) + this.spot(i + 1, k, y) * a) * (1 - b) + (this.spot(i, k + 1, y) * (1 - a) + this.spot(i + 1, k + 1, y) * a) * b;
  }
}

export class LampBeam {
  readonly mesh: THREE.InstancedMesh;
  private at: THREE.BufferAttribute;
  private bright: THREE.BufferAttribute;
  private heights: Heights;

  /** `wide` m at its far end, `long` m; `material`: the cars' pools' (it reads the beam from the uv: across, and along from the nose). */
  constructor(material: THREE.Material, private wide: number, private long: number, ground: Ground) {
    this.heights = new Heights(ground);
    const uv: number[] = [], index: number[] = [];
    for (let r = 0; r <= ROWS; r++) for (let c = 0; c <= COLS; c++) uv.push(0.5 + (c / COLS - 0.5) * LampBeam.width(r), LampBeam.along(r));
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      const i = r * (COLS + 1) + c, j = i + COLS + 1;
      index.push(i, i + 1, j, i + 1, j + 1, j);
    }
    const geo = new THREE.BufferGeometry();
    this.at = new THREE.BufferAttribute(new Float32Array((uv.length / 2) * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.bright = new THREE.BufferAttribute(new Float32Array(uv.length / 2), 1).setUsage(THREE.DynamicDrawUsage); // (one for each corner here, where the cars' pools have one a car)
    geo.setAttribute('position', this.at).setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)).setAttribute('bright', this.bright).setIndex(index);
    this.mesh = new THREE.InstancedMesh(geo, material, 1);
    this.mesh.visible = false;
    this.mesh.onBeforeRender = (_r, _s, camera) => {
      const eye = _eye.setFromMatrixPosition(camera.matrixWorld);
      this.mesh.matrixWorld.makeScale(1 - NEARER, 1 - NEARER, 1 - NEARER).setPosition(eye.multiplyScalar(NEARER));
    };
  }

  /** How far ahead row `r` lies, and how wide the beam is there, both as a part of the whole. */
  private static along(r: number): number {
    return (r / ROWS) ** 1.25;
  }

  private static width(r: number): number {
    return 0.3 + 0.7 * LampBeam.along(r);
  }

  /** Lays it before a car at `car` (its matrix to the world, the nose to -z and `nose` m ahead), `bright` 0 to 1. */
  lay(car: THREE.Matrix4, nose: number, bright: number): void {
    const e = car.elements, [x, y, z] = [e[12], e[13], e[14]], flat = Math.hypot(e[8], e[10]) || 1, fx = -e[8] / flat, fz = -e[10] / flat;
    // Off the ground its light comes down further on.
    const from = nose + 1.5 * Math.max(0, y - this.heights.get(x, z, y));
    const p = this.at.array as Float32Array, b = this.bright.array as Float32Array, wide = COLS + 1, up = LAMP * e[5] - nose * e[9]; // its lamps over (or under) y, its nose up or down
    for (let r = 0, i = 0; r <= ROWS; r++) {
      const ahead = from + LampBeam.along(r) * this.long, half = (LampBeam.width(r) * this.wide) / 2;
      for (let c = 0; c <= COLS; c++, i += 3) {
        const side = (c / COLS - 0.5) * 2 * half, dx = fx * ahead - fz * side, dz = fz * ahead + fx * side;
        p[i] = dx;
        p[i + 1] = this.heights.get(x + dx, z + dz, y) - y + LIFT;
        p[i + 2] = dz;
      }
    }
    for (let c = 0; c < wide; c++) {
      let crest = -Infinity;
      for (let r = 0; r <= ROWS; r++) {
        const i = r * wide + c, i0 = Math.max(0, r - 1) * wide + c, i1 = Math.min(ROWS, r + 1) * wide + c;
        const far = LampBeam.along(r) * this.long + 0.3, y1 = p[i * 3 + 1] - LIFT, seen = (y1 - up) / far; // how steeply up (or down) the lamps look at it
        const slope = (p[i1 * 3 + 1] - p[i0 * 3 + 1]) / ((LampBeam.along(Math.min(ROWS, r + 1)) - LampBeam.along(Math.max(0, r - 1))) * this.long);
        const faces = Math.max(0, Math.min(MOST, ((slope - seen) * far) / LAMP)), open = Math.max(0, 1 - ((crest - seen) * far) / 0.3); // 30 cm under the line over the crest: dark
        b[i] = bright * (BEHIND + (1 - BEHIND) * faces * Math.min(1, open));
        crest = Math.max(crest, seen);
      }
    }
    this.at.needsUpdate = true;
    this.bright.needsUpdate = true;
    this.mesh.setMatrixAt(0, _m.makeTranslation(x, y, z));
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.visible = true;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.dispose();
  }
}

const _m = new THREE.Matrix4(), _eye = new THREE.Vector3();
