import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { homeAt } from '../../shared/homes.mjs';

/**
 * Curtains behind the windows of a home that is locked for this player (world/homeLocks.ts). Its
 * inside is private and isn't on this page, so through the glass there was an empty white box.
 * Now each of its panes has a drawn curtain just behind it, on the home's side: pale linen in
 * soft folds, net curtains, a roller blind pulled down or a heavy curtain, each window its own
 * (coveringOf). It shows nothing of the home, and reads as a house whose curtains are closed.
 *
 * They are taken down when the home opens: then the real inside is there to see. One material,
 * one picture drawn in code, a flat piece per pane. The pieces behind a home's still panes are
 * one mesh (one draw for a whole home, where each pane's own made 56 at the main house); only the
 * glass in a door that swings has a curtain of its own, hung on it. A broken pane loses its piece.
 *
 * In the evening a lamp burns behind about half of the windows: the light comes through the cloth, warm, in its folds
 * (`curtainNight`, a strength per pane in `glow`). No light of its own falls out of them.
 */
/** How dark it is, 0 (day) to 1: main.ts sets it each frame. */
export const curtainNight = { value: 0 };

let cloth: THREE.MeshStandardMaterial | null = null;
/** The coverings, one band of the picture each (from the bottom): linen, nets, a roller blind, a heavy curtain, a Roman blind. */
const KINDS = 5;
/** Where a Roman blind's tucks hang (its share of the window's height), and its pale hem's foot and top. */
const TUCKS = [0.61, 0.757, 0.9];
const HEM = [0.43, 0.475];
/**
 * The coverings drawn once, in bands one above the other: linen in folds (light and shade in upright bands of
 * uneven width), net curtains (fine gathers, the dark room just showing between them), a roller blind pulled nearly all
 * the way down (smooth, its bar near the foot, a dim strip under it), a heavy curtain in deep folds and a Roman blind let
 * down to the middle (flat, in tucks, a pale hem, the dim room under it); a fine weave over all and a darker hem.
 * The picture is grey: each pane's colour comes per corner. A band is 256 by 64.
 */
