// Whether one gets on foot from the street to where one should, walked by the page's own rules (world/collision.ts): every
// wall, hedge, fence, parked car, garden thing and model block a player meets.
//
//   node tools/dev/reach.mjs [--url http://localhost:5200/] [--port 9941] [--out shut.json] [--jump] [--all]
//
// Needs the dev server (window.briel). Two lists:
// - every front door one can see: a door with a drawn wall right before it (an annex's or a neighbour's: the map's data
//   and the street models have some) is only counted, `--all` lists those too;
// - the places the game sends or draws people to: benches, toys, the darts, every door one opens (homes, cafés, church:
//   one side of it), the start places, the racks' weapons, the gnomes, the spots of /location, the Zombies stall, the
//   roofs and tree huts with stairs, the bases and starts of the flag games.
// From 0.6 m before a door, or from a place, it walks outwards in steps of 0.3 m (0.1 where that finds no way) until it
// stands on a street (world/roadDetail.ts: the carriageway or what lies beside its kerb), or out in the open. Doors one
// opens are no obstacle, nor are horses and traffic, which move on. It goes to every home and café first: their insides
// come with you. It lists what it doesn't get away from, with what stands in the way: material, foot and top over the
// ground, place. `--jump`: what one can jump on to (0.9 m) doesn't stop it. A house's own back door on a walled yard is
// in the list too: look before you change anything.
import { writeFileSync } from 'node:fs';
import { launch, options, startGame } from './cdp.mjs';

