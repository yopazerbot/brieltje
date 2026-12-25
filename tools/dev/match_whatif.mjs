// What-ifs for tools/dev/match_sim.mjs: a rule changed in this process only, to see what a cure would do before anyone
// builds it. Nothing here is in the game.
//
//   --set spawnMin=12,peak=3/4,last=5
//
// Zombies: any number of ZOMBIE (shared/zombies.mjs), or
//   last=5       with this many or fewer of a wave left, all of them hurry (lastPace m/s, 2.6), in sight too
//   pace=1.3     walkers this much quicker in a group past ZOMBIE.crowd (in steps up to 30 players)
//   quiet=1      a group's first comes out round the player who had no zombie near (quietNear m, 20) the longest
//   open=25      a zombie may come out in sight from this many m on (it would have to climb out of the ground)
// The team games:
//   back=10      s until a beaten player is back (Steal the flag 5, the deathmatch 3 and the drop)
//   backDef=12   the same for the defenders of Attack and defend only
//   defFar=40    the defenders of Attack and defend come back that many m from their flag (12 to 22)
//   truckGoal=1  the flag also counts brought to the spawn truck while it is a start place
//   truckMin=60  the spawn truck is a start place from that many m of the flag on (120)
//   guards=0.2   not a rule but a guess of ours: the share of the defenders who stay at the flag (0.5)
//   togetherAtt=20  the beaten attackers come back at the same moments, one every so many s
//   together=15  everyone beaten comes back at the same moments, one every so many s
//   parachute=0  the admin's rule off: back on foot at the start place
//   dropHeight=90  m a return's drop starts over its place (170)
//   half=70      m: half the width of the compact field's band (30)
//   nearer=40    m: red's base of the compact field that much nearer to blue's
//   flagsIn=50   m: both flags of the compact field that much further along the street, the start places where they are
//                (30, 40, 50, 60 or 70)
//   mid=1        red's base of the village's field (--mode village) in the middle of Molenhoek, 550 m from the church
//                instead of 1.7 km: the flag in the meadow by the road, its cars, bikes and helicopter there too
//   carrier=0.5  share of a hit's damage the flag's carrier takes
//   hold=1       a player comes into the team games with the rifle in hand, not the pistol: the beginners who fight with
//                what they hold (half of them, a guess) then hold that
import { KINDS } from './match_bots.mjs';

export const KNOBS = ['last', 'lastPace', 'pace', 'quiet', 'quietNear', 'open', 'back', 'backDef', 'defFar', 'truckGoal', 'truckMin', 'togetherAtt', 'guards', 'together', 'parachute', 'dropHeight', 'half', 'nearer', 'flagsIn', 'mid', 'hold', 'carrier'];
const web = new URL('../../web/', import.meta.url);

/** Places on the street between the compact field's two stands, by the metres of way from each: [x, z, y]. */
const IN = {
  blue: { 30: [556.9, -759.1, 5.4], 40: [566.4, -757.6, 5.46], 50: [575.4, -756.1, 5.47], 60: [585.4, -754.6, 5.45], 70: [594.4, -753.1, 5.46] },
  red: { 30: [725.9, -722.1, 6.79], 40: [715.9, -722.1, 6.79], 50: [705.9, -722.1, 6.96], 60: [695.9, -722.1, 7.07], 70: [687.4, -725.1, 6.88] },
};

/** A base in the middle of Molenhoek (found with tools/dev/match_world.mjs's ground: the meadow is open for 18 m round). */
const MID = {
  stand: [1041, -562, 12.61],
  spawns: [[1071, -561, 11.52], [1072.5, -558.4, 11.62], [1073.9, -561.8, 11.53], [1069.5, -563.6, 11.48], [1068.1, -560.2, 11.7], [1073.3, -564.9, 11.48]],
  rack: [1046, -564, 12.54, 0],
  cars: [[1052.1, 11.16, -582.4], [1057.4, 11.18, -577.6], [1063.2, 11.31, -572.3]],
  bikes: [[1060, 12.52, -562], [1060, 12.57, -560.5], [1061.3, 12.42, -561.3], [1061.3, 12.36, -562.8], [1060, 12.47, -563.5], [1058.7, 12.51, -562.8], [1058.7, 12.56, -561.3], [1061.3, 12.47, -559.8], [1062.5, 12.2, -562]],
  heli: [1036, 12.86, -545],
};

/** `set` as { name: value }; what is no knob is a number of ZOMBIE. */
function parse(set) {
  return Object.fromEntries((set ?? '').split(',').filter(Boolean).map((q) => q.split('=')));
}

