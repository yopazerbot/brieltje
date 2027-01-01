import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { barrierHeights, DOOR_GLASS, distanceToHome, END_DOOR_GLASS, findHome, HOMES, homeAt, homeOfDoor, inEndGarden, makePaneHomes, PANE_LIMIT, pieceHomeAt, WALK_IN_GLASS, WALK_INS } from './homes.mjs';
import { brick, brickInside, end, friends, friendsInside, HAVE_PRIVATE, home6, home6Inside, house, packs, pickupsInside, SKIP, spawnsInside } from './testData.mjs';
import { loadBounds } from './bounds.mjs';
import { PUBLIC_WALK_INS } from './keet.mjs';
import { CAFE_PANES } from './sparrenhof.mjs';
import { CORNER_PANES } from './cornerCafe.mjs';
import { makeSolids } from './parking.mjs';
import { PORTALS } from './portals.mjs';
import { makeTerrain } from './terrain.mjs';

const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const spawns = read('./spawns.json');
const pickups = read('./pickups.json');
const places = read('./places.json').places;
const terrain = makeTerrain(read('./terrain.json'));

// The walked-into houses' doors and outlines: the doors are in each one's own frame (src/world/walkIn.ts toWorld), their
// heights above its floor.
const frameOf = (data) => {
  const { o, a, floor } = data.frame;
  return { floor, toWorld: ([x, z]) => [o[0] + x * Math.cos(a) + z * Math.sin(a), o[1] - x * Math.sin(a) + z * Math.cos(a)] };
};
const { floor, toWorld } = frameOf(end);
const { floor: brickFloor, toWorld: brickWorld } = frameOf(brick);
const { floor: friendsFloor, toWorld: friendsWorld } = frameOf(friends);
const { floor: home6Floor, toWorld: home6World } = frameOf(home6);
const wallPoints = (d) => d.panels.flatMap((p) => (d.id.startsWith('mh-end-') ? [toWorld(p.a), toWorld(p.b)] : d.id.startsWith('kh-home-') ? [brickWorld(p.a), brickWorld(p.b)] : d.id.startsWith('fh-') ? [friendsWorld(p.a), friendsWorld(p.b)] : d.id.startsWith('mh-home-') ? [home6World(p.a), home6World(p.b)] : [p.a, p.b]));
/** A point of the brick house in its floor coordinates (u along the front, v into the house), in the world. */
const brickAt = (u, v) => [613.14 + u * -0.26634 + v * 0.96384, -361.86 + u * 0.96384 + v * 0.26634];
/** A point of the friends' house in its floor coordinates (u along the front, v into the house), in the world. */
const friendsAt = (u, v) => [-424.45 + u * -0.932604 + v * 0.360902, -397.09 + u * 0.360902 + v * 0.932604];
/** A point of home 6 on Molenhoek in its floor coordinates (u along the front, v into the house), in the world. */
const home6At = (u, v) => [1290.19 + u * -0.99241538 + v * -0.12292967, -415.4 + u * -0.12292967 + v * 0.99241538];

/** Whether any height holds the point inside a home (a person flying over it, or standing under it). */
const anyHeight = (x, z) => {
  for (let y = -5; y <= 40; y += 0.25) if (homeAt(x, z, y)) return homeAt(x, z, y);
  return null;
};

function inPoly(x, z, ring) {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i];
    const [xj, zj] = ring[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
}
function edgeDist(x, z, ring) {
  let best = Infinity;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, az] = ring[j];
    const [bx, bz] = ring[i];
    const dx = bx - ax;
    const dz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1e-9)));
    best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t));
  }
  return best;
}
/** Points over a polygon 0.5 m apart, at least `margin` m from its edge (several for any room of a metre or more). */
function samples(ring, margin = 0.45) {
  const xs = ring.map((q) => q[0]);
  const zs = ring.map((q) => q[1]);
  const out = [];
  for (let x = Math.min(...xs); x <= Math.max(...xs); x += 0.5) for (let z = Math.min(...zs); z <= Math.max(...zs); z += 0.5) if (inPoly(x, z, ring) && edgeDist(x, z, ring) >= margin) out.push([x, z]);
  return out;
}
/** Points over a polygon, its edges and corners too. */
const outlinePoints = (ring) => [...ring, ...samples(ring, 0)];

