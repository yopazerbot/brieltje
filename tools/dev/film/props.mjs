// What a shot can put on the stage besides the villagers (its `js` calls these as stage.x; stage.mjs loads this): players on
// their way, a helicopter in the air, the car, a horse, a party, fog, a torch, zombies, paint. All of it goes by the page's
// own clock, moves on during the shot, and is put back after it. Places are as the shot's camera has them (`room`, `base`).
import { cameraWay } from './path.mjs';

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
/** m from a dart board to who throws (shared/toyPlaces.mjs LINE + STAND) */
const LINE = 2.57;

export function props(S, B) {
  const { three } = B, { scene } = three, eye = S.eye;
  const ground = (x, z, y = 60) => B.world.groundAt(x, z, y, 0).y;
  const here = (at) => (at.length === 2 ? [S.place([at[0], 0, at[1]])[0], NaN, S.place([at[0], 0, at[1]])[2]] : S.place(at));

  /**
   * A way for something else than the camera: `keys` are places ([x, z] on the ground, [x, y, z] in the air) or { at, t, yaw }.
   * Gives at(t) → { x, y (NaN: on the ground), z, vx, vz, ax, az }: from `from` to `to` (s of the shot; before the start by default),
   * at one pace unless the keys have their seconds. `over`: the seconds before and after a moment that its pace is taken from
   * (more: what leans by it leans calmly).
   */
  S.route = (keys, { from = 0, to = S.shot.seconds, soft = 0.35, ease = [0, 0], over = 0.04 } = {}) => {
    const list = keys.map((k) => (Array.isArray(k) ? { at: k } : k)).map((k) => ({ ...k, at: here(k.at) }));
    const flat = Number.isNaN(list[0].at[1]);
    const way = cameraWay({ keys: list.map((k) => ({ at: [k.at[0], flat ? 0 : k.at[1], k.at[2]], yaw: 0, pitch: 0, ...(k.t === undefined ? {} : { t: k.t - from }) })), seconds: to - from, soft, ease });
    const long = to - from, at = (u) => way.at(Math.min(long, Math.max(0, u))), h = Math.min(over, long / 4);
    return (t) => {
      // Its pace is measured inside the way, at the two ends too: half outside it, a helicopter that comes in at speed seemed to set off
      // from standing still in one picture and tipped onto its nose. Before the way and after it: nothing moves.
      const u = t - from, p = at(u), on = u >= 0 && u <= long ? 1 : 0, m = Math.min(long - h, Math.max(h, u)), c = at(m), a = at(m - h), b = at(m + h);
      const v = (k) => (on * (b[k] - a[k])) / (2 * h), w = (k) => (on * (b[k] + a[k] - 2 * c[k])) / h ** 2;
      return { x: p.x, y: flat ? NaN : p.y, z: p.z, vx: v('x'), vz: v('z'), ax: w('x'), az: w('z') };
    };
  };

  /** Where they go, someone walks: `e` (of stage.people) along the keys, its walk's steps as long as the ground it covers. */
  S.walks = (e, keys, how) => {
    const route = S.route(keys, how), clip = B.villagers.clipOf(e.kind, e.clip);
    e.stands = true; // its clip goes by the ground, not by the clock
    S.on((t, dt) => {
      const p = route(t), pace = Math.hypot(p.vx, p.vz);
      e.x = p.x;
      e.z = p.z;
      e.y = Number.isNaN(p.y) ? ground(p.x, p.z, e.y + 1.2) : p.y;
      if (pace > 0.05) e.yaw = Math.atan2(p.vx, p.vz);
      e.time += clip?.dist ? (pace * dt * clip.duration) / clip.dist : dt;
    });
    return e;
  };

  /**
   * Other players, drawn as their own page would send them: { name, look (net/figureLook), way: keys or at: [x, z], yaw or to
   * (what they look at), weapon, aim, crouch, chute (open: false, still falling), from, until }, or spot: [x, y, z] in the world itself, or what gives
   * [x, y, z, yaw] at any moment (who sits on something that goes). Gives back
   * { now, shoot(at, colour, size) } for each by its name.
   */
  S.players = (list) => {
    const A = B.avatars, made = {};
    for (const p of list) {
      A.add(p.name, p.colour ?? '#4a7ab5');
      if (p.look) A.setLook(p.name, p.look);
      const route = p.way ? S.route(p.way, { from: p.from, to: p.until, ...p.how }) : null;
      const still = route ? null : p.spot ?? here(p.at);
      const to = p.to && here(p.to);
      const now = { name: p.name, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, fy: 0, alive: true, armed: !!p.weapon, aim: p.aim ?? !!p.weapon, c: !!p.crouch, flying: false, w: p.weapon || 'rifle', d: null, chute: !!p.chute, open: p.open ?? !!p.chute, safe: false, rl: false, gs: 0, warp: 0, age: 0 };
      let y = NaN;
      const set = () => {
        const r = route?.(S.t), rides = typeof still === 'function' ? still() : null, [sx, sy, sz] = rides ?? still ?? [];
        const x = r ? r.x : sx, z = r ? r.z : sz, up = r ? r.y : sy;
        y = Number.isNaN(up) ? ground(x, z, Number.isNaN(y) ? 60 : y + 1.2) : up;
        const ahead = r && Math.hypot(r.vx, r.vz) > 0.2 ? Math.atan2(-r.vx, -r.vz) : now.fy;
        const yaw = to ? Math.atan2(-(to[0] - x), -(to[2] - z)) : rides?.[3] ?? p.yaw ?? ahead;
        const pitch = to && !Number.isNaN(to[1]) ? Math.atan2(to[1] - (y + 1.5), Math.hypot(to[0] - x, to[2] - z)) : 0;
        Object.assign(now, { x, y, z, yaw, pitch, fy: now.aim || rides ? yaw : ahead });
      };
      set();
      A.avatars.get(p.name).track = {
        at: (_, q) => (set(), ([q[0], q[1], q[2], q[3], q[4], q[5]] = [now.x, now.y, now.z, now.yaw, now.pitch, now.fy]), true),
        shown: now, from: now, to: now, rests: () => null, clear() {}, push() {},
        /** Where they are a tenth of a second on, as their newest state would say: by it a figure turns round, sets off or stops as people do (net/moves.ts). */
        next: (q, way) => {
          const r = route?.(S.t + 0.1);
          if (!r || now.aim) return false;
          const pace = Math.hypot(r.vx, r.vz);
          [q[0], q[1], q[2], q[3], q[4], q[5]] = [r.x, now.y, r.z, now.yaw, now.pitch, pace > 0.2 ? Math.atan2(-r.vx, -r.vz) : now.fy];
          (way[0] = r.vx), (way[1] = r.vz);
          return true;
        },
      };
      A.avatars.get(p.name).latest = now;
      S.back(() => A.remove(p.name));
      made[p.name] = {
        now,
        /** A shot from their gun: its flash. */
        fire: () => A.flash(p.name),
        /** A ball of paint towards a place, from the gun as it is held: it bursts on what is first in its way. */
        shoot: (at, colour, size = 0.4) => {
          const { splats, ray } = B.effects, muzzle = A.flash(p.name);
          const from = muzzle?.clone() ?? eye.position.clone().set(now.x, now.y + 1.4, now.z), to = from.clone().set(...S.place(at));
          ray.set(from, to.clone().sub(from).normalize());
          const hit = struck(ray);
          B.effects.paintShot(from, hit?.point ?? to, { color: new scene.fog.color.constructor(colour), size });
          if (hit) splats.landing(hit.point, (paint, way) => {
            if (hit.who) splats.stick(hit.point, hit.out, hit.who, paint.color, size * 0.6);
            else splats.add(hit.point, hit.out, paint.color, size, undefined, way);
            B.effects.splash?.(hit.point, hit.out, paint.color, size);
          });
        },
      };
    }
    return made;
  };

  /**
   * The church's helicopter in the air with two people in it, along its keys ([x, y, z]): it leans into its bends and its
   * nose drops as it gets going. `yaw` turns it another way than it goes; `tilt`: [pitch, roll] added.
   */
  S.heli = (keys, { yaw, tilt = [0, 0], id = 'church', people = ['#d8452f', '#3a6ea5'], ...how } = {}) => {
    const m = B.helis.machines.find((h) => h.spec.id === id), { park } = m.spec;
    const route = keys.length > 1 ? S.route(keys, { soft: 0.8, over: 0.3, ...how }) : null, one = here(Array.isArray(keys[0]) ? keys[0] : keys[0].at);
    let nose = yaw ?? 0;
    const put = (t) => {
      const p = route?.(t) ?? { x: one[0], y: one[1], z: one[2], vx: 0, vz: 0, ax: 0, az: 0 };
      const pace = Math.hypot(p.vx, p.vz);
      nose = yaw ?? (pace > 0.5 ? Math.atan2(-p.vx, -p.vz) : nose);
      const ahead = -Math.sin(nose) * p.ax - Math.cos(nose) * p.az, side = Math.cos(nose) * p.ax - Math.sin(nose) * p.az;
      Object.assign(m.s, { x: p.x, y: p.y, z: p.z, yaw: nose, pitch: Math.atan(ahead / 9.81) + 0.006 * pace + tilt[0], roll: Math.atan(side / 9.81) + tilt[1], vx: 0, vy: 0, vz: 0, ground: false, rotor: 1, coll: 0.5 });
    };
    m.place(one[0], one[1], one[2], nose, 1);
    S.on(put);
    S.lately(() => (put(S.t), m.pose()));
    people.forEach((colour, seat) => B.heliPeople.dummy(m, seat, colour));
    S.back(() => m.place(park.x, park.y, park.z, park.yaw, 0));
    return m;
  };

  /** The car going along its keys ([x, z]), its lamps as the hour asks. Nobody but you is at its wheel, so its glass is dark at night. */
  S.car = (keys, { turn = 0, ...how } = {}) => {
    const car = B.currentCar(), route = S.route(keys, { soft: 0.6, ...how });
    let yaw = null;
    S.on((t) => {
      const p = route(t);
      if (Math.hypot(p.vx, p.vz) > 0.1 || yaw === null) yaw = Math.atan2(-p.vx, -p.vz) + turn;
      car.place(p.x, ground(p.x, p.z), p.z, yaw);
      if (car.lamps) car.lamps.on = 1; // someone drives it: its lamps burn as soon as it is dark
    });
    return car;
  };

  /**
   * Horse `i` (0 brown, 1 chestnut, 2 grey) along its keys; its gait goes by its pace (m/s: 1.6 a walk, 4 a trot, 8 a gallop).
   * `rider`: the name of one of S.players, who sits on it. The game moves it as one that was whistled for, or as someone else's.
   * `fence`: the number of one in the jumping ring (shared/jumping.json): straight at it and over it on the big round, at `pace`
   * (m/s), over its first pole at `over` seconds (the game's); no keys then. That pole lights up before it, as it does for who rides.
   * `look`: the rider made here, sitting on it from the start.
   */
  S.horse = async (i, keys, { rider = null, look, fence, pace = 7.2, over = 1, ...how } = {}) => {
    const H = B.horses, h = H.horses[i], { state, track, called } = h ? { ...h, called: H.called } : {}, route = keys && S.route(keys, how);
    const jumps = fence === undefined ? null : await leaps(fence, pace, over);
    let heading = null;
    const run = () => {
      if (jumps) return jumps.at(S.gone);
      const p = route(S.t), speed = Math.hypot(p.vx, p.vz);
      if (speed > 0.1 || heading === null) heading = Math.atan2(p.vx, p.vz);
      return { x: p.x, z: p.z, heading, speed };
    };
    if (rider) {
      h.state = { ...state, rider };
      h.track = { at: (_, q) => { const p = run(); return ([q[0], q[1], q[2], q[3], q[4]] = [p.x, p.z, p.heading, p.speed, p.jump ?? 0]), true; }, push() {}, clear() {} };
    } else H.called = (j, ms) => (j === i ? run() : called.call(H, j, ms));
    h.y = ground(run().x, run().z);
    S.back(() => Object.assign(h, { state, track }) && (H.called = called));
    if (look) S.players([{ name: rider, look, spot: () => [h.x, h.y, h.z, h.yaw + Math.PI] }]);
    if (jumps) S.lately(() => {
      const left = jumps.up - S.gone; // until it takes off (s); then the light goes
      B.jumping.ring?.shine(jumps.fence.i, false, Math.max(0, Math.min(1, left > 0 ? 1.2 - left : 1 + left * 2)));
    });
    for (let k = 0; k < 60 && !h.fine; k++) {
      await S.pass(0.25); // the finer one comes as you are near
      await S.clock.wait(100);
    }
    return h;
  };

  /** The way of a horse over a fence of the big round: straight, a canter's `pace`, the jump that fits it by the game's own rules. */
  const leaps = async (no, pace, over) => {
    const { takeOff, riseAt } = await import('./shared/jumping.mjs');
    const J = B.jumping, f = J.ride.course.fences.find((q) => q.no === no);
    const small = J.stands;
    J.stands = 1;
    S.back(() => (J.stands = small));
    const jump = takeOff(f.high[1], f.deep[1], pace), up = over - jump.off / pace; // up: when it takes off
    return {
      fence: f, jump, up,
      at: (t) => {
        const d = (t - over) * pace;
        return { x: f.x + f.dx * d, z: f.z + f.dz * d, heading: f.yaw, speed: pace, jump: riseAt(jump, t - up) };
      },
    };
  };

  /**
   * A quad ('quad1', 'quad2') or a mountain bike ('track1' …) on the track in the woods (shared/trail.mjs). It is ridden before the shot
   * by the game's own driving, `from` metres along the `line` ('loop', the bikes' own 'side', the boardwalk 'climb' up to the big ramp, or
   * 'ramp', from its platform's back edge down and off the lip) at no more than `top` m/s, and that ride is
   * played back in the shot, so it leans, flies and lands as it does in the game. people: [{ name, look }], who drives and who
   * sits behind. `lead`: how long into the ride the shot begins (s). Gives back { at(t), log }: where it is, and how the ride went.
   */
  S.trail = async (id, { people, from, line = 'loop', top = 9, speed = top, lead = 1.2 }) => {
    const { trailLine } = await import('./shared/trail.mjs'), big = await import('./shared/bigRamp.mjs');
    const raised = { climb: () => big.climbLine(), ramp: () => ({ long: big.LAND_TO, at: (s) => [...big.onRun(s), ...big.runWay()] }) };
    const L = raised[line]?.() ?? trailLine(line), quad = id.startsWith('quad'), k = quad ? B.carById(id) : B.bikes.byId.get(id), round = L.long;
    for (let i = 0; i < 80 && !k.ready; i++) {
      await S.pass(0.25); // it comes in as you are near
      await S.clock.wait(80);
    }
    if (!k.ready) throw new Error(`no ${id} yet: is the camera near the track?`);
    const spot = (s) => L.at(line === 'loop' ? ((s % round) + round) % round : Math.max(0, Math.min(round, s)));
    const was = { x: k.x, y: k.y, z: k.z, yaw: k.yaw, speed: k.speed, driver: k.driver, passenger: k.passenger, rider: k.rider, track: k.track };
    const [x0, z0, dx0, dz0] = spot(from);
    Object.assign(k, { x: x0, z: z0, y: ground(x0, z0, 60), yaw: Math.atan2(-dx0, -dz0), speed });
    if (quad) Object.assign(k, { vx: dx0 * speed, vz: dz0 * speed, turn: 0, vy: 0, air: false, fresh: true, driver: null }), (k.rig.lastY = NaN);
    else k.springs.rest(), (B.bikes.mounted = id);
    const seconds = S.shot.seconds + lead + 0.5, dt = 1 / 60, ride = [], log = [];
    let s = from;
    for (let t = 0; t <= seconds; t += dt) {
      ride.push([k.x, k.y, k.z, k.yaw, k.steer ?? 0]);
      let best = 1e9, at = s;
      for (let d = -1; d <= 3; d += 0.25) {
        const [x, z] = spot(s + d), e = Math.hypot(x - k.x, z - k.z);
        if (e < best) (best = e), (at = s + d);
      }
      s = at;
      const v = Math.max(1, k.speed), way = (d) => { const [, , dx, dz] = spot(s + d); return Math.atan2(-dx, -dz); }, turn = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
      const [x, z, dx, dz] = spot(s + 1.6 + 0.42 * v), out = (L.bank?.(s + 1.6 + 0.42 * v) ?? 0) * 0.6;
      let most = top; // no faster than the bend ahead takes
      for (let d = 3; d <= Math.max(9, (v * v) / 9 + 6); d += 3) most = Math.min(most, Math.max(3.2, Math.sqrt((L.bank?.(s + d) ? 10 : 6) / Math.max(1e-3, Math.abs(turn(way(d + 3), way(d))) / 3))));
      const err = turn(Math.atan2(-(x - dz * out - k.x), -(z + dx * out - k.z)), k.yaw);
      const keys = { steer: Math.max(-1, Math.min(1, -err * 2.6)), throttle: v < most ? 1 : 0, brake: v > most + 1 ? 0.7 : 0, handbrake: false };
      const hit = quad ? k.drive(dt, keys, []) : B.bikes.ride(dt, keys, []);
      if (quad) k.update(dt, true);
      const over = k.y - ground(k.x, k.z, k.y + 0.5);
      if (hit > 1.5) log.push(`hit ${hit.toFixed(1)} at ${t.toFixed(2)} s`);
      if (Math.round(t * 60) % 6 === 0) log.push([+(t - lead).toFixed(2), +s.toFixed(1), +k.speed.toFixed(1), +over.toFixed(2), +best.toFixed(2)].join(' '));
    }
    if (!quad) B.bikes.mounted = null;
    const at = (t) => {
      const i = Math.max(0, Math.min(ride.length - 1.001, (t + lead) * 60)), a = ride[Math.floor(i)], b = ride[Math.floor(i) + 1], f = i % 1;
      return a.map((v, j) => v + (j === 3 ? Math.atan2(Math.sin(b[3] - v), Math.cos(b[3] - v)) : b[j] - v) * f);
    };
    const sits = () => at(S.gone).slice(0, 4);
    S.players(people.map((p) => ({ ...p, spot: sits })));
    k.track = { at: (_, q) => (at(S.gone).forEach((v, j) => (j < q.length || j < 4) && (q[j] = v)), true), push() {}, clear() {}, shown: null };
    const [x, y, z, yaw] = at(S.gone);
    Object.assign(k, { x, y, z, yaw, fresh: true }, quad ? { driver: people[0].name, passenger: people[1]?.name ?? null } : { rider: people[0].name });
    if (quad) k.rig.lastY = NaN;
    else k.springs.rest();
    S.back(() => {
      Object.assign(k, was, { fresh: true });
      k.track.clear();
      if (quad) k.rig.lastY = NaN;
      else k.springs.rest();
    });
    return { at, log, ride };
  };

  /** The party on in the Sparrenhof's hall, `at` seconds into it (its band plays; the ball's light goes round). The camera is in the hall. */
  S.party = async (at = 17) => {
    const k = () => B.toys().play.tables.get('sparrenhof-party');
    for (let i = 0; i < 60 && !k()?.ours; i++) {
      await S.pass(0.5);
      await S.clock.wait(60);
    }
    if (!k()?.ours) throw new Error('no party: its switch is not made yet, is the camera in the hall?');
    k().since = S.clock.now() / 1000 - at;
    S.back(() => (k().since = null));
  };

  /** The one with the drinks in the hall's crowd (world/lanCrowd.ts) stands at a stop of the round, `n` in lan_hall_places.json, out of the aisle. */
  S.drinks = async (n = 3) => {
    const crowd = () => B.lan()?.party?.crowd;
    for (let i = 0; i < 60 && !crowd(); i++) {
      await S.pass(0.25); // they come in as you are near
      await S.clock.wait(60);
    }
    const C = crowd(), p = C?.people.find((q) => q.role === 'walk'), at = C?.way[n], next = C?.way[(n + 1) % C.way.length];
    if (!p) throw new Error('nobody in the hall yet: is the camera in it?');
    Object.assign(p.e, { x: at.x, z: at.z, yaw: Math.atan2(at.x - next.x, at.z - next.z) });
    C.to = (n + 1) % C.way.length;
    C.stands = 120;
    S.back(() => (C.stands = 1));
  };

  /**
   * What the big screen in the hall beside the school says (world/lanScreens.ts). `count: false` leaves the countdown's tile out and
   * the rest where it is: a film stays online for weeks, and a number of days is right on one of them.
   */
  S.screens = async ({ count = true } = {}) => {
    const party = () => B.lan()?.party;
    for (let i = 0; i < 60 && !party()?.screens; i++) {
      await S.pass(0.25); // they come as you are near
      await S.clock.wait(60);
    }
    const p = party(), s = p?.screens;
    if (!s) throw new Error('no screens in the hall yet: is the camera in it?');
    delete s.say; // the game's own again
    if (!count) {
      const say = s.say;
      s.say = (words) => say.call(s, { ...words, count: '', unit: '' });
      S.back(() => (delete s.say, p.say()));
    }
    p.say();
  };

  /** The game that stands there (shared/toy_places.json), once its own parts are made: the camera has to be near it. */
  const table = async (id) => {
    const got = () => B.toys()?.play.tables.get(id);
    for (let i = 0; i < 60 && !got(); i++) {
      await S.pass(0.25);
      await S.clock.wait(60);
    }
    if (!got()) throw new Error(`no ${id} here: is the camera near it?`);
    return got();
  };
  /**
   * Two at the darts ('keet' or 'sparrenhof'), as the server would tell of them. who: [player, player] (as S.players has them;
   * the first stands at the line), throws: [[t, x, y], …], where each dart lands (mm from the bull).
   */
  S.darts = async (id, who, throws) => {
    const t = await table(id), { b } = t, game = new t.game.constructor(), ahead = [-Math.sin(b.yaw), -Math.cos(b.yaw)], side = [Math.cos(b.yaw), -Math.sin(b.yaw)];
    const spot = (back, aside) => [b.x - ahead[0] * (LINE + back) + side[0] * aside, b.floor, b.z - ahead[1] * (LINE + back) + side[1] * aside];
    const made = S.players(who.map((p, i) => ({ yaw: b.yaw, spot: i ? spot(p.back ?? 0.5, p.aside ?? 0.8) : spot(0, 0), ...p })));
    for (const p of who) game.join(p.name);
    t.hear({ s: game.state() });
    const left = [...throws];
    S.on((now) => {
      while (left.length && now >= left[0][0]) {
        const [, x, y] = left.shift();
        game.throw(who[0].name, x, y, 0);
        t.hear({ s: game.state(), e: [who[0].name, x, y] });
      }
    });
    S.back(() => t.hear({ s: new t.game.constructor().state() }));
    return made;
  };
  /** Two at the pool table ('keet-pool'). who: as above, each with its own place; shot: { t, x, y (the way it goes, on the table), v (m/s), top }. */
  S.pool = async (id, who, shot) => {
    const t = await table(id), { b } = t, game = new t.game.constructor(shot.seed ?? 3);
    const made = S.players(who.map((p) => ({ ...p, spot: [b.x + p.stand[0], b.floor, b.z + p.stand[1]] })));
    for (const p of who) game.join(p.name);
    t.hear({ s: game.state() });
    let done = false;
    S.on((now) => {
      if (done || now < shot.t) return;
      done = true;
      const s = { x: shot.x, y: shot.y, v: shot.v, top: shot.top ?? 0 };
      game.shoot(who[0].name, s, 0);
      t.hear({ s: game.state(), e: [who[0].name, Math.round(s.x * 1e4), Math.round(s.y * 1e4), Math.round(s.v * 100), Math.round(s.top * 100)] });
    });
    S.back(() => t.hear({ s: new t.game.constructor().state() }));
    return made;
  };

  /** The fog of a Zombies game, so far in (0 to 1). */
  S.mist = (k) => {
    S.lately(() => (three.weather.mist = k));
    S.on(() => (three.weather.mist = k));
    S.back(() => (three.weather.mist = 0));
  };

  /** The torch on a gun, held at the camera: how strong (1: as in the game), its half angle (radians; 0.4 in the game), and how far it swings. */
  S.torch = (power = 1, wide = 0.4, swing = 0) => {
    const light = scene.children.find((c) => c.isSpotLight && c.distance === 46), angle = light.angle, ahead = eye.position.clone();
    S.lately((t) => {
      eye.getWorldDirection(ahead);
      light.position.copy(eye.position).addScaledVector(ahead, 0.25).y -= 0.12;
      ahead.x += swing * Math.sin(t * 1.9);
      ahead.y += swing * 0.5 * Math.sin(t * 1.3 + 1);
      light.target.position.copy(light.position).addScaledVector(ahead, 12);
      light.updateMatrixWorld();
      light.target.updateMatrixWorld();
      Object.assign(light, { intensity: 4.5 * power, angle: wide });
    });
    S.back(() => (light.angle = angle));
    return light;
  };

  /**
   * The names on the two cafés' boards left off (a shot's `names: false`): a film that is shown elsewhere is no advertisement for
   * them. Each board: the middle of its letters [x, z] and the way it faces. Letters are small flat triangles in the houses' trim
   * (tools/town/town.py lettering).
   */
  const BOARDS = [[551.258, -756.388, -0.98568, -0.16864], [556.806, -758.825, 0.16987, -0.98547], [539.359, -725.041, 0.13091, -0.99139]];
  S.nameless = () => {
    let gone = 0;
    scene.traverse((m) => {
      if (m.name !== 'near_trim') return;
      const { index, attributes } = m.geometry, own = index.array.slice(), v = [0, 1, 2].map(() => eye.position.clone());
      for (let i = 0; i < own.length; i += 3) {
        v.forEach((p, k) => p.fromBufferAttribute(attributes.position, own[i + k]).applyMatrix4(m.matrixWorld));
        if (v.some((p, k) => p.distanceTo(v[(k + 1) % 3]) > 0.2)) continue;
        if (!BOARDS.some(([x, z, ox, oz]) => v.every((p) => Math.hypot(p.x - x, p.z - z) < 1.5 && Math.abs((p.x - x) * ox + (p.z - z) * oz) < 0.012))) continue;
        index.array.fill(own[i], i, i + 3);
        gone++;
      }
      index.needsUpdate = true;
      S.back(() => (index.array.set(own), (index.needsUpdate = true)));
    });
    return gone;
  };

  /** Zombies on their way: [kind (0 to 4; 4 the big one), [x, z] or keys of a way, yaw or null (the way they go), clip or null (by their pace)]. */
  S.zombies = async (list) => {
    const Z = B.zombies, clips = new Map(), own = Z.clipFor;
    const clear = () => [...Z.zs.keys()].forEach((id) => Z.remove(id));
    clear();
    Z.clipFor = (z) => clips.get(z.id) ?? own.call(Z, z);
    S.back(() => (clear(), (Z.clipFor = own)));
    list.forEach(([kind, where, yaw = null, clip = null, time], i) => {
      const goes = Array.isArray(where[0]) ? S.route(where) : null, one = goes ? null : here(where);
      const at = () => goes?.(S.t) ?? { x: one[0], z: one[2], vx: 0, vz: 0 };
      const p = at(), id = 1000 + i * 4 + (i % 4), floor = ground(p.x, p.z);
      const z = Z.make({ id, kind, x: p.x, z: p.z, yaw: yaw ?? 0, act: 'walk', hp: 50, y: floor });
      let faces = yaw ?? 0;
      const track = { at: (_, q) => {
        const n = at();
        if (yaw === null && Math.hypot(n.vx, n.vz) > 0.05) faces = Math.atan2(n.vx, n.vz);
        return ([q[0], q[1], q[2], q[3]] = [n.x, n.z, faces, floor]), true;
      }, push() {}, clear() {} };
      Object.assign(z, { fade: 1, time: time ?? i * 0.37, track, seen: Infinity });
      Z.zs.set(id, z);
      if (clip && Z.kinds[kind].rigs[0].clips.has(clip)) clips.set(id, clip);
    });
    for (let i = 0; i < 40 && !Z.worn; i++) {
      await S.pass(0.1);
      await S.clock.wait(150);
    }
  };

  /**
   * What players set down in the Zombies game: { turret: [x, z], yaw } or { stakes: [x, z], yaw, half (m each side), up (how many still
   * stand) }. A turret shoots as in the game, every 0.3 s, at the nearest of S.zombies that is before it.
   */
  S.gear = async (list) => {
    const R = B.rewards, Z = B.zombies, stakes = [], turrets = [], last = new Map();
    list.forEach(({ turret, stakes: row, yaw = 0, half = 0.9, up = 5 }, i) => {
      const at = here(turret ?? row), y = ground(at[0], at[2]);
      if (turret) turrets.push([900 + i, at[0], y, at[2], yaw, '']);
      else stakes.push([900 + i, at[0], y, at[2], yaw, -half, half, up, '']);
    });
    S.keep = [...S.keep, 'rewards']; // they are among the game's marks, which a film leaves out
    S.back(() => (R.setStakes([]), R.setTurrets([], true)));
    R.setStakes(stakes);
    R.setTurrets(turrets);
    for (let i = 0; i < 60 && R.gear?.fine() && !R.view; i++) {
      await S.pass(0.1);
      await S.clock.wait(150);
    }
    await S.pass(2.5); // unfolded, and looking round
    S.on((t) => turrets.forEach(([id, x, , z, yaw], i) => {
      const turn = Math.floor((t + 9) / 0.3 + i * 0.37);
      if (last.get(id) === turn) return;
      last.set(id, turn);
      const near = [...Z.zs.values()].map((q) => ({ id: q.id, d: Math.hypot(q.x - x, q.z - z), off: Math.abs(wrap(Math.atan2(-(q.x - x), -(q.z - z)) - yaw)) })).filter((q) => q.d < 16 && q.off < 1.2).sort((a, b) => a.d - b.d)[0];
      const at = near && Z.chest(near.id), muzzle = at && R.fire(id, at, 80);
      if (muzzle) B.effects.zombieHit(at, at.clone().sub(muzzle).normalize());
    }));
  };

  /** Paint left by a paintball fight: [across, down (0 to 1 of the shot's first picture), colour, size (m)], on whatever is seen there. */
  S.paint = (list) => {
    const { splats, ray } = B.effects, Colour = scene.fog.color.constructor;
    for (const [across, down, colour, size = 0.35] of list) {
      ray.setFromCamera({ x: across * 2 - 1, y: 1 - down * 2 }, eye);
      const hit = struck(ray);
      if (hit?.who) splats.stick(hit.point, hit.out, hit.who, new Colour(colour), size * 0.6);
      else if (hit) splats.add(hit.point, hit.out, new Colour(colour), size, undefined, ray.ray.direction);
    }
  };
  /** What a ray meets first of all that is drawn: where, which way that faces, and the player it is on (or none). */
  function struck(ray) {
    const drawn = (o) => {
      for (let k = o; k; k = k.parent) if (!k.visible || k.userData.ignoreRay) return false;
      return o.material?.visible !== false && !!o.material?.colorWrite;
    };
    ray.far = 60;
    const hit = ray.intersectObjects(scene.children, true).find((h) => h.face && drawn(h.object));
    if (!hit) return null;
    const turn = hit.object.matrixWorld.clone();
    if (hit.instanceId !== undefined) {
      const own = turn.clone();
      hit.object.getMatrixAt(hit.instanceId, own);
      turn.multiply(own);
    }
    const out = hit.face.normal.clone().transformDirection(turn);
    if (out.dot(ray.ray.direction) > 0) out.negate();
    let who = hit.object;
    while (who && who.userData.player === undefined) who = who.parent;
    return { point: hit.point, out, who };
  }

  /** A door on its way open or shut (its own time), by the id world/doors.ts has. */
  S.door = (id, open = true) => {
    const was = B.doors.isOpen?.(id) ?? false;
    B.doors.set(id, open);
    S.back(() => B.doors.set(id, was));
  };

  S.wrap = wrap;
}
