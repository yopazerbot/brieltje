import * as THREE from 'three';
import type { Surroundings } from './houseData';
import { terrain } from './terrain';
import { LAMP_FALL, LAMP_SHARE, lampSpots, patchLampLight, type Pitch, POOL_REACH, setFlood, setLampSpots, SLOTS, type LampSpot } from './lampLight';
import { powerLeft } from './power';
import { outside } from './roomHoles';

/**
 * The street lamps lit at night (world/weather.ts): a warm glow at each lamp's head and a pool of its light on the
 * ground below, for every lamp on the poles along the roads (world/surroundings.ts draws the lamps themselves).
 *
 * No real lights: each would cost every lit pixel of the world a little, and the village has hundreds of lamps. The
 * glows are small squares turned to the eye, added onto what is drawn; the pools a sheet laid on the ground's relief
 * round the lamps that brightens what is under it. Two draw calls for all of them, a few arithmetic steps a pixel and
 * no texture, on every preset. Hidden by day.
 *
 * The pools were flat discs at the pole's foot, and the paving round a lamp is rarely flat: most of each disc lay a
 * few centimetres under it and only slivers showed (18 Nov 2026, Yoshi: the lamps made little visible light on the
 * ground). The sheet now follows the relief (world/terrain.ts) in squares of 4 m, the relief's own spacing, and is
 * drawn as if a little nearer to the eye than it is, along the line of sight (so it stays exactly where it is on the
 * screen), by more the farther it is: it shows over the paving, kerbs and the models' own ground that lie up to a few
 * decimetres over the relief. Each square lies once, whatever the lamps round it, and carries the three lamps that
 * light it most: where two pools meet their light adds up, as light does (discs one over another multiplied it, and
 * burnt the ground out). The light falls off mostly as a lamp's does on the ground (the cosine cubed over the height:
 * all of it under the head, a third at the head's height out), with a wider share that carries it on along the street
 * and fades to nothing at 2.6 times the height, with no edge to be seen (19 Nov 2026: the pools ended in a rim). How
 * much it brightens is the lamp's light over the light already there (LAMP_GROUND), not a fixed factor.
 * The sheet has holes where rooms stand (`setIndoors`): no street lamp shines through a wall onto a floor.
 * The lamps' places come from the same list as the lamps (main.ts `poles`: the ring's at the start, the village's
 * added when it comes), read again when it grows. The same list feeds their light on walls, cars and people near
 * them (world/lampLight.ts) on Medium and up.
 */

type Pole = NonNullable<Surroundings['poles']>[number];

/** Warm white of the lamps (linear, under the half floats' end by far). */
const LAMP = new THREE.Color(1.0, 0.7, 0.38);
patchLampLight(LAMP);
/**
 * The pools brighten what is drawn by a factor: the ground's own colour times the night's light on it, which is
 * blue (the moon and the night sky; its colour here, at a brightness of one). Lit by the lamp it should take the
 * lamp's colour, so the factor is the lamp's colour over the night's: more for red than for blue.
 */
const NIGHT_LIGHT = new THREE.Color(0.4, 0.54, 1.0).multiplyScalar(1 / (0.2126 * 0.4 + 0.7152 * 0.54 + 0.0722));
const POOL_TINT = new THREE.Color(LAMP.r / NIGHT_LIGHT.r, LAMP.g / NIGHT_LIGHT.g, LAMP.b / NIGHT_LIGHT.b);
/**
 * The light of a lamp on the ground straight under it, at full night (in the lamp's colour). The pool's factor is
 * this over the light that is there already (`set`): at night it brightens the paving several times, at dusk, with
 * more of the sky's light about, by less; it never burns the paving out to one pale colour (18 Nov 2026: a fixed
 * factor of 18 did, a pool 15 m across with no joints or texture left in it).
 */
const LAMP_GROUND = 1.8;
/** The sheet's squares (m): the relief's own spacing; how far over the relief it lies. */
const CELL = 4;
const OVER = 0.04;
/** The three lamps a square carries */
const LAMPS = ['lampA', 'lampB', 'lampC'] as const;