test('six homes, with a few bands each', () => {
  assert.deepEqual(HOMES.map((h) => h.id), ['house', 'bungalow', 'molenhoek_end', 'kapellenhoek_home', 'friends_house', 'molenhoek_home']);
  assert.deepEqual(HOMES.map((h) => h.bands.length), [3, 2, 1, 2, 2, 1]);
  for (const h of HOMES) for (const b of h.bands) assert.ok(b.ring.length >= 4 && b.ring.length <= 12 && b.y1 > b.y0, h.id);
  assert.equal(findHome('bungalow')?.id, 'bungalow');
  assert.equal(findHome('home-01'), null);
  assert.equal(findHome({}), null);
});

test('every door of the data belongs to a home, exactly', { skip: SKIP }, () => {
  const owners = { house: [], bungalow: [], molenhoek_end: [], kapellenhoek_home: [], friends_house: [], molenhoek_home: [] };
  for (const d of [...house.doors, ...end.doors, ...brick.doors, ...friends.doors, ...home6.doors]) {
    const home = homeOfDoor(d.id);
    assert.ok(home, `${d.id} has no home`);
    owners[home].push(d.id);
  }
  const ids = (home) => (packs.find((p) => p.id === home)?.doors ?? []).map((d) => d.id);
  assert.deepEqual(owners.bungalow, [...house.doors.filter((d) => d.id.startsWith('bungalow-out-')).map((d) => d.id), ...ids('bungalow')]);
  assert.deepEqual(owners.molenhoek_end, end.doors.map((d) => d.id));
  assert.deepEqual(owners.kapellenhoek_home, brick.doors.map((d) => d.id));
  assert.ok(brick.doors.length > 10, 'the shell\'s outside doors and the pack\'s inside ones');
  assert.deepEqual(owners.friends_house, friends.doors.map((d) => d.id));
  assert.ok(friends.doors.length > 10, 'the shell\'s four outside doors and the pack\'s inside ones');
  assert.deepEqual(owners.molenhoek_home, home6.doors.map((d) => d.id));
  assert.ok(home6.doors.length > 10, 'the shell\'s six outside doors and the pack\'s inside ones');
  assert.deepEqual(owners.house, [...house.doors.filter((d) => d.id.startsWith('house-out-')).map((d) => d.id), ...ids('house')]);
  assert.ok(owners.house.length > 15);
  for (const id of ['', 'nope', 'door-x', 'house-out', 'mh-end', 'kh-home', 'kh-hom-x', 'fh', 'fhx-front', 'mh-home', 'mh-hom-x', null, undefined, 7, {}]) assert.equal(homeOfDoor(id), null, String(id));
});

test('each home\'s doors lie on a band\'s ring or inside it, at their own heights', () => {
  for (const d of [...house.doors, ...end.doors, ...brick.doors, ...friends.doors, ...home6.doors]) {
    const home = homeOfDoor(d.id);
    const [y0, y1] = d.id.startsWith('mh-end-') ? [d.y0 + floor, d.y1 + floor] : d.id.startsWith('kh-home-') ? [d.y0 + brickFloor, d.y1 + brickFloor] : d.id.startsWith('fh-') ? [d.y0 + friendsFloor, d.y1 + friendsFloor] : d.id.startsWith('mh-home-') ? [d.y0 + home6Floor, d.y1 + home6Floor] : [d.y0, d.y1];
    const far = Math.min(...wallPoints(d).map(([x, z]) => distanceToHome(home, x, z, y0 + 0.1, y1 - 0.1)));
    assert.ok(far <= 0.5, `${d.id} is ${far.toFixed(2)} m from the ${home}`);
  }
});

