/**
 * What the helicopter's instruments say and how its stick, lever and pedals stand (world/heliCockpit.ts draws them):
 * plain numbers from the machine's flight state, nothing of the page in it, so the tests read it as it is.
 */

/** The part of the machine's state (shared/heli.d.mts HeliState) the panel reads. */
export interface Flying {
  yaw: number;
  /** rad, positive nose down */
  pitch: number;
  /** rad, positive right side down */
  roll: number;
  /** rad/s, positive turning left */
  yawRate: number;
  /** 0 to 1 of full speed */
  rotor: number;
  /** the lever, 0 to 1 */
  coll: number;
  vx: number;
  vy: number;
  vz: number;
  /** m over the floor below */
  h: number;
  /** the rotor's thrust in g */
  thrust: number;
}

/** A round dial: what it goes from and to, and where its hand points then (rad clockwise from the top). */
export interface Dial {
  from: number;
  to: number;
  a0: number;
  a1: number;
  /** Between two numbers on its face, and between two strokes */
  step: number;
  minor: number;
  /** What it counts in, on its face */
  unit: string;
  /** The coloured bands on its rim: from, to, colour */
  bands: [number, number, 'green' | 'amber' | 'red'][];
}
const DEG = Math.PI / 180;
export const DIALS = {
  speed: { from: 0, to: 200, a0: -140 * DEG, a1: 140 * DEG, step: 40, minor: 10, unit: 'km/h', bands: [[0, 170, 'green'], [170, 187, 'amber'], [187, 190, 'red']] },
  height: { from: 0, to: 250, a0: -140 * DEG, a1: 140 * DEG, step: 50, minor: 10, unit: 'm', bands: [] },
  // Nought to the left, as on every climb meter: up is up.
  climb: { from: -10, to: 10, a0: -250 * DEG, a1: 70 * DEG, step: 5, minor: 1, unit: 'm/s', bands: [] },
  rotor: { from: 0, to: 120, a0: -140 * DEG, a1: 140 * DEG, step: 20, minor: 5, unit: '%', bands: [[90, 104, 'green'], [104, 110, 'amber'], [110, 112, 'red']] },
  power: { from: 0, to: 120, a0: -140 * DEG, a1: 140 * DEG, step: 20, minor: 5, unit: '%', bands: [[0, 95, 'green'], [95, 105, 'amber'], [105, 107, 'red']] },
  fuel: { from: 0, to: 100, a0: -120 * DEG, a1: 120 * DEG, step: 25, minor: 5, unit: '%', bands: [[0, 8, 'red'], [8, 20, 'amber'], [20, 100, 'green']] },
} as const satisfies Record<string, Dial>;
export type DialName = keyof typeof DIALS;

const clamp = (v: number, a: number, b: number): number => (v > a ? (v < b ? v : b) : a); // not a number: the least

/** Where the hand of `dial` points for `value` (rad clockwise from the top): it stops at the ends. */
export function handAt(dial: Dial, value: number): number {
  return dial.a0 + ((dial.a1 - dial.a0) * (clamp(value, dial.from, dial.to) - dial.from)) / (dial.to - dial.from);
}

/** What every dial shows. The fuel stays full: nobody runs dry over the village. */
export function values(s: Flying): Record<DialName, number> {
  const turning = clamp(s.rotor, 0, 1);
  return {
    speed: Math.hypot(s.vx, s.vz) * 3.6,
    height: Math.max(0, s.h),
    climb: s.vy,
    rotor: turning * 100,
    // The engines work harder with the lever up; a turning rotor alone takes about a quarter.
    power: turning * (24 + 62 * clamp(s.coll, 0, 1)),
    fuel: 98,
  };
}

/** The heading (degrees from north, clockwise, 0 to 360) of a machine at `yaw`; `north` the game's north (x, z), a unit vector. */
export function heading(yaw: number, north: { x: number; z: number }): number {
  const fx = -Math.sin(yaw);
  const fz = -Math.cos(yaw);
  const deg = Math.atan2(fx * -north.z + fz * north.x, fx * north.x + fz * north.z) / DEG;
  return (deg + 360) % 360;
}

