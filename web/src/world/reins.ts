import * as THREE from 'three';

/**
 * A ridden horse's reins: from the bit's rings along both sides of its neck into the rider's hands, up through the
 * closed fists and together between them; with a gun in the right hand both go through the left. (They lay on the
 * horse's crest and the hands held nothing: 25 Dec 2026.) A horse nobody rides has the model's own, on its crest.
 *
 * The rider's figure says where its hands have them (net/swat.ts toReins), in the world; the horse takes that into its own
 * frame before it moves on, and draws them there: a frame late, on something that hardly moves against the horse.
 * One draw call instead of the model's own, and 192 triangles instead of its 208, moved on the processor.
 *
 * The finer horse (world/horseFine.ts) has none of its own: these are drawn on it all the time (`ReinFit`), and lie where
 * its neck and its head go while nobody holds them.
 */
export interface ReinFit {
  /** Its neck, as NECK below has the plain one's */
  neck: NeckShape;
  /** A place of the slack left or right rein (`rest`: standing, in the horse's frame), carried along by the bones it lies on */
  lie(k: number, rest: THREE.Vector3): THREE.Vector3;
  leather: THREE.Material;
}
export type NeckShape = readonly (readonly [number, number, number, number])[];
export interface ReinHold {
  /** The left and the right rein: the middle of what the hand on it is closed round, and the way through it, from the little finger to the thumb */
  at: [THREE.Vector3, THREE.Vector3];
  up: [THREE.Vector3, THREE.Vector3];
  /** Both in the left hand */
  one: boolean;
  /** Which are said this frame: 1 the left, 2 the right */
  said: number;
}

/** Places along each rein: up to the hand's lower side (LOW), its upper side, over the thumb, and where the two meet */
const PLACES = 13;
const LOW = 9;
/** The model's own left rein (the right one mirrored in x), from the bit's ring on, in its joint's frame (tools/horse.py) */
export const REST: readonly (readonly [number, number, number])[] = [
  [0.066, 0.018, -0.021], [0.04, 0.045, -0.095], [0.024, 0.096, -0.198], [0.032, 0.172, -0.324], [0.047, 0.272, -0.37], [0.069, 0.372, -0.352], [0.093, 0.332, -0.363],
  [0.114, 0.259, -0.412], [0.131, 0.245, -0.528], [0.123, 0.243, -0.655], [0.088, 0.248, -0.781], [0.052, 0.251, -0.849], [0.021, 0.253, -0.876],
];
/**
 * The neck's section, measured on horse.glb: at five places along its axis (0 its joint, 1 the head's), how far its middle
 * lies over the axis, half its width and half its depth (m); a little squarer than an ellipse. The reins lie on it.
 */
const NECK = [[0.25, 0.04, 0.158, 0.3], [0.4, 0.09, 0.14, 0.255], [0.55, 0.09, 0.126, 0.225], [0.7, 0.09, 0.109, 0.185], [0.85, 0.075, 0.095, 0.15]] as const;
/** Where the Reins joint is: between the bit's rings (m, the horse standing) */
const BIT = { y: 1.467, z: 1.3604 };
const FULL = 2.2;
/** The neck's joint and its axis, up and ahead (m) */
const JOINT = { y: 1.2, z: 0.54, long: 0.926, up: 0.779, ahead: 0.627 };
/** Half the strap's width and thickness, how far off the neck its middle runs, half a hand's height, and how far it hangs through (m) */
const STRAP = { wide: 0.009, thick: 0.0025, off: 0.008, hand: 0.045, sag: 0.03 };
/** Taking them up, letting them go, and from one hand to the other: how quick (1/s); let go: no word of the hands for so long (s) */
const EASE = 10;
const GONE = 0.2;