test('rooms of every floor are inside their home, sampled all over, standing and jumping', { skip: SKIP }, () => {
  let n = 0;
  // The main house: the rooms of the data, by level.
  const levels = Object.fromEntries(house.levels.map((l) => [l.id, l.floor]));
  for (const r of house.rooms) {
    for (const [x, z] of samples(r.p[0])) {
      for (const dy of [0.05, 1, 1.8]) {
        assert.equal(homeAt(x, z, levels[r.level] + dy), 'house', `${r.name} ${r.level} ${x},${z} +${dy}`);
        n++;
      }
    }
  }
  // The bungalow: the floors of its ground level and its roof space ("old house" floors).
  for (const p of house.prisms) {
    if (!/\(old house\)$/.test(p.n ?? '') || !/^old_(floor|wood)$/.test(p.m) || /trap|Driveway/i.test(p.n)) continue;
    for (const [x, z] of samples(p.p[0])) {
      for (const dy of [0.05, 1.2, 1.8]) {
        assert.equal(homeAt(x, z, p.y1 + dy), 'bungalow', `${p.n} ${x},${z} +${dy}`);
        n++;
      }
    }
  }
  // The end house: its outline, both floors.
  for (const [x, z] of samples(end.outline)) {
    for (const dy of [0.05, 1.5, 2.95, 4.5, 5.5]) {
      assert.equal(homeAt(x, z, floor + dy), 'molenhoek_end', `end ${x},${z} +${dy}`);
      n++;
    }
  }
  // The brick house: the floors of its rooms (the pack's, in its own frame), both floors, the garage too.
  let brickRooms = 0;
  for (const p of brickInside.prisms) {
    if (!brickInside.rooms.includes(p.n) || !['wood', 'tile', 'concrete'].includes(p.m) || p.y1 - p.y0 < 0.05) continue;
    brickRooms++;
    for (const [x, z] of samples(p.p[0].map(brickWorld))) {
      for (const dy of [0.05, 1, 1.8]) {
        assert.equal(homeAt(x, z, brickFloor + p.y1 + dy), 'kapellenhoek_home', `brick ${p.n} ${x},${z} +${dy}`);
        n++;
      }
    }
  }
  assert.ok(brickRooms >= 15, `${brickRooms} rooms of the brick house`);
  // The friends' house: the floors of its rooms (the pack's, in its own frame), both floors.
  let friendsRooms = 0;
  for (const p of friendsInside.prisms) {
    if (!friendsInside.rooms.includes(p.n) || !['wood', 'tile', 'bath'].includes(p.m) || p.y1 - p.y0 < 0.05) continue;
    friendsRooms++;
    for (const [x, z] of samples(p.p[0].map(friendsWorld))) {
      for (const dy of [0.05, 1, 1.8]) {
        assert.equal(homeAt(x, z, friendsFloor + p.y1 + dy), 'friends_house', `friends ${p.n} ${x},${z} +${dy}`);
        n++;
      }
    }
  }
  assert.ok(friendsRooms >= 15, `${friendsRooms} rooms of the friends' house`);
  // Home 6 on Molenhoek: the floors of its rooms (the pack's, in its own frame), the garage too.
  let home6Rooms = 0;
  for (const p of home6Inside.prisms) {
    if (!home6Inside.rooms.includes(p.n) || !['wood', 'tile', 'bath'].includes(p.m) || p.y1 - p.y0 < 0.05) continue;
    home6Rooms++;
    for (const [x, z] of samples(p.p[0].map(home6World))) {
      for (const dy of [0.05, 1, 1.8]) {
        assert.equal(homeAt(x, z, home6Floor + p.y1 + dy), 'molenhoek_home', `home 6 ${p.n} ${x},${z} +${dy}`);
        n++;
      }
    }
  }
  assert.ok(home6Rooms >= 10, `${home6Rooms} rooms of home 6`);
  assert.ok(n > 3000, `${n} samples`);
});

