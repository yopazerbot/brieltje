import * as THREE from 'three';

/** Which of the village's chimneys smoke, and where their tops are: the rules of world/villageSmoke.ts (stoves.test.mjs). */

/** The most that smoke at once, the nearest */
export const STOVES = 24;
/** m: further off none (they are faint long before) */
export const REACH = 230;
/** The most of the houses with a chimney that burn wood */
const SHARE = 0.36;

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** 0 to 1, how many of the stoves burn. `bare`: how bare the trees are (world/season.ts), 0 in summer and 1 all winter. */
export function stovesLit(bare: number, snow: number, night: number, overcast: number): number {
  return Math.max(smooth(0.3, 0.9, bare), snow) * Math.min(1, 0.4 + 0.6 * night + 0.15 * overcast);
}

/** 0 to 1, a chimney's own number: it smokes while that is under SHARE times stovesLit(). */
export function stoveOf(x: number, z: number): number {
  const s = Math.sin(Math.round(x * 2) * 12.9898 + Math.round(z * 2) * 78.233) * 43758.5453;
  return s - Math.floor(s);
}

/** The nearest burning ones round (x, z), as places in `tops` / 3; and how far the first one left out is. */
export function burning(tops: readonly number[], x: number, z: number, lit: number): { at: number[]; far: number } {
  const near: [number, number][] = [];
  for (let i = 0; i < tops.length; i += 3) {
    const d = Math.hypot(tops[i] - x, tops[i + 2] - z);
    if (d < REACH && stoveOf(tops[i], tops[i + 2]) < SHARE * lit) near.push([d, i / 3]);
  }
  near.sort((a, b) => a[0] - b[0]);
  return { at: near.slice(0, STOVES).map((q) => q[1]), far: near.length > STOVES ? near[STOVES][0] : REACH };
}

/** The hand-made houses' chimneys (names in vh_): the highest thing that stands over the roof, if anything does. */
export function modelChimneys(models: readonly THREE.Object3D[], tops: number[]): void {
  const v = new THREE.Vector3();
  for (const m of models) {
    if (!String(m.userData.landmark).startsWith('vh_')) continue;
    m.updateWorldMatrix(true, true);
    let roof = -Infinity;
    let top = -Infinity;
    const stood: THREE.Mesh[] = [];
    m.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh || /_small|glass|hedge|leaves|beech|ivy/.test(o.name)) return;
      const p = mesh.geometry.attributes.position;
      let y = -Infinity;
      for (let i = 0; i < p.count; i++) y = Math.max(y, v.fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld).y);
      if (/roof|slate|pan|trim/.test(o.name)) roof = Math.max(roof, y);
      else {
        stood.push(mesh);
        top = Math.max(top, y);
      }
    });
    if (!(top > roof + 0.3) || !Number.isFinite(roof)) continue;
    let [x, z, n] = [0, 0, 0];
    for (const mesh of stood) {
      const p = mesh.geometry.attributes.position;
      for (let i = 0; i < p.count; i++) {
        if (v.fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld).y < top - 0.05) continue;
        if (n && Math.hypot(v.x - x / n, v.z - z / n) > 1.5) continue; // of the first, where two are as high
        [x, z, n] = [x + v.x, z + v.z, n + 1];
      }
    }
    tops.push(x / n, top, z / n);
  }
}
