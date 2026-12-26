import * as THREE from 'three';
import { Pass } from 'three/addons/postprocessing/Pass.js';
import { across, SAME, shownPart, type FlatMirror } from './flatMirrors';
import { reflectionLayers, withoutDetail } from './reflections';

/**
 * The flat mirrors in the homes' rooms (world/homeRooms.ts) that show the room as it is, and you in it: the scene drawn once
 * more from behind the glass, no wider than the mirror is on the screen. For the one mirror that shows largest in view and is
 * within reach (those that hang in line with it on the same wall come with it); the others, and all of them from further off
 * or aslant, mirror their room's picture taken beforehand (world/cafeRoomsLook.ts spMirror), as everything that shines in there does.
 *
 * Medium and up: this module comes with the rooms.
 */

/** What a home's things read to show the picture (homeLook.ts): the picture, from the home's own axes to a place on it, the mirror's plane along those axes, how far it is there. */
export interface MirrorUniforms {
  tmPic: { value: THREE.Texture };
  tmAt: { value: THREE.Matrix4 };
  tmPlane: { value: THREE.Vector4 };
  tmOn: { value: number };
  [name: string]: { value: unknown };
}

/** Metres from the eye: from here on the picture gives way to the room's own, and is gone */
const NEAR = 5.5;
const FAR = 7;
/** Pixels across on the screen: up to here its room's own picture will do, however near it is, and from here on it is all this one. One that sees the garden drew half a million triangles for a strip of 70 by 110. */
const SMALL = 90;
const LARGE = 140;
const dummy = new THREE.DataTexture(new Uint8Array(4), 1, 1);
dummy.needsUpdate = true;
export const mirrorUniforms = (): MirrorUniforms => ({ tmPic: { value: dummy }, tmAt: { value: new THREE.Matrix4() }, tmPlane: { value: new THREE.Vector4(0, 0, 0, -1e6) }, tmOn: { value: 0 } });

/** A home's mirrors, and what its things read to show one. */
export interface HomeMirrors {
  list: FlatMirror[];
  uniforms: MirrorUniforms;
  /** From the home's own axes (u, height, d from its corner) to the world */
  axes: THREE.Matrix4;
  /** Whether the eye is in that home, and what stands in that room is drawn now */
  seen: (room: number) => boolean;
  /** Where on the eye's screen that room shows, through what it is seen through (left, foot, right, head; -1 to 1); null: nowhere */
  frame: (room: number, camera: THREE.PerspectiveCamera) => readonly number[] | null;
  /** The camera stands behind a mirror of that room, about to take its picture: whether it sees out of doors, through a window or an open door */
  seesOut: (room: number, camera: THREE.PerspectiveCamera) => boolean;
}

export interface RoomMirrorDeps {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  /** The eye's own things: what your hands hold, the rain round you */
  hide: THREE.Object3D[];
  /** Draws without what is out of doors and never in a home, most of the scene's triangles: `all` of it where the mirror sees no window, else the many copies alone */
  outdoorsAside: (all: boolean, draw: () => void) => void;
  /** Your own figure, for the mirror alone (world/footCam.ts) */
  you: { mirrored: boolean; inMirror: (draw: () => void) => void };
  /** The pause menu is open: the last picture stays */
  paused: () => boolean;
  /** The picture's size next to the view's, and how many samples a pixel (main.ts, by the preset) */
  fineness: () => { scale: number; samples: number };
}

export class RoomMirror extends Pass {
  private readonly homes = new Set<HomeMirrors>();
  private target: THREE.WebGLRenderTarget | null = null;
  private readonly eye = Object.assign(new THREE.PerspectiveCamera(), { userData: { reflects: true, behindGlass: true } }); // the trees in its view (world/tiles.ts mirror); the wall it stands behind hides nothing (world/hidden.ts)
  private readonly size = new THREE.Vector2(1, 1);
  private readonly plane = new THREE.Plane();
  private readonly clip = new THREE.Vector4();
  private readonly q = new THREE.Vector4();
  private readonly m = new THREE.Matrix4();
  private readonly look = new THREE.Vector3();
  private readonly at = new THREE.Vector3();
  private showing: HomeMirrors | null = null;
  /** Triangles and draw calls of the last picture (for the checks) */
  cost: [number, number] = [0, 0];

