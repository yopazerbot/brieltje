// What you do yourself in a shot: the page's own player, moved by the game's own rules as if keys were held (props.mjs puts
// others there). So a run, a turn, a drop or a drive is what a player gets. A shot's `js` calls these as stage.x; stage.mjs
// loads this. All of it goes by the page's own clock and is put back after the shot.
//
//   stage.me({ at, yaw, armed })        you on foot, seen from outside: the shot's camera goes its own way
//   stage.holds([[0, { moveY: 1 }], …]) the keys you hold, from each second of the shot on (none before the first)
//   stage.drops({ at, yaw, from, keys }) you jump, `from` seconds into the shot, to come down at `at`
//   stage.drives(keys, { pace })        you at the wheel of the car you came with, along places on a road
//   stage.pedals(id, { line, from })    you on a mountain bike on the track in the woods, or on its big ramp; or along a road, its `line` places
//   stage.flies(keys, { … })            you at the stick of the church's helicopter, along places in the air
//   stage.rides()                       the camera goes along with you: its places are from your feet (the shot's `ride`: where that
//                                       is at first, [x, y, z], so that the page fetches what is there)
//   stage.follows()                     the camera behind you as you pedal along a road, and round its bends with you: its places are
//                                       [right of you, up from the road, behind you]
//   stage.own({ lens, tip })            the camera is your own eyes, as the game places them; the lens is the shot's
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), within = (v, a, b) => Math.max(a, Math.min(b, v));

