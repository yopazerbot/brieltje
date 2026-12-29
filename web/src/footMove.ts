/**
 * How your speed on foot follows the keys or the stick (player.ts), so a body has a little weight (Yoshi, 21 Nov 2026:
 * "Can the physics improve ...", then "Do what u think is best"). Big shooters give the walker a short build-up and a
 * quicker stop (Unreal's walking braking is a fixed slowing plus friction; Source's ground friction does the same).
 *
 * - The build-up: the speed still to come in shrinks at a fixed rate plus a share of itself (`START`): walking pace in
 *   0.2 s, a full sprint from standing in 0.4 s, and then it is there, with no long tail. A stop the same way, quicker
 *   (`STOP`): 0.15 s from walking, 0.3 s from a sprint. The fixed part brings it to exactly nought: nobody slides.
 * - Turning: the part of your speed across where the keys now go stops as a stop does, while the part along them
 *   builds up (going the other way you push off as you stop): at walking pace a turn is as crisp as before, at a
 *   sprint it takes a few tenths of a second.
 * - In the air (a jump or a fall) the same with a quarter of the rates (`AIR`; Unreal's own air control is a share of
 *   the ground's), and with no keys you keep the speed you left the ground with: a running jump goes where you were
 *   going, a standing jump can still be nudged forward onto a ledge.
 * - Never faster than the larger of where you were and where the keys go: never past today's top speed.
 * - The full sprint only forward (the tactical sprint in recent Call of Duty games; Warzone cut its sideways and
 *   backwards sprint): within 45 degrees of straight ahead, eased over the next 45 down to 70 % of it (`sprintShare`).
 *   Filmed from behind and not aiming, the figure turns to run where the keys go (GTA), so every way is forward there
 *   and the cap is off (player.ts `ownWay`); aiming, it keeps facing the aim and the cap holds.
 */

/** The build-up and the stop at walking pace (m/s2 and 1/s; for another pace times as much as it is faster). */
export const START = { a: 5.68, k: 2.03 };
export const STOP = { a: 7.57, k: 2.7 };
/** The pace the rates are for (m/s): walking. */
export const PACE = 1.4;
/** In a jump or a fall: this share of the control on the ground. */
export const AIR = 0.25;
/**
 * Sideways and backwards: this share of the sprint's extra over walking. 0.5: 70 % of the full sprint, 2.45 m/s. A
 * walker zombie (shared/zombies.mjs) goes 0.65 m/s in the first wave and 0.06 more each wave up to 2.3, each 10 %
 * either way, and 18 % more for 4 s after it hears a shot: backing away while shooting gets you clear of them until
 * about wave 22, when the fastest stirred walkers keep up. A runner (3.0 to 3.4) catches you backing away; turning
 * round and sprinting (3.5) still gets away from every zombie.
 */
export const SIDE = 0.5;

/** Of the sprint's extra pace, how much the keys or the stick get going this way: 1 within 45 degrees of ahead, eased over the next 45 down to SIDE. */
export function sprintShare(moveX: number, moveY: number): number {
  const mag = Math.hypot(moveX, moveY);
  if (mag < 1e-6) return 1;
  const off = Math.acos(Math.max(-1, Math.min(1, moveY / mag))); // 0 straight ahead .. pi straight back
  const t = Math.max(0, Math.min(1, (off - Math.PI / 4) / (Math.PI / 4) - 1e-9));
  return 1 - (1 - SIDE) * t * t * (3 - 2 * t);
}

/** `gap` m/s still to go after `dt` s, shrinking at `a` plus `k` times itself (worked out exactly: any frame rate). */
function close(gap: number, a: number, k: number, dt: number): number {
  if (gap <= 0) return 0;
  const c = a / k;
  return Math.max(0, (gap + c) * Math.exp(-k * dt) - c);
}

/** How far you still go (m) at `speed` m/s once no key is held: the stop of `footStep`, or of `ownStep` (`own`), worked out (at walking pace's rates). */
export function stopsIn(speed: number, own = false): number {
  const { a, k } = own ? OWN.stop : STOP;
  const c = a / k;
  return Math.max(0, (speed - c * Math.log(1 + speed / c)) / k);
}

