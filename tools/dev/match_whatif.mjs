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
//   together=15  everyone beaten comes back at the same moments, one every so many s
//   parachute=0  the admin's rule off: back on foot at the start place
//   dropHeight=90  m a return's drop starts over its place (170)
//   half=70      m: half the width of the compact field's band (30)
//   nearer=40    m: red's base of the compact field that much nearer to blue's
//   carrier=0.5  share of a hit's damage the flag's carrier takes
import { KINDS } from './match_bots.mjs';

export const KNOBS = ['last', 'lastPace', 'pace', 'quiet', 'quietNear', 'open', 'back', 'backDef', 'together', 'parachute', 'dropHeight', 'half', 'nearer', 'carrier'];
const web = new URL('../../web/', import.meta.url);

/** `set` as { name: value }; what is no knob is a number of ZOMBIE. */
function parse(set) {
  return Object.fromEntries((set ?? '').split(',').filter(Boolean).map((q) => q.split('=')));
}

/** Before the server's files are read: the field's shape (the server works its edges out as it loads). */
export async function before(set) {
  const knob = parse(set);
  const { FIELDS } = await import(new URL('shared/flagFields.mjs', web));
  const f = FIELDS.compact;
  if (knob.half) {
    f.edge.half = Number(knob.half);
    // Room off the street: some go round behind the houses.
    KINDS.beginner.ways.push(5);
    KINDS.average.ways.push(5, 5);
    KINDS.good.ways.push(5, 5);
  }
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
  if (knob.carrier) {
    const damage = game.damage;
    game.damage = function (name, shooter, target, tp, amount, ...more) {
      return damage.call(this, name, shooter, target, tp, this.modes.carrying(target) ? Math.max(1, Math.round(amount * Number(knob.carrier))) : amount, ...more);
    };
  }
  if (!knob.back && !knob.backDef && !knob.together) return;
  const damage = game.damage;
  game.damage = function (name, shooter, target, tp, ...more) {
    const was = tp.alive;
    damage.call(this, name, shooter, target, tp, ...more);
    if (!was || tp.alive) return;
    const now = m.clock.now();
    if (knob.back) tp.respawnAt = now + Number(knob.back) * 1000;
    if (knob.backDef && m.mode.attacks && !m.mode.attacks(m.byName.get(target))) tp.respawnAt = now + Number(knob.backDef) * 1000;
    if (knob.together) {
      const w = Number(knob.together) * 1000;
      tp.respawnAt = m.start + (Math.floor((now + 2000 - m.start) / w) + 1) * w; // two seconds at least
    }
  };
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
