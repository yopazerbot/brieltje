import * as THREE from 'three';
import { GLASS_HASH } from './glassLook';
import { panesOf } from './modelPanes';
import { spillMaterial } from './windowLight';
import { SPILL_ACROSS, SPILL_LEAST, SPILL_OUT, spillPatch } from './windowSpill';

/**
 * The light on the ground before the lit windows of our hand-made houses, as world/windowLight.ts lays it before the others.
 * Their glass works its room out from the window's own place (world/glassLook.ts), so each patch carries that place and works
 * out the same room: a dark window lays none, a television a blue one. In squares of the map, only those near you drawn.
 * Medium and up, not on a phone (main.ts loads it).
 */

/** m: a square's side, and how near one has to be to be drawn (the light itself has faded out at 66). */
const SQUARE = 48;
const REACH = 68;
/** What of the light lands outside (windowLight's SHARE; these rooms are drawn a little dimmer). */
const SHARE = 0.4;
/** m: a window whose foot is higher than this over the ground before it is one upstairs. */
const DOWNSTAIRS = 1.7;

/** The room as the glass has it (glassLook's ROOM): its cell of the wall, the wall's side, the household. */
const material = () => spillMaterial('model_light', `
      attribute vec4 pane; // the window: its middle along the wall at its foot, its height
      attribute vec3 spill; // the way into the house as its glass is shaded (x, z), the light here
      ${GLASS_HASH}`, `
      vec2 cell = floor(vec2(dot(pane.xz, vec2(spill.y, -spill.x)) / 3.6, (pane.y + pane.w) / 3.0));
      float side = floor(spill.x * 4.0 + 0.5) * 7.0 + floor(spill.y * 4.0 + 0.5) * 13.0;
      vec3 h = vec3(glassHash(cell + side * 1.31), glassHash(cell * 1.7 + side + 4.1), glassHash(cell * 0.7 + side + 2.9));
      vec4 room = eveningRoom(h.y, glassHash(floor(pane.xz / 14.0) + 3.3), 0.4, spillNight, spillPower, spillTime);
      float kind = fract(h.z * 23.7);
      if (room.x > 0.0 && kind > 0.62 && kind < 0.82 && fract(h.x * 41.7) < 0.5) room = vec4(0.12, 0.7, 1.0, room.w);
      // Little gets through drawn curtains and blinds, nothing through a shutter that is down.
      float hangs = glassHash(cell * 2.3 + side + 17.7);
      float open = hangs > 0.38 && hangs < 0.5 ? 0.5 * (1.0 - room.w) : (hangs > 0.3 && hangs < 0.38 ? 0.4 : 1.0) * (1.0 - 0.85 * room.w);
      // Or a blind behind the glass (glassBlind), which hangs down from the window's head.
      if (h.z <= 0.25) open *= 1.0 - 0.8 * min(1.0, (0.9 + 1.4 * fract(h.z * 13.0)) / max(pane.w, 0.1));
      vec3 light = eveningLamp(room.y) * room.x + (room.z > 0.5 ? eveningScreen(h.y, spillTime) * 2.0 : vec3(0.0));
      vSpill = light * spill.z * open * eveningGlow(spillNight) * spillNear(transformed);`);

/** `groundAt`: the height of what lies at (x, z), paving and all. `between` lets a frame through now and then. */
export async function modelWindowLight(models: readonly THREE.Object3D[], groundAt: (x: number, z: number) => number, between: () => Promise<unknown>): Promise<THREE.Mesh[]> {
  const squares = new Map<string, { pos: number[]; pane: number[]; spill: number[]; index: number[] }>();
  const v = new THREE.Vector3();
  let since = performance.now();
  for (const model of models) {
    const glass: THREE.Mesh[] = [];
    model.updateWorldMatrix(true, true);
    model.traverse((o) => void ((o as THREE.Mesh).isMesh && (o as THREE.Mesh).geometry.attributes.aPane && glass.push(o as THREE.Mesh)));
    if (!glass.length) continue;
    const middle = new THREE.Box3().setFromObject(model).getCenter(new THREE.Vector3());
    for (const mesh of glass) {
      const { position, normal, aPane, aPaneWidth } = mesh.geometry.attributes;
      const n = position.count;
      const xyz = new Float32Array(n * 3);
      const at = new Float32Array(n * 4);
      const shade = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        v.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld).toArray(xyz, i * 3);
        v.fromBufferAttribute(aPane, i).applyMatrix4(mesh.matrixWorld).toArray(at, i * 4);
        at[i * 4 + 3] = aPane.getW(i);
        v.fromBufferAttribute(normal, i).transformDirection(mesh.matrixWorld).toArray(shade, i * 3);
      }
      const index = mesh.geometry.index?.array ?? Uint32Array.from({ length: n }, (_, i) => i);
      for (const p of panesOf(xyz, index, at, aPaneWidth.array, middle.x, middle.z, shade)) {
        if (performance.now() - since > 6) {
          await between();
          since = performance.now();
        }
        const foot = groundAt(p.x + p.nx * 0.5, p.z + p.nz * 0.5);
        const sill = p.y - foot;
        if (sill < -0.4 || sill > DOWNSTAIRS) continue;
        const list = spillPatch(p.w, Math.max(0.05, sill), Math.max(0.6, sill + p.h));
        if (list.every(({ light }) => light < SPILL_LEAST)) continue;
        const key = `${Math.floor(p.x / SQUARE)},${Math.floor(p.z / SQUARE)}`;
        let s = squares.get(key);
        if (!s) squares.set(key, (s = { pos: [], pane: [], spill: [], index: [] }));
        const first = s.pos.length / 3;
        // A row lies as high as the highest ground halfway to the rows beside it: a kerb never sticks through.
        const high = SPILL_OUT.map((o, j) => Math.max(...[-1, 0, 1].map((k) => {
          const by = (o + (SPILL_OUT[j + k] ?? o)) / 2;
          return groundAt(p.x + p.nx * by, p.z + p.nz * by);
        })));
        list.forEach(({ side, out, light }, i) => {
          s.pos.push(p.x - p.nz * side + p.nx * out, high[Math.floor(i / SPILL_ACROSS)] + 0.03, p.z + p.nx * side + p.nz * out);
          s.pane.push(p.x, p.y, p.z, p.h);
          s.spill.push(-p.sx, -p.sz, light * SHARE);
        });
        for (let j = 0; j + 1 < SPILL_OUT.length; j++) {
          for (let i = 0; i + 1 < SPILL_ACROSS; i++) {
            const a = first + j * SPILL_ACROSS + i;
            s.index.push(a, a + 1, a + SPILL_ACROSS, a + 1, a + SPILL_ACROSS + 1, a + SPILL_ACROSS);
          }
        }
      }
    }
  }
  if (!squares.size) return [];
  const mat = material();
  return [...squares.values()].map((s) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(s.pos), 3));
    g.setAttribute('pane', new THREE.BufferAttribute(new Float32Array(s.pane), 4));
    g.setAttribute('spill', new THREE.BufferAttribute(new Float32Array(s.spill), 3));
    g.setIndex(s.index);
    const m = new THREE.Mesh(g, mat);
    m.name = 'model_light';
    m.renderOrder = 2;
    m.raycast = () => {};
    m.userData.reach = REACH;
    return m;
  });
}
