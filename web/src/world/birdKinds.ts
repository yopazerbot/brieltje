import type { Form, Part } from './birdShape';

/**
 * The birds of the village in winter dress, by their real sizes (cm) and colours: those of the gardens (world/birds.ts) and
 * those over the fields (world/fieldBirds.ts). `paint` says what colour each part has (world/birdShape.ts Part): on the body
 * `a` runs from the rump (0) to the bill (1), the neck about 0.7, the head from 0.75, and `b` from the back (1) to the belly (-1); on a wing
 * `a` runs out to the tip and `b` from its front edge (low on the flank when closed) to its back one.
 */

const one = (bill: string, eye: string, leg: string) => (part: Part): string | null => (part === 'bill' ? bill : part === 'eye' ? eye : part === 'leg' ? leg : null);
/** Speckled without a pattern: the same spot always the same. */
const speck = (a: number, b: number): number => {
  const s = Math.sin(a * 91.7 + b * 47.3) * 4375.85;
  return s - Math.floor(s);
};

export const BIRD_FORMS = {
  sparrow: {
    size: 0.87, plump: 1.15, head: 1.08, bill: [1.15, 0.85], tail: [5.2, 2.3, 0.5], wing: { long: 10.2, deep: 5.2, wrist: 3.6, point: 0.35, fingers: 0 }, leg: 1.5, upright: 0.6,
    paint: (part, a, b) => one('#3a342e', '#0b0a09', '#9a7b66')(part)
      ?? (part === 'tail' ? '#54412f'
        : part === 'wing' ? (b < 0.2 && a < 0.5 ? '#6f4529' : b < 0.4 && a < 0.5 ? '#c2b49d' : b > 0.8 ? '#76604a' : '#59442f')
        : a > 0.74 ? (b > 0.8 ? '#6b6763' : b > 0.3 ? '#653c25' : b > -0.4 ? '#aea697' : '#29231f')
        : a > 0.5 && b < -0.8 ? '#39312b'
        : b > 0.3 ? (speck(a, 0) > 0.5 ? '#7b5638' : '#5c4029') : b > -0.3 ? '#988b79' : '#b3a898'),
  },
  robin: {
    size: 0.76, plump: 1.34, head: 1.2, bill: [1.15, 0.42], tail: [5.1, 2, 0.3], wing: { long: 9.2, deep: 5.2, wrist: 3.2, point: 0.2, fingers: 0 }, leg: 2.3, upright: 0.78,
    paint: (part, a, b) => one('#2b2622', '#0b0a09', '#6b4f3f')(part)
      ?? (part === 'tail' ? '#62513d'
        : part === 'wing' ? (b < 0.4 ? '#6f5d46' : '#574938')
        : a > 0.86 ? (b > 0.8 ? '#74644c' : '#bd541e') : a > 0.52 ? (b > 0.3 ? '#74644c' : b > -0.3 ? (a > 0.72 ? '#8d9392' : '#b9612e') : '#bf561f')
        : b > 0.3 ? '#75664f' : b > -0.3 ? '#a08d6b' : '#d8d1c5'),
  },
  blackbird: {
    size: 1.24, plump: 1.14, head: 1, bill: [2.3, 0.68], tail: [10.5, 4.4, -0.6], wing: { long: 16.5, deep: 8, wrist: 6, point: 0.35, fingers: 0 }, leg: 3, upright: 0.42,
    paint: (part, a, b) => one('#e0951a', '#0b0a09', '#2e2620')(part) ?? (part === 'wing' && b > 0.5 ? '#1d1b19' : part === 'body' && a < 0.5 && b < -0.5 ? '#1c1a19' : '#151413'),
  },
  pigeon: {
    size: 2.75, plump: 1, head: 0.58, bill: [1.9, 0.75], tail: [15, 8.5, -0.6], wing: { long: 34, deep: 13.5, wrist: 12.5, point: 0.6, fingers: 0 }, leg: 2.4, upright: 0.3,
    paint: (part, a, b) => one('#cf8f45', '#1a1613', '#b0566a')(part)
      ?? (part === 'tail' ? (a > 0.7 ? '#26282b' : '#6f757e')
        : part === 'wing' ? (b < 0.4 && a > 0.3 && a < 0.72 ? '#dcdcd7' : a > 0.6 || b > 0.8 ? '#3d4046' : '#7c8189')
        : a > 0.75 ? '#6d7989' : a > 0.66 ? (b > 0.4 ? '#5f7f78' : b > -0.4 ? '#d3d5d1' : '#97838d')
        : a > 0.45 && b < 0.3 ? '#9c8790' : b > 0.3 ? '#747b86' : b > -0.3 ? '#8b8f98' : '#aeaaad'),
  },
  starling: {
    size: 1.31, plump: 0.98, head: 0.95, bill: [2.6, 0.55], tail: [5.8, 3.2, 0.3], wing: { long: 18, deep: 7.4, wrist: 6.4, point: 0.9, fingers: 0 }, leg: 2.5, upright: 0.62,
    paint: (part, a, b) => one('#3f382e', '#0b0a09', '#96533b')(part)
      ?? (part === 'tail' ? '#2b2621' : part === 'wing' ? (b > 0.8 || b < 0.1 ? '#5b4c3a' : '#29251f')
        : speck(a, b) > 0.62 ? (b > 0 ? '#51493a' : '#66645b') : a > 0.6 ? '#241d2c' : '#1a2523'),
  },
  magpie: {
    size: 2, plump: 0.96, head: 0.86, bill: [3.1, 1.2], tail: [24, 7, -11], wing: { long: 26, deep: 13.5, wrist: 10, point: 0.1, fingers: 4 }, leg: 4.4, upright: 0.32,
    paint: (part, a, b) => one('#141414', '#0b0a09', '#161616')(part)
      ?? (part === 'tail' ? (a > 0.8 ? '#231c33' : '#123230') : part === 'wing' ? (a < 0.42 && b > 0.4 ? '#e5e4df' : a > 0.45 && b > 0.5 ? '#163458' : '#11161f')
        : a > 0.1 && a < 0.56 && b < 0.3 ? '#e8e7e2' : '#0f1013'),
  },
  crow: {
    size: 2.65, plump: 0.96, head: 0.9, bill: [5.2, 1.9], tail: [18, 10, -1.8], wing: { long: 43, deep: 18, wrist: 16, point: 0.15, fingers: 5 }, leg: 4.4, upright: 0.26,
    paint: (part, _, b) => one('#17181a', '#08080a', '#17181a')(part) ?? (part === 'wing' ? (b > 0.5 ? '#17181c' : '#101115') : part === 'body' && b < -0.5 ? '#17171a' : '#111216'),
  },
  gull: {
    size: 2.5, plump: 0.86, head: 0.74, bill: [3.2, 0.8], tail: [11.5, 8, 0.3], wing: { long: 47, deep: 10.5, wrist: 18, point: 1, fingers: 0 }, leg: 3.6, upright: 0.08,
    paint: (part, a, b) => one('#7f2a20', '#0b0a09', '#8a2f26')(part)
      ?? (part === 'tail' ? '#e9e8e4' : part === 'wing' ? (a > 0.93 || (a > 0.6 && b > 0.9) ? '#1d1d1f' : a > 0.4 && b < 0.4 ? '#eae9e5' : '#a5acb2')
        : a > 0.76 && a < 0.86 && b > -0.4 && b < 0.3 ? '#57524f' : a < 0.62 && b > 0.8 ? '#a5acb2' : '#e9e8e4'),
  },
} satisfies Record<string, Form>;
export type BirdForm = keyof typeof BIRD_FORMS;

