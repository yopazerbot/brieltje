import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Box3, Triangle, Vector3 } from 'three';
import { CHURCH_DOOR, makeChurch, churchPrisms } from './church.mjs';
import { homeAt, homeOfDoor } from './homes.mjs';
import { KEET_DOOR } from './keet.mjs';
import { CAFE_DOOR, makeCafe } from './sparrenhof.mjs';
import { makeTerrain } from './terrain.mjs';
import { loadBounds } from './bounds.mjs';
import { arenaOf, arenaEdge, villageGround } from './arenas.mjs';
import { makeNav, Horde } from './zombies.mjs';
import { noShoot } from './zones.mjs';
import { heliExit, heliFly, heliPlace, heliStart } from './heli.mjs';

const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url)));
const data = read('./church.json');
const house = read('../src/data/house_shell.json');
const village = read('../src/data/village.json');
const heliData = read('./heli.json');
const terrain = makeTerrain(read('./terrain.json'));
const height = (x, z) => terrain.height(x, z);
const church = makeChurch(data, house.ground+height(...data.origin));
const edge = arenaEdge(arenaOf('church'), loadBounds(read('./bounds.json')));
/** The place as the server makes it for a game (shared/arenas.mjs): the inside open, its doors a zombie's to shove. */
const cafeData = read('./sparrenhof.json');
const cafe = makeCafe(cafeData, house.ground + height(...cafeData.origin), read('./tree_huts.json'));
const place = villageGround(arenaOf('church'), edge, village, church, cafe);
const nav = makeNav({ prisms: place.prisms, height: place.relief(height, house.ground),
  base: house.ground, edge, areas: place.areas, doors: place.doors, shut: false, panes: 0 });
const seed = (p) => nav.seed(p.x, p.y, p.z);

test('the exported slate roof stays outside the tower stair void', () => {
  const glb=readFileSync(new URL('../public/models/church.glb',import.meta.url));
  assert.equal(glb.toString('ascii',0,4),'glTF');
  const jsonSize=glb.readUInt32LE(12), binStart=28+jsonSize;
  const model=JSON.parse(glb.toString('utf8',20,20+jsonSize));
  const node=model.nodes.find(n=>n.name==='church_slate');
  // The exporter bakes transforms and writes glTF's Y-up coordinates into the vertices.
  assert.ok(node && !node.matrix && !node.rotation && !node.translation && !node.scale);
  const voids=data.cuts.map(({box:[x0,n0,y0,x1,n1,y1]})=>
    new Box3(new Vector3(x0,y0,-n1),new Vector3(x1,y1,-n0)).expandByScalar(-.01));
  const nave=new Box3(new Vector3(-10.1,12.15,-.2),new Vector3(-9.9,12.5,.2));
  let checked=0, naveCovered=false;
  for(const primitive of model.meshes[node.mesh].primitives){
    const pos=model.accessors[primitive.attributes.POSITION], ids=model.accessors[primitive.indices];
    assert.equal(pos.componentType,5126);
    assert.equal(pos.type,'VEC3');
    const pv=model.bufferViews[pos.bufferView], iv=model.bufferViews[ids.bufferView];
    const po=binStart+(pv.byteOffset??0)+(pos.byteOffset??0), io=binStart+(iv.byteOffset??0)+(ids.byteOffset??0);
    const size=ids.componentType===5123?2:ids.componentType===5125?4:0;
    assert.ok(size,'expected unsigned short or integer indices');
    const vertex=(i)=>{
      const index=size===2?glb.readUInt16LE(io+i*size):glb.readUInt32LE(io+i*size);
      const off=po+index*(pv.byteStride??12);
      return new Vector3(glb.readFloatLE(off),glb.readFloatLE(off+4),glb.readFloatLE(off+8));
    };
    for(let i=0;i<ids.count;i+=3){
      const triangle=new Triangle(vertex(i),vertex(i+1),vertex(i+2));
      for(const box of voids)assert.ok(!box.intersectsTriangle(triangle),`slate triangle ${i/3} crosses the stair void`);
      naveCovered ||= nave.intersectsTriangle(triangle);
      checked++;
    }
  }
  assert.ok(checked>0);
  assert.ok(naveCovered,'the exterior nave roof must remain');
});

