import * as THREE from 'three';
import { glass, usesProbe } from './glassLook';
import { powerLeft } from './power';

/**
 * Satin glass: the daylight comes through it, its picture doesn't. From outside a pale sheet with a room's dimness behind it
 * (paler, it read as a white board), at night the glow of the lamps in there. To an eye in a home's lit rooms
 * (world/insides.ts) it is the street behind it run together into soft patches, dimmer than through clear glass: sky, a hedge,
 * a wall, and over it the light of the whole sky on its far side, so that it stays pale before a dark shed; bright all over
 * where the sun stands there. The street is the picture the windows mirror, taken just before that pane for as long as one is
 * indoors (glassLook.ts GlassProbe.outside); on Medium, which takes none, it is the sky that everything mirrors there.
 */

/** What comes through, colour by colour, and how much of the sun on its far side its near side sends on */
const THROUGH = 'vec3( 0.62, 0.65, 0.64 )';
const SUN = 0.11;
/** At night: what its rough near side sends back of the room's own lamps, without which it stood there as a black hole */
const LAMPS = 'vec3( 0.008, 0.0074, 0.0064 )';
/** How wide a look spreads in it (rad), in nine looks, and which of the picture's blurred sizes they read */
const WIDE = 0.17;
const BLUR = 3;
/** The share of a look that is the light from all over its far side, and the blurred size with a quarter of the sky a pixel */
const ALL_OVER = 0.55;
/** By day it is never dimmer than about this: under a clear blue sky, away from the sun, it was darker than the wall beside it */
const DAY = 0.4;
const SKY = 6;

let made: THREE.Material | null = null;

/** The one material of every satin pane. */
export function satinGlass(): THREE.Material {
  if (made) return made;
  const m = new THREE.MeshPhysicalMaterial({ color: '#8f9d9b', roughness: 0.3, transparent: true, opacity: 0.84, envMapIntensity: 1.2, side: THREE.DoubleSide });
  m.forceSinglePass = true; // a thin closed pane needs no second pass for its back
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      satinOutside: glass.indoors, satinNight: glass.night, satinPower: powerLeft, satinFine: glass.fine, satinStreet: glass.probe, satinFrom: glass.probeAt, satinOn: glass.probeOn,
    });
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float satinOutside; uniform float satinNight; uniform float satinPower; uniform float satinFine; uniform samplerCube satinStreet; uniform vec3 satinFrom; uniform float satinOn;')
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>
        #ifdef ENVMAP_TYPE_CUBE_UV
        {
          gl_FragColor.rgb += vec3( 0.34, 0.2, 0.095 ) * satinNight * satinPower * satinFine * satinOutside;
          vec3 way = ( vec4( - geometryViewDir, 0.0 ) * viewMatrix ).xyz;
          vec3 behind = textureCubeUV( envMap, envMapRotation * way, 0.55 ).rgb * envMapIntensity;
          if ( satinOn > 0.5 && satinOutside < 1.0 ) {
            vec3 at = cameraPosition + ( vec4( - vViewPosition, 0.0 ) * viewMatrix ).xyz - satinFrom;
            vec3 side = normalize( vec3( - way.z, 1e-4, way.x ) ), up = cross( side, way ), street = vec3( 0.0 );
            for ( int i = 0; i < 9; i ++ ) {
              float a = float( i ) * 2.4, far = sqrt( float( i ) / 9.0 ) * ${WIDE};
              vec3 to = way + side * cos( a ) * far + up * sin( a ) * far;
              to = sign( to ) * max( abs( to ), vec3( 1e-4 ) );
              vec3 wall = max( ( vec3( - 18.0, - 3.0, - 18.0 ) - at ) / to, ( vec3( 18.0, 40.0, 18.0 ) - at ) / to );
              street += min( textureLod( satinStreet, at + to * max( min( min( wall.x, wall.y ), wall.z ), 0.0 ), ${BLUR.toFixed(1)} ).rgb, vec3( 20.0 ) );
            }
            behind = mix( street / 9.0, behind, smoothstep( 12.0, 18.0, max( abs( at.x ), abs( at.z ) ) ) );
          }
          vec3 over = - ( vec4( normal, 0.0 ) * viewMatrix ).xyz;
          if ( satinOn > 0.5 ) {
            float high = ( vec4( - vViewPosition, 0.0 ) * viewMatrix ).y + cameraPosition.y - satinFrom.y; // its head sees more of the sky, its foot of the ground
            over.y += clamp( 0.95 + 0.35 * high, 0.55, 1.4 );
            behind = mix( behind, min( textureLod( satinStreet, over, ${SKY.toFixed(1)} ).rgb, vec3( 4.0 ) ), ${ALL_OVER} );
          } else {
            over.y += 1.2;
            behind = mix( behind, textureCubeUV( envMap, envMapRotation * normalize( over ), 1.0 ).rgb * ( 1.6 * envMapIntensity ), ${ALL_OVER} );
          }
          float lum = dot( behind, vec3( 0.3, 0.59, 0.11 ) ), least = ${DAY} * ( 1.0 - satinNight ) * ( 1.0 - satinNight );
          behind = mix( behind, vec3( lum ), mix( 0.5, 0.9, satinNight ) ); // milky; the night sky's blue, spread out, read as a blue lamp
          behind *= sqrt( lum * lum + least * least ) / max( lum, 1e-3 );
          behind = behind * ${THROUGH} * ( 1.35 - 0.35 * satinNight ) + ${LAMPS} * satinNight * satinPower;
          #if NUM_DIR_LIGHTS > 0
            // The last light worked out is the sun, its shadows in it; at night the moon, a third as bright and next to neutral, or the pane was a blue lamp.
            behind += mix( directLight.color, vec3( dot( directLight.color, vec3( 0.3, 0.59, 0.11 ) ) ), 0.85 * satinNight ) * ( ${SUN} * ( 1.0 - 0.65 * satinNight ) * max( - dot( normal, directLight.direction ), 0.0 ) );
          #endif
          gl_FragColor = mix( vec4( behind + totalSpecular * 0.15, 1.0 ), gl_FragColor, satinOutside ); // not a hundredth of what is behind it shows through sharp: of a path under its lamps that is enough to count the tiles
        }
        #endif`);
  };
  m.customProgramCacheKey = () => 'satin glass';
  usesProbe(m);
  return (made = m);
}
