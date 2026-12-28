import * as THREE from 'three';
import { crackTexture } from './carDamage';
import type { Inside, Pane, Wiper } from './carInside';
import { sound } from '../sound';
import { noiseOf } from '../toys/tones';
import { glass, GLASS_HASH } from './glassLook';
import { wet } from './wetGround';

/**
 * Rain on the glass of the car you sit in, and the wipers that take it off (world/carCockpit.ts).
 *
 * Each drop is a lens: it shows the street upside down, from the picture of the surroundings the windows already use
 * (world/glassLook.ts GlassProbe). A drop is born, grows, and after some seconds joins the water that runs off; on the
 * windscreen those born before the blade last passed are gone, so behind it the glass is clear and fills up again, as it
 * does in a car. When it passed is worked out for every spot from where the blade is now; nothing is stored. At speed
 * the wind drives the drops up the windscreen and back along the side windows.
 *
 * The wipers go by themselves while it rains and someone drives: with pauses in light rain, to and fro in heavy rain.
 * Their arms lie on the glass, which is bent, so their corners are laid on it every picture they move. Medium and up
 * have the lenses; Low has the wipers.
 */

/** s a blade takes there and back; and how long it waits in light rain */
const STROKE = 1.35;
const WAIT = 2.6;
/** Rows across a windscreen's net and up it, as tools/car_inside.py makes it */
const NET = [33, 21] as const;
const RAD = Math.PI / 180;
/** m the glass's wet side lies outside the pane's net: clear of the pillars' lining */
const OUT = 0.007;
/** s after the rain in which the last drops go: the longest any of them lives */
const LAST = 30;

/** Where in its stroke (0: lying, 1: standing) a blade is `t` s after it set off, and whether it is on its way back. */
export function wiped(t: number): number {
  return t <= 0 || t >= STROKE ? 0 : (1 - Math.cos((2 * Math.PI * t) / STROKE)) / 2;
}
/** s between two strokes' starts when it rains this hard (0 to 1). */
export const between = (rain: number): number => STROKE + WAIT * (1 - THREE.MathUtils.smoothstep(rain, 0.15, 0.6));

const vertexShader = /* glsl */ `
attribute vec3 flow; // the way the wind drives the drops along the pane (across, up), and 1 on the windscreen
varying vec2 vAt;
varying vec3 vFlow;
varying vec3 vWorld;
varying vec3 vN;
varying vec3 vT;
varying vec3 vB;
attribute vec3 along;
void main() {
  vAt = uv;
  vFlow = flow;
  vec4 w = modelMatrix * vec4( position, 1.0 );
  vWorld = w.xyz;
  vN = normalize( mat3( modelMatrix ) * normal );
  vT = normalize( mat3( modelMatrix ) * along );
  vB = cross( vN, vT );
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const fragmentShader = /* glsl */ `
precision highp float;
uniform samplerCube glassProbe;
uniform float glassProbeOn;
uniform float rain;     // 0 to 1: how hard it comes down now
uniform float wetness;  // 0 to 1: how much of what fell is still there
uniform float dry;      // s since the last drop fell
uniform float time;
uniform vec2 slide;     // m the wind and the weight have driven the drops so far
uniform vec4 blades[ 2 ];  // where it turns (across, up), its reach, its lying angle
uniform float sweep[ 2 ];  // rad from lying to standing
uniform vec3 stroke;    // s since the last stroke began, s between strokes, s since the wipers last stood still for good
uniform vec3 haze;
uniform sampler2D web;  // the cracks a crash leaves (world/carDamage.ts)
uniform vec3 crack;     // how much of them shows, and where they start (across, up)
varying vec2 vAt;
varying vec3 vFlow;
varying vec3 vWorld;
varying vec3 vN;
varying vec3 vT;
varying vec3 vB;
${GLASS_HASH}
const float STROKE = ${STROKE.toFixed(3)};