/**
 * Filmed from behind and not aiming, running your own way (player.ts `ownWay`), a body has more weight (28 Dec 2026; Yoshi:
 * "character movement still needs a serious improvement"). The rates above are a shooter's: a jog in 0.3 s and to a stand from
 * it in 0.23 s and 26 cm, less than one step, and a turn in 0.2 s: seen from outside no body can do that, and the figure
 * stood still between two frames of its stride. The open-world games take 0.4 to 0.6 s for each. Aiming, shooting and from your
 * own eyes the rates above stay: there every tenth of a second counts.
 *
 * - `start`: the speed grows at `a` m/s2 (`walk` going for a walk) and `k` of itself, a push that grows with the first steps, and
 *   goes over softly (`soft` 1/s, with `last` m/s2 so that it arrives) into the pace asked for: a jog to 85 % in 0.35 s.
 * - `stop`: `a` and `k` as in STOP: from a jog in 0.39 s and 42 cm, from a sprint in 0.5 s and 74 cm: one long step.
 * - `turn`: another way, up to `round` rad off, is taken in a bend: the way they go turns with at most `side` m/s2 aside and
 *   `most` rad/s, softly at its end (`soft` 1/s), a little slower the sharper it is (`slow` of the pace, at a right angle).
 *   Further round than that they stop, turn on a foot and push off. Under `from` m/s they just set off the new way.
 * - `round`: stopping to turn round, as STOP: 0.3 s and 0.5 m from a sprint, 0.24 s and 0.27 m from a jog. (Real people take
 *   0.5 to 0.7 s; at the rates above it was 0.17 s, and no recording of a person could be shown that fast: net/moves.ts.)
 */
export const OWN = {
  start: { a: 4.6, walk: 3, k: 2, soft: 9, last: 0.4 },
  stop: { a: 4.4, k: 1.8 },
  turn: { side: 13, most: 11, soft: 14, round: 2.2, slow: 0.25, from: 0.5 },
  round: { a: 8.8, k: 1.5 },
} as const;

/** Turning round at `speed` m/s (OWN.round): how far on they still go (m), and for how long (s). */
export function roundsIn(speed: number): { far: number; secs: number } {
  const { a, k } = OWN.round, c = a / k, l = Math.log(1 + Math.max(0, speed) / c);
  return { far: Math.max(0, (speed - c * l) / k), secs: l / k };
}

/** `speed` m/s after `dt` s of building up to `want`. */
function gather(speed: number, want: number, dt: number, scale: number): number {
  const { a, walk, k, soft, last } = OWN.start;
  const push = (want > 1.5 * scale ? a : walk) * scale;
  const c = push / k;
  const over = (soft * want - push) / (soft + k); // from here on the soft end
  if (speed < over) {
    const t = Math.log((over + c) / (speed + c)) / k;
    if (t >= dt) return (speed + c) * Math.exp(k * dt) - c;
    speed = over;
    dt -= t;
  }
  return want - close(want - speed, last * scale, soft, dt);
}

