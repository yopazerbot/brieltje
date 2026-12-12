export interface HorseCallRun {
  by: string;
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  /** ms on the server's clock */
  at: number;
  /** ms on the server's clock: until then the horse is its caller's alone */
  until: number;
  yaw?: number;
}

export const CALL: { range: number; hear: number; stop: number; speed: number; accel: number; waitMs: number; everyMs: number };
export const PILLION: { z: number; dy: number; maxSpeed: number };
export function callPos(c: { x0: number; z0: number; x1: number; z1: number; at: number; yaw?: number }, ms: number): { x: number; z: number; heading: number; speed: number; done: boolean };
export function callTime(c: { x0: number; z0: number; x1: number; z1: number }): number;
export function callTarget(hx: number, hz: number, px: number, pz: number): { x: number; z: number };
export function horsePoint(x: number, z: number, yaw: number, side: number, ahead: number): { x: number; z: number };
export function pillionOff(x: number, z: number, yaw: number): { x: number; z: number }[];
