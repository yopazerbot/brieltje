import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { buildVillagers, villagerPose } from '../shared/villagers.mjs';
import { catWalk } from '../shared/cats.mjs';
import { playerFields, readPlayer } from '../shared/wire.mjs';
import { findPath, GESTURE, heatLevel, HEAT, isOfficer, newOfficer, OFFICER, officerName, stepOfficer } from '../shared/police.mjs';
import { noShoot } from '../shared/zones.mjs';
import { homeAt } from '../shared/homes.mjs';
import { NAME_RE } from './auth.mjs';
import { Game } from './game.mjs';

// The village police (server/police.mjs, shared/police.mjs): heat from what the server itself decided a player did,
// officers that come for the wanted player only, take them in or shoot at them through Game.hit, and nothing a page
// sends raises, clears or moves any of it. A fake clock drives the server's clock.

const CATS = JSON.parse(readFileSync(new URL('../shared/cats.json', import.meta.url), 'utf8'));
const VILLAGERS = buildVillagers(JSON.parse(readFileSync(new URL('../src/data/villagers.json', import.meta.url), 'utf8')));
/** The church square: open ground, off the school grounds, no home. */
const SQUARE = { x: 548, z: -768 };

function setup() {
  let clock = 1_800_000_000_000;
  Date.now = () => clock;
  const added = [];
  const store = { addStats: async (name, add) => added.push([name, add]), setMeta: async () => {}, getMeta: async () => null, addCar: async () => 1, deleteCar: async () => {} };
  const game = new Game({ session: () => null, store, log: () => {} }, [], null);
  for (const t of game.timers) clearInterval(t);
  game.auth = { ...game.auth, store, session: () => null, log: () => {}, addressOf: () => '127.0.0.1', sessions: new Map(), kick: async () => {} };
  const out = [];
  game.broadcast = (m) => out.push(structuredClone(m));
  game.broadcastFrom = (m) => out.push(structuredClone(m));
  game.broadcastEvent = (m) => out.push(structuredClone(m));
  game.broadcastThing = () => {};
  const sent = [];
  game.send = (ws, m) => sent.push([ws?.name, structuredClone(m)]);
  game.stampState = () => {};
  const police = game.police;
  let seed = 7;
  police.rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646; // seeded: the same run each time
  const join = (name, key = `k-${name}`) => {
    const ws = { name, readyState: 1, OPEN: 1, send() {}, on() {}, close() {} };
    game.join(ws, { username: name, role: 'player', key }, { headers: {}, socket: {} });
    game.roles.set(name, 'player');
    return game.players.get(name);
  };
  const place = (p, x = SQUARE.x, z = SQUARE.z, armed = true) => {
    Object.assign(p.state, { x, y: police.ground(x, z), z, armed, w: 'pistol', flying: false, yaw: 0, pitch: 0, c: false });
    p.protectedUntil = 0;
    p.alive = true;
  };
  const msg = (name, m) => {
    const p = game.players.get(name);
    Object.assign(p, { window: clock, msgs: 0, states: 0, others: 0 });
    game.handle(name, p, JSON.stringify(m));
  };
  const tick = (ms = 50) => {
    clock += ms;
    for (const [n, p] of game.players) if (!p.alive && !p.guard && clock >= p.respawnAt) game.respawn(n, p, clock);
    police.tick(clock);
  };
  const run = (ms, until = () => false) => {
    for (let t = 0; t < ms; t += 50) {
      tick();
      if (until()) return true;
    }
    return false;
  };
  const wanted = (name) => sent.filter(([n, m]) => n === name && m.t === 'wanted').map(([, m]) => m).at(-1);
  const officers = () => [...police.officers.values()];
  return { game, police, join, place, msg, tick, run, out, sent, added, wanted, officers, now: () => clock, at: (ms) => (clock += ms) };
}

