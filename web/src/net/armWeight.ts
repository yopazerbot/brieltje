/**
 * Arms have weight, and so has a gun carried in them (Yoshi, 25 Dec 2026: "arm movement of characters should be better, also
 * when they are holding things"). Measured before: standing and turning on the spot the arms moved 1 to 3 degrees, and a long
 * gun not at all as its carrier turned, stopped, jumped or came down.
 *
 * What the body does with its own speed pulls at them (`Pulls`): as it sets off they stay behind, as it stops they swing on, as
 * it turns they trail and go out a little, as it lands they sink; each time a little past where they belong, and back. Plain
 * springs and no three.js, so it has a test of its own; net/swat.ts turns the bones and the gun by them. Everyone sees the same:
 * it follows from where a figure goes and nothing more is sent.
 */
const within = (x: number, most: number): number => Math.max(-most, Math.min(most, x));
/** `x`, coming no further than `most` however hard it is pulled. */
const soft = (x: number, most: number): number => most * Math.tanh(x / most);
const TAU = Math.PI * 2;

/** The most a body's speed is taken to change by (m/s per s, and `jump` m/s at once: a jump), the fastest turning that counts (rad/s) and how soon it does (1/s). */
export const PULL = { most: 45, jump: 4, spin: 8, turns: 16 } as const;

/** What a body's speed changed by in a frame: m/s ahead, to its right and up, and how fast it turns to the left (rad/s) with what that changed by. */
export class Pulls {
  ahead = 0;
  aside = 0;
  up = 0;
  turn = 0;
  spin = 0;
  private vx = NaN;
  private vz = 0;
  private vy = 0;
  private yaw = 0;

  /** Seen anew, or put elsewhere: nothing pulls. */
  afresh(): void {
    this.vx = NaN;
    this.ahead = this.aside = this.up = this.turn = this.spin = 0;
  }

  /** `vx`, `vz`, `vy`: how fast it goes (m/s, in the world; up), `yaw`: the way it faces. */
  step(dt: number, vx: number, vz: number, vy: number, yaw: number): void {
    if (Number.isNaN(this.vx) || !(dt > 0)) this.ahead = this.aside = this.up = this.turn = 0;
    else {
      const s = Math.sin(yaw), c = Math.cos(yaw), dx = vx - this.vx, dz = vz - this.vz, most = PULL.most * dt + 0.2;
      this.ahead = within(-dx * s - dz * c, most);
      this.aside = within(dx * c - dz * s, most);
      this.up = within(vy - this.vy, PULL.jump);
      const by = yaw - this.yaw, was = this.spin;
      this.spin += (within(Math.atan2(Math.sin(by), Math.cos(by)) / dt, PULL.spin) - was) * (1 - Math.exp(-PULL.turns * dt));
      this.turn = this.spin - was;
    }
    this.vx = vx;
    this.vz = vz;
    this.vy = vy;
    this.yaw = yaw;
  }
}

/** A value on a spring about `rest`: `w` rad/s, `damp` of the critical damping. */
class Spring {
  x = 0;
  v = 0;
  step(dt: number, rest: number, w: number, damp: number): number {
    for (let left = Math.min(dt, 0.25); left > 1e-6; left -= 1 / 120) {
      const h = Math.min(left, 1 / 120);
      this.v += (w * w * (rest - this.x) - 2 * damp * w * this.v) * h;
      this.x += this.v * h;
    }
    return this.x;
  }
}

/**
 * An arm that hangs from its shoulder: `long` m to where its weight is, `beside` m from the middle the body turns about, swinging
 * at `w` rad/s and settling (`damp`). How much of each pull it takes: `ahead` (and aside), `turn`, `up`. `trail`: how far
 * it stays behind a body that goes on turning (rad for each rad/s). `most`: as far as it goes (rad: along, out, the elbow).
 */
export const HANG = { long: 0.55, beside: 0.2, w: 7.5, damp: 0.42, ahead: 0.55, turn: 1.7, up: 0.45, fore: 0.3, trail: 0.05, most: [0.42, 0.32, 0.45] } as const;
/** A body never stands quite still: how far each arm wanders (rad: along, out, the elbow), over `slow` s; and with each breath (`breath` a second). */
export const LIFE = { along: 0.045, out: 0.018, elbow: 0.08, slow: [5.3, 8.9], breath: 0.24, lifts: 0.014 } as const;

export class Hang {
  /** How far it is off its place: ahead, out from the body, and the elbow further bent (rad) */
  along = 0;
  out = 0;
  elbow = 0;
  private readonly a = new Spring();
  private readonly o = new Spring();
  private readonly e = new Spring();
  /** -1 the left, 1 the right */
  private readonly side: number;

