import * as THREE from 'three';
import { CHURCH_LIFE, fromHand } from '../../shared/churchLife.mjs';
import type { Church } from '../../shared/church.mjs';
import { sound } from '../sound';
import type { Bells } from './bells';
import type { ChurchHead, ChurchLook } from './churchLook';

/**
 * What moves in the village church, and what you can do there (shared/churchLife.mjs, server/churchLife.mjs).
 *
 * - The clock's works on the tower's landing: the pendulum swings, the wheels jump on with every beat, with a slow deep tick.
 *   When the hour strikes (world/bells.ts) the wheel beside them runs and the big bell's clapper swings.
 * - The rope in the porch: the use key pulls it, and the small bell swings itself out over the village. Once in a while, for
 *   everyone together.
 * - The small candles on their stand in the transept: the use key lights the one you look at; it burns for twenty minutes and
 *   gives its light to the altar beside it. In multiplayer the server says which burn and when the bell rings.
 */

/** A part that moves: hung where it belongs, turning about its own middle (tools/church_things.py). */
export interface MovingPart { kind: string; which: number; mesh: THREE.Mesh; room: number }

/** Seconds there and back of a pendulum a metre and a half long, and how far it swings */
const PERIOD = 2.4;
const SWING = 0.055;
/** The escape wheel's teeth: half a tooth a beat; the others behind it slower */
const TEETH = 18;
/** The small bell: seconds between two strokes (half a swing), how far it swings, and what its wheel lets the rope run (m a radian) */
const HALF = 1.055;
const SWUNG = 0.52;
const RUN = 0.6;
/** How far a clapper swings to touch its bell */
const TOUCH = 0.42;
/** m from the clock within which it is heard */
const TICK_REACH = 11;
/** A flame of the small candles, as the other candles' (tools/church_things.py flame): out from its middle, up */
const FLAME: [number, number][] = [[0, 0], [0.0062, 0.007], [0.0078, 0.015], [0.0043, 0.028], [0, 0.041]];

export interface LifeDeps {
  bells: Bells;
  /** Tell the server; false when playing alone: then it happens here */
  send: (m: { t: 'candle'; i: number } | { t: 'rope' }) => boolean;
}

type Stroke = readonly [number, number];

export class ChurchLife {
  /** The candles that burn, by number, and until when (performance.now) */
  private readonly burning = new Map<number, number>();
  /** The rope is at rest again (performance.now), and one's own next candle */
  private rest = 0;
  private next = 0;
  /** What each bell does: since when (s), its strokes, and whether it swings */
  private readonly rung: ({ from: number; strokes: readonly Stroke[]; swings: boolean } | null)[] = [null, null];
  private parts: MovingPart[] = [];
  private look: ChurchLook | null = null;
  private flames: THREE.InstancedMesh | null = null;
  private places: THREE.Vector3[] = [];
  private readonly clock = new THREE.Vector3();
  private ticking: { source: AudioBufferSourceNode; at: AudioNode } | null = null;
  private readonly to = new THREE.Vector3();
  private readonly at = new THREE.Matrix4();
  private readonly time = { value: 0 };

  constructor(private readonly church: Church, private readonly deps: LifeDeps) {
    deps.bells.struck = (bell, strokes, swings) => (this.rung[bell] = { from: performance.now() / 1000, strokes, swings });
  }

  /** The flames of the small candles, none of them burning yet: made before the rest, for their shader (world/churchRooms.ts). */
  makeFlames(head: ChurchHead): THREE.InstancedMesh {
    const m = new THREE.InstancedMesh(new THREE.LatheGeometry(FLAME.map(([r, y]) => new THREE.Vector2(r, y)), 7), this.flame(), head.candles.length);
    m.name = 'church candle flames';
    m.userData.ignoreRay = true;
    m.frustumCulled = false;
    return m;
  }

