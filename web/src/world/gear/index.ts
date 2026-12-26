import * as THREE from 'three';
import { LOOT, type LootKind } from '../../../shared/loot.mjs';
import { gunModel, gunsReady } from '../../weapon';
import { Bits } from './bits';
import { Coins } from './coins';
import { DropsView } from './drops';
import { GlowSheet } from './glow';
import { GearBatch, gearWeather, loadKit, type GearHost } from './kit';
import { StallDress } from './stallDress';
import { ROW, StakesView } from './stakesView';
import { STAND, TurretView } from './turretView';

export type { GearHost } from './kit';

/**
 * The Zombies game's gear for Medium and up: turrets, stakes, claymores, music boxes and rewards, as world/rewards.ts
 * says they are out. Loaded by itself, only once a game with them begins (Rewards.wantModels). Two batches and a sheet of
 * soft lights: three draws and what the shadows ask, whatever is out.
 */
export class GearView {
  readonly group = new THREE.Group();
  readonly turrets: TurretView;
  readonly stakes: StakesView;
  readonly drops: DropsView;
  readonly coins: Coins;
  private readonly bits: Bits;
  private readonly glow = new GlowSheet();
  private readonly guns = new THREE.Group();
  /** Where the turrets' fire lights from (fire) */
  readonly fireAt = new THREE.Vector3();
  private woodAt = new THREE.Vector3(1e9, 0, 0);

  constructor(readonly gear: GearBatch, readonly wood: GearBatch, host: GearHost, colors: Record<LootKind, string>) {
    this.bits = new Bits(host);
    this.coins = new Coins(host);
    this.turrets = new TurretView(gear, host, this.glow, this.group);
    this.stakes = new StakesView(wood, host, this.bits);
    const tints = Object.fromEntries(Object.entries(colors).map(([k, c]) => [k, new THREE.Color(c)])) as Record<LootKind, THREE.Color>;
    this.drops = new DropsView(gear, host, this.glow, this.bits, this.guns, gunModel, tints);
    this.group.name = 'gear';
    this.group.add(gear.mesh, wood.mesh, this.glow.mesh, this.guns);
  }

  /** One part of each far under the ground, drawn: what the shaders are built with. `false`: put away again. */
  show(on: boolean, eye: THREE.Vector3): void {
    const m = new THREE.Matrix4().makeTranslation(eye.x, eye.y - 60, eye.z);
    for (const [b, part] of [[this.gear, 'eye'], [this.wood, 'chip0']] as const) {
      b.begin(eye);
      if (on) b.put(part, m, 0);
      b.end();
    }
    this.glow.begin();
    if (on) this.glow.put(0, eye.x, eye.y - 60, eye.z, 0.1, 0.1, new THREE.Color(0.01, 0.01, 0.01), 1);
    this.glow.end();
  }

  clear(): void {
    this.turrets.clear();
    this.stakes.clear();
    this.drops.clear();
    this.bits.clear();
    this.coins.clear();
  }
  /** One grenade by itself, to be thrown (world/grenades.ts). */
  nade(): THREE.Group {
    const m = new THREE.Mesh(this.gear.kit.parts.get('nade')![1], this.gear.kit.material);
    m.castShadow = m.receiveShadow = true;
    m.userData.ignoreRay = true;
    return new THREE.Group().add(m);
  }

  /** The stall's cloth in the weather and the real things on its table (world/stall.ts). */
  async stall(...of: ConstructorParameters<typeof StallDress>): Promise<StallDress> {
    return new StallDress(...of);
  }

  /** Something more of the same gear to draw each frame: the stall's goods (world/stall.ts) */
  more: ((gear: GearBatch, eye: THREE.Vector3) => void) | null = null;

  update(dt: number, eye: THREE.Vector3): void {
    gearWeather();
    this.bits.update(dt);
    this.glow.begin();
    this.gear.begin(eye);
    this.turrets.update(dt, eye);
    this.drops.update(dt, eye);
    this.more?.(this.gear, eye);
    this.coins.update(dt, eye, this.gear);
    this.bits.draw('gear', this.gear);
    this.gear.end();
    this.glow.end();
    this.stakes.update(dt, eye);
    // The wood stands still most of the time: made anew only as something of it moves, or as you came nearer.
    if (!this.stakes.dirty && !this.drops.woodDirty && !this.bits.moving('wood') && this.woodAt.distanceToSquared(eye) < 9) return;
    this.woodAt.copy(eye);
    this.stakes.dirty = this.drops.woodDirty = false;
    this.wood.begin(eye);
    this.stakes.draw();
    this.drops.drawWood(this.wood);
    this.bits.draw('wood', this.wood);
    this.wood.end();
  }

  /** How strong the one lamp for the turrets' fire burns now (0 to 1), at `fireAt`. */
  fire(eye: THREE.Vector3): number {
    return this.turrets.lamp(eye, this.fireAt);
  }
}

/** What the shadow maps draw a batch with: one of its parts in three's own depth material. */
function shadowOf(b: GearBatch): THREE.BatchedMesh {
  const g = b.kit.parts.values().next().value![2];
  const m = new THREE.BatchedMesh(1, g.getAttribute('position').count, g.index!.count, new THREE.MeshDepthMaterial({ side: THREE.BackSide, map: b.kit.material.map })); // its picture too: part of the shader's key
  m.addInstance(m.addGeometry(g));
  m.setColorAt(0, new THREE.Vector4(0, 0, 0, 1));
  return m;
}

/** The view, its files fetched and its shaders built; null when they can't be fetched. */
export async function gearView(renderer: THREE.WebGLRenderer, host: GearHost, compile: (root: THREE.Object3D, shadow: boolean) => Promise<unknown>, eye: THREE.Vector3, colors: Record<LootKind, string>): Promise<GearView | null> {
  const [gear, wood] = await Promise.all([loadKit('gear', renderer), loadKit('wood', renderer)]);
  if (!gear || !wood) return null;
  const rows = new GearBatch(wood, 256, LOOT.stakesAll, ROW);
  rows.far = 11; // there may be 32 of them
  const view = new GearView(new GearBatch(gear, 256, LOOT.turretsAll, STAND), rows, host, colors);
  void gunsReady.then((ok) => ok && view.drops.rearm());
  view.show(true, eye);
  const nade = view.nade(); // drawn by itself: another shader than the batch's
  view.group.add(nade);
  await Promise.all([compile(view.group, false), compile(shadowOf(view.gear), true)]);
  nade.removeFromParent();
  view.show(false, eye);
  return view;
}
