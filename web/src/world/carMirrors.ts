import * as THREE from 'three';
import { Pass } from 'three/addons/postprocessing/Pass.js';
import type { Inside, MirrorGlass } from './carInside';
import { reflectionLayers, withoutDetail } from './reflections';
import { wet } from './wetGround';

/**
 * The mirrors of the car you look out of (world/carCockpit.ts) show what is behind you: the scene drawn once more for
 * each from behind its glass, no bigger than the glass is on the screen. What a mirror shows is what your eye would see
 * from as far behind the glass as it is before it, so the glass itself is the picture's frame: nothing to clip, nothing
 * drawn that doesn't show. The door mirrors are rounded in a real car and take in more: there the eye is brought closer.
 *
 * Of those in view one is drawn at a time, in turn, the inside one every other time. A mirror's picture costs the processor
 * as much as a third of the street does, so there are at most sixty in a second, thirty on Medium and on a computer that
 * doesn't reach sixty itself (`Pace`). Medium and up. Low keeps the sky in them, as every car's mirrors have from outside.
 */

/** The picture's pixels across and up, by mirror (Medium; High and Ultra half as many again), and how far the eye is drawn in (1: a flat mirror). */
const SIZE: Record<MirrorGlass['name'], [number, number, number]> = { MirrorM: [384, 104, 0.8], MirrorL: [224, 148, 0.42], MirrorR: [192, 128, 0.42] };
/** m: nothing further off is drawn in them; in the doors' small glasses that is sooner a dot */
const FAR = { inside: 260, door: 140 };
const TINT = '#d3dbe2';

export interface MirrorDeps {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  /** The eye's own things, the rain round it */
  hide: THREE.Object3D[];
  /** 0: no pictures (Low), 1: as large as Medium's, 1.5: High's */
  fine: () => number;
  samples: () => number;
}

interface One {
  glass: MirrorGlass;
  aim: { n: THREE.Vector3; up: THREE.Vector3 };
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial | THREE.MeshStandardMaterial>;
  target: THREE.WebGLRenderTarget | null;
  picture: THREE.MeshBasicMaterial;
}

/** `camera` behind a mirror: the glass (its middle, facing `n`, `up` along it, half `w` by `h` wide) is what it sees, all of it and nothing nearer. The picture comes out the wrong way round, as a mirror's does. */
export function behindMirror(camera: THREE.PerspectiveCamera, eye: THREE.Vector3, at: THREE.Vector3, n: THREE.Vector3, up: THREE.Vector3, w: number, h: number, draw: number, far: number): boolean {
  _e.copy(eye).sub(at).multiplyScalar(draw);
  const d = _e.dot(n);
  if (d < 0.02) return false; // you look at its back
  _right.crossVectors(n, up).normalize(); // it looks out of the glass, along n: this is its own right hand
  _basis.makeBasis(_right, up, _z.copy(n).negate());
  _e.addScaledVector(n, -2 * d);
  camera.position.copy(at).add(_e);
  camera.quaternion.setFromRotationMatrix(_basis);
  const x = -_e.dot(_right), y = -_e.dot(up);
  camera.updateMatrixWorld(true);
  camera.projectionMatrix.makePerspective(x - w / 2, x + w / 2, y + h / 2, y - h / 2, d, far, camera.coordinateSystem);
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  return true;
}
/**
 * How a mirror is set for an eye in the driver's seat: the inside one as it hangs; a door mirror's glass turned in its shell
 * until its middle shows the road beside and behind the car, the car's own flank along its inner edge.
 */
export function aimed(glass: MirrorGlass, eye: THREE.Vector3): { n: THREE.Vector3; up: THREE.Vector3 } {
  if (glass.name === 'MirrorM') return { n: glass.n, up: glass.up };
  const n = new THREE.Vector3(Math.sign(glass.at.x) * 0.1, -0.035, 1).normalize().add(eye.clone().sub(glass.at).normalize()).normalize();
  const right = new THREE.Vector3().crossVectors(n, THREE.Object3D.DEFAULT_UP).normalize();
  return { n, up: right.cross(n) };
}

/**
 * When the next mirror may be drawn: with room to spare sixty times a second; otherwise half as often, and then never
 * with two of the game's pictures in a row, so a slow laptop doesn't pay for one with every picture. A computer that
 * just makes sixty without them would go to and fro between the two: after each time it proved too much, it waits longer
 * before the next try.
 */
export class Pace {
  private last = 0;
  private drawnAt = 0;
  /** ms from picture to picture of the game, over the last half second or so */
  private each = 16;
  private roomy = true;
  /** ms: no new try before this, and how long the next wait is */
  private again = 0;
  private wait = 8000;

  /** Asked every picture, at `now` ms: is it time? */
  due(now: number, fine: boolean): boolean {
    const dt = now - this.last;
    this.last = now;
    if (dt > 0 && dt < 250) this.each += (dt - this.each) * 0.04;
    if (this.each > 20.5 && this.roomy) {
      this.roomy = false;
      this.again = now + this.wait;
      this.wait = Math.min(this.wait * 2, 120_000);
    } else if (this.each < 18.2 && now > this.again) this.roomy = true;
    if (now - this.drawnAt < (fine && this.roomy ? 14 : Math.max(29, this.each * 1.7))) return false;
    this.drawnAt = now;
    return true;
  }
}

