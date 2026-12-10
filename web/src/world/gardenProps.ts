import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { GardenProp, PropKind } from './backGardens';
import { snowy } from './snowCover';

/**
 * The things in the village's back gardens that aren't blocks (world/backGardens.ts puts them): rotary washing lines,
 * trampolines, swing frames, small greenhouses and compost bins. Made here in code, each a few boxes and cylinders painted
 * per vertex, plain and a little weathered (understated, not toy-like). The gardens' props of each square of CHUNK metres
 * are one mesh (one draw call, culled as a whole), with the greenhouses' glass one more; drawn within DRAW metres, on
 * Medium and up only (a phone never builds them: world/villagePlots.ts `light`). They are not walked against.
 */

/** The squares the props are merged in (m), and how far they are drawn (m). */
const CHUNK = 120;
const DRAW = 320;

type V3 = [number, number, number];

/** A part's geometry with only its position, normal and a colour per vertex (one byte a channel). */
function part(g: THREE.BufferGeometry, color: string, m?: THREE.Matrix4): THREE.BufferGeometry {
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
  if (m) g.applyMatrix4(m);
  const c = new THREE.Color(color);
  const rgb = [c.r, c.g, c.b].map((v) => Math.round(v * 255));
  const colors = new Uint8Array(g.attributes.position.count * 3);
  for (let i = 0; i < colors.length; i += 3) colors.set(rgb, i);
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3, true));
  return g.index ? g.toNonIndexed() : g;
}

/** A box w x h x d with its middle at (x, y, z). */
function box(w: number, h: number, d: number, at: V3, color: string): THREE.BufferGeometry {
  return part(new THREE.BoxGeometry(w, h, d), color, new THREE.Matrix4().makeTranslation(...at));
}

/** A square bar `thick` thick from a to b. */
function bar(a: V3, b: V3, thick: number, color: string, round = false): THREE.BufferGeometry {
  const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const len = d.length();
  const g = round ? new THREE.CylinderGeometry(thick / 2, thick / 2, len, 6, 1, true) : new THREE.BoxGeometry(thick, len, thick);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  const m = new THREE.Matrix4().compose(new THREE.Vector3((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), q, new THREE.Vector3(1, 1, 1));
  return part(g, color, m);
}

const STEEL = '#8f9499';
const LINE = '#cfcfc8';
const TIMBER = '#7d6149';
const ALU = '#b3b6b8';

/** Each kind's shape, its foot's middle at the origin, its front +z: [solid parts, glass]. */
function shape(kind: PropKind): [THREE.BufferGeometry, THREE.BufferGeometry | null] {
  const parts: THREE.BufferGeometry[] = [];
  let glass: THREE.BufferGeometry[] = [];
  if (kind === 'washing') {
    // A rotary dryer: a pole, four arms from its top sloping down a little, four squares of line between them.
    parts.push(bar([0, 0, 0], [0, 1.85, 0], 0.045, STEEL, true));
    const arm = (a: number, r: number, y: number): V3 => [Math.cos(a) * r, y, Math.sin(a) * r];
    for (let i = 0; i < 4; i++) parts.push(bar(arm((i * Math.PI) / 2, 0.05, 1.82), arm((i * Math.PI) / 2, 1.45, 1.68), 0.025, STEEL, true));
    for (const r of [0.55, 0.9, 1.25]) {
      const y = 1.82 - (0.14 * r) / 1.4;
      for (let i = 0; i < 4; i++) parts.push(bar(arm((i * Math.PI) / 2, r, y), arm(((i + 1) * Math.PI) / 2, r, y), 0.008, LINE));
    }
  } else if (kind === 'trampoline') {
    // A round trampoline 3 m across on six legs, its dark mat inside a green pad, the net's posts round it.
    const flat = new THREE.Matrix4().makeRotationX(-Math.PI / 2);
    parts.push(part(new THREE.CircleGeometry(1.36, 28), '#1c1d1f', flat.clone().setPosition(0, 0.9, 0)));
    parts.push(part(new THREE.RingGeometry(1.34, 1.55, 28), '#3c5e46', flat.clone().setPosition(0, 0.915, 0)));
    parts.push(part(new THREE.CylinderGeometry(1.55, 1.55, 0.09, 28, 1, true), '#3c5e46', new THREE.Matrix4().makeTranslation(0, 0.87, 0)));
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      parts.push(bar([Math.cos(a) * 1.5, 0, Math.sin(a) * 1.5], [Math.cos(a) * 1.5, 0.86, Math.sin(a) * 1.5], 0.04, STEEL, true));
    }
    for (let i = 0; i < 8; i++) {
      const a = ((i + 0.5) * Math.PI) / 4;
      parts.push(bar([Math.cos(a) * 1.6, 0.85, Math.sin(a) * 1.6], [Math.cos(a) * 1.6, 2.4, Math.sin(a) * 1.6], 0.04, '#343a36', true));
    }
  } else if (kind === 'swing') {
    // A timber swing frame: two A-frames, the beam over them, two seats on ropes.
    for (const x of [-1.25, 1.25]) {
      parts.push(bar([x, 0, -0.85], [x, 2.15, 0], 0.08, TIMBER), bar([x, 0, 0.85], [x, 2.15, 0], 0.08, TIMBER));
      parts.push(bar([x, 0.6, -0.62], [x, 0.6, 0.62], 0.05, TIMBER));
    }
    parts.push(bar([-1.4, 2.2, 0], [1.4, 2.2, 0], 0.1, TIMBER));
    for (const x of [-0.55, 0.55]) {
      for (const dx of [-0.2, 0.2]) parts.push(bar([x + dx, 2.15, 0], [x + dx, 0.45, 0], 0.015, '#bdb29a', true));
      parts.push(box(0.46, 0.03, 0.17, [x, 0.44, 0], '#3a3b3d'));
    }
  } else if (kind === 'greenhouse') {
    // A small greenhouse 2.5 x 1.9 m: an aluminium frame on a low base, glass walls and a pitched glass roof.
    const [w, d, eave, ridge] = [2.5, 1.9, 1.55, 2.25];
    const [x0, x1, z0, z1] = [-w / 2, w / 2, -d / 2, d / 2];
    parts.push(box(w, 0.12, d, [0, 0.06, 0], '#8d8a84'));
    for (const x of [x0, -0.42, 0.42, x1]) for (const z of [z0, z1]) parts.push(bar([x, 0.12, z], [x, eave, z], 0.035, ALU));
    for (const z of [z0, z1]) parts.push(bar([x0, eave, z], [x1, eave, z], 0.04, ALU));
    for (const x of [x0, x1]) parts.push(bar([x, eave, z0], [x, ridge, 0], 0.035, ALU), bar([x, eave, z1], [x, ridge, 0], 0.035, ALU));
    parts.push(bar([x0, ridge, 0], [x1, ridge, 0], 0.045, ALU));
    const pane = (a: V3, b: V3, c: V3, e: V3) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...a, ...c, ...e], 3));
      g.computeVertexNormals();
      return part(g, '#ffffff');
    };
    glass = [
      pane([x0, 0.12, z1], [x1, 0.12, z1], [x1, eave, z1], [x0, eave, z1]),
      pane([x1, 0.12, z0], [x0, 0.12, z0], [x0, eave, z0], [x1, eave, z0]),
      pane([x1, 0.12, z1], [x1, 0.12, z0], [x1, eave, z0], [x1, eave, z1]),
      pane([x0, 0.12, z0], [x0, 0.12, z1], [x0, eave, z1], [x0, eave, z0]),
      pane([x0, eave, z1], [x1, eave, z1], [x1, ridge, 0], [x0, ridge, 0]),
      pane([x1, eave, z0], [x0, eave, z0], [x0, ridge, 0], [x1, ridge, 0]),
      pane([x1, eave, z1], [x1, eave, z0], [x1, ridge, 0], [x1, ridge, 0]),
      pane([x0, eave, z0], [x0, eave, z1], [x0, ridge, 0], [x0, ridge, 0]),
    ];
  } else {
    // A plastic compost bin, dark green, a little narrower at the top, with its lid.
    parts.push(part(new THREE.CylinderGeometry(0.33, 0.4, 0.82, 10), '#2c3a2e', new THREE.Matrix4().makeTranslation(0, 0.41, 0)));
    parts.push(part(new THREE.CylinderGeometry(0.36, 0.36, 0.06, 10), '#26322a', new THREE.Matrix4().makeTranslation(0, 0.85, 0)));
  }
  return [mergeGeometries(parts), glass.length ? mergeGeometries(glass) : null];
}