/** The lamp's head (where it shines from) for each kind of pole, as world/surroundings.ts builds them. */
function headOf(p: Pole, ground: number): THREE.Vector3 {
  const foot = p.y ?? ground;
  const [ax, az] = p.arm;
  const along = (d: number, y: number) => new THREE.Vector3(p.x + ax * d, foot + y, p.z + az * d);
  if (p.k === 'lantern') return new THREE.Vector3(p.x, foot + 3.6, p.z);
  if (p.k === 'striped') return along(3.88, 6.32);
  if (p.k === 'post') return along(0.86, 5.9 * (p.tall ?? 1));
  return along(1.86, 7.48); // the concrete poles: a lamp on a rising arm at 7.4 m
}

const glowVertex = /* glsl */ `
  uniform float size;
  varying vec2 vUv;
  void main() {
    vUv = uv - 0.5;
    vec4 centre = modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
    centre.xy += position.xy * size; // turned to the eye
    gl_Position = projectionMatrix * centre;
  }`;
const glowFragment = /* glsl */ `
  uniform vec3 color;
  uniform float strength;
  varying vec2 vUv;
  void main() {
    float r = length(vUv) * 2.0;
    float glow = (exp(-r * r * 9.0) * 3.0 + exp(-r * r * 2.2) * 0.35) * (1.0 - smoothstep(0.6, 1.0, r)); // round, no square's edge
    gl_FragColor = vec4(color * glow * strength, 1.0);
  }`;
// `lampA` to `lampC`: the three lamps that light the square most (x, z under the head, and the head's height over the
// ground; 0 for none). Pulled towards the eye along the line of sight by 0.15 m and 4 % of the distance: the same
// pixel, nearer in the depth buffer, so the paving a little over the relief doesn't hide it.
const poolVertex = /* glsl */ `
  attribute vec3 lampA;
  attribute vec3 lampB;
  attribute vec3 lampC;
  varying vec3 vA;
  varying vec3 vB;
  varying vec3 vC;
  varying vec2 vAt;
  varying float vFar;
  varying vec3 vLeft; // the share of each lamp that is left for the pool: the materials light the nearest few (world/lampLight.ts)
  ${LAMP_SHARE}
  void main() {
    vA = lampA;
    vB = lampB;
    vC = lampC;
    vLeft = 1.0 - vec3(lampShare(lampA), lampShare(lampB), lampShare(lampC));
    vAt = (modelMatrix * vec4(position, 1.0)).xz;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    float far = length(mv.xyz);
    vFar = far;
    mv.xyz *= 1.0 - min(0.15 + 0.04 * far, 0.5 * far) / max(far, 1e-3);
    gl_Position = projectionMatrix * mv;
  }`;
const poolFragment = /* glsl */ `
  uniform vec3 color;
  uniform float strength;
  #ifdef FOG_EXP2
    uniform float fogDensity;
  #endif
  varying vec3 vA;
  varying vec3 vB;
  varying vec3 vC;
  varying vec2 vAt;
  varying float vFar;
  varying vec3 vLeft;
  ${LAMP_FALL}
  float pool(vec3 lamp) {
    if (lamp.z <= 0.0) return 0.0;
    vec2 d = (vAt - lamp.xy) / lamp.z;
    return lampFall(dot(d, d));
  }
  void main() {
    float light = pool(vA) * vLeft.x + pool(vB) * vLeft.y + pool(vC) * vLeft.z;
    #ifdef FOG_EXP2
      light *= exp(-fogDensity * fogDensity * vFar * vFar); // what the haze hides of the ground hides its light too
    #endif
    gl_FragColor = vec4(color * light * strength, 1.0);
  }`;

export class StreetLights {
  readonly group = new THREE.Group();
  private uniforms = { color: { value: LAMP.clone() }, strength: { value: 0 }, size: { value: 1.3 } };
  /** The pools' factor: the lamp's light over the light already on the ground */
  private poolStrength = { value: 0 };
  /** The strength of every lamp on the ground under it, for the pools to know what the materials light (LAMP_SHARE) */
  private lampOn = { value: 0 };
  private glows: THREE.InstancedMesh | null = null;
  private pools: THREE.Mesh | null = null;
  /** The sheet's squares by their grid numbers, in the order they lie in it */
  private squares = new Map<string, number>();
  /** The rooms' floors, a list for each house (outlines: x and z of each corner) */
  private rooms = new Map<string, number[][][]>();
  /** The squares a room stands on: taken out of the sheet, and what is left of them */
  private holed: number[] = [];
  private rest: THREE.Mesh | null = null;
  private fits = false;
  private built = -1;
  private on = 0;
  /** The ground's light from the sky and the moon (or the sun), as a luminance */
  private fill = 1;
  /** The lamps' heads and strengths, for their light on what stands near them (world/lampLight.ts) */
  private spots: LampSpot[] = [];
  /** The street's lamps that are out (world/horror.ts), by their place in the poles' list, and what is left of `spots` then */
  private dark = new Set<number>();
  private lit: LampSpot[] = [];
  /** A house's own lamps among them: its grass, people and cars near it take their light (its walls have it already: world/houseLight.ts) */
  private own: LampSpot[] = [];
  private ownOn = true;
  /** 0 to 1: how far the eye is indoors (eased); how many lamps light things at once (none on Low and phones) */
  private inside = 0;
  private slots = SLOTS;

