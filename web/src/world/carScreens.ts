import * as THREE from 'three';
import { cabinLight, type Flat, type Inside } from './carInside';

/**
 * The lit screens in a car's cabin (world/carInside.ts), drawn on canvases when what they show changes: the middle one
 * with the map and the way to go, as the minimap has them; the dials behind the wheel of the everyday cars, a needle for
 * the speed and one for how hard it pulls; the little one between the knobs. The Teslas have no dials, so there the
 * speed and the gear stand on the middle screen.
 */

/** How rough a screen's glass is */
const GLOSS = 0.35;

export interface CarNow {
  kmh: number;
  gear: 'P' | 'R' | 'N' | 'D';
  /** 0 to 1: how hard it pulls; below 0 it brakes */
  power: number;
  x: number;
  z: number;
  /** Which way is up on the map (ui/viewHeading.ts) */
  yaw: number;
  /** 0 by day to 1 by night */
  night: number;
}
/** Draws the ground round a place on a screen, with the way to go; false when there is no map yet. */
export type Chart = (g: CanvasRenderingContext2D, w: number, h: number, x: number, z: number, yaw: number, scale: number) => boolean;

const FONT = '"Alegreya Sans", sans-serif';
/** ms between two pictures of the map */
const MAP_MS = 90;
const INK = '#f3f5f8';
const SOFT = '#8f98a6';

/** A lit screen. */
export const screenLook = (map: THREE.Texture): THREE.MeshStandardMaterial => new THREE.MeshStandardMaterial({
  name: 'CarScreen', color: '#000000', roughness: GLOSS, envMapIntensity: 0.12, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.6,
});

class Screen {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  readonly g: CanvasRenderingContext2D;
  readonly w: number;
  readonly h: number;
  private readonly map: THREE.CanvasTexture;

  constructor(flat: Flat, wide: number) {
    const c = document.createElement('canvas');
    this.w = c.width = wide;
    this.h = c.height = Math.round((wide * flat.h) / flat.w);
    this.g = c.getContext('2d')!;
    this.g.fillStyle = '#05070a';
    this.g.fillRect(0, 0, this.w, this.h);
    this.map = new THREE.CanvasTexture(c);
    this.map.colorSpace = THREE.SRGBColorSpace;
    this.map.anisotropy = 4;
    this.mesh = new THREE.Mesh(flat.geometry, screenLook(this.map));
    this.mesh.userData.ignoreRay = true;
    this.mesh.raycast = () => {};
  }

  /** The picture on it changed. */
  done(): void {
    this.map.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.material.dispose();
    this.map.dispose();
  }
}

export class CarScreens {
  readonly group = new THREE.Group();
  private readonly middle: Screen | null;
  private readonly dials: Screen | null;
  private readonly small: Screen | null;
  private last = '';
  private dialled = '';
  private mapAt = -Infinity;
  private power = 0;

  constructor(inside: Inside, private readonly chart: Chart | null) {
    const { Screen: m, Cluster: c, Climate: s } = inside.screens;
    this.middle = m ? new Screen(m, c ? 448 : 640) : null;
    this.dials = c ? new Screen(c, 512) : null;
    this.small = s ? new Screen(s, 176) : null;
    for (const o of this.all) this.group.add(o.mesh);
    if (this.small) {
      const { g, w, h } = this.small;
      write(g, '20.5', w * 0.27, h * 0.7, h * 0.62, INK);
      write(g, '20.5', w * 0.74, h * 0.7, h * 0.62, INK);
      g.fillStyle = SOFT;
      for (let i = 0; i < 4; i++) g.fillRect(w * 0.475 + i * 4, h * (0.62 - i * 0.1), 2.5, h * (0.1 + i * 0.1));
      this.small.done();
    }
  }

  private get all(): Screen[] {
    return [this.middle, this.dials, this.small].filter((s) => s !== null);
  }

  show(now: CarNow, dt: number): void {
    // In the sun a screen is as bright as what is round it, by night a good deal less than that.
    const shine = 0.95 - 0.6 * now.night;
    // Without the sun's shadows (Low) it would shine through the roof onto the glass and wash the picture out.
    const gloss = cabinLight.bare.value > 0 ? 0.9 : GLOSS;
    for (const s of this.all) [s.mesh.material.emissiveIntensity, s.mesh.material.roughness] = [shine, gloss];
    this.power += (now.power - this.power) * (1 - Math.exp(-dt * 6));
    this.showDials(now);
    const t = performance.now();
    const word = this.dials ? '' : `${now.kmh} ${now.gear}`;
    if (t - this.mapAt < MAP_MS && word === this.last) return;
    this.mapAt = t;
    this.last = word;
    this.showMiddle(now);
  }