test('every step in the tower, the rooms, the loft and the firing bays join the outside ground, inside the church arena', () => {
  const entry = seed(church.anchors.entry);
  assert.ok(entry);
  assert.equal(church.anchors.stairs.length, 71);
  const { nave, altar, loft, bells } = church.anchors;
  const route = [nave, altar, loft, bells, ...church.anchors.stairs, church.anchors.roof,
    ...[-7,-.5,6].flatMap((x) => [-1.25,0,1.25].map((y) => church.point([x,y,12.7])))];
  for (const p of route) {
    assert.ok(edge.inside(p.x, p.z));
    assert.ok(!noShoot(p.x, p.z));
    const node = seed(p);
    assert.ok(node, JSON.stringify(p));
    assert.ok(Math.abs(nav.y(node.node)-p.y) < .5);
    assert.ok(nav.joined(entry.node, node.node), JSON.stringify(p));
  }
  nav.field([seed(church.anchors.roof).node]);
  assert.ok(nav.distance(entry.node) < 70, `${nav.distance(entry.node)} m from the door to the roof`);
});

test('the round arena closes indoor corner floors too, including after pane updates', () => {
  for (const p of nav.floors()) if (p.open) assert.ok(edge.inside(p.x,p.z));
  nav.setPanes([]);
  for (const p of nav.floors()) if (p.open) assert.ok(edge.inside(p.x,p.z));
});

test('the old solid church is replaced without removing any other village blocks', () => {
  const blocks = churchPrisms(village.prisms, church);
  assert.equal(blocks.filter((p) => p.lm === 'church').length,0);
  for (const p of village.prisms) if (p.lm !== 'church') assert.ok(blocks.includes(p));
  assert.ok(church.prisms.every((p) => p.y1 > p.y0 && p.p.flat().flat().every(Number.isFinite)));
});

test('walls and floors block attacks, while an open roof firing lane stays open', () => {
  const a=church.point([-7,0,13.9]), b=church.point([-5,0,13.9]);
  assert.ok(nav.reach(a.x,a.y,a.z,b.x,b.y,b.z));
  const inside=church.point([-15.93,1.6,8]), outside=church.point([-15.93,3.2,8]); // the tower's north wall
  assert.equal(nav.reach(inside.x,inside.y,inside.z,outside.x,outside.y,outside.z),false);
  const low=church.point([-7,0,10]), high=church.point([-7,0,14]);
  assert.equal(nav.reach(low.x,low.y,low.z,high.x,high.y,high.z),false);
});

test('the rail along the open well stops crossings at every guarded tread and leaves the view above clear', () => {
  // The well's edges (tools/church_plan.py WELL): the treads beside them, and the way across the edge from each.
  const [x0,x1,n0,n1]=[-17.01,-14.85,-1.07,1.07];
  let guarded=0;
  data.anchors.stairs.forEach(([x,n,y],i)=>{
    const k=i+1;
    if(k<20) return;                             // under the loft's floor: walls, partitions and the ground itself
    const edges=[[x<x0,[x0,n],[1,0]],[x>x1,[x1,n],[-1,0]],[n<n0,[x,n0],[0,1]],[n>n1,[x,n1],[0,-1]]].filter(([on])=>on);
    if(edges.length!==1) return;                 // a corner: the post
    const [,[ex,en],[dx,dn]]=edges[0];
    if((dx===0&&(ex<x0+.1||ex>x1-.1))||(dn===0&&(en<n0+.1||en>n1-.1))) return;
    const across=(rise)=>{
      // Keep the swipe short: the nav samples attacks every 10 cm, wider than a rail.
      const a=church.point([ex-dx*.08,en-dn*.08,y+rise]), b=church.point([ex+dx*.1,en+dn*.1,y+rise]);
      return nav.reach(a.x,a.y,a.z,b.x,b.y,b.z);
    };
    guarded++;
    assert.equal(across(1),false,`missing guard at step ${k}`);
    assert.ok(across(1.5),`view blocked above step ${k}`);
  });
  assert.ok(guarded>=35,`${guarded} guarded treads`);
});

test('its doors are its own and public, the way in and up stands open; none of its windows is a pane', () => {
  assert.deepEqual([...church.doorIds].sort(), ['church-front','church-porch','church-sacn','church-sacs','church-tower']);
  for (const id of church.doorIds) {
    assert.match(id, CHURCH_DOOR);
    assert.equal(homeOfDoor(id), null, id);
    assert.doesNotMatch(id, KEET_DOOR);
    assert.doesNotMatch(id, CAFE_DOOR);
  }
  for (const bad of ['house-out-1', 'church-', 'church-Front', 'spar-front']) {
    const other = structuredClone(data);
    other.doors[0].id = bad;
    assert.throws(() => makeChurch(other, 0), /not one of its own/, bad);
  }
  assert.ok(church.doors.filter((d) => ['church-front','church-porch','church-tower'].includes(d.id)).every((d) => d.open), 'the way in and up stands open');
  assert.ok(church.prisms.every((p) => !Number.isInteger(p.glass)));
});

