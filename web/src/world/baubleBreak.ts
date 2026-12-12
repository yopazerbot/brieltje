import * as THREE from 'three';
import { BAUBLES } from '../../shared/baubles.mjs';
import { sound } from '../sound';
import type { Fir } from './firTree';

/**
 * The Christmas tree's baubles can be shot to pieces (Yoshi, 12 Dec 2026, from the players: "waarom kunnen we de
 * kerstballen niet kapotknallen?"). A bullet that passes close enough to one (a little wider than the ball, as a
 * game's small targets are) or a blast round it shatters it: a short glassy tinkle, made here in code, and a puff of
 * thin shards in its colour with a few bright specks of glitter that fall and fade. The bauble is gone; a few minutes
 * later it hangs there again.
 *
 * The baubles are two instanced meshes (world/firTree.ts): a broken one is that instance scaled to nothing, so the
 * draw calls stay as they are. The shards are one pooled instanced mesh of SHARDS pieces, drawn only while some fly;
 * nothing is made per shot (the tinkle's noise is made once).
 *
 * Together the server keeps which are broken (server/baubles.mjs, shared/baubles.mjs) and says so to everyone, and
 * when they are whole again. A page that joins gets the broken ones in its welcome. The numbers are the tree's own
 * order (firTree.ts), the same on every page. In paintball they break as well (Yoshi, 12 Dec 2026): a paintball's
 * colour splashes into every third shard.
 */

/** Shards in the pool, and from one bauble. */
const SHARDS = 160;
const PER = 16;
/** How long a shard lives (s). */
const LIFE = 1.4;
/** A shot counts this much wider than the ball itself (m): a bauble is a few centimetres. */
const SLACK = 0.05;

/** The tree as christmas.ts gives it: its baubles and the group that places it, or null when it isn't standing. */
export type BaubleTree = { baubles: Fir['baubles']; tree: THREE.Object3D } | null;

const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
const _m = new THREE.Matrix4();
const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _s = new THREE.Vector3();
const _c = new THREE.Color();
const GLITTER = new THREE.Color('#fff4d6');

export class BaubleBreak {
  /** Sends the numbers this page broke (main.ts: to the server); true when they went (connected). */
  send: (ids: number[]) => boolean = () => false;
  /** bauble number -> when it hangs there again on this page (performance.now ms); the server's word comes sooner */
  private broken = new Map<number, number>();
  private pending: number[] = [];
  /**
   * Sent and not yet said back by the server: number -> by when (performance.now ms). One the server turned down (too
   * many at once, too far) hangs there again here, as everyone else sees it.
   */
  private unechoed = new Map<number, number>();
  /** The tree whose instances show the broken ones (christmas.ts builds it once, when the season first wants it). */
  private shown: Fir['baubles'] | null = null;
  /** Each bauble's whole matrix, to put back. */
  private whole: Float32Array | null = null;
  private shards: THREE.InstancedMesh;
  /** Per shard: position (3), velocity (3), spin axis angle (3), life left (1). */
  private state = new Float32Array(SHARDS * 10);
  private next = 0;
  private alive = 0;
  private noise: AudioBuffer | null = null;

