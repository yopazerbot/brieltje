import * as THREE from 'three';
import { SLEEP } from '../world/spiritPose';
import { BrookSpirit, loadBrookSpirit, prepareSpiritLight, spiritLightFits, type SpiritLook, type StrikeKind } from '../world/brookSpirit';

/**
 * Development only (window.briel.spiritLook in main.ts, inside its import.meta.env.DEV block, so the build leaves
 * this file out; briel.spirit is the fight's, world/spiritFight.ts): the Brook Spirit's look alone, standing in the
 * real world at its grove by the brook, among the real trees and in the game's own light. No rules: it only follows
 * the inputs given to it.
 *
 *   await briel.spiritLook()                         // in place, facing south (towards +z)
 *   await briel.spiritLook({ open: 1, anger: 1 })    // and any of its inputs (world/brookSpirit.ts)
 *   briel.spiritLook({ at: [-68, 488], walk: [-60, 480, 1.6] })   // walks there at 1.6 m/s, turning as it goes
 *   briel.spiritLook({ strike: ['slam', -68, 493] }) // winds up and strikes in 1.8 s
 *   briel.spiritLook({ hurt: 1 }); briel.spiritLook({ remove: true })
 *
 * It updates itself just before each picture of the scene is drawn (once per frame, whatever draws it), so nothing
 * in the game's loop changes for it.
 */
export interface SpiritInWorld {
  /** Where it stands ([x, z] in the world) */
  at?: [number, number];
  /** Walk to [x, z] at so many m/s */
  walk?: [number, number, number];
  open?: number;
  shield?: number;
  anger?: number;
  fade?: number;
  health?: number;
  charge?: number;
  rooted?: number;
  under?: number;
  limpL?: number;
  limpR?: number;
  plates?: number;
  /** An attack at a point in the world ([x, z]), wound up and landed by itself in 1.8 s (or the fourth number). */
  strike?: [StrikeKind, number, number, number?];
  /** Other numbers for how it stands asleep (world/spiritPose.ts SLEEP), to try them */
  sleep?: Partial<typeof SLEEP>;
  asleep?: boolean;
  down?: number;
  roar?: boolean;
  /** What it looks at ([x, y, z]), or null */
  watch?: [number, number, number] | null;
  look?: SpiritLook;
  /** Which way it faces (radians, 0 towards +z). */
  yaw?: number;
  hurt?: number;
  remove?: boolean;
}

interface Context {
  scene: THREE.Scene;
  camera: THREE.Camera;
  renderer: THREE.WebGLRenderer;
  ground: (x: number, z: number) => number;
}

/** Its grove (world x, z). */
const GROVE: [number, number] = [-68, 488];
const UP = 2.46;
let spirit: BrookSpirit | null = null;
let hook: THREE.Mesh | null = null;
let way: [number, number, number] | null = null;

export async function standSpirit(ctx: Context, o: SpiritInWorld = {}): Promise<{ x: number; y: number; z: number } | null> {
  if (o.sleep) Object.assign(SLEEP, o.sleep);
  if (o.remove) {
    hook?.removeFromParent();
    spirit?.dispose();
    spirit = hook = way = null;
    return null;
  }
  if (!spirit) {
    const look = o.look ?? 'high';
    const model = await loadBrookSpirit(look, ctx.renderer);
    if (!model) return null;
    // As the game would at its start: the shared light in the scene first, so the creature brings no light of its own.
    const lit = spiritLightFits(ctx.renderer);
    if (lit) prepareSpiritLight(ctx.scene);
    spirit = new BrookSpirit(model, look, lit);
    spirit.floor = ctx.ground;
    spirit.group.position.set(GROVE[0], 0, GROVE[1]);
    ctx.scene.add(spirit.group);
    // An invisible point that never fails the frustum test: its onBeforeRender moves the creature on.
    const point = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(9), 3));
    hook = new THREE.Mesh(point, new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }));
    hook.frustumCulled = false;
    hook.userData.ignoreRay = true;
    let last = performance.now();
    hook.onBeforeRender = () => {
      const now = performance.now();
      if (!spirit || now - last < 4) return;
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const p = spirit.group.position;
      if (way) {
        const dx = way[0] - p.x;
        const dz = way[1] - p.z;
        const d = Math.hypot(dx, dz);
        const to = Math.atan2(dx, dz) - spirit.group.rotation.y;
        spirit.group.rotation.y += Math.max(-0.9 * dt, Math.min(0.9 * dt, Math.atan2(Math.sin(to), Math.cos(to))));
        const go = Math.min(d, way[2] * dt);
        if (d < 0.05) way = null;
        else p.set(p.x + (dx / d) * go, p.y, p.z + (dz / d) * go);
      }
      spirit.ground = ctx.ground(p.x, p.z);
      p.y = spirit.ground + UP;
      if (spirit.tell && (spirit.tell.left -= dt) <= 0) spirit.tell = null;
      spirit.update(dt, ctx.camera);
    };
    ctx.scene.add(hook);
  }
  const p = spirit.group.position;
  if (o.at) p.set(o.at[0], 0, o.at[1]);
  spirit.ground = ctx.ground(p.x, p.z);
  p.y = spirit.ground + UP;
  if (o.walk) way = o.walk;
  spirit.group.rotation.y = o.yaw ?? spirit.group.rotation.y;
  for (const k of ['open', 'shield', 'anger', 'fade', 'health', 'charge', 'rooted', 'under', 'limpL', 'limpR', 'plates', 'down'] as const) if (o[k] !== undefined) spirit[k] = o[k]!;
  if (o.strike) {
    const [kind, x, z, len = 1.8] = o.strike;
    spirit.tell = { kind, at: new THREE.Vector3(x, ctx.ground(x, z), z), left: len, len };
  }
  if (o.asleep !== undefined) spirit.asleep = o.asleep;
  if (o.watch !== undefined) spirit.watch = o.watch && new THREE.Vector3(...o.watch);
  if (o.roar) spirit.roar();
  if (o.look) spirit.setLook(o.look);
  if (o.hurt) spirit.hurt(o.hurt);
  return { x: p.x, y: p.y, z: p.z };
}

/** The creature itself, to look into from the console. */
export function spiritNow(): BrookSpirit | null {
  return spirit;
}
