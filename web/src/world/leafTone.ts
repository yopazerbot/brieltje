import * as THREE from 'three';

/**
 * The street models' greenery (clipped hedges, ivy, box balls, conifers: tools/molenhoek.py) in the green the village's
 * own hedges have. Its colours were lifted by half to read under a dark leaf picture and came out as bright as plastic,
 * beside hedges of a dull olive. A green stronger than a hedge's own comes down to about its strength and most of the way
 * to its hue; a brown beech or a grey-green plant stays as it was. On the CPU, once, as the walls' (world/brickTone.ts).
 */
const hsl = { h: 0, s: 0, l: 0 };
/** Up to here (sRGB saturation; the village's hedges are #7fa06a, 0.22) a green is left alone. */
const TOP = 0.23;
/** The share kept of what lies over it, and of the way its hue is off a hedge's. */
const KEEP = 0.12;
const HUE = 0.269;

/** A leaf's colour (linear, as THREE.Color holds it), calmed; changes `c` and returns it. */
export function toneLeaf(c: THREE.Color): THREE.Color {
  const { h, s, l } = c.getHSL(hsl, THREE.SRGBColorSpace);
  if (h < 0.16 || h > 0.45 || s <= TOP) return c; // no green, or a calm one
  return c.setHSL(HUE + (h - HUE) * 0.3, TOP + (s - TOP) * KEEP, l, THREE.SRGBColorSpace);
}

export function toneLeafGeometry(g: THREE.BufferGeometry): void {
  const col = g.getAttribute('color') as THREE.BufferAttribute | undefined;
  if (!col) return;
  const c = new THREE.Color();
  for (let i = 0; i < col.count; i++) {
    toneLeaf(c.setRGB(col.getX(i), col.getY(i), col.getZ(i)));
    col.setXYZ(i, c.r, c.g, c.b);
  }
  col.needsUpdate = true;
}