function clothMaterial(): THREE.MeshStandardMaterial {
  if (cloth) return cloth;
  const W = 256;
  const B = 64;
  const H = B * KINDS;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  const img = g.createImageData(W, H);
  let seed = 0x2f6e2b1;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) | 0;
    return (seed >>> 0) / 4294967296;
  };
  // Folds: a few waves of different widths added up, so no two folds are alike; it repeats across the picture.
  const waves = [[5, 0.5], [9, 0.3], [14, 0.2]].map(([n, a]) => ({ n, a, p: rnd() * Math.PI * 2 }));
  const folds = (x: number, deep: number) => {
    let v = 0;
    for (const w of waves) v += w.a * Math.sin((x / W) * Math.PI * 2 * w.n + w.p);
    return 0.78 + deep * v;
  };
  for (let y = 0; y < H; y++) {
    const kind = KINDS - 1 - Math.floor(y / B); // band 0 at the bottom (texture coordinates count up)
    const t = 1 - ((y % B) + 0.5) / B; // 0 at the band's foot, 1 at its top
    for (let x = 0; x < W; x++) {
      let light: number;
      if (kind === 0) light = folds(x, 0.2); // linen: 0.58 in a fold's shade to 0.98 on its ridge
      else if (kind === 1) light = 0.45 + 0.5 * (0.5 + 0.5 * Math.cos((x / W) * Math.PI * 2 * 44)) * (0.9 + 0.1 * Math.sin((x / W) * Math.PI * 2 * 7)); // nets
      else if (kind === 2) light = t < 0.1 ? 0.22 : t < 0.15 ? 0.5 : 0.9 + 0.04 * Math.sin(t * 9) - 0.05 * t; // roller blind, its bar, the dim room under it
      else if (kind === 3) light = folds(x, 0.34) * 0.92; // heavy curtain, deeper folds
      else if (t < HEM[0]) light = 0.13 + 0.09 * (1 - t / HEM[0]); // the room under the blind, its floor a little lighter
      else if (t < HEM[1]) light = 0.88;
      else {
        // Each tuck hangs over the cloth under it, a soft shade below; its bright fold is finer than this picture (in the shader).
        const under = Math.min(...[...TUCKS, 1].map((k) => (k > t ? k - t : 9)));
        light = 0.55 - 0.2 * Math.exp(-under * 30) + 0.025 * Math.sin((x / W) * Math.PI * 2 * 3);
      }
      light *= 1 - 0.05 * (y % 2); // the weave
      if (kind < 4 && kind !== 2 && t < 0.06) light *= 1 - 0.28 * (1 - t / 0.06); // the hem
      const v = Math.max(0, Math.min(255, 245 * light));
      img.data.set([v, v, v, 255], (y * W + x) * 4);
    }
  }
  g.putImageData(img, 0, 0);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  cloth = new THREE.MeshStandardMaterial({ map, roughness: 0.95, metalness: 0, side: THREE.DoubleSide, vertexColors: true });
  cloth.name = 'Curtain';
  cloth.onBeforeCompile = (s) => {
    s.uniforms.curtainNight = curtainNight;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float glow;\nvarying float vGlow;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = glow;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vGlow;\nuniform float curtainNight;').replace(
      '#include <map_fragment>',
      // The Roman blind's folds, a centimetre and a half each: a thin line stays thin close by and fades where a pixel is wider.
      `#include <map_fragment>
      {
        float roman = vMapUv.y * ${KINDS}.0 - 4.0, px = max( fwidth( vMapUv.y ) * ${KINDS}.0, 1e-5 ), fold = 0.0;
        ${TUCKS.map((k) => `fold += clamp( ( 0.006 - abs( roman - ${k.toFixed(3)} ) ) / px + 0.5, 0.0, 1.0 );`).join('\n        ')}
        diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.68, 0.68, 0.64 ), fold * min( 1.0, 0.012 / px ) );
      }`,
    ).replace(
      '#include <emissivemap_fragment>',
      // Brightest at the lamps' height, less towards the floor and the ceiling.
      `#include <emissivemap_fragment>
      if ( curtainNight * vGlow > 0.0 ) {
        float up = fract( vMapUv.y * ${KINDS}.0 ) - 0.62;
        totalEmissiveRadiance += diffuseColor.rgb * vec3( 1.0, 0.5, 0.17 ) * ( curtainNight * vGlow * ( 0.4 + 0.62 * exp( - up * up * 8.0 ) ) );
      }`,
    );
  };
  cloth.customProgramCacheKey = () => 'curtain';
  return cloth;
}

/** Each covering's colours (sRGB): linen and nets pale; blinds pale to grey; heavy curtains muted colours. */
const COLOURS: string[][] = [
  ['#ece6d8', '#e6ddcc', '#d9d4ca', '#efe9de'],
  ['#f4f2ee', '#ece9e2', '#f0ebe0'],
  ['#e8e2d4', '#d6d0c4', '#b9b5ad', '#8a8780', '#c9b99a'],
  ['#7a3a36', '#3e4a5e', '#5a6450', '#8a7a62', '#6e6a66', '#a08a6a'],
]; // a Roman blind only where a home asks for it (HOME_LOOKS)

/** A number from 0 to 1 that depends only on the numbers given. */
function hash(...v: number[]): number {
  let h = 2166136261;
  for (const x of v) h = Math.imul(h ^ Math.round(x * 100), 16777619) ^ (h >>> 13);
  return ((h >>> 0) % 100003) / 100003;
}

/**
 * A curtain's kind and colour, from the pane's place (to a metre and a half, so the panes of one window mostly agree):
 * about a third linen, three in ten nets, one in eight a roller blind nearly down, the rest a heavy curtain.
 */
