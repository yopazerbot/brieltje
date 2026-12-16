/** A car as a box on the plan with a weight (carCrash.mjs's header says what each is). */
export interface Body { x: number; z: number; yaw: number; vx: number; vz: number; w: number; m: number; I: number; hl: number; hw: number }
export interface Contact { nx: number; nz: number; depth: number; x: number; z: number }
export interface Knock { speed: number; x: number; z: number; nx: number; nz: number }
export type Free = (x: number, z: number, yaw: number, hl: number, hw: number) => boolean;
interface Spec { model: string; length: number; width: number; height: number }
export declare const CRASH: Readonly<{ step: number; far: number; bounce: number; bounceFast: number; skin: number; grip: number; roll: number; wall: number; rest: number; spin: number; long: number }>;
export function massOf(spec: Spec): number;
export function bodyOf(spec: Spec, at: { x: number; z: number; yaw: number }, vx?: number, vz?: number, w?: number): Body;
export function velocityAt(b: Body, x: number, z: number): [number, number];
export function energy(b: Body): number;
export function push(b: Body, jx: number, jz: number, x: number, z: number): void;
export function touch(a: Body, b: Body, gap?: number): Contact | null;
export function collide(a: Body, b: Body, c: Contact): { speed: number; jx: number; jz: number };
export function tyres(b: Body, dt: number, grip?: number, held?: boolean): void;
export function resting(b: Body): boolean;
export function slide(b: Body, dt: number, free: Free, o?: { grip?: number; held?: boolean; after?: (b: Body) => void }): Knock | null;
export function apart(a: Body, b: Body, c: Contact, can: (b: Body, x: number, z: number) => boolean): boolean;