/** A villager standing somewhere it can be hit now (not on the school grounds), with where it is. */
function villager(now) {
  const p = {};
  for (const d of VILLAGERS.list) {
    if (!d.shootable || d.gone) continue;
    villagerPose(VILLAGERS, d.id, now / 1000, p);
    if (p.here && !noShoot(p.x, p.z) && Math.hypot(p.x - 470, p.z + 815) > 150) return { id: d.id, x: p.x, z: p.z };
  }
  throw new Error('no villager');
}

test('an officer is named as no player can be', () => {
  for (let i = 1; i <= OFFICER.max; i++) {
    assert.ok(isOfficer(officerName(i)));
    assert.equal(NAME_RE.test(officerName(i)), false);
  }
  assert.equal(isOfficer('officer 1'), false);
  assert.equal(isOfficer('Officer 12'), false);
});

test('heat: villagers knocked over raise it, as the server decided; paintball, Explore and a page claiming it do not', () => {
  const s = setup();
  const ann = s.join('ann');
  const v = villager(s.now());
  s.place(ann, v.x + 10, v.z);
  s.game.villagersHit('ann', ann, { ids: [v.id] }, s.now());
  assert.equal(s.police.recOf(ann).h.pts, HEAT.villager, 'one villager, one point');
  // Messages a page might forge: nothing has a type the server reads for heat.
  for (const m of [{ t: 'wanted', lv: 0 }, { t: 'heat', pts: -99 }, { t: 'police', op: 'clear' }, { t: 'arrest', name: 'bob' }, { t: 'vil', ids: [] }]) s.msg('ann', m);
  assert.equal(s.police.recOf(ann).h.pts, HEAT.villager, 'unchanged by any page message');
  // In Explore (unarmed) the server lets no villager be hit: no heat either.
  const bob = s.join('bob');
  const w = villager(s.now() + 60_000);
  s.at(60_000);
  s.place(bob, w.x + 10, w.z, false);
  s.game.villagersHit('bob', bob, { ids: [w.id] }, s.now());
  assert.equal(s.police.recOf(bob), undefined, 'Explore does no harm');
  // Paintball: a splat on clothes is no misdeed.
  s.game.rules.paintball = true;
  s.place(bob, w.x + 10, w.z, true);
  bob.nextVil = 0;
  s.game.villagersHit('bob', bob, { ids: [w.id] }, s.now());
  assert.equal(s.police.recOf(bob), undefined, 'paint is no misdeed');
});

/** A cat walking now off the school grounds and out of the homes, and a free spot 6 m from it to shoot from. */
function catSpot(s) {
  for (let i = 0; i < CATS.cats.length; i++) {
    const c = catWalk(CATS, i, s.now() / 1000);
    if (noShoot(c.x, c.z) || homeAt(c.x, c.z)) continue;
    for (const [dx, dz] of [[6, 0], [-6, 0], [0, 6], [0, -6]]) {
      const x = c.x + dx, z = c.z + dz;
      if (!noShoot(x, z) && !homeAt(x, z) && s.game.free(x, z)) return { i, x, z };
    }
  }
  throw new Error('no cat');
}

test('heat: an animal knocked over raises it, a little less than a villager, only as the server decided', () => {
  const s = setup();
  const cats = () => s.out.filter((m) => m.t === 'cat').length;
  const shoot = (name, i) => {
    s.game.players.get(name).nextCat = 0;
    s.msg(name, { t: 'cat', i, w: 'pistol' });
  };
  assert.ok(HEAT.animal > 0 && HEAT.animal < HEAT.villager);
  const ann = s.join('ann');
  let c = catSpot(s);
  s.place(ann, c.x, c.z);
  shoot('ann', c.i);
  assert.equal(cats(), 1, 'the cat fell');
  assert.equal(s.police.recOf(ann).h.pts, HEAT.animal, 'one cat, its points');
  assert.equal(s.police.recOf(ann).h.hostile, false, 'no reason to shoot at her');
  // A page claiming a cat from far away: refused, no heat.
  s.at(CATS.respawnSeconds * 1000 + 1000);
  c = catSpot(s);
  const bob = s.join('bob');
  s.place(bob, c.x + 300, c.z);
  shoot('bob', c.i);
  assert.equal(s.police.recOf(bob), undefined, 'a forged cat is no misdeed');
  // Explore (unarmed): no cat falls, no heat.
  s.place(bob, c.x, c.z, false);
  shoot('bob', c.i);
  assert.equal(s.police.recOf(bob), undefined, 'Explore does no harm');
  // Paintball: the cat is tagged, no misdeed.
  s.game.rules.paintball = true;
  const before = cats();
  s.place(bob, c.x, c.z, true);
  shoot('bob', c.i);
  assert.equal(cats(), before + 1, 'tagged');
  assert.equal(s.police.recOf(bob), undefined, 'paint is no misdeed');
  s.game.rules.paintball = false;
  // A party game: none.
  s.at(CATS.respawnSeconds * 1000 + 1000);
  c = catSpot(s);
  const cid = s.join('cid');
  s.join('dan');
  s.game.modes.start('tag', 'admin');
  s.place(cid, c.x, c.z);
  shoot('cid', c.i);
  assert.equal(s.police.recOf(cid), undefined, 'no heat in a party game');
});