  /** `poles`: the list the lamps are built from (it grows when the village comes); `ground`: the ground's height where a pole has none. */
  constructor(private poles: Pole[], private ground: number) {
    this.group.name = 'street lights';
    this.group.visible = false;
  }

  /** How much they shine, 0 (day) to 1 (night); `fill`: the light already on open ground (a luminance, world/weather.ts). */
  set(on: number, fill: number): void {
    this.on = on;
    this.fill = Math.max(fill, 0.05);
  }

  /**
   * Their light on what stands near them: the six nearest lamps on High and Ultra, four on Medium, none on Low or
   * phones (each lit pixel near a lamp pays a little for each).
   */
  setQuality(quality: string, phone: boolean): void {
    this.slots = phone || quality === 'low' ? 0 : quality === 'medium' ? 4 : SLOTS;
  }

  /** Each frame: `eye` where the lamps' light on things is worked out round, `indoors` (then none of it). */
  update(dt: number, eye: THREE.Vector3, indoors: boolean): void {
    // Built as soon as the list grows, by day too: laying the pools takes some 40 ms, which goes unseen while the
    // village comes in and would stall the game a moment at dusk.
    if (this.built !== this.poles.length) this.build();
    if (!this.fits) this.cutRooms();
    this.inside += ((indoors ? 1 : 0) - this.inside) * (1 - Math.exp(-dt * 1.5));
    this.group.visible = this.on > 0.01;
    const near = this.group.visible && this.slots ? this.on * LAMP_GROUND * (1 - this.inside) : 0;
    const own = powerLeft.value > 0.5; // the houses' own lamps go out with the village's power, the street's one by one
    if (own !== this.ownOn) {
      this.ownOn = own;
      this.left();
    }
    setLampSpots(this.dark.size || !own ? this.lit : this.spots, eye, near, this.slots);
    this.lampOn.value = near > 0.001 ? this.on * LAMP_GROUND : 0; // indoors the materials light less, the pools the rest
    if (!this.group.visible) return;
    this.uniforms.strength.value = this.on;
    this.poolStrength.value = (this.on * LAMP_GROUND) / this.fill;
  }

  /** Floodlights on a pitch: `times` as bright on what stands there as the light the ground has without them (0: out). */
  flood(pitch: Pitch, times: number): void {
    setFlood(pitch, this.slots ? times * this.fill : 0);
  }

  /** The rooms of `house`, the outlines of their floors (world x, z): no pool lies in them. */
  setIndoors(house: string, rings: number[][][]): void {
    this.rooms.set(house, rings);
    this.fits = false;
  }

  /** A house's own lamps from now on: no glow and no pool, only their light on what comes near. */
  addOwn(lamps: readonly LampSpot[]): void {
    this.own.push(...lamps);
    this.spots.push(...lamps);
    this.left();
  }

  /** The street's lamps laid out so far, in the poles' order (a list that grows once, when the village comes). */
  get count(): number {
    return Math.max(0, this.built);
  }
  /** Their heads: where they shine from. */
  heads(): readonly LampSpot[] {
    return this.spots.slice(0, this.count);
  }