/** Mallards on the water, the drake and the duck: one shape, two coats. */
const mallard: Omit<Form, 'paint'> = {
  size: 4.7, plump: 0.92, head: 0.42, neck: [10.5, 2.2], bill: [5, 1.5, 2.1], tail: [9, 7, -2.5], wing: { long: 36, deep: 12, wrist: 14, point: 0.8, fingers: 0 }, leg: 0, upright: 0,
};
export const DRAKE: Form = {
  ...mallard,
  paint: (part, a, b) => one('#a39332', '#0b0a09', '#b5622f')(part)
    ?? (part === 'tail' ? '#c9c5ba' : part === 'wing' ? (a > 0.55 ? '#4d463d' : a > 0.4 && b < 0.4 ? '#2c3f63' : '#7d766a')
      : a > 0.75 ? (b > -0.4 ? '#123d25' : '#0e2f20') : a > 0.7 ? '#d5d4cb' : a > 0.5 ? '#46281a' : a < 0.16 ? '#161615' : b > 0.3 ? '#6b655a' : '#9d9c95'),
};
export const HEN: Form = {
  ...mallard,
  paint: (part, a, b) => one('#8f5a30', '#0b0a09', '#b5622f')(part)
    ?? (part === 'tail' ? '#a8977d' : part === 'wing' ? (a > 0.55 ? '#5a4a38' : a > 0.4 && b < 0.4 ? '#33466a' : speck(a, b) > 0.5 ? '#7d6246' : '#5d4631')
      : a > 0.75 ? (b > 0.8 ? '#4b3a29' : b > -0.4 && b < 0.3 ? '#7f6547' : '#a08a69') : speck(a, b) > 0.55 ? '#8d6f4c' : '#614932'),
};