test('levels 0 to 3, told only to the player; a quiet spell unseen clears it', () => {
  const s = setup();
  const ann = s.join('ann');
  s.join('bob');
  s.place(ann);
  s.police.crime('ann', ann, 'villager', 2, s.now());
  assert.equal(heatLevel(s.police.recOf(ann).h.pts), 0);
  s.police.crime('ann', ann, 'villager', 1, s.now());
  assert.equal(s.wanted('ann').lv, 1);
  assert.equal(s.wanted('bob'), undefined, 'nobody else hears it');
  s.police.crime('ann', ann, 'wreck', 2, s.now());
  assert.equal(s.wanted('ann').lv, 2);
  s.police.crime('ann', ann, 'wreck', 3, s.now());
  assert.equal(s.wanted('ann').lv, 3);
  assert.ok(s.police.recOf(ann).h.pts <= HEAT.max);
  // Unseen (inside the church's walls, officers kept away): after the quiet spell it is gone.
  s.police.tick = ((tick) => (now) => (tick.call(s.police, now), [...s.police.officers.keys()].forEach((n) => s.police.remove(n))))(s.police.tick);
  s.run(HEAT.quietMs - 1000);
  assert.equal(s.wanted('ann').lv, 3, 'still wanted before the spell runs out');
  s.run(2000);
  assert.equal(s.wanted('ann').lv, 0, 'cleared');
  assert.equal(s.police.recOf(ann), undefined);
});

