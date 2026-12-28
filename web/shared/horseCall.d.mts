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
  /** m straight ahead before it turns to its caller: out of its bay */
  out?: number;
}

export const CALL: { range: number; hear: number; stop: number; speed: number; accel: number; waitMs: number; everyMs: number };
export const STRAY: { idle: number; late: number; by: number; room: number };
export function goesHome(left: number, d: number): boolean;
export const PILLION: { z: number; dy: number; maxSpeed: number };
export const OUT: { ahead: number; round: number };
export function bayOf(horse: { loop: number[][]; yaw?: number }): { x: number; z: number; yaw: number } | null;
export function callRun(at: { x: number; z: number; yaw: number }, px: number, pz: number, bay?: { x: number; z: number; yaw: number } | null): Omit<HorseCallRun, 'by' | 'at' | 'until'>;
export function callPos(c: Omit<HorseCallRun, 'by' | 'until'>, ms: number): { x: number; z: number; heading: number; speed: number; done: boolean };
export function callTime(c: Omit<HorseCallRun, 'by' | 'at' | 'until'>): number;
export function callTarget(hx: number, hz: number, px: number, pz: number): { x: number; z: number };
export function horsePoint(x: number, z: number, yaw: number, side: number, ahead: number): { x: number; z: number };
export function pillionOff(x: number, z: number, yaw: number): { x: number; z: number }[];