  /** The lamp at `i` in the poles' list goes out (`off`), or comes back: its glow, its pool, its light on what stands near. */
  cut(i: number, off: boolean): void {
    if (off === this.dark.has(i)) return;
    if (off) this.dark.add(i);
    else this.dark.delete(i);
    if (i < this.count) this.lay(i, off);
    this.left();
  }
  private left(): void {
    const n = this.spots.length - (this.ownOn ? 0 : this.own.length); // the houses' own stand last
    this.lit = this.dark.size || !this.ownOn ? this.spots.filter((_, i) => i < n && !this.dark.has(i)) : [];
  }
  private lay(i: number, off: boolean): void {
    const head = headOf(this.poles[i], this.ground);
    const glows = this.glows!;
    glows.setMatrixAt(i, new THREE.Matrix4().makeTranslation(head.x, off ? -1000 : head.y - 0.14, head.z)); // out: under the ground
    glows.instanceMatrix.addUpdateRange(i * 16, 16);
    glows.instanceMatrix.needsUpdate = true;
    // In the pools' sheets each corner carries the three lamps that light it most: this one's height 0 there is none.
    const h = off ? 0 : Math.max(2.5, head.y - (this.ground + terrain.height(head.x, head.z)));
    const [x, z] = [Math.fround(head.x), Math.fround(head.z)];
    for (const mesh of [this.pools, this.rest]) {
      if (!mesh) continue;
      for (const name of LAMPS) {
        const a = mesh.geometry.getAttribute(name) as THREE.BufferAttribute;
        const of = a.array as Float32Array;
        let first = -1, last = -1;
        for (let k = 0; k < of.length; k += 3) {
          if (of[k] !== x || of[k + 1] !== z) continue;
          of[k + 2] = h;
          if (first < 0) first = k;
          last = k;
        }
        if (first < 0) continue;
        a.addUpdateRange(first, last + 3 - first);
        a.needsUpdate = true;
      }
    }
  }