test('the plain walls nobody looks past are closed from the ground to their top, stand before no doorway, and leave the tower\'s openings free', () => {
  const holds = (rings, x, z) => rings.reduce((k, r) => r.reduce((c, [ax, az], i) => {
    const [bx, bz] = r[(i + 1) % r.length];
    return az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax ? !c : c;
  }, k), false);
  const walls = church.prisms.filter((p) => p.n === 'church-wall');
  const floor = house.ground + height(...data.origin);
  assert.equal(church.sight.length, 24);
  church.sight.forEach((w, i) => {
    const [a, b, c, d] = w.p[0];
    // Along its middle, end to end and all the way up.
    const long = Math.hypot(b[0] - a[0], b[1] - a[1]) > Math.hypot(d[0] - a[0], d[1] - a[1]);
    const [p, q] = long ? [[(a[0] + d[0]) / 2, (a[1] + d[1]) / 2], [(b[0] + c[0]) / 2, (b[1] + c[1]) / 2]] : [[(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], [(d[0] + c[0]) / 2, (d[1] + c[1]) / 2]];
    for (let t = 0.02; t < 1; t += 0.04) {
      const x = p[0] + (q[0] - p[0]) * t, z = p[1] + (q[1] - p[1]) * t;
      for (let y = floor + 0.35; y < w.y1 - 0.01; y += 0.15) assert.ok(walls.some((k) => y > k.y0 && y < k.y1 && holds(k.p, x, z)), `wall ${data.sight[i]}: open at ${t.toFixed(2)}, ${(y - floor).toFixed(2)} m up`);
    }
  });
  for (const door of church.doors) for (const { a, b } of door.panels) for (const t of [0.1, 0.5, 0.9]) {
    const x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t;
    assert.ok(!church.sight.some((w) => holds(w.p, x, z)), door.id);
  }
  for (const [u, n] of [[-18.05, 0.42], [-18.05, -0.42], [-16.62, 2.1], [-16.76, -2.1]]) {
    const { x, z } = church.point([u, n, 0]);
    assert.ok(church.sight.every((w) => !holds(w.p, x, z) || w.y1 < floor + 5.6), 'the tower is looked out of');
  }
});

test('its rooms: each under its own roof, in no home, with a floor at the height it says; the square and the roof are outside', () => {
  const names = ['church-choir','church-nave','church-porch','church-sacristy','church-tower','church-transept'];
  assert.deepEqual([...new Set(church.rooms.map((r) => r.name))].sort(), names);
  for (const r of church.rooms) {
    const x = r.p.reduce((s, q) => s+q[0], 0)/4, z = r.p.reduce((s, q) => s+q[1], 0)/4;
    assert.ok(church.contains(x, z), r.name);
    assert.equal(homeAt(x, z, r.y+.1), null, r.name);
    assert.ok(r.top > r.y+2);
  }
  const { entry, nave, altar, loft } = church.anchors;
  for (const p of [nave, altar, loft]) assert.ok(church.contains(p.x, p.z));
  assert.ok(!church.contains(entry.x, entry.z), 'the entry is on the square');
  for (const [u, n] of [[-19, 0], [0, 6], [0, -6], [15, 0], [4.43, 9], [12, 9]]) { const p = church.point([u, n]); assert.ok(!church.contains(p.x, p.z), `${u}, ${n}`); }
});

test('what is there at Christmas only is no wall on the server, and the zombies walk round it all year', () => {
  assert.ok(church.seasonal.length > 0);
  assert.ok(church.seasonal.every((p) => p.season && !church.prisms.includes(p)));
  for (const p of church.seasonal) assert.ok(place.prisms.includes(p));
});

test('a player in the nave, in the choir, on the loft and in the bell chamber is reached by the wave', () => {
  for (const [name, p] of Object.entries({ nave: church.anchors.nave, altar: church.anchors.altar, loft: church.anchors.loft, bells: church.anchors.bells })) {
    let random=23;
    const rand=()=>{random=(random*1664525+1013904223)>>>0;return random/2**32;};
    const horde=new Horde(nav,nav.spawnSpots(),{home:church.anchors.entry,rand});
    const player={name:'inside-test',...p,alive:true,fighter:true,safe:false};
    horde.start(0);
    let hit=false;
    for(let now=0;now<=150_000&&!hit;now+=50){
      const events=horde.tick(now,.05,[player]);
      assert.ok(!events.some((e)=>e.type==='perch'||e.type==='perchOut'),name);
      hit=events.some((e)=>e.type==='swipe');
    }
    assert.ok(hit,name);
  }
});

test('a real wave reaches a roof player without an unreachable-perch exemption', () => {
  let random=17;
  const rand=()=>{random=(random*1664525+1013904223)>>>0;return random/2**32;};
  const roof=church.anchors.roof;
  const horde=new Horde(nav,nav.spawnSpots(),{home:church.anchors.entry,rand});
  const player={name:'roof-test',...roof,alive:true,fighter:true,safe:false};
  horde.start(0);
  let hit=false,highest=-Infinity;
  for(let now=0;now<=180_000;now+=50){
    const events=horde.tick(now,.05,[player]);
    assert.ok(!events.some((e)=>e.type==='perch'||e.type==='perchOut'));
    if(events.some((e)=>e.type==='swipe')){hit=true;break;}
    for(const z of horde.zombies.values()) highest=Math.max(highest,z.y);
  }
  assert.ok(hit,`highest zombie ${highest}, roof ${roof.y}`);
});

test('a big zombie can also climb the tower and attack on the roof', () => {
  const horde=new Horde(nav,nav.spawnSpots(),{home:church.anchors.entry});
  const p=church.anchors.entry, roof=church.anchors.roof;
  horde.phase='wave'; horde.wave=5;
  horde.zombies.set(1,{id:1,kind:4,...p,node:seed(p).node,yaw:0,speed:0,top:.9,
    hp:100,max:100,damage:20,act:'walk',actAt:0,until:0,struck:false,next:0,downAt:0,target:null});
  let hit=false;
  for(let now=0;now<240_000;now+=50){
    const ev=horde.tick(now,.05,[{name:'roof-test',...roof,alive:true,fighter:true,safe:false}]);
    if(ev.some(e=>e.type==='swipe')){hit=true;break;}
  }
  assert.ok(hit,JSON.stringify(horde.zombies.get(1)));
});

// The landing deck at the walk's end (tools/church_access.py "pad"): local x 8 to 14, y within 5, top 12.70; nets
// 0.30 lower out to y 6.5.
const ground0 = church.point([0, 0, 0]).y;
const at = (x, y, z) => church.point([x, y, z]);
const floorNode = (p) => {
  const n = seed(p);
  return n && Math.abs(nav.y(n.node) - p.y) < 0.1 ? n.node : null;
};

test('the walk runs on over its end onto the landing deck and its nets, at one level, without a jump', () => {
  const entry = seed(church.anchors.entry).node;
  const pad = church.anchors.pad;
  assert.ok(Math.abs(pad.y - (ground0 + 12.7)) < 1e-6);
  assert.ok(Math.abs(church.anchors.padYaw - (data.yaw - Math.PI)) < 1e-9);
  for (const p of [at(7.6, 0, 12.7), at(8.4, 0, 12.7), pad, at(13.6, 4.5, 12.7), at(8.4, -4.5, 12.7), at(11, 5.8, 12.4), at(11, -5.8, 12.4)]) {
    const n = floorNode(p);
    assert.ok(n !== null, `no floor at ${JSON.stringify(p)}`);
    assert.ok(nav.joined(entry, n), `not joined to the entry: ${JSON.stringify(p)}`);
    assert.ok(edge.inside(p.x, p.z) && !noShoot(p.x, p.z));
  }
});

test("the deck's rails and the nets' low edge stop a walker and keep the slates beside it apart", () => {
  const deck = floorNode(church.anchors.pad);
  // Beyond the east rail: the choir's ridge, 0.25 m lower (a step, were the rail not there).
  let ridge = 0;
  for (const p of [at(14.3, 0, 12.45), at(14.3, 0.1, 12.45), at(14.45, -0.1, 12.45)]) {
    const n = seed(p);
    if (!n || Math.abs(nav.y(n.node) - p.y) > 0.2) continue;
    ridge++;
    assert.ok(!nav.joined(deck, n.node), `the ridge past the east rail joins the deck: ${JSON.stringify(p)}`);
  }
  assert.ok(ridge > 0, 'the ridge past the east rail is a floor of its own');
  // A swipe through the rails at their heights is stopped; above them the view is open.
  for (const [a, b] of [[[13.8, 2, 13.2], [14.25, 2, 13.2]], [[8.2, 3, 13.2], [7.75, 3, 13.2]], [[11, 6.3, 12.9], [11, 6.75, 12.9]]]) {
    const p = at(...a), q = at(...b);
    assert.equal(nav.reach(p.x, p.y, p.z, q.x, q.y, q.z), false, `open between ${a} and ${b}`);
    assert.ok(nav.reach(p.x, p.y + 1.2, p.z, q.x, q.y + 1.2, q.z), `view blocked above ${a}`);
  }
});

test("every new solid of the deck lies inside the church's area and the Zombies circle; its drawing is no block", () => {
  const [x0, y0, x1, y1] = data.area;
  const pads = data.visible.filter((p) => p.n.startsWith('church-pad'));
  assert.ok(pads.length > 10);
  for (const p of pads) {
    for (const [x, y] of p.p[0]) {
      assert.ok(x >= x0 && x <= x1 && y >= y0 && y <= y1, `${p.n} outside the area at ${x}, ${y}`);
      const w = at(x, y, 0);
      assert.ok(edge.inside(w.x, w.z), `${p.n} outside the Zombies circle at ${x}, ${y}`);
    }
    assert.ok(p.y1 <= 12.7 + 1.05 + 1e-6, `${p.n} higher than the rails`);
  }
  assert.deepEqual([...new Set(pads.map((p) => p.n))].sort(), ['church-pad', 'church-pad-net', 'church-pad-rail']);
  assert.ok(data.pad && data.pad.lights.length >= 12 && data.anchors.pad);
});

for (const [name, spot] of [['the deck', () => church.anchors.pad], ['a net', () => at(11, -5.8, 12.4)]]) {
  test(`a real wave, and a big zombie, reach a player on ${name} without the unreachable-perch rule`, () => {
    let random = 23;
    const rand = () => { random = (random * 1664525 + 1013904223) >>> 0; return random / 2 ** 32; };
    const p = spot();
    const player = { name: 'pad-test', x: p.x, y: p.y, z: p.z, alive: true, fighter: true, safe: false };
    const horde = new Horde(nav, nav.spawnSpots(), { home: church.anchors.entry, rand });
    horde.start(0);
    let hit = false;
    for (let now = 0; now <= 240_000; now += 50) {
      const events = horde.tick(now, 0.05, [player]);
      assert.ok(!events.some((e) => e.type === 'perch' || e.type === 'perchOut'));
      if (events.some((e) => e.type === 'swipe')) { hit = true; break; }
    }
    assert.ok(hit, `no zombie reached ${name}`);
    const big = new Horde(nav, nav.spawnSpots(), { home: church.anchors.entry });
    const e = church.anchors.entry;
    big.phase = 'wave'; big.wave = 5;
    big.zombies.set(1, { id: 1, kind: 4, ...e, node: seed(e).node, yaw: 0, speed: 0, top: 0.9, hp: 100, max: 100, damage: 20, act: 'walk', actAt: 0, until: 0, struck: false, next: 0, downAt: 0, target: null });
    let bigHit = false;
    for (let now = 0; now < 300_000; now += 50) {
      if (big.tick(now, 0.05, [player]).some((ev) => ev.type === 'swipe')) { bigHit = true; break; }
    }
    assert.ok(bigHit, `the big zombie did not reach ${name}: ${JSON.stringify(big.zombies.get(1))}`);
  });
}

test('getting out of a helicopter on the deck puts you on the deck, a net or the walk, never across a rail onto the slates', () => {
  const inRing = (x, z, r) => {
    let c = false;
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const [xi, zi] = r[i], [xj, zj] = r[j];
      if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
    }
    return c;
  };
  const inside = (x, z, p) => inRing(x, z, p.p[0]) && !p.p.slice(1).some((h) => inRing(x, z, h));
  const solids = churchPrisms(village.prisms, church);
  const near = solids.filter((p) => p.p[0].some(([x, z]) => Math.hypot(x - church.anchors.pad.x, z - church.anchors.pad.z) < 40));
  const floorAt = (x, z, top) => {
    let g = { y: house.ground + height(x, z), n: 'ground' };
    for (const p of near) if (p.y1 <= top && p.y1 > g.y && inside(x, z, p)) g = { y: p.y1, n: p.n };
    return g;
  };
  const ground = (x, z, top) => floorAt(x, z, top).y;
  const steps = heliData.size.steps;
  let outs = 0;
  for (let x = 9.0; x <= 13.0; x += 0.5) {
    for (let y = -4; y <= 4; y += 0.5) {
      for (let k = 0; k < 8; k++) {
        const hub = at(x, y, 12.7);
        const s = heliStart({ x: hub.x, y: hub.y, z: hub.z, yaw: church.anchors.padYaw + (k * Math.PI) / 4 });
        const out = heliExit(s, steps, ground, () => true);
        assert.ok(out, `stuck aboard at ${x}, ${y}, turned ${k}`);
        const f = floorAt(out.x, out.z, out.y + 0.01);
        assert.ok(['church-pad', 'church-pad-net', 'church-roof'].includes(f.n) && Math.abs(f.y - out.y) < 1e-6,
          `out onto ${f.n} at ${f.y - ground0} from ${x}, ${y}, turned ${k}`);
        outs++;
      }
    }
  }
  assert.ok(outs > 1000);
});