test('an officer comes for the wanted player only, off the school grounds and out of the homes, and takes an unarmed one in', () => {
  const s = setup();
  const ann = s.join('ann');
  const bob = s.join('bob');
  s.place(ann);
  s.place(bob, SQUARE.x + 3, SQUARE.z + 3);
  s.police.crime('ann', ann, 'villager', 3, s.now());
  s.run(2000, () => s.officers().length > 0);
  const [o] = s.officers();
  assert.ok(o, 'an officer came');
  assert.equal(o.cop.target, 'ann');
  assert.ok(isOfficer([...s.police.officers.keys()][0]));
  assert.ok(s.out.some((m) => m.t === 'officer' && m.on === 1 && isOfficer(m.name)), 'every page draws it');
  assert.equal(s.out.some((m) => (m.t === 'join' || m.t === 'leave') && isOfficer(m.name)), false, 'never a join or leave: an older page would say it in the chat');
  assert.ok(s.sent.some(([n, m]) => n === 'ann' && m.t === 'wanted' && m.siren), 'a short siren for the wanted player');
  const d0 = Math.hypot(o.state.x - ann.state.x, o.state.z - ann.state.z);
  assert.ok(d0 >= OFFICER.spawnMin - 1 && d0 <= OFFICER.spawnMax + 1, `came in ${d0.toFixed(1)} m off`);
  assert.equal(s.game.scoreList().some((r) => isOfficer(r.name)), false, 'not on the scoreboard');
  assert.equal(s.game.fullWhy('guest', 'cat'), null, 'takes no place');
  // ann holsters (Explore): the officer walks up, every step on open ground off the school grounds and out of the homes.
  ann.state.armed = false;
  let step = 0;
  const caught = s.run(40_000, () => {
    const st = o.state;
    if (++step % 5 === 0) assert.ok(!noShoot(st.x, st.z) && !homeAt(st.x, st.z, st.y), 'never on the school grounds or in a home');
    return s.police.cuffs.has('ann');
  });
  assert.ok(caught, 'taken in');
  assert.ok(s.out.some((m) => m.t === 'arrest' && m.name === 'ann'), 'everyone sees the cuffs');
  assert.equal(s.police.cuffs.has('bob'), false, 'bob, close by, was never taken');
  // Held: a move and a shot from the page are refused.
  const at = { x: ann.state.x, z: ann.state.z };
  s.msg('ann', { t: 'state', x: at.x + 2, y: ann.state.y, z: at.z, yaw: 0, pitch: 0, armed: true, w: 'pistol', ct: 0 });
  assert.equal(ann.state.x, at.x, 'no move in cuffs');
  // Back at a start place, no death, the heat gone, the officer away.
  const deaths = ann.score.deaths;
  s.run(OFFICER.cuffMs + 200);
  assert.equal(s.police.cuffs.has('ann'), false);
  assert.equal(ann.alive, true);
  assert.equal(ann.score.deaths, deaths, 'no death counted');
  assert.ok(Math.hypot(ann.state.x - at.x, ann.state.z - at.z) > 20, 'somewhere else: a start place');
  assert.equal(s.police.recOf(ann), undefined, 'heat cleared');
  assert.equal(s.wanted('ann').lv, 0);
  assert.equal(s.officers().length, 0, 'the officer left');
  assert.ok(s.out.some((m) => m.t === 'officer' && m.on === 0 && isOfficer(m.name)));
  assert.equal(s.out.some((m) => m.t === 'leave' && isOfficer(m.name)), false);
});

test('one who shot an officer is shot at, through Game.hit; the officer can be shot down; no stats count', () => {
  const s = setup();
  const ann = s.join('ann');
  s.place(ann);
  s.police.crime('ann', ann, 'villager', 3, s.now());
  s.run(2000, () => s.officers().length > 0);
  const [o] = s.officers();
  const oname = [...s.police.officers.keys()][0];
  // ann, armed and moving about (never still long enough to be taken in), is seen; she shoots it (a hit checked as
  // on a player): heat, and they fight on.
  let k = 0;
  const seen = s.run(30_000, () => {
    s.place(ann, SQUARE.x + (++k % 40 < 20 ? 0 : 1), SQUARE.z);
    return o.cop.seeing && Math.hypot(o.state.x - ann.state.x, o.state.z - ann.state.z) < 20;
  });
  assert.ok(seen, 'the officer sees her');
  o.protectedUntil = 0;
  ann.nextHit = 0;
  s.game.hit('ann', ann, oname, 'pistol', 1, 0, s.now());
  assert.equal(o.hp, OFFICER.hp - 34);
  assert.equal(s.police.recOf(ann).h.hostile, true);
  assert.equal(heatLevel(s.police.recOf(ann).h.pts), 1);
  // The officer shoots back: shots heard by all, ann's health down (rand 0.5 < miss 0.6: make it hit).
  s.police.rand = () => 0.9; // never a miss
  const hp = ann.hp;
  s.run(6000, () => ann.hp < hp);
  assert.ok(ann.hp < hp, 'hit by the officer');
  assert.ok(s.out.some((m) => m.t === 'shot' && m.name === oname), 'its shot heard');
  // Shot down: heat up, it goes; nothing in ann's stats.
  ann.nextHit = 0;
  s.game.hit('ann', ann, oname, 'pistol', 1, 0, s.now());
  ann.nextHit = 0;
  s.game.hit('ann', ann, oname, 'pistol', 1, 0, s.now());
  assert.equal(o.alive, false);
  assert.ok(heatLevel(s.police.recOf(ann).h.pts) >= 2);
  assert.equal(ann.score.kills, 0, 'no kill counted');
  s.run(3000);
  assert.equal(s.police.officers.has(oname), false, 'gone after a moment, never back at a start place');
  assert.equal(s.game.players.has(oname), false);
  assert.equal(s.added.some(([n]) => n === 'ann' && 'kills' in Object(s.added.find(([m]) => m === 'ann')?.[1])), false, 'no stats');
});