/** As `footStep`, with the weight of a body seen from behind (OWN). */
export function ownStep(v: { x: number; z: number }, tx: number, tz: number, dt: number, scale: number, air = false): void {
  const want = Math.hypot(tx, tz);
  if (air) return footStep(v, tx, tz, dt, scale, air);
  for (let left = dt; left > 1e-6; left -= 1 / 120) {
    const h = Math.min(left, 1 / 120);
    const speed = Math.hypot(v.x, v.z);
    if (want < 1e-9) {
      const by = speed > 1e-9 ? close(speed, OWN.stop.a * scale, OWN.stop.k, h) / speed : 0;
      v.x *= by;
      v.z *= by;
      continue;
    }
    const ux = tx / want, uz = tz / want;
    if (speed < OWN.turn.from * scale) {
      // From standing, or as good as: off the new way (what is left of the old one first).
      const along = v.x * ux + v.z * uz;
      const now = along < -1e-9 ? -close(-along, OWN.round.a * scale, OWN.round.k, h) : gather(Math.max(0, along), want, h, scale);
      const px = v.x - (v.x * ux + v.z * uz) * ux, pz = v.z - (v.x * ux + v.z * uz) * uz;
      const across = Math.hypot(px, pz);
      const keep = across > 1e-9 ? close(across, STOP.a * scale, STOP.k, h) / across : 0;
      v.x = px * keep + ux * now;
      v.z = pz * keep + uz * now;
      continue;
    }
    const cos = (v.x * ux + v.z * uz) / speed, sin = (v.x * uz - v.z * ux) / speed;
    const off = Math.atan2(sin, cos); // from the way they go to the way asked for
    if (Math.abs(off) > OWN.turn.round) {
      const by = close(speed, OWN.round.a * scale, OWN.round.k, h) / speed;
      v.x *= by;
      v.z *= by;
      continue;
    }
    const turn = Math.sign(off) * Math.min(Math.abs(off), h * Math.min(OWN.turn.most, (OWN.turn.side * scale) / speed, 0.4 + Math.abs(off) * OWN.turn.soft));
    const go = want * (1 - OWN.turn.slow * Math.min(1, Math.abs(off) / (Math.PI / 2)));
    const now = speed < go ? gather(speed, go, h, scale) : go + close(speed - go, OWN.stop.a * scale, OWN.stop.k, h);
    const c = Math.cos(turn), n = Math.sin(turn);
    const x = v.x / speed, z = v.z / speed;
    v.x = (x * c - z * n) * now;
    v.z = (x * n + z * c) * now;
  }
}

/**
 * Your speed `v` (m/s across the ground, changed in place) after `dt` s, going for `tx, tz`. `scale`: how many times
 * walking pace the rates are for (walking speed and the admin's turbo); `air`: in a jump or a fall.
 */
export function footStep(v: { x: number; z: number }, tx: number, tz: number, dt: number, scale: number, air = false): void {
  const want = Math.hypot(tx, tz);
  const was = Math.hypot(v.x, v.z);
  if (air && want < 1e-9) return; // no keys in the air: you keep the speed you have
  const t = air ? dt * AIR : dt; // a quarter of the control: every change takes four times as long
  const ux = want > 1e-9 ? tx / want : 0;
  const uz = want > 1e-9 ? tz / want : 0;
  let along = v.x * ux + v.z * uz;
  const px = v.x - along * ux;
  const pz = v.z - along * uz;
  // Across the way you want to go: stopped as a stop is.
  const across = Math.hypot(px, pz);
  const keep = across > 1e-9 ? close(across, STOP.a * scale, STOP.k, t) / across : 0;
  // Along it: built up to the pace, or slowed to it (going the other way, slowed to nought first, pushing off as you
  // stop: a stop's and a start's rate together).
  if (along < 0) along = -close(-along, (STOP.a + START.a) * scale, STOP.k, t);
  else if (along < want) along = want - close(want - along, START.a * scale, START.k, t);
  else along = want + close(along - want, STOP.a * scale, STOP.k, t);
  v.x = px * keep + along * ux;
  v.z = pz * keep + along * uz;
  const top = Math.max(want, was);
  const now = Math.hypot(v.x, v.z);
  if (now > top) {
    v.x *= top / now;
    v.z *= top / now;
  }
}

/**
 * Over a fence or a thin wall (player.ts vault), at the pace you came with: a run goes on over it (it stopped dead for
 * 0.23 s, went over at 2.2 m/s and stopped again; the feet were 0.55 m up in one frame and 0.22 m down in another).
 * The feet go up to `under` m below its top, the legs drawn up over it (net/swat.ts OVER_TUCK), in `up` s plus `per` s
 * a metre, and come down past it at `pull` m/s2 (twice a fall: the body comes down and the legs reach for the ground).
 * While the body (`body` m round) is over it they stay at most `step` m below the top, or it is still a wall and pushes
 * you out (player.ts STEP_UP): close to it you wait for the feet, and with little room beyond it you slow down past it.
 * `pace`: at least this fast over it (m/s), `keep` of a run's, never over `most` (the server's limit on foot is 4.55:
 * game.mjs RUN_SPEED). Your eyes stay `duck` m lower at the top of it.
 */
