// The Brook Spirit's fight picture by picture, for tools/dev/spirit_shots.mjs --show: asleep, waking, each attack a second
// before it lands and as it lands, a hit, an arm gone limp, its light open and shut, its end; in every weather asked for.
// The page plays Action. Nothing hurts you meanwhile, and one kind of attack at a time is all it knows (its numbers are
// copied for that; the rules stay as they are).
//
//   show(b, { shot, log, moods: ['sunny'], what: ALL, wait: 13 })    b: a page of cdp.mjs with the game started
//   shot(name): takes the picture; wait: seconds a weather gets to come in (snow twice that)
export const ALL = ['asleep', 'wake', 'slam', 'throw', 'roots', 'wave', 'rain', 'charge', 'hit', 'open', 'end'];

/** Which attack in which phase, and from how far it is looked at (m). */
const ATTACKS = [['slam', 1, 7.5], ['throw', 1, 12], ['roots', 3, 12], ['wave', 2, 13], ['rain', 2, 12], ['charge', 3, 13]];

const PAGE = `(() => {
  const F = briel.spirit.fight, D = F.d, B = briel;
  const S = (window.__show = {});
  const hurt = F.host.hurt, awake = setInterval(() => { F.sim.lastDamage = F.clock; }, 100);
  F.host.hurt = () => {};
  S.done = () => { clearInterval(awake); F.host.hurt = hurt; B.spirit.reset(); };
  S.eye = (x, z, at) => { const f = B.world.groundAt(x, z, -4, 0).y, dx = at[0] - x, dy = at[1] - f - 1.65, dz = at[2] - z; B.teleport(x, z, f, Math.atan2(-dx, -dz) - 0.16, Math.atan2(dy, Math.hypot(dx, dz))); };
  /** m its feet hang over where they should stand (nothing floats). */
  S.gap = () => {
    const look = F.look, pose = look.pose;
    let most = 0;
    for (const f of pose.gait.feet) {
      const l = pose.limbs[f.arm];
      if (l.bones[3] >= 0 || f.arm % 2 === 0 || f.t < 1 || F.sim.mode !== 'fight') continue;
      const q = look.body.localToWorld(pose.at[l.bones[2]].clone().sub(l.end).add(l.sole));
      most = Math.max(most, q.y - f.at.y);
    }
    return +most.toFixed(2);
  };
  S.turn = () => { S.eye(B.player.x, B.player.z, S.at()); return true; };
  S.at = () => { const p = F.look.group.position; return [p.x, p.y, p.z]; };
  /** From about r m off it, inside the grove, no trunk between (and one behind you: tree, for what runs at you). */
  S.look = (r, tree) => {
    const p = S.at(), home = Math.atan2(D.grove.x - p[0], D.grove.z - p[2]);
    for (const far of [r, r * 0.8, r * 1.2]) for (let k = 0; k < 40; k++) {
      const a = home + Math.ceil(k / 2) * 0.157 * (k % 2 ? 1 : -1), x = p[0] + Math.sin(a) * far, z = p[2] + Math.cos(a) * far;
      if (Math.hypot(x - D.grove.x, z - D.grove.z) > D.grove.leash - 2) continue;
      const free = F.trunks.every((t) => { const dx = p[0] - x, dz = p[2] - z, u = Math.max(0, Math.min(1, ((t.x - x) * dx + (t.z - z) * dz) / (dx * dx + dz * dz))); return Math.hypot(x + dx * u - t.x, z + dz * u - t.z) > t.r + 1.1; });
      const behind = !tree || F.trunks.some((t) => { const u = ((t.x - p[0]) * Math.sin(a) + (t.z - p[2]) * Math.cos(a)); return u > far + 1 && u < 17 && Math.hypot(p[0] + Math.sin(a) * u - t.x, p[2] + Math.cos(a) * u - t.z) < 0.5; });
      if (free && behind) { S.eye(x, z, p); return true; }
    }
    if (tree) return S.look(r);
    S.eye(p[0] + r, p[2], p);
    return false;
  };
  /** The wave comes from the brook alone: there it stands, as soon as it does nothing else. */
  S.toBrook = () => { const s = F.sim; if (s.act !== 'idle') return false; Object.assign(s, { node: -1, path: [], x: D.rest.x, y: D.rest.y + D.up, z: D.rest.z, last: '' }); return true; };
  /** In this phase, and this is all it does. */
  S.only = (kind, phase) => {
    const d = structuredClone(D), s = F.sim;
    if (kind !== 'slam') d.attacks.slam.range = -1;
    d.attacks.wave.phase = kind === 'wave' ? 1 : 9;
    d.attacks.wave.chance = 1;
    d.attacks.charge.phase = d.attacks.roots.phase = d.attacks.pools.phase = 1;
    d.phases.likes = [1, 2, 3].map(() => ({ [kind]: 1 }));
    d.phases.sinkEvery = [0, 0, 0];
    Object.assign(s, { d, phase, shells: 2, hp: s.max * [1, 0.6, 0.3][phase - 1] });
  };
  return true;
})()`;

