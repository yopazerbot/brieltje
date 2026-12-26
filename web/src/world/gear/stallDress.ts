import * as THREE from 'three';
import { STALL } from '../../../shared/stall.mjs';
import { mood } from '../mood';
import { ITEM_X, ITEM_Z } from '../stallAim';
import { windAt } from '../wind';
import { aidBag, mineOnLegs, nadesInTray, OWN, weaponsCrate } from './drops';
import { joint, type GearBatch, type Look } from './kit';
import { foldedTurret } from './turretView';

/**
 * The market stall (world/stall.ts) for Medium and up: the wind moves its canvas, the hanging edge and the lamp on its
 * cord, rain makes the canvas dark and wet, snow lies on its top, and the real things lie on its table: the first-aid bag,
 * grenades in their tray, a claymore, the vest, the weapons crate and a folded turret (the laser rifle keeps its cradle).
 */
const TOP = 0.925; // m: the table
const uniforms = { stallT: { value: 0 }, stallGust: { value: 0 }, stallWet: { value: 0 }, stallSnow: { value: 0 } };

/** Where a point of the stall, in its own frame, is moved to by the wind; the lamp's light on the cloth goes along (world/stall.ts lampVertex). */
const SWAY = /* glsl */ `
  uniform float stallT, stallGust;
  vec3 stallSway( vec3 p ) {
    float lamp = step( length( p.xz - vec2( 0.0, - 0.3 ) ), 0.2 ) * step( 1.6, p.y ) * step( p.y, 2.07 );
    float hang = ( 1.0 - lamp ) * smoothstep( 2.0, 1.86, p.y ) * max( step( p.z, - 0.80 ), step( 1.36, abs( p.x ) ) ) * step( 1.7, p.y );
    float wave = sin( p.x * 4.2 - stallT * 5.1 ) + 0.5 * sin( p.x * 9.7 + p.z * 5.0 - stallT * 8.3 );
    p.z += stallGust * hang * ( 0.036 * wave - 0.02 );
    float on = ( 1.0 - lamp ) * smoothstep( 0.05, 0.02, abs( p.y - 2.15 - ( p.z + 0.2 ) * 0.2308 ) );
    float a = p.x / 1.4, b = ( p.z + 0.18 ) / 0.68;
    p.y += stallGust * on * max( 0.0, 1.0 - a * a ) * max( 0.0, 1.0 - b * b ) * 0.026 * ( sin( stallT * 2.7 + p.z * 3.0 + p.x * 1.6 ) + 0.4 * sin( stallT * 6.1 - p.x * 4.0 ) );
    // The cloth of the counter: its hem lifts outward, never in through the table's legs.
    float front = step( abs( p.z + 0.425 ), 0.05 ) * step( abs( p.x ), 1.222 ), side = ( 1.0 - front ) * step( 1.19, abs( p.x ) ) * step( abs( p.x ), 1.2245 ) * step( p.z, 0.25 );
    float low = clamp( ( 0.915 - p.y ) / 0.78, 0.0, 1.0 ) * step( p.y, 0.919 );
    float lift = stallGust * low * low * ( 0.030 + 0.030 * sin( ( p.x + p.z ) * 3.1 - stallT * 3.3 ) + 0.012 * sin( ( p.x + p.z ) * 8.7 - stallT * 6.7 ) );
    p.z -= front * lift;
    p.x += side * sign( p.x ) * lift * 0.7;
    p.x += lamp * ( 2.07 - p.y ) * stallGust * 0.13 * sin( stallT * 2.3 );
    p.z += lamp * ( 2.07 - p.y ) * stallGust * 0.08 * sin( stallT * 1.9 + 1.0 );
    return p;
  }`;

