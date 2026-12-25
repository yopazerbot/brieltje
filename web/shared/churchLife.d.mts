export const CHURCH_LIFE: {
  readonly candles: number;
  readonly burnMs: number;
  readonly candleMs: number;
  readonly ropeMs: number;
  readonly reach: number;
  readonly slack: number;
  readonly strokes: readonly (readonly [number, number])[];
};
export function fromHand(spot: { x: number; y: number; z: number }, x: number, y: number, z: number): number;