test('giving up works under fire: holstering after an officer\'s hit, or after hitting one, is not held', () => {
  const s = setup();
  const ann = s.join('ann');
  s.place(ann);
  s.police.crime('ann', ann, 'officerHit', 3, s.now());
  s.run(2000, () => s.officers().length > 0);
  const [o] = s.officers();
  const oname = [...s.police.officers.keys()][0];
  // She hits the officer and the officer hits her.
  o.protectedUntil = 0;
  ann.nextHit = 0;
  s.game.hit('ann', ann, oname, 'pistol', 1, 0, s.now());
  s.game.damage(oname, o, 'ann', ann, 10, false, 'pistol', s.now());
  assert.ok(ann.hp < 100, 'hurt by the officer');
  assert.equal(s.game.inPlayerFight(ann, s.now()), false, 'no fight with a player');
  // She holsters right away: the server lets her (no "still in the fight").
  const st = { t: 'state', x: ann.state.x, y: ann.state.y, z: ann.state.z, yaw: 0, pitch: 0, armed: false, w: 'pistol', ct: 0 };
  s.msg('ann', st);
  assert.equal(ann.state.armed, false, 'holstered at once');
  assert.equal(s.sent.some(([n, m]) => n === 'ann' && m.code === 'holsterFight'), false);
  // A fight with a player still holds it.
  const bob = s.join('bob');
  s.place(bob, ann.state.x + 3, ann.state.z);
  ann.state.armed = true;
  s.game.damage('bob', bob, 'ann', ann, 5, false, 'pistol', s.now());
  s.msg('ann', { ...st, armed: false });
  assert.equal(ann.state.armed, true, 'a player\'s hit still keeps her in the fight');
});

test('griefing: a shot at someone else\'s officer makes the shooter wanted, never the officer\'s player more', () => {
  const s = setup();
  const ann = s.join('ann');
  const bob = s.join('bob');
  s.place(ann);
  s.police.crime('ann', ann, 'villager', 3, s.now());
  s.run(2000, () => s.officers().length > 0);
  const [o] = s.officers();
  const oname = [...s.police.officers.keys()][0];
  const pts = s.police.recOf(ann).h.pts;
  s.run(1500);
  o.protectedUntil = 0;
  s.place(bob, o.state.x + 5, o.state.z);
  s.game.hit('bob', bob, oname, 'pistol', 1, 0, s.now());
  assert.equal(s.police.recOf(ann).h.pts, pts, "ann's heat unchanged");
  assert.equal(s.police.recOf(bob).h.pts, HEAT.officerHit, 'bob has heat for it');
  assert.equal(heatLevel(HEAT.officerHit), 0, 'no level yet');
  assert.equal(o.cop.target, 'ann', 'the officer stays on ann: a single hit by a bystander sends it nowhere');
  s.tick();
  assert.ok(s.police.officers.has(oname), "and ann's officer is still out");
  // Wanted himself (level 1 or more): the next hit turns it to bob.
  s.police.crime('bob', bob, 'villager', 3, s.now());
  o.protectedUntil = 0;
  bob.nextHit = 0;
  s.game.hit('bob', bob, oname, 'pistol', 1, 0, s.now());
  assert.equal(o.cop.target, 'bob', 'the officer turns to bob');
  // A player in Explore is never made wanted, whatever is done near them.
  const cat = s.join('cat');
  s.place(cat, SQUARE.x - 4, SQUARE.z, false);
  s.police.crime('cat', cat, 'villager', 5, s.now());
  assert.equal(s.police.recOf(cat), undefined);
});