/** The frame's material as it is outdoors in the weather. */
function dressed(from: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  const m = from.clone();
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vStall;${SWAY}`)
      .replace('#include <begin_vertex>', 'vStall = position;\nvec3 transformed = stallSway( position );');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vStall;\nuniform float stallWet, stallSnow;')
      .replace('#include <normal_fragment_maps>', /* glsl */ `#include <normal_fragment_maps>
        float canvas = smoothstep( 1.82, 1.88, vStall.y ), up = dot( normal, ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz );
        if ( stallWet > 0.01 && canvas > 0.0 ) {
          float runs = 0.5 + 0.5 * sin( vStall.x * 61.0 + 3.0 * sin( vStall.x * 17.0 ) );
          float soak = stallWet * canvas * ( 0.75 + 0.25 * runs );
          diffuseColor.rgb *= 1.0 - 0.36 * soak;
          roughnessFactor = mix( roughnessFactor, 0.28, soak * smoothstep( - 0.1, 0.6, up ) );
        }
        if ( stallSnow > 0.01 ) {
          float rough = 0.5 + 0.25 * sin( vStall.x * 9.0 + 2.0 * sin( vStall.z * 7.0 ) ) + 0.25 * sin( vStall.z * 23.0 + vStall.x * 13.0 );
          float lies = smoothstep( 0.0, 0.5, stallSnow ) * smoothstep( 1.96, 2.02, vStall.y ) * smoothstep( 0.62, 0.82, up + 0.2 * ( rough - 0.5 ) );
          diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.86, 0.89, 0.93 ), lies * 0.96 );
          roughnessFactor = mix( roughnessFactor, 0.9, lies );
          normal = normalize( mix( normal, nonPerturbedNormal, 0.8 * lies ) );
        }`);
  };
  m.customProgramCacheKey = () => 'stall-dressed';
  return m;
}

const M = Array.from({ length: 2 }, () => new THREE.Matrix4());
const look: Look = {};
const plain: Look = {};
const dark: Look = {};

export class StallDress {
  readonly material: THREE.MeshStandardMaterial;
  /** The lamp's light on the cloth, which goes along with it */
  readonly light: THREE.ShaderMaterial;

  /** `from`, `light`: the frame's and the lamp light's own; `vertex`: the light's vertex shader round a function `stallSway`. */
  constructor(from: THREE.MeshStandardMaterial, light: THREE.ShaderMaterial, vertex: (sway: string) => string) {
    this.material = dressed(from);
    this.light = light.clone();
    Object.assign(this.light.uniforms, uniforms);
    this.light.vertexShader = vertex(SWAY);
  }

  /** Each frame: `bulb`, the lit bulb, hangs with the lamp. `open`: the goods lie there. */
  update(dt: number, stall: THREE.Object3D, bulb: THREE.Object3D): void {
    const { x, z } = stall.position;
    uniforms.stallT.value += dt;
    uniforms.stallGust.value += (Math.min(1.4, 0.25 + windAt(x, z).speed * 0.2) - uniforms.stallGust.value) * Math.min(1, dt * 1.5);
    uniforms.stallWet.value = mood.wet;
    uniforms.stallSnow.value = mood.snow;
    const t = uniforms.stallT.value, g = uniforms.stallGust.value * 0.32;
    bulb.position.set(g * 0.13 * Math.sin(t * 2.3), 0, g * 0.08 * Math.sin(t * 1.9 + 1));
  }

  /** The goods on the table of `stall`, for `gear`. */
  goods(gear: GearBatch, stall: THREE.Object3D, paint: boolean): void {
    const at = stall.position, level = gear.level(at.x, at.y + 1, at.z);
    look.open = plain.open = dark.open = 0;
    look.hue = plain.hue = OWN;
    // The lamp over them, at night.
    look.glow = plain.glow = 0.05 + 0.55 * mood.night;
    look.paint = paint ? 1 : 0;
    dark.glow = 0;
    STALL.items.forEach(([kind], i) => {
      const on = (dz: number, yaw: number, size: number) => joint(M[0], stall.matrixWorld, ITEM_X[i], TOP, ITEM_Z + dz, 0, yaw, 0, size);
      switch (kind) {
        case 'medkit': aidBag(gear, on(0.02, 0.12, 0.80), level, plain, 0.04); break;
        case 'nades': nadesInTray(gear, on(0, -0.08, 0.84), level, look, plain); break;
        case 'claymore': mineOnLegs(gear, on(-0.02, 0.15, 1.1), level, look, dark); break;
        case 'armor': gear.put('armor', on(0.08, -0.1, 0.86), level, plain); break;
        case 'gun': weaponsCrate(gear, on(0.02, Math.PI / 2 + 0.06, 0.66), level, plain, 0.12); break;
        case 'turret': foldedTurret(gear, on(0.10, 0.5, 0.70), level, look); break;
      }
    });
  }
}
