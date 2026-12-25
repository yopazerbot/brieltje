import * as THREE from 'three';
import type { PlayDeps } from './play';
import { fed, plainOf, stoodInFor, type Uniforms } from './roomMade';

/**
 * The light over the stage of the Sparrenhof's party hall while someone plays there: two of its four lamps go up for them,
 * warm, and down again a while after.
 *
 * The hall's own light was worked out beforehand (world/cafeRoomsLook.ts), so its materials get a version with these lamps
 * in it: each a cone from where the lamp hangs, stopped by whoever plays, so their shadow falls on the curtain behind them.
 * It is drawn with only while a lamp is up. On the figures shine the two real lights of the café by the church, which has
 * no use for them meanwhile (world/keet.ts lend): not one light more in the scene. Its shaders are made beforehand. Medium
 * and up: on Low the hall stays as it is.
 */

/** The lamps on the café's plan: along the hall's front end (m), and how far each is tipped down (degrees); they hang on a bar at (`BAR`: from the front, over the floor), their light `OUT` m before that (tools/sparrenhof_rooms.py "par") */
const LAMPS = [[18.9, 17], [20.5, 27], [22.1, 27], [23.7, 17]] as const;
const BAR = [2.52, 2.47] as const;
const OUT = 0.14;
/** Their light: its colour, and how strong (cd) */
const WARM = new THREE.Color(1, 0.71, 0.44);
const STRONG = 13;
/** m: it reaches the people on the stage, not those behind the hall's wall */
const REACH = 4.6;
/** The cone: whole within so many degrees of its middle, nothing left beyond */
const CONE = [7, 24] as const;
/** s for a lamp to come up, to go down, and that it stays on after them */
const UP = 1.3;
const DOWN = 2.6;
const STAYS = 1.5;
/** Where on someone they shine: how far up, and m before them (on what they play) */
const CHEST = 0.66;
const FORE = 0.2;
/** m from the hall's end within which it is lit at all */
const NEAR = 48;

const at = (i: number): THREE.Vector3 => {
  const [d, tip] = LAMPS[i], a = THREE.MathUtils.degToRad(tip);
  return new THREE.Vector3(BAR[0] - OUT * Math.cos(a), BAR[1] - OUT * Math.sin(a), d);
};
const AT = LAMPS.map((_, i) => at(i));
const f = (v: number) => v.toFixed(4);

const PARS = /* glsl */ `
uniform vec3 hlUp[ 4 ];   // each lamp's light (cd)
uniform vec3 hlTo[ 4 ];   // the way it shines, on the café's plan
uniform vec4 hlBody[ 2 ]; // who stands in it: where, how high the crown is over the floor (y), how much of them (w)
const vec3 HL_AT[ 4 ] = vec3[ 4 ]( ${AT.map((p) => `vec3( ${f(p.x)}, ${f(p.y)}, ${f(p.z)} )`).join(', ')} );
// What one who stands at \`b\` lets by of the light that comes to \`p\` along \`l\`: a head over broad shoulders, softer the further behind.
float hlPast( vec3 p, vec3 l, float far, vec4 b ) {
  vec2 o = p.xz - b.xz;
  float t = clamp( - dot( o, l.xz ) / max( dot( l.xz, l.xz ), 1e-4 ), 0.0, far ), down = b.y - p.y - l.y * t;
  float wide = mix( 0.09, 0.215, smoothstep( 0.2, 0.36, down ) ), soft = 0.012 + 0.07 * t;
  return 1.0 - b.w * ( 1.0 - smoothstep( - soft, soft, length( o + l.xz * t ) - wide ) ) * smoothstep( - soft, soft, down );
}
// What comes from lamp \`i\` to \`p\`, and which way that is.
vec3 hlFrom( int i, vec3 p, out vec3 l ) {
  vec3 w = HL_AT[ i ] - p;
  float d = length( w );
  l = w / d;
  float cone = smoothstep( ${f(Math.cos(THREE.MathUtils.degToRad(CONE[1])))}, ${f(Math.cos(THREE.MathUtils.degToRad(CONE[0])))}, dot( - l, hlTo[ i ] ) );
  if ( cone <= 0.0 ) return vec3( 0.0 );
  for ( int k = 0; k < 2; k ++ ) if ( hlBody[ k ].w > 0.0 ) cone *= hlPast( p, l, d, hlBody[ k ] );
  return hlUp[ i ] * cone / max( d * d, 0.04 );
}
`;

/** A light like three's own, for what is rough and what shines. White things take less of it: the skins of the drums and the keys bleached in it, as close to the lamps as they are. */
const FINE = /* glsl */ `
float hlPale = 1.0 / ( 1.0 + 2.2 * dot( diffuseColor.rgb, vec3( 0.2126, 0.7152, 0.0722 ) ) );
for ( int i = 0; i < 4; i ++ ) {
  if ( hlUp[ i ].r <= 0.0 ) continue;
  vec3 l, e = hlFrom( i, vRoom, l );
  if ( e.r <= 0.0 ) continue;
  IncidentLight lamp;
  lamp.direction = normalize( ( viewMatrix * vec4( spAxes.x * l.x + spAxes.z * l.z, l.y, spAxes.y * l.x + spAxes.w * l.z, 0.0 ) ).xyz );
  lamp.color = e * hlPale;
  lamp.visible = true;
  RE_Direct( lamp, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
}
#include <lights_fragment_end>`;