// s since a blade last passed this spot (long, where none comes).
float since( vec2 p, vec4 b, float turn ) {
  vec2 d = p - b.xy;
  float r = length( d );
  if ( r > b.z || r < 0.06 ) return 1e3;
  float s = ( atan( d.y, d.x ) - b.w ) / turn;
  if ( s < 0.0 || s > 1.0 ) return 1e3;
  float there = acos( 1.0 - 2.0 * s ) / 6.2831853 * STROKE;
  float back = STROKE - there;
  float t = stroke.x;
  if ( t > back ) return t - back;
  if ( t > there ) return t - there;
  return t + stroke.y - back; // the stroke before
}

// The drops of one size: the way the glass leans in it, and how much of the spot it covers.
vec3 drops( vec2 p, float cell, float size, float life, float seed, float age, float fill ) {
  vec2 g = p / cell;
  g.y += 7.0 * glassHash( vec2( floor( g.x ), seed + 53.9 ) ); // no rows
  vec2 c = floor( g );
  float a = glassHash( c + seed );
  float b = glassHash( c + seed + 31.7 );
  float e = glassHash( c + seed + 67.1 );
  float lives = life * ( 0.6 + 0.8 * b );
  float old = fract( time / lives + a ) * lives;   // s since it fell
  if ( old > age || old < dry || e > fill ) return vec3( 0.0 );
  float grown = min( 1.0, old * 6.0 ) * ( 0.75 + 0.25 * old / lives );
  float r = size * ( 0.35 + 0.65 * b * b ) * grown;
  vec2 at = ( vec2( a, glassHash( c + seed + 11.3 ) ) - 0.5 ) * max( 0.0, cell - 2.4 * r );
  vec2 d = ( g - c - 0.5 ) * cell - at;
  d *= 1.0 + 0.35 * vec2( sin( atan( d.y, d.x ) * 3.0 + a * 40.0 ) );  // none is quite round
  float k = dot( d, d ) / ( r * r );
  return k < 1.0 ? vec3( d / r, smoothstep( 1.0, 0.75, k ) ) : vec3( 0.0 );
}

// Drops that run, each in a lane of its own along \`way\`, with a thin trail behind.
vec3 runners( vec2 p, vec2 way, float gone, float lane, float seed, float age, float fill ) {
  vec2 side = vec2( way.y, - way.x );
  float across = dot( p, side );
  float col = floor( across / lane );
  float h = glassHash( vec2( col, seed ) );
  float h2 = glassHash( vec2( col, seed + 3.0 ) );
  if ( h2 > fill ) return vec3( 0.0 );
  float v = dot( p, way );
  float x = ( fract( across / lane ) - 0.5 ) * lane + lane * 0.22 * sin( v * 31.0 + h * 40.0 ) + lane * 0.1 * sin( v * 83.0 + h2 * 9.0 );
  float run = 0.55 + 0.5 * h2;
  float q = mod( gone * ( 0.55 + 0.9 * h ) - v + h * 7.0, run );  // m the drop's head is ahead of this spot
  float r = lane * 0.13 * ( 0.7 + 0.6 * h );
  vec2 d = vec2( x, min( q, run - q ) );
  float k = dot( d, d ) / ( r * r );
  if ( k < 1.0 ) return vec3( side * d.x / r - way * ( q < run - q ? q : q - run ) / r, smoothstep( 1.0, 0.7, k ) );
  float trail = ( 1.0 - q / run ) * step( abs( x ), r * 0.55 );
  if ( trail > 0.0 && age > 0.25 ) {
    // It breaks up into beads.
    float bead = 0.5 + 0.5 * sin( v * 420.0 + h * 20.0 );
    return vec3( side * x / ( r * 0.55 ) * 0.8, trail * bead * 0.8 );
  }
  return vec3( 0.0 );
}

