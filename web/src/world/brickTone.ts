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

/**
 * Fired red clay is no pastel: over this lightness (sRGB) a red comes down by DEEP of what lies over it. Calmed alone, the
 * light reds came out salmon pink in the sun.
 */
const LIGHT = 0.46;
const DEEP = 0.45;

/** A brick wall's colour (linear, as THREE.Color holds it) as it reads on the street; changes `c` and returns it. */
export function toneBrick(c: THREE.Color): THREE.Color {
  c.getHSL(hsl, THREE.SRGBColorSpace);
  const { h, s, l } = hsl;
  if (h > 0.17 && h < 0.94) return c; // no brick's hue
  const buff = h > 0.5 ? 0 : THREE.MathUtils.smoothstep(h, 0.055, 0.095);
  const top = RED + (BUFF - RED) * buff;
  const deep = DEEP * (1 - buff) * THREE.MathUtils.smoothstep(s, 0.17, 0.27) * Math.max(0, l - LIGHT);
  if (s <= top) return deep ? c.setHSL(h, s, l - deep, THREE.SRGBColorSpace) : c;
  const over = s - top;
  // Orange moves a little towards brown-red; a strong colour without its strength reads lighter, so a shade darker.
  const hue = h > 0.5 ? h : h * (1 - 0.12 * (1 - buff) * Math.min(1, over * 4));
  return c.setHSL(hue, top + over * KEEP, l * (1 - 0.22 * Math.min(0.5, over)) - deep, THREE.SRGBColorSpace);
}

/**
 * The same for a model's walls coloured per corner; `scale`: what its material multiplies the stored colours by;
 * `mean`: its brick picture's mean colour (linear), where that isn't a grey: the wall is toned as it is seen, picture and
 * all (the town's picture is a red brick itself, so its reds and yellows passed for calm ones); `calm`: the share of the
 * strength left after that, a red going as much lighter and browner (the square's walls, dark red in the shade they stand in).
 */
export function toneBrickGeometry(g: THREE.BufferGeometry, scale = 1, mean: readonly [number, number, number] = [1, 1, 1], calm = 1): void {
  const col = g.getAttribute('color') as THREE.BufferAttribute | undefined;
  if (!col) return;
  const c = new THREE.Color();
  for (let i = 0; i < col.count; i++) {
    toneBrick(c.setRGB(col.getX(i) * scale * mean[0], col.getY(i) * scale * mean[1], col.getZ(i) * scale * mean[2]));
    if (calm < 1) {
      const { h, s, l } = c.getHSL(hsl, THREE.SRGBColorSpace);
      const red = h < 0.17 || h > 0.94 ? Math.min(1, s / 0.15) * (1 - calm) : 0;
      if (red) c.setHSL(h < 0.05 ? h + (0.05 - h) * 1.5 * red : h, s * (1 - red), Math.min(1, l * (1 + (h < 0.07 ? 0.45 : 0) * red)), THREE.SRGBColorSpace);
    }
    c.multiplyScalar(1 / scale);
    col.setXYZ(i, c.r / mean[0], c.g / mean[1], c.b / mean[2]);
  }
  col.needsUpdate = true;
}