/** Where they are put into the café's shaders; without them in there the hall stays as it is (hallLight.test.mjs). `OTHERS`: the share its things take of the scene's real lights, which here are for the figures only. */
const END = '#include <lights_fragment_end>';
const OTHERS = ['reflectedLight.directDiffuse *= 0.3;', 'reflectedLight.directSpecular *= 0.3;'] as const;

/** One of its materials with these lamps in it. */
function lit(own: THREE.Material, u: Uniforms): THREE.Material {
  const m = own.clone();
  m.onBeforeCompile = (s, r) => {
    own.onBeforeCompile(s, r);
    Object.assign(s.uniforms, u);
    s.fragmentShader = s.fragmentShader.replace('void main() {', () => `${PARS}\nvoid main() {`);
    for (const o of OTHERS) s.fragmentShader = s.fragmentShader.replace(o, o.replace('0.3', '0.0'));
    s.fragmentShader = s.fragmentShader.replace(END, () => FINE);
  };
  m.customProgramCacheKey = () => `${own.customProgramCacheKey()} stage`;
  stoodInFor(m, own);
  return m;
}

/** Who asks for light: which lamps, where they are (in the world), and how tall there (m over their floor). */
export interface Asks {
  lamps: readonly number[];
  x: number;
  y: number;
  z: number;
  tall: number;
}

class HallLight {
  private readonly up = { value: LAMPS.map(() => new THREE.Vector3()) };
  private readonly to = { value: LAMPS.map(() => new THREE.Vector3(-1, 0, 0)) };
  private readonly body = { value: [new THREE.Vector4(), new THREE.Vector4()] };
  private readonly uniforms: Uniforms = { hlUp: this.up, hlTo: this.to, hlBody: this.body };
  /** How far each lamp is up, and how strong that makes it (cd); how long it is still held (s) */
  private readonly level = LAMPS.map(() => 0);
  private readonly cd = LAMPS.map(() => 0);
  private readonly held = LAMPS.map(() => 0);
  private readonly asks = new Map<object, Asks>();
  /** The café's corner on the floor, and its plan's axes in the world (x, z of the one, x, z of the other) */
  private corner: THREE.Vector3 | null = null;
  private readonly axes = new THREE.Vector4();
  /** The hall's meshes that take part, and the versions made of their materials */
  private meshes: THREE.Mesh[] = [];
  private readonly versions = new Map<THREE.Material, THREE.Material>();
  private readonly ready = new Set<THREE.Material>();
  private looked = -9;
  private seen = -1;
  private on = false;
  /** Which of the café's rooms the hall is */
  private room = -1;

  /** `who` plays there, or nobody any more. */
  ask(who: object, a: Asks | null): void {
    if (a) this.asks.set(who, a);
    else this.asks.delete(who);
  }

  /** The hall is where this mesh of the café's stands. */
  here(m: THREE.Mesh): void {
    if (this.named(m)) this.room = roomOf(m);
  }

  /** Once a frame, at `now` (s), whoever of those on the stage asks first. */
  step(now: number, dt: number, eye: THREE.Vector3, deps: PlayDeps): void {
    if (Math.abs(now - this.seen) < 0.002) return;
    this.seen = now;
    const scene = deps.scene();
    if (scene && this.room >= 0 && now - this.looked > 1.5) {
      this.looked = now;
      if (deps.low()) this.forget();
      else this.find(scene, deps);
    }
    if (!this.corner) return;
    // Which lamps, and where to: between those who share one.
    const to = _to.map((v) => v.set(0, 0, 0));
    const n = LAMPS.map(() => 0);
    for (const a of this.asks.values()) {
      const p = this.plan(a.x, a.y, a.z, _p);
      p.x += FORE;
      p.y += CHEST * a.tall;
      for (const i of a.lamps) {
        to[i].add(p);
        n[i]++;
        this.held[i] = STAYS;
      }
    }
    let any = 0;
    LAMPS.forEach((_, i) => {
      if (n[i]) {
        const way = to[i].multiplyScalar(1 / n[i]).sub(AT[i]).normalize();
        const v = this.to.value[i];
        if (this.level[i] < 0.01) v.copy(way);
        else v.lerp(way, 1 - Math.exp(-dt * 2)).normalize();
      }
      this.held[i] = Math.max(0, this.held[i] - dt);
      this.level[i] = this.held[i] > 0 ? Math.min(1, this.level[i] + dt / UP) : Math.max(0, this.level[i] - dt / DOWN);
      any = Math.max(any, this.level[i]);
      const s = this.cd[i] = this.level[i] ** 2 * (3 - 2 * this.level[i]) * STRONG;
      this.up.value[i].set(WARM.r * s, WARM.g * s, WARM.b * s);
    });
    this.stand(dt);
    const far = Math.hypot(eye.x - this.corner.x, eye.z - this.corner.z) > NEAR;
    this.use(any > 0 && !far);
    if (this.on) this.figures(deps);
  }