test('heat goes with the session: a reload keeps it, the same name from another session does not get it', () => {
  const s = setup();
  let ann = s.join('ann', 'sess-1');
  s.place(ann);
  s.police.crime('ann', ann, 'wreck', 1, s.now());
  s.game.left('ann', ann);
  s.at(HEAT.quietMs * 2); // away longer than a quiet spell: the clock stood still
  s.police.tick(s.now());
  ann = s.join('ann', 'sess-1');
  s.place(ann);
  assert.equal(heatLevel(s.police.recOf(ann).h.pts), 1, 'back with its heat');
  assert.equal(s.wanted('ann').lv, 1, 'and told');
  s.game.left('ann', ann);
  const other = s.join('ann', 'sess-2');
  assert.equal(s.police.recOf(other), undefined, 'another session has none');
  assert.equal(s.police.heat.size, 0, 'and the old session\'s record under that name is gone, not kept for good');
  // A session whose record is left without a leave (replaced): it waits keepMs, then goes.
  s.place(other);
  s.police.crime('ann', other, 'wreck', 1, s.now());
  s.police.heat.set('sess-gone', { name: 'ann', h: s.police.recOf(other).h, lv: 1, seen: false, goneAt: 0, spawnAt: 0 });
  s.tick();
  s.at(HEAT.keepMs + 1000);
  s.police.tick(s.now());
  assert.equal(s.police.heat.has('sess-gone'), false, 'an orphan record goes');
});

test('only in free play: a party game, a team match, the host\'s calm or freeze clear it and stop the officers', () => {
  const s = setup();
  const ann = s.join('ann');
  s.join('bob');
  s.place(ann);
  s.police.crime('ann', ann, 'villager', 3, s.now());
  s.run(2000, () => s.officers().length > 0);
  assert.equal(s.officers().length, 1);
  s.game.modes.start('tag', 'admin');
  assert.notEqual(s.game.modes.state.kind, 'free', 'a party game runs');
  s.tick();
  assert.equal(s.officers().length, 0, 'gone in a party game');
  assert.equal(s.police.recOf(ann), undefined, 'heat gone');
  s.police.crime('ann', ann, 'villager', 3, s.now());
  assert.equal(s.police.recOf(ann), undefined, 'no heat during it');
  s.game.modes.stop?.('admin');
  s.game.modes.end?.();
  // The host's freeze.
  if (s.game.modes.state.kind === 'free') {
    s.game.host.frozen = true;
    s.police.crime('ann', ann, 'villager', 3, s.now());
    assert.equal(s.police.recOf(ann), undefined, 'none in a freeze');
    s.game.host.frozen = false;
  }
});

test('a game started while officers are out: they go at once and never count as players or join a team', () => {
  const s = setup();
  const ann = s.join('ann');
  s.join('bob');
  s.place(ann);
  s.police.crime('ann', ann, 'villager', 3, s.now());
  s.run(2000, () => s.officers().length > 0);
  assert.equal(s.officers().length, 1);
  assert.deepEqual(s.game.modes.names().sort(), ['ann', 'bob'], 'an officer is no player');
  s.game.modes.start('tag', 'admin');
  assert.equal(s.officers().length, 0, 'gone as the game starts, before any tick');
  assert.equal([...s.game.players.keys()].some((n) => isOfficer(n)), false);
  const it = s.game.modes.state.it ?? s.game.modes.state.tagger ?? null;
  if (it) assert.equal(isOfficer(it), false, 'nobody it but a player');
  s.game.modes.start('free', 'admin');
  // A team game: only the players are split up.
  s.place(ann);
  s.police.crime('ann', ann, 'villager', 3, s.now());
  s.run(2000, () => s.officers().length > 0);
  assert.equal(s.officers().length, 1);
  s.game.modes.start('teams', 'admin');
  assert.equal(s.game.modes.state.kind, 'teams');
  assert.deepEqual(Object.keys(s.game.modes.state.teams).sort(), ['ann', 'bob'], 'no officer on a team');
  assert.equal(s.officers().length, 0);
});