void main() {
  float age = 1e3;
  if ( vFlow.z > 0.5 ) age = min( stroke.z, min( since( vAt, blades[ 0 ], sweep[ 0 ] ), since( vAt, blades[ 1 ], sweep[ 1 ] ) ) );
  if ( stroke.z < 0.0 ) age = 1e3;
  float px = length( fwidth( vAt ) );
  vec3 d = vec3( 0.0 );
  float fill = wetness;
  // The large ones over the small.
  vec3 n = drops( vAt + slide.x * 0.012 * vFlow.xy, 0.0062, 0.0021, 9.0, 1.0, age, 0.85 * fill );
  if ( n.z > d.z ) d = n;
  n = drops( vAt + 0.37, 0.0135, 0.0045, 14.0, 5.0, age, 0.75 * fill );
  if ( n.z > 0.3 ) d = n;
  n = drops( vAt + 0.71, 0.034, 0.0078, 21.0, 9.0, age, 0.45 * fill );
  if ( n.z > 0.3 ) d = n;
  float windy = length( vFlow.xy ) * slide.x;
  if ( age > 0.12 ) {
    vec2 way = normalize( vFlow.xy * max( 0.0001, slide.y ) + vec2( 0.0, -1.0 ) * ( 1.0 - min( 1.0, slide.y ) ) );
    n = runners( vAt, way, windy + time * 0.05 * ( 1.0 - min( 1.0, slide.y ) ), 0.045, 3.0, age, 0.55 * rain + 0.12 * wetness * max( 0.0, 1.0 - dry / 6.0 ) );
    if ( n.z > 0.3 ) d = n;
  }
  float seen = d.z * ( 1.0 - smoothstep( 0.0025, 0.006, px ) );
  vec3 V = normalize( vWorld - cameraPosition );
  // A drop turns the picture round: its left shows what is on the right.
  vec3 look = normalize( V - ( vT * d.x + vB * d.y ) * 1.25 );
  vec3 c = glassProbeOn > 0.5 ? min( textureLod( glassProbe, look, 1.0 ).rgb, vec3( 200.0 ) ) : haze;
  float rim = dot( d.xy, d.xy );
  c *= 1.0 - 0.55 * rim * rim;
  // Fine spray between the drops: a veil that comes back behind the blade.
  float veil = 0.05 * wetness * min( 1.0, age * 0.5 ) * max( 0.0, 1.0 - dry / 15.0 );
  float a = max( seen * 0.94, veil );
  if ( crack.x > 0.0 && vFlow.z > 0.5 ) {
    // The light catches in them: pale by day, hardly there at night.
    vec4 w = texture2D( web, ( vAt - crack.yz ) / 1.4 + 0.5 );
    float line = w.r * smoothstep( 1.02 - crack.x, 1.06 - crack.x, w.g );
    if ( line > a ) {
      gl_FragColor = vec4( min( haze * 0.9, vec3( 60000.0 ) ), line * 0.8 );
      return;
    }
  }
  gl_FragColor = vec4( min( mix( haze, c, seen / max( a, 1e-4 ) > 0.5 ? 1.0 : 0.0 ), vec3( 60000.0 ) ), a );
}`;

const _p = new THREE.Vector3();
const _q = new THREE.Vector3();
const _n = new THREE.Vector3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();

/** The windscreen's net: a place on it by metres across and up, and the way its glass faces there (to the inside). */
export class Bent {
  private readonly at: Float32Array;
  readonly half: number;
  readonly low: number;
  readonly high: number;

  constructor(pane: Pane) {
    const p = pane.geometry.getAttribute('position');
    const uv = pane.geometry.getAttribute('uv');
    let [half, low, high] = [0, Infinity, -Infinity];
    for (let i = 0; i < uv.count; i++) {
      half = Math.max(half, uv.getX(i));
      low = Math.min(low, uv.getY(i));
      high = Math.max(high, uv.getY(i));
    }
    [this.half, this.low, this.high] = [half, low, high];
    this.at = new Float32Array(NET[0] * NET[1] * 3);
    for (let i = 0; i < uv.count; i++) {
      const [a, b] = [Math.round(((uv.getX(i) + half) / (2 * half)) * (NET[0] - 1)), Math.round(((uv.getY(i) - low) / (high - low)) * (NET[1] - 1))];
      this.at.set([p.getX(i), p.getY(i), p.getZ(i)], (b * NET[0] + a) * 3);
    }
  }

  private corner(a: number, b: number, out: THREE.Vector3): THREE.Vector3 {
    return out.fromArray(this.at, (b * NET[0] + a) * 3);
  }

  point(x: number, y: number, out: THREE.Vector3, normal?: THREE.Vector3): THREE.Vector3 {
    const u = THREE.MathUtils.clamp(((x + this.half) / (2 * this.half)) * (NET[0] - 1), 0, NET[0] - 1.001);
    const v = THREE.MathUtils.clamp(((y - this.low) / (this.high - this.low)) * (NET[1] - 1), 0, NET[1] - 1.001);
    const [i, j] = [Math.floor(u), Math.floor(v)];
    const [s, t] = [u - i, v - j];
    this.corner(i, j, _a);
    this.corner(i + 1, j, _b);
    this.corner(i, j + 1, _c);
    if (normal) normal.subVectors(_b, _a).cross(_q.subVectors(_c, _a)).normalize();
    this.corner(i + 1, j + 1, _q);
    return out.set(0, 0, 0).addScaledVector(_a, (1 - s) * (1 - t)).addScaledVector(_b, s * (1 - t)).addScaledVector(_c, (1 - s) * t).addScaledVector(_q, s * t);
  }
}

/** A blade's cross sections, from where it turns to its tip: m along, half as wide, its foot and its top over the glass (m, outwards), and a step to the side. */
const ARM: [number, number, number, number, number][] = [
  [-0.02, 0.011, 0.012, 0.030, 0], [0.03, 0.011, 0.012, 0.032, 0], [0.16, 0.007, 0.018, 0.034, 0], [0.55, 0.0045, 0.020, 0.030, 0], [0.56, 0.0045, 0.018, 0.028, 0],
];
const BLADE: [number, number, number, number, number][] = Array.from({ length: 9 }, (_, i) => {
  const t = i / 8;
  return [0.1 + 0.9 * t, 0.0075 - 0.004 * Math.abs(2 * t - 1) ** 3, 0.0005, 0.014 - 0.007 * Math.abs(2 * t - 1) ** 2, 0];
});

const u = {
  glassProbe: glass.probe, glassProbeOn: glass.probeOn, rain: { value: 0 }, wetness: { value: 0 }, dry: { value: 0 }, time: { value: 0 }, slide: { value: new THREE.Vector2() },
  blades: { value: [new THREE.Vector4(), new THREE.Vector4()] }, sweep: { value: [1, 1] }, stroke: { value: new THREE.Vector3(10, 10, -1) }, haze: { value: new THREE.Color() },
  web: { value: null as THREE.Texture | null }, crack: { value: new THREE.Vector3() },
};

export class CarRain {
  readonly group = new THREE.Group();
  private readonly glass: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly arms: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> | null = null;
  private readonly bent: Bent | null;
  private readonly wipers: Wiper[];
  /** s since the last stroke began, and until the next */
  private t = 10;
  private every = STROKE;
  /** Since when the wipers have been going (s), or -1: they stand still and nothing was wiped */
  private going = -1;
  /** s since it stopped: no new drops, the last ones run off */
  private dry = LAST;
  private laid = -1;

  constructor(inside: Inside, private readonly fine: () => boolean, black: THREE.MeshStandardMaterial) {
    this.wipers = inside.wipers;
    const screen = inside.panes.find((p) => p.name === 'Windscreen');
    this.bent = screen ? new Bent(screen) : null;
    this.glass = new THREE.Mesh(together(inside.panes), rainLook());
    this.glass.renderOrder = 6;
    this.glass.visible = false;
    this.group.add(this.glass);
    this.wipers.forEach(([x, y, l, a0, a1], i) => {
      u.blades.value[i].set(x, y, l + 0.02, a0 * RAD);
      u.sweep.value[i] = (a1 - a0) * RAD;
    });
    if (this.bent && this.wipers.length) {
      const n = this.wipers.length * (ARM.length + BLADE.length) * 4;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
      g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
      const index: number[] = [];
      let at = 0;
      for (let w = 0; w < this.wipers.length; w++) {
        for (const part of [ARM, BLADE]) {
          for (let i = 0; i < part.length - 1; i++) {
            for (let k = 0; k < 4; k++) {
              const [a, b, c, d] = [at + i * 4 + k, at + i * 4 + ((k + 1) % 4), at + i * 4 + 4 + ((k + 1) % 4), at + i * 4 + 4 + k];
              index.push(a, b, c, a, c, d);
            }
          }
          at += part.length * 4;
        }
      }
      g.setIndex(index);
      this.arms = new THREE.Mesh(g, black);
      this.arms.frustumCulled = false;
      this.group.add(this.arms);
      this.lay(0);
    }
    for (const o of this.group.children) {
      o.userData.ignoreRay = true;
      o.raycast = () => {};
    }
  }

  /** Every picture: `speed` m/s ahead, `driven`: someone is at the wheel, `haze`: the light in the air, `cracks` in the windscreen (world/carDamage.ts). */
  update(dt: number, speed: number, driven: boolean, haze: THREE.Color, cracks: [number, number] = [0, 0]): void {
    u.crack.value.set(cracks[0], cracks[1], this.bent ? this.bent.low + (this.bent.high - this.bent.low) * 0.45 : 0);
    if (cracks[0] > 0) u.web.value ??= crackTexture();
    const [rain, wetness] = [wet.rain.value, Math.min(1, wet.amount.value * 1.4)];
    u.rain.value = rain;
    u.wetness.value = wetness;
    u.time.value = (u.time.value + dt) % 7200;
    u.haze.value.copy(haze);
    // The wind on the glass: from some 30 km/h on it drives the drops.
    const wind = THREE.MathUtils.smoothstep(Math.abs(speed), 6, 17);
    u.slide.value.x = (u.slide.value.x + dt * wind * (0.1 + 0.022 * Math.abs(speed))) % 700;
    u.slide.value.y = wind;
    this.dry = rain > 0.04 ? 0 : this.dry + dt;
    u.dry.value = this.dry;
    this.glass.visible = (this.dry < LAST || cracks[0] > 0) && this.fine();
    // The wipers: another stroke while it rains, and one or two after.
    this.t += dt;
    const on = driven && (rain > 0.04 || (this.dry < 5 && this.going >= 0));
    if (this.t >= this.every) {
      if (on) {
        this.t = this.t < this.every + 0.1 ? this.t - this.every : 0;
        this.every = between(rain);
        if (this.going < 0) this.going = 0;
        swish();
      } else if (this.t > 30) this.going = -1; // what falls now stays
    }
    if (this.going >= 0) this.going += dt;
    u.stroke.value.set(this.t, this.every, this.going);
    const s = wiped(this.t);
    if (s !== this.laid) this.lay(s);
  }

  /** The arms and blades on the glass, `s` of the way up. */
  private lay(s: number): void {
    this.laid = s;
    const { arms, bent } = this;
    if (!arms || !bent) return;
    const pos = arms.geometry.getAttribute('position') as THREE.BufferAttribute;
    const nor = arms.geometry.getAttribute('normal') as THREE.BufferAttribute;
    let i = 0;
    for (const [x, y, l, a0, a1] of this.wipers) {
      const a = (a0 + (a1 - a0) * s) * RAD;
      const [cx, cy] = [Math.cos(a), Math.sin(a)];
      for (const part of [ARM, BLADE]) {
        for (const [r, half, low, top] of part) {
          for (const [side, up] of [[-1, 0], [1, 0], [0.6, 1], [-0.6, 1]] as const) {
            const [px, py] = [x + cx * r * l - cy * half * side, y + cy * r * l + cx * half * side];
            bent.point(px, py, _p, _n);
            _p.addScaledVector(_n, -OUT - (up ? top : low)); // outside the glass
            pos.setXYZ(i, _p.x, _p.y, _p.z);
            // Which way this corner looks: out, and to its side.
            bent.point(px - cy * 0.01 * side, py + cx * 0.01 * side, _q).sub(_p).normalize();
            _q.addScaledVector(_n, up ? -1.2 : 0.2).normalize();
            nor.setXYZ(i, _q.x, _q.y, _q.z);
            i++;
          }
        }
      }
    }
    pos.needsUpdate = nor.needsUpdate = true;
  }

  dispose(): void {
    this.group.removeFromParent();
    this.glass.geometry.dispose();
    this.arms?.geometry.dispose();
  }
}

/** What a stroke sounds like from the seat: the rubber up the glass and back, with a soft knock where it turns. Quiet: it goes on as long as the rain. */
function swish(): void {
  const ctx = sound.context();
  const to = sound.out();
  if (!ctx || !to || ctx.state !== 'running') return;
  for (const [when, from, till, loud] of [[0.05, 620, 900, 0.03], [STROKE / 2 + 0.05, 820, 540, 0.024]]) {
    const t = ctx.currentTime + when;
    const n = ctx.createBufferSource();
    n.buffer = noiseOf(ctx);
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.Q.value = 1.1;
    band.frequency.setValueAtTime(from, t);
    band.frequency.linearRampToValueAtTime(till, t + STROKE / 2 - 0.08);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(loud, t + STROKE / 4);
    g.gain.linearRampToValueAtTime(0, t + STROKE / 2 - 0.1);
    n.connect(band).connect(g).connect(to);
    n.start(t, Math.random() * 0.3);
    n.stop(t + STROKE / 2);
    const o = ctx.createOscillator();
    o.frequency.value = 74;
    const k = ctx.createGain();
    const end = t + STROKE / 2 - 0.09;
    k.gain.setValueAtTime(0, end);
    k.gain.linearRampToValueAtTime(0.035, end + 0.008);
    k.gain.exponentialRampToValueAtTime(0.0002, end + 0.09);
    o.connect(k).connect(to);
    o.start(end);
    o.stop(end + 0.1);
  }
}

let look: THREE.ShaderMaterial | null = null;
/** One program for every car's glass; its numbers are those of the car you sit in now. */
export const rainLook = (): THREE.ShaderMaterial =>
  (look ??= new THREE.ShaderMaterial({ name: 'CarRain', vertexShader, fragmentShader, uniforms: u, transparent: true, depthWrite: false, side: THREE.DoubleSide }));

/** Which way the wind drives the drops on each pane (across, up), as its own numbers run. */
const FLOW: Record<string, [number, number, number]> = {
  Windscreen: [0, 1, 1], SideL: [-1, -0.25, 0], SideL2: [-1, -0.25, 0], SideR: [1, -0.25, 0], SideR2: [1, -0.25, 0], Rear: [0, -0.2, 0], Roof: [0, 1, 0],
};

/** The panes as one, with the flow on their corners. */
function together(panes: Pane[]): THREE.BufferGeometry {
  const [pos, nor, uv, flow, along, index]: number[][] = [[], [], [], [], [], []];
  for (const { name, geometry: g } of panes) {
    const base = pos.length / 3;
    const [p, n, t] = [g.getAttribute('position'), g.getAttribute('normal'), g.getAttribute('uv')];
    // The way "across" runs on the pane: one for the whole of it will do.
    const across = new THREE.Vector3();
    let most = 0;
    for (let i = 1; i < p.count; i++) {
      const du = t.getX(i) - t.getX(0);
      if (Math.abs(t.getY(i) - t.getY(0)) > 1e-3 || Math.abs(du) <= most) continue;
      most = Math.abs(du);
      across.fromBufferAttribute(p, i).sub(_a.fromBufferAttribute(p, 0)).multiplyScalar(Math.sign(du));
    }
    across.normalize();
    for (let i = 0; i < p.count; i++) {
      _n.fromBufferAttribute(n, i);
      pos.push(p.getX(i) - _n.x * OUT, p.getY(i) - _n.y * OUT, p.getZ(i) - _n.z * OUT);
      nor.push(_n.x, _n.y, _n.z);
      _q.copy(across).addScaledVector(_n, -across.dot(_n)).normalize();
      along.push(_q.x, _q.y, _q.z);
      uv.push(t.getX(i), t.getY(i));
      flow.push(...(FLOW[name] ?? [0, 0, 0]));
    }
    const order = g.index ? [...(g.index.array as Uint32Array)] : [...Array(p.count).keys()];
    for (const i of order) index.push(base + i);
  }
  const out = new THREE.BufferGeometry();
  const set = (name: string, list: number[], size: number) => out.setAttribute(name, new THREE.Float32BufferAttribute(list, size));
  set('position', pos, 3);
  set('normal', nor, 3);
  set('uv', uv, 2);
  set('flow', flow, 3);
  set('along', along, 3);
  out.setIndex(index);
  return out;
}