const o = options({ url: 'http://localhost:5200/', port: '9941', out: '', jump: false, all: false });
const b = await launch({ port: Number(o.port), width: 640, height: 400 });
try {
  await startGame(b, o.url, { village: true });
  await b.sleep(4000);
  const count = await b.evaluate(`(async () => {
    const running = (path) => import(performance.getEntriesByType('resource').map((r) => r.name).filter((n) => n.includes(path)).pop() ?? path);
    const json = async (path) => (await fetch(path)).json();
    const W = briel.world, RADIUS = 0.24, UP = ${o.jump ? 0.9 : 0.5}, BODY = 1.8;

    const streets = new Map(), CELL = 8, key = (x, z) => Math.floor(x / CELL) * 100003 + Math.floor(z / CELL);
    const put = (map, x0, z0, x1, z1, what) => {
      for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++)
        for (let j = Math.floor(z0 / CELL); j <= Math.floor(z1 / CELL); j++) {
          const k = i * 100003 + j;
          if (!map.has(k)) map.set(k, []);
          map.get(k).push(what);
        }
    };
    for (const r of (await running('/src/world/roadDetail.ts')).streetRuns())
      for (let i = 0; i + 1 < r.p.length / 2; i++) {
        const [ax, az, bx, bz] = r.p.slice(2 * i, 2 * i + 4), wide = Math.max(...r.w.slice(2 * i, 2 * i + 4)) + 0.6;
        put(streets, Math.min(ax, bx) - wide, Math.min(az, bz) - wide, Math.max(ax, bx) + wide, Math.max(az, bz) + wide, [ax, az, bx - ax, bz - az, wide]);
      }
    const onStreet = (x, z) => (streets.get(key(x, z)) ?? []).some(([ax, az, dx, dz, wide]) => {
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
      return Math.hypot(x - ax - t * dx, z - az - t * dz) < wide;
    });

    // The things that move and stand in the way where they are now: a player's car, furniture; not a door's leaf.
    const leaves = new Set(briel.doors.doors.flatMap((d) => d.panels.map((p) => p.key)));
    const moving = new Map();
    for (const [name, s] of W.moving) if (!leaves.has(name) && !/^(traffic|horse|santa|bike)-/.test(name)) put(moving, s.minX - RADIUS, s.minZ - RADIUS, s.maxX + RADIUS, s.maxZ + RADIUS, { ...s, name: name });
    const inRing = (x, z, ring) => {
      let hit = false;
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [xi, zi] = ring[i], [xj, zj] = ring[j];
        if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) hit = !hit;
      }
      return hit;
    };
    const touches = (s, x, z) => {
      if (x + RADIUS < s.minX || x - RADIUS > s.maxX || z + RADIUS < s.minZ || z - RADIUS > s.maxZ) return false;
      if (s.rings.reduce((hit, ring) => (inRing(x, z, ring) ? !hit : hit), false)) return true;
      return s.rings.some((ring) => ring.some(([ax, az], i) => {
        const [bx, bz] = ring[(i + 1) % ring.length], dx = bx - ax, dz = bz - az;
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
        return Math.hypot(x - ax - t * dx, z - az - t * dz) < RADIUS;
      }));
    };
    /** What stands in the way of a body with its feet at y: null when free, else the solid. */
    const free = (x, z, y) => {
      for (const i of W.near(x - RADIUS, z - RADIUS, x + RADIUS, z + RADIUS)) {
        const s = W.solids[i];
        if (!s.off && W.hi(s, x, z) > y + UP && W.lo(s, x, z) < y + BODY && touches(s, x, z)) return s;
      }
      return (moving.get(key(x, z)) ?? []).find((s) => s.y1 > y + UP && s.y0 < y + BODY && touches(s, x, z)) ?? null;
    };

    const list = [];
    const door = (of, a, b, n, y) => list.push({ kind: 'front door', of, x: (a[0] + b[0]) / 2, z: (a[1] + b[1]) / 2, nx: n[0], nz: n[1], y });
    for (const [model, m] of Object.entries((await json('/src/data/modelDoors.json')).models))
      for (const [ax, az, bx, bz, nx, nz, kind] of m.doors.flat()) if (kind === 'd') door(model, [ax, az], [bx, bz], [nx, nz]);
    for (const s of (await running('/src/world/houseIndex.ts')).plannedSets) for (const d of s.openings ?? []) if (d.k === 'd' && !d.shed) door('generated', d.a, d.b, d.n, d.y[0]);

    const place = (kind, of, x, z, y) => list.push({ kind, of: String(of), x, z, y });
    const before = (x, z, yaw, d) => [x - Math.sin(yaw) * d, z - Math.cos(yaw) * d];
    for (const [i, [x, z, yaw, , , , at]] of (await running('/src/toys/benchPlaces.ts')).BENCHES.entries()) place('bench', i, ...before(x, z, yaw, 0.5), at ?? undefined);
    const round = (r) => Array.from({ length: 16 }, (_, i) => [r * Math.cos(i * Math.PI / 8), r * Math.sin(i * Math.PI / 8)]);
    for (const t of (await running('/src/toys/places.ts')).TOY_PLACES) list.push({ kind: 'toy', of: t.kind, x: t.x, z: t.z, sides: round(2.4) }); // beside it
    const toys = await running('/shared/toyPlaces.mjs');
    for (const t of toys.BOARDS) place('darts', t.id, ...toys.throwSpot(t), W.baseGround + t.floor);
    for (const d of briel.doors.doors) {
      const [p] = d.panels, a = p.a, c = p.b, l = Math.hypot(c.x - a.x, c.y - a.y) || 1, n = [-(c.y - a.y) / l, (c.x - a.x) / l];
      list.push({ kind: 'door', of: d.spec.id, x: (a.x + c.x) / 2, z: (a.y + c.y) / 2, y: d.spec.y0, sides: [[n[0] * 0.6, n[1] * 0.6], [-n[0] * 0.6, -n[1] * 0.6]] });
    }
    for (const s of await json('/shared/spawns.json')) place('start', s.name, s.x, s.z, s.y);
    for (const s of await json('/shared/pickups.json')) place('weapon', s.w + ' ' + s.where, s.x, s.z, s.y);
    for (const s of (await json('/shared/gnomes.json')).gnomes) place('gnome', s.id, s.x, s.z, s.y);
    for (const s of briel.places) place('/location', s.id, s.out[0], s.out[1]);
    for (const [id, x, z, yaw] of (await running('/shared/stall.mjs')).STALL_SPOTS) place('stall', id, ...before(x, z, yaw, 1.5));
    const cafe = briel.sparrenhof()?.cafe ?? briel.sparrenhof()?.data;
    for (const r of cafe?.roofs ?? []) place('roof', r.id, r.at.x, r.at.z, r.at.y);
    for (const h of cafe?.huts ?? []) for (const f of h.floors) place('tree hut', h.id, f.x, f.z, f.y);
    for (const f of Object.values((await running('/shared/flagFields.mjs')).FIELDS)) for (const [team, base] of Object.entries(f.bases)) for (const [i, [x, z]] of [base.stand, ...base.spawns].entries()) place(i ? 'flag start' : 'flag', f.id + ' ' + team, x, z);

    // Whether a drawn wall stands right before a door: the houses as our models draw them (world/drawnWalls.json, not in a
    // yard of theirs), else three rays out, a little apart, at the chest.
    const houses = Object.values((await json('/src/world/drawnWalls.json')).houses).flat();
    const inHouse = (x, z) => houses.some(([ring, ...yards]) => Math.abs(ring[0][0] - x) < 80 && Math.abs(ring[0][1] - z) < 80 && inRing(x, z, ring) && !yards.some((y) => inRing(x, z, y)));
    const three = await running('/deps/three.js');
    const ray = new three.Raycaster(), meshes = [];
    briel.three.scene.updateMatrixWorld(true);
    briel.three.scene.traverse((m) => { if (m.isMesh && !m.isSkinnedMesh && !m.isInstancedMesh && m.geometry?.attributes.position?.array?.length && !/sky|cloud|water|haze|shadow|snow/i.test(m.name)) meshes.push(m); });
    ray.far = 0.55;
    const hidden = (d) => {
      if ([0.35, 0.6].every((k) => inHouse(d.x + d.nx * k, d.z + d.nz * k))) return true;
      const y = Math.max(d.y ?? -Infinity, W.baseAt(d.x, d.z)) + 1.2;
      return [-0.25, 0, 0.25].filter((s) => {
        ray.set(new three.Vector3(d.x + d.nx * 0.12 - d.nz * s, y, d.z + d.nz * 0.12 + d.nx * s), new three.Vector3(d.nx, 0, d.nz));
        return ray.intersectObjects(meshes, false).some((h) => ![h.object.material].flat().every((m) => m.transparent));
      }).length > 1;
    };

    window.__reach = (from, to) => list.slice(from, to).map((d) => {
      const base = W.baseAt(d.x, d.z);
      if (d.kind === 'front door' && d.y !== undefined && d.y > base + 1.6) return null; // a balcony's
      const spots = d.nx !== undefined ? [0.6, 0.45, 0.8, 1.1].map((k) => [d.nx * k, d.nz * k])
        : d.sides ?? [[0, 0], ...[0.35, 0.7, 1.1].flatMap((r) => Array.from({ length: 8 }, (_, i) => [r * Math.cos(i * Math.PI / 4), r * Math.sin(i * Math.PI / 4)]))];
      const starts = [], walls = new Map();
      for (const [dx, dz] of spots) {
        const x = d.x + dx, z = d.z + dz, y = W.groundAt(x, z, (d.y ?? base) + (d.nx !== undefined ? 0.7 : 0.3), d.nx !== undefined ? 0.5 : 0.1).y; // not up on what stands there
        if (free(x, z, y) === null) starts.push([x, z, y]);
        if (starts.length > (d.nx !== undefined ? 0 : d.kind === 'bench' ? 24 : 2) && !d.sides) break; // a chair stands at its table, between others: from any side
      }
      const wall = (s, x, z) => {
        const over = (v) => +(v - W.baseAt(x, z)).toFixed(2);
        const w = walls.get(s) ?? { m: [s.name, s.mat].filter(Boolean).join(' '), foot: over(s.rings && s.lift !== undefined ? W.lo(s, x, z) : s.y0), top: over(s.lift !== undefined ? W.hi(s, x, z) : s.y1), x: +x.toFixed(1), z: +z.toFixed(1), n: 0 };
        w.n++;
        walls.set(s, w);
      };
      const tell = (size) => ({ kind: d.kind, of: d.of, x: +d.x.toFixed(1), z: +d.z.toFixed(1), size, hidden: d.nx !== undefined && hidden(d), walls: [...walls.values()].sort((p, q) => q.n - p.n).slice(0, 6) });
      let most = 0;
      for (const [STEP, start] of [0.3, 0.1].flatMap((step) => starts.map((s) => [step, s]))) {
        const seen = new Set([0]), queue = [[0, 0, start[2]]];
        for (let q = 0; q < queue.length; q++) {
          const [i, j, y] = queue[q], x = start[0] + i * STEP, z = start[1] + j * STEP;
          if (onStreet(x, z) && Math.abs(y - W.baseAt(x, z)) < 0.5) return null;
          if (queue.length * STEP * STEP > 3600) return null; // out in the open
          for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const k = (i + di) * 20011 + j + dj;
            if (seen.has(k)) continue;
            seen.add(k);
            const nx = x + di * STEP, nz = z + dj * STEP, ny = W.groundAt(nx, nz, y, UP).y;
            if (ny < y - 0.9) continue; // the way back up is a jump at most
            const hit = free(nx, nz, ny);
            if (hit === null) queue.push([i + di, j + dj, ny]);
            else wall(hit, nx, nz);
          }
        }
        most = Math.max(most, queue.length * STEP * STEP);
      }
      if (!starts.length) for (const [dx, dz] of spots.slice(0, 2)) {
        const x = d.x + dx, z = d.z + dz, y = W.groundAt(x, z, (d.y ?? base) + 0.7, 0.5).y, hit = free(x, z, y);
        if (hit) wall(hit, x, z);
      }
      return tell(+most.toFixed(1));
    }).filter(Boolean);
    window.__insides = list.filter((d) => ['door', 'bench', 'darts'].includes(d.kind)).reduce((to, d) => (to.some((p) => Math.hypot(p.x - d.x, p.z - d.z) < 30) ? to : [...to, d]), []).map((d) => [d.x, d.z, d.y ?? W.baseAt(d.x, d.z)]);
    window.__kinds = Object.entries(list.reduce((n, d) => ((n[d.kind] = (n[d.kind] ?? 0) + 1), n), {}));
    return list.length;
  })()`, true);
  const kinds = JSON.parse(await b.evaluate('JSON.stringify(window.__kinds)'));
  for (const to of JSON.parse(await b.evaluate('JSON.stringify(window.__insides)'))) {
    await b.evaluate(`briel.teleport(${to.join(', ')}); briel.player.flying = true;`);
    await b.sleep(3500);
  }
  const shut = [];
  for (let i = 0; i < count; i += 60) shut.push(...JSON.parse(await b.evaluate(`JSON.stringify(window.__reach(${i}, ${i + 60}))`)));
  if (o.out) writeFileSync(o.out, JSON.stringify(shut));
  const unseen = shut.filter((s) => s.hidden).length;
  console.log(kinds.map(([kind, n]) => `${n} ${kind}${n > 1 ? 's' : ''}: ${shut.filter((s) => s.kind === kind && !s.hidden).length} without a way to the street`).join('\n'));
  console.log(`${unseen} more front doors behind a drawn wall: nobody sees them`);
  for (const s of shut.filter((q) => o.all || !q.hidden)) console.log(`${s.kind} ${s.of} (${s.x}, ${s.z}) ${s.size} m2${s.hidden ? ', behind a wall' : ''}: ${s.walls.map((w) => `${w.m} ${w.foot}..${w.top} at ${w.x}, ${w.z}`).join('; ')}`);
} finally {
  await b.close();
}
