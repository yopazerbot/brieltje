export type StreetModel = 'hatch' | 'estate' | 'van';
export interface StreetKind { name: string; length: number; width: number; height: number; maxSpeed: number; accel: number }
export declare const STREET_KINDS: Record<StreetModel, StreetKind>;
export declare const STREET_ORDER: readonly StreetModel[];
export declare const STREET_PAINTS: readonly string[];
export declare const STREET: {
  max: number; jackReach: number; jackSpeed: number; jackBrake: number; runSpeed: number; open: number; pull: number; getIn: number;
  idle: number; home: number; clear: number; late: number; by: number; lane: number; laneClear: number;
};
export function streetId(what: 'parked' | 'traffic', n: number): string;
export function streetOf(id: unknown): { what: 'parked' | 'traffic'; n: number } | null;
export function streetKind(model: StreetModel, paint: string): string;
export function streetSpec(kind: unknown): (StreetKind & { model: string; paint: string; metal: number; reverseSpeed: number }) | null;
export function goesBack(left: number, d: number, there: boolean, lane?: boolean): boolean;
/** A route's leg as a timetable: points (x, z), distance along it, the speed and the time at each. */
export interface Leg {
  x: Float64Array; z: Float64Array; s: Float64Array; v: Float64Array; t: Float64Array;
  loop: boolean; length: number; time: number;
}
export interface Route { legs: Leg[]; gap: number; period: number }
export function makeLeg(p: number[], kmh: number[], loop: boolean): Leg;
export function below(a: Float64Array, value: number): number;
export function pointAt(leg: Leg, s: number, out: { x: number; z: number }): { x: number; z: number };
export function speedAt(leg: Leg, s: number): number;
export function onRoute(routes: Iterable<Route>, x: number, z: number, d?: number): boolean;
export function makeRoute(r: { loop: boolean; legs: { p: number[]; v: number[] }[]; gap: number }): Route;
export function scheduled(route: Route, phase: number, now: number): { leg: number; s: number; v: number } | null;
export function poseAt(leg: Leg, s: number): { x: number; z: number; yaw: number };
export function mayBe(route: Route, phase: number, now: number, leg: number, s: number): boolean;
export function jackTimes(v: number, door: number): { stop: number; open: number; out: number; in: number };
export function jackRoll(v: number): number;