test('what hangs on the inner face of an outer wall belongs to the home, flat on it or not; what stands outside never does', { skip: SKIP }, () => {
  const levels = Object.fromEntries(house.levels.map((l) => [l.id, l.floor]));
  let n = 0;
  let walls = 0;
  for (const r of house.rooms) {
    for (const [x, z] of samples(r.p[0], 0)) {
      if (edgeDist(x, z, r.p[0]) < 0.015) continue;
      assert.equal(pieceHomeAt(x, z, levels[r.level] + 0.01), 'house', `${r.level} ${x},${z}`);
      n++;
    }
    for (let i = 0; i < r.p[0].length; i++) {
      // All along each of its walls, 1.5 cm before it (the middle of a picture) and 12 cm (of a shelf); nothing that hangs is so narrow
      // that its middle comes within 22 cm of a corner.
      const [[ax, az], [bx, bz]] = [r.p[0][i], r.p[0][(i + 1) % r.p[0].length]];
      const far = Math.hypot(bx - ax, bz - az);
      for (let t = 0.22; t < far - 0.22; t += 0.1) for (const off of [0.015, 0.12]) for (const s of [-1, 1]) {
        const [x, z] = [ax + ((bx - ax) * t - s * off * (bz - az)) / far, az + ((bz - az) * t + s * off * (bx - ax)) / far];
        if (!inPoly(x, z, r.p[0])) continue;
        assert.equal(pieceHomeAt(x, z, levels[r.level] + 0.01), 'house', `wall ${r.level} ${x},${z}`);
        walls++;
      }
    }
  }
  // The bungalow's rooms have no outlines in its data: from its line out to the plaster of the wall, and 1.5 cm back.
  const plaster = (x, z, y) => house.prisms.some((p) => p.m === 'old_plaster' && y > p.y0 && y < p.y1 && inPoly(x, z, p.p[0]) && !p.p.slice(1).some((hole) => inPoly(x, z, hole)));
  const { ring } = findHome('bungalow').bands[0];
  for (let i = 0; i < ring.length; i++) {
    const [[ax, az], [bx, bz]] = [ring[i], ring[(i + 1) % ring.length]];
    const far = Math.hypot(bx - ax, bz - az);
    for (const s of [-1, 1]) for (let t = 0.22; t < far - 0.22; t += 0.1) {
      const at = (d) => [ax + ((bx - ax) * t - s * d * (bz - az)) / far, az + ((bz - az) * t + s * d * (bx - ax)) / far];
      if (inPoly(...at(0.02), ring)) continue;
      let d = 0.01;
      while (d < 0.35 && !plaster(...at(d), 1.2)) d += 0.005;
      if (d >= 0.35) continue; // a window or a door
      assert.equal(pieceHomeAt(...at(Math.max(0, d - 0.015)), 0.01), 'bungalow', `wall ${at(d)}`);
      walls++;
    }
  }
  assert.ok(n > 200 && walls > 2000, `${n} spots, ${walls} on walls`);
  // What stands outside with its back to a wall, all the way round each home: in the garden, on a terrace, on the pavement.
  for (const h of HOMES) for (const b of h.bands) {
    for (let i = 0; i < b.ring.length; i++) {
      const [[ax, az], [bx, bz]] = [b.ring[i], b.ring[(i + 1) % b.ring.length]];
      const far = Math.hypot(bx - ax, bz - az);
      for (const s of [-1, 1]) for (const t of [0.25, 0.5, 0.75]) {
        const [x, z] = [ax + (bx - ax) * t - (s * 0.3 * (bz - az)) / far, az + (bz - az) * t + (s * 0.3 * (bx - ax)) / far];
        if (!inPoly(x, z, b.ring) && edgeDist(x, z, b.ring) >= 0.295) assert.equal(pieceHomeAt(x, z, b.y1 - 0.01), homeAt(x, z, b.y1 - 0.01), `${h.id} ${x},${z}`);
      }
    }
  }
});