export async function show(b, { shot, log = console.log, moods = ['sunny'], what = ALL, wait: comes = 13 }) {
  const ev = (s) => b.evaluate(s, false);
  const until = async (cond, ms = 25000) => {
    for (const t0 = Date.now(); Date.now() - t0 < ms; await b.sleep(40)) if (await ev(cond)) return true;
    log('  waited in vain for', cond);
    return false;
  };
  const F = 'briel.spirit.fight';
  /** The picture with the fight's own clock held. */
  const still = async (name) => {
    await ev('briel.spirit.hold(true)');
    const gap = await ev('__show.gap()');
    if (gap > 0.12) log(`  FLOATS ${name}: a foot hangs ${gap} m over the ground`);
    await shot(name);
    await ev('briel.spirit.hold(false)');
  };
  const asleep = [-79.4, -6.3, 498];
  await ev(PAGE);
  await ev(`__show.eye(-46, 466, ${JSON.stringify(asleep)})`);
  await until(`!!${F}.look`, 60000);
  for (const mood of moods) {
    const has = (k) => what.includes(k);
    await ev(`briel.three.weather.setSolo(${JSON.stringify(mood)})`);
    await ev('briel.spirit.reset()');
    await ev(`__show.eye(-46, 466, ${JSON.stringify(asleep)})`);
    await b.sleep(comes * 1000 * (mood === 'snow' ? 2 : 1));
    if (has('asleep')) {
      // As somebody without a gun sees it who walks past: it sleeps on while its clock is held.
      await ev('briel.spirit.hold(true)');
      for (const [name, x, z] of [['asleep', -68.1, 502.1], ['asleep-far', -56.5, 506]]) {
        await ev(`__show.eye(${x}, ${z}, ${JSON.stringify(asleep)})`);
        await b.sleep(1200);
        await shot(`${mood}-${name}`);
      }
      await ev('briel.spirit.hold(false)');
    }
    await ev(`__show.eye(-68.1, 502.1, ${JSON.stringify(asleep)})`);
    await until(`${F}.sim.mode === 'fight'`, 9000);
    if (has('wake')) for (const s of [0.9, 1.8, 2.8]) {
      await until(`${F}.clock - ${F}.sim.woke > ${s * 1000}`, 6000);
      await shot(`${mood}-wake-${s}`);
    }
    for (const [kind, phase, far] of ATTACKS) {
      if (!has(kind)) continue;
      await ev(`__show.only('${kind}', ${phase})`);
      if (kind === 'wave') await until('__show.toBrook()');
      await ev(`__show.look(${far}, ${kind === 'charge'})`);
      if (!(await until(`${F}.sim.act === '${kind}'`))) continue;
      await ev('__show.turn()');
      await until(`${F}.sim.act !== '${kind}' || ${F}.sim.until - ${F}.clock < 1000`, 5000);
      await still(`${mood}-${kind}-tell`);
      await until(`${F}.sim.act !== '${kind}'`, 5000);
      await b.sleep(kind === 'wave' ? 650 : kind === 'throw' ? 450 : 200);
      await still(`${mood}-${kind}-lands`);
      if (kind !== 'charge' || !(await until(`${F}.sim.act === 'stun'`, 6000))) continue;
      await ev('__show.look(9)');
      await b.sleep(500);
      await shot(`${mood}-charge-tree`);
    }
    if (has('hit')) {
      await ev("__show.only('throw', 1)");
      await until(`${F}.sim.act === 'throw'`);
      await ev('__show.look(8)');
      await ev(`(() => { const h = ${F}.look.handWorld(false, ${F}.heart.clone()); for (let i = 0; i < 20; i++) ${F}.shot(9, h, 'rifle'); })()`);
      await b.sleep(250);
      await shot(`${mood}-hit`);
      await b.sleep(900);
      await shot(`${mood}-limp`);
    }
    if (has('open')) {
      await ev("__show.only('throw', 1)");
      await until(`${F}.sim.act === 'open'`, 40000);
      await ev('__show.look(9.5)');
      await b.sleep(900);
      await shot(`${mood}-open`);
      await until(`${F}.sim.act !== 'open'`, 12000);
      await ev('__show.look(9.5)');
      await b.sleep(900);
      await shot(`${mood}-shut`);
    }
    if (has('end')) {
      await ev("__show.only('throw', 3)");
      await until(`${F}.sim.act === 'open' && ${F}.sim.lights.every((l) => !l.lit)`, 60000);
      await ev('__show.look(11)');
      await b.sleep(400);
      await ev(`(${F}.sim.hp = 3, ${F}.shot(0, ${F}.heart.clone(), 'rifle'))`);
      for (const s of [0.6, 1.4, 1.8, 3]) {
        await b.sleep(s * 1000);
        await shot(`${mood}-end-${s}`);
      }
    }
  }
  await ev('__show.done()');
}
