import * as THREE from 'three';

/**
 * Brick walls in the colours they have on the street (Yoshi, 15 Dec 2026: the village "as realistic, photorealistic as
 * possible, not like a cartoon"). Our own models' walls carried reds, oranges and buffs far more saturated than any
 * fired clay, and the game's sun makes them stronger still. Only what lies over a real brick's saturation is taken
 * back, so a wall that was right stays as it was, and a red house stays redder than its neighbour. White, grey and
 * black brick are left alone.
 *
 * On the CPU, once, on colours the walls already carry: no shader, the same on every preset and on phones.
 */

const hsl = { h: 0, s: 0, l: 0 };
/** Up to here (sRGB saturation) a colour is left alone: reds, and the buffs and yellows. */
const RED = 0.24;
const BUFF = 0.26;
/** The share kept of what lies over it. */
const KEEP = 0.3;

/** A brick wall's colour (linear, as THREE.Color holds it) as it reads on the street; changes `c` and returns it. */
export function toneBrick(c: THREE.Color): THREE.Color {
  c.getHSL(hsl, THREE.SRGBColorSpace);
  const { h, s, l } = hsl;
  if (h > 0.17 && h < 0.94) return c; // no brick's hue
  const buff = h > 0.5 ? 0 : THREE.MathUtils.smoothstep(h, 0.055, 0.095);
  const top = RED + (BUFF - RED) * buff;
  if (s <= top) return c;
  const over = s - top;
  // Orange moves a little towards brown-red; a strong colour without its strength reads lighter, so a shade darker.
  const hue = h > 0.5 ? h : h * (1 - 0.12 * (1 - buff) * Math.min(1, over * 4));
  return c.setHSL(hue, top + over * KEEP, l * (1 - 0.22 * Math.min(0.5, over)), THREE.SRGBColorSpace);
}

/** The same for a model's walls coloured per corner; `scale`: what its material multiplies the stored colours by. */
export function toneBrickGeometry(g: THREE.BufferGeometry, scale = 1): void {
  const col = g.getAttribute('color') as THREE.BufferAttribute | undefined;
  if (!col) return;
  const c = new THREE.Color();
  for (let i = 0; i < col.count; i++) {
    toneBrick(c.setRGB(col.getX(i) * scale, col.getY(i) * scale, col.getZ(i) * scale)).multiplyScalar(1 / scale);
    col.setXYZ(i, c.r, c.g, c.b);
  }
  col.needsUpdate = true;
}