test('outside stays free: the roof terrace and its stair, the carport, terraces, paths, gardens, roofs', () => {
  const named = (names) => house.prisms.filter((p) => names.includes(p.n));
  // The roof terrace (floor 3.03) and the top of the outside stair.
  for (const p of named(['roof terrace', 'Dakterras', 'outside stair to roof terrace'])) {
    for (const [x, z] of outlinePoints(p.p[0])) for (const dy of [0.02, 0.5, 1.7]) assert.equal(homeAt(x, z, p.y1 + dy), null, `${p.n} ${x},${z} y ${p.y1 + dy}`);
  }
  // The stair's steps, where the feet stand on them (their tops), all the way up to the terrace.
  for (const p of named(['outside stair to roof terrace'])) for (const [x, z] of outlinePoints(p.p[0])) assert.equal(homeAt(x, z, p.y1), null, `stair ${x},${z} y ${p.y1}`);
  // The carport under the first floor's strip, and the paths and terraces round the house, at the height of the ground.
  for (const p of named(['covered terrace', 'back terrace (uncovered)', 'path along the outbuilding', 'side path (right)', 'driveway', 'front path', 'stepping slab'])) {
    for (const [x, z] of outlinePoints(p.p[0])) for (const dy of [0.05, 1, 1.7]) assert.equal(homeAt(x, z, p.y1 + dy), null, `${p.n} ${x},${z} +${dy}`);
  }
  for (let x = 0.7; x <= 4.3; x += 0.3) for (const z of [10.7, 11, 11.4, 11.9]) for (const y of [-0.1, 0.8, 1.7]) assert.equal(homeAt(x, z, y), null, `carport ${x},${z},${y}`);
  // Standing on the roofs (a landing, a person on the shed or the front roof), and above: the bands end below them.
  for (const p of named(['1st floor roof, rear', '1st floor roof, front', '2nd floor roof', 'garden shed'])) {
    if (p.n === 'garden shed') continue; // its floor slab; the shed's roof is the terrace (checked above)
    for (const [x, z] of outlinePoints(p.p[0])) for (const dy of [0.05, 2, 30, 150]) assert.equal(homeAt(x, z, p.y1 + dy), null, `${p.n} ${x},${z} +${dy}`);
  }
  // The end house's roof, and above every home (drops start at 170 m and fly over them).
  for (const [x, z] of outlinePoints(end.outline)) for (const dy of [6.1, 20, 170]) assert.equal(homeAt(x, z, floor + dy), null, `end roof ${dy}`);
  for (const h of HOMES) for (const b of h.bands) for (const [x, z] of outlinePoints(b.ring)) assert.equal(homeAt(x, z, 170), null, `${h.id} at 170 m`);
  // The brick house (floor coordinates: u along the front, v into the house, heights above its floor): the covered
  // terrace in its back corner, the drive and the path in front, the garden behind and beside it, at the ground's heights.
  const grid = (u0, u1, v0, v1) => {
    const out = [];
    for (let u = u0; u <= u1 + 1e-9; u += 0.25) for (let v = v0; v <= v1 + 1e-9; v += 0.25) out.push(brickAt(u, v));
    return out;
  };
  const outside = [
    ['terrace', grid(0, 4.98, 9.02, 11.6)],
    ['drive and path', grid(-1, 17, -8, -0.02)],
    ['garden', grid(-1, 17, 11.5, 20)],
    ['left side', grid(-4, -0.02, -1, 12)],
    ['wing side', grid(15.98, 19, -1, 12)],
  ];
  for (const [name, pts] of outside) for (const [x, z] of pts) for (const dy of [-0.4, 0, 1, 1.75]) assert.equal(homeAt(x, z, brickFloor + dy), null, `brick ${name} ${x},${z} +${dy}`);
  // Its roofs: on the main roof (from its eaves at 5.65), the flat roof at the back (3.1), the wing's (from its eaves at
  // 3.5), and a metre over each: the bands end below them.
  const roofs = [['main roof', grid(0, 11.91, 0, 9), 5.65], ['flat roof', grid(4.98, 11.67, 9, 11.47), 3.1], ['wing roof', grid(11.92, 15.96, 0, 11.47), 3.5]];
  for (const [name, pts, y] of roofs) for (const [x, z] of pts) for (const dy of [0, 0.5, 1, 30]) assert.equal(homeAt(x, z, brickFloor + y + dy), null, `brick ${name} ${x},${z} +${y + dy}`);
});

test('the friends\' house: its recess under the canopy, its paving, terrace and garden, its canopy and its roof stay free', () => {
  const grid = (u0, u1, v0, v1) => {
    const out = [];
    for (let u = u0; u <= u1 + 1e-9; u += 0.25) for (let v = v0; v <= v1 + 1e-9; v += 0.25) out.push(friendsAt(u, v));
    return out;
  };
  // Floor coordinates (u along the front, v into the house), at the ground's heights: what lies outside its walls.
  const outside = [
    ['recess, left', grid(-1, 2.38, -8, 7.33)],
    ['recess, middle', grid(2.4, 7.18, -8, 4.98)],
    ['before the front door', grid(7.2, 11.93, -8, 1.18)],
    ['road side', grid(11.95, 19, -8, -0.02)],
    ['terrace', grid(-1, 12.58, 12.02, 20)],
    ['garden', grid(12.62, 19, 10.02, 20)],
    ['left side', grid(-4, -0.02, 7.4, 12)],
    ['right side', grid(18.12, 21, 0, 10)],
  ];
  for (const [name, pts] of outside) for (const [x, z] of pts) for (const dy of [-0.4, 0, 1, 1.75, 2.85, 4]) assert.equal(homeAt(x, z, friendsFloor + dy), null, `friends ${name} ${x},${z} +${dy}`);
  // On its flat roof (5.95) and over it: the bands end below it.
  for (const [x, z] of outlinePoints(findHome('friends_house').bands[1].ring)) for (const dy of [5.95, 6.3, 8, 30]) assert.equal(homeAt(x, z, friendsFloor + dy), null, `friends roof +${dy}`);
  // And inside the walls it is the home, on both floors.
  for (const [u, v] of [[6, 9], [1, 10], [15, 5], [10.85, 3], [4, 6]]) for (const dy of [0.05, 1.7, 3.15, 4.8]) assert.equal(homeAt(...friendsAt(u, v), friendsFloor + dy), 'friends_house', `friends inside ${u},${v} +${dy}`);
});