  private build(): void {
    this.built = this.poles.length;
    for (const m of [this.glows, this.pools]) {
      if (!m) continue;
      this.group.remove(m);
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }
    const n = this.poles.length;
    const additive = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false } as const;
    const glowMat = new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: glowVertex, fragmentShader: glowFragment, ...additive });
    // The pool brightens what is drawn there by a factor (what is there times one plus the pool): light falling on the
    // ground's own colour, so the paving's pattern and a dark lawn stay what they are, only lit.
    const poolMat = new THREE.ShaderMaterial({
      uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), color: { value: POOL_TINT.clone() }, strength: this.poolStrength, lampSpots, lampOn: this.lampOn },
      vertexShader: poolVertex,
      fragmentShader: poolFragment,
      transparent: true,
      depthWrite: false,
      fog: true,
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.DstColorFactor,
      blendDst: THREE.OneFactor,
    });
    this.glows = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), glowMat, n);
    this.pools = new THREE.Mesh(this.poolGeometry(), poolMat);
    const m = new THREE.Matrix4();
    this.poles.forEach((p, i) => {
      const head = headOf(p, this.ground);
      this.glows!.setMatrixAt(i, m.makeTranslation(head.x, head.y - 0.14, head.z)); // just under the head, not in it
    });
    for (const mesh of [this.glows, this.pools]) {
      mesh.frustumCulled = false; // spread over the whole map: one bounding sphere would always be in view anyway
      mesh.raycast = () => {}; // never in the way of a shot
      mesh.userData.noAO = true;
      mesh.renderOrder = 60;
      this.group.add(mesh);
    }
    for (const i of this.dark) if (i < n) this.lay(i, true);
    this.left();
    this.fits = false;
  }

  /** Take the squares that rooms stand on out of the sheet, and lay what is left of them. */
  private cutRooms(): void {
    this.fits = true;
    const sheet = this.pools!.geometry;
    const index = sheet.index!;
    const lay = (square: number, on: boolean) => {
      const v = square * 4;
      [v, v + 2, v + 1, v + 1, v + 2, v + 3].forEach((c, k) => index.setX(square * 6 + k, on ? c : v));
    };
    for (const square of this.holed) lay(square, true);
    this.holed.length = 0;
    // The rooms over each square of the sheet.
    const over = new Map<string, number[][][]>();
    for (const ring of [...this.rooms.values()].flat()) {
      const [xs, zs] = [ring.map((c) => c[0]), ring.map((c) => c[1])];
      for (let i = Math.floor((Math.min(...xs) - 0.5) / CELL); i <= Math.floor((Math.max(...xs) + 0.5) / CELL); i++) {
        for (let j = Math.floor((Math.min(...zs) - 0.5) / CELL); j <= Math.floor((Math.max(...zs) + 0.5) / CELL); j++) {
          const key = `${i},${j}`;
          if (!this.squares.has(key)) continue;
          if (!over.has(key)) over.set(key, []);
          over.get(key)!.push(ring);
        }
      }
    }
    const pos: number[] = [];
    const lamps: number[][] = [[], [], []];
    const corners: number[] = [];
    for (const [key, rings] of over) {
      const [i, j] = key.split(',').map(Number);
      const strips = outside(i * CELL, j * CELL, CELL, rings);
      if (!strips) continue;
      const square = this.squares.get(key)!;
      lay(square, false);
      this.holed.push(square);
      for (const [x0, z0, x1, z1] of strips) {
        const v = pos.length / 3;
        for (const [x, z] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) {
          pos.push(x, this.ground + terrain.height(x, z) + OVER, z);
          LAMPS.forEach((name, n) => {
            const a = sheet.getAttribute(name);
            lamps[n].push(a.getX(square * 4), a.getY(square * 4), a.getZ(square * 4));
          });
        }
        corners.push(v, v + 2, v + 1, v + 1, v + 2, v + 3);
      }
    }
    index.needsUpdate = true;
    this.rest?.geometry.dispose();
    this.rest?.removeFromParent();
    this.rest = null;
    if (!corners.length) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    LAMPS.forEach((name, n) => g.setAttribute(name, new THREE.Float32BufferAttribute(lamps[n], 3)));
    g.setIndex(corners);
    this.rest = new THREE.Mesh(g, this.pools!.material);
    this.rest.raycast = () => {};
    this.rest.userData.noAO = true;
    this.rest.renderOrder = 60;
    this.group.add(this.rest);
  }

  /**
   * Every lamp's pool in one mesh: the squares of a 4 m grid that some lamp reaches, each once, its corners on the
   * relief (a few centimetres over it), with the three lamps that light its middle most.
   */
  private poolGeometry(): THREE.BufferGeometry {
    const lamps = this.poles.map((p) => {
      const head = headOf(p, this.ground);
      const h = Math.max(2.5, head.y - (this.ground + terrain.height(head.x, head.z)));
      return { x: head.x, z: head.z, h, y: head.y };
    });
    // Their light on things near them: as strong as on the ground under them (the light there times the height squared).
    this.spots = [...lamps.map((l) => ({ x: l.x, y: l.y, z: l.z, strength: l.h * l.h })), ...this.own];
    // Which lamps reach each square (by its corner's grid numbers).
    const cells = new Map<string, number[]>();
    lamps.forEach((l, k) => {
      const reach = l.h * POOL_REACH + CELL * 0.71;
      for (let i = Math.floor((l.x - reach) / CELL); i <= Math.floor((l.x + reach) / CELL); i++) {
        for (let j = Math.floor((l.z - reach) / CELL); j <= Math.floor((l.z + reach) / CELL); j++) {
          if (Math.hypot((i + 0.5) * CELL - l.x, (j + 0.5) * CELL - l.z) > reach) continue;
          const key = `${i},${j}`;
          const list = cells.get(key);
          if (list) list.push(k);
          else cells.set(key, [k]);
        }
      }
    });
    const pos: number[] = [];
    const attrs: [number[], number[], number[]] = [[], [], []];
    const index: number[] = [];
    const light = (k: number, x: number, z: number) => {
      const l = lamps[k];
      return (1 + ((x - l.x) ** 2 + (z - l.z) ** 2) / (l.h * l.h)) ** -1.5;
    };
    this.squares.clear();
    this.holed.length = 0;
    for (const [key, list] of cells) {
      this.squares.set(key, this.squares.size);
      const [i, j] = key.split(',').map(Number);
      const cx = (i + 0.5) * CELL;
      const cz = (j + 0.5) * CELL;
      const most = list.sort((a, b) => light(b, cx, cz) - light(a, cx, cz)).slice(0, 3);
      const first = pos.length / 3;
      for (const [di, dj] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
        const x = (i + di) * CELL;
        const z = (j + dj) * CELL;
        pos.push(x, this.ground + terrain.height(x, z) + OVER, z);
        for (let n = 0; n < 3; n++) {
          const l = lamps[most[n]];
          attrs[n].push(...(l ? [l.x, l.z, l.h] : [0, 0, 0]));
        }
      }
      index.push(first, first + 2, first + 1, first + 1, first + 2, first + 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    LAMPS.forEach((name, n) => g.setAttribute(name, new THREE.Float32BufferAttribute(attrs[n], 3)));
    g.setIndex(index);
    return g;
  }
}