export const OVER = { under: 0.2, up: 0.22, per: 0.14, step: 0.43, pull: 19.6, pace: 2.2, keep: 0.95, most: 4.1, duck: 0.2, body: 0.25 };

/** A way over: from where you stand to `land` m further in `time` s. */
export interface OverWay {
  land: number;
  time: number;
  /** m/s along as you land */
  pace: number;
  /** m/s down as you land */
  drop: number;
  /** How far along and how high over where you started, `t` s in */
  at(t: number): { along: number; up: number };
}

const smooth = (x: number) => x * x * (3 - 2 * x);
/** Where `smooth` reaches `y`. */
const unsmooth = (y: number) => 0.5 - Math.sin(Math.asin(1 - 2 * Math.min(1, Math.max(0, y))) / 3);

/**
 * `near` and `far`: how far ahead the fence begins and ends; `rise`: its top over your feet; `speed`: yours; `down`:
 * the ground beyond it over your feet; `pace`: over it (default: what your speed gives); `land`: where to come down
 * (default: where the pace takes you, clear of it).
 */
export function overWay(f: { near: number; far: number; rise: number; speed: number; down?: number; pace?: number; land?: number }): OverWay {
  const high = Math.max(0.25, f.rise - OVER.under);
  const touch = Math.max(0, f.near - OVER.body);
  const pace = f.pace ?? overPace(f.speed);
  const need = unsmooth((f.rise - OVER.step) / high);
  // At the fence no sooner than the feet are high enough; coming from further off the rise takes as long as the way to its middle.
  const least = OVER.up + OVER.per * high;
  const there = Math.max(need * least, touch / pace);
  const up = Math.max(least, Math.min(there / Math.max(0.2, need), (f.near + f.far) / 2 / pace));
  const down = Math.min(high - 0.05, f.down ?? 0);
  const fall = Math.sqrt((2 * (high - down)) / OVER.pull);
  // Down no sooner than halfway across, and so late that the feet are only `step` under the top as the body is past it.
  const past = f.far + OVER.body;
  const stay = fall * Math.min(1, Math.sqrt((OVER.step - OVER.under) / (high - down)));
  const top = Math.max(up, there + Math.max(((f.near + f.far) / 2 - touch) / pace, (past + 0.02 - touch) / pace - stay));
  const time = top + fall;
  const land = Math.max(f.land ?? touch + pace * (time - there), past + 0.1);
  // At one pace until then; with less room beyond it than that pace takes, slower and slower from there to where you land.
  const free = top + stay;
  const on = Math.min(pace, (land - (stay < fall ? 0.06 : 0) - touch) / (free - there));
  const mark = touch + on * (free - there);
  const settle = Math.max(1, (on * (time - free)) / (land - mark));
  const slow = 2 - Math.min(1, f.speed / 2); // from standing the body leans into it, at a run it goes on
  return {
    land, time, pace: on / settle, drop: Math.sqrt(9.81 * 2 * (high - down)),
    at(t) {
      const s = Math.min(time, Math.max(0, t));
      return {
        along: s < there ? touch * (s / there) ** slow : s < free ? touch + on * (s - there) : s >= time ? land : mark + (land - mark) * (1 - (1 - (s - free) / (time - free)) ** settle),
        up: s < up ? high * smooth(s / up) : high - (high - down) * (Math.max(0, s - top) / fall) ** 2,
      };
    },
  };
}

/** m/s over it for someone who comes at `speed`. */
export const overPace = (speed: number): number => Math.min(OVER.most, Math.max(OVER.pace, speed * OVER.keep));