test('home 6 on Molenhoek: its drive and lawn, its conservatory, canopy and terrace, its sides and its roof stay free', () => {
  const grid = (u0, u1, v0, v1) => {
    const out = [];
    for (let u = u0; u <= u1 + 1e-9; u += 0.25) for (let v = v0; v <= v1 + 1e-9; v += 0.25) out.push(home6At(u, v));
    return out;
  };
  // Floor coordinates (u along the front, v into the house), at the ground's heights: what lies outside its walls.
  const outside = [
    ['lawn and path', grid(-2, 14.43, -17, -0.02)],
    ['drive', grid(14.47, 23, -17, -1.47)],
    ['conservatory, canopy and terrace', grid(-2, 23, 9.29, 15)],
    ['left side', grid(-4, -0.02, -1, 12)],
    ['right side', grid(21.47, 24, -3, 12)],
  ];
  for (const [name, pts] of outside) for (const [x, z] of pts) for (const dy of [-1.2, -0.4, 0, 1, 1.75]) assert.equal(homeAt(x, z, home6Floor + dy), null, `home 6 ${name} ${x},${z} +${dy}`);
  // On its roofs (the eaves at 3.25) and over them, and where its upper floor will be: the band ends below.
  for (const [x, z] of outlinePoints(findHome('molenhoek_home').bands[0].ring)) for (const dy of [2.6, 3.25, 5, 8, 30]) assert.equal(homeAt(x, z, home6Floor + dy), null, `home 6 roof +${dy}`);
  // And inside the walls it is the home: left, middle, back, right, and the garage twice.
  for (const [u, v] of [[2.5, 4], [6.5, 2], [8, 7], [12, 7.5], [18, 4], [18, -0.9]]) for (const dy of [0.05, 1.7, 2.5]) assert.equal(homeAt(...home6At(u, v), home6Floor + dy), 'molenhoek_home', `home 6 inside ${u},${v} +${dy}`);
});

test('start places, pickups, portals and travel places are outside, at any height; the private ones are inside their home', () => {
  for (const s of spawns) assert.equal(anyHeight(s.x, s.z), null, `${s.name}: the public list holds outside places only`);
  for (const w of pickups) assert.equal(homeAt(w.x, w.z, w.y), null, `pickup ${w.where}`);
  if (HAVE_PRIVATE) {
    assert.ok(spawnsInside.length > 0 && pickupsInside.length > 0);
    for (const s of spawnsInside) assert.equal(homeAt(s.x, s.z, s.y), s.home, `inside start place of the ${s.home}`);
    for (const w of pickupsInside) assert.equal(homeAt(w.x, w.z, w.y), w.home, 'inside pickup');
  }
  for (const p of PORTALS) {
    assert.equal(anyHeight(p.out[0], p.out[1]), null, `${p.id} out`);
    assert.equal(anyHeight(p.car[0], p.car[1]), null, `${p.id} car`);
    assert.equal(anyHeight(p.x, p.z), null, p.id);
  }
  for (const p of places) assert.equal(anyHeight(p.x, p.z), null, p.id);
  for (const [x, z] of [[4.5, 19], [4.5, -6], [10.5, 6], [9.5, 2], [5, -4.5], [0.85, -9.5], [97, 172], [1519, -353]]) assert.equal(anyHeight(x, z), null, `${x},${z}`);
  assert.equal(homeAt(Infinity, 0, 0), null);
  assert.equal(homeAt(NaN, NaN, NaN), null);
});