  constructor(private readonly deps: RoomMirrorDeps) {
    super();
    this.needsSwap = false;
    this.clear = false;
  }

  add(h: HomeMirrors): void {
    this.homes.add(h);
  }

  remove(h: HomeMirrors): void {
    this.homes.delete(h);
    if (this.showing === h) this.off();
    if (!this.homes.size) this.free();
  }

  override setSize(width: number, height: number): void {
    this.size.set(width, height);
  }

  private free(): void {
    this.target?.dispose();
    this.target = null;
  }

  /** No picture: the mirrors have their room's own. */
  private off(): void {
    this.deps.you.mirrored = false;
    this.cost = [0, 0];
    if (!this.showing) return;
    this.showing.uniforms.tmOn.value = 0;
    this.showing.uniforms.tmPic.value = dummy;
    this.showing = null;
  }

  /** The mirror's four corners as `camera` has them. */
  private corners(f: FlatMirror, camera: THREE.PerspectiveCamera): { x: number; y: number; w: number }[] {
    const m = this.m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).elements;
    return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => {
      const { x, y, z } = this.at.copy(f.middle).addScaledVector(f.right, i * f.half[0]).addScaledVector(f.up, j * f.half[1]);
      return { x: m[0] * x + m[4] * y + m[8] * z + m[12], y: m[1] * x + m[5] * y + m[9] * z + m[13], w: m[3] * x + m[7] * y + m[11] * z + m[15] };
    });
  }

  /** The mirror that shows largest from here, how far it is, and those in line with it. */
  private best(eye: THREE.Vector3): { home: HomeMirrors; f: FlatMirror; far: number; large: number; all: FlatMirror[] } | null {
    let got: { home: HomeMirrors; f: FlatMirror; far: number; large: number; all: FlatMirror[] } | null = null;
    let most = SMALL;
    for (const home of this.homes) {
      for (const f of home.list) {
        const far = eye.distanceTo(f.middle);
        if (far > FAR || eye.dot(f.normal) - f.middle.dot(f.normal) < 0.03 || !home.seen(f.room)) continue;
        const { camera } = this.deps, frame = home.frame(f.room, camera);
        const part = frame && shownPart([this.corners(f, camera)], frame);
        if (!part) continue; // beside you, or behind a wall
        const large = across(part, this.size.x, this.size.y);
        if (large <= most) continue;
        most = large;
        got = { home, f, far, large, all: [] };
      }
    }
    if (got) {
      const { f, home } = got;
      got.all = home.list.filter((o) => o === f || (o.room === f.room && o.normal.distanceToSquared(f.normal) < 1e-4 && Math.abs(o.middle.dot(f.normal) - f.middle.dot(f.normal)) < SAME));
    }
    return got;
  }

  render(renderer: THREE.WebGLRenderer): void {
    const { camera, scene, hide, outdoorsAside, you, paused, fineness } = this.deps;
    if (!this.homes.size) return;
    camera.updateWorldMatrix(true, false);
    const eye = this.look.setFromMatrixPosition(camera.matrixWorld).clone();
    const got = this.best(eye);
    if (!got) return this.off();
    const { home, f } = got;
    if (this.showing === home && paused()) return;
    if (this.showing && this.showing !== home) this.off();
    you.mirrored = true;
    // The eye as it stands behind the glass, looking the mirrored way.
    const n = f.normal, on = f.middle;
    const flip = (v: THREE.Vector3) => v.addScaledVector(n, -2 * v.dot(n));
    const m = this.eye;
    m.position.copy(eye).addScaledVector(n, -2 * (eye.dot(n) - on.dot(n)));
    m.up.copy(flip(this.at.set(0, 1, 0).transformDirection(camera.matrixWorld)));
    m.lookAt(flip(this.look.set(0, 0, -1).transformDirection(camera.matrixWorld)).add(m.position));
    reflectionLayers(camera.layers, m.layers);
    Object.assign(m, { fov: camera.fov, aspect: camera.aspect, zoom: camera.zoom, near: 0.05, far: camera.far });
    m.clearViewOffset(); // and its projection anew
    m.updateMatrixWorld();
    // Only the part of the view the mirrors take up, a little over.
    const part = shownPart(got.all.map((o) => this.corners(o, m)));
    if (!part) return this.off();
    const { scale, samples } = fineness();
    const [W, H] = [Math.max(16, this.size.x * scale), Math.max(16, this.size.y * scale)];
    const x0 = Math.max(0, Math.floor(((part[0] + 1) / 2) * W) - 2), x1 = Math.min(W, Math.ceil(((part[2] + 1) / 2) * W) + 2);
    const y0 = Math.max(0, Math.floor(((1 - part[3]) / 2) * H) - 2), y1 = Math.min(H, Math.ceil(((1 - part[1]) / 2) * H) + 2);
    const [w, h] = [Math.max(1, Math.round(x1 - x0)), Math.max(1, Math.round(y1 - y0))];
    m.setViewOffset(W, H, x0, y0, w, h);
    const out = home.seesOut(f.room, m);
    // Its picture's own memory grows by steps, so a step closer makes no new one each time.
    const step = (v: number) => Math.ceil(v / 192) * 192;
    if (!this.target || this.target.samples !== samples || this.target.width < w || this.target.height < h || this.target.width > step(w) + 384 || this.target.height > step(h) + 384) {
      this.target?.dispose();
      this.target = new THREE.WebGLRenderTarget(step(w), step(h), { type: THREE.HalfFloatType, samples });
      this.target.texture.name = 'roomMirror';
    }
    const target = this.target;
    target.viewport.set(0, 0, w, h);
    target.scissor.set(0, 0, w, h);
    target.scissorTest = true;
    // From the home's axes to the picture, before its near plane is laid along the glass.
    const u = home.uniforms;
    u.tmAt.value.set((0.5 * w) / target.width, 0, 0, (0.5 * w) / target.width, 0, (0.5 * h) / target.height, 0, (0.5 * h) / target.height, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
      .multiply(m.projectionMatrix).multiply(m.matrixWorldInverse).multiply(home.axes);
    // Nothing behind the glass is drawn (Lengyel's oblique near plane).
    this.plane.setFromNormalAndCoplanarPoint(n, this.at.copy(on).addScaledVector(n, 0.004)).applyMatrix4(m.matrixWorldInverse);
    this.clip.set(this.plane.normal.x, this.plane.normal.y, this.plane.normal.z, this.plane.constant);
    const p = m.projectionMatrix.elements;
    this.q.set((Math.sign(this.clip.x) + p[8]) / p[0], (Math.sign(this.clip.y) + p[9]) / p[5], -1, (1 + p[10]) / p[14]);
    this.clip.multiplyScalar(2 / this.clip.dot(this.q));
    p[2] = this.clip.x;
    p[6] = this.clip.y;
    p[10] = this.clip.z + 1;
    p[14] = this.clip.w;

    const was = renderer.getRenderTarget();
    const shadows = renderer.shadowMap.needsUpdate;
    renderer.shadowMap.needsUpdate = false; // the scene's own drawing draws the sun's shadow map this frame, as before
    const { info } = renderer;
    const before: [number, number] = info.autoReset ? [0, 0] : [info.render.triangles, info.render.calls];
    u.tmOn.value = 0; // never read from the picture being drawn
    u.tmPic.value = dummy;
    renderer.setRenderTarget(target);
    renderer.state.buffers.depth.setMask(true);
    renderer.clear();
    you.inMirror(() => outdoorsAside(!out, () => withoutDetail(hide, () => renderer.render(scene, m))));
    renderer.setRenderTarget(was);
    renderer.shadowMap.needsUpdate = shadows;
    this.cost = [info.render.triangles - before[0], info.render.calls - before[1]];
    u.tmPic.value = target.texture;
    const back = this.m.copy(home.axes).invert();
    const facing = this.at.copy(n).transformDirection(back);
    u.tmPlane.value.set(facing.x, facing.y, facing.z, facing.dot(this.look.copy(on).applyMatrix4(back)));
    u.tmOn.value = (1 - THREE.MathUtils.smoothstep(got.far, NEAR, FAR)) * THREE.MathUtils.smoothstep(got.large, SMALL, LARGE);
    this.showing = home;
  }

  override dispose(): void {
    this.off();
    this.free();
  }
}
