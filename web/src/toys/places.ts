import type { PublicProp } from '../world/gardenProps';

/**
 * Trampolines and swings in public places, besides the ones the gardens have (world/backGardens.ts): there on Low too, gone
 * while Zombies or Steal the flag is played. Made up, as the gardens' are: no photo or map shows them there.
 */
export const TOY_PLACES: PublicProp[] = [
  // The school's yard, along the low building, beside the painted track: a swing on rubber tiles.
  { kind: 'swing', x: 463.8, z: -820.5, yaw: -0.143, open: true, tiles: true },
  // The Sparrenhof's play corner, in the wood's edge between its forecourt and its terrace.
  { kind: 'trampoline', x: 645.6, z: 967.9, yaw: 0.4, open: true },
  { kind: 'swing', x: 640.4, z: 967.1, yaw: -0.093, open: true },
];