/** Before the server's files are read: the field's shape (the server works its edges out as it loads). */
export async function before(set) {
  const knob = parse(set);
  const { FIELDS, FLAG_BIKES } = await import(new URL('shared/flagFields.mjs', web));
  const f = FIELDS.compact;
  if (knob.half) {
    f.edge.half = Number(knob.half);
    // Room off the street: some go round behind the houses.
    KINDS.beginner.ways.push(5);
    KINDS.average.ways.push(5, 5);
    KINDS.good.ways.push(5, 5);
  }
  if (knob.flagsIn) {
    for (const team of ['blue', 'red']) f.bases[team] = { ...f.bases[team], stand: IN[team][knob.flagsIn] };
  }
  if (knob.mid) {
    const v = FIELDS.village;
    v.bases.red = { stand: MID.stand, spawns: MID.spawns, rack: MID.rack };
    const put = (o, [x, y, z], yaw) => Object.assign(o, { x, y, z, yaw });
    v.vehicles.red.cars.forEach((c, i) => put(c, MID.cars[i], 0.834)); // noses to the church
    v.vehicles.red.bikes.forEach((b, i) => (put(b, MID.bikes[i], 0.834), put(FLAG_BIKES[b.id].park, MID.bikes[i], 0.834)));
    put(v.heli.red, MID.heli, 1.57);
  }
  if (knob.hold) KINDS.beginner.guns = [['rifle', 0.85], ['shotgun', 0.1], ['sniper', 0.05]];
  if (knob.nearer) {
    const d = Number(knob.nearer);
    const b = f.bases.red;
    f.bases.red = { ...b, stand: [b.stand[0] - d, ...b.stand.slice(1)], spawns: b.spawns.map(([x, ...q]) => [x - d, ...q]), rack: [b.rack[0] - d, ...b.rack.slice(1)] };
    for (const k of f.vehicles.red.bikes) k.x -= d;
    f.heli.red = { ...f.heli.red, x: f.heli.red.x - d };
    f.edge.to = [f.edge.to[0] - d, f.edge.to[1]];
  }
}

/** Once a process: the numbers of the shared rules. */
export async function once(world, set) {
  const knob = parse(set);
  const { ZOMBIE, Horde } = await world.from('shared/zombies.mjs');
  for (const [k, v] of Object.entries(knob)) {
    if (KNOBS.includes(k)) knob[k] = Number(v);
    else if (k in ZOMBIE) ZOMBIE[k] = Array.isArray(ZOMBIE[k]) ? v.split('/').map(Number) : Number(v);
    else throw new Error(`--set ${k}: no such number`);
  }
  zombies(Horde, ZOMBIE, knob);
  if (knob.dropHeight) {
    const { DROP, fly } = await world.from('shared/parachute.mjs');
    DROP.height = knob.dropHeight;
    const n = fly();
    [DROP.reach, DROP.time] = [n.reach, n.time];
  }
}

/** Each match, once its Game is made. `m`: the match (tools/dev/match_game.mjs). */
export function each(m, set) {
  const knob = parse(set);
  const { game } = m;
  if (knob.parachute === '0') game.rules.parachute = false;
  if (knob.guards) m.guards = Number(knob.guards);
  if (knob.carrier) {
    const damage = game.damage;
    game.damage = function (name, shooter, target, tp, amount, ...more) {
      return damage.call(this, name, shooter, target, tp, this.modes.carrying(target) ? Math.max(1, Math.round(amount * Number(knob.carrier))) : amount, ...more);
    };
  }
  if (knob.truckGoal || knob.defFar || knob.truckMin) m.onStart = () => assault(m, knob);
  if (!knob.back && !knob.backDef && !knob.together && !knob.togetherAtt) return;
  const damage = game.damage;
  game.damage = function (name, shooter, target, tp, ...more) {
    const was = tp.alive;
    damage.call(this, name, shooter, target, tp, ...more);
    if (!was || tp.alive) return;
    const now = m.clock.now();
    if (knob.back) tp.respawnAt = now + Number(knob.back) * 1000;
    if (knob.backDef && m.mode.attacks && !m.mode.attacks(m.byName.get(target))) tp.respawnAt = now + Number(knob.backDef) * 1000;
    if (knob.together || (knob.togetherAtt && m.mode.attacks?.(m.byName.get(target)))) {
      const w = Number(knob.together ?? knob.togetherAtt) * 1000;
      tp.respawnAt = m.start + (Math.floor((now + 2000 - m.start) / w) + 1) * w; // two seconds at least
    }
  };
}