  constructor(side: number) {
    this.side = side;
  }

  afresh(): void {
    for (const s of [this.a, this.o, this.e]) s.x = s.v = 0;
    this.along = this.out = this.elbow = 0;
  }

  /**
   * On by `dt`. `out`: how far the upper arm is out from hanging now, `fore`: how far the forearm is up from it (rad); `idle`: how
   * much they stand at ease, at `clock` s (`seed`: not all in step).
   */
  step(dt: number, by: Pulls, out: number, fore: number, idle: number, clock: number, seed: number): void {
    const H = HANG, s = this.side;
    // Turning to the left the right shoulder goes ahead and the left one back: the arms the other way.
    this.a.v -= (by.ahead * H.ahead + s * by.turn * H.beside * H.turn) / H.long;
    this.o.v += (-s * by.aside * H.ahead - by.up * H.up * Math.sin(out) + H.beside * by.spin * by.spin * dt) / H.long;
    this.e.v -= (by.up * H.up * Math.sin(fore) + by.ahead * H.ahead * Math.cos(fore) * 0.5) / H.fore;
    let along = -s * H.trail * by.spin, wide = 0, elbow = 0;
    if (idle > 0.01) {
      const at = seed + s * 1.9, [p, q] = LIFE.slow;
      const wander = (a: number): number => 0.6 * Math.sin((TAU * clock) / p + a) + 0.4 * Math.sin((TAU * clock) / q + 1.7 * a);
      const breath = Math.sin(TAU * LIFE.breath * clock + seed);
      along += LIFE.along * wander(at) * idle;
      wide += (LIFE.out * wander(at + 2) + LIFE.lifts * breath) * idle;
      elbow += (LIFE.elbow * wander(at + 4) + LIFE.lifts * breath) * idle;
    }
    this.along = soft(this.a.step(dt, along, H.w, H.damp), H.most[0]);
    this.out = Math.max(-0.05, soft(this.o.step(dt, wide, H.w, H.damp), H.most[1])); // never into the body
    this.elbow = soft(this.e.step(dt, elbow, H.w * 1.4, H.damp), H.most[2]);
  }
}

/**
 * A long gun carried low in both hands: swinging at `w` rad/s and settling (`damp`). It trails behind a turn (`turn` of what the
 * turning changes by, and `trail` rad for each rad/s that goes on), its muzzle goes down as they set off and up as they stop
 * (`tip` rad/s for each m/s), and as they land it sinks (`dip` m/s for each m/s) and nods (`nod`); aside it stays behind (`aside`)
 * and rolls (`roll`). `most`: as far as it goes (rad: round, tipped, rolled; m: up, aside).
 */
export const HEFT = { w: 10, damp: 0.5, turn: 0.55, trail: 0.045, tip: 0.55, dip: 0.24, nod: 0.6, aside: 0.12, roll: 0.35, most: [0.3, 0.26, 0.2, 0.06, 0.04] } as const;
/** How heavy each gun is against the rifle: the heavier, the slower it follows and the further it stays behind. */
export const KILOS: Record<string, number> = { rifle: 1, laser: 0.9, shotgun: 1, sniper: 1.3, launcher: 1.3, bazooka: 1.7 };

export class Heft {
  /** The barrel to the left and up, the gun rolled over to the right (rad); up and to the right (m) */
  round = 0;
  tip = 0;
  roll = 0;
  up = 0;
  aside = 0;
  private readonly s = [new Spring(), new Spring(), new Spring(), new Spring(), new Spring()];

  afresh(): void {
    for (const s of this.s) s.x = s.v = 0;
    this.round = this.tip = this.roll = this.up = this.aside = 0;
  }

  step(dt: number, by: Pulls, kilos: number): void {
    const H = HEFT, w = H.w / Math.sqrt(kilos), [round, tip, roll, up, aside] = this.s;
    round.v -= by.turn * H.turn;
    tip.v -= by.ahead * H.tip + by.up * H.nod;
    roll.v += by.aside * H.roll;
    up.v -= by.up * H.dip;
    aside.v -= by.aside * H.aside;
    this.round = soft(round.step(dt, -H.trail * by.spin, w, H.damp), H.most[0]);
    this.tip = soft(tip.step(dt, 0, w, H.damp), H.most[1]);
    this.roll = soft(roll.step(dt, 0, w, H.damp), H.most[2]);
    this.up = soft(up.step(dt, 0, w, H.damp), H.most[3]);
    this.aside = soft(aside.step(dt, 0, w, H.damp), H.most[4]);
  }
}