test('every home has a portal or a spot of its own that brings you out outside it', () => {
  for (const h of HOMES) {
    const p = PORTALS.find((q) => q.id === h.id);
    assert.ok(p || h.out, h.id);
    const out = p?.out ?? h.out;
    assert.equal(anyHeight(out[0], out[1]), null, h.id);
  }
  // The brick house has no portal: its spot is on its drive, open ground inside the game's edge, a few metres in front.
  const h = findHome('kapellenhoek_home');
  assert.equal(PORTALS.some((q) => q.id === h.id), false);
  const [x, z, yaw] = h.out;
  const edge = loadBounds(read('./bounds.json'));
  assert.ok(edge.map.inside(x, z), 'inside the game\'s edge (a game whose own edge leaves it out puts you back inside that, Game.putOut)');
  const d = distanceToHome(h.id, x, z);
  assert.ok(d > 3 && d < 6, `${d.toFixed(2)} m from the house`);
  const village = JSON.parse(readFileSync(new URL('../src/data/village.json', import.meta.url), 'utf8'));
  const near = village.prisms.filter((p) => p.d === undefined && p.p?.[0]?.some(([px, pz]) => Math.hypot(px - x, pz - z) < 12));
  const blocks = makeSolids(near.filter((p) => !(p.y1 - p.y0 > 5 && inPoly(...brickAt(8, 5), p.p[0]))), (px, pz) => terrain.height(px, pz)); // not the village's own block of the house, which the walk-in replaces
  assert.ok(blocks.boxFree(x, z, 0, 0.8, 0.8, 0.1, 1.9), 'nothing within 80 cm');
  const [fx, fz] = brickAt(8, 5); // it faces the house: the camera looks along (-sin yaw, -cos yaw)
  const toHouse = Math.atan2(-(fx - x), -(fz - z));
  assert.ok(Math.abs(Math.atan2(Math.sin(yaw - toHouse), Math.cos(yaw - toHouse))) < 0.3, 'facing the house');
});

test('panes: windows by where they stand, the end house by range, door glass by its door', () => {
  const pane = makePaneHomes({ prisms: house.prisms, doors: house.doors });
  const by = { house: 0, bungalow: 0, null: 0 };
  const glass = house.prisms.filter((p) => p.m === 'glass');
  for (const p of house.prisms) {
    if (p.m === 'glass') {
      assert.ok(Number.isInteger(p.glass), 'every pane block has its number');
      assert.ok(pane.has(p.glass));
      by[pane(p.glass)] += 1;
    } else assert.equal('glass' in p, false, 'only panes carry a number');
  }
  assert.ok(by.house >= 10, JSON.stringify(by));
  assert.equal(new Set(glass.map((p) => p.glass)).size, glass.length, 'no number twice');
  // The end house: its windows and its door glass, by range.
  for (let i = WALK_IN_GLASS; i < WALK_IN_GLASS + end.panes.length; i++) assert.equal(pane(i), 'molenhoek_end');
  assert.equal(pane(END_DOOR_GLASS), 'molenhoek_end');
  assert.equal(pane(4999), 'molenhoek_end');
  // The brick house: its windows and its door glass, by range; nothing past them is a pane.
  const k = WALK_INS.kapellenhoek_home;
  assert.ok(brick.panes.length > 10 && brick.panes.length < k.size, `${brick.panes.length} windows`);
  for (let i = k.glass; i < k.glass + brick.panes.length; i++) assert.equal(pane(i), 'kapellenhoek_home');
  for (const i of [k.doorGlass, k.doorGlass + k.size - 1, k.glass + k.size - 1]) assert.equal(pane(i), 'kapellenhoek_home', String(i));
  assert.ok(k.doorGlass + k.size <= PUBLIC_WALK_INS.keet.glass, 'the first four homes\' numbers end before the café\'s (shared/keet.mjs)');
  // The friends' house: its windows and its door glass by range, after the café's numbers, up to the server's limit.
  const fr = WALK_INS.friends_house;
  assert.equal(fr.glass, PUBLIC_WALK_INS.keet.doorGlass + PUBLIC_WALK_INS.keet.size, 'its numbers begin where the café\'s end');
  assert.equal(WALK_INS.molenhoek_home.glass, fr.doorGlass + fr.size, 'home 6\'s numbers begin where the friends\' house\'s end');
  assert.ok(friends.panes.length > 10 && friends.panes.length < fr.size, `${friends.panes.length} windows`);
  for (let i = fr.glass; i < fr.glass + friends.panes.length; i++) assert.equal(pane(i), 'friends_house');
  for (const i of [fr.doorGlass, fr.doorGlass + fr.size - 1, fr.glass + fr.size - 1]) assert.equal(pane(i), 'friends_house', String(i));
  // Home 6 on Molenhoek: its windows and its door glass by range, the last of the homes: the Sparrenhof's come after
  // (shared/sparrenhof.mjs), then the café on the corner's (shared/cornerCafe.mjs), up to the server's limit.
  const h6 = WALK_INS.molenhoek_home;
  assert.equal(CAFE_PANES.glass, h6.doorGlass + h6.size);
  assert.equal(CORNER_PANES.glass, CAFE_PANES.doorGlass + CAFE_PANES.size);
  assert.equal(PANE_LIMIT, CORNER_PANES.doorGlass + CORNER_PANES.size);
  for (const r of [CAFE_PANES, CORNER_PANES]) assert.equal(pane.has(r.glass) || pane.has(r.doorGlass), false, 'no home\'s');
  assert.ok(home6.panes.length > 10 && home6.panes.length < h6.size, `${home6.panes.length} windows`);
  for (let i = h6.glass; i < h6.glass + home6.panes.length; i++) assert.equal(pane(i), 'molenhoek_home');
  for (const i of [h6.doorGlass, h6.doorGlass + h6.size - 1, h6.glass + h6.size - 1]) assert.equal(pane(i), 'molenhoek_home', String(i));
  assert.equal(pane(5999), null, 'the insides\' own range ends where the brick house begins');
  for (const bad of [8000, 8001, 1e9]) assert.equal(pane.has(bad), false, String(bad));
  // Door glass: the number each leaf carries, in its door's home.
  let leaves = 0;
  for (const d of house.doors) {
    for (const p of d.panels) {
      if (!p.glass) continue;
      assert.ok(Number.isInteger(p.glassNo), `${d.id} glass has a number`);
      assert.equal(pane(p.glassNo), homeOfDoor(d.id), d.id);
      leaves++;
    }
  }
  assert.ok(leaves > 0);
  for (const bad of [-1, NaN, PANE_LIMIT, 1.5, DOOR_GLASS - 1 + 0.5]) assert.equal(pane.has(bad), false, String(bad));
  assert.equal(pane(NaN), null);
});

