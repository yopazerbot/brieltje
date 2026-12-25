import * as THREE from 'three';
import type { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import type { BakedRooms } from './world/roomBoxes';

/**
 * How far the ambient occlusion (GTAO, High and Ultra) reaches: in full up to `fadeFrom` metres from the eye, gone
 * at `fadeTo`, and not worked out at all past it.
 *
 * Far off it went wrong. Its corners are 0.6 m across and it works the surfaces out from the scene's depth, whose
 * steps grow with the square of the distance: about 5 cm at 200 m, 0.4 m at 600 m, more than a metre at 1 km
 * (near plane 0.05 m, a 24-bit depth). Out there every half-resolution pixel found its own made-up slope, and from
 * the air the far land was a carpet of grey speckle that moved with the eye. Past about 150 m the corners it darkens
 * are smaller than a pixel anyway, so nothing real is lost, and the far pixels (most of the screen from the air)
 * cost nothing now.
 *
 * Nor is it worked out in the rooms the returned function was last given: a home's lit rooms, looked into from outside
 * (world/roomBoxes.ts).
 */
export function aoReach(ao: GTAOPass, fadeFrom: number, fadeTo: number): (rooms: BakedRooms | null) => void {
  const m = ao.gtaoMaterial;
  const source = m.fragmentShader;
  const anchors = ['uniform float scale;', 'vec3 viewPos = getViewPosition(vUv, depth);', 'ao = pow(ao, scale);'];
  if (!anchors.every((a) => source.split(a).length === 2)) {
    console.warn('aoReach: the GTAO shader changed; the ambient occlusion reaches to the horizon');
    return () => {};
  }
  const corners = () => Array.from({ length: BOXES }, () => new THREE.Vector3());
  const boxes = { value: 0 }, to = { value: new THREE.Matrix4() }, low = { value: corners() }, high = { value: corners() };
  Object.assign(m.uniforms, { aoReach: { value: [fadeFrom, fadeTo] }, aoBoxes: boxes, aoTo: to, aoLow: low, aoHigh: high });
  m.fragmentShader = source
    .replace(anchors[0], `${anchors[0]}\nuniform vec2 aoReach;\n${IN_ROOMS}`)
    // Past the fade: no occlusion. The target is cleared to white (none), as for the sky.
    .replace(anchors[1], `${anchors[1]}\nif (-viewPos.z >= aoReach.y || aoInRooms(viewPos)) { discard; return; }`)
    .replace(anchors[2], `${anchors[2]}\nao = mix(ao, 1., smoothstep(aoReach.x, aoReach.y, -viewPos.z));`);
  m.needsUpdate = true;
  return (rooms) => {
    const list = rooms?.boxes ?? [], n = Math.min(list.length, BOXES - 1);
    boxes.value = n && n + 1;
    if (!rooms || !n) return;
    to.value.copy(rooms.to);
    // The first is the box round them all: most of the picture is past it at once.
    low.value[0].setScalar(Infinity);
    high.value[0].setScalar(-Infinity);
    for (let i = 0; i < n; i++) {
      low.value[0].min(low.value[i + 1].fromArray(list[i], 0));
      high.value[0].max(high.value[i + 1].fromArray(list[i], 3));
    }
  };
}

/** Boxes the shader is ready for, the one round them all among them */
const BOXES = 40;
const IN_ROOMS = /* glsl */ `
uniform int aoBoxes;
uniform mat4 aoTo;
uniform vec3 aoLow[${BOXES}];
uniform vec3 aoHigh[${BOXES}];
bool aoInRooms(vec3 viewPos) {
  if (aoBoxes == 0) return false;
  vec3 at = (aoTo * cameraWorldMatrix * vec4(viewPos, 1.)).xyz;
  for (int i = 0; i < aoBoxes; i++) {
    bool held = all(greaterThan(at, aoLow[i])) && all(lessThan(at, aoHigh[i]));
    if (held == (i > 0)) return held;
  }
  return false;
}`;
