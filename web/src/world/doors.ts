import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { World } from './collision';
import { curtainNight } from './curtains';
import { type DoorDoes, type DoorKind, kindOf } from './doorSound';
import type { DoorPanel, DoorSpec } from './houseData';
import { clearGlass } from './glassLook';
import { satinGlass } from './satinGlass';
import { slatLeaf } from './slats';

const SPEED = 1.3;  // open/close per second (full travel)
const SHOVED = 3.4; // the same, thrown open by a zombie: against the wall in 0.3 s (world/doorSound.ts)
const REACH = 2.6;  // m, how far away you can open a door
/**
 * m before a locked home's door that may be solid: until its inside comes a lump the size of the house stands in for it
 * (world/walkIn.ts), and a door set back in its wall lies that deep in the lump (lockedDoors.test.mjs measures them).
 */
const RECESS = 0.3;
const CENTRE = new THREE.Vector2(0, 0);
/** Whether an object and everything it hangs in are shown (the end house's doors only near it). */
const shown = (o: THREE.Object3D | null): boolean => !o || (o.visible && shown(o.parent));
/** Glass in door leaves breaks like a window; its numbers start here, after the house's own blocks (the server allows up to 4000). */
export const DOOR_GLASS = 3000;

interface Panel {
  mesh: THREE.Group;
  a: THREE.Vector2;
  b: THREE.Vector2;
  normal: THREE.Vector2;
  offset: number;
  thickness: number;
  slide: THREE.Vector2;
  /** Swinging leaf: radians when fully open, hinged at a (0: not swinging) */
  swing: number;
  /** Rolling leaf: metres of it rolled up into its head when fully open (0: not rolling); its top stays put */
  lift: number;
  width: number;
  key: string;
  /** Its glass is shot out: you can step through the empty frame */
  broken: boolean;
}

/** A door you look at within reach, and how to open or shut it. */
export interface DoorInSight { id: string; name: string; open: boolean; locked: boolean; home: string | null; shut?: boolean; kind?: DoorKind; toggle: () => void }

interface Door {
  spec: DoorSpec;
  panels: Panel[];
  open: number;   // 0 closed .. 1 open
  target: number;
  /** Which way it swings this time (1 or -1; double-action doors) */
  dir: number;
  kind: DoorKind;
  /** Where it was going as it was last heard (-1: it stands) */
  to: number;
  /** Who set it going: you, someone else, a zombie, or nobody (how it stands as you come in: not heard) */
  by: 'you' | 'other' | 'zombie' | 'quiet';
}