  /** The two who can stand in it. */
  private stand(dt: number): void {
    const list = [...this.asks.values()].slice(0, 2);
    for (let k = 0; k < 2; k++) {
      const b = this.body.value[k], who = list[k];
      if (!who) {
        b.w = Math.max(0, b.w - dt * 2);
        continue;
      }
      const p = this.plan(who.x, who.y, who.z, _p);
      b.set(p.x, p.y + who.tall, p.z, Math.min(1, b.w + dt));
    }
  }

  /** A place in the world on the café's plan: along its front, over its floor, into the building. */
  private plan(x: number, y: number, z: number, out: THREE.Vector3): THREE.Vector3 {
    const { axes: a } = this, c = this.corner!;
    return out.set((x - c.x) * a.x + (z - c.z) * a.y, y - c.y, (x - c.x) * a.z + (z - c.z) * a.w);
  }

  /** On the figures: the two real lights where the two lamps are that are up furthest. */
  private figures(deps: PlayDeps): void {
    const [i, j] = LAMPS.map((_, k) => k).sort((a, b) => this.level[b] - this.level[a]);
    const { axes: a } = this, c = this.corner!;
    [i, j].forEach((k, n) => _at[n].set(c.x + a.x * AT[k].x + a.z * AT[k].z, c.y + AT[k].y, c.z + a.y * AT[k].x + a.w * AT[k].z));
    deps.lamps?.(_at, WARM, [i, j].map((k) => this.cd[k]), REACH);
  }

  /** The hall's meshes as they are drawn now: they come and go, and are made anew with another graphics setting. */
  private find(scene: THREE.Object3D, deps: PlayDeps): void {
    const found: THREE.Mesh[] = [];
    scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && this.named(m) && roomOf(m) === this.room) found.push(m);
    });
    if (!found.length) return this.forget();
    const kept = new Set(found);
    for (const m of this.meshes) if (!kept.has(m)) m.material = plainOf(m.material as THREE.Material);
    this.meshes = found;
    const own = new Set(found.map((m) => plainOf(m.material as THREE.Material)));
    for (const [k, v] of this.versions) {
      if (own.has(k)) continue;
      v.dispose();
      this.versions.delete(k);
      this.ready.delete(k);
    }
    // One of each kind made now, beside the game.
    const fresh = new THREE.Group();
    const kinds = new Set<string>();
    for (const m of found) {
      const k = plainOf(m.material as THREE.Material);
      if (this.versions.has(k)) continue;
      const u = fed(k);
      if (!u) continue;
      this.corner = (u.spAt.value as THREE.Vector3).clone();
      this.axes.copy(u.spAxes.value as THREE.Vector4);
      const v = lit(k, this.uniforms);
      this.versions.set(k, v);
      if (kinds.has(v.customProgramCacheKey())) continue;
      kinds.add(v.customProgramCacheKey());
      const one = new THREE.Mesh(m.geometry, v);
      one.matrixAutoUpdate = false;
      fresh.add(one);
    }
    const made = [...this.versions.keys()].filter((k) => !this.ready.has(k));
    if (!made.length) return this.dress();
    const done = () => {
      for (const k of made) if (this.versions.has(k)) this.ready.add(k);
      this.dress();
    };
    if (fresh.children.length) void deps.compile(fresh).then(done);
    else done();
  }

  /** The café's own way of drawing things, in one of its rooms (not its glasses). */
  private named(m: THREE.Mesh): boolean {
    const own = m.material as THREE.Material;
    return /^sparrenhof (things|shell|cut)$/.test(own.name) && !!m.geometry.attributes.more;
  }

  private use(on: boolean): void {
    if (on === this.on) return;
    this.on = on;
    this.dress();
  }

  /** The versions with these lamps, or the café's own. */
  private dress(): void {
    for (const m of this.meshes) {
      const own = plainOf(m.material as THREE.Material);
      m.material = this.on && this.ready.has(own) ? this.versions.get(own)! : own;
    }
  }

  /** Nobody is near any more: all as it was. */
  out(): void {
    this.asks.clear();
    this.level.fill(0);
    this.held.fill(0);
    this.use(false);
  }

  private forget(): void {
    for (const m of this.meshes) m.material = plainOf(m.material as THREE.Material);
    for (const v of this.versions.values()) v.dispose();
    this.versions.clear();
    this.ready.clear();
    this.meshes = [];
    this.corner = null;
  }
}

/** Which of the café's rooms a mesh is in: the last byte of each of its corners. */
const roomOf = (m: THREE.Mesh): number => (m.geometry.attributes.more as THREE.BufferAttribute).array[3];

const _p = new THREE.Vector3();
const _to = LAMPS.map(() => new THREE.Vector3());
const _at = [new THREE.Vector3(), new THREE.Vector3()];

/** One for the whole hall. */
export const hallLight = new HallLight();