test("heli.json's church pad and its machine's park are the deck's middle (church.json anchors.pad), across the axis", () => {
  const pad = heliData.pads.find((p) => p.id === 'church');
  const machine = heliData.machines.find((m) => m.id === 'church');
  const a = church.anchors.pad;
  for (const q of [pad, machine.park]) {
    assert.ok(Math.hypot(q.x - a.x, q.z - a.z) < 0.01, `${JSON.stringify(q)} against ${JSON.stringify(a)}`);
    assert.ok(Math.abs(q.y - a.y) < 0.01);
    assert.ok(Math.abs(Math.atan2(Math.sin(q.yaw - church.anchors.padYaw), Math.cos(q.yaw - church.anchors.padYaw))) < 0.001);
  }
  assert.deepEqual([pad.w, pad.l], data.pad.size);
  assert.ok(!pad.planned);
});

test('let down over the deck at any heading, the pad turns the nose along the deck before the skids touch', () => {
  const pad = { ...church.anchors.pad, yaw: church.anchors.padYaw, long: true };
  const solids = churchPrisms(village.prisms, church).filter((p) => p.p[0].some(([x, z]) => Math.hypot(x - pad.x, z - pad.z) < 20));
  const inRing = (x, z, r) => {
    let c = false;
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const [xi, zi] = r[i], [xj, zj] = r[j];
      if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
    }
    return c;
  };
  const ground = (x, z, top) => {
    let g = house.ground + height(x, z);
    for (const p of solids) if (p.y1 <= top && p.y1 > g && inRing(x, z, p.p[0])) g = p.y1;
    return g;
  };
  for (let k = 0; k < 8; k++) {
    const s = heliStart({ x: pad.x, y: pad.y, z: pad.z, yaw: pad.yaw + (k * Math.PI) / 4 });
    heliPlace(s, pad.x, pad.y + 4, pad.z, s.yaw, 1);
    Object.assign(s, { ground: false, holdY: pad.y + 4, heightHeld: true, coll: 0.5 });
    const env = { ground, ceiling: Infinity, wind: [0, 0], edge: null, pad };
    let t = 0;
    for (; t < 20 && !s.ground; t += 0.05) heliFly(s, { lift: -1 }, env, 0.05);
    heliFly(s, { lift: -1 }, env, 1);
    const off = Math.abs(Math.atan2(Math.sin(2 * (s.yaw - pad.yaw)), Math.cos(2 * (s.yaw - pad.yaw)))) / 2;
    assert.ok(s.ground && Math.abs(s.y - pad.y) < 0.05, `turned ${k * 45} degrees: ground ${s.ground}, ${s.y - pad.y} over the deck`);
    assert.ok(off < 0.05, `turned ${k * 45} degrees: it came down ${(off * 180) / Math.PI} degrees off the deck's line`);
  }
});

test('hovering above the roof still triggers the existing unreachable-perch rule', () => {
  const horde=new Horde(nav,nav.spawnSpots(),{home:church.anchors.entry});
  horde.start(0);
  const p={name:'hover-test',...church.anchors.roof,y:church.anchors.roof.y+8,alive:true,fighter:true,safe:false};
  let warned=false,out=false;
  for(let now=0;now<=20_000;now+=50){
    const ev=horde.tick(now,.05,[p]);
    warned ||= ev.some(e=>e.type==='perch');out ||= ev.some(e=>e.type==='perchOut');
  }
  assert.ok(warned && out);
});