test('an officer that finds no way to its player searches again only every pathMs, not every step', () => {
  // Shut in a 4 m pen, at its side nearest the player: no way out, and no square nearer (findPath gives null).
  // Each search asks free() about the squares it looks at.
  let asked = 0;
  const free = (x, z) => (asked++, Math.abs(x) < 2 && Math.abs(z) < 2);
  const env = { free, ok: free, solid: () => false, ground: () => 0, budget: 3000 };
  const now0 = 1_000_000;
  const o = newOfficer(1.5, 0, 0.5, 'ann', now0, { x: 30, z: 0.5 });
  const t = { x: 30, y: 0, z: 0.5, alive: true, armed: false, hostile: false, onFoot: true, stillMs: 0, hidden: true };
  assert.equal(findPath(free, 1.5, 0.5, 30, 0.5), null);
  stepOfficer(o, t, env, now0, 0.05);
  const first = asked;
  assert.ok(first > 0, 'searched once');
  for (let ms = 50; ms < OFFICER.pathMs; ms += 50) stepOfficer(o, t, env, now0 + ms, 0.05);
  assert.equal(asked, first, 'no search while the last found nothing, until pathMs');
  stepOfficer(o, t, env, now0 + OFFICER.pathMs, 0.05);
  assert.ok(asked > first, 'then once more');
});

test('the search for a place to come in: one a tick in the whole game, a few path searches, a longer wait after none', () => {
  const s = setup();
  const ann = s.join('ann');
  const bob = s.join('bob');
  s.place(ann);
  s.place(bob, SQUARE.x + 4, SQUARE.z);
  // Nowhere to come in: every place looked at is refused, and each look is counted.
  const env = s.police.env.bind(s.police);
  let looks = 0;
  let searched = 0;
  s.police.env = () => {
    const e = env();
    return { ...e, ok: (x, z) => (looks++, e.ok(x, z)), sees: () => false, free: (x, z) => (searched++, e.free(x, z)) };
  };
  s.police.crime('ann', ann, 'villager', 3, s.now());
  s.police.crime('bob', bob, 'villager', 3, s.now());
  s.at(1600); // both due
  const before = looks;
  s.police.tick(s.now());
  assert.ok(looks - before <= 24, `one look this tick (${looks - before} places)`);
  const due = [s.police.recOf(ann), s.police.recOf(bob)].map((r) => r.spawnAt - s.now()).sort((a, b) => a - b);
  assert.ok(due[0] <= 0, 'the other waits for the next tick');
  // The next tick: the other's look. A look that found a place or not: its wait.
  s.tick();
  for (const r of [s.police.recOf(ann), s.police.recOf(bob)]) {
    assert.ok(r.spawnAt > s.now(), 'both looked');
    if (![...s.police.officers.values()].some((o) => o.cop.target === r.name)) assert.ok(r.spawnAt - s.now() >= OFFICER.spawnRetryMs - 100, 'none found: a longer wait');
  }
  // A look makes at most spawnSearches path searches, each within its budget.
  s.police.env = () => ({ ...env(), sees: () => false, ok: () => true, free: (x, z) => (searched++, Math.abs(x - SQUARE.x) > 3) }); // the player walled in: no way to them
  searched = 0;
  s.police.recOf(ann).spawnAt = 0;
  s.police.recOf(bob).spawnAt = Infinity;
  s.tick();
  assert.ok(searched <= OFFICER.spawnSearches * 6000 * 9, `bounded (${searched} squares asked)`);
});