export function me(S, B) {
  const ground = (x, z, y = 60) => B.world.groundAt(x, z, y, 0).y;
  const here = ([a, b, c]) => (c === undefined ? S.place([a, 0, b]) : S.place([a, b, c]));

  /** From here on the camera no longer takes you along: you go your own way (stage.mjs stand). */
  const loose = () => {
    if (S.free) return;
    S.free = true;
    S.back(() => ((S.free = false), B.hold(null)));
  };

  /**
   * What begins at second `from` has to begin within the shot's run-up: the page waits just before that until all is in, for as long
   * as it takes, and whoever is on their way by then gets further one time than another.
   */
  const inTime = (what, from) => {
    if (from <= S.t) throw new Error(`${what} begins at ${from} s, and the shot's run-up at ${S.t} s: give it a longer \`runUp\``);
  };

  S.holds = (list) => {
    loose();
    if (list[0]) inTime('holds', list[0][0]);
    const at = typeof list === 'function' ? list : (t) => list.reduce((now, [from, keys]) => (t >= from ? keys : now), null);
    S.on((t) => B.hold(at(t) ?? {}));
  };

  S.me = ({ at, yaw = 0, armed = false }) => {
    loose();
    const [x, , z] = here(at);
    B.player.flying = false;
    B.teleport(x, z, ground(x, z) + 0.02, yaw, 0);
    const was = B.weapon.enabled;
    B.weapon.enabled = armed;
    if (!B.footCam.third) B.footCam.press(false);
    S.back(() => {
      B.weapon.enabled = was;
      if (B.footCam.third) B.footCam.press(false);
      B.player.flying = true;
    });
    return B.player;
  };

  /**
   * Out of the air onto `at`, facing `yaw`: the drop's own height over it. `from`: at which second of the shot you step out (before
   * its start: with `runUp` that part goes by unseen). keys: as for holds, from there on.
   */
  S.drops = ({ at, yaw = 0, from = 0, keys = [], low = false }) => {
    loose();
    inTime('drops', from);
    const [x, , z] = here(at);
    let begun = false;
    if (!B.footCam.third) B.footCam.press(false); // once down: seen from outside, as before
    S.on((t) => {
      if (begun || t < from) return;
      begun = true;
      B.player.flying = false;
      B.beginDrop({ x, z, yaw }, low ? { low: 1 } : undefined);
    });
    S.holds(keys);
    S.back(() => {
      B.player.cutAway();
      B.dropView.end?.();
      if (B.footCam.third) B.footCam.press(false);
      B.player.flying = true;
    });
  };

  /** The camera's places are [right of you (east), up from your feet, south] and go along with you; what it looks at too. */
  S.rides = (of = () => B.player) => {
    S.carried = () => {
      const p = of();
      return [p.x, p.feet ?? p.y, p.z];
    };
    S.back(() => (S.carried = null));
    return S.carried;
  };

  /**
   * The camera's places are [right of you, up from the road, behind you] as you pedal along a road, and turn with it: behind you, round every
   * bend. They go by the road's own line, not by your pushes and leans on it, so the camera is as calm as the road is.
   */
  S.follows = () => {
    if (!S.along) throw new Error('nobody on a road to follow: stage.pedals with places for its `line` goes first');
    S.carried = S.along;
    S.back(() => (S.carried = null));
  };

  S.own = ({ lens = 18, tip = 0, side = 0 } = {}) => {
    loose();
    S.eyes = { lens, tip, side };
    S.back(() => (S.eyes = null));
  };

  /** The keys that keep a wheel on a line: `k` { x, z, yaw, speed }, `at(s)` → [x, z, dx, dz], `s` how far along it; gives { s, keys }. */
  const steers = (k, at, s, { pace, look = [1.6, 0.42], hard = 2.6, bends = 6 }) => {
    let best = 1e9, now = s;
    for (let d = -1; d <= 3; d += 0.25) {
      const [x, z] = at(s + d), e = Math.hypot(x - k.x, z - k.z);
      if (e < best) (best = e), (now = s + d);
    }
    const v = Math.max(1, Math.abs(k.speed)), way = (d) => { const [, , dx, dz] = at(now + d); return Math.atan2(-dx, -dz); };
    let most = pace; // no faster than the bend ahead takes
    for (let d = 3; d <= Math.max(9, (v * v) / 9 + 6); d += 3) most = Math.min(most, Math.max(3.2, Math.sqrt(bends / Math.max(1e-3, Math.abs(wrap(way(d + 3) - way(d))) / 3))));
    const [x, z] = at(now + look[0] + look[1] * v), err = wrap(Math.atan2(-(x - k.x), -(z - k.z)) - k.yaw);
    return { s: now, off: best, keys: { steer: within(-err * hard, -1, 1), throttle: within((most - v) * 0.8 + 0.12, 0, 1), brake: v > most + 1 ? within((v - most - 1) * 0.4, 0, 0.8) : 0 } };
  };
  /** A line through places on the ground, by its metres (`long` in all): at(s) → [x, z, dx, dz]. */
  const lineOf = (keys) => {
    const P = keys.map((k) => here(k)), D = [0];
    for (let i = 1; i < P.length; i++) D.push(D[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][2] - P[i - 1][2]));
    return Object.assign((s) => {
      let i = 1;
      while (i < P.length - 1 && s > D[i]) i++;
      const a = P[i - 1], b = P[i], f = (s - D[i - 1]) / (D[i] - D[i - 1]), dx = (b[0] - a[0]) / (D[i] - D[i - 1]), dz = (b[2] - a[2]) / (D[i] - D[i - 1]);
      return [a[0] + (b[0] - a[0]) * f, a[2] + (b[2] - a[2]) * f, dx, dz];
    }, { long: D.at(-1) });
  };
  /**
   * A road through `keys`, places on its middle, as one rides it: { long, at(s) → [x, z, dx, dz], up(s) }, `aside` metres to the right of them,
   * every corner spread over `round` metres to either side and more; `up`: the height of the road, its slabs and seams evened out.
   */
  const roadOf = (keys, aside = 0, round = 6) => {
    const line = lineOf(keys), by = 0.5, n = Math.ceil(line.long / by) + 1;
    const spread = (of, over) => {
      const far = Math.ceil((over * 3) / by), part = Array.from({ length: far * 2 + 1 }, (_, i) => Math.exp(-((((i - far) * by) / over) ** 2) / 2)), whole = part.reduce((a, w) => a + w);
      const rows = Array.from({ length: n + far * 2 }, (_, i) => of((i - far) * by));
      return Array.from({ length: n }, (_, i) => rows[0].map((_, c) => part.reduce((sum, w, k) => sum + w * rows[i + k][c], 0) / whole));
    };
    const read = (rows) => (s) => {
      const i = within(Math.floor(s / by), 0, n - 2), f = s / by - i;
      return rows[i].map((v, c) => v + (rows[i + 1][c] - v) * f);
    };
    const mid = read(spread(line, round));
    const at = (s) => {
      const [x, z, a, b] = mid(s), l = Math.hypot(a, b), dx = a / l, dz = b / l;
      return [x - dz * aside, z + dx * aside, dx, dz];
    };
    const high = read(spread((s) => { const [x, z] = at(within(s, 0, line.long)); return [ground(x, z)]; }, 4));
    return { long: line.long, at, up: (s) => high(s)[0] };
  };

  /**
   * At the wheel along `keys` (places on the lane's middle), driven by the game's own driving at `pace` m/s from `from` (s of the
   * shot; before its start with `runUp`). `at`: metres along them where the car stands until then. `seat`: from the seat, or filmed from outside.
   */
  S.drives = async (keys, { pace = 9, from = 0, at = 0, seat = true } = {}) => {
    loose();
    inTime('drives', from);
    const car = B.currentCar(), line = lineOf(keys), [x, z, dx, dz] = line(at), yaw = Math.atan2(-dx, -dz), was = [car.x, car.y, car.z, car.yaw];
    car.place(x, ground(x, z), z, yaw);
    B.player.flying = false;
    B.teleport(x + 1.5, z, ground(x + 1.5, z) + 0.02, yaw, 0);
    B.getIn();
    B.hold({ brake: 1 });
    for (let i = 0; i < 60 && !(B.cockpit && B.driving()); i++) await S.pass(0.2), await S.clock.wait(60);
    if (!B.driving()) throw new Error('not in the car');
    if (B.cockpit.on !== seat) B.cockpit.toggle();
    for (let i = 0; i < 80 && seat && !B.cockpit.sat; i++) await S.pass(0.2), await S.clock.wait(60); // its cabin comes in as you get in
    if (seat && !B.cockpit.sat) throw new Error('no cabin yet');
    let s = at;
    S.on((t) => {
      if (t < from) return B.hold({ brake: 1 });
      const now = steers(car, line, s, { pace, look: [3, 0.55], hard: 1.7, bends: 4 });
      s = now.s;
      B.hold(now.keys);
    });
    S.back(() => {
      if (B.cockpit.on) B.cockpit.toggle();
      B.getOut();
      car.place(...was);
      B.player.flying = true;
    });
    return car;
  };

  /**
   * On mountain bike `id` on the track in the woods, by the game's own riding: `line` as for stage.trail ('ramp': from the big ramp's
   * platform down and off its lip), `from` metres along it, at no more than `top` m/s, setting off at second `go` of the shot.
   *
   * Along a road: `line` are places on its middle, [[x, z], …], and you ride `aside` metres to the right of it, from second `go` on at the pace
   * `top` itself, to the metre (or at what gives it at each second of the shot: (t) => 9 + 0.2 * Math.sin(t)), your legs going round uphill as well.
   */
  S.pedals = async (id, { line = 'side', from = 0, top = 9, speed = 0, go = 0, aside = 0 } = {}) => {
    loose();
    inTime('pedals', go);
    const road = Array.isArray(line) ? roadOf(line, aside) : null, pace = typeof top === 'function' ? top : () => top;
    const { trailLine, trailAt } = await import('./shared/trail.mjs'), big = await import('./shared/bigRamp.mjs');
    // Past the big ramp's landing the way goes on along the line of the track it comes out on.
    const off = () => { const [x, z] = big.onRun(big.LAND_TO), a = trailAt(x, z), next = trailLine(a.line === 'land' ? 'back' : a.line), from = a.line === 'land' ? 0 : a.s; return { long: big.LAND_TO + next.long - from, at: (s) => (s < big.LAND_TO ? [...big.onRun(s), ...big.runWay()] : next.at(from + s - big.LAND_TO)) }; };
    const raised = { climb: () => big.climbLine(), ramp: off }, L = road ?? raised[line]?.() ?? trailLine(line);
    const k = B.bikes.byId.get(id), way = (s) => L.at(within(s, 0, L.long)), [x, z, dx, dz] = way(from), yaw = Math.atan2(-dx, -dz);
    for (let i = 0; i < 80 && !k.ready; i++) await S.pass(0.25), await S.clock.wait(80);
    if (!k.ready) throw new Error(`no ${id} yet: is the camera near the track?`);
    const was = { x: k.x, y: k.y, z: k.z, yaw: k.yaw };
    const stand = () => (Object.assign(k, { x, z, y: ground(x, z, 60), yaw, speed: 0 }), k.springs?.rest());
    B.player.flying = false;
    B.teleport(x + 0.8, z, ground(x + 0.8, z, 60) + 0.02, yaw, 0);
    stand();
    B.getOnBike(id);
    for (let i = 0; i < 40 && B.bikes.mounted !== id; i++) await S.pass(0.2);
    if (B.bikes.mounted !== id) throw new Error(`not on ${id}`);
    B.bikes.eyes = !!S.eyes;
    let s = from, gone = false, due = from; // due: where on the road you have to be by now
    if (road) S.along = () => {
      const [x, z] = way(due), [ax, az] = way(due - 4), [bx, bz] = way(due + 8);
      return [x, road.up(due), z, Math.atan2(ax - bx, az - bz)];
    };
    // The game's legs stop where a hill is too much for the pace: here they don't.
    const { kind } = k, own = { pedal: kind.pedal, sprint: kind.sprint };
    if (road) Object.assign(kind, { pedal: 30, sprint: { ...kind.sprint, top: 30 } });
    await S.pass(3); // in the saddle
    S.on((t, dt) => {
      if (t < go) return stand(), B.hold({ brake: 1 });
      if (!gone) (gone = true), (k.speed = speed);
      const now = steers(k, way, s, { pace: pace(t), bends: 9 });
      s = now.s;
      if (!road) return B.hold({ throttle: now.keys.throttle, brake: now.keys.brake, moveX: now.keys.steer });
      const [x, z, dx, dz] = way(due);
      k.speed = pace(t) + 1.5 * ((x - k.x) * dx + (z - k.z) * dz); // it makes up what it lost setting off: give it some seconds before the shot
      due += pace(t) * dt;
      B.hold({ throttle: 1, moveX: now.keys.steer });
    });
    S.back(() => {
      Object.assign(kind, own);
      S.along = null;
      B.bikes.eyes = false;
      B.bikes.dismount?.();
      Object.assign(k, was, { speed: 0 });
      k.springs?.rest();
      B.player.flying = true;
    });
    return k;
  };

  /** At the stick of the church's helicopter, along its keys ([x, y, z]) as stage.heli has them; its panel reads that flight. */
  S.flies = async (keys, { yaw, tilt = [0, 0], id = 'church', seat = true, ...how } = {}) => {
    loose();
    const m = B.helis.machines.find((h) => h.spec.id === id), { park } = m.spec, route = S.route(keys, { soft: 0.8, over: 0.3, ...how });
    let nose = yaw ?? 0;
    const put = (t) => {
      const h = 0.04, p = route(t), up = (route(t + h).y - route(t - h).y) / (2 * h), pace = Math.hypot(p.vx, p.vz);
      nose = yaw ?? (pace > 0.5 ? Math.atan2(-p.vx, -p.vz) : nose);
      const ahead = -Math.sin(nose) * p.ax - Math.cos(nose) * p.az, side = Math.cos(nose) * p.ax - Math.sin(nose) * p.az;
      Object.assign(m.s, { x: p.x, y: p.y, z: p.z, yaw: nose, pitch: Math.atan(ahead / 9.81) + 0.006 * pace + tilt[0], roll: Math.atan(side / 9.81) + tilt[1], vx: p.vx, vy: up, vz: p.vz, ground: false, rotor: 1, coll: 0.55 });
    };
    m.place(...here(Array.isArray(keys[0]) ? keys[0] : keys[0].at), nose, 1);
    m.fly = () => (put(S.t), m.pose(), 0);
    B.helis.board(m);
    if ((m.view === 'cockpit') !== seat) m.switchView();
    put(S.t);
    for (let i = 0; i < 80 && seat && !B.heliCabin?.ready; i++) await S.pass(0.2), await S.clock.wait(60);
    S.back(() => {
      delete m.fly;
      if (m.view === 'cockpit') m.switchView();
      B.helis.leaveNow?.(true);
      m.place(park.x, park.y, park.z, park.yaw, 0);
      B.player.flying = true;
    });
    return m;
  };
}
