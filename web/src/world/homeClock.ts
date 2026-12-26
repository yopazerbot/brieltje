/**
 * The time a clock in a home's rooms shows (drawn by world/homeLook.ts, K_CLOCK): Belgian time on the server's shared clock, the
 * one the church strikes (world/bells.ts), so everybody reads the same. No three.js in here: homeClock.test.mjs runs it as it is.
 */
const BELGIAN = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Brussels', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' });
/** A place without a figure: before nine in the morning's nine */
export const NONE = 10;

/** The four figures at `ms` (since 1970): 9:05 has none in its first place. */
export function figuresAt(ms: number): [number, number, number, number] {
  const part = Object.fromEntries(BELGIAN.formatToParts(ms).map((p) => [p.type, Number(p.value)]));
  return [Math.floor(part.hour / 10) || NONE, part.hour % 10, Math.floor(part.minute / 10), part.minute % 10];
}

/** What the shaders read: the same four numbers for every clock */
export const clockFigures: { value: number[] } = { value: [NONE, 0, 0, 0] };
let offset = Date.now() - performance.now();
let minute = -1;

/** Line up with the server's clock (ms since 1970). */
export function setHomeClock(serverMs: number): void {
  offset = serverMs - performance.now();
}

/** Each frame a home's rooms are near (cheap): the time when a minute has gone by. */
export function tellTime(now = performance.now()): void {
  const m = Math.floor((now + offset) / 60000);
  if (m === minute) return;
  minute = m;
  clockFigures.value.splice(0, 4, ...figuresAt(m * 60000));
}