  /**
   * `precompile`: compiles a part's shaders ahead (main.ts), given the shards when the tree first shows, so the first
   * shatter doesn't stop the game to compile them (hidden, the start's own compiling skips them).
   */
  constructor(scene: THREE.Scene, private tree: () => BaubleTree, private precompile: (root: THREE.Object3D) => unknown = () => {}) {
    // A curved sliver of thin glass: a small triangle, bent a little so it catches the light as it turns.
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0.5, 0, -0.45, -0.35, 0.12, 0.4, -0.4, 0.08, 0, 0.5, 0, 0.4, -0.4, 0.08, 0.1, -0.15, -0.1], 3));
    g.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.15, metalness: 0.6, side: THREE.DoubleSide });
    this.shards = new THREE.InstancedMesh(g, mat, SHARDS);
    this.shards.name = 'bauble-shards';
    this.shards.userData.ignoreRay = true;
    this.shards.frustumCulled = false;
    this.shards.visible = false;
    for (let i = 0; i < SHARDS; i++) {
      this.shards.setMatrixAt(i, ZERO);
      this.shards.setColorAt(i, GLITTER);
    }
    scene.add(this.shards);
  }

  /**
   * The nearest whole bauble along `ray` within `far` metres (weapon.ts asks for each shot), or null. Writes the
   * point into `out`.
   */
  at(ray: THREE.Ray, far: number, out: THREE.Vector3): number | null {
    const t = this.tree();
    if (!t) return null;
    t.tree.updateWorldMatrix(true, false);
    let best = -1;
    let bestD = far;
    t.baubles.at.forEach((b, i) => {
      if (this.broken.has(i)) return;
      _v.set(b.x, b.y, b.z).applyMatrix4(t.tree.matrixWorld);
      const along = _w.copy(_v).sub(ray.origin).dot(ray.direction);
      if (along < 0 || along > bestD) return;
      const r = b.w + SLACK;
      if (ray.distanceSqToPoint(_v) > r * r) return;
      best = i;
      bestD = along;
    });
    if (best < 0) return null;
    ray.at(bestD, out);
    return best;
  }

  /** The broken ones on this page (for checks). */
  list(): number[] {
    return [...this.broken.keys()];
  }

  /** This page's shot broke bauble `i`: gone at once here, the server told with the frame's others. `paint`: a paintball's colour. */
  hit(i: number, paint?: THREE.Color): void {
    if (this.shatter(i, true, paint)) this.pending.push(i);
  }

  /** A blast of this page's at `at` (a paint balloon's too): the baubles within `radius` go. Sent at once (before the blast's own message). */
  blast(at: THREE.Vector3, radius: number): void {
    const t = this.tree();
    if (!t) return;
    t.tree.updateWorldMatrix(true, false);
    let sounded = false;
    t.baubles.at.forEach((b, i) => {
      if (this.broken.has(i)) return;
      _v.set(b.x, b.y, b.z).applyMatrix4(t.tree.matrixWorld);
      if (_v.distanceTo(at) > radius) return;
      if (this.shatter(i, !sounded)) this.pending.push(i);
      sounded = true;
    });
    this.flush();
  }

  /** The server's word: `i` broken by another (or by us: no matter), or `whole` back again. */
  told(m: { i?: number[]; whole?: number[] }): void {
    for (const i of m.i ?? []) this.unechoed.delete(i);
    let sounded = 0;
    for (const i of m.i ?? []) if (this.shatter(i, sounded < 2)) sounded++; // two tinkles at most for a blast's many
    for (const i of m.whole ?? []) this.mend(i);
  }

  /** On joining: exactly these are broken (quietly), the rest hang whole. */
  setAll(ids: number[]): void {
    this.unechoed.clear();
    for (const i of [...this.broken.keys()]) if (!ids.includes(i)) this.mend(i);
    const until = performance.now() + BAUBLES.respawnMs + 10_000;
    for (const i of ids) if (Number.isInteger(i) && i >= 0 && i < BAUBLES.count) this.broken.set(i, until);
    this.show();
  }

  update(dt: number): void {
    // The tree came (christmas.ts builds it late): keep its whole matrices, and hide those broken meanwhile.
    const t = this.tree();
    if (t && t.baubles !== this.shown) {
      this.shown = t.baubles;
      const { glass, dull } = t.baubles;
      this.whole = new Float32Array([...glass.instanceMatrix.array, ...dull.instanceMatrix.array]);
      if (import.meta.env?.DEV && t.baubles.at.length !== BAUBLES.count) console.warn(`baubles: the tree has ${t.baubles.at.length}, shared/baubles.mjs says ${BAUBLES.count}`);
      this.show();
      this.shards.visible = true; // seen by the compiling (it skips what is hidden), at once hidden again
      this.precompile(this.shards);
      this.shards.visible = this.alive > 0;
    }
    this.flush();
    // Breaks the server didn't say back in time (turned down): whole again here.
    if (this.unechoed.size) {
      const now = performance.now();
      for (const [i, by] of this.unechoed) {
        if (now < by) continue;
        this.unechoed.delete(i);
        this.mend(i);
      }
    }
    // Back by themselves on this page after their time (and a little), should the server's word not come.
    if (this.broken.size) {
      const now = performance.now();
      for (const [i, until] of this.broken) if (now >= until) this.mend(i);
    }
    if (!this.alive) return;
    this.alive = 0;
    const s = this.state;
    for (let k = 0; k < SHARDS; k++) {
      const o = k * 10;
      if (s[o + 9] <= 0) continue;
      s[o + 9] -= dt;
      if (s[o + 9] <= 0) {
        this.shards.setMatrixAt(k, ZERO);
        continue;
      }
      this.alive++;
      s[o + 4] -= 9.81 * dt;
      for (let a = 0; a < 3; a++) {
        s[o + a + 3] *= 1 - 1.6 * dt; // thin glass slows in the air
        s[o + a] += s[o + a + 3] * dt;
        s[o + a + 6] += (5 + a * 3) * dt;
      }
      const size = 0.032 * Math.min(1, s[o + 9] / 0.4) * (k % 4 === 0 ? 0.45 : 1);
      _q.setFromEuler(_e.set(s[o + 6], s[o + 7], s[o + 8]));
      this.shards.setMatrixAt(k, _m.compose(_w.set(s[o], s[o + 1], s[o + 2]), _q, _s.set(size, size, size)));
    }
    this.shards.instanceMatrix.needsUpdate = true;
    this.shards.visible = this.alive > 0;
  }

  /**
   * Hide bauble `i` with its shards and (if `loud`) its tinkle; `paint`: a colour for every third shard. False if it
   * was broken already or there is no tree.
   */
  private shatter(i: number, loud: boolean, paint?: THREE.Color): boolean {
    if (!Number.isInteger(i) || i < 0 || i >= BAUBLES.count || this.broken.has(i)) return false;
    this.broken.set(i, performance.now() + BAUBLES.respawnMs + 10_000);
    this.setShown(i, false); // on the instances even while the tree is hidden, so it stays gone when it shows again
    const t = this.tree();
    if (!t || this.shown !== t.baubles) return true; // not drawn now: no shards
    const b = t.baubles.at[i];
    if (!b) return true;
    const [mesh, k] = this.instance(i);
    mesh.getColorAt(k, _c);
    t.tree.updateWorldMatrix(true, false);
    _v.set(b.x, b.y, b.z).applyMatrix4(t.tree.matrixWorld);
    const s = this.state;
    for (let n = 0; n < PER; n++) {
      const k2 = this.next;
      this.next = (this.next + 1) % SHARDS;
      const o = k2 * 10;
      // Out from the ball in every direction, a little upward.
      _w.set(Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1).normalize();
      s[o] = _v.x + _w.x * b.w;
      s[o + 1] = _v.y + _w.y * b.w;
      s[o + 2] = _v.z + _w.z * b.w;
      const speed = 1.2 + Math.random() * 2.2;
      s[o + 3] = _w.x * speed;
      s[o + 4] = _w.y * speed + 1;
      s[o + 5] = _w.z * speed;
      s[o + 6] = Math.random() * 6;
      s[o + 7] = Math.random() * 6;
      s[o + 8] = Math.random() * 6;
      s[o + 9] = LIFE * (0.6 + Math.random() * 0.4);
      this.shards.setColorAt(k2, n % 4 === 0 ? GLITTER : paint && n % 3 === 1 ? paint : _c); // every fourth a speck of glitter
    }
    if (this.shards.instanceColor) this.shards.instanceColor.needsUpdate = true;
    this.alive += PER;
    this.shards.visible = true;
    if (loud) this.tinkle(_v);
    return true;
  }

  private mend(i: number): void {
    if (!this.broken.delete(i)) return;
    this.setShown(i, true);
  }

  /** Every bauble as `broken` says (the tree just came, or a welcome). */
  private show(): void {
    if (!this.shown) return;
    for (let i = 0; i < this.shown.at.length; i++) this.setShown(i, !this.broken.has(i));
  }

  private instance(i: number): [THREE.InstancedMesh, number] {
    const b = this.shown!;
    return i < b.glossyN ? [b.glass, i] : [b.dull, i - b.glossyN];
  }

  private setShown(i: number, on: boolean): void {
    if (!this.shown || !this.whole || i >= this.shown.at.length) return;
    const [mesh, k] = this.instance(i);
    if (on) _m.fromArray(this.whole, i * 16);
    else _m.copy(ZERO);
    mesh.setMatrixAt(k, _m);
    mesh.instanceMatrix.needsUpdate = true;
  }

  private flush(): void {
    if (!this.pending.length) return;
    if (this.send(this.pending)) {
      const by = performance.now() + BAUBLES.echoMs;
      for (const i of this.pending) this.unechoed.set(i, by);
    }
    this.pending = [];
  }

  /** A bauble's thin glass popping: a short bright crack and three or four high bell-like rings, made in code. */
  private tinkle(at: THREE.Vector3): void {
    const ctx = sound.context();
    const dest = sound.at(at.x, at.y, at.z, 3);
    if (!ctx || !dest) return;
    const t = ctx.currentTime;
    if (!this.noise || this.noise.sampleRate !== ctx.sampleRate) {
      this.noise = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 0.18), ctx.sampleRate);
      const data = this.noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / data.length, 5) * (Math.random() < 0.03 ? 2.5 : 1);
    }
    const pop = ctx.createBufferSource();
    pop.buffer = this.noise;
    pop.playbackRate.value = 0.9 + Math.random() * 0.3;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 3200;
    const gain = ctx.createGain();
    gain.gain.value = 0.32;
    pop.connect(hp).connect(gain).connect(dest);
    pop.start(t);
    const rings = 3 + (Math.random() < 0.5 ? 1 : 0);
    for (let i = 0; i < rings; i++) {
      const o = ctx.createOscillator();
      o.frequency.value = 4200 + Math.random() * 3600;
      const g = ctx.createGain();
      const start = t + 0.01 + i * (0.035 + Math.random() * 0.05);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.setValueAtTime(0.045, start);
      g.gain.exponentialRampToValueAtTime(0.0001, start + 0.22);
      o.connect(g).connect(dest);
      o.start(t);
      o.stop(start + 0.25);
    }
  }
}