  private showMiddle(now: CarNow): void {
    const s = this.middle;
    if (!s) return;
    const { g, w, h } = s;
    const left = this.dials ? 0 : Math.round(w * 0.32);
    g.fillStyle = '#0b0e13';
    g.fillRect(0, 0, w, h);
    g.save();
    g.beginPath();
    g.rect(left, 0, w - left, h);
    g.clip();
    g.translate(left, 0);
    const wide = w - left;
    // Further ahead the faster you go.
    const scale = ((this.dials ? 2.9 : 3.4) * 60) / (60 + now.kmh);
    if (this.chart?.(g, wide, h, now.x, now.z, now.yaw, scale)) {
      g.fillStyle = `rgba(6, 9, 16, ${(0.12 + 0.42 * now.night).toFixed(2)})`; // by night its paper is dark
      g.fillRect(0, 0, wide, h);
      // You: an arrow a third up from the foot.
      g.translate(wide / 2, h * 0.68);
      g.beginPath();
      g.moveTo(0, -15);
      g.lineTo(11, 12);
      g.lineTo(0, 5.5);
      g.lineTo(-11, 12);
      g.closePath();
      g.fillStyle = '#4aa3ff';
      g.strokeStyle = '#ffffff';
      g.lineWidth = 2.5;
      g.stroke();
      g.fill();
    }
    g.restore();
    if (!this.dials) {
      write(g, String(now.kmh), left / 2, h * 0.44, h * 0.27, INK, 600);
      write(g, 'km/h', left / 2, h * 0.55, h * 0.075, SOFT);
      gears(g, now.gear, left / 2, h * 0.76, h * 0.085, left * 0.19);
      // How hard it pulls, a bar from the middle.
      const [x0, y0, half] = [left / 2, h * 0.87, left * 0.34];
      g.fillStyle = '#1d232d';
      g.fillRect(x0 - half, y0, half * 2, 5);
      g.fillStyle = this.power < 0 ? '#53c07a' : INK;
      g.fillRect(Math.min(x0, x0 + this.power * half), y0, Math.abs(this.power) * half, 5);
    }
    s.done();
  }

  private showDials(now: CarNow): void {
    const s = this.dials;
    if (!s) return;
    const word = `${now.kmh} ${now.gear} ${Math.round(this.power * 40)}`;
    if (word === this.dialled) return;
    this.dialled = word;
    const { g, w, h } = s;
    g.fillStyle = '#06080b';
    g.fillRect(0, 0, w, h);
    const r = h * 0.44;
    dial(g, w * 0.255, h * 0.53, r, now.kmh / 200, 10, (i) => String(i * 20));
    dial(g, w * 0.745, h * 0.53, r, 0.25 + 0.75 * this.power, 8, (i) => (i === 2 ? '0' : i > 2 && i % 2 === 0 ? `${Math.round(((i - 2) / 6) * 100)}` : ''), 2);
    write(g, String(now.kmh), w / 2, h * 0.5, h * 0.25, INK, 600);
    write(g, 'km/h', w / 2, h * 0.62, h * 0.085, SOFT);
    gears(g, now.gear, w / 2, h * 0.82, h * 0.1, w * 0.042);
    s.done();
  }

  dispose(): void {
    for (const s of this.all) s.dispose();
    this.group.removeFromParent();
  }
}

function write(g: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, colour: string, weight = 500): void {
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  g.fillStyle = colour;
  g.font = `${weight} ${Math.round(size)}px ${FONT}`;
  g.fillText(text, x, y);
}

function gears(g: CanvasRenderingContext2D, now: string, x: number, y: number, size: number, step: number): void {
  ['P', 'R', 'N', 'D'].forEach((k, i) => write(g, k, x + (i - 1.5) * step, y, size, k === now ? INK : '#4a515c', k === now ? 700 : 500));
}

/** A round dial: `n` steps with their words from lower left over the top to lower right, the needle at `v` (0 to 1), red below step `red`. */
function dial(g: CanvasRenderingContext2D, x: number, y: number, r: number, v: number, n: number, word: (i: number) => string, green = 0): void {
  const [from, sweep] = [Math.PI * 0.79, Math.PI * 1.42];
  g.lineWidth = 2;
  g.strokeStyle = '#242b36';
  g.beginPath();
  g.arc(x, y, r, from, from + sweep);
  g.stroke();
  for (let i = 0; i <= n * 2; i++) {
    const a = from + (sweep * i) / (n * 2);
    const whole = i % 2 === 0;
    g.strokeStyle = i < green * 2 ? '#53c07a' : whole ? INK : SOFT;
    g.lineWidth = whole ? 2.4 : 1.2;
    g.beginPath();
    g.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
    g.lineTo(x + Math.cos(a) * r * (whole ? 0.88 : 0.93), y + Math.sin(a) * r * (whole ? 0.88 : 0.93));
    g.stroke();
    if (whole) write(g, word(i / 2), x + Math.cos(a) * r * 0.72, y + Math.sin(a) * r * 0.72 + r * 0.06, r * 0.17, '#c9d0da');
  }
  const a = from + sweep * Math.min(1.02, Math.max(0, v));
  g.strokeStyle = '#ff6a3d';
  g.lineWidth = 3.2;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(x - Math.cos(a) * r * 0.12, y - Math.sin(a) * r * 0.12);
  g.lineTo(x + Math.cos(a) * r * 0.84, y + Math.sin(a) * r * 0.84);
  g.stroke();
  g.lineCap = 'butt';
  g.fillStyle = '#1a2029';
  g.beginPath();
  g.arc(x, y, r * 0.12, 0, Math.PI * 2);
  g.fill();
}