const frameMat = new THREE.MeshStandardMaterial({ color: '#4d4a46', roughness: 0.45, metalness: 0.6 }); // grey/brown aluminium
export const glassMat = clearGlass(new THREE.MeshPhysicalMaterial({
  color: '#10181a', roughness: 0.03, transparent: true, opacity: 0.16, envMapIntensity: 1.25, depthWrite: false, side: THREE.DoubleSide,
})); // it mirrors the street (world/glassLook.ts), as the windows beside it (world/houseMeshes.ts)
const leafMat = new THREE.MeshStandardMaterial({ color: '#f1efea', roughness: 0.55 });
// Outside doors: aluminium in RAL 8017 brown outside and RAL 9010 white inside.
const outMat = new THREE.MeshStandardMaterial({ color: '#45322e', roughness: 0.5, metalness: 0.3 });
const inMat = new THREE.MeshStandardMaterial({ color: '#f1ece1', roughness: 0.5, metalness: 0.05 });
const frostedMat = new THREE.MeshPhysicalMaterial({ color: '#8f9d9b', roughness: 0.3, transparent: true, opacity: 0.84, envMapIntensity: 1.2, side: THREE.DoubleSide });
// Satin glass in a front door: the dark hall takes most of the day's light, and in the evening the hall's lamp shines
// through to its outer face (`out` 1), brightest at the lamp's height.
const satinMat = new THREE.MeshPhysicalMaterial({ color: '#8f8e87', roughness: 0.36, transparent: true, opacity: 0.94, side: THREE.DoubleSide });
satinMat.onBeforeCompile = (s) => {
  s.uniforms.curtainNight = curtainNight;
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float outer;\nvarying vec2 vSatin;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSatin = vec2( outer, position.y );');
  s.fragmentShader = s.fragmentShader
    .replace('#include <common>', '#include <common>\nvarying vec2 vSatin;\nuniform float curtainNight;')
    .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      float satinUp = vSatin.y - 2.0;
      totalEmissiveRadiance += vec3( 1.0, 0.68, 0.37 ) * ( curtainNight * vSatin.x * ( 0.07 + 0.2 * exp( - satinUp * satinUp * 1.1 ) ) );`);
};
satinMat.customProgramCacheKey = () => 'satinPane';
// A thin closed pane needs no second pass for its back; and so a walk-in home draws with these, not with a copy without their shaders (walkIn.ts onePass).
for (const m of [glassMat, frostedMat, satinMat]) m.forceSinglePass = true;
const handleMat = new THREE.MeshStandardMaterial({ color: '#2a2a2a', roughness: 0.35, metalness: 0.8 });
const barMat = new THREE.MeshStandardMaterial({ color: '#c9cbcc', roughness: 0.3, metalness: 0.8 }); // a long bar handle in brushed steel

const tinted = new Map<string, THREE.MeshStandardMaterial>();
/** A leaf or frame in its own colour (wood veneer, bronze), one material per colour. */
function tint(color: string, glass: boolean): THREE.MeshStandardMaterial {
  const key = `${color}-${glass}`;
  if (!tinted.has(key)) tinted.set(key, new THREE.MeshStandardMaterial({ color, roughness: glass ? 0.35 : 0.6, metalness: glass ? 0.7 : 0 }));
  return tinted.get(key)!;
}

/** UVs in metres (as the house's own surfaces have them), so a wood leaf matches the joinery beside it. */
function metreUV(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const pos = geo.attributes.position;
  const nor = geo.attributes.normal;
  const uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    if (Math.abs(nor.getY(i)) > 0.5) uv.setXY(i, pos.getX(i), pos.getZ(i));
    else if (Math.abs(nor.getX(i)) > 0.5) uv.setXY(i, pos.getZ(i), pos.getY(i));
    else uv.setXY(i, pos.getX(i), pos.getY(i));
  }
  return geo;
}

/**
 * A panel's mesh, built along +x from 0 to `width`, centred on z = 0, standing from 0 to `height`: one mesh per
 * material (frame, leaf, handle), the glass a mesh of its own (it breaks).
 */
function panelMesh(width: number, height: number, thickness: number, glass: boolean, swing = false, outside?: 1 | -1, matte = false, color?: string, handle = true, surface?: THREE.Material, more: Partial<Pick<DoorPanel, 'colorOut' | 'frost' | 'frame' | 'slats' | 'bar' | 'a' | 'b'>> = {}): THREE.Group {
  const g = new THREE.Group();
  g.userData.outer = !!outside; // a home's rooms draw its inner half alone (world/homeRooms.ts)
  const parts = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const box = (w: number, h: number, d: number, x: number, y: number, mat: THREE.Material, z = 0) => {
    if (!parts.has(mat)) parts.set(mat, []);
    parts.get(mat)!.push(new THREE.BoxGeometry(w, h, d).translate(x, y, z));
  };
  const pane = (geos: THREE.BufferGeometry[], look: THREE.Material = matte ? (outside ? satinGlass() : frostedMat) : glassMat) => {
    const m = new THREE.Mesh(geos.length > 1 ? mergeGeometries(geos) : geos[0], look);
    if (geos.length > 1) geos.forEach((geo) => geo.dispose());
    m.receiveShadow = true;
    m.castShadow = look === satinMat; // little of the sun comes through it
    g.add(m);
    g.userData.pane = m;
  };
  // Aluminium: on an outside door brown on the outer half of its depth, white on the inner half (or, in a colour of
  // its own, that colour inside and `colorOut` outside).
  const alu = (w: number, h: number, x: number, y: number, fallback: THREE.Material) => {
    if (!outside) return box(w, h, thickness, x, y, fallback);
    box(w, h, thickness / 2, x, y, color ? tint(more.colorOut ?? color, glass) : outMat, (outside * thickness) / 4);
    box(w, h, thickness / 2, x, y, color ? tint(color, glass) : inMat, (-outside * thickness) / 4);
  };
  if (glass && more.frost) {
    // The street's aluminium doors: frosted panes between broad stiles and rails, a long bar handle on both faces.
    const frame = color ? tint(color, true) : frameMat;
    const n = more.frost;
    const [stile, mid, top, foot] = [0.1, 0.07, 0.11, 0.13];
    alu(stile, height, stile / 2, height / 2, frame);
    alu(stile, height, width - stile / 2, height / 2, frame);
    alu(width - 2 * stile, foot, width / 2, foot / 2, frame);
    alu(width - 2 * stile, top, width / 2, height - top / 2, frame);
    const ph = (height - foot - top - mid * (n - 1)) / n;
    const panes: THREE.BufferGeometry[] = [];
    for (let k = 0; k < n; k++) {
      const y = foot + k * (ph + mid);
      if (k) alu(width - 2 * stile, mid, width / 2, y - mid / 2, frame);
      panes.push(new THREE.BoxGeometry(width - 2 * stile, ph, 0.012).translate(width / 2, y + ph / 2, 0));
    }
    if (matte) {
      for (const p of panes) {
        const n = p.attributes.normal;
        p.setAttribute('outer', new THREE.BufferAttribute(Float32Array.from({ length: n.count }, (_, i) => (n.getZ(i) * (outside ?? 1) > 0.5 ? 1 : 0)), 1));
      }
    }
    pane(panes, matte ? satinMat : glassMat);
    if (handle) for (const side of [1, -1]) box(0.032, 0.7, 0.03, width - 0.12, 1.1, barMat, side * (thickness / 2 + 0.035));
  } else if (glass) {
    const f = more.frame ?? (color ? 0.03 : 0.06); // frame profile (slim bronze on the inside doors)
    const frame = color ? tint(color, true) : frameMat;
    alu(width, f, width / 2, f / 2, frame);
    alu(width, f, width / 2, height - f / 2, frame);
    alu(f, height, f / 2, height / 2, frame);
    alu(f, height, width - f / 2, height / 2, frame);
    pane([new THREE.BoxGeometry(width - 2 * f, height - 2 * f, 0.012).translate(width / 2, height / 2, 0)]);
    if (handle && swing && color) box(0.13, 0.025, thickness + 0.07, width - 0.08, 1.05, handleMat); // lever
    else if (handle) box(0.03, 0.5, thickness + 0.04, width - 0.12, 1.05, handleMat);
  } else if (surface) {
    // A leaf in the house's own surface (a door in oak), or in slats in line with those of the wall beside it.
    const slats = more.slats && more.a && more.b;
    const m = new THREE.Mesh(slats ? slatLeaf(more.slats!, more.a!, more.b!, height, thickness, outside ?? 1) : metreUV(new THREE.BoxGeometry(width, height, thickness)), surface);
    if (!slats) m.position.set(width / 2, height / 2, 0);
    m.castShadow = true;
    m.receiveShadow = true;
    g.add(m);
  } else {
    alu(width, height, width / 2, height / 2, color ? tint(color, false) : leafMat);
    // Handle on the far side from the hinge (swinging), or near the edge you pull (sliding).
    if (handle && more.bar && outside) {
      // The front door: a long square bar outside, on two feet, and the lock; inside a lever. Less than 0: a slim one across its middle.
      const [x, y, out] = [width - 0.1, 0.35 + more.bar / 2, thickness / 2];
      if (more.bar < 0) {
        box(-more.bar, 0.02, 0.02, width / 2, 0.97, barMat, outside * (out + 0.05));
        for (const k of [-1, 1]) box(0.016, 0.016, 0.045, width / 2 + k * (more.bar / 2 + 0.03), 0.97, barMat, outside * (out + 0.022));
      } else {
        box(0.03, more.bar, 0.03, x, y, handleMat, outside * (out + 0.055));
        for (const k of [-1, 1]) box(0.022, 0.022, 0.05, x, y + k * (more.bar / 2 - 0.16), handleMat, outside * (out + 0.025));
      }
      box(0.032, 0.075, 0.012, width - 0.045, 1.02, handleMat, outside * (out + 0.004));
      box(0.05, 0.22, 0.01, width - 0.06, 1.02, handleMat, -outside * (out + 0.004));
      box(0.13, 0.02, 0.02, width - 0.1, 1.06, handleMat, -outside * (out + 0.05));
      box(0.02, 0.02, 0.05, width - 0.055, 1.06, handleMat, -outside * (out + 0.025));
    } else if (handle && swing) box(0.13, 0.025, thickness + 0.07, width - 0.09, 1.05, handleMat);
    else if (handle) box(0.03, 0.4, thickness + 0.03, 0.12, 1.05, handleMat);
  }
  for (const [mat, geos] of parts) {
    const m = new THREE.Mesh(geos.length > 1 ? mergeGeometries(geos) : geos[0], mat);
    if (geos.length > 1) geos.forEach((geo) => geo.dispose());
    m.castShadow = true;
    m.receiveShadow = true;
    g.add(m);
  }
  return g;
}

/**
 * Doors you can open and close. Each door has one or more panels; a panel
 * with a slide vector moves along it when the door opens (sliding doors),
 * a panel with a swing angle turns about its hinge (inside doors), others
 * stay put (the fixed half of a sliding glass door). Panels are solid for
 * walking wherever they currently are.
 */
export class Doors {
  readonly group = new THREE.Group();
  /** Called when you open or close a door yourself (to tell other players); `dir`: which way it swings. */
  onToggle: (id: string, open: boolean, dir: number) => void = () => {};
  /** A door sets off or is where it goes, for its sound (world/doorSound.ts): the middle of its leaf, `from` how far open it was, `mine` you did it. */
  onMove: (door: { id: string; kind: DoorKind; at: THREE.Vector3; from: number; mine: boolean }, does: DoorDoes) => void = () => {};
  /** The glass in the leaves, by its number (see DOOR_GLASS), for breaking it */
  readonly panes = new Map<number, THREE.Mesh>();
  private glassPanels = new Map<number, { door: Door; panel: Panel }>();
  private doors: Door[] = [];
  private raycaster = new THREE.Raycaster();
  private eye = new THREE.Vector3();
  private front = new THREE.Vector3();
  /**
   * The code-locked home (shared/homes.mjs) whose lock holds this door shut now, or null (src/world/homeLocks.ts): the
   * main house, the bungalow and the end house open only with their codes. Set by main.ts.
   */
  lockedHome: (doorId: string) => string | null = () => null;
  /** Whether door `id` can't be opened now, by the game that is on (the hall beside the school: shared/lanHall.mjs hallShutIn). Set by main.ts. */
  shutNow: (doorId: string) => boolean = () => false;
  /** What the server said of doors not here yet (a house whose inside comes later), for when they come. */
  private pending = new Map<string, { open: boolean; dir?: number }>();

  /** `surface`: the house's materials by name, for leaves made of them */
  constructor(specs: DoorSpec[], private world: World, private surface?: (name: string) => THREE.Material) {
    this.raycaster.far = REACH;
    for (const spec of specs) this.build(spec, this.group, (m) => m, new Map());
  }

  /**
   * More doors once they have come (the end house at Molenhoek: world/walkIn.ts), drawn in `parent` (which shows
   * them only near), their materials through `look`. Returns their glass by its numbers, for breaking it.
   */
  add(specs: DoorSpec[], parent: THREE.Object3D, look: (m: THREE.Material) => THREE.Material = (m) => m): Map<number, THREE.Mesh> {
    const panes = new Map<number, THREE.Mesh>();
    for (const spec of specs) {
      const door = this.build(spec, parent, look, panes);
      const was = this.pending.get(spec.id);
      if (was) this.set(spec.id, was.open, was.dir, 'quiet');
      this.pending.delete(spec.id);
      if (this.lockedHome(spec.id) && spec.panels.some((p) => p.outside)) {
        door.target = door.open = 0;
        this.place(door);
      }
    }
    return panes;
  }

  private build(spec: DoorSpec, parent: THREE.Object3D, look: (m: THREE.Material) => THREE.Material, panes: Map<number, THREE.Mesh>): Door {
    const start = spec.open ? 1 : 0;
    const door: Door = { spec, panels: [], open: start, target: start, dir: 1, kind: kindOf(spec), to: -1, by: 'quiet' };
    spec.panels.forEach((p, i) => {
      const a = new THREE.Vector2(...p.a);
      const b = new THREE.Vector2(...p.b);
      const dir = b.clone().sub(a);
      const width = dir.length();
      dir.normalize();
      const normal = new THREE.Vector2(-dir.y, dir.x);
      const own = p.surface && this.surface ? this.surface(p.slats ? 'slats' : p.surface) : undefined;
      const mesh = panelMesh(width, spec.y1 - spec.y0, p.thickness, p.glass, !!p.swing, p.outside, !!p.matte, p.color, p.handle !== false, own, p);
      mesh.rotation.y = -Math.atan2(dir.y, dir.x);
      mesh.userData.door = door;
      mesh.traverse((o) => {
        o.userData.door = door;
        const m = o as THREE.Mesh;
        if (m.isMesh) m.material = look(m.material as THREE.Material);
      });
      parent.add(mesh);
      const panel: Panel = { mesh, a, b, normal, offset: p.offset, thickness: p.thickness, slide: new THREE.Vector2(...(p.slide ?? [0, 0])), swing: p.swing ?? 0, lift: p.lift ?? 0, width, key: `${spec.id}-${i}`, broken: false };
      door.panels.push(panel);
      const pane = mesh.userData.pane as THREE.Mesh | undefined;
      if (pane) {
        const index = p.glassNo ?? DOOR_GLASS + this.panes.size; // the data's number; else counted in the same order on every computer
        pane.userData.glassIndex = index;
        this.panes.set(index, pane);
        panes.set(index, pane);
        this.glassPanels.set(index, { door, panel });
      }
    });
    this.doors.push(door);
    this.place(door);
    return door;
  }

  private place(door: Door): void {
    const t = door.open * door.open * (3 - 2 * door.open); // ease in and out
    for (const p of door.panels) {
      // Swinging: the leaf's direction and normal turn about the hinge at a.
      const angle = p.swing * door.dir * t;
      const dir = p.b.clone().sub(p.a).normalize().rotateAround(new THREE.Vector2(), angle);
      const normal = p.normal.clone().rotateAround(new THREE.Vector2(), angle);
      const shift = p.slide.clone().multiplyScalar(t);
      const n = normal.clone().multiplyScalar(p.offset);
      const a = p.a.clone().add(n).add(shift);
      const b = a.clone().addScaledVector(dir, p.width);
      // A door that rolls up (a garage door): its bottom rises, its top stays in its head (never above the roof).
      const up = p.lift * t;
      p.mesh.position.set(a.x, door.spec.y0 + up, a.y);
      if (p.lift) p.mesh.scale.y = 1 - up / (door.spec.y1 - door.spec.y0);
      p.mesh.rotation.y = -Math.atan2(dir.y, dir.x);
      // Collision outline of the panel where it is now (none once its glass is gone).
      if (p.broken) {
        this.world.setMoving(p.key, null);
        continue;
      }
      const h = normal.clone().multiplyScalar(p.thickness / 2);
      this.world.setMoving(p.key, [
        [a.x - h.x, a.y - h.y], [b.x - h.x, b.y - h.y], [b.x + h.x, b.y + h.y], [a.x + h.x, a.y + h.y],
      ], door.spec.y0 + up, p.lift ? door.spec.y1 : door.spec.y1 + up);
    }
  }

  update(dt: number): void {
    for (const door of this.doors) {
      if (door.open === door.target) continue;
      const shoved = door.by === 'zombie' && door.target === 1;
      if (door.to !== door.target) {
        door.to = door.target;
        this.heard(door, shoved ? 'shoved' : door.target ? 'opens' : 'shuts');
      }
      const step = dt * (shoved ? SHOVED : SPEED);
      door.open = door.target > door.open ? Math.min(door.target, door.open + step) : Math.max(door.target, door.open - step);
      this.place(door);
      if (door.open !== door.target) continue;
      door.to = -1;
      if (!shoved) this.heard(door, door.target ? 'open' : 'shut');
    }
  }

  private heard(door: Door, does: DoorDoes): void {
    if (door.by === 'quiet') return;
    const leaf = door.panels.find((p) => p.swing || p.lift || p.slide.lengthSq() > 0) ?? door.panels[0];
    if (!leaf || !shown(leaf.mesh)) return;
    leaf.mesh.updateWorldMatrix(true, false);
    const at = leaf.mesh.localToWorld(new THREE.Vector3(leaf.width / 2, Math.min(1.1, (door.spec.y1 - door.spec.y0) / 2), 0));
    this.onMove({ id: door.spec.id, kind: door.kind, at, from: door.open, mine: door.by === 'you' }, does);
  }

  /**
   * The door you are looking at within reach, if any. The ray goes only to the leaves of the doors near
   * you, and the collision plan says whether a wall or a window stands in front (every 2 cm). It went
   * through every triangle in view before: 15 to 20 ms a frame at the house, far more at Molenhoek.
   */
  lookedAt(camera: THREE.Camera): DoorInSight | null {
    camera.updateWorldMatrix(true, false);
    const eye = camera.getWorldPosition(this.eye);
    const leaves: THREE.Object3D[] = [];
    for (const d of this.doors) {
      if (eye.y < d.spec.y0 - REACH || eye.y > d.spec.y1 + REACH) continue;
      for (const p of d.panels) {
        // A leaf swings round its hinge (a) or slides: within reach of it, wherever it stands now.
        if (Math.hypot(eye.x - p.a.x, eye.z - p.a.y) < REACH + p.width + p.slide.length() + Math.abs(p.offset || 0) + 0.5 && shown(p.mesh)) leaves.push(p.mesh);
      }
    }
    if (!leaves.length) return null;
    this.raycaster.setFromCamera(CENTRE, camera);
    const first = this.raycaster.intersectObjects(leaves, true).find((h) => h.object.visible && !h.object.userData.ignoreRay);
    const door = first?.object.userData.door as Door | undefined;
    if (!first || !door) return null;
    // Up to just before the leaf (its own outline is solid too); a locked home's only asks for the code, and is asked for it
    // through the lump behind its doorstep too.
    const home = this.lockedHome(door.spec.id), n = door.panels[0].normal, d = this.raycaster.ray.direction;
    const short = home ? RECESS / Math.max(0.3, Math.abs(d.x * n.x + d.z * n.y)) : 0.04;
    if (this.world.blocked(eye, this.raycaster.ray.at(Math.max(0, first.distance - short), this.front), 0.02)) return null;
    return {
      id: door.spec.id,
      name: door.spec.name,
      open: door.target === 1,
      locked: !!home,
      home,
      shut: door.target === 0 && this.shutNow(door.spec.id),
      kind: door.kind,
      toggle: () => this.swing(door.spec.id, camera.position),
    };
  }

  /** You open door `id` or shut it, standing at `from`; halfway it turns back. */
  swing(id: string, from: { x: number; z: number }): void {
    const door = this.doors.find((d) => d.spec.id === id);
    if (!door || this.lockedHome(id) || (door.target === 0 && this.shutNow(id))) return;
    door.target = door.target === 1 ? 0 : 1;
    door.by = 'you';
    const p = door.panels[0];
    if (door.spec.both && door.target === 1 && door.open === 0 && p) {
      // Double-action: away from you. A positive swing turns the leaf towards its normal's side.
      const s = p.normal.x * (from.x - p.a.x) + p.normal.y * (from.z - p.a.y);
      door.dir = s > 0 === p.swing > 0 ? -1 : 1;
    }
    this.onToggle(id, door.target === 1, door.dir);
  }

  /** A leaf's glass broke (or, with false, is back): the frame alone no longer blocks the way. */
  setBroken(index: number, broken: boolean): void {
    const entry = this.glassPanels.get(index);
    if (!entry) return;
    entry.panel.broken = broken;
    this.place(entry.door);
  }

  /** Whether door `id` is open (or opening); false for a door not here. */
  isOpen(id: string): boolean {
    return this.doors.find((d) => d.spec.id === id)?.target === 1;
  }

  /** Whether one can see past door `id`: open, or still on its way. */
  ajar(id: string): boolean {
    const door = this.doors.find((d) => d.spec.id === id);
    return !!door && (door.open > 0.01 || door.target === 1);
  }

  /** The leaf of door `id` (its `panel`th), as it stands in the scene; null for a door not here. */
  leaf(id: string, panel: number): THREE.Object3D | null {
    return this.doors.find((d) => d.spec.id === id)?.panels[panel]?.mesh ?? null;
  }

  /**
   * Open or close a door because another player did (`dir`: the way a double-action door swings), or a zombie; `quiet`: as
   * it stands already, without a sound.
   */
  set(id: string, open: boolean, dir?: number, by: 'you' | 'other' | 'zombie' | 'quiet' = 'other'): void {
    const door = this.doors.find((d) => d.spec.id === id);
    if (!door) {
      this.pending.set(id, { open, dir });
      return;
    }
    if (door.target !== (open ? 1 : 0)) door.by = by === 'zombie' && door.open > 0.02 ? 'other' : by;
    door.target = open ? 1 : 0;
    if (door.spec.both && (dir === 1 || dir === -1) && (open || door.open === 0)) door.dir = dir;
  }

  /** A lock changed (a code typed, a home locked again): the outside doors of the locked homes shut at once, so nobody walks in. */
  refresh(): void {
    for (const door of this.doors) {
      if (!this.lockedHome(door.spec.id) || !door.spec.panels.some((p) => p.outside)) continue;
      door.target = door.open = 0;
      this.place(door);
    }
  }

  setAll(states: Record<string, boolean>, dirs: Record<string, number> = {}): void {
    for (const [id, open] of Object.entries(states)) this.set(id, open, dirs[id], 'quiet');
  }
}
