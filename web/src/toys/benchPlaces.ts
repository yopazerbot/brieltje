import more from '../data/seats.json';
import type { Bench } from './perch';

/**
 * The benches outside whose back, or whole seat, isn't among the blocks you walk against (toys/perch.ts finds the others by
 * themselves): where the hips come at its middle (7 cm nearer to a back), the way you look from it, half the length you sit along, the seat's height. From the tools
 * that made them; one that is moved there is moved here.
 */
export const BENCHES: readonly Bench[] = [
  // The church square: the wooden one by the planters; the two of stone, seen to the square (tools/town/houses.json).
  [547.03, -755.89, -1.4, 0.65, 0.46],
  [518.71, -758.36, -0.618, 0.65, 0.46],
  [516.88, -759.67, -0.618, 0.55, 0.46],
  // The chip shop's low one, and the bus shelter's by the school.
  [491.69, -793.26, 2.989, 0.4, 0.4],
  [494.04, -789.64, 1.436, 1.5, 0.5],
  // The cemetery: two by the cross, one inside the gate (tools/cemetery.py).
  [401.03, -544.15, 2.967, 0.65, 0.47],
  [410.09, -542.55, 2.967, 0.65, 0.47],
  [424.65, -622.23, 2.967, 0.65, 0.47],
  // The football ground, along the rail (tools/football.py).
  [-397.15, -1192.93, -0.028, 0.65, 0.47],
  [-392.65, -1192.81, -0.028, 0.65, 0.47],
  // The school: along the corridor, and the one on orange legs before its garden (tools/school.py).
  [467.45, -803.21, -0.191, 0.65, 0.465],
  [470.2, -802.68, -0.191, 0.65, 0.465],
  [480.45, -788.25, 2.999, 0.7, 0.508],
  // The bus shelter by the fields (world/roadside.ts).
  [-31.65, -1118.89, 2.657, 1.2, 0.475],
  // Up in the tree huts by the café Sparrenhof: the lookout's, the one between two spruces, the north platform's (tools/tree_huts.py).
  [685.42, 914.86, 2.889, 1.1, 0.46, 0, -1.32],
  [669.29, 921.15, 2.413, 0.65, 0.46, 0, -2.655],
  [666.67, 985.44, -0.291, 0.2, 0.46, 0, -3.77],
  [665.14, 984.98, -0.291, 0.2, 0.46, 0, -3.77],
  // The café Sparrenhof's, in and behind it (tools/toy_seats.py).
  ...(more.seats as unknown as Bench[]),
];
