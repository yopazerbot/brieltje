import * as THREE from 'three';
import { phone } from '../device';
import { terrain } from './terrain';
import { TreadField, type Gait } from './treadField';

/**
 * The plants give way to whoever goes through them: grass, ferns, reeds and crops bend aside for legs, hooves, wheels and
 * bumpers, spring back past where they stood, and lie flat for a while where they were trodden on. What happened where is kept
 * in one square of cells round the eye (world/treadField.ts); here it becomes one small picture (four bytes a cell) that every
 * plant's shader reads at its foot. Medium and up; a phone's shaders hold none of it and it never makes the picture.
 *
 * Big games keep such a map too (a texture round the player that everything that moves writes into, read by the foliage).
 */

/** The square: 192 cells of 20 cm, 38 m across; the plants beyond it stand as ever. */
const CELLS = 192;
const CELL = 0.2;

/** How they go through it (m, s): a person's legs, a horse, a cat, a bicycle, a tyre, a car's bumper and belly. */
export const GAITS = {
  person: { aside: 0.5, under: 0.24, flat: 0.85, stay: 14 },
  horse: { aside: 0.75, under: 0.36, flat: 0.95, stay: 20 },
  cat: { aside: 0.22, under: 0, flat: 0, stay: 1 },
  bike: { aside: 0.3, under: 0.08, flat: 0.95, stay: 18 },
  tyre: { aside: 0.26, under: 0.15, flat: 1, stay: 40 },
  belly: { aside: 1, under: 0.85, flat: 0.35, stay: 6 },
} satisfies Record<string, Gait>;

/** Over the open ground by more than this and it is a roof, a bridge or a floor: nothing to tread on (m). */
const OVER = 0.5;

/**
 * `treadMap`: x, z how the plants lean (0.5 = upright), then how flat they lie. `treadArea`: the eye's x and z, one over the
 * square's side, and whether it is on (0 or 1). The same objects in every material.
 */
export const treadUniforms: Record<string, THREE.IUniform> = phone ? {} : { treadMap: { value: null }, treadArea: { value: new THREE.Vector4(0, 0, 1, 0) } };

/**
 * `treadAt(p)` at the world's (x, z): xy the lean (-1 to 1 each way), z how flat. `treadPlant(p, im, give, press, at)`: a
 * plant's point `at`, in its instance's own axes (`im`), as the tread at `p` has it: `give` how far it goes along with a push,
 * `press` how much of its height goes when it lies.
 */
export const TREAD_GLSL = phone
  ? /* glsl */ `
vec3 treadAt( vec2 p ) { return vec3( 0.0 ); }
float treadShine( vec3 t, vec2 away ) { return 1.0; }
void treadPlant( vec2 p, mat4 im, float give, float press, inout vec3 at ) {}
`
  : /* glsl */ `
uniform sampler2D treadMap;
uniform vec4 treadArea;
vec3 treadAt( vec2 p ) {
  if ( treadArea.w <= 0.0 ) return vec3( 0.0 );
  vec2 off = abs( p - treadArea.xy ) * treadArea.z;
  float inside = 1.0 - smoothstep( 0.42, 0.48, max( off.x, off.y ) );
  if ( inside <= 0.0 ) return vec3( 0.0 );
  vec4 t = textureLod( treadMap, p * treadArea.z, 0.0 );
  return vec3( t.xy * 2.0 - 256.0 / 255.0, t.z ) * inside;
}
// Trodden grass shows its sides: paler where it lies away from you, darker where it lies towards you, as a mown lawn's stripes
// (light, so on the screen it is about half of these numbers).
float treadShine( vec3 t, vec2 away ) {
  return max( 0.4, 1.0 + min( 1.0, t.z ) * ( 0.65 * dot( t.xy, away ) / max( 0.35, length( t.xy ) ) - 0.22 ) );
}
void treadPlant( vec2 p, mat4 im, float give, float press, inout vec3 at ) {
  vec3 t = treadAt( p );
  float lean = dot( t.xy, t.xy );
  if ( t.z + lean < 1e-4 ) return;
  // What stands higher than a hip goes along no further than that: the legs push at its foot.
  vec3 w = vec3( t.x, 0.0, t.y ) * give * min( max( at.y, 0.0 ) * length( im[ 1 ].xyz ), 0.8 );
  at.x += dot( w, im[ 0 ].xyz ) / dot( im[ 0 ].xyz, im[ 0 ].xyz );
  at.z += dot( w, im[ 2 ].xyz ) / dot( im[ 2 ].xyz, im[ 2 ].xyz );
  at.y *= max( 0.12, 1.0 - press * t.z - 0.3 * give * min( lean, 1.0 ) );
}
`;