/** Half the neck's width (m) at a height and a distance ahead in the horse's frame, its neck turned down by `nod` (rad); 0: over or under it. */
export function neckHalf(y: number, z: number, nod: number, neck: NeckShape = NECK): number {
  const dy = y - JOINT.y, dz = z - JOINT.z, c = Math.cos(nod), s = Math.sin(nod);
  const v = dy * c + dz * s, u = dz * c - dy * s; // as it is with the neck up
  const a = (v * JOINT.up + u * JOINT.ahead) / JOINT.long, b = v * JOINT.ahead - u * JOINT.up;
  if (a > 1) return 0;
  let i = 0;
  while (i < neck.length - 2 && a > neck[i + 1][0]) i++;
  const p = neck[i], q = neck[i + 1], t = Math.min(1, Math.max(0, (a - p[0]) / (q[0] - p[0])));
  const d = Math.abs(b - p[1] - (q[1] - p[1]) * t) / (p[3] + (q[3] - p[3]) * t);
  return d < 1 ? (p[2] + (q[2] - p[2]) * t) * (1 - d ** FULL) ** (1 / FULL) : 0;
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _t = new THREE.Vector3();
const _was = new THREE.Vector3();
const _n = new THREE.Vector3();
const _b = new THREE.Vector3();
const _v = new THREE.Vector3();
const _mid = new THREE.Vector3();
const pair = (): [THREE.Vector3, THREE.Vector3] => [new THREE.Vector3(), new THREE.Vector3()];
const wide = new Float32Array(PLACES); // how far out a place has to be
const chain = new Int8Array(PLACES);

export class LiveReins {
  readonly hold: ReinHold = { at: pair(), up: pair(), one: false, said: 0 };
  readonly mesh: THREE.Mesh;
  /** The middle of each place of the left rein, then of the right, in the horse's frame */
  readonly way = Array.from({ length: 2 * PLACES }, () => new THREE.Vector3());
  /** How much the hands have them (0 on the crest .. 1) */
  taken = 0;
  private since = Infinity; // s since the figure said where its hands are
  private one = 0; // both in one hand (0..1)
  private at = pair(); // in the horse's frame
  private up = pair();
  private off = pair(); // from the hand it was in, going
  private was = false;
  private slack: THREE.Vector3[] = []; // with a fit: where each place lies, standing

  /** `own`: the horse's joint Reins, with the model's drawing of them; `horse`: what they are drawn in; `fit`: they are all it has. */
  constructor(private own: THREE.Object3D, private horse: THREE.Object3D, private fit?: ReinFit) {
    const drawn = own.children.find((o) => o instanceof THREE.Mesh) as THREE.Mesh | undefined;
    const n = 2 * PLACES * 6;
    const g = new THREE.BufferGeometry();
    for (const name of ['position', 'normal'] as const) g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
    // One paint for all of it, the model's leather.
    const paint = drawn?.geometry.attributes.color, colors = new Float32Array(n * 3);
    for (let i = 0; i < n * 3; i++) colors[i] = paint ? paint.array[i % 3] : 0.05;
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const index: number[] = [];
    for (let s = 0; s < 2; s++) for (let k = 0; k < PLACES - 1; k++) for (let e = 0; e < 6; e++) {
      if (e % 3 === 2) continue;
      const a = (s * PLACES + k) * 6 + e;
      index.push(a, a + 1, a + 7, a, a + 7, a + 6);
    }
    g.setIndex(index);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.6, 0.85), 1.2); // wherever the hands and the head are
    this.mesh = new THREE.Mesh(g, fit?.leather ?? drawn?.material);
    this.mesh.name = 'ReinsHeld';
    this.mesh.castShadow = drawn?.castShadow ?? false;
    this.mesh.receiveShadow = drawn?.receiveShadow ?? !!fit;
    this.mesh.userData.ignoreRay = true;
    this.mesh.visible = false;
    horse.add(this.mesh);
    // On this neck, a hair over its mane.
    if (fit) for (let i = 0; i < 2; i++) for (let k = 0; k < PLACES; k++) {
      const p = new THREE.Vector3(REST[k][0], REST[k][1] + BIT.y, REST[k][2] + BIT.z), half = k ? neckHalf(p.y, p.z, 0, fit.neck) : 0;
      if (half > 0) p.x = Math.max(p.x, half + STRAP.off);
      if (i) p.x *= -1;
      this.slack.push(p);
    }
  }

  /** Before the horse moves on: what its rider's figure said, out of the world into the horse's frame as it was drawn then. */
  take(): void {
    const h = this.hold;
    if (h.said !== 3) return;
    h.said = 0;
    this.since = 0;
    _m.copy(this.horse.matrixWorld).invert();
    for (let i = 0; i < 2; i++) {
      _v.copy(h.at[i]).applyMatrix4(_m);
      if (h.one !== this.was) this.off[i].add(this.at[i]).sub(_v); // the other hand has it now: over there in a moment
      this.at[i].copy(_v);
      this.up[i].copy(h.up[i]).transformDirection(_m);
    }
    this.was = h.one;
  }

  /** The horse is posed (its neck down by `nod`, rad): the reins with it; `shown`: near enough, and its head not down in the grass. */
  draw(dt: number, nod: number, slack: number, shown: boolean): void {
    this.since += dt;
    const k = 1 - Math.exp(-EASE * dt);
    this.taken += ((this.since < GONE ? 1 : 0) - this.taken) * k;
    this.one += ((this.was ? 1 : 0) - this.one) * k;
    for (const o of this.off) o.multiplyScalar(1 - k);
    const held = this.taken > 0.005 || !!this.fit;
    if (!this.fit) this.own.visible = shown && !held;
    this.mesh.visible = shown && held;
    if (!shown || !held) {
      if (!held) for (const o of this.off) o.set(0, 0, 0);
      return;
    }
    // The bit is where the head is: its joint's place in the horse's frame.
    this.own.updateWorldMatrix(true, false);
    _m.copy(this.horse.matrixWorld).invert().multiply(this.own.matrixWorld);
    for (let i = 0; i < 2; i++) this.lay(i, nod, slack);
    this.shape();
  }

  private lay(i: number, nod: number, slack: number): void {
    const s = i ? -1 : 1, way = this.way, o = i * PLACES; // the horse's left is +x
    const fit = this.fit, rest = (k: number, out: THREE.Vector3) => (fit ? out.copy(fit.lie(k, this.slack[o + k])) : out.set(s * REST[k][0], REST[k][1], REST[k][2]).applyMatrix4(_m));
    const at = _v.copy(this.at[i]).add(this.off[i]), up = this.up[i];
    const ring = rest(0, way[o]), low = way[o + LOW].copy(at).addScaledVector(up, -STRAP.hand), top = way[o + LOW + 1].copy(at).addScaledVector(up, STRAP.hand);
    // Straight from the bit to the hand as seen from the side, hanging through a little.
    for (let k = 1; k < LOW; k++) {
      const t = k / LOW;
      way[o + k].lerpVectors(ring, low, t).y -= STRAP.sag * slack * 4 * t * (1 - t);
    }
    // From above: a string round the neck (the hull over how far out the neck is at each place).
    let n = 0;
    for (let k = 0; k <= LOW; k++) {
      const p = way[o + k], half = k > 0 && k < LOW ? neckHalf(p.y, p.z, nod, this.fit?.neck) : 0;
      if (k > 0 && k < LOW && half === 0) continue;
      wide[k] = half > 0 ? half + STRAP.off : p.x * s;
      while (n > 1 && (wide[chain[n - 1]] - wide[chain[n - 2]]) * (k - chain[n - 2]) <= (wide[k] - wide[chain[n - 2]]) * (chain[n - 1] - chain[n - 2])) n--;
      chain[n++] = k;
    }
    for (let c = 0; c < n - 1; c++) for (let k = chain[c]; k < chain[c + 1]; k++) way[o + k].x = s * (wide[chain[c]] + ((wide[chain[c + 1]] - wide[chain[c]]) * (k - chain[c])) / (chain[c + 1] - chain[c]));
    // Out at the thumb: the two meet hanging between the hands, or both hang down at the one hand's inner side.
    _mid.copy(this.at[0]).add(this.at[1]).add(this.off[0]).add(this.off[1]).multiplyScalar(0.5);
    const one = this.one, end = way[o + LOW + 3], over = way[o + LOW + 2];
    end.set(_mid.x - 0.055 * one, _mid.y - 0.08 + 0.015 * one, _mid.z + 0.03);
    over.lerpVectors(top, end, 0.5);
    over.y = Math.max(over.y, top.y - 0.012);
    if (this.taken < 0.995) for (let k = 0; k < PLACES; k++) way[o + k].lerp(rest(k, _n), 1 - this.taken);
  }

  /** The straps round their ways: a flat diamond, its broad sides to the horse's sides at the bit, and turned with the way from there on. */
  private shape(): void {
    const P = this.mesh.geometry.attributes.position as THREE.BufferAttribute, N = this.mesh.geometry.attributes.normal as THREE.BufferAttribute, way = this.way;
    let v = 0;
    for (let s = 0; s < 2; s++) for (let k = 0; k < PLACES; k++) {
      const c = way[s * PLACES + k];
      _t.subVectors(way[s * PLACES + Math.min(k + 1, PLACES - 1)], way[s * PLACES + Math.max(k - 1, 0)]).normalize();
      if (k === 0) _n.set(s ? -1 : 1, 0, 0).addScaledVector(_t, s ? _t.x : -_t.x).normalize();
      else _n.applyQuaternion(_q.setFromUnitVectors(_was, _t));
      _was.copy(_t);
      _b.crossVectors(_t, _n);
      for (let e = 0; e < 6; e++) {
        const face = e < 3 ? 1 : -1, across = ((e % 3) - 1) * face; // -1, 0, 1 over the one side, back over the other
        const w = across * STRAP.wide, h = across ? 0 : face * STRAP.thick;
        P.setXYZ(v, c.x + _b.x * w + _n.x * h, c.y + _b.y * w + _n.y * h, c.z + _b.z * w + _n.z * h);
        const tip = across * 0.27, l = across ? 0.9654 : 1; // the two halves of a side, one a little rounded face
        N.setXYZ(v++, (_n.x * face + _b.x * tip) * l, (_n.y * face + _b.y * tip) * l, (_n.z * face + _b.z * tip) * l);
      }
    }
    P.needsUpdate = N.needsUpdate = true;
  }
}