function coveringOf(x: number, y: number, z: number): { band: number; colour: THREE.Color } {
  const own = hash(Math.round(x / 1.5), Math.round(y / 1.5), Math.round(z / 1.5));
  const r = hash(own, 3);
  const band = r < 0.35 ? 0 : r < 0.65 ? 1 : r < 0.77 ? 2 : 3;
  const list = COLOURS[band];
  return { band, colour: new THREE.Color(list[Math.floor(hash(own, 5) * list.length) % list.length]) };
}

/**
 * Homes with one calm covering behind all their glass, and the windows no lamp burns behind (their middle, x and z, and from
 * which height up). The friends' houses: the light their lit windows throw outside is worked out with these
 * (tools/friends_house.py LIT_UP, tools/molenhoek_home.py DARK).
 */
const HOME_LOOKS: Record<string, { band: number; colour: string; dark: { at: [number, number][]; from: number } }> = {
  friends_house: { band: 0, colour: '#ebe4d6', dark: { at: [[-422.7, -384.9], [-429.3, -382.4], [-439.6, -386.1], [-424.2, -389.7]], from: 8.5 } },
  molenhoek_home: { band: 4, colour: '#c6c9c1', dark: { at: [[1280.4, -416.3], [1272.2, -408.3], [1269.7, -408.6]], from: 11 } }, // the right dormer and the garage
};

/** How strongly the lamps behind a pane's curtain shine through it in the evening: 0 behind about half of them. */
function glowOf(home: string, x: number, y: number, z: number): number {
  const look = HOME_LOOKS[home];
  if (look) return y > look.dark.from && look.dark.at.some(([a, b]) => Math.hypot(a - x, b - z) < 1.4) ? 0 : 1.15;
  const own = hash(Math.round(x / 1.5), Math.round(y / 1.5), Math.round(z / 1.5), 7);
  return own < 0.45 ? 0 : 0.35 + 1.15 * hash(own, 9) ** 1.5; // one small lamp or a bright room, as in the other houses (world/evening.ts)
}

function ownless(mesh: THREE.Mesh): THREE.Mesh {
  mesh.userData.ignoreRay = true;
  mesh.raycast = () => {};
  mesh.castShadow = false;
  mesh.name = 'curtain';
  return mesh;
}

export class Curtains {
  /** A swinging pane's own curtain, hung on it */
  private hung = new Map<number, THREE.Mesh>();
  /** Per home: the one mesh for its still panes, and which panes it was made for */
  private still = new Map<string, { mesh: THREE.Mesh; key: string }>();
  /** Panes with no side in their home (a garden's glass): no curtain, and not tried again */
  private none = new Set<number>();

  /**
   * `panes`: every breakable pane by its number; `homeOfPane`: the locked home a pane belongs to, or null;
   * `isOpen`: whether that home is open to this player; `swings`: the pane is glass in a door's leaf (it moves);
   * `scene`: where the still panes' curtains go.
   */
  constructor(
    private panes: Map<number, THREE.Mesh>,
    private homeOfPane: (i: number) => string | null,
    private isOpen: (home: string) => boolean,
    private swings: (i: number) => boolean,
    private scene: THREE.Object3D,
  ) {}