/** How the pilot's controls stand: the stick forward and right, the lever up, the right pedal forward (all -1 to 1, the lever 0 to 1). */
export interface Controls {
  fwd: number;
  side: number;
  lift: number;
  pedal: number;
}
/** The lean at full stick, the bank in a turn (shared/heli.mjs TILT), and the turn at full pedal (rad/s, YAW_SLOW) */
const FULL_LEAN = 0.5;
const FULL_TURN = 1.4;

/** Where the controls go for how it flies now. */
export function controlsFor(s: Flying): Controls {
  return {
    fwd: clamp(s.pitch / FULL_LEAN, -1, 1),
    side: clamp(s.roll / FULL_LEAN, -1, 1),
    lift: clamp(s.coll, 0, 1),
    pedal: clamp(-s.yawRate / FULL_TURN, -1, 1),
  };
}

/** `now` a step of `dt` s on its way to `to`, as a hand moves: `rate` 1/s. */
export function ease(now: number, to: number, dt: number, rate: number): number {
  return now + (to - now) * (1 - Math.exp(-Math.max(0, dt) * rate));
}

/** The drops on the glass: how many lie still, how much runs down by its weight, how much the wind of the flight drives along it, and how fast each goes (m/s on the glass). */
export interface GlassRain {
  lying: number;
  running: number;
  driven: number;
  down: number;
  along: number;
}
/** m/s of air past the glass from which drops begin to go with it, and by which none lies still any more. */
const STIRS = 6;
const SWEEPS = 26;

/** The rain on the panes for how hard it rains (0 to 1), how wet everything still is (0 to 1) and the air past the glass (m/s). */
export function glassRain(rain: number, wet: number, air: number): GlassRain {
  const r = clamp(rain, 0, 1);
  const swept = clamp((air - STIRS) / (SWEEPS - STIRS), 0, 1);
  const k = swept * swept * (3 - 2 * swept);
  return {
    lying: Math.max(r, 0.45 * clamp(wet, 0, 1)) * (1 - 0.85 * k),
    running: r * (1 - k),
    driven: r * k,
    down: 0.05 + 0.1 * r,
    // Never as slow as syrup, never faster than the eye can follow.
    along: 0.25 + 1.15 * clamp(air / 50, 0, 1),
  };
}

/** How bright the panel's own lights are for how dark it is outside (0 day to 1 night): the screens, the marks on dials and plates, and what falls on the cabin. */
export function panelLight(night: number): { screens: number; marks: number; cabin: number } {
  const n = clamp(night, 0, 1);
  return { screens: 0.95 - 0.55 * n, marks: 0.12 + 0.26 * n, cabin: 0.02 + 0.98 * n };
}

/** The machine's skin as the cabin's file has it: its half width (m) at each height (rows) and place along it (columns), at even steps. */
export interface Skin {
  z: number[];
  y: number[];
  x: number[][];
}

/** Whether a place of the machine's frame lies inside its skin (more than `by` m). */
export function insideSkin(skin: Skin, p: { x: number; y: number; z: number }, by = 0.012): boolean {
  const { x, y, z } = skin;
  const [fz, fy] = [(p.z - z[0]) / (z[1] - z[0]), (p.y - y[0]) / (y[1] - y[0])];
  if (fz < 0 || fy < 0 || fz >= z.length - 1 || fy >= y.length - 1) return false;
  const [i, j] = [Math.floor(fz), Math.floor(fy)];
  const [a, b] = [fz - i, fy - j];
  const half = (x[j][i] * (1 - a) + x[j][i + 1] * a) * (1 - b) + (x[j + 1][i] * (1 - a) + x[j + 1][i + 1] * a) * b;
  return Math.abs(p.x) < half - by;
}