test('the bungalow team\'s start places by the driveway are open ground inside the game\'s edge, outside its bands', () => {
  const solids = makeSolids([...house.prisms, ...(house.surroundings?.prisms ?? [])], (x, z) => terrain.height(x, z));
  const edge = loadBounds(read('./bounds.json'));
  const mine = spawns.filter((s) => s.team === 'bungalow' && s.outside);
  assert.equal(mine.length, 3);
  for (const s of mine) {
    assert.ok(solids.boxFree(s.x, s.z, 0, 0.8, 0.8, 0.1, 1.9), `${s.name}: nothing within 80 cm`);
    assert.ok(edge.party.inside(s.x, s.z) && edge.map.inside(s.x, s.z), `${s.name}: inside the edges`);
    assert.equal(s.y, house.ground + terrain.height(s.x, s.z), `${s.name}: on the ground`);
    assert.ok(distanceToHome('bungalow', s.x, s.z) > 3, `${s.name}: well outside the bungalow`);
  }
});

test('one height rule: the page\'s body overlap with the barrier equals the server\'s feet in the band', () => {
  const [STEP_UP, HEIGHT] = [0.5, 1.8]; // src/player.ts
  for (const h of HOMES) {
    for (const b of h.bands) {
      const [lo, hi] = barrierHeights(b.y0, b.y1, STEP_UP, HEIGHT);
      for (let feet = b.y0 - 3; feet <= b.y1 + 3; feet += 0.01) {
        if (Math.abs(feet - b.y0) < 1e-6 || Math.abs(feet - b.y1) < 1e-6) continue; // the exact edges
        const page = !(hi <= feet + STEP_UP || lo >= feet + HEIGHT); // World.resolve skips a block above or below the body
        assert.equal(page, feet > b.y0 && feet < b.y1, `${h.id} band ${b.y0}..${b.y1} feet ${feet.toFixed(2)}`);
      }
    }
  }
});

test('the end house\'s garden: the lawn outside the house, on the ground', () => {
  const lawn = end.lawn;
  const mine = samples(lawn.p, 0.3).filter(([x, z]) => !homeAt(x, z, floor + 1) && !inPoly(x, z, end.outline));
  assert.ok(mine.length > 30, `${mine.length} lawn points`);
  for (const [x, z] of mine) {
    assert.equal(inEndGarden(x, z, lawn.y + 0.05), true, `${x},${z}`);
    assert.equal(inEndGarden(x, z, lawn.y + 6), false, 'not in the air');
  }
  for (const [x, z] of samples(end.outline)) assert.equal(inEndGarden(x, z, floor + 0.05), false, 'the house is no garden');
  for (const [x, z] of [[1480, -330], [1520, -340], [1495, -365]]) assert.equal(inEndGarden(x, z, lawn.y), false, 'outside the fence');
  const p = PORTALS.find((q) => q.id === 'molenhoek_end');
  assert.equal(inEndGarden(p.out[0], p.out[1], lawn.y), false, 'the portal is on the street side');
});
