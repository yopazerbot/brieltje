import * as THREE from 'three';
import { blanketOver, type Top } from './blanketShape';
import { reflectionSkips } from './reflections';
import { snowCover, snowOn } from './snowCover';

/**
 * The snow on a car that has stood in it: one soft blanket over its roof, its bonnet and its windscreen, a hand thick with
 * rounded edges, over the wipers and the gaps between the panels (world/blanketShape.ts works its shape out from the car's
 * own). It grows as the snow does; the car under it is white too where it faces up (world/snowCover.ts snowOnCar), so it
 * hasn't to reach everywhere. On Medium and up, on the cars near you; made when the first snow lies, a shape per model.
 */
export const blankets = {
  /** Medium and up, never on a phone (main.ts) */
  on: false,
  /** main.ts: the shaders made before one is first drawn */
  prepare: (_: THREE.Object3D): Promise<unknown> => Promise.resolve(),
  /** main.ts: is there a roof over what stands at (x, z), its own top at `y`? */
  roofed: (_x: number, _y: number, _z: number): boolean => false,
};

const shapes = new Map<string, THREE.BufferGeometry | null>();

/** A mesh's corners as `blanketOver` takes them, put where `matrix` says. */
export function topOf(geo: THREE.BufferGeometry, glass = false, matrix: THREE.Matrix4 | null = null): Top {
  const p = geo.attributes.position;
  const at = new Float32Array(p.count * 3);
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    if (matrix) v.applyMatrix4(matrix);
    at.set([v.x, v.y, v.z], i * 3);
  }
  return { at, index: geo.index?.array ?? null, glass };
}

/** The blanket's shape for the model `key`, made once from `tops` on a grid of `cell` metres; null where nothing would lie. */
export function blanketShape(key: string, tops: () => Top[], cell?: number): THREE.BufferGeometry | null {
  let g = shapes.get(key);
  if (g === undefined) {
    const b = blanketOver(tops(), cell);
    g = b && new THREE.BufferGeometry();
    if (b && g) {
      g.setAttribute('position', new THREE.BufferAttribute(b.at, 3));
      g.setAttribute('normal', new THREE.BufferAttribute(b.normal, 3));
      g.setAttribute('lie', new THREE.BufferAttribute(b.lie, 2));
      g.setIndex(new THREE.BufferAttribute(b.index, 1));
    }
    shapes.set(key, g);
  }
  return g;
}

/** `load`: how much of it is still there (0 to 1); `panes`: the same for what lies on the windows. */
export function blanketMaterial(load: { value: number } = { value: 1 }, panes: { value: number } = load): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ name: 'snow', color: new THREE.Color(0.76, 0.79, 0.84), roughness: 0.82, side: THREE.DoubleSide });
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { snowLoad: load, snowPanes: panes });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 lie;\nuniform float snowCover;\nuniform float snowLoad;\nuniform float snowPanes;\nvarying float vLies;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vLies = smoothstep( 0.3, 1.0, snowCover ) * mix( snowLoad, snowPanes, lie.y );
        transformed.y += lie.x * vLies;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vLies;')
      .replace('#include <map_fragment>', 'if ( vLies < 0.06 ) discard;\n#include <map_fragment>');
    snowOn(shader); // its dents and its glints
  };
  m.customProgramCacheKey = () => 'snowBlanket';
  reflectionSkips.materials.add(m);
  return m;
}

/** One made ready: hidden until its shader is there, nothing for a shot or a look to end on. */
export function blanket<M extends THREE.Mesh>(mesh: M, holder: THREE.Object3D): M {
  mesh.receiveShadow = true;
  mesh.userData.ignoreRay = true;
  mesh.raycast = () => {};
  mesh.visible = false;
  mesh.userData.ready = false;
  holder.add(mesh);
  void blankets.prepare(mesh).then(() => (mesh.userData.ready = true));
  return mesh;
}

/** Whether there is any of it to draw now. */
export const blanketLies = (): boolean => blankets.on && snowCover.value > 0.32;