test('an officer\'s gesture on the wire: holstered as it comes, spot on first sight, cuffs as it takes them in; none for a player', () => {
  const s = setup();
  const ann = s.join('ann');
  s.place(ann, SQUARE.x, SQUARE.z, false);
  ann.state.armed = true;
  s.police.crime('ann', ann, 'villager', 3, s.now());
  ann.state.armed = false; // she gives up: the officer comes to take her in
  s.run(2000, () => s.officers().length > 0);
  const [o] = s.officers();
  const seen = new Set();
  s.run(40_000, () => (seen.add(o.state.gs), s.police.cuffs.has('ann')));
  assert.ok(seen.has(GESTURE.holster), 'holstered while it comes');
  assert.ok(seen.has(GESTURE.spot), 'a spot as it first sees her');
  assert.equal(seen.has(GESTURE.drawn), false, 'never a gun drawn at someone who gave up');
  assert.equal(o.state.gs, GESTURE.cuff, 'the cuffs');
  const wire = readPlayer(['x', 0, ...playerFields(o.state, true, false, 0)]);
  assert.equal(wire.gs, GESTURE.cuff, 'sent to every page');
  assert.equal(wire.armed, true);
  assert.equal(readPlayer(['ann', 0, ...playerFields(ann.state, true, false, 3)]).gs, 0, 'a player has none');
  assert.equal(readPlayer(['ann', 0, ...playerFields(ann.state, true, false, 3)]).warp, 3, 'the other flags as ever');
});

test('the school grounds: no misdeed counts there, no officer comes in, and one standing there is out of sight', () => {
  const s = setup();
  const ann = s.join('ann');
  // A spot on the school grounds.
  let spot = null;
  for (let x = 440; x < 500 && !spot; x += 2) for (let z = -840; z < -790 && !spot; z += 2) if (noShoot(x, z) && s.game.free(x, z)) spot = { x, z };
  assert.ok(spot);
  s.place(ann, spot.x, spot.z);
  s.police.crime('ann', ann, 'villager', 3, s.now());
  assert.equal(s.police.recOf(ann), undefined, 'the villagers there are never hit, and nothing counts');
  // Wanted from elsewhere, then onto the school grounds: no officer comes, the spell runs.
  s.place(ann);
  s.police.crime('ann', ann, 'villager', 3, s.now());
  s.place(ann, spot.x, spot.z);
  s.run(10_000);
  assert.equal(s.officers().length, 0);
  // And the path search never puts a step on them.
  const env = s.police.env();
  const path = findPath(env.free, SQUARE.x, SQUARE.z, spot.x, spot.z) ?? [];
  for (const p of path) assert.ok(!noShoot(p.x, p.z));
});

test('the officers are capped: per level and in the whole game', () => {
  const s = setup();
  const names = ['ann', 'bob', 'cat', 'dan'];
  for (const [k, n] of names.entries()) {
    const p = s.join(n);
    s.place(p, SQUARE.x + k * 3, SQUARE.z + 4);
    s.police.crime(n, p, 'wreck', 5, s.now());
  }
  let most = 0;
  s.run(30_000, () => void (most = Math.max(most, s.officers().length)));
  assert.equal(most, OFFICER.max, `at most ${most} officers at once`);
  for (const n of names) assert.ok(s.officers().filter((o) => o.cop.target === n).length <= OFFICER.perLevel[3]);
});

test('a wreck in free play and a hard knock into a parked car are misdeeds of the one who did it', () => {
  const s = setup();
  const ann = s.join('ann');
  s.place(ann);
  const car = s.game.cars.churchY;
  s.game.vehicleDamage.harm('car', car.id, car, 1e6, 'ann', 'rifle', s.now());
  assert.equal(s.police.recOf(ann).h.pts, HEAT.wreck);
});

test('a shot at an officer still holds a seat for a while: no shot and straight into a car, a bike or a helicopter', () => {
  const s = setup();
  const ann = s.join('ann');
  s.place(ann);
  s.police.crime('ann', ann, 'officerHit', 3, s.now());
  s.run(2000, () => s.officers().length > 0);
  const [o] = s.officers();
  const oname = [...s.police.officers.keys()][0];
  o.protectedUntil = 0;
  // Only her shot: the officer does not hit back here.
  s.game.damage('ann', ann, oname, o, 10, false, 'pistol', s.now());
  assert.equal(s.game.inPlayerFight(ann, s.now()), false, 'the holster stays free');
  assert.equal(s.game.inFight(ann, s.now()), true, 'but a seat waits');
  assert.equal(s.game.inFight(ann, s.now() + 11_000), false, 'and then no more');
});