export class Tread {
  /** Medium and up (main.ts applyQuality) */
  private isOn = false;
  readonly field: TreadField | null;
  private texture: THREE.DataTexture | null = null;
  private eye = { x: 0, z: 0 };
  /** Leaves lie at (x, z)? 0 to 1 (world/grassTufts.ts); they whirl up by `onLeaves`: at (x, y, z), going (vx, vz), so many. */
  leavesAt: (x: number, z: number) => number = () => 0;
  onLeaves: (x: number, y: number, z: number, vx: number, vz: number, n: number) => void = () => {};
  /** Leaves not thrown yet, a part of one each */
  private owed = 0;

  constructor() {
    this.field = phone ? null : new TreadField(CELLS, CELL);
  }

  get on(): boolean {
    return this.isOn;
  }

  set on(on: boolean) {
    if (!this.field || on === this.isOn) return;
    this.isOn = on;
    if (on && !this.texture) {
      const t = new THREE.DataTexture(this.field.bytes, CELLS, CELLS, THREE.RGBAFormat, THREE.UnsignedByteType);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.minFilter = t.magFilter = THREE.LinearFilter;
      t.needsUpdate = true;
      this.texture = treadUniforms.treadMap.value = t;
    }
    if (!on) {
      this.field.clear();
      if (this.texture) this.texture.needsUpdate = true;
    }
    (treadUniforms.treadArea.value as THREE.Vector4).set(this.eye.x, this.eye.z, 1 / this.field.side, on ? 1 : 0);
  }

  /**
   * `who` (the same object every frame) is at (x, y, z), its feet or its wheels' lowest at y. `leaves`: how many it throws up
   * for every metre it goes, where they lie thick.
   */
  go(who: object, x: number, y: number, z: number, as: Gait, dt: number, leaves = 0): void {
    const f = this.field;
    if (!this.isOn || !f || dt <= 0 || !f.within(x, z) || Math.abs(y - terrain.height(x, z)) > OVER) return;
    const way = f.go(who, x, z, as, dt);
    if (!leaves || way < 0.02) return;
    const pace = way / dt;
    if (pace < 0.8 || pace > 40) return;
    // Hardly any for someone strolling, all of them from a run on.
    this.owed += leaves * way * Math.min(1, ((pace - 0.6) / 3.2) ** 2) * this.leavesAt(x, z);
    if (this.owed < 1) return;
    const n = Math.min(6, Math.floor(this.owed));
    this.owed = Math.min(1, this.owed - n);
    const [dx, dz] = f.way;
    this.onLeaves(x, y, z, dx * pace, dz * pace, n);
  }

  /** A blast on the ground at (x, y, z). */
  blast(x: number, y: number, z: number, reach: number): void {
    if (!this.isOn || !this.field || Math.abs(y - terrain.height(x, z)) > 2 || !this.field.within(x, z, 0)) return;
    this.field.blast(x, z, reach);
    const n = Math.round(28 * this.leavesAt(x, z));
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, r = reach * (0.2 + 0.5 * Math.random());
      const [dx, dz] = [Math.cos(a), Math.sin(a)];
      this.onLeaves(x + dx * r, y, z + dz * r, dx * 9, dz * 9, 1);
    }
  }

  /** Every frame, once everyone has gone: they swing and come up, and the picture follows. */
  update(dt: number, eye: { x: number; z: number }): void {
    const f = this.field;
    if (!this.isOn || !f) return;
    this.eye.x = eye.x;
    this.eye.z = eye.z;
    f.middle(eye.x, eye.z);
    const area = treadUniforms.treadArea.value as THREE.Vector4;
    area.x = eye.x;
    area.y = eye.z;
    if (f.step(dt)) this.texture!.needsUpdate = true;
  }
}