/** Attack and defend, once its game is there: where the flag counts, where the defenders come back. */
function assault(m, knob) {
  const { f } = m.mode;
  if (knob.truckMin) {
    const least = Number(knob.truckMin);
    m.mode.truckLeast = least;
    f.truckSpawn = (now) => {
      const c = f.truckCar();
      if (!c || !f.truckStill(now) || m.game.vehicleDamage?.out('car', c.id)) return null;
      const [sx, sz] = f.baseOf(f.defender()).stand;
      return Math.hypot(c.x - sx, c.z - sz) < least || m.homeAt(c.x, c.z, c.y) ? null : c;
    };
  }
  if (knob.truckGoal) {
    const truck = () => (f.phase === 'break' ? null : f.truckSpawn(m.clock.now()));
    const at = (c) => [c.x, c.z, c.y];
    Object.defineProperty(f, 'camp', { get: () => (truck() ? at(truck()) : f.field.assault.camp.flag) });
    m.mode.homeOf = (bot) => (m.mode.attacks(bot) && truck() ? at(truck()) : m.mode.stand(bot.side));
  }
  if (knob.defFar) {
    const spot = f.baseSpot.bind(f);
    const far = Number(knob.defFar);
    f.baseSpot = (name) => {
      const at = spot(name);
      if (!at || f.teams[name] !== f.defender()) return at;
      // Out along the line their own place lies on (behind the flag), the first free ground from there.
      const [sx, sz] = f.baseOf(f.defender()).stand;
      const turn = Math.atan2(at.x - sx, at.z - sz);
      for (let i = 0; i < 60; i++) {
        const a = turn + (m.rng() - 0.5) * (0.4 + i * 0.05), d = far + m.rng() * 10;
        const x = sx + Math.sin(a) * d, z = sz + Math.cos(a) * d;
        if (m.ground.free(x, z)) return { ...at, x, z, y: m.at(x, z) };
      }
      return at;
    };
  }
}

function zombies(Horde, Z, knob) {
  const { lookout, spawn, pickWith } = Horde.prototype;
  const crowded = (h) => Math.min(1, Math.max(0, h.players - Z.crowd) / 22);
  if (knob.last || knob.quiet) {
    Horde.prototype.lookout = function (targets) {
      lookout.call(this, targets);
      if (knob.quiet) {
        // How long each has had no zombie near.
        this.quietFor ??= new Map();
        const near = knob.quietNear ?? 20;
        for (const p of targets) {
          let any = false;
          for (const z of this.zombies.values()) if (z.act !== 'down' && Math.hypot(z.x - p.x, z.z - p.z) < near) {
            any = true;
            break;
          }
          this.quietFor.set(p.name, any ? 0 : (this.quietFor.get(p.name) ?? 0) + Z.fieldEvery / 1000);
        }
      }
      if (!knob.last || this.phase !== 'wave' || this.left > knob.last) return;
      for (const z of this.zombies.values()) if (z.act !== 'down') {
        z.hurry = true;
        z.top = Math.max(z.top, z.kind === 4 ? 1.6 : knob.lastPace ?? 2.6);
      }
    };
  }
  if (knob.pace) {
    Horde.prototype.spawn = function (now, targets, ev) {
      const from = this.nextId;
      spawn.call(this, now, targets, ev);
      for (let id = from; id < this.nextId; id++) {
        const z = this.zombies.get(id);
        if (z && z.top < 2.4) z.top = Math.min(2.4, z.top * (1 + (knob.pace - 1) * crowded(this)));
      }
    };
  }
  if (knob.quiet || knob.open) {
    Horde.prototype.pickWith = function (targets, way, again, lane) {
      const keep = this.spotD;
      const clear = this.nav.clear;
      if (knob.quiet && !lane?.anchor && targets.length > Z.crowd) {
        // Round whoever waited longest: the odds go by the square of the seconds.
        let all = 0;
        const w = targets.map((p) => ((this.quietFor?.get(p.name) ?? 0) + 1) ** 2);
        for (const v of w) all += v;
        let r = this.rand() * all, i = 0;
        while (i < w.length - 1 && (r -= w[i]) > 0) i++;
        const f = targets[i];
        this.spotD = Float64Array.from(this.spots, (s, k) => (keep[k] < Z.spawnMin + 1 ? keep[k] : Math.max(keep[k], Math.hypot(s.x - f.x, s.z - f.z))));
      }
      if (knob.open) this.nav.clear = (ax, az, bx, bz, eye) => Math.hypot(ax - bx, az - bz) < knob.open && clear.call(this.nav, ax, az, bx, bz, eye);
      const at = pickWith.call(this, targets, way, again, lane);
      this.spotD = keep;
      if (knob.open) this.nav.clear = clear;
      return at;
    };
  }
}