export class GardenProps {
  readonly group = new THREE.Group();
  private chunks: { mesh: THREE.Object3D; at: THREE.Vector3 }[] = [];

  constructor() {
    this.group.name = 'gardenProps';
  }

  /** Builds the props (once): `groundAt` gives the ground's height at a point. */
  build(props: GardenProp[], groundAt: (x: number, z: number) => number): void {
    if (!props.length) return;
    const shapes = new Map<PropKind, [THREE.BufferGeometry, THREE.BufferGeometry | null]>();
    const cells = new Map<string, GardenProp[]>();
    for (const p of props) {
      const k = `${Math.floor(p.x / CHUNK)}|${Math.floor(p.z / CHUNK)}`;
      const c = cells.get(k);
      if (c) c.push(p);
      else cells.set(k, [p]);
    }
    const solid = snowy(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }));
    const glass = new THREE.MeshStandardMaterial({ color: '#e3ece8', roughness: 0.08, transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide });
    const m = new THREE.Matrix4();
    for (const list of cells.values()) {
      const parts: THREE.BufferGeometry[] = [];
      const panes: THREE.BufferGeometry[] = [];
      const centre = new THREE.Vector3();
      for (const p of list) {
        let s = shapes.get(p.kind);
        if (!s) shapes.set(p.kind, (s = shape(p.kind)));
        m.makeRotationY(p.yaw).setPosition(p.x, groundAt(p.x, p.z), p.z);
        parts.push(s[0].clone().applyMatrix4(m));
        if (s[1]) panes.push(s[1].clone().applyMatrix4(m));
        centre.x += p.x / list.length;
        centre.z += p.z / list.length;
      }
      const mesh = new THREE.Mesh(mergeGeometries(parts), solid);
      mesh.castShadow = mesh.receiveShadow = true;
      const holder = new THREE.Group().add(mesh);
      if (panes.length) {
        const g = new THREE.Mesh(mergeGeometries(panes), glass);
        g.renderOrder = 2;
        holder.add(g);
      }
      centre.y = mesh.geometry.boundingSphere?.center.y ?? 0;
      this.chunks.push({ mesh: holder, at: centre });
      this.group.add(holder);
    }
    for (const s of shapes.values()) for (const g of s) g?.dispose();
  }

  /** Each square drawn within DRAW metres of the camera; none on Low (`low`). */
  update(camera: THREE.Camera, low: boolean): void {
    this.group.visible = !low;
    if (low) return;
    const c = camera.position;
    for (const { mesh, at } of this.chunks) mesh.visible = Math.hypot(at.x - c.x, at.z - c.z) < DRAW + CHUNK * 0.71;
  }
}

export const gardenProps = new GardenProps();