  /** The rooms are drawn (again): their parts, their look, and its flames (makeFlames) where they hang. */
  attach(parts: MovingPart[], look: ChurchLook, flames: THREE.InstancedMesh, head: ChurchHead): void {
    this.parts = parts;
    this.look = look;
    this.flames = flames;
    parts.find((p) => p.kind === 'pendulum')?.mesh.getWorldPosition(this.clock);
    this.places = head.candles.map(([u, y, d]) => new THREE.Vector3(head.corner[0] + u * head.u[0] + d * head.d[0], y + head.floor, head.corner[1] + u * head.u[1] + d * head.d[1]));
    this.show();
  }

  /** They are let go: nothing to move until they are drawn again. */
  detach(look: ChurchLook): void {
    if (look !== this.look) return;
    (this.flames?.material as THREE.Material | undefined)?.dispose();
    this.flames?.dispose();
    this.flames = this.look = null;
    this.parts = [];
    this.hush();
  }

  private flame(): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
      name: 'church candle flame',
      uniforms: { uTime: this.time },
      vertexShader: /* glsl */ `
        uniform float uTime; varying float vHigh;
        void main() {
          vHigh = position.y / 0.041;
          float one = float( gl_InstanceID ) * 2.4;
          vec3 p = position;
          p.y *= 1.0 + 0.09 * sin( uTime * 9.1 + one ) * sin( uTime * 3.7 + one * 1.7 );
          p.xz += vHigh * vHigh * 0.0028 * vec2( sin( uTime * 4.3 + one ), cos( uTime * 3.1 + one * 1.3 ) );
          gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4( p, 1.0 );
        }`,
      fragmentShader: /* glsl */ `
        varying float vHigh;
        void main() {
          float h = clamp( vHigh, 0.0, 1.0 );
          vec3 c = mix( vec3( 0.5, 0.45, 0.9 ), mix( vec3( 1.0, 0.78, 0.42 ), vec3( 1.0, 0.5, 0.16 ), smoothstep( 0.55, 1.0, h ) ), smoothstep( 0.02, 0.3, h ) );
          gl_FragColor = vec4( c * ( 2.5 + 9.0 * smoothstep( 0.05, 0.45, h ) ), 1.0 );
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
  }

  /** The flames stand on the candles that burn; the look gets their light. */
  private show(): void {
    const { flames } = this;
    if (!flames) return;
    let n = 0;
    for (const i of this.burning.keys()) if (this.places[i]) flames.setMatrixAt(n++, this.at.makeTranslation(this.places[i]));
    flames.count = n;
    flames.visible = n > 0;
    flames.instanceMatrix.needsUpdate = true;
    this.look?.lit(n / CHURCH_LIFE.candles);
  }

  /**
   * What someone standing at (x, y, z), who looks along `way`, can do here: light a candle while one is left, pull the
   * rope when it hangs still. Null when the rooms aren't drawn.
   */
  near(x: number, y: number, z: number, way: THREE.Vector3): 'candle' | 'rope' | null {
    if (!this.look) return null;
    const { stand, rope } = this.church.anchors;
    for (const [what, spot] of [['candle', stand], ['rope', rope]] as const) {
      if (fromHand(spot, x, y, z) > CHURCH_LIFE.reach) continue;
      const dx = spot.x - x, dz = spot.z - z, far = Math.hypot(dx, dz);
      if (far > 0.35 && dx * way.x + dz * way.z < 0.55 * far * Math.hypot(way.x, way.z)) continue; // not behind you
      if (what === 'candle' ? this.burning.size < CHURCH_LIFE.candles : performance.now() > this.rest) return what;
    }
    return null;
  }

  /** The use key there: `eye` and `way` choose the candle. */
  use(what: 'candle' | 'rope', eye: THREE.Vector3, way: THREE.Vector3): void {
    const now = performance.now();
    if (what === 'rope') {
      if (now > this.rest && !this.deps.send({ t: 'rope' })) this.pull();
      return;
    }
    if (now < this.next) return;
    this.next = now + CHURCH_LIFE.candleMs;
    let best = -1, most = -Infinity;
    this.places.forEach((p, i) => {
      if (this.burning.has(i)) return;
      const k = this.to.copy(p).applyMatrix4(this.flames!.matrixWorld).sub(eye).normalize().dot(way);
      if (k > most) (most = k), (best = i);
    });
    if (best >= 0 && !this.deps.send({ t: 'candle', i: best })) this.light(best, CHURCH_LIFE.burnMs);
  }

  /** The server's word: a candle lit, some burnt out, the rope pulled. */
  told(m: { t: 'candle'; i?: number; ms?: number; out?: number[] } | { t: 'rope' }): void {
    if (m.t === 'rope') return this.pull();
    if (m.out) {
      for (const i of m.out) this.burning.delete(i);
      this.show();
    } else if (m.i !== undefined) this.light(m.i, m.ms ?? CHURCH_LIFE.burnMs);
  }

  /** On joining a game: the candles that burn there, with the ms each still has. */
  setAll(list: readonly (readonly [number, number])[]): void {
    const now = performance.now();
    this.burning.clear();
    for (const [i, ms] of list) this.burning.set(i, now + ms);
    this.show();
  }

  private light(i: number, ms: number): void {
    if (!Number.isInteger(i) || i < 0 || i >= CHURCH_LIFE.candles) return;
    this.burning.set(i, performance.now() + ms);
    this.show();
    this.spark();
  }

  private pull(): void {
    this.rest = performance.now() + CHURCH_LIFE.ropeMs;
    this.deps.bells.swing(CHURCH_LIFE.strokes);
  }

  /** Each frame: `ear` for what is heard near by, `inside`: whether anyone here sees or hears it. */
  update(ear: THREE.Vector3, inside: boolean): void {
    const ms = performance.now(), now = ms / 1000;
    this.time.value = now % 3600;
    let out = false;
    for (const [i, until] of this.burning) if (ms > until + 2000) out = this.burning.delete(i) || out; // the server says so sooner
    if (out) this.show();
    if (!this.look) return;
    this.tick(inside && ear.distanceTo(this.clock) < TICK_REACH, now);
    const small = this.swinging(1, now);
    for (const p of this.parts) {
      if (!p.mesh.visible) continue;
      if (p.kind === 'pendulum') p.mesh.rotation.z = SWING * Math.cos((2 * Math.PI * now) / PERIOD);
      else if (p.kind === 'wheel') p.mesh.rotation.z = this.wheel(p.which, now);
      else if (p.kind === 'bell') p.mesh.rotation.z = p.which ? small : 0.012 * this.clapped(0, now);
      else if (p.kind === 'clapper') p.mesh.rotation.z = p.which && this.rung[1]?.swings ? -0.12 * small : TOUCH * this.clapped(p.which, now);
      else if (p.kind === 'rope') p.mesh.position.y = -RUN * small;
    }
  }

  /** The going train: half a tooth of the escape wheel a beat, at the middle of the swing; the wheels behind it follow. */
  private wheel(which: number, now: number): number {
    if (which === 1) {
      const r = this.rung[0];
      const t = r ? now - r.from : -1;
      return t > 0 && r!.strokes.length && t < r!.strokes[r!.strokes.length - 1][0] + 1 ? -t * 2.1 : 0; // the striking train runs
    }
    const beats = (2 * now) / PERIOD + 0.5, whole = Math.floor(beats) % (TEETH * 2 * 9);
    const turn = (whole + THREE.MathUtils.smoothstep(beats - Math.floor(beats), 0, 0.07)) * (Math.PI / TEETH);
    return which === 3 ? turn : which === 2 ? -turn / 3 : turn / 9;
  }

  /** How far the bell on the rope hangs over: out and back with its strokes at the ends, dying away. */
  private swinging(bell: number, now: number): number {
    const r = this.rung[bell];
    if (!r?.swings) return 0;
    const t = now - r.from, first = r.strokes[0][0];
    if (t < 0 || t > 14) return 0;
    const env = THREE.MathUtils.smoothstep(t, 0, first) * Math.min(1, Math.exp(-(t - 3) / 2.6)) * (1 - THREE.MathUtils.smoothstep(t, 11, 14));
    return SWUNG * env * Math.cos((Math.PI * (t - first)) / HALF);
  }

  /** A clapper that a hammer's wire pulls: to the bell at every stroke, and back. 0 to 1. */
  private clapped(bell: number, now: number): number {
    const r = this.rung[bell];
    if (!r || r.swings) return 0;
    let a = 0;
    for (const [s] of r.strokes) {
      const t = now - r.from - s;
      if (t > -0.35 && t <= 0) a = Math.max(a, (1 + t / 0.35) ** 2);
      else if (t > 0 && t < 1.6) a += Math.exp(-t / 0.3) * Math.cos(t * 7.5);
    }
    return a;
  }

  /** The clock's slow tick, in step with its pendulum, while you are near it. */
  private tick(near: boolean, now: number): void {
    const c = near ? sound.context() : null;
    if (!c || c.state !== 'running') return this.hush();
    if (this.ticking) return;
    const at = sound.at(this.clock.x, this.clock.y, this.clock.z, 1.1);
    if (!at) return;
    const source = c.createBufferSource();
    source.buffer = beats(c);
    source.loop = true;
    source.connect(at);
    source.start(0, (now + PERIOD / 4) % PERIOD); // the beats fall where the pendulum hangs straight down
    this.ticking = { source, at };
  }

  private hush(): void {
    if (!this.ticking) return;
    this.ticking.source.stop();
    this.ticking.at.disconnect();
    this.ticking = null;
  }

  /** A taper touched to a wick: a short soft hiss at the stand. */
  private spark(): void {
    const c = sound.context(), { stand } = this.church.anchors;
    const at = c?.state === 'running' ? sound.at(stand.x, stand.y, stand.z, 0.9) : null;
    if (!c || !at) return;
    const n = Math.floor(c.sampleRate * 0.4), buffer = c.createBuffer(1, n, c.sampleRate), d = buffer.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.min(1, i / (0.02 * c.sampleRate)) * Math.exp((-6 * i) / n) * 0.14;
    const source = c.createBufferSource(), band = c.createBiquadFilter();
    source.buffer = buffer;
    band.type = 'bandpass';
    band.frequency.value = 3400;
    band.Q.value = 0.7;
    source.connect(band).connect(at);
    source.onended = () => at.disconnect();
    source.start();
  }
}

let beat: { of: BaseAudioContext; buffer: AudioBuffer } | null = null;
/** A swing of the tower clock: a deep knock of iron on wood, and the other half's, a little lower. */
function beats(c: AudioContext): AudioBuffer {
  if (beat?.of === c) return beat.buffer;
  const rate = c.sampleRate, buffer = c.createBuffer(1, Math.round(rate * PERIOD), rate), d = buffer.getChannelData(0);
  for (const [at, f, loud] of [[0, 410, 1], [PERIOD / 2, 330, 0.85]]) {
    const start = Math.round(at * rate);
    for (let i = 0; i < rate * 0.16; i++) {
      const t = i / rate;
      d[start + i] += loud * (0.2 * Math.sin(2 * Math.PI * f * t) * Math.exp(-t / 0.022) + 0.09 * Math.sin(2 * Math.PI * f * 3.62 * t) * Math.exp(-t / 0.012) + 0.12 * Math.sin(2 * Math.PI * 96 * t) * Math.exp(-t / 0.04)
        + 0.16 * (((i * 7919) % 101) / 50 - 1) * Math.exp(-t / 0.002));
    }
  }
  beat = { of: c, buffer };
  return buffer;
}
