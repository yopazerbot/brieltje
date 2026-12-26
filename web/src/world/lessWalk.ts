import * as THREE from 'three';
import { bring, type Quick } from '../net/quickBones';

/**
 * Before each picture three.js works out where every thing in the scene stands: some 8,000 of them here. Two in three
 * aren't shown at that moment, and most of the others are houses, hedges, fences and roads that never move. It took 2 to
 * 7 ms of every frame on a fast PC, more than most of what the game itself works out, and twice that on an ordinary
 * laptop. So the walk through the scene leaves out what can't matter for the picture:
 *
 * - What isn't shown waits for its turn, once every TURNS walks. If it moved meanwhile, or what holds it did, it is
 *   worked out as soon as it is shown.
 * - What stands still (`still`: the houses and streets laid out in tiles, world/tiles.ts) has its turn the same way,
 *   thing by thing. Something added to it is worked out at once, with everything in it.
 *
 * - A figure's bones (net/quickBones.ts) are worked out only where something changed. And a bone nothing hangs from that
 *   could be drawn isn't shown: three.js goes through all that is shown once for the picture and once for each shadow map,
 *   the 54 bones of every player too, and draws none of them.
 *
 * The lights it meets on its way are kept: three.js goes through all of the scene for them each time they are counted.
 *
 * Asked for in full (`scene.updateMatrixWorld(true)`), or for one thing by its own, three.js's walk is as it was.
 * tools/dev/late_shaders.mjs --places looks at everything drawn on its tour of the game, in the shadows too, and names
 * what stood elsewhere than three.js would have it.
 */
export const TURNS = 16;

const plain = THREE.Object3D.prototype.updateMatrixWorld;
const NONE: THREE.Object3D[] = [];
const isLight = (o: THREE.Object3D): boolean => (o as THREE.Light).isLight;
const shown = (o: THREE.Object3D | null): boolean => {
  for (; o; o = o.parent) if (!o.visible) return false;
  return true;
};

export interface LessWalk {
  /** A group directly in the scene in which nothing moves. */
  still(group: THREE.Object3D): void;
  /** Has three.js look for the scene's lights (`job`: its compile of nothing counts them) among the few the last walk met. */
  lights(job: () => void): void;
}

/** The scene's walk made shorter. */
export function lessWalk(scene: THREE.Scene): LessWalk {
  let turn = 0;
  /** By their number: the hidden things worked out before. A new one isn't put off. */
  let known = new Uint8Array(1 << 15);
  const standing = new Set<THREE.Object3D>();
  /** Those of them something was added to. */
  const added = new Set<THREE.Object3D>();
  /** The lights shown at the last walk, in the scene's order (the sun's come first), and those in what stands still. */
  const lights: THREE.Object3D[] = [];
  let lamps: THREE.Object3D[] = [];

  /** Whether a hidden thing waits. */
  const waits = (o: THREE.Object3D): boolean => {
    const { id } = o;
    if (id >= known.length) {
      const more = new Uint8Array(Math.max(id + 1, known.length * 2));
      more.set(known);
      known = more;
    }
    if (known[id] && ((id + turn) & (TURNS - 1)) !== 0) return true;
    known[id] = 1;
    return false;
  };

  /** A bone, or a group over it, and what hangs from it. Whether there is something in it to draw. */
  const bones = (o: Quick): boolean => {
    bring(o);
    const { children } = o;
    let some = false;
    for (let i = 0, n = children.length; i < n; i++) {
      const c = children[i] as Quick;
      if (c.quick && ((c as THREE.Bone & Quick).isBone || c.children.length === 0)) {
        if (bones(c)) some = true;
      } else {
        walk(c, true); // a hat, a hit box: always, as three.js does
        some = true;
      }
    }
    if ((o as THREE.Bone & Quick).isBone && o.visible !== some) o.visible = some;
    return some;
  };

  const walk = (o: THREE.Object3D, force: boolean): void => {
    if (!o.visible) {
      if (!waits(o)) o.updateMatrixWorld(force); // with everything in it
      else if (force) o.matrixWorldNeedsUpdate = true; // for when it is shown, or its turn
      return;
    }
    if ((o as Quick).quick) return void bones(o);
    if (isLight(o)) lights.push(o);
    const { children } = o;
    if (o.updateMatrixWorld !== plain) {
      // A camera, a skinned body, what listens to the sound: its own walk for itself, this one for what it holds (the
      // guns in your hands hang off the camera).
      o.children = NONE;
      try {
        o.updateMatrixWorld(force);
      } finally {
        o.children = children;
      }
      force = true;
    } else {
      if (o.matrixAutoUpdate) o.updateMatrix();
      if (o.matrixWorldNeedsUpdate || force) {
        if (o.matrixWorldAutoUpdate) o.matrixWorld.multiplyMatrices(o.parent!.matrixWorld, o.matrix);
        o.matrixWorldNeedsUpdate = false;
        force = true;
      }
    }
    // A fine and a coarse version of one thing: three.js picks between them as it draws, after this. So each is ready.
    const versions = (o as THREE.LOD).isLOD;
    for (let i = 0, n = children.length; i < n; i++) versions ? children[i].updateMatrixWorld(force) : walk(children[i], force);
  };

  scene.updateMatrixWorld = function (this: THREE.Scene, force?: boolean) {
    lights.length = 0;
    if (force) {
      plain.call(this, true);
      this.traverseVisible((o) => void (isLight(o) && lights.push(o)));
      lamps = [];
      for (const group of standing) added.add(group);
      return;
    }
    turn++;
    if (this.matrixAutoUpdate) this.updateMatrix();
    const all = this.matrixWorldNeedsUpdate; // as three.js has it: with a scene that is worked out itself, everything in it is
    if (all && this.matrixWorldAutoUpdate) this.matrixWorld.copy(this.matrix);
    this.matrixWorldNeedsUpdate = false;
    const { children } = this;
    for (let i = 0, n = children.length; i < n; i++) {
      const o = children[i];
      if (!standing.has(o)) walk(o, all);
      else if (added.delete(o)) {
        o.updateMatrixWorld(all);
        lamps = [];
        for (const group of standing) group.traverse((p) => void (isLight(p) && lamps.push(p)));
      } else {
        const things = o.children;
        for (let k = turn % TURNS; k < things.length; k += TURNS) things[k].updateMatrixWorld(all);
      }
    }
  };

  return {
    still(group) {
      standing.add(group);
      added.add(group);
      group.addEventListener('childadded', () => void added.add(group));
    },
    lights(job) {
      scene.traverseVisible = (see) => {
        for (const l of lights) if (shown(l)) see(l);
        for (const l of lamps) if (shown(l)) see(l);
      };
      try {
        job();
      } finally {
        delete (scene as Partial<THREE.Scene>).traverseVisible; // three.js's own again
      }
    },
  };
}