const _e = new THREE.Vector3();
const _z = new THREE.Vector3();
const _right = new THREE.Vector3();
const _basis = new THREE.Matrix4();
const _at = new THREE.Vector3();
const _n = new THREE.Vector3();
const _up = new THREE.Vector3();
const _eye = new THREE.Vector3();
const _sphere = new THREE.Sphere();
const _frustum = new THREE.Frustum();
const _m = new THREE.Matrix4();

export class CarMirrors extends Pass {
  readonly group = new THREE.Group();
  private list: One[] = [];
  private turn = 0;
  private readonly pace = new Pace();
  private readonly cam = Object.assign(new THREE.PerspectiveCamera(), { userData: { reflects: true, behindGlass: true } });
  /** Shows the car as it is from outside (true: a door mirror sees its flank) or as you sit in it, for one picture. */
  aside: (door: boolean, draw: () => void) => void = (_, draw) => draw();
  /** Triangles and draw calls of the last picture (for the checks) */
  cost: [number, number] = [0, 0];
  drawn = 0;

  constructor(private readonly deps: MirrorDeps) {
    super();
    this.needsSwap = false;
    this.clear = false;
  }

  /** The mirrors of the car you sit in, set for an eye at `eye` (in the cabin's frame). */
  fit(inside: Inside, plain: THREE.MeshStandardMaterial, eye: THREE.Vector3): void {
    this.unfit();
    for (const glass of inside.mirrors) {
      const picture = new THREE.MeshBasicMaterial({ name: 'CarMirror', color: TINT, fog: false });
      const mesh = new THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial | THREE.MeshStandardMaterial>(glass.geometry, plain);
      mesh.userData.ignoreRay = true;
      mesh.userData.plain = plain;
      mesh.raycast = () => {};
      this.group.add(mesh);
      this.list.push({ glass, aim: aimed(glass, eye), mesh, target: null, picture });
    }
  }

  unfit(): void {
    for (const o of this.list) {
      o.mesh.removeFromParent();
      o.picture.dispose();
      o.target?.dispose();
    }
    this.list = [];
    this.group.removeFromParent();
  }

  render(renderer: THREE.WebGLRenderer): void {
    if (!this.list.length || !this.group.parent) return;
    const fine = this.deps.fine();
    if (!fine) {
      for (const o of this.list) if (o.target) this.free(o);
      return;
    }
    const { camera, scene, hide } = this.deps;
    camera.updateWorldMatrix(true, false);
    this.group.updateWorldMatrix(true, false);
    const frame = this.group.matrixWorld;
    _frustum.setFromProjectionMatrix(_m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const seen = this.list.filter(({ glass: g }) => _frustum.intersectsSphere(_sphere.set(_at.copy(g.at).applyMatrix4(frame), g.w * 0.6)));
    // The one whose turn it is; one that has no picture yet first.
    const fresh = seen.find((o) => !o.target);
    if (!seen.length || (!this.pace.due(performance.now(), fine > 1) && !fresh)) return;
    const turns = order(seen);
    const next = fresh ?? turns[this.turn++ % turns.length];
    const { glass: g, aim } = next;
    const [w, h, draw] = SIZE[g.name];
    _eye.setFromMatrixPosition(camera.matrixWorld);
    if (!behindMirror(this.cam, _eye, _at.copy(g.at).applyMatrix4(frame), _n.copy(aim.n).transformDirection(frame), _up.copy(aim.up).transformDirection(frame), g.w, g.h, draw, g.name === 'MirrorM' ? FAR.inside : FAR.door)) return;
    if (!next.target) {
      const t = new THREE.WebGLRenderTarget(Math.round(w * fine), Math.round(h * fine), { type: THREE.HalfFloatType, samples: this.deps.samples() });
      t.texture.name = 'carMirror';
      next.target = t;
      t.texture.repeat.x = -1; // the picture is taken from behind the glass
      t.texture.offset.x = 1;
      next.picture.map = t.texture;
      next.mesh.material = next.picture;
    }
    reflectionLayers(camera.layers, this.cam.layers);
    const was = renderer.getRenderTarget();
    const shadows = renderer.shadowMap.needsUpdate;
    renderer.shadowMap.needsUpdate = false;
    const puddles = wet.mirrorOn.value;
    wet.mirrorOn.value = 0; // the puddles' picture is your own eyes'
    const { info } = renderer;
    const before: [number, number] = info.autoReset ? [0, 0] : [info.render.triangles, info.render.calls];
    renderer.setRenderTarget(next.target);
    renderer.state.buffers.depth.setMask(true);
    renderer.clear();
    for (const o of this.list) o.mesh.visible = false; // no mirror in a mirror
    this.aside(g.name !== 'MirrorM', () => withoutDetail(hide, () => renderer.render(scene, this.cam)));
    for (const o of this.list) o.mesh.visible = true;
    renderer.setRenderTarget(was);
    renderer.shadowMap.needsUpdate = shadows;
    wet.mirrorOn.value = puddles;
    this.cost = [info.render.triangles - before[0], info.render.calls - before[1]];
    this.drawn++;
  }

  private free(o: One): void {
    o.target?.dispose();
    o.target = null;
    o.picture.map = null;
    o.mesh.material = o.mesh.userData.plain as THREE.MeshStandardMaterial;
  }
}

/** The inside mirror every other time: it is the one you look into. */
export function order<T extends { glass: { name: string } }>(seen: T[]): T[] {
  const inner = seen.find((o) => o.glass.name === 'MirrorM');
  const doors = seen.filter((o) => o !== inner);
  if (!inner || !doors.length) return seen;
  return doors.flatMap((d) => [inner, d]);
}