  /** Hang a curtain behind each pane of a locked home, take down those of an open one. Call again when panes come or a lock changes. */
  sync(): void {
    const wanted = new Map<string, number[]>();
    for (const [i, pane] of this.panes) {
      const home = this.homeOfPane(i);
      const want = !!home && !this.isOpen(home) && !this.none.has(i);
      if (this.swings(i)) {
        const have = this.hung.get(i);
        if (have && (!want || have.parent !== pane)) {
          have.removeFromParent();
          have.geometry.dispose();
          this.hung.delete(i);
        }
        if (want && !this.hung.has(i)) {
          const piece = this.piece(pane, home!);
          if (!piece) this.none.add(i);
          else {
            const mesh = ownless(new THREE.Mesh(piece.geometry.applyMatrix4(piece.place), clothMaterial()));
            pane.add(mesh);
            this.hung.set(i, mesh);
          }
        }
      } else if (want && pane.visible) {
        const list = wanted.get(home!) ?? [];
        list.push(i);
        wanted.set(home!, list);
      }
    }
    // The still panes: one mesh per home, made again only when its panes changed (one broken, more come, the lock).
    for (const [home, have] of this.still) {
      if (wanted.get(home)?.join() === have.key) continue;
      have.mesh.removeFromParent();
      have.mesh.geometry.dispose();
      this.still.delete(home);
    }
    for (const [home, list] of wanted) {
      if (this.still.has(home)) continue;
      const parts: THREE.BufferGeometry[] = [];
      for (const i of list) {
        const pane = this.panes.get(i)!;
        const piece = this.piece(pane, home);
        if (!piece) this.none.add(i);
        else parts.push(piece.geometry.applyMatrix4(piece.place).applyMatrix4(pane.matrixWorld));
      }
      if (!parts.length) continue;
      const mesh = ownless(new THREE.Mesh(mergeGeometries(parts), clothMaterial()));
      for (const p of parts) p.dispose();
      this.scene.add(mesh);
      this.still.set(home, { mesh, key: list.join() });
    }
  }

  /** A pane's curtain: a flat piece its size, and where it hangs in the pane's own space (just behind it, on the home's side). Null with no such side. */
  private piece(pane: THREE.Mesh, home: string): { geometry: THREE.BufferGeometry; place: THREE.Matrix4 } | null {
    const geo = pane.geometry;
    if (!geo.boundingBox) geo.computeBoundingBox();
    const box = geo.boundingBox!;
    const size = box.getSize(new THREE.Vector3());
    const mid = box.getCenter(new THREE.Vector3());
    // The pane's thin way is through the glass: the curtain hangs across the other two, on the home's side.
    const thin = size.x <= size.y && size.x <= size.z ? 'x' : size.z <= size.y ? 'z' : 'y';
    if (thin === 'y') return null; // a roof light: no curtain
    pane.updateWorldMatrix(true, false);
    const inside = (side: number) => {
      const p = mid.clone();
      p[thin] += side * (size[thin] / 2 + 0.3 / pane.scale[thin]);
      pane.localToWorld(p);
      return homeAt(p.x, p.z, p.y) === home;
    };
    const side = inside(1) ? 1 : inside(-1) ? -1 : 0;
    if (!side) return null; // no side of it is in the home
    const wide = thin === 'x' ? 'z' : 'x';
    const width = size[wide] * pane.scale[wide]; // m, in the world
    const geometry = new THREE.PlaneGeometry(size[wide], size.y);
    // Which covering, from where the pane is (world/curtains.ts coveringOf), in its band of the picture (kept off the
    // band's edges); a fold about every 12 cm, whatever the window's width.
    const world = pane.localToWorld(mid.clone());
    const look = HOME_LOOKS[home];
    const { band, colour } = look ? { band: look.band, colour: new THREE.Color(look.colour) } : coveringOf(world.x, world.y, world.z);
    const uv = geometry.attributes.uv;
    for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * Math.max(1, Math.round(width / 1.6)), (band + 0.04 + 0.92 * uv.getY(k)) / KINDS);
    const colours = new Float32Array(uv.count * 3);
    for (let k = 0; k < uv.count; k++) colours.set([colour.r, colour.g, colour.b], k * 3);
    geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
    geometry.setAttribute('glow', new THREE.BufferAttribute(new Float32Array(uv.count).fill(glowOf(home, world.x, world.y, world.z)), 1));
    const at = mid.clone();
    at[thin] += side * (size[thin] / 2 + 0.06 / pane.scale[thin]);
    const place = new THREE.Matrix4().makeRotationY(thin === 'x' ? Math.PI / 2 : 0).setPosition(at);
    return { geometry, place };
  }
}
