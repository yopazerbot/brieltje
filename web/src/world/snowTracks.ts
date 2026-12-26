import * as THREE from 'three';
import type { GroundShade } from './groundShade';
import { trackedRuns, zebraCrossings } from './roadDetail';
import { type Crowd, crossed, snowLines, snowStrips, trodden } from './snowPaths';
import { readyInto } from './warmShaders';

/**
 * Snow does not close where wheels go, and is trodden down where a crowd goes: every street's wheel tracks, where the traffic
 * drives and down the quiet ones, the crossings, and the ways of the market's guests, drawn once into the ground's own shading (its fourth channel over a half, which hard
 * ground leaves free: world/groundShade.ts) as the first snow comes. The snow reads it there (world/snowCover.ts `rut`),
 * so it costs no picture, no texture and nothing a frame, on a phone as on a computer, and from far off a street is a
 * darker line through the white. Nothing is worked out before there is snow.
 */
let mesh: THREE.Mesh | null = null;
let asked = false;

const vertexShader = /* glsl */ `
  in vec2 at;
  in vec2 away;
  in vec3 of; // across (-1 to 1), half its width (m), how bare
  uniform vec3 area; // the shading's middle (x, z) and half its size
  uniform float texel; // metres
  out vec2 vOf;
  void main() {
    // A soft hill across, half as high at three quarters of the line's own half width, and never less than 1.7 texels to its
    // foot: a steeper one went along a slanting street in steps (9 cm to and fro, now 2). Where the texels are far coarser
    // than the line it is drawn fainter instead, not in dots.
    float wide = max(of.y * 1.5, texel * 1.7);
    vOf = vec2(of.x, of.z * min(1.0, 2.4 * of.y / wide));
    gl_Position = vec4((at + away * wide - area.xy) / area.z, 0.0, 1.0);
  }`;
const fragmentShader = /* glsl */ `
  layout(location = 0) out highp vec4 oShade;
  layout(location = 1) out highp vec4 oContact;
  in vec2 vOf;
  void main() {
    oShade = vec4(0.0, 0.0, 0.0, 0.5 + 0.5 * vOf.y * (1.0 - smoothstep(0.0, 1.0, abs(vOf.x))));
    oContact = vec4(0.0);
  }`;

async function make(renderer: THREE.WebGLRenderer, feet?: Crowd): Promise<void> {
  const roads = await import('../data/roads.json');
  const { routes } = roads.default as unknown as { routes: { legs: { p: number[] }[] }[] };
  const s = snowStrips([...snowLines(routes, trackedRuns()), ...crossed(zebraCrossings()), ...(feet ? trodden(feet) : [])]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((s.at.length / 2) * 3), 3)); // not read
  g.setAttribute('at', new THREE.BufferAttribute(s.at, 2));
  g.setAttribute('away', new THREE.BufferAttribute(s.out, 2));
  g.setAttribute('of', new THREE.BufferAttribute(s.of, 3));
  g.setIndex(new THREE.BufferAttribute(s.index, 1));
  const tracks = new THREE.Mesh(g, new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms: { area: { value: new THREE.Vector3() }, texel: { value: 1 } },
    vertexShader,
    fragmentShader,
    // The first three channels stay as they are (nothing added to all of them); the fourth takes the larger of the two.
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.ZeroFactor,
    blendDst: THREE.OneFactor,
    blendEquationAlpha: THREE.MaxEquation,
    blendSrcAlpha: THREE.OneFactor,
    blendDstAlpha: THREE.OneFactor,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
  }));
  tracks.frustumCulled = false;
  await readyInto(renderer, tracks); // the snow has only just begun: a second later will do, a frame that waits for it won't
  mesh = tracks;
}

/** Each frame while snow falls or lies: the tracks drawn into whichever of the shadings has none yet. `feet`: where a crowd goes, asked once. */
export function snowTracks(shade: GroundShade, renderer: THREE.WebGLRenderer, feet?: () => Crowd | undefined): void {
  if (!asked) {
    asked = true;
    void make(renderer, feet?.());
  }
  if (mesh) shade.layOver(renderer, mesh);
}
