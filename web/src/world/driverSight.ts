/**
 * How a driver of the traffic stops for someone in the way (world/traffic.ts). Apart from the drawing, so it can be
 * tested on its own.
 */
/** m/s2: how a calm driver brakes for someone seen in time, at most when it is tight, and with the pedal on the floor */
export const EASY = 3;
export const FIRM = 5;
export const HARD = 8;
/** m left between the bumper and whoever it stops for */
export const ROOM = 2;

/** m from the middle of a car `length` long at speed `v`: how far along its way it has to look to stop calmly. */
export const sightFor = (v: number, length: number): number => Math.min(90, (v * v) / (2 * EASY) + ROOM + length / 2 + 0.5 * v + 4);

/** The most it may do now, to be still at ROOM from someone `gap` m before its bumper. */
export function speedFor(gap: number): number {
  const v = Math.sqrt(2 * EASY * Math.max(0, gap - ROOM));
  return v < 0.5 ? 0 : v;
}

/** m/s2 it brakes with at speed `v`, someone `gap` m before its bumper: firmly, and harder where that is too late. */
export const brakeFor = (v: number, gap: number): number => Math.min(HARD, Math.max(FIRM, (v * v) / (2 * Math.max(0.1, gap - 0.6))));
