import * as THREE from 'three';
import { glass, usesProbe } from './glassLook';

/**
 * Satin glass: the daylight comes through it, its picture doesn't. From outside a pale sheet with a room's dimness behind it
 * (paler, it read as a white board), at night the glow of the lamps in there. To an eye in a home's lit rooms
 * (world/insides.ts) it is the street behind it run together into soft patches, dimmer than through clear glass: sky, a hedge,
 * a wall, and the whole sheet bright where the sun stands on its other side. The street is the picture the windows mirror,
 * taken just before that pane for as long as one is indoors (glassLook.ts GlassProbe.outside).
 */

/** What comes through, colour by colour, and how much of the sun on its far side its near side sends on */
const THROUGH = 'vec3( 0.62, 0.65, 0.64 )';
const SUN = 0.11;
/** How wide a look spreads in it (rad), in nine looks, and which of the picture's blurred sizes they read */
const WIDE = 0.17;
const BLUR = 3;

let made: THREE.Material | null = null;

/** The one material of every satin pane. */
export function satinGlass(): THREE.Material {
  if (made) return made;
  const m = new THREE.MeshPhysicalMaterial({ color: '#8f9d9b', roughness: 0.3, transparent: true, opacity: 0.84, envMapIntensity: 1.2, side: THREE.DoubleSide });
  m.forceSinglePass = true; // a thin closed pane needs no second pass for its back
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      satinOutside: glass.indoors, satinNight: glass.night, satinFine: glass.fine, satinStreet: glass.probe, satinFrom: glass.probeAt, satinOn: glass.probeOn,
    });
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float satinOutside; uniform float satinNight; uniform float satinFine; uniform samplerCube satinStreet; uniform vec3 satinFrom; uniform float satinOn;')
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>
        #ifdef ENVMAP_TYPE_CUBE_UV
        {
          gl_FragColor.rgb += vec3( 0.34, 0.2, 0.095 ) * satinNight * satinFine * satinOutside;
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
          behind *= ${THROUGH} * ( 1.0 - 0.5 * satinNight );
          #if NUM_DIR_LIGHTS > 0
            behind += directLight.color * ( ${SUN} * max( - dot( normal, directLight.direction ), 0.0 ) ); // the last light worked out is the sun, its shadows in it
          #endif
          gl_FragColor = mix( vec4( behind + totalSpecular * 0.15, 0.985 ), gl_FragColor, satinOutside );
        }
        #endif`);
  };
  m.customProgramCacheKey = () => 'satin glass';
  usesProbe(m);
  return (made = m);
}
