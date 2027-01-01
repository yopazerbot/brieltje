// The shared house: the logged-in players over WebSocket (16 at once unless the admin allows fewer).
// Players send their position 20 times a second while they move (a few times a second standing
// still); twenty times a second the server sends every page what moved (shared/wire.mjs: players,
// cars, horses, strongmen), and forwards chat, door changes and shots. The admin can kick players.
// Every two seconds the server pings each page and keeps the time there and back.
//
// Combat (players in Action mode only): the shooter's browser reports a hit,
// the server checks it is plausible and keeps health, kills, deaths, points,
// respawns and rounds. Players in Explore mode can't be hurt.
//
// The cars (shared/car.json: the Tesla and the Model 3 at home, a Model Y and a Model 3 by the
// church): one of each for everyone. One player at a time drives a car and one more can ride
// along as the passenger; the driver's position updates are the car's, so they may move at the
// car's speed, and the passenger is where the car is (server/carSeats.mjs). A car stays where they leave it
// and is back in its parking spot when the server restarts.
//
// The bikes (shared/bike.json: one against the main house, one at the bungalow, racks by the
// portals): one player rides each at a time, and their position updates are the bike's, so they
// may move at a bike's speed while (and only while) they ride one. Like a car, a bike keeps its
// rider out of the fighting. Each bike stays where it is left until the server restarts.
//
// The helicopters (server/helis.mjs): a pilot and three passengers each; the pilot's state is the machine's pose, held
// to the flight's caps and kept out of the code-locked homes; everyone aboard is out of every fight and game.
//
// More Teslas are spawned with /tesla (at most PLACED.max, see placeCar): each is a car like
// the others, kept in the database where it was put, gone with the furniture's clear or reset.
//
// The portals (shared/portals.mjs): a player on one asks to travel to another, or types /church
// in the chat (when the admin allows it); the server checks it and moves them (see travel()).
// From the chat (or the menu's list) also to a street: /location kapellenhoek (shared/places.json).

import { randomInt } from 'node:crypto';
import { rampBlocks } from '../shared/bigRamp.mjs';
import { lookCode, parseLook } from '../shared/look.mjs';
import { readFileSync } from 'node:fs';
import { WebSocketServer } from 'ws';
import { KINDS, Modes } from './modes.mjs';
import { bruteDamage, hurtBy, newBrute, stepBrute } from '../shared/brutes.mjs';
import { makeTerrain } from '../shared/terrain.mjs';
import { loadBounds } from '../shared/bounds.mjs';
import { CAR_REACH, PORTALS, portalNear, REACH } from '../shared/portals.mjs';
import { HOMES, homeAt, homeOfDoor, inEndGarden, makePaneHomes, PANE_LIMIT, pieceHomeAt, registerDoors } from '../shared/homes.mjs';
import { mergeHouse } from '../shared/insideData.mjs';
import { defaultLayout, housePacks, packFor } from './insides.mjs';
import { HomeGate } from './homeGate.mjs';
import { noShoot } from '../shared/zones.mjs';
import { CAT_SLACK, catWalk, catWithin } from '../shared/cats.mjs';
import { buildVillagers, villagerHittable, VILLAGER_DOWN_S, VILLAGER_HIT_MAX, VILLAGER_HIT_MS, VILLAGER_PAINT_S, VILLAGER_RANGE, VILLAGER_SHOT_MAX } from '../shared/villagers.mjs';
import { boxesOverlap, boxPoints, clearOfPortals, indoorBlocks, makeIndoors, makeSolids } from '../shared/parking.mjs';
import { bikeFields, bruteEntry, carFields, heliFields, horseFields, playerFields, PROTO, TICK_MS } from '../shared/wire.mjs';
import { startingWeapons } from '../shared/loadout.mjs';
import { LASER_MESSAGES, laserEnd, laserPull } from './laserGate.mjs';
import { houseAreas, MAX_ADMIN_WAVE } from '../shared/zombies.mjs';
import { NavCache } from './navCache.mjs';
import { zombieTrunks } from '../shared/trees.mjs';
import { LOOT } from '../shared/loot.mjs';
import { stallBox, stallSpot } from '../shared/stall.mjs';
import { cycleTime, DEFAULT_CHOICE, isChoice, newCycle, runOf, seasonCycle, skipCycle, SPEEDS, winterAt, withSpeed } from '../shared/moods.mjs';
import { arenaEdge, arenaHome, arenaSpots, ARENAS, portalOf, villageGround } from '../shared/arenas.mjs';
import { churchPrisms, makeChurch } from '../shared/church.mjs';
import { loftsAt } from '../shared/lofts.mjs';
import { roofwayPrisms } from '../shared/roofways.mjs';
import { cafePrisms, makeCafe } from '../shared/sparrenhof.mjs';
import { cornerPrisms, makeCornerCafe } from '../shared/cornerCafe.mjs';
import { hallShutIn, hallShutPrisms, makeLanHall } from '../shared/lanHall.mjs';
import { DROP, dropFrom, dropSize, HOME_DROP } from '../shared/parachute.mjs';
import { BikeHits } from './bikeHits.mjs';
import { BrookSpirit } from './brookSpirit.mjs';
import { CarSeats, SEAT_REFUSED } from './carSeats.mjs';
import { guestsOf } from '../shared/partyGuests.mjs';
import { ToyTables } from './toyTables.mjs';
import { ARMS, Treats } from './treats.mjs';
import { HorseRide } from './horseRide.mjs';
import { Jumping, readCourse } from './jumping.mjs';
import { CarSmash } from './carSmash.mjs';
import { freeFight, shielded } from './carHits.mjs';
import { CarBail } from './carBail.mjs';
import { Falls } from './falls.mjs';
import { HeartField, wound } from './hearts.mjs';
import { CarPush } from './carPush.mjs';
import { HeliCrash } from './heliCrash.mjs';
import { smashPieces } from '../shared/smash.mjs';
import { Football } from './football.mjs';
import { GoalTracker, readGoals } from './goals.mjs';
import { blastPoint } from './grenade.mjs';
import { paneSpots, paneWithin } from './paneReach.mjs';
import { doorSpots, doorWithin } from './doorReach.mjs';
import { setBounded } from './bounded.mjs';
import { cutOff } from './cutOff.mjs';
import { MESSAGE_TYPES } from './messages.mjs';
import { HELI_DOWN, HELI_SPEED, Helis } from './helis.mjs';
import { VehicleDamage } from './vehicleDamage.mjs';
import { Host } from './host.mjs';
import { clientIp } from './auth.mjs';
import { FlagGuards } from './flagGuards.mjs';
import { Police } from './police.mjs';
import { TeamStarts } from './teamStarts.mjs';
import { truckSpec } from '../shared/assaultFields.mjs';
import { monitor } from './monitor.mjs';
import { capacity } from './capacity.mjs';
import { fault, GAP_MS, guard, safely, STUCK_MS, wedged } from './guard.mjs';
import { backlog, SLOW_CLOSE } from './backpressure.mjs';
import { metrics } from './metrics.mjs';
import { links } from './linkQuality.mjs';
import { words } from './words.mjs';
import { makeKeet } from '../shared/keet.mjs';
import { solidVillage } from '../shared/solidBlocks.mjs';
import { MARKET_PRISMS, sightPrisms } from './sightWorld.mjs';
import { marketAt } from '../shared/calendar.mjs';
import { RUN } from '../shared/pace.mjs';
import { treatCode } from '../shared/treats.mjs';
import { Baubles } from './baubles.mjs';
import { ChurchLife } from './churchLife.mjs';
import { StreetCars } from './streetCars.mjs';
import { storedJson } from './storedJson.mjs';
import { streetOf, streetSpec } from '../shared/streetCars.mjs';
import { fireClock, HitCheck, makeSight, note, notedAt, WAIT } from './hitCheck.mjs';
import { ASSIST, MEND, mend, Wounds } from './wounds.mjs';
import { HARDCORE } from './part2.mjs';

/** /parachute (manualDrop): once every CHUTE_MS, and not within HURT_CALM_MS of being hit. */
const CHUTE_MS = 60_000;
/** A parachute opened in the air (baseJump): at most once every BASE_MS, coming down at BASE_SINK m/s or faster. */
const BASE_MS = 15_000;
const BASE_SINK = 1.5;
const HURT_CALM_MS = 10_000;
// How many may play at once on a fresh server: no number (0), as many as the server carries (server/capacity.mjs; Yoshi,
// 12 Dec 2026: "don't put hard cap at 32 players"). The admin may still set one (the host page, the in-game menu; Yoshi,
// 21 Nov 2026: "It should be defined in admin dashboard"), lower or higher; a join past it is refused (full), and what
// is kept per player stays per player. Every player's moves go to every other one, so the server's work grows with the
// square of it (tools/dev/crowd.mjs measures it).
const DEFAULT_PLAYERS = 0;
/** The most watch views at once, the open world and the duel's rooms together (src/watch.ts: the admin's watch page shows up to four, a second screen four more). */
const MAX_WATCHERS = 8;
const KEYFRAME = 20; // ticks: everything goes to every page at least this often (once a second), moved or not
const PING_MS = 2000;
/** The most names `roles` and `lastPos` hold (setBounded): far more than play in an evening, the oldest go first. */
const NAMES_KEPT = 5000;
/** The close for a page that sent ten times the flood guard's 80 messages in one second (handle). */
const FLOOD_CLOSE = 4009;
// A page that sends nothing this long, not even the answer to a ping (a phone or tablet gone to sleep,
// Wi-Fi gone without a goodbye), is let go: its connection can stay open on our side for many minutes,
// and with it its place in the house, the car it drove and its part in a game ("it" in tag).
const SILENT_MS = 30_000;
/** The score list for a draw or holster goes out at most this often (four a second), for all players together (armedScores). */
const SCORES_MS = 250;
/** The server's own clock for the ticks (ms): monotonic, unlike the wall clock. */
const mono = () => Math.round(performance.now());
/** ms between two `look` messages one player may send (the character screen's changes) */
const LOOK_MS = 1000;
const COLORS = ['#f2b33d', '#4fa3e0', '#e0614f', '#5cc28a', '#c77dff', '#ff8fab', '#7ae0e6', '#f4e04d', '#a0c4ff', '#ff9f43', '#b8e994', '#e66767', '#9aa5b1', '#d4a373', '#70d6ff', '#e9c46a',
  '#c9184a', '#2a9d8f', '#8338ec', '#fb8500', '#06d6a0', '#ef476f', '#118ab2', '#ffd166', '#9b5de5', '#f15bb5', '#00bbf9', '#80b918', '#bc6c25', '#ff006e', '#3a86ff', '#e5989b'];

const shared = (file) => JSON.parse(readFileSync(new URL(`../shared/${file}`, import.meta.url), 'utf8'));
const SPAWNS = shared('spawns.json');
const WEAPONS = shared('weapons.json'); // damage, pellets and fire rate per weapon
const GRENADE = shared('grenade.json'); // how many each player carries, when one is back, fuse, blast
const PICKUPS = shared('pickups.json');
const CATS = shared('cats.json'); // cats walk on a shared clock; the server only keeps who is down
const CLOWNS = shared('clowns.json'); // clowns and strongmen too; the admin adds and removes them
const kindOf = (k) => (typeof k === 'string' && Object.hasOwn(CLOWNS.kinds, k) ? k : 'clown');
const FIGHT = CLOWNS.kinds.strongman.fight; // how the strongmen fight back (shared/brutes.mjs)

/** The relief of the surroundings (shared/terrain.mjs): heights above the flat ground. */
const TERRAIN = makeTerrain(JSON.parse(readFileSync(new URL('../shared/terrain.json', import.meta.url), 'utf8')));
/** Where anyone can be: the relief's grid (the house, the ring, the village of Smetlede and Molenhoek to its end, with a margin). */
const AREA = {
  x0: TERRAIN.x0, x1: TERRAIN.x0 + (TERRAIN.nx - 1) * TERRAIN.step,
  z0: TERRAIN.z0, z1: TERRAIN.z0 + (TERRAIN.nz - 1) * TERRAIN.step,
};
/** A position from a message, kept within the area (heights: from below the lowest ground to above the flying ceiling). */
const where = (m) => ({ x: num(m.x, AREA.x0, AREA.x1), y: num(m.y, -20, 200), z: num(m.z, AREA.z0, AREA.z1) });
/**
 * The edge of the game (tools/bounds.py, shared/bounds.mjs): the outline round the built-up area, the
 * one round the two houses while a game in the house runs, and the flying ceiling. Inside AREA.
 */
const BOUNDS = loadBounds(shared('bounds.json'));
/** The house data (src/data/): the house and its surroundings, and the village. */
const houseData = (file) => JSON.parse(readFileSync(new URL(`../src/data/${file}`, import.meta.url), 'utf8'));
/** The villagers, on the shared clock (shared/villagers.mjs): the same list the pages build from the same paths. */
const VILLAGERS = buildVillagers(houseData('villagers.json'));
const PARTY_GUESTS = guestsOf(VILLAGERS); // of them, who comes to dance when there is a party in the Sparrenhof (server/toyTables.mjs)
/** ms: how long after the server set off a player's blast its page may still name the villagers it caught */
const BLAST_MS = 1500;
// The house data is the shell plus the insides of the main house and the bungalow, when the private data holds them
// (server/insides.mjs). The server uses the insides for its own sums (walls, floors, the zombies); a page gets one only
// with the home's right (server/homes.mjs).
const PACKS = housePacks();
const HOUSE = mergeHouse(houseData('house_shell.json'), PACKS);
for (const p of PACKS) registerDoors(p.id, p.doors.map((d) => d.id));
// Both solid where our models draw their houses' walls, as on the page (shared/solidBlocks.mjs).
if (HOUSE.surroundings) HOUSE.surroundings = solidVillage(HOUSE.surroundings);
const VILLAGE = solidVillage(houseData('village.json'));
/** What a car breaks at speed, by number (shared/smash.mjs): the ring's hedges, fences and young trees, then the village's. */
const SMASH_PIECES = smashPieces([{ prisms: HOUSE.surroundings?.prisms, trees: HOUSE.surroundings?.trees }, { prisms: VILLAGE.prisms, trees: VILLAGE.trees }]);
/** The café at the church (shared/keet.mjs): public, no home. Only its door ids and pane numbers matter here. */
const KEET = makeKeet(houseData('keet_shell.json'), houseData('keet_rooms.json'));
const CHURCH_DATA = shared('church.json');
const CHURCH = makeChurch(CHURCH_DATA, HOUSE.ground + TERRAIN.height(...CHURCH_DATA.origin));
/** The scaffold, the stagings and the gangway of the ways over the roofs there: solid here as on the page. */
const ROOFWAYS = roofwayPrisms(shared('roofways.json'));
/** The floors on the roofs and the ways the zombies climb up to them, per Zombies place (tools/roofwalk.mjs) */
const LOFTS = shared('lofts.json');
const CLIMBS = shared('climbs.json');
const CAFE_DATA = shared('sparrenhof.json');
const HUTS_DATA = shared('tree_huts.json');
/** The café Sparrenhof's blocks with its stairs to the roofs, in place of its plain block, and the tree huts (shared/sparrenhof.mjs) */
const CAFE = makeCafe(CAFE_DATA, HOUSE.ground + TERRAIN.height(...CAFE_DATA.origin), HUTS_DATA);
const CORNER_DATA = shared('corner_cafe.json');
/** The café on the corner by the church, its rooms in place of its plain block (shared/cornerCafe.mjs) */
const CORNER = makeCornerCafe(CORNER_DATA, HOUSE.ground + TERRAIN.height(...CORNER_DATA.origin));
/** The cafés everyone walks into: their doors and panes are no home's, nobody needs a right for them. */
const CAFES = [KEET, CAFE, CORNER];
/**
 * The hall beside the school (shared/lanHall.mjs): everyone walks in, but in Zombies and the games of two teams its outer doors stay
 * shut (hallTick), so for a game's grid, for what is put down and for what stops a shot it is the plain block it was, with its piers.
 */
const HALL_DATA = shared('lan_hall.json');
const HALL = makeLanHall(HALL_DATA, HOUSE.ground + TERRAIN.height(...HALL_DATA.origin));
VILLAGE.prisms = hallShutPrisms(VILLAGE.prisms ?? [], HALL);
/** ms: an outer door opened from inside during such a game (somebody still in there) falls shut again after this. */
const HALL_LET_OUT = 6000;
/** A Zombies place's village ground (its blocks, hedges, trunks and areas): the same every game, made once per place. */
const villageGrounds = new Map();
const villageGroundOf = (arena, edge) => {
  if (!villageGrounds.has(arena.id)) villageGrounds.set(arena.id, villageGround(arena, edge, VILLAGE, CHURCH, CAFE, KEET, CORNER, ROOFWAYS));
  return villageGrounds.get(arena.id);
};
/** The least time between two starts or stops of a game in one room (any player in it). */
const ROOM_MODE_MS = 5000;
/**
 * A spot on every named street (tools/places.py): where /location kapellenhoek takes you, on foot
 * (`out`) or with the car (`car`). Only these: a trip never ends where the page says. A spot
 * outside the edge (the edge changed, places.json not made again) is left out.
 */
const PLACES = new Map(
  shared('places.json').places
    .filter((p) => BOUNDS.map.inside(p.x, p.z) && BOUNDS.map.inside(p.car[0], p.car[1]))
    .map((p) => [p.id, { id: p.id, street: true, out: [p.x, p.z, p.yaw], car: p.car }]),
);

/**
 * Where a strongman has room to stand: a map of the ground in 1 m squares with every wall, hedge,
 * fence and house from the house data marked (anything from 0.4 to 2.5 m above the ground: on
 * the relief a house stands at the ground's height in its middle, a hedge or fence (d) follows it).
 * The house's blocks, the surroundings', the two portal streets' models' (src/data/homestreet.json: the new house
 * beside the main house, the fields' fences) and the village's (src/data/village.json); a lookup is one array read,
 * however many blocks there are.
 */
function groundMap() {
  const prisms = [...HOUSE.prisms, ...(HOUSE.surroundings?.prisms ?? []), ...Object.values(houseData('homestreet.json').clusters).flatMap((c) => c.blocks ?? []), ...(VILLAGE.prisms ?? [])];
  const ox = Math.floor(AREA.x0);
  const oz = Math.floor(AREA.z0);
  const nx = Math.ceil(AREA.x1) - ox;
  const nz = Math.ceil(AREA.z1) - oz;
  const blocked = new Uint8Array(nx * nz);
  const inside = (x, z, ring) => {
    let hit = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, zi] = ring[i];
      const [xj, zj] = ring[j];
      if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) hit = !hit;
    }
    return hit;
  };
  for (const p of prisms) {
    const ring = p.p[0];
    const lift = p.d ? 0 : TERRAIN.height(ring.reduce((a, v) => a + v[0], 0) / ring.length, ring.reduce((a, v) => a + v[1], 0) / ring.length);
    if (p.y1 - lift < 0.4 || p.y0 - lift > 2.5) continue;
    const xs = ring.map((v) => v[0]);
    const zs = ring.map((v) => v[1]);
    for (let x = Math.max(ox, Math.floor(Math.min(...xs))); x <= Math.min(ox + nx - 1, Math.ceil(Math.max(...xs))); x++) {
      for (let z = Math.max(oz, Math.floor(Math.min(...zs))); z <= Math.min(oz + nz - 1, Math.ceil(Math.max(...zs))); z++) {
        if (inside(x + 0.5, z + 0.5, ring) || inside(x, z, ring)) blocked[(x - ox) * nz + (z - oz)] = 1;
      }
    }
  }
  // A strongman is about 1.2 m wide: room means no marked square within a metre.
  const room = (x, z) => {
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const cx = Math.floor(x) + dx - ox;
        const cz = Math.floor(z) + dz - oz;
        if (cx < 0 || cz < 0 || cx >= nx || cz >= nz || blocked[cx * nz + cz]) return false;
      }
    }
    return true;
  };
  // The marked square itself: what stops the police's view (server/police.mjs).
  room.solid = (x, z) => {
    const cx = Math.floor(x) - ox;
    const cz = Math.floor(z) - oz;
    return cx < 0 || cz < 0 || cx >= nx || cz >= nz || blocked[cx * nz + cz] === 1;
  };
  return room;
}
/** groundMap's map, made with the first game and only read after: a room's game (a duel's two) no longer makes its own. */
let GROUND_MAP = null;
const CARS = shared('car.json'); // the cars: where each is parked, its size and top speed
/** The Teslas spawned with /tesla (shared/car.json): how many at most, the kinds (a car above in a paint of its own). */
const PLACED = CARS.placed;
/** A car's size and speeds: its own, or for a placed one its kind's base car's. */
const carSpec = (car) => CARS.cars[car.id] ?? CARS.cars[PLACED.kinds[car.kind]?.base] ?? truckSpec(car.kind) ?? streetSpec(car.kind); // Attack and defend's spawn truck (shared/assaultFields.mjs); the village's own cars (shared/streetCars.mjs)
// A car's look (`dent`, src/world/carDamage.ts): eight zones round it and its mud, and how often its driver may change it.
const DENT_LENGTH = 9;
const DENT_MS = 800;
const TESLA_MS = 400; // ms: at most one place, move or removal this often per player
const BIKES = shared('bike.json'); // the bikes: where each stands, its size and top speed (src/world/bike.ts)
const BELL_MS = 400; // ms: a rider's bell rings for the others at most this often
/**
 * Where a placed car can't stand: the blocks of the house, its surroundings, the street models'
 * walls and fences, and the village (the same as the page's collision), and the floors of the house
 * and the bungalow (indoors).
 */
/** The homes walked into (world/walkIn.ts), each with its public shell and, when the private data holds it, its inside. */
const WALK_IN_HOMES = ['molenhoek_end', 'kapellenhoek_home', 'friends_house', 'molenhoek_home'].map((id) => ({ id, shell: houseData(`${id}_shell.json`), pack: packFor(id) }));
/**
 * The friends' house stands where the village's data has no house: its shell's lumps (the house itself, its roof and
 * the roof's edge) are its blocks here, as on a page that has no code for it (world/walkIn.ts).
 */
const ALONE_SOLIDS = WALK_IN_HOMES.find((h) => h.id === 'friends_house').shell.solids.map((b) => ({ m: 'nb_white', y0: b.y0, y1: b.y1, p: b.p }));
const SOLID_PRISMS = [
  ...HOUSE.prisms, ...(HOUSE.surroundings?.prisms ?? []), ...cornerPrisms(cafePrisms(churchPrisms(VILLAGE.prisms ?? [], CHURCH), CAFE), CORNER), ...ROOFWAYS,
  ...Object.values(houseData('homestreet.json').clusters).flatMap((c) => c.blocks ?? []),
  ...ALONE_SOLIDS,
  ...rampBlocks(HOUSE.ground, (x, z) => TERRAIN.bare(x, z), false), // the big ramp in the woods (shared/bigRamp.mjs); last: glass keeps the page's numbers
];
/** (the cafés' rooms and the church's inside as solid here: nothing that belongs out of doors is put down in them) */
const SOLIDS = makeSolids([...SOLID_PRISMS, ...CAFE.fill, ...CORNER.fill, ...CHURCH.fill], (x, z) => TERRAIN.height(x, z));
/**
 * The walls for whether a page's claimed hit could have been seen (server/hitCheck.mjs): the same blocks, with the café
 * and the walk-in homes opened as the page opens them (server/sightWorld.mjs).
 */
export const SIGHT_PRISMS = sightPrisms(SOLID_PRISMS, KEET, WALK_IN_HOMES);
const SIGHT = makeSight(SIGHT_PRISMS, (x, z) => TERRAIN.height(x, z));
/** The Christmas market's chalets, walls while they stand (Game.hitCheck). */
const MARKET_SIGHT = makeSight(MARKET_PRISMS, (x, z) => TERRAIN.height(x, z));
const INDOORS = makeIndoors([...HOUSE.prisms, ...(HOUSE.surroundings?.prisms ?? [])], HOUSE.rooms.map((r) => r.name));
/**
 * The Zombies game (server/zombies.mjs): what the zombies walk round and on (the house's blocks first,
 * so their glass keeps the page's numbers, then the surroundings' and the two portal streets': none
 * of the village's lie in the party area), with every floor of the house and the bungalow in a finer
 * grid of their own (HOUSE_AREAS) and their doors, open during the game as at any time together. The
 * cars are added at each start, where they stand then (nobody drives during the game), and the ring's
 * tree trunks round the edge (shared/trees.mjs zombieTrunks, as the page alone).
 */
const ZOMBIE_PRISMS = [...HOUSE.prisms, ...(HOUSE.surroundings?.prisms ?? []), ...Object.values(houseData('homestreet.json').clusters).flatMap((c) => c.blocks ?? [])];
const HOUSE_AREAS = houseAreas(HOUSE.prisms);
/** Each Zombies place's grid but the cars, kept (server/navCache.mjs): a game's start adds its cars (zombieGround). */
const NAVS = new NavCache(ARENAS, (arena) => (arena.center ? arena.id : 'party'), (arena) => { // home and the bungalow: one, the party area's
  const edge = arenaEdge(arena, BOUNDS);
  const height = (x, z) => TERRAIN.height(x, z);
  const village = arena.center ? villageGroundOf(arena, edge) : null; // the village's part, made once per place
  const lofts = loftsAt(arena.id, LOFTS, CLIMBS);
  return village
    ? { prisms: village.prisms, height: village.relief(height, HOUSE.ground), base: HOUSE.ground, edge, areas: village.areas, doors: village.doors, shut: false, panes: 0, lofts }
    : { lofts, prisms: [...ZOMBIE_PRISMS, ...zombieTrunks(HOUSE.surroundings?.trees ?? [], edge)], height, base: HOUSE.ground, edge, areas: HOUSE_AREAS, doors: HOUSE.doors, shut: false, panes: HOUSE.prisms.length };
}, (arena, spots) => arenaSpots(arena, spots, VILLAGE, CAFE));
/** At the server's start (server.mjs): every place's kept part made over its first seconds, a few ms at a time. */
export const warmZombieGrounds = (opts) => NAVS.warm(ARENAS, opts);
/** For the checks: the kept parts, and the arguments each is made from. */
export const ZOMBIE_NAVS = NAVS;
/** Where the best wave at Zombies place `id` is kept (meta table): home's key from before the places, the others with their id. */
const bestKey = (id) => (id === 'house' ? 'zombies_best' : 'zombies_best_' + id);
/** The house data's doors: whether each stands open before anyone touched it (the page's default too). */
const DOOR_OPEN = Object.assign(Object.create(null), Object.fromEntries([...HOUSE.doors, ...CAFES.flatMap((c) => c.doors), ...CHURCH.doors].map((d) => [d.id, !!d.open])));
/**
 * Every door a page can swing: the house data's (the shell's and the insides' of the main house and the bungalow), the
 * walked-into houses' shells and their insides when the private data holds them. The village has no doors. A `door` message
 * for any other id is ignored, so nobody can fill the door table with made-up ids (it is never larger than this list).
 */
const ALL_DOORS = [...HOUSE.doors, ...HALL.doors, ...WALK_IN_HOMES.flatMap(({ shell, pack }) => [...shell.doors, ...(pack?.doors ?? [])]), ...CAFES.flatMap((c) => c.doors), ...CHURCH.doors]; // and the cafés' and the church's (shared/keet.mjs, shared/sparrenhof.mjs, shared/cornerCafe.mjs, shared/church.mjs)
const KNOWN_DOORS = new Set(ALL_DOORS.map((d) => d.id));
/** Where each of them is (server/doorReach.mjs): a page swings one from beside it only. The walked-into houses' are given in their own frame. */
const DOOR_SPOTS = doorSpots([...HOUSE.doors, ...HALL.doors, ...CAFES.flatMap((c) => c.doors), ...CHURCH.doors]);
for (const { shell, pack } of WALK_IN_HOMES) doorSpots([...shell.doors, ...(pack?.doors ?? [])], shell.frame, DOOR_SPOTS);
/** A door's first leaf { x, z, r, y0, y1 }, or null (for the tests: someone standing there may swing it). */
export const doorPlace = (id) => DOOR_SPOTS.get(id)?.[0] ?? null;
/** Every door's state before anyone touched it, as the page has it (a refused door is told back as it is: doorNow). */
const DOOR_START = Object.assign(Object.create(null), Object.fromEntries(ALL_DOORS.map((d) => [d.id, !!d.open])));
/** Is `id` one of the doors of the game? */
export const knownDoor = (id) => KNOWN_DOORS.has(id);
// Which of the code-locked homes a pane belongs to (shared/homes.mjs, server/homeGate.mjs).
// A walked-into house's ranges only as far as its real panes go: its shell's windows, its shell's and its inside's door
// glass (the inside's only with the private data on this server). A number past them is no pane: it would only fill the
// broken list.
const glassLeaves = (doors) => doors.reduce((n, d) => n + d.panels.filter((p) => p.glass).length, 0);
export const WALK_IN_PANES = Object.fromEntries(WALK_IN_HOMES.map(({ id, shell, pack }) => [id, { windows: shell.panes.length, doorGlass: glassLeaves(shell.doors) + glassLeaves(pack?.doors ?? []) }]));
const PANE_HOME = makePaneHomes({ prisms: HOUSE.prisms, doors: HOUSE.doors, walkIns: WALK_IN_PANES });
/** Whether a number is a pane of one of the cafés: public, no home's right needed. */
const publicPane = (i) => CAFES.some((c) => c.publicPane(i));
/** Where each pane of the house data and the cafés is (server/paneReach.mjs): a broken one must be within reach. */
const PANE_SPOTS = paneSpots([...HOUSE.prisms, ...CAFES.flatMap((c) => c.prisms)], [...HOUSE.doors, ...CAFES.flatMap((c) => c.doors)]);
/** Panes one player may break in a second: a blast against a glass front breaks a dozen or more at once. */
/** m: how far a page's shot reaches (src/weapon.ts raycaster.far): a pane it hits can be this far away. */
export const SHOT_REACH = 200;
/** m: how far a grenade can fly and roll from where it was thrown, and its blast on top (shared/grenade.json). */
const NADE_FLIGHT = GRENADE.speed * GRENADE.fuse * 1.5 + GRENADE.radius;
export const PANES_PER_S = 40; // one rocket at the main house's glassiest corner breaks about 20, the inside's glass doors come on top
/**
 * The cars parked along the village's streets (src/data/roads.json, drawn by src/world/traffic.ts):
 * each a block of its model's size, as the page makes it (the sizes are in public/models/traffic.glb).
 * A placed car can't stand on one either.
 */
const PARKED = (() => {
  try {
    const glb = readFileSync(new URL('../public/models/traffic.glb', import.meta.url));
    const nodes = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString('utf8')).nodes;
    const size = Object.fromEntries(nodes.filter((n) => n.extras?.length).map((n) => [n.name, n.extras]));
    const kinds = ['hatch', 'estate', 'van']; // as in traffic.ts
    return houseData('roads.json').parked.flatMap(([x, z, yaw, k], n) => {
      const s = size[kinds[k]];
      return s ? [{ n, x, z, yaw, halfL: s.length / 2 - 0.05, halfW: s.width / 2 - 0.02 }] : [];
    });
  } catch (e) {
    console.error(JSON.stringify({ event: 'parked_cars_unread', error: String(e) }));
    return [];
  }
})();
const HORSES = shared('horses.json'); // the horses: their walks on the shared clock, riding speeds
const FURNITURE = shared('furniture.json'); // the catalogue: which items exist, how many may be placed
const FURNITURE_IDS = new Set(FURNITURE.items.map((i) => i.id));
// The starting layout is private data (the pieces stand inside the homes). Without it nothing is seeded and the stored
// furniture is left as it is.
const DEFAULT_FURNITURE = (defaultLayout?.pieces ?? []).map(([item, x, y, z, yaw]) => ({ item, x, y, z, yaw }));
const LAYOUT_VERSION = String(defaultLayout?.version ?? 1);
// Bumped in the layout file to put the starting layout back once, even over changes (Yoshi, 31 Oct 2026: the furniture was gone).
const LAYOUT_RESTORE = String(defaultLayout?.restore ?? 0);
/**
 * House rules the admin sets in the settings, with their defaults. `paintball` (child-friendly for
 * everyone) only changes what the pages show: Action as Paintball, with the same hits and scores.
 */
const RULES = { flying: true, spawn: false, names: true, maxPlayers: DEFAULT_PLAYERS, portals: true, travel: true, paintball: false, parachute: true, heli: true };
/**
 * Spawning with /name (Yoshi, 2 Nov 2026: everyone may, unless the admin has it off, as it is at first):
 * how far from where the server has you a thing may appear (m), and how many each player may have out
 * at once (furniture; Teslas; clowns and strongmen). The admin isn't counted.
 */
const SPAWN_REACH = 8;
const SPAWN_EACH = 20;
const SPAWN_CARS = 2;
const SPAWN_CHARACTERS = 2;
/** A valid value for a rule: on/off, or a whole number of players from 2 up (no ceiling: a number JavaScript holds exactly), or 0 for no number. */
const ruleOk = (k, v) => (k === 'maxPlayers' ? Number.isSafeInteger(v) && (v === 0 || v >= 2) : typeof v === 'boolean');
/** Weapons only the admin carries (the bazooka), on top of the pistol everyone starts with. */
const ADMIN_WEAPONS = Object.keys(WEAPONS).filter((w) => WEAPONS[w].admin);
/**
 * The guns a player has coming into play (shared/loadout.mjs), by the server's own rule: the pistol, the rifle, the
 * shotgun, the sniper rifle and the admin's. In the Zombies game the pistol only: the rest is found.
 */
const loadout = (p, zombies = false) => new Set(startingWeapons(p.role === 'admin' ? ADMIN_WEAPONS : [], zombies));
const PICKUP_MS = 20000; // a taken weapon comes back after this
const HEALTH = 100;
const POINTS = { kill: 100, headshot: 50 };
const KILL_LIMIT = 10; // first to this many kills wins the round
const RESPAWN_MS = 3000;
const PROTECT_MS = 2000; // can't be hurt just after respawning (ends when you shoot)
/** Somebody is only starting (starting) this long after joining, and after that until they are STILL_M metres from where they joined. */
const START_MS = 90_000;
const STILL_M = 1.5;
const ROUND_BREAK_MS = 8000;
const MAX_HIT_RANGE = 120; // m
const TRACER_REACH = 210; // m: as far as a shot is followed on the page that fires it (200), and a little
const MAX_SPEED = 16; // m/s up or down: falling off the roof is about 13
/**
 * m under the relief from which a player (or the car they drive) is put back on it (Game.handle state). The deepest pond
 * or ditch floor a page walks lies 1.8 m under it (server/underGround.test.mjs), and nothing else goes lower: no cellar,
 * no tunnel.
 */
export const UNDER_GROUND = 2.5;
// m/s across, on foot or flying: running at the real pace (shared/pace.mjs), with room for network jitter. Only a changed page goes faster.
export const RUN_SPEED = RUN * 1.3;
const ADMIN_SPEED = 16 * 15; // m/s: the admin may move extremely fast (src/player.ts turbo)
// m/s across in a drop the server started (shared/parachute.mjs: the free fall's tracking at most), with room
// for network jitter as running has; and how far up a drop may go (m, refilling at `rate` m/s): next to nothing.
const DROP_SPEED = DROP.across * 1.3;
const DROP_RISE = { max: 0.6, rate: 0.5 };
// Going up on foot (not flying, in no drop, seat or saddle; the admin's own speed aside) has a budget of its own: m/s it
// refills at, and m it holds. Measured on the page at 30 and 144 Hz and with 250 ms frames (DECISIONS.md): the steepest
// stair (the main house's to its roof terrace) 2.8 m in a second at a sprint, hopping up it 3.1 m; the church's tower
// stair 1.5 m/s for 8 s; up a 40-degree roof 2.9 m in a second; a jump 0.5 m; the play tower's ladder 0.5 m/s; the lift
// out of a drawn roof 4 m/s, 3.9 m in a second. The store covers a second's states arriving at once after a laggy gap;
// the rate the longest climbs. Down stays as fast as a fall (MAX_SPEED).
const FOOT_RISE = { rate: 3, store: 5 };
const CAR_SPEED = Math.max(...Object.values(CARS.cars).map((c) => c.maxSpeed)) * 1.2; // m/s in a car, with room for network jitter
const QUAD_TOP = CARS.cars.quad1.maxSpeed;
const carSpeed = (car) => (carSpec(car)?.quad ? QUAD_TOP * 1.3 : CAR_SPEED); // a quad's own, far under a car's
const HORSE_SPEED = HORSES.gallop * 1.3; // m/s on horseback
const BIKE_SPEED = BIKES.maxSpeed * 1.3; // m/s on a bike: its top speed (downhill), with room for network jitter
const bikeSpeed = (id) => (BIKES.bikes[id]?.maxSpeed ?? BIKES.maxSpeed) * 1.3; // the mountain bikes at the track in the woods go faster
/**
 * The timed routes the server times itself (server/goals.mjs): the budgets above per way; the most a whole
 * run may average, the honest top and 5 % (running; a bike at a sprint all the way, which on this loop averages 11.1 m/s;
 * the car's top speed); the numbers for the floors (server/floors.mjs). The car's route counts for
 * tonight only until its floor is shown to be solid against a page driven as fast as it goes.
 */
const GOALS = readGoals();
// The bikes at a sprint (Shift: src/world/bike.ts, bikeRider.ts), the fastest an honest page rides them.
const BIKE = { pedal: BIKES.sprintSpeed, max: BIKES.maxSpeed, accel: 3.8, power: 1400 };
const MTB = { pedal: 8.784, max: 13.5, accel: 4.4, power: 1700 }; // the mountain bikes (src/world/mtb.ts), on the track's earth
const GOAL_PACE = { foot: RUN_SPEED, bike: BIKE_SPEED, car: CAR_SPEED, mtb: MTB.max * 1.3, quad: QUAD_TOP * 1.3 };
const CAR_TOP = Math.max(...Object.values(CARS.cars).map((c) => c.maxSpeed));
const GOAL_AVG = { foot: (RUN_SPEED / 1.3) * 1.05, bike: Math.min(BIKES.sprintSpeed * 1.1 * 1.05, BIKES.maxSpeed), car: CAR_TOP * 1.05, mtb: MTB.pedal * 1.3 * 1.05, quad: QUAD_TOP };
const GOAL_MODELS = { bike: BIKE, car: { top: CAR_TOP }, mtb: MTB, quad: { top: QUAD_TOP } };
const GOAL_ALL_TIME = ['foot', 'bike', 'mtb'];
const TRAVEL_MS = 1500; // at most one trip through the portals this often
const TRAVEL_SLACK = 3; // m: the server's idea of where you are may lag a little behind yours

/** Where horse i is on its walk, or in its bay, at time t (s, the shared clock): the same as horseOnLoop in horses.ts. */
function horseOnLoop(i, t) {
  const { loop, graze, yaw } = HORSES.herd[i];
  if (yaw !== undefined) return { x: loop[0][0], z: loop[0][1], heading: yaw };
  const legs = loop.map((p, k) => {
    const q = loop[(k + 1) % loop.length];
    return { from: p, to: q, time: Math.hypot(q[0] - p[0], q[1] - p[1]) / HORSES.speed };
  });
  const cycle = legs.reduce((sum, l) => sum + l.time + graze, 0);
  let u = (((t + i * 11) % cycle) + cycle) % cycle;
  for (const l of legs) {
    const heading = Math.atan2(l.to[0] - l.from[0], l.to[1] - l.from[1]);
    if (u < graze) return { x: l.from[0], z: l.from[1], heading };
    u -= graze;
    if (u < l.time) return { x: l.from[0] + ((l.to[0] - l.from[0]) * u) / l.time, z: l.from[1] + ((l.to[1] - l.from[1]) * u) / l.time, heading };
    u -= l.time;
  }
  return { x: loop[0][0], z: loop[0][1], heading: 0 };
}

const num = (v, lo, hi) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : 0);
/** The home whose inside a furniture piece stands in or hangs on a wall of, or null (shared/homes.mjs pieceHomeAt). */
const pieceHome = (f) => (f ? pieceHomeAt(f.x, f.z, f.y) : null);

/**
 * What a room refuses (server/rooms.mjs): changes to the open world's furniture, Teslas, characters,
 * rules and weather, a new round, and anything that takes a player away from the room's place (start
 * places, the parachute, trips). The admin's other powers work in a room as anywhere.
 */
const ROOM_REFUSED = new Set(['furn', 'tesla', 'clown', 'rules', 'mood', 'moodskip', 'moodspeed', 'newround', 'spawn', 'chute', 'travel', 'team', 'tag', 'coin', 'heli', 'toy', 'treat', 'jumps']);
/**
 * What a player held by the host's freeze (or an officer's cuffs) can't do, on top of the fighting a party game refuses
 * (Game.handle): hit a zombie, a cat or a clown, take, buy, place, tag.
 */
const HELD_REFUSED = new Set(['zhit', 'clownhit', 'cat', 'pickup', 'zitem', 'zbuy', 'claymore', 'stakes', 'turret', 'asup', 'tag', 'coin']);
/**
 * What nobody sends from a helicopter's seat (server/helis.mjs): every fighting and taking message, every other vehicle,
 * every trip. Aboard is out of every fight and game. Let through: state heli chat pong rally team mode rules mood
 * moodskip moodspeed newround zwave kick repair travel look (travel answers with its refusal). server/helis.test.mjs fails
 * when a type Game.handle reads is in neither list.
 */
export const HELI_REFUSED = new Set(['hit', 'rocket', 'nade', 'boom', 'shot', 'crack', 'bauble', 'vil', 'cat', 'clownhit', 'zhit', 'zpop', 'zitem', 'zbuy', 'revive', 'pickup', 'coin', 'tag', 'kickball',
  'glass', 'door', 'furn', 'tesla', 'clown', 'claymore', 'turret', 'stakes', 'placement', 'car', 'dent', 'smash', 'ram', 'horse', 'bike', 'bell', 'candle', 'rope', 'spawn', 'chute', 'unstuck', 'vhit', 'asup', 'sphit', 'gl', 'whistle', 'toy', 'treat', 'jumps']);

const KNOWN_MESSAGES = new Set(MESSAGE_TYPES);

/** The ids a `door` message may carry: the house data's and the end house's door ids (letters, digits, dots and dashes), at most 40 characters. */
export const DOOR_ID = /^[A-Za-z0-9.-]{1,40}$/;

/** Who is on the boards: players with an account and the admin (Yoshi, 8 Nov 2026: "show yoshi (admin) scores"), never a guest. */
const onBoard = (role) => role === 'player' || role === 'admin';

export class Game {
  /** The code-locked homes' gate (server/homeGate.mjs), made on first use. */
  get gate() {
    return (this._gate ??= new HomeGate({ homes: () => this.homes, paneHome: PANE_HOME, shut: () => ['hide', 'tag'].includes(this.modes?.state.kind) })); // hide and seek, tag: no hiding inside a home
  }

  /** The helicopters (server/helis.mjs): their seats, poses and flights home, made on first use. */
  get helis() {
    return (this._helis ??= new Helis(this, { ground: (x, z) => HOUSE.ground + TERRAIN.height(x, z), mono, calmMs: HURT_CALM_MS }));
  }

  /** A helicopter left without a pilot high up comes down (server/heliCrash.mjs), made on first use. */
  get heliCrash() {
    return (this._heliCrash ??= new HeliCrash(this, GRENADE));
  }

  /** Jumping out of a moving car: the tumble and the car rolling on (server/carBail.mjs), made on first use. */
  get carBail() {
    return (this._carBail ??= new CarBail(this, { solids: SOLIDS, map: BOUNDS.map, carSpec, mono, ground: (x, z) => HOUSE.ground + TERRAIN.height(x, z) }));
  }

  /** What falling from a height costs (server/falls.mjs), made on first use. */
  get falls() {
    return (this._falls ??= new Falls(this, { prisms: SOLID_PRISMS, height: (x, z) => TERRAIN.height(x, z), base: HOUSE.ground }));
  }

  /** Cars that push each other (server/carPush.mjs), made on first use. */
  get carPush() {
    return (this._carPush ??= new CarPush(this, { ...this.bikeHits.env, trees: [...(HOUSE.surroundings?.trees ?? []), ...(VILLAGE.trees ?? [])] })); // the same world as a knocked bike's, and the trees
  }

  /** The village's everyday cars, taken (server/streetCars.mjs), made on first use. */
  get streetCars() {
    return (this._streetCars ??= new StreetCars(this, { roads: houseData('roads.json'), carSpec, mono, ground: (x, z) => HOUSE.ground + TERRAIN.height(x, z) }));
  }

  /** The street's parked cars that nobody has taken. */
  parkedNow() {
    return this._streetCars ? PARKED.filter((p) => this._streetCars.stands(p.n)) : PARKED;
  }

  /**
   * Whether a page's claimed hit could be true: walls, aim, reach (server/hitCheck.mjs), made on first use. The Christmas
   * market's chalets are walls too on its days, in free play only: in a game no page has them (src/main.ts setMarket).
   */
  get hitCheck() {
    const clear = (...line) => SIGHT.clear(...line) && (MARKET_SIGHT.clear(...line) || !marketAt(Date.now()) || !freeFight(this));
    return (this._hitCheck ??= new HitCheck({ sight: { ...SIGHT, clear }, maxRange: MAX_HIT_RANGE, count: (on, result) => metrics.hit(on, result) }));
  }

  /** Cars and helicopters taking damage in a team match (server/vehicleDamage.mjs), made on first use. */
  get vehicleDamage() {
    return (this._vehicleDamage ??= new VehicleDamage(this, { weapons: WEAPONS, grenade: GRENADE, cars: CARS, carSpec, heli: shared('heli.json').size, maxRange: MAX_HIT_RANGE, mono }));
  }

  /** The cars' seats (server/carSeats.mjs): passengers pinned to the car, getting out beside it, the refused set. */
  get carSeats() {
    return (this._carSeats ??= new CarSeats(this, { spec: carSpec, free: (x, z, y0, y1) => SOLIDS.boxFree(x, z, 0, 0.3, 0.3, y0, y1) }));
  }

  /** The horses' whistle and their second saddle (server/horseRide.mjs). */
  get horseRide() {
    return (this._horseRide ??= new HorseRide(this, { horses: HORSES, onLoop: horseOnLoop, free: (x, z, y0, y1) => SOLIDS.boxFree(x, z, 0, 0.3, 0.3, y0, y1) }));
  }

  /**
   * `room`: a Zombies room (server/rooms.mjs, Yoshi, 7 Nov 2026): { id, owner, arena, edge }. A room is a
   * game of its own, with its own players, doors, panes and zombies; it and the open world never see
   * each other. Null for the open world. The second argument is not read any more (it was a list of hosts never used);
   * it stays in its place so `room` is still the third.
   */
  constructor(auth, _unused = null, room = null) {
    this.auth = auth;
    this.room = room;
    this.nextRoomMode = 0; // a room's game starts or stops at most once in ROOM_MODE_MS
    this.hub = null; // server/rooms.mjs: the open world and every room (kicks, a name in one place at a time)
    this.roles = new Map(); // username -> the role they played here with (a Zombies run counts for accounts only)
    this.homes = null; // the code-locked homes (server/homes.mjs), set by server.mjs: who has a code's grant
    // No compression: chat (typed by players) shares the connection with game state.
    this.wss = new WebSocketServer({ noServer: true, maxPayload: 4096, perMessageDeflate: false });
    // Every socket taken on gets an 'error' listener before anything else: a message over maxPayload (or a broken
    // frame) makes the library emit 'error' on that socket, and an 'error' nobody listens for ends the whole process:
    // one oversize message from any page would stop the server for everyone (denial of service). The library closes
    // such a socket itself (1009), and its 'close' tidies the player up as any other leaving does.
    const take = this.wss.handleUpgrade.bind(this.wss);
    this.wss.handleUpgrade = (req, socket, head, done) =>
      take(req, socket, head, (ws) => {
        ws.on('error', () => {});
        metrics.wsOpened(); // counted, and why it closes (server/metrics.mjs)
        ws.on('close', (code) => metrics.wsClosed(code));
        done(ws);
      });
    this.players = new Map(); // username -> { ws, role, color, state, lastChat }
    // The admin's watch views (src/watch.ts): sent everything the players are, never counted or seen, nothing taken from them.
    this.watchers = new Set();
    this.doors = Object.create(null); // door id -> open (no prototype: ids like toString are only ids)
    this.doorDir = Object.create(null); // door id -> 1 or -1: the way a double-action door swings
    this.rules = { ...RULES };
    this.mood = DEFAULT_CHOICE; // the weather and time of day for everyone (shared/moods.mjs), set by the admin
    // Its cycle when it is 'auto': every page works out the same weather from this and the server's clock (MoodCycle),
    // with snow in it only in winter by the server's Belgian date (moodSeason).
    this.moodCycle = newCycle(randomInt(0, 2 ** 32), Date.now(), winterAt(Date.now()), undefined, marketAt(Date.now()));
    this.moodRun = runOf(this.moodCycle);
    this.broken = new Set(); // window pane numbers that are broken
    this.cracked = new Map(); // pane number -> where its crack is ({ x, y, z }): hit once, standing still
    this.baubles = new Baubles(); // the Christmas tree's broken baubles (server/baubles.mjs: every check)
    this.hearts = new HeartField(this); // the hearts to find (server/hearts.mjs: every check)
    this.churchLife = new ChurchLife(CHURCH.anchors); // the candles and the bell rope in the church (server/churchLife.mjs: every check)
    this.scores = new Map(); // username -> { kills, assists, deaths, points }, kept over reconnects until the next round
    this.roundOver = null; // { winner, until } during the break after a round
    this.items = PICKUPS.map(() => ({ until: 0 })); // weapons lying around: taken until
    this.lastPos = new Map(); // username -> last position, so a reconnect is checked against it
    this.fights = new Map(); // username -> a fight a dropped connection left (fightOf), for the rest of its HURT_CALM_MS (join)
    this.catsDown = CATS.cats.map(() => 0); // cat index -> down until
    this.vilDown = new Map(); // villager number -> down until
    this.vilPaint = new Map(); // villager number -> { until, w }: paint on its clothes, from which gun
    // Clowns and strongmen: id -> { id, x, y, z, kind, until (down until) }; the starting ones, then the admin's (until a restart).
    this.clowns = this.startingClowns();
    this.free = (GROUND_MAP ??= groundMap()); // where the strongmen have room to walk: made once (0.3 s), every room's game reads it
    this.rocks = []; // strongmen's rocks in the air: { id, to, at (lands at) }
    this.nextClown = CLOWNS.spots.length + 1;
    this.furniture = new Map(); // id -> placed piece (kept in the database)
    /**
     * Who may take away what a player spawned (/remove): 'f12', 't p3', 'c7' (a piece, a Tesla, a
     * character) -> the session that spawned it. A session, not the name a piece shows (`by`): a guest's
     * name can be taken again once they leave, or picked to look like an owner tag ('layout'). Kept
     * here only, never sent (a session key is a secret); gone with a restart, after which only the
     * admin takes them away.
     */
    this.owners = new Map();
    this.cars = Object.fromEntries(Object.entries(CARS.cars).map(([id, c]) => [id, { id, ...c.park, s: 0, driver: null, passenger: null }]));
    this.placing = 0; // placed Teslas on their way into the database (they count towards the most)
    this.furnishing = 0; // spawned pieces of furniture on their way into the database (they count towards the most)
    this.furnishingBy = new Map(); // the same per player's key (they count towards SPAWN_EACH)
    // Bikes: back at their racks at each start; one rider each.
    this.bikes = Object.fromEntries(Object.entries(BIKES.bikes).map(([id, k]) => [id, { id, ...k.park, rider: null, lie: 0 }]));
    this.bikeAt = {}; // bike id -> when its pose was taken (the server's clock, ms)
    // A car driven into a free bike knocks it over or throws it aside (server/bikeHits.mjs), with the server's own world.
    const game = this;
    this.bikeHits = new BikeHits(this, {
      bikes: BIKES, solids: SOLIDS, indoors: INDOORS, get parked() { return game.parkedNow(); }, dips: [...(HOUSE.dips ?? []), ...(VILLAGE.dips ?? [])],
      ground: (x, z) => HOUSE.ground + TERRAIN.height(x, z), area: AREA, map: BOUNDS.map, carSpec, mono,
      inside: indoorBlocks([...HOUSE.prisms, ...(HOUSE.surroundings?.prisms ?? [])], HOUSE.rooms.map((r) => r.name)),
    });
    this.teamStarts = new TeamStarts(this, { map: BOUNDS.map, indoors: INDOORS, dips: [...(HOUSE.dips ?? []), ...(VILLAGE.dips ?? [])] }); // the teams game's starts (server/teamStarts.mjs)
    this.carSmash = new CarSmash(this, { carSpec, pieces: SMASH_PIECES }); // a parked car run into is dented; hedges, fences and young trees broken (server/carSmash.mjs)
    // Horses: on their walks until someone rides one; left where they are got off (until a restart).
    this.horses = HORSES.herd.map((_, i) => ({ i, x: 0, z: 0, yaw: 0, speed: 0, rider: null, parked: false }));
    this.horseHomes = new Map(); // a parked horse's index: the home it was left in (homeOf)
    this.modes = new Modes(this); // hide and seek, tag, treasure hunt, the teams, Zombies (the admin starts them)
    this.host = room ? null : new Host(this); // the host's controls for a LAN night (server/host.mjs), in the open world
    this.flagGuards = room ? null : new FlagGuards(this); // the host's guards in Steal the flag (server/flagGuards.mjs)
    this.police = room ? null : new Police(this, { ground: (x, z) => HOUSE.ground + TERRAIN.height(x, z) }); // heat and officers in free play (server/police.mjs)
    // The timed routes, timed by the server from its own positions (server/goals.mjs), in the open world.
    this.goals = room ? null : new GoalTracker({
      ...GOALS, ground: (x, z) => HOUSE.ground + TERRAIN.height(x, z), lineFree: (...a) => SOLIDS.boxFree(...a),
      pace: GOAL_PACE, avg: GOAL_AVG, models: GOAL_MODELS, allTime: GOAL_ALL_TIME,
      store: () => this.auth?.store, clock: mono, tell: (name, m) => this.players.has(name) && this.send(this.players.get(name).ws, m), changed: () => this.hub?.scored(), onBoard,
    });
    // The rounds over the jumping course for horses (server/jumping.mjs), in the open world.
    this.jumping = room ? null : new Jumping(this, { course: readCourse(), store: () => this.auth?.store, clock: mono, changed: () => this.hub?.scored(), onBoard });
    this.spirit = room ? null : new BrookSpirit(this, { trees: HOUSE.surroundings?.trees ?? [] }); // the Brook Spirit's fight (server/brookSpirit.mjs), in the open world
    this.zombieBests = Object.create(null); // place id -> the best wave ever in the Zombies game there (loadRules, saveZombieBest)
    // The ticks (see snapshot): their count, and what each car, horse and strongman looked like in the
    // last one, kept here so the objects sent in 'car' and 'horse' messages stay as they are.
    this.tickNo = 0;
    this.epoch = 0; // raised by every game's start or stop (server/modes.mjs begin) and every new round: a rocket in flight lands only in its own (rocket)
    this.scoresAt = -Infinity; // the last score list sent for a draw or holster, and one held back (armedScores)
    this.scoresDue = false;
    this.wounds = new Wounds(); // who hurt whom a moment ago: the assists (server/wounds.mjs)
    this.sent = new Map(); // 'c' + car id, 'h' + horse, 'k' + bike id, 'b' + strongman id -> its fields in the last tick
    this.carAt = {}; // car id -> when its pose was taken (the server's clock, ms)
    this.horseAt = this.horses.map(() => 0);
    this.football = new Football((x, z) => HOUSE.ground + TERRAIN.height(x, z)); // the footballs (server/football.mjs)
    this.toyTables = new ToyTables(this); // the darts, the pool table and the table football in the cafés (server/toyTables.mjs)
    this.treats = new Treats(this, (x, z) => HOUSE.ground + TERRAIN.height(x, z)); // what they carry from the Christmas market (server/treats.mjs)
    // Every clock guarded (server/guard.mjs): an error in one is logged and the server goes on.
    this.timers = [
      setInterval(guard('tick', () => {
        const t0 = performance.now();
        this.tick();
        monitor.tick(performance.now() - t0); // how long a tick takes (server/monitor.mjs)
        if (this.players.size) capacity.tick(performance.now() - t0); // and whether a newcomer still fits (server/capacity.mjs): only a game someone plays in
        metrics.tick(performance.now() - t0); // and for Prometheus (server/metrics.mjs)
      }), TICK_MS).unref(),
      setInterval(guard('mood', () => this.moodSeason(Date.now())), 60_000).unref(), // winter begins or ends: snow on Auto or not
      // Sessions can end while connected (logout, password reset, account deleted or turned off,
      // kicked, expired): close those connections within a second.
      setInterval(guard('sessions', () => {
        safely('sessions.homeGuard', () => this.homeGuard(Date.now())); // inside a home whose right ended, standing still: out
        const t = mono();
        for (const [name, p] of this.players) {
          if (!p.guard && !this.auth.sessions.has(p.key)) cutOff(p, 4002, 'Session ended'); // a guard has no session or socket (server/flagGuards.mjs)
          // Connected and heard from in the last minute: a guest's or the admin's session doesn't end mid-evening (server/auth.mjs touchGame, capped).
          else if (!p.guard && t - p.heard < 60_000) this.auth.touchGame?.(p.key);
        }
        // A watch view (src/watch.ts) too: only while its session lasts and is still the admin's (a logout, a new
        // admin password, the other admin sessions logged out from the admin page).
        for (const w of this.watchers) {
          if (this.auth.sessions.get(w.key)?.role !== 'admin') cutOff(w, 4002, 'Session ended');
        }
        this.host?.sweepLock(this.auth.sessions); // a guest whose session ended is off the locked doors' list (server/host.mjs)
        this.host?.endCalm(); // 8 hours after the host's last game, free play is no longer calm (server/host.mjs)
        this.host?.forgetTeams(); // outside a hosted evening, the team of one gone for 30 s goes (server/host.mjs left)
      }), 1000).unref(),
    ];
  }

  /** A room is closed (server/rooms.mjs): its clocks stop, its zombies go, anyone still in it is told. */
  close() {
    for (const t of this.timers) clearInterval(t);
    if (this.modes.state.kind === 'zombies') this.modes.state.z.stop();
    for (const p of this.players.values()) cutOff(p, 4004, 'The room was closed');
    for (const w of this.watchers) cutOff(w, 4004, 'The room was closed'); // a watch view in a duel's room: back to the open world
    this.wss.close();
  }

  /**
   * A new room starts as the open world is now (server/rooms.mjs): the furniture, the placed Teslas, the
   * rules and the weather, copied, so a room's game changes none of it. The best waves are shared.
   */
  copyWorldFrom(main) {
    for (const [id, f] of main.furniture) this.furniture.set(id, f);
    this.furnitureEdited = main.furnitureEdited;
    for (const [id, c] of Object.entries(main.cars)) if (c.kind && !c.flag && !c.street) this.cars[id] = { ...c, driver: null, passenger: null }; // not Steal the flag's (server/flags.mjs)
    this.rules = { ...main.rules, maxPlayers: this.room.max };
    this.mood = main.mood;
    this.moodCycle = main.moodCycle;
    this.moodRun = main.moodRun;
    this.zombieBests = main.zombieBests;
    this.homes = main.homes;
  }

  /** What a page in a room is told about it: its id, who opened it, its place. Null in the open world. */
  roomView() {
    return this.room ? { id: this.room.id, owner: this.room.owner, place: this.room.arena.id, ...(this.room.duel ? { duel: this.room.duel } : {}) } : null;
  }

  /**
   * HTTP upgrade to WebSocket: only same-site pages with a valid session. `gone`: the page asked for a
   * room that isn't there (any more): told so in a message and a close of its own (server/rooms.mjs).
   */
  upgrade(req, socket, head, gone = false) {
    const origin = String(req.headers.origin || '');
    let host = '';
    try {
      host = new URL(origin).host;
    } catch {
      // no or invalid Origin header
    }
    const session = this.auth.session(req);
    if (!host || host !== req.headers.host || !session) {
      socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
      return socket.destroy();
    }
    // The page names the ticks it reads (/ws?v=2, shared/wire.mjs); every page has since November 2026. A connection
    // without is refused: it would get none of the backpressure (server/backpressure.mjs) nor the silence check
    // (pings), so a client that reads slowly or never could hold the server's memory without end (denial of service).
    const v = Number(new URL(req.url, 'http://local').searchParams.get('v'));
    if (!(v >= PROTO)) {
      socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
      return socket.destroy();
    }
    if (gone) {
      return this.wss.handleUpgrade(req, socket, head, (ws) => {
        this.send(ws, { t: 'roomgone' });
        cutOff({ ws }, 4004, 'No such room');
      });
    }
    // A watch view (src/watch.ts): the admin's session only, in the open world or a Zombies duel's host room (the
    // hall screen, server/rooms.mjs upgrade), a few at once; never in a players' room. It sees every player (a
    // wallhack, so nobody else may), and is never a player.
    if (new URL(req.url, 'http://local').searchParams.get('watch') === '1') {
      const watching = this.hub ? this.hub.games().reduce((n, g) => n + g.watchers.size, 0) : this.watchers.size; // all places together
      if (session.role !== 'admin' || (this.room && !this.room.duel) || watching >= MAX_WATCHERS) {
        socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
        return socket.destroy();
      }
      return this.wss.handleUpgrade(req, socket, head, (ws) => this.watcher(ws, session));
    }
    const already = this.players.has(session.username);
    // The doors locked by the host (server/host.mjs): a newcomer waits outside, told so, and the page tries again.
    if (!already && this.host?.shut(session)) {
      return this.wss.handleUpgrade(req, socket, head, (ws) => {
        this.send(ws, { t: 'locked' });
        cutOff({ ws }, 4005, 'The doors are locked');
      });
    }
    const why = already ? null : this.fullWhy(session.role, session.username);
    if (why) {
      // A browser can't read why an upgrade was refused (it only sees a dropped connection), so the page
      // is told in a message and a close of its own; it tries again later (src/net/client.ts). `busy`: the server near
      // its limit (server/capacity.mjs), not a number reached.
      return this.wss.handleUpgrade(req, socket, head, (ws) => {
        this.send(ws, { t: 'full', max: this.rules.maxPlayers || this.players.size, ...(why === 'busy' ? { busy: true } : {}) }); // without a number: how many are in
        cutOff({ ws }, 4003, 'The house is full');
      });
    }
    this.wss.handleUpgrade(req, socket, head, (ws) => this.join(ws, session, req));
  }

  /**
   * Why there is no room for one more: 'number' (the admin's, a room's or the ceiling), 'busy' (the load), or null.
   * The admin's number reached, or without one the server near its limit (server/capacity.mjs). The admin always gets
   * in, past it (a place for each session with the admin's password, one connection each), to change it or to kick
   * someone from inside the game. Nobody already in is put out; `name` who left a moment ago (a reload, back from a
   * room) passes the load and the ceiling.
   */
  fullWhy(role = 'guest', name = null) {
    if (this.room) return this.players.size >= this.room.max ? 'number' : null; // a room holds its few, the admin included
    if (role === 'admin') return null;
    return capacity.refuses(this.players.size - (this.flagGuards?.size ?? 0) - (this.police?.size ?? 0), this.rules.maxPlayers, name); // guards (server/flagGuards.mjs) and officers (server/police.mjs) take no place
  }

  join(ws, session, req) {
    const name = session.username;
    const old = this.players.get(name);
    if (old) cutOff(old, 4000, 'Logged in somewhere else');
    if (old) this.modes.dropFlag?.(name, Date.now()); // Steal the flag: its close skips modes.leave (replaced), so it drops here
    this.releaseCar(name); // the replaced connection was driving
    this.helis.release(name, Date.now(), true); // or aboard: on the ground under the machine
    this.releaseHorse(name);
    this.releaseBike(name);
    const used = new Set([...this.players.values()].map((p) => p.color));
    const color = COLORS.find((c) => !used.has(c)) || COLORS[0];
    const now = Date.now();
    const score = this.scores.get(name) || { kills: 0, assists: 0, deaths: 0, points: 0 };
    this.scores.set(name, score);
    const player = {
      ws, key: session.key, role: session.role, color, state: null, lastChat: 0, msgs: 0, window: now, address: this.auth.addressOf(req),
      // The browser that joined (its guest cookie's id, kept with the session): what a kick keeps out
      // (server/auth.mjs). Never the cookie this connection happens to carry: that one proves nothing.
      device: session.device ?? null,
      // This connection's network address as clientIp read it at the upgrade, for the host page only (server/host.mjs
      // connectionOf): in memory with the connection, never stored, never sent to a page.
      ip: req?.headers && req.socket ? clientIp(req) : null,
      score, hp: this.whole, alive: true, respawnAt: 0, protectedUntil: now + PROTECT_MS, nextHit: 0, weapons: this.loadout(name, { role: session.role }), joinTime: now, spawned: false,
      nades: Array(GRENADE.carry).fill(0), thrown: [],
      // The ticks: which the page reads, when its state was taken (`stamp`, the server's clock), whether
      // it sent one since the last tick, a counter of the server's moves (respawn, portal), the state
      // in the last tick, its turn in the keyframe, and the first tick with everything.
      sight: new URL(req?.url ?? '/', 'http://local').searchParams.get('sight') === '1', stamp: mono(), fresh: false, warp: 0, sentKey: '', slot: randomInt(KEYFRAME), full: true,
      states: 0, others: 0, pingN: 0, pingAt: 0, pingNext: mono() + 500, rtt: null, rttAvg: null, ctGap: null, ctAt: 0,
      heard: mono(), // the last message from the page (see SILENT_MS)
    };
    // Where the server believes they are: the replaced connection, their last visit, or
    // the street (where everyone starts). Their first update is limited like any other.
    // A place outside the edge that holds now (a game in the house began while they were away) is the street too.
    let at = old?.state ?? this.lastPos.get(name) ?? SPAWNS[0];
    if (!this.fence().inside(at.x, at.z)) at = SPAWNS[0];
    if (!this.gate.mayStand(player, at.x, at.y, at.z)) at = SPAWNS[0]; // last seen inside a home whose code this session has not typed
    player.state = { x: at.x, y: at.y, z: at.z, yaw: 0, pitch: 0, armed: false, flying: false, w: 'pistol', c: false };
    // A fight left by a dropped connection (or by the tab this one replaces) goes on for the rest of its HURT_CALM_MS: its
    // clocks (the seats, the helicopter, /parachute, holstering); alive, its health, no spawn protection, and armed as it
    // was (holstering then as for anyone: state). Before, a page in a fight closed its socket and came straight back
    // healed and unhittable (damage avoidance by reconnect). Dead: back as today, as after a respawn (backAt).
    const fight = old ? this.fightOf(old) : this.fights.get(name);
    this.fights.delete(name);
    const back = fight && this.inFight(fight, now) ? fight : null;
    if (back) {
      Object.assign(player, { hurtAt: back.hurtAt, hurtByPlayerAt: back.hurtByPlayerAt, hitAt: back.hitAt, copHitAt: back.copHitAt });
      if (back.alive) {
        Object.assign(player, { hp: back.hp, protectedUntil: 0 });
        player.state.armed = back.armed;
      } else player.backAt = now;
    }
    player.joinedAt = { x: at.x, z: at.z }; // a start place is only taken from here (see spawn)
    player.movedAt = now;
    player.budget = player.vbudget = 0.5;
    this.players.set(name, player);
    // Their leave is wired the moment they are in: a join that fails from here on (below) never leaves a player in the
    // list for good, a figure on every page and a place taken until the server restarts.
    safely('join.links', () => links.add(ws, name)); // its round trip, by WebSocket pings (server/linkQuality.mjs)
    ws.on('close', () => this.left(name, player));
    try {
      setBounded(this.roles, name, session.role, NAMES_KEPT);
      this.hub?.joined(name, this, session); // one place at a time: a connection in the open world or another room ends
      this.auth.log('mp_join', req, { username: name, ...(this.room ? { detail: `room ${this.room.id}` } : {}) });

      this.send(ws, this.welcome(player, name, color, now));
      this.send(ws, { t: 'weapons', list: [...player.weapons] }); // the guns the server hands them (shared/loadout.mjs)
      if (back?.alive && player.hp < this.whole) this.send(ws, { t: 'hurt', hp: player.hp, by: '' }); // back from a fight: its health
      this.broadcast({ t: 'join', name, color }, name);
      this.host?.joined(name, player);
      this.modes.join(name);
      safely('join.police', () => this.police?.joined(name, player)); // their session's heat, kept over a reload (server/police.mjs)
      this.joined(ws, name, player);
    } catch (e) {
      // Logged (server/guard.mjs), taken out again as on a close, and the connection ended: the page connects again.
      fault('join', e, { username: name });
      this.left(name, player);
      ws.terminate();
    }
  }

  /** What a page gets on joining: the world as it is now, as this player may see it. */
  welcome(player, name, color, now) {
    return {
      t: 'welcome', proto: PROTO, you: name, role: player.role, color, doors: this.doorsFor(player), doorDir: this.doorDirFor(player), broken: this.brokenFor(player), cracked: this.crackedFor(player), homes: HOMES.filter((h) => player.role !== 'admin' && this.homes?.granted(player.key, h.id)).map((h) => h.id), accountHomes: HOMES.filter((h) => player.role === 'player' && this.homes?.byAccount?.(player.key, h.id)).map((h) => h.id), players: this.roster(),
      time: now, cats: this.catsDown.map((until) => Math.max(0, until - now)), ...this.villagersView(now), clowns: this.clownList(now, player), furniture: this.furnitureFor(player), rules: this.shownRules(),
      scores: this.scoreList(), limit: KILL_LIMIT, items: this.items.map((it) => now >= it.until), round: this.roundOver ? { winner: this.roundOver.winner, ms: this.roundOver.until - now } : null,
      cars: Object.values(this.cars).filter((c) => this.seenBy(player, 'car', c)), horses: this.horses.filter((h) => this.seenBy(player, 'horse', h)), bikes: Object.values(this.bikes).filter((k) => this.seenBy(player, 'bike', k)), helis: this.helis.view().filter((e) => this.seenBy(player, 'heli', e)), mode: this.modeFor(player, now), mood: this.mood, moodCycle: this.moodView(now),
      room: this.roomView(), vdmg: this.vehicleDamage.view(player), spirit: this.spirit?.view(now), smashed: this.carSmash.list(),
      baubles: this.baubles.list(), // the Christmas tree's broken baubles (server/baubles.mjs)
      hearts: this.hearts.up, // where a heart lies now (server/hearts.mjs)
      jumps: this.jumping?.view(), // the rounds over the jumping course (server/jumping.mjs)
      candles: this.churchLife.list(now), // the candles that burn in the church, and how long still (server/churchLife.mjs)
    };
  }

  /**
   * A watch view of the admin's watch page connected (src/watch.ts): the world as someone without any home's code sees
   * it (it goes on a beamer in a hall: no private home's inside, nobody inside one; homeGate.may), then every broadcast
   * and every tick as such a page gets them. Nothing it sends is taken but its answer to the ping (at most
   * thirty messages a second are even read); it goes on its close or when it falls silent (pings).
   */
  watcher(ws, session) {
    const w = { ws, key: session.key, role: 'admin', watch: true, sight: true, full: true, heard: mono(), pingN: 0, pingAt: 0, pingNext: mono() + 500, rtt: null, msgs: 0, window: 0 };
    this.watchers.add(w);
    this.send(ws, { ...this.welcome(w, '', '', Date.now()), watch: true, role: 'watcher' });
    ws.on('message', (raw) => {
      if (w.ended) return; // its close is on its way (server/cutOff.mjs)
      const now = Date.now();
      if (now - w.window > 1000) {
        w.window = now;
        w.msgs = 0;
      }
      if (++w.msgs > 30) return;
      let m;
      try {
        m = JSON.parse(String(raw));
      } catch {
        return;
      }
      if (m?.t !== 'pong' || !w.pingN || m.n !== w.pingN) return;
      w.heard = mono();
      w.pingN = 0;
      w.rtt = mono() - w.pingAt;
    });
    ws.on('close', () => this.watchers.delete(w));
  }

  /** The rest of joining (join): this player's messages and their leaving. */
  joined(ws, name, player) {
    // In a room without a game on: at the place's start, on the ground (a game on puts them in itself: zombies.mjs join).
    if (this.room && !this.modes.zombies) this.gather([name], this.room.arena, false, 'fight'); // back in a fight: moved, not healed
    this.broadcast({ t: 'scores', list: this.scoreList() }, name);
    this.goals?.joined(name, player.role);

    ws.on('message', (raw) => this.receive(name, player, raw)); // its leave: wired by join as soon as they are in
  }

  /**
   * A player's connection closed: they leave (unless a newer connection of theirs took their place). Each step guarded
   * (server/guard.mjs): one that throws is logged, the player is still taken out and everyone still told, so a mistake in
   * a game's leave never leaves a figure standing on every page (or ends the server, as an error in this event did).
   */
  left(name, player) {
    if (this.players.get(name) !== player) return;
    const now = Date.now();
    safely('leave.heli', () => this.helis.release(name, now, true)); // aboard: their last place is on the ground under the machine, not in the sky
    if (player.state) setBounded(this.lastPos, name, { x: player.state.x, y: player.state.y, z: player.state.z }, NAMES_KEPT);
    capacity.left(name, now); // on the way back (a reload, a room or the duel and back) no newcomer (server/capacity.mjs)
    safely('leave.fight', () => {
      for (const [n, f] of this.fights) if (!this.inFight(f, now)) this.fights.delete(n); // run out: forgotten
      if (this.inFight(player, now)) this.fights.set(name, this.fightOf(player)); // in a fight: it waits for them (join)
    });
    this.players.delete(name);
    safely('leave.police', () => this.police?.left(name, player)); // their heat waits, their officers go (server/police.mjs)
    safely('leave.goals', () => this.goals?.left(name));
    safely('leave.jumping', () => this.jumping?.left(name));
    safely('leave.rides', () => {
      this.releaseCar(name);
      this.releaseHorse(name);
      this.releaseBike(name);
    });
    safely('leave.modes', () => this.modes.leave(name, player));
    safely('leave.host', () => this.lan?.left?.(name)); // outside a hosted evening their team goes (server/host.mjs left)
    safely('leave.tell', () => {
      this.broadcast({ t: 'leave', name });
      this.broadcast({ t: 'scores', list: this.scoreList() });
    });
    if (player.role === 'admin') safely('leave.mood', () => this.moodAdminLeft(Date.now()));
  }

  /** A clown or a strongman (who also gets the fight in him: health, where he is, what he does). */
  character(id, x, y, z, kind) {
    return { id, x, y, z, kind, until: 0, ...(kind === 'strongman' ? { brain: newBrute(id, x, y, z, FIGHT) } : {}) };
  }

  /** The strongmen take a step; what they throw lands later, a stomp hurts at once. */
  stepBrutes(now) {
    if (this.modes.state.kind === 'zombies') return; // they stand aside during the Zombies game (the pages hide them)
    if (this.lan?.frozen) return void (this.rocks.length = 0); // the host's freeze: nobody could step aside
    const fighting = !this.roundOver && !this.modes.peaceful;
    const targets = fighting
      ? [...this.players].filter(([n, p]) => !p.guard && p.alive && p.state?.armed && !this.inCar(n) && now >= p.protectedUntil && !this.gate.insideOf(p)).map(([name, p]) => ({ name, p, x: p.state.x, y: p.state.y, z: p.state.z }))
      : [];
    for (const c of this.clowns.values()) {
      if (!c.brain) continue;
      if (now < c.until) continue; // down
      if (c.brain.hp <= 0) Object.assign(c.brain, newBrute(c.id, c.x, c.y, c.z, FIGHT)); // back, fresh, at his spot
      c.brain.y = c.y + TERRAIN.height(c.brain.x, c.brain.z); // on the relief: rocks leave and stomps land at his feet
      // Inside a home he goes only for those who may see into it (they alone are told of his rocks and stomps).
      const home = this.homeOf('brute', c.brain);
      const his = home ? targets.filter((t) => this.gate.may(t.p, home)) : targets;
      for (const e of stepBrute(c.brain, his, now, TICK_MS / 1000, FIGHT, this.free)) {
        if (e.type === 'throw') {
          this.rocks.push({ id: c.id, to: e.to, at: now + e.ms, home });
          this.broadcastThing({ t: 'rock', ...e }, 'brute', c.brain);
        } else {
          this.broadcastThing({ t: 'stomp', ...e }, 'brute', c.brain);
          this.bruteHits(e.at, FIGHT.stompRadius, FIGHT.stompDamage, now, home);
        }
      }
    }
    for (const r of this.rocks.filter((q) => now >= q.at)) this.bruteHits(r.to, FIGHT.rockRadius, FIGHT.rockDamage, now, r.home);
    this.rocks = this.rocks.filter((q) => now < q.at);
  }

  /**
   * A rock landing or a stomp: everyone near it who fights is hurt by distance; `from`: the home the strongman stood in
   * when he threw or stomped. Hurt and told agree: only those who may see where he was (they were sent his rock or
   * stomp) and where it lands, and nobody inside another home than his (out of his sight, as for a player's blast).
   */
  bruteHits(at, radius, damage, now, from = null) {
    if (this.roundOver || this.modes.peaceful) return;
    const land = homeAt(at.x, at.z, at.y);
    for (const [name, p] of this.players) {
      if (p.guard || !p.alive || !p.state?.armed || this.inCar(name) || now < p.protectedUntil) continue; // never a flag game's guard (server/flagGuards.mjs)
      if ((from && !this.gate.may(p, from)) || (land && !this.gate.may(p, land))) continue;
      const inside = this.gate.insideOf(p);
      if (inside && inside !== from) continue;
      const s = p.state;
      if (Math.abs(s.y - at.y) > 2.5) continue;
      this.npcDamage(name, p, hurtBy(Math.hypot(s.x - at.x, s.z - at.z), radius, damage), now, 'a strongman', at);
    }
  }

  /** A strongman loses health; at nothing he goes down for everyone. */
  hurtBrute(c, name, amount, w, now) {
    c.brain.hp = Math.max(0, c.brain.hp - amount);
    if (c.brain.hp > 0) return;
    c.until = now + CLOWNS.respawnSeconds * 1000;
    this.broadcastEvent({ t: 'clownhit', id: c.id, by: name, ms: CLOWNS.respawnSeconds * 1000, w }, c.brain, name);
  }

  /** Health taken by a strongman (or a zombie, a fall, `by`): like damage(), but nobody scores the kill. */
  npcDamage(targetName, target, amount, now, by = 'a strongman', from) {
    if (!target.alive || amount <= 0 || this.calm(target)) return;
    const left = wound(target, amount);
    target.hurtAt = now; // a teammate helping someone up lets go when hit (server/zombies.mjs help)
    if (target.hp > 0) return this.send(target.ws, { t: 'hurt', ...left, by, ...(from ? { from: { x: from.x, z: from.z } } : {}) });
    target.alive = false;
    safely('npcDamage.police', () => this.police?.died(targetName, target)); // a death clears the heat (server/police.mjs)
    // In the Zombies game whoever goes down waits for the end of the wave (server/zombies.mjs revive).
    const zombies = this.modes.zombies;
    target.respawnAt = zombies ? Infinity : now + (this.modes.backMs ?? RESPAWN_MS); // Steal the flag: a little longer, as in damage()
    this.releaseCar(targetName);
    this.helis.release(targetName, now);
    this.releaseHorse(targetName);
    this.releaseBike(targetName);
    if (!target.guard) target.score.deaths++; // a flag game's guard counts for nothing (server/flagGuards.mjs)
    target.weapons = this.loadout(targetName, target); // dropped what they picked up
    this.broadcastFrom({ t: 'kill', killer: by, victim: targetName, head: false, w: by === 'a ricochet' ? 'ricochet' : by === 'a strongman' ? 'strongman' : by === 'the brook spirit' ? 'spirit' : by === 'a crash' ? 'wreck' : by === 'a fall' ? 'fall' : 'zombie' }, target); // not to those it is hidden from (homeGate.hides)
    if (!target.guard) this.stats(targetName, { deaths: 1 });
    this.broadcast({ t: 'scores', list: this.scoreList() });
    zombies?.downed(targetName);
  }

  /** A zombie's swipe (or a big one's pound) landed on a player who fights, unless they're just back. */
  zombieHurt(name, p, amount, big, now, from) {
    if (!p.alive || !p.state?.armed || this.inCar(name) || now < p.protectedUntil) return;
    this.npcDamage(name, p, amount, now, big ? 'a big zombie' : 'a zombie', from);
  }

  /**
   * A zombie's stone met pane `i` at `at` (server/zombies.mjs), thrown at `target`: the first cracks it, the next one breaks it. Only a
   * pane that player could shoot out too (a café's, or one of a home they may); as many cracked and broken at once as by shots.
   */
  stonePane(i, at, target) {
    if (!(publicPane(i) || (PANE_HOME.has(i) && target)) || (target && !this.gate.glass(target, i)) || this.broken.has(i)) return;
    if (!this.cracked.has(i)) {
      if (this.cracked.size >= 200) return;
      this.cracked.set(i, at);
      return this.broadcastHome({ t: 'crack', i, ...at, by: '' }, PANE_HOME(i));
    }
    if (this.broken.size >= 200) return;
    this.broken.add(i);
    this.cracked.delete(i);
    this.broadcastHome({ t: 'glass', i, by: '' }, PANE_HOME(i));
    this.modes.zombies?.panes(this.broken); // a way in for the zombies too
  }

  /** A weapon's numbers (shared/weapons.json), or null for a name that isn't one. */
  weaponSpec(w) {
    return typeof w === 'string' && Object.hasOwn(WEAPONS, w) ? WEAPONS[w] : null;
  }

  /**
   * What the zombies walk on for a new game at `arena` (shared/arenas.mjs; server/zombies.mjs): at home
   * the grid over the party area with every floor of the two houses and their doors, with whether each
   * stands open now (a zombie shoves a shut one open: zombieDoor); in Smetlede the grid over its circle
   * with the village's blocks, hedges and fences, the buildings shut but the church and the café beside it (their rooms
   * and doors, shared/arenas.mjs villageGround: a shut one a zombie shoves open too). The cars where they stand now,
   * the places over the open ground where zombies come out, where they go when nobody fights, and the
   * edge. A few ms on the place's kept part (NAVS); 10 to 60 ms when it was made whole each time.
   */
  zombieGround(arena) {
    const edge = arenaEdge(arena, BOUNDS);
    const boxes = Object.values(this.cars).filter((c) => edge.inside(c.x, c.z)).map((c) => {
      const s = carSpec(c);
      return { x: c.x, z: c.z, yaw: c.yaw, halfL: s.length / 2, halfW: s.width / 2 };
    });
    const spot = stallSpot(arena.id); // the place's stall (shared/stall.mjs): zombies walk round it
    if (spot) boxes.push(stallBox(arena.id));
    // The village's part never changes per place: made once (a start no longer walks all the blocks again).
    const village = arena.center ? villageGroundOf(arena, edge) : null;
    const nav = NAVS.nav(arena, boxes); // the place's kept part (NAVS) with these cars: a game's own grid
    if (!arena.center) nav.setPanes(this.broken);
    return {
      nav, edge, spots: NAVS.spots(arena, nav), home: arenaHome(arena), doors: village ? village.doors : HOUSE.doors,
      doorOpen: (id) => this.doors[id] ?? DOOR_OPEN[id] ?? true,
      stall: spot ? { x: spot.x, y: HOUSE.ground + TERRAIN.height(spot.x, spot.z), z: spot.z } : null,
    };
  }

  /**
   * A zombie shoved door `id` open (shared/zombies.mjs): for every page, as a player's toggle is. Only
   * the house data's doors and the café's (DOOR_OPEN); the horde shoves one door at most once in 1.5 s.
   */
  zombieDoor(id, dir) {
    if (!Object.hasOwn(DOOR_OPEN, id)) return;
    this.doors[id] = true;
    if (dir === 1 || dir === -1) this.doorDir[id] = dir;
    this.broadcastHome({ t: 'door', id, open: true, dir: this.doorDir[id] ?? 1, by: '' }, homeOfDoor(id));
  }

  /**
   * The best wave ever reached in the Zombies game at place `id` ({ wave, names, at }), kept with the
   * rules: home's under its first key (its record from before the places stays), the others' with their id.
   */
  saveZombieBest(id, best) {
    this.zombieBests[id] = best;
    this.auth.store.setMeta(bestKey(id), JSON.stringify(best)).catch((e) => console.error('zombies best failed', String(e)));
  }

  clownList(now = Date.now(), viewer = null) {
    return [...this.clowns.values()].filter((c) => !viewer || this.seenBy(viewer, 'clown', c)).map(({ id, x, y, z, kind, until }) => ({ id, x, y, z, kind, ms: Math.max(0, until - now) }));
  }

  /** Every page its list of the spawned figures, as it may see them (one spawned inside a home: only with its right). */
  sendClowns(now) {
    if (![...this.clowns.values()].some((c) => this.homeOf('clown', c))) return this.broadcast({ t: 'clowns', list: this.clownList(now) });
    for (const [, p] of this.audience()) if (p.ws.readyState === p.ws.OPEN) p.ws.send(JSON.stringify({ t: 'clowns', list: this.clownList(now, p) }));
  }

  roster() {
    return [...this.players.entries()].map(([name, p]) => ({ name, color: this.colorOf(name, p), role: p.role, look: p.look ?? null }));
  }

  /** What the admin's scoreboard (web/public/admin/scores/) shows: the scores, the round, the game being played. */
  board(now = Date.now()) {
    return {
      players: this.scoreList(), limit: KILL_LIMIT, points: POINTS,
      round: this.roundOver ? { winner: this.roundOver.winner, ms: Math.max(0, this.roundOver.until - now) } : null,
      mode: this.modes.view(now, true), peaceful: this.modes.peaceful, // a flag game's counts for each player live (admin only)
      paint: !!this.shownRules().paintball, // the paint look on: the scores page says "tags", not "kills"
      evening: this.host?.board() ?? null, // the LAN night's scoreboard (server/host.mjs)
    };
  }

  scoreList() {
    return [...this.players.entries()].filter(([, p]) => !p.police).map(([name, p]) => ({ // never an officer (server/police.mjs)
      name, color: this.colorOf(name, p), kills: p.score.kills, assists: p.score.assists ?? 0, deaths: p.score.deaths, points: p.score.points, alive: p.alive, armed: !!p.state?.armed,
      ...(p.guard ? { guard: true } : {}), // a flag game's guard (server/flagGuards.mjs), marked as one on the big screen
    }));
  }

  /** A message from a player's browser. A mistake handling one is logged, never fatal to the server. */
  receive(name, player, raw) {
    if (player.ended) return; // replaced, kicked, its session over...: nothing it still sends counts (server/cutOff.mjs)
    player.heard = mono();
    monitor.in(raw.length);
    metrics.in(raw.length);
    try {
      this.handle(name, player, raw);
    } catch (e) {
      console.error(JSON.stringify({ event: 'message_failed', username: name, error: String(e) }));
    }
  }

  handle(name, player, raw) {
    // Flood guard: at most 80 messages a second per player, of which at most 30 states (a page sends
    // 20 while moving) and 40 of everything else (shots, hits, doors...). Ten times that in one second is no page
    // of ours: the socket is closed (FLOOD_CLOSE), so its messages stop costing the server their reading.
    const now = Date.now();
    if (now - player.window > 1000) {
      player.window = now;
      player.msgs = player.states = player.others = 0;
    }
    if (++player.msgs > 80) {
      if (player.msgs === 80 * 10 + 1) {
        console.error(JSON.stringify({ event: 'flood_closed', username: name }));
        cutOff(player, FLOOD_CLOSE, 'Too many messages');
      }
      return metrics.drop();
    }
    let m;
    try {
      m = JSON.parse(String(raw));
    } catch {
      return;
    }
    if (!m || typeof m !== 'object') return;
    if (m.t === 'state' ? ++player.states > 30 : ++player.others > 40) return metrics.drop();
    metrics.message(m.t); // by type, from the server's own list (server/metrics.mjs)
    if (!KNOWN_MESSAGES.has(m.t)) return; // the one list (server/messages.mjs)
    if ((this.modes.noShooting || this.lan?.holds(player) || this.police?.holds(player)) && ['hit', 'vhit', 'rocket', 'nade', 'boom', 'shot', 'crack', 'glass', 'bauble', 'vil', 'sphit', 'gl', 'zpop'].includes(m.t)) return; // no fighting during a party game or a freeze
    // Held by the host's freeze or in cuffs: nothing hit, taken, bought, placed or tagged either, and no help up begun (letting go is heard).
    if ((HELD_REFUSED.has(m.t) || (m.t === 'revive' && m.on === true)) && (this.lan?.holds(player) || this.police?.holds(player))) return;
    // A room changes nothing of the open world and holds its players at its place (server/rooms.mjs).
    if (this.room && ROOM_REFUSED.has(m.t)) return;
    if (this.room?.duel && (m.t === 'mode' || m.t === 'zwave')) return; // a duel room's game is the host's alone (server/duel.mjs)
    // Aboard a helicopter: out of every fight and game, no other vehicle, no trip (server/helis.mjs).
    if (HELI_REFUSED.has(m.t) && this.helis.of(name)) return;
    // In a car's seat or on a bike's saddle: nothing taken, collected, tagged, hurt or opened from it (server/carSeats.mjs).
    if (SEAT_REFUSED.has(m.t) && this.carSeats.seated(name)) return;
    // The laser rifle's pace (server/laserGate.mjs): a laser shot or hit its gun couldn't have fired goes no further.
    if (LASER_MESSAGES.has(m.t) && !this.laserPace(name, player, m, now)) return;
    if (player.treat && ARMS.has(m.t)) this.treats.clear(player); // no gun and a mug together

    if (m.t === 'state') {
      const prev = player.state;
      const wasArmed = !!prev?.armed;
      const car = this.carOf(name);
      const driving = car?.driver === name;
      const inCar = !!car;
      const mount = this.horseOf(name);
      const horse = mount?.rider === name ? mount : null; // its rider: their state is the horse's
      const behind = mount && !horse ? mount : null; // behind the rider (server/horseRide.mjs): where the horse is
      const bike = car || mount ? null : this.bikeOf(name);
      // In a helicopter (server/helis.mjs): the pilot's state is the machine's pose; a passenger's own position is never taken.
      const heli = this.helis.of(name);
      const flyer = heli?.seats[0] === name;
      // Holstering (armed false: Explore) counts only once HURT_CALM_MS have passed since the last fight with a player,
      // hitting or being hit, and once their grenades have gone off (inPlayerFight): until then the server keeps them armed,
      // as everyone sees them, and tells them once. Before, one state with armed false made a player unhittable at once,
      // and the next armed them to hit again (damage avoidance). Dead or down, the page's word as before: nobody hits them
      // then; and a respawn (backAt) starts out of the fight. A strongman's or a zombie's hit holds nobody.
      const kept = !m.armed && wasArmed && player.alive && this.inPlayerFight(player, now);
      if (kept && !player.keptArmed) this.send(player.ws, { t: 'system', text: 'Still in the fight for a few seconds: you can be hit until then.', code: 'holsterFight' });
      player.keptArmed = kept;
      const next = {
        ...where(m),
        // No flying in the Zombies game: hovering over the zombies would be out of their reach for good.
        // The page never wraps its yaw (a player who turned round many times one way): wrapped here before the clamp, so the
        // aim checks read where they look (server/hitCheck.mjs).
        yaw: num(Number.isFinite(m.yaw) ? Math.atan2(Math.sin(m.yaw), Math.cos(m.yaw)) : m.yaw, -100, 100), pitch: num(m.pitch, -2, 2), armed: !!m.armed || kept, flying: !!m.flying && this.rules.flying && !inCar && !bike && !heli && !this.modes.zombies && !this.modes.flag, // nor in Steal the flag (over the stands)
        // `a`: the gun at their eye. Only how the figure looks to the others (it aims, a sniper's scope glints); nothing is decided by it.
        a: !!m.a && !!m.armed && !inCar && !bike && !heli,
        // `rl`: reloading. Only how the figure looks to the others (it reloads); nothing is decided by it.
        rl: !!m.rl && !!m.armed && !inCar && !bike && !heli,
        // `fy`: the way the figure faces when it walks its own way (filmed from behind): only how it is drawn for the others;
        // the aim checks keep to `yaw`, where they look.
        fy: Number.isFinite(m.fy) && !inCar && !bike && !heli ? num(Math.atan2(Math.sin(m.fy), Math.cos(m.fy)), -4, 4) : null,
        // `tr`: what they carry from the Christmas market, never the page's word (server/treats.mjs).
        tr: treatCode(player.treat),
        w: player.weapons.has(m.w) ? m.w : 'pistol', c: !!m.c && !inCar && !bike && !heli, d: inCar || !!heli, s: driving ? num(m.s, -1, 1) : 0, bk: !!bike,
        // In a drop, and its canopy out: only while the server has them dropping (a page can't claim one, see drop).
        chute: !!m.pc && this.dropping(player, now),
        open: !!m.pc && !!m.po && this.dropping(player, now),
      };
      // The page says it landed (not before its first messages from the sky can have come), or the drop took too long.
      if (player.drop && (!this.dropping(player, now) || (!m.pc && now - player.drop.from > DROP.graceMs))) this.landed(player, now);
      if (heli && !flyer) this.helis.pin(heli, next);
      if (inCar && !driving) this.carSeats.pin(car, next); // a car's passenger: where the car is, never their own position
      if (behind) this.horseRide.pin(behind, next); // behind a horse's rider likewise
      if (driving && this._streetCars?.held(car, now)) Object.assign(next, { x: car.x, y: car.y, z: car.z, yaw: car.yaw, s: 0 }); // its old driver is still being pulled out (server/streetCars.mjs)
      // Never faster than anyone can move: a movement budget refills at MAX_SPEED (the car's
      // speed for its driver; at most half a second's worth stored) and each update spends it,
      // however often updates come. A faked jump only gets as far as running would; a lagging
      // player catches up.
      // Across and up or down each have a budget: on foot running is held to the real pace while a fall
      // from the roof may still be fast (the admin's extremely fast walking keeps its own). In a drop the
      // server started (and only then) across goes up to the skydive's speed, down as fast as a fall, and
      // up next to nothing (stepping onto a roof's edge): nobody climbs in a drop.
      const drop = this.dropping(player, now);
      const cord = drop && !!player.drop.base; // a parachute they opened themselves on the way down (baseJump)
      // On a bike only while the server has them riding one, never on a page's say (a forged ride state is no speed-hack).
      // In a helicopter the flight's own caps (shared/heli.mjs HELI), the admin's too; going up has a budget of its own (climb).
      const speed = heli ? HELI_SPEED : inCar ? carSpeed(car) : mount ? HORSE_SPEED : bike ? bikeSpeed(bike.id) : player.role === 'admin' ? ADMIN_SPEED : drop ? DROP_SPEED : RUN_SPEED;
      // A car goes up and down no faster than a walker may (it was the car's 67 m/s: a forged driver lifted it onto roofs).
      const vspeed = heli ? HELI_DOWN : mount || player.role === 'admin' ? speed : MAX_SPEED;
      const secs = (now - player.movedAt) / 1000;
      const budget = Math.min(speed * 0.5 + 0.5, player.budget + speed * secs);
      const vbudget = Math.min(vspeed * 0.5 + 0.5, (player.vbudget ?? 0.5) + vspeed * secs);
      const dx = next.x - prev.x, dz = next.z - prev.z;
      let dy = next.y - prev.y;
      // (Not in its first moments: a state from before the page knew of the drop, on the ground, can still come.)
      // A jump from a helicopter (server/helis.mjs chute) starts where the page already is: held from its first state.
      if (drop && dy > 0 && player.role !== 'admin' && (player.drop.jump || now - player.drop.from > DROP.graceMs)) {
        const rise = Math.min(DROP_RISE.max, player.drop.rise + DROP_RISE.rate * secs);
        dy = Math.min(dy, rise);
        player.drop.rise = rise - dy;
        next.y = prev.y + dy;
      }
      if (flyer) {
        dy = this.helis.climb(player, dy, secs);
        next.y = prev.y + dy;
        next.yaw = this.helis.turn(player, heli, next.yaw, secs);
      }
      // Up on foot no faster than climbing goes (FOOT_RISE): before, a forged page rose at 16 m/s to the ceiling (position
      // forgery). Flying, a drop, the helicopter's seats, horses, bikes and the admin keep their own rules, and a car its
      // MAX_SPEED (a driver's honest climbs at the car's speed were not measured). The budget refills whatever they do, and
      // only a climb on foot spends it.
      const ubudget = Math.min(FOOT_RISE.store, (player.ubudget ?? FOOT_RISE.store) + FOOT_RISE.rate * secs);
      const onFoot = !inCar && !mount && !bike && !heli && !drop && !next.flying && player.role !== 'admin';
      if (onFoot && dy > ubudget) {
        dy = ubudget;
        next.y = prev.y + dy;
      }
      const across = Math.hypot(dx, dz);
      const step = Math.min(across, budget);
      const vstep = Math.min(Math.abs(dy), vbudget);
      if (across > step) Object.assign(next, { x: prev.x + (dx * step) / across, z: prev.z + (dz * step) / across });
      if (Math.abs(dy) > vstep) next.y = prev.y + Math.sign(dy) * vstep;
      player.budget = budget - step;
      player.vbudget = vbudget - vstep;
      player.ubudget = ubudget - (onFoot && dy > 0 ? vstep : 0);
      player.movedAt = now;
      // Never well under the ground (UNDER_GROUND), outside a home's floors and a drop, not flying, not in a helicopter: put
      // back on the relief there. A page's walk can't get there (its feet stay on the ground), but the server's copy could:
      // its height followed the page at once while its way across was held to a run, so after being put out of a car far
      // from where the page stood it ran on under the hills (likely the game night's "stayed behind under the ground"). Before
      // the homes' gate, so a lift never lands inside a home its gate would keep out; only ever up to the ground.
      if (!heli && !drop && !next.flying) {
        const floor = HOUSE.ground + TERRAIN.height(next.x, next.z);
        if (next.y < floor - UNDER_GROUND && !homeAt(next.x, next.z, next.y)) next.y = floor;
      }
      // The edge of the game: a position outside it (only a changed page sends one) is put back just inside.
      // The ceiling too, but in a drop the one it started under (it starts over the flying ceiling).
      this.fenceIn(next, prev, drop ? player.drop.top : -Infinity);
      // The inside of the code-locked homes (server/homeGate.mjs): never taken for a player without the right
      // (an open door of somebody else's is no way in); the page is told, and shuts the home to itself.
      const barred = this.gate.keepOut(player, prev, next);
      if (barred) {
        if (barred.put) this.putOut(player, next, barred.home, now);
        // Told only when it has no right: a home shut for a game (hide and seek, tag) keeps the right it has.
        if (!this.gate.may(player, barred.home) && this.gate.tell(player, now)) this.send(player.ws, { t: 'homelock', id: barred.home });
      }
      // Down in the Zombies game: they lie where they went down (server/zombies.mjs fell), whatever a
      // changed page says (state spoofing while down: crawling somewhere to be helped up there).
      const fell = !player.alive ? this.modes.zombies?.fell.get(name) : null;
      if (fell) Object.assign(next, fell);
      // Frozen by the host: where they stood (looking round is still theirs; a fall still comes down).
      if (this.lan?.holds(player) || this.police?.holds(player)) Object.assign(next, { x: prev.x, z: prev.z }); // or in an officer's cuffs (server/police.mjs)
      // The pilot's machine: never under the server's floor, never with its cabin in a code-locked home (whoever flies).
      if (flyer) this.helis.pose(heli, prev, next);
      player.state = next;
      player.stirred ||= !player.joinedAt || Math.hypot(next.x - player.joinedAt.x, next.z - player.joinedAt.z) > STILL_M; // see starting
      note(player, now); // where they were and looked, for the hits claimed on and by them (server/hitCheck.mjs)
      if (driving) this.carSeats.carry(car, prev, next, now); // never into a home the passenger may not enter; the passenger goes along
      // The routes (server/goals.mjs), from this step as the server has it, and the way of moving by its own lists.
      const free = player.alive && !next.flying && !drop && !heli && !this.modes.active && !this.lan?.holds(player); // nor from a helicopter's seat
      this.goals?.moved(name, prev, next, !free ? null : driving ? (carSpec(car)?.quad ? 'quad' : 'car') : bike ? (BIKES.bikes[bike.id].kind === 'mtb' ? 'mtb' : 'bike') : !inCar && !mount ? 'foot' : null, { gapMs: secs * 1000 });
      if (drop) this.dropCheck(player, now); // on the ground, or not coming down: the drop ends
      this.stampState(player, m.ct);
      this.falls.moved(name, player, m, heli || next.flying ? 'air' : inCar || mount || bike || (drop && !cord) ? 'seat' : 'foot', now, cord); // down from a height: what it costs
      if (driving) {
        const before = { x: car.x, y: car.y, z: car.z, yaw: car.yaw };
        Object.assign(car, { x: next.x, y: next.y, z: next.z, yaw: next.yaw, s: next.s });
        this.carAt[car.id] = player.stamp;
        this.bikeHits.strike(name, player, car, before); // a free bike in its way is knocked aside (no message of its own)
        this.carSmash.moved(name, car, now); // a parked car it came against is dented (no message of its own)
      }
      if (flyer) this.helis.moved(name, player, heli, next, m, where(m), now); // the machine and everyone aboard go along
      if (horse) {
        const was = { x: horse.x, z: horse.z, yaw: horse.yaw, speed: horse.speed, jump: horse.jump ?? 0 };
        Object.assign(horse, { x: next.x, z: next.z, yaw: num(m.hy, -100, 100), speed: num(m.hs, -2, HORSES.gallop), jump: num(m.hj, 0, HORSES.jump.height) });
        this.horseAt[horse.i] = player.stamp;
        this.horseRide.carry(horse, prev, next, now); // the one behind goes along (never into a home they may not enter)
        if (horse.x !== next.x || horse.z !== next.z) Object.assign(horse, { x: next.x, z: next.z }); // a step put back for them
        this.jumping?.moved(name, player, was, horse, secs); // a round over the course, or a pole hit without one
      }
      if (bike) {
        Object.assign(bike, { x: next.x, y: next.y, z: next.z, yaw: next.yaw });
        this.bikeAt[bike.id] = player.stamp;
      }
      if (player.state.armed !== wasArmed) this.armedScores(now); // at most SCORES_MS apart, the last flip always told
      if (player.heldHits?.length) this.hitsHeld(name, player, now, true); // claims waiting for this state (server/hitCheck.mjs)
    } else if (m.t === 'rally') {
      const state = player.state;
      if (!player.alive || !state?.armed || now - (player.lastRally ?? 0) < 3000) return;
      if (!['zombies', 'teams', 'flag'].includes(this.modes.state.kind) || this.modes.state.phase === 'done') return;
      player.lastRally = now;
      for (const [who, other] of this.players) {
        if (!other.state?.armed) continue;
        if (!this.modes.friends(name, who) || this.gate.hides(player, other)) continue; // not a place they may not see
        this.send(other.ws, { t: 'rally', name, x: state.x, y: state.y, z: state.z });
      }
    } else if (m.t === 'kickball') {
      // A football kicked (server/football.mjs checks reach, pace, rate and the kick itself).
      this.football.kick(name, player, m, now, this.onFoot(name));
    } else if (m.t === 'toy') {
      // At a game in a café (server/toyTables.mjs checks the place, the pace, whose turn it is and the dart, the shot or the hands' moves themselves).
      this.toyTables.hear(name, player, m, now);
    } else if (m.t === 'treat') {
      // A mug or a waffle from the Christmas market (server/treats.mjs checks the place, the pace and the thing itself).
      this.treats.hear(name, player, m, now);
    } else if (m.t === 'jumps') {
      // A round over the jumping course asked for or stopped (server/jumping.mjs checks the horse, the place, the pace and the two words it takes).
      this.jumping?.hear(name, player, m);
    } else if (m.t === 'pong') {
      // The answer to the server's ping (see pings): only to the one asked, once.
      if (!player.pingN || m.n !== player.pingN) return;
      player.pingN = 0;
      player.rtt = mono() - player.pingAt;
      player.rttAvg = player.rttAvg === null ? player.rtt : player.rttAvg * 0.7 + player.rtt * 0.3;
    } else if (m.t === 'chat') {
      // The word filter (server/words.mjs) on every line; the host may mute a player or turn the chat off (server/host.mjs).
      const text = words.clean(String(m.text || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 200));
      if (!text || now - player.lastChat < 700) return;
      player.lastChat = now;
      const silenced = this.lan?.silenced(name, player);
      if (silenced) return this.send(player.ws, { t: 'system', text: silenced === 'muted' ? 'The host muted your chat' : 'The host turned the chat off', code: silenced === 'muted' ? 'youMuted' : 'chatOffAll' });
      this.broadcast({ t: 'chat', from: name, color: player.color, text });
    } else if (m.t === 'unstuck') {
      // Somebody in the end house's fenced garden without the code has no way out: the server puts them outside (the page can't, see putOut).
      if (now < (player.nextUnstuck || 0)) return;
      player.nextUnstuck = now + 1000;
      this.unstuck(name, player, now);
    } else if (m.t === 'door' && typeof m.id === 'string' && DOOR_ID.test(m.id) && KNOWN_DOORS.has(m.id)) {
      // Every page swings the door and plays its sound: at most five a second per player (a message
      // flood would slam doors on every page). Pressing E as fast as one can stays under it.
      // Only from beside it, alive (server/doorReach.mjs): before, any public door of the map swung from anywhere.
      // A door refused for being too quick or too far is told back to its sender as it really is (their page swung it already;
      // the broadcast leaves them out). A locked home's door without its right gets no answer at all: an answer would
      // tell a stranger which door ids exist inside a sealed home, and an honest page never sends one (world/doors.ts).
      if (!this.gate.door(player, m.id)) return; // one of the code-locked homes' doors, and no right to it
      const by = player.state;
      const near = player.alive && !!by && doorWithin(DOOR_SPOTS, m.id, by.x, by.y, by.z);
      if (!near || now < (player.nextDoor || 0)) return this.send(player.ws, { t: 'door', id: m.id, open: this.doorNow(m.id), dir: this.doorDir[m.id] ?? 1, by: '' });
      player.nextDoor = now + 200;
      if (m.open && HALL.outer.includes(m.id) && hallShutIn(this.modes.state.kind)) { // the hall is shut in this game: from inside only, to get out
        if (!HALL.contains(by.x, by.z)) return this.send(player.ws, { t: 'door', id: m.id, open: this.doorNow(m.id), dir: this.doorDir[m.id] ?? 1, by: '' });
        this.hallUntil = now + HALL_LET_OUT;
      }
      this.doors[m.id] = !!m.open;
      if (m.dir === 1 || m.dir === -1) this.doorDir[m.id] = m.dir;
      this.broadcastHome({ t: 'door', id: m.id, open: !!m.open, dir: this.doorDir[m.id] ?? 1, by: name }, homeOfDoor(m.id), name); // an inside door's state goes only to those with the right
    } else if (m.t === 'glass' && Number.isInteger(m.i) && m.i >= 0 && m.i < PANE_LIMIT && (PANE_HOME.has(m.i) || publicPane(m.i))) { // only numbers that are a pane (shared/homes.mjs)
      if (this.broken.size >= 200 || this.broken.has(m.i) || !this.gate.glass(player, m.i)) return; // a code-locked home's pane needs the right too
      // From a player who can fire, off the school grounds, PANES_PER_S a second at most, and only a pane within reach
      // (paneInReach). Before, any pane of the map broke from anywhere.
      // A blast still on its way (a grenade in the air, a rocket landing) breaks panes after its thrower died or holstered.
      // Then only near that blast or that grenade's throw (paneByBlast), never from where the player now is.
      const able = player.alive && player.state?.armed;
      if (this.calm(player) || !(able ? this.paneInReach(player, m.i, now) : this.paneByBlast(player, m.i, now))) return;
      if (now - (player.glassAt || 0) >= 1000) {
        player.glassAt = now;
        player.glassN = 0;
      }
      if (++player.glassN > PANES_PER_S) return;
      this.broken.add(m.i);
      this.cracked.delete(m.i);
      this.broadcastHome({ t: 'glass', i: m.i, by: name }, PANE_HOME(m.i), name);
      this.modes.zombies?.panes(this.broken); // a way in for the zombies too
    } else if (m.t === 'crack' && Number.isInteger(m.i) && m.i >= 0 && m.i < PANE_LIMIT && (PANE_HOME.has(m.i) || publicPane(m.i))) {
      // A first bullet cracked a pane (the page's picture of it: world/glass.ts). Only a number that is a pane, whole
      // and not cracked yet, in a home this player may shoot at (as for breaking one), from a player who can fire, eleven
      // a second at most, 200 cracks in all. The place is three numbers held to the map: it only says where the mark
      // is drawn. It opens nothing: the pane stands until a 'glass' message breaks it, checked as ever.
      if (this.cracked.size >= 200 || this.broken.has(m.i) || this.cracked.has(m.i) || !this.gate.glass(player, m.i)) return;
      if (!player.alive || !player.state?.armed || this.calm(player) || now < (player.nextCrack || 0)) return;
      if (![m.x, m.y, m.z].every((v) => typeof v === 'number' && Number.isFinite(v))) return;
      player.nextCrack = now + 90; // as fast as the rifle fires (100 ms a shot): at 200 the others missed every second crack of a sweep
      const at = where(m);
      this.cracked.set(m.i, at);
      this.broadcastHome({ t: 'crack', i: m.i, ...at, by: name }, PANE_HOME(m.i), name);
    } else if (m.t === 'bauble') {
      this.baubles.take(this, name, player, m, now); // a shot or a blast shattered Christmas baubles (server/baubles.mjs)
    } else if (m.t === 'candle' || m.t === 'rope') {
      this.churchLife.take(this, name, player, m, now); // a candle lit in the church, or its bell rung (server/churchLife.mjs)
    } else if (m.t === 'repair') {
      if (now - (this.lastRepair || 0) < 2000) return;
      this.lastRepair = now;
      this.broken.clear();
      this.cracked.clear();
      this.broadcast({ t: 'repair', by: name });
      this.modes.zombies?.panes(this.broken);
    } else if (m.t === 'shot') {
      // Every page plays each shot (a gunshot, smoke): only from someone who can fire, at most at the
      // weapon's rate (70% of its delay). A page could otherwise send forty a second.
      if (this.fightCalm(player)) return; // the school grounds (shared/zones.mjs), open in a team match
      const w = player.weapons.has(m.w) ? m.w : 'pistol';
      if (!player.alive || !player.state?.armed || this.inCar(name) || now < (player.nextShot || 0)) return;
      player.nextShot = now + WEAPONS[w].delay * 700;
      this.modes.dry?.shot(name); // for the dry awards alone (server/dryAwards.mjs)
      this.police?.shot(name, player, now); // in front of an officer: fighting on (server/police.mjs)
      // `tx, ty, tz`: where a tracer goes (the rifle's every third shot, the sniper rifle's each), only for the
      // others' picture. Three numbers held to the map, and to this gun's reach from where the server has the
      // shooter: a page can't draw a streak across the village. Only the two guns that have tracers, and the laser rifle's
      // beam: its end held to the beam's reach from the shooter's eyes as the server has them (server/laserGate.mjs laserEnd).
      const s = player.state;
      const tracer = (w === 'rifle' || w === 'sniper' || w === 'laser') && [m.tx, m.ty, m.tz].every((v) => typeof v === 'number' && Number.isFinite(v))
        ? { tx: num(m.tx, AREA.x0, AREA.x1), ty: num(m.ty, -20, 200), tz: num(m.tz, AREA.z0, AREA.z1) } : null;
      const shown = tracer && w === 'laser' ? laserEnd(tracer, s, WEAPONS.laser.beam.range)
        : tracer && Math.hypot(tracer.tx - s.x, tracer.ty - s.y, tracer.tz - s.z) <= TRACER_REACH ? tracer : null;
      // Where the shot comes from: the page's own point, unless that is more than 3 m from where the server has
      // the shooter (as for a thrown grenade). The others start the tracer and measure a near miss from it, so a
      // changed page could else draw streaks from anywhere and make players far from it flinch.
      let from = where(m);
      if (Math.hypot(from.x - s.x, from.y - s.y - 1.5, from.z - s.z) > 3) from = { x: s.x, y: s.y + 1.5, z: s.z };
      this.broadcastFrom({ t: 'shot', name, w, ...from, ...shown }, player, name); // from inside a home: only to those who may see in
      this.modes.zombies?.noise?.(name, player, w, now); // gunfire draws the zombies (shared/zombies.mjs noise): from where the server has the shooter
    } else if (m.t === 'furn') {
      if (now < (player.nextFurn || 0)) return;
      player.nextFurn = now + 400; // each one a database write
      this.furnish(name, player, m).catch((e) => console.error('furniture failed', String(e)));
    } else if (m.t === 'clownhit' && this.modes.state.kind === 'zombies') {
      // The clowns and strongmen stand aside during the Zombies game (the pages hide them).
    } else if (m.t === 'zhit') {
      // A shot that hit zombies (server/zombies.mjs checks it as a hit on a strongman is checked).
      this.modes.zombies?.hit(name, player, m, now);
    } else if (m.t === 'zpop') {
      // A shot that met a stone a zombie threw (server/zombies.mjs pop: the stone, the gun, its pace, reach and sight).
      this.modes.zombies?.pop(name, player, m, now);
    } else if (m.t === 'sphit') {
      // A shot that hit the Brook Spirit's heart or lights (server/brookSpirit.mjs hit: every check and the damage are the server's).
      this.spirit?.hit(name, player, m, now);
    } else if (m.t === 'zitem') {
      // Walking over a reward (server/zombies.mjs take: there, within reach, of use, taken once).
      this.modes.zombies?.take(name, player, m, now);
    } else if (m.t === 'zbuy') {
      // Buying at the stall between waves (server/zombies.mjs buy: the kind only; rate, who, break, coins, use).
      this.modes.zombies?.buy(name, player, m, now);
    } else if (m.t === 'claymore') {
      // Placing a claymore (server/zombies.mjs place: carried, on a floor near the player, two down at most); in Attack and
      // defend the defenders' (server/assaultSupply.mjs place, the same rules).
      if (this.modes.zombies) this.modes.zombies.place(name, player, m, now);
      else this.modes.flag?.supply?.place(name, player, m, now);
    } else if (m.t === 'stakes') {
      // Planting a row of stakes (server/zombies.mjs stakes: carried, on a floor near the player, as a claymore).
      this.modes.zombies?.stakes(name, player, m, now);
    } else if (m.t === 'turret') {
      // Setting up a turret (server/zombies.mjs turret: carried, on a floor near the player; it aims and shoots on the server).
      if (this.modes.zombies) this.modes.zombies.turret(name, player, m, now);
      else this.modes.flag?.supply?.turret(name, player, m, now); // Attack and defend's defenders (server/assaultSupply.mjs)
    } else if (m.t === 'asup') {
      // Use at one of Attack and defend's supply crates or vehicles (server/assaultSupply.mjs use: the id only; who, where,
      // which side, the waits and the team's limits are the server's).
      this.modes.flag?.supply?.use(name, player, m, now);
    } else if (m.t === 'placement') {
      const game = this.modes.zombies ?? (this.modes.flag?.supply?.loot && this.modes.flag.phase === 'live' && this.modes.flag.teams[name] === this.modes.flag.defender() ? this.modes.flag.supply : null); // Attack and defend: the defenders' traps, not in its break
      if (!game || !player.alive || !player.state?.armed || this.inCar(name) || (this.modes.zombies ? this.calm(player) : this.fightCalm(player)) || now - (player.lastPreview ?? 0) < 150) return;
      if (!['claymore', 'stakes', 'turret'].includes(m.kind) || !Number.isSafeInteger(m.id) || m.id < 0 || m.id > 1000000000) return;
      if (![m.x, m.y, m.z, m.yaw].every((v) => typeof v === 'number' && Number.isFinite(v))) return;
      player.lastPreview = now;
      // Inside a home they may not see into, asked for or landed on: the answer for no room (the same rule as placing).
      const result = game.loot.preview(m.kind, name, player.state, m, now, game.hiddenFor(player));
      this.send(player.ws, { t: 'placement', id: m.id, ...result });
    } else if (m.t === 'revive') {
      // Helping a downed teammate up, or letting go (server/zombies.mjs help: the time on the server's clock).
      this.modes.zombies?.help(name, player, m, now);
    } else if (m.t === 'clownhit' && this.clowns.has(m.id) && this.clowns.get(m.id).brain) {
      // A strongman takes a while to bring down: each shot (a shotgun blast counts once) takes health.
      // Bullets only: blasts are set off here on the server (blast()), so nobody can claim one.
      const c = this.clowns.get(m.id);
      const w = player.state?.w;
      if (m.w === 'grenade' || m.w === 'bazooka' || now < c.until || !player.alive || !player.state?.armed || !player.weapons.has(w)) return;
      if (this.calm(player)) return;
      if (now < (player.nextBrute || 0)) return;
      player.nextBrute = now + (WEAPONS[w]?.delay ?? 0.1) * 800;
      if (!this.clownInReach(player, c.brain, null, now)) return;
      this.hurtBrute(c, name, bruteDamage(w, WEAPONS), w, now);
    } else if (m.t === 'clownhit' && this.clowns.has(m.id)) {
      // Like the cats: no points, at most one every 300 ms per player.
      const c = this.clowns.get(m.id);
      if (now < c.until || !player.alive || !player.state?.armed || now < (player.nextCat || 0)) return;
      player.nextCat = now + 300;
      const at = { x: c.x, y: c.y + TERRAIN.height(c.x, c.z), z: c.z }; // its spot's y is over the relief
      if (this.calm(player) || !this.clownInReach(player, at, m.w, now)) return; // nothing from the school grounds, as the page has it
      c.until = now + CLOWNS.respawnSeconds * 1000;
      this.broadcastEvent({ t: 'clownhit', id: m.id, by: name, ms: CLOWNS.respawnSeconds * 1000, w: m.w === 'grenade' ? 'grenade' : player.state.w }, at, name, name);
    } else if (m.t === 'clown') {
      // A clown or a strongman spawned with /clown, /strongman, or one taken away with /remove: the admin
      // always and any; the others when the admin allows spawning, near themselves, SPAWN_CHARACTERS each,
      // and only their own taken away.
      if (now < (player.nextClown || 0)) return;
      player.nextClown = now + 400;
      const admin = player.role === 'admin';
      const no = (code, text) => this.send(player.ws, { t: 'system', text, code, args: { n: SPAWN_CHARACTERS } });
      if (m.op === 'add') {
        if (!admin && !this.rules.spawn) return no('spawnOff', 'The admin has turned spawning off.');
        if (this.clowns.size >= CLOWNS.max) return;
        let at;
        if (admin) at = { x: +num(m.x, AREA.x0, AREA.x1).toFixed(2), y: +num(m.y, -20, 40).toFixed(2), z: +num(m.z, AREA.z0, AREA.z1).toFixed(2) };
        else {
          at = this.spawnSpot(player, m);
          if (!at) return no('spawnFar', 'That is too far from you.');
          if (this.ownedBy(player, 'c') >= SPAWN_CHARACTERS) return no('spawnCharacters', `You have ${SPAWN_CHARACTERS} out already. Take one away with /remove.`);
        }
        const id = this.nextClown++;
        this.clowns.set(id, this.character(id, at.x, at.y, at.z, kindOf(m.kind)));
        this.owners.set(`c${id}`, player.key);
      } else if (m.op === 'remove' && this.clowns.has(m.id)) {
        if (!admin && this.owners.get(`c${m.id}`) !== player.key) return no('spawnNotYours', 'You can only take away what you spawned yourself.');
        this.clowns.delete(m.id);
        this.owners.delete(`c${m.id}`);
      } else return;
      this.sendClowns(now);
    } else if (m.t === 'cat' && Number.isInteger(m.i) && m.i >= 0 && m.i < CATS.cats.length) {
      // Just for fun: no points. At most one cat every 300 ms per player, and only one within reach (catInReach).
      if (now < this.catsDown[m.i] || !player.alive || !player.state?.armed || now < (player.nextCat || 0)) return;
      player.nextCat = now + 300;
      // Never a cat on the school grounds, nor from there, in a team match too (shared/zones.mjs, the raw zone).
      const cat = catWalk(CATS, m.i, now / 1000);
      if (this.calm(player) || noShoot(cat.x, cat.z)) return;
      if (!this.catInReach(player, m, now)) return;
      this.catsDown[m.i] = now + CATS.respawnSeconds * 1000;
      if (!this.shownRules().paintball) this.police?.crime(name, player, 'animal', 1, now); // knocked over: heat, as a villager (server/police.mjs)
      this.broadcastEvent({ t: 'cat', i: m.i, by: name, ms: CATS.respawnSeconds * 1000, w: m.w === 'grenade' ? 'grenade' : player.state.w }, null, name, name); // cats never walk into a home (homeSight.test.mjs)
    } else if (m.t === 'vil' && Array.isArray(m.ids)) {
      this.villagersHit(name, player, m, now);
    } else if (m.t === 'pickup' && Number.isInteger(m.i) && m.i >= 0 && m.i < PICKUPS.length) {
      const item = this.items[m.i];
      const spot = PICKUPS[m.i];
      const st = player.state;
      if (now < item.until || !player.alive || !st?.armed) return;
      if (Math.hypot(st.x - spot.x, st.z - spot.z) > 2.5 || Math.abs(st.y - spot.y) > 2) return;
      item.until = now + PICKUP_MS;
      player.weapons.add(spot.w);
      this.broadcastEvent({ t: 'item', i: m.i, ready: false, by: name }, spot, name);
    } else if (m.t === 'car') {
      // Getting in waits 300 ms after the last try; getting out never waits (it is never refused, server/carBail.mjs). An
      // 'out' dropped by that wait (the page's "not asked for, give it back" right after two got in at once) left a seat
      // the page knew nothing of: on foot there, in the car here, its walk dragging the car or pinned in it (the game
      // night's player left under the ground). An 'out' from no seat does nothing (carBail.out).
      if (m.op !== 'out') {
        if (now < (player.nextCar || 0)) return;
        player.nextCar = now + 300;
      }
      // No driving in the Zombies game: a car is out of the zombies' reach, and nobody runs them over at a family game.
      if (m.op === 'in' && this.modes.zombies) return this.send(player.ws, { t: 'system', text: 'No driving during Zombies.', code: 'zNoCar' });
      if ((m.op === 'in' || m.op === 'jack') && typeof m.id === 'string' && !Object.hasOwn(this.cars, m.id) && streetOf(m.id)) return this.streetCars.take(name, player, m, now); // one of the village's own
      if (m.op === 'jack') return Object.hasOwn(this.cars, m.id) ? this.tellThing(player, 'car', this.cars[m.id], true) : undefined; // someone was quicker
      if (m.op === 'in' && this.fightRefused(player, 'car', Object.hasOwn(this.cars, m.id) ? this.cars[m.id] : null, now)) return;
      if (m.op === 'in' && Object.hasOwn(this.cars, m.id) && this.vehicleDamage.out('car', m.id)) return this.tellThing(player, 'car', this.cars[m.id], true); // a wreck: nobody gets in
      const refused = m.op === 'in' && Object.hasOwn(this.cars, m.id) ? this.modes.flag?.refuseSeat?.(name, 'car', m.id) : null; // Attack and defend: the spawn truck the attackers', no seat in the break (server/assault.mjs)
      if (refused) {
        this.send(player.ws, { t: 'system', ...refused });
        return this.tellThing(player, 'car', this.cars[m.id], true);
      }
      if (m.op === 'in' && Object.hasOwn(this.cars, m.id)) this.enterCar(name, player, this.cars[m.id]);
      else if (m.op === 'out') this.carBail.out(name, player, now); // always granted; at speed a tumble, the car rolls on (server/carBail.mjs)
    } else if (m.t === 'dent') {
      // A car's dents, scratches and mud as its driver's page shows them (src/world/carDamage.ts): only its driver, at
      // most every DENT_MS, exactly DENT_LENGTH whole numbers 0 to 15, kept as a copy and passed on as the car's look.
      // Nothing on the server reads it (no hit, no speed, no seat): it is how the car looks to the others, nothing more.
      const car = this.carOf(name);
      if (!car || car.driver !== name || now < (player.nextDent || 0)) return;
      if (!Array.isArray(m.dm) || m.dm.length !== DENT_LENGTH || !m.dm.every((v) => Number.isInteger(v) && v >= 0 && v <= 15)) return;
      player.nextDent = now + DENT_MS;
      if (car.dm && car.dm.every((v, i) => v === m.dm[i])) return;
      car.dm = m.dm.slice();
      this.broadcastThing({ t: 'car', car }, 'car', car);
    } else if (m.t === 'ram') {
      this.carPush.ram(name, player, m, now); // the driver's car ran into another (server/carPush.mjs checks it all)
    } else if (m.t === 'smash') {
      this.carSmash.smash(name, player, m, now); // a hedge, a fence or a young tree the driver's car broke (server/carSmash.mjs checks it all)
    } else if (m.t === 'tesla') {
      this.placeCar(name, player, m, now).catch((e) => console.error('tesla failed', String(e)));
    } else if (m.t === 'horse') {
      // Getting on waits 300 ms after the last try (shared with the cars, bikes and helicopters); getting off never
      // waits, as a car's 'out': an 'off' dropped by that wait (the page's "not asked for, give it back") left a saddle
      // the page knew nothing of. An 'off' from no horse does nothing (releaseHorse).
      if (m.op !== 'off') {
        if (now < (player.nextCar || 0)) return;
        player.nextCar = now + 300;
      }
      if (m.op === 'on' && this.modes.zombies) return this.send(player.ws, { t: 'system', text: 'No riding during Zombies.', code: 'zNoHorse' });
      if (m.op === 'on' && Number.isInteger(m.i) && this.horses[m.i]) this.mountHorse(name, player, this.horses[m.i], now);
      else if (m.op === 'off') this.releaseHorse(name);
    } else if (m.t === 'whistle') {
      this.horseRide.whistle(name, player, now); // its own clock, range and checks (server/horseRide.mjs)
    } else if (m.t === 'bike') {
      // On a bike: at most three times a second (shared with the cars and horses); on only with a known id, and the
      // server checks the rest (mountBike). Not during Zombies, as the cars and horses. Off never waits (as a horse's;
      // an 'off' from no bike does nothing, releaseBike).
      if (m.op !== 'off') {
        if (now < (player.nextCar || 0)) return;
        player.nextCar = now + 300;
      }
      if (m.op === 'on' && this.modes.zombies) return this.send(player.ws, { t: 'system', text: 'No cycling during Zombies.', code: 'zNoBike' });
      if (m.op === 'on' && this.fightRefused(player, 'bike', typeof m.id === 'string' && Object.hasOwn(this.bikes, m.id) ? this.bikes[m.id] : null, now)) return;
      if (m.op === 'on' && typeof m.id === 'string' && Object.hasOwn(this.bikes, m.id)) this.mountBike(name, player, this.bikes[m.id], now);
      else if (m.op === 'off') this.releaseBike(name);
    } else if (m.t === 'heli') {
      // A helicopter (server/helis.mjs: in, out, take the stick, jump): at most three a second, shared with the cars, horses and bikes.
      if (now < (player.nextCar || 0)) return;
      player.nextCar = now + 300;
      if (m.op === 'in' && this.vehicleDamage.out('heli', m.id)) { // a wreck: nobody gets in, and the page is told it as it is
        const h = this.helis.machines.get(m.id);
        return h ? this.tellThing(player, 'heli', this.helis.pub(h)) : undefined;
      }
      if ((m.op === 'in' || m.op === 'fly') && this.flagNoHeli(name, player, m.id)) return; // Steal the flag (server/flags.mjs)
      this.helis.ask(name, player, m, now);
    } else if (m.t === 'look') {
      // The player's own look (shared/look.mjs, the character screen): only a code parseLook reads, at most one a
      // second, to everyone as the roster has it. It carries no place, so a player out of sight is no nearer for it.
      const look = parseLook(m.l);
      if (!look || now < (player.nextLook || 0)) return;
      player.nextLook = now + LOOK_MS;
      player.look = lookCode(look);
      this.broadcast({ t: 'look', name, l: player.look }, name);
    } else if (m.t === 'bell') {
      // A bike's bell: only from its rider, at most every BELL_MS. The others ring it where the server has
      // that bike (the message carries no place of its own), so nobody rings it from somewhere else.
      const bike = this.bikeOf(name);
      if (!bike || now < (player.nextBell || 0)) return;
      player.nextBell = now + BELL_MS;
      this.broadcastHome({ t: 'bell', id: bike.id }, homeAt(bike.x, bike.z, bike.y), name);
    } else if (m.t === 'rocket') {
      this.rocket(name, player, m, now);
    } else if (m.t === 'nade') {
      this.throwNade(name, player, m, now);
    } else if (m.t === 'gl') {
      this.spirit?.launcher.fire(name, player, m, now); // the Brook Spirit's grenade launcher (server/spiritLauncher.mjs: every check)
    } else if (m.t === 'boom') {
      this.boom(name, player, m, now);
    } else if (m.t === 'hit' && typeof m.target === 'string' && Object.hasOwn(WEAPONS, m.w)) {
      const count = (v) => (Number.isInteger(v) && v >= 0 ? v : 0);
      this.hit(name, player, m.target, m.w, count(m.body), count(m.head), now, { at: now }); // a page's claim (server/hitCheck.mjs)
    } else if (m.t === 'vhit') {
      this.vehicleDamage.hit(name, player, m, now); // a shot met a car or a helicopter (server/vehicleDamage.mjs checks it all)
    } else if (m.t === 'mode' && this.room && (m.kind === 'zombies' || m.kind === 'free')) {
      // In a room only Zombies, at the room's place. Anyone in it may start a game when none is on; stopping
      // one that runs is for players with an account and the admin (a guest can't end it for everyone).
      // Once a second per player, and once in ROOM_MODE_MS per room: several players starting and stopping in turn
      // can't make the server build the zombies' map over and over (denial of service).
      if (now < (player.nextMode || 0) || now < this.nextRoomMode) return;
      player.nextMode = now + 1000;
      const running = !!this.modes.zombies;
      if (m.kind === 'zombies' ? running : !running || player.role === 'guest') return;
      this.nextRoomMode = now + ROOM_MODE_MS;
      this.modes.start(m.kind, name, this.room.arena.id);
    } else if (m.t === 'mode' && !this.room && player.role === 'admin' && typeof m.kind === 'string') {
      // `place`: where Zombies is played (shared/arenas.mjs; an unknown one plays at home). The admin's own Stop or game
      // calls off the host's countdown (server/host.mjs callOff): it would replace it ten seconds later.
      if (m.kind === 'free' || Object.hasOwn(KINDS, m.kind)) this.host?.callOff();
      this.modes.start(m.kind, name, typeof m.place === 'string' ? m.place.slice(0, 30) : 'house');
    } else if (m.t === 'teamstart' && !this.room && player.role === 'admin' && this.host) {
      // The admin's in-game menu: "Blue starts here" (or red) for the teams game. Where the server has the admin, never a
      // place from the page (the message carries only the team); every check is the host's (server/host.mjs mark), its
      // flood guard too. The admin's page alone is told how it went.
      const r = this.host.act(name, { op: 'mark', team: m.team });
      this.send(player.ws, r.error ? { t: 'system', text: r.error, code: r.code } : { t: 'system', text: `${m.team === 'blue' ? 'Blue' : 'Red'} starts here now.`, code: 'teamStartHere', args: { team: m.team, place: `near.${r.mark.near}` } });
    } else if (m.t === 'zwave' && player.role === 'admin') {
      const zombies = this.modes.zombies;
      if (!zombies || now < (player.nextWave || 0) || !Number.isInteger(m.wave) || m.wave < 1 || m.wave > MAX_ADMIN_WAVE) return;
      player.nextWave = now + 1000;
      zombies.selectWave(m.wave, name, now);
    } else if (m.t === 'tag') {
      this.modes.tag(name, m.target);
    } else if (m.t === 'coin') {
      this.modes.coin(name, m.i);
    } else if (m.t === 'team') {
      this.modes.choose(name, m.team);
    } else if (m.t === 'newround' && player.role === 'admin') {
      if (now - (this.lastNewRound || 0) < 2000) return;
      this.lastNewRound = now;
      this.newRound(`${name} started a new round`, 'newRoundBy', { name });
    } else if (m.t === 'spawn' && typeof m.to === 'string') {
      this.spawn(name, player, m.to, now);
    } else if (m.t === 'chute') {
      if (m.air === true) this.baseJump(name, player, now);
      else this.manualDrop(name, player, now);
    } else if (m.t === 'travel' && typeof m.to === 'string' && m.to.length <= 64) {
      // At most four asks a second (a page asks once a trip); more go unanswered, so a flood costs nothing.
      if (now < (player.nextTravelAsk || 0)) return;
      player.nextTravelAsk = now + 250;
      this.travel(name, player, m.to, m.via === 'chat', now);
    } else if (m.t === 'rules' && player.role === 'admin') {
      this.setRules(m, name).catch((e) => console.error('rules failed', String(e)));
    } else if (m.t === 'mood' && player.role === 'admin') {
      this.setMood(name, player, m.mood, now);
    } else if (m.t === 'moodskip' && player.role === 'admin') {
      this.skipMood(name, player, now);
    } else if (m.t === 'moodspeed' && player.role === 'admin') {
      this.moodSpeed(name, player, m.speed, now);
    } else if (m.t === 'kick' && player.role === 'admin' && typeof m.name === 'string' && m.name !== name) {
      (this.hub ? this.hub.kick(m.name, name) : this.kick(m.name, name)).catch((e) => console.error('kick failed', String(e)));
    }
  }

  /**
   * A trip through the portals to portal `id`. From a portal: where the server has the player
   * must be on one (the car's middle on it for a driver). From the chat: only when the admin
   * allows it, and the admin always may. Never when down or on horseback, at most one trip every
   * TRAVEL_MS; a driver takes the car and its passenger along, a passenger can't go alone. The
   * end is always one of the fixed portals' spots, so a forged message gets no further than
   * walking onto a portal does (a position spoofing "teleport hack" can't pick its spot).
   * A street's spot (PLACES, /location kapellenhoek) the same way, from the chat only (it has no
   * pad); an id that is neither is refused. The end must be inside the edge that holds now.
   */
  /**
   * Only just coming in: in the first START_MS after joining, and after that for as long as they haven't taken a step. The
   * page joins as it begins to load; a slow PC loads for minutes, and the character screen waits for its button (Yoshi,
   * 25 Dec 2026: "i just entered a game but didn't land with parachute, why?"). Whoever has walked has begun: no trip.
   */
  starting(p, now) {
    return now - p.joinTime <= START_MS || !p.stirred;
  }

  /**
   * Where a player starts, picked on the start screen: one of the portal places' arrival spots. The
   * page sends it once its world is in. Taken once, by somebody who is only starting (starting), and only
   * while the player is still where the server put them on joining (within 30 m: their first updates may
   * cross it), alive, on foot, with the portals on. So it is a start, never a free trip later.
   */
  spawn(name, p, id, now) {
    if (id === 'home') return this.homeDrop(name, p, now);
    const to = PORTALS.find((q) => q.id === id);
    const st = p.state;
    if (!to || p.spawned || !st || !p.joinedAt) return;
    p.spawned = true;
    // Refused: the page goes back to where the server has the player, so both agree.
    const no = () => this.send(p.ws, { t: 'spawn', ok: false, x: st.x, z: st.z });
    // Back in a fight by a reconnect (join): no start place (a drop out of reach, or the school grounds), as a trip.
    if (this.inFight(p, now)) return no();
    // Steal the flag: no start place while it is played (the game put everyone at their base), with a line saying why.
    if (this.modes.flag) {
      this.send(p.ws, { t: 'system', text: 'No travelling during Steal the flag: go on foot, by bike or by car.', code: 'flagNoTravel' });
      return no();
    }
    if (this.modes.teamsOn) return no(); // the teams game put them at their team's start
    if (!this.starting(p, now) || !p.alive || this.carOf(name) || this.horseOf(name) || this.bikeOf(name) || this.helis.of(name) || (!this.rules.portals && p.role !== 'admin')) return no();
    if (Math.hypot(st.x - p.joinedAt.x, st.z - p.joinedAt.z) > 30) return no();
    const [x, z, yaw] = to.out;
    if (!this.fence().inside(x, z)) return no(); // a game in the house: only a start near it
    p.nextTravel = now + TRAVEL_MS;
    const ground = TERRAIN.height(x, z);
    // Arriving by parachute (the admin's rule): over the start place, the page told so (it is there already, on the ground).
    // Never during Zombies (Yoshi, 7 Nov 2026): a late join walks in.
    const drop = this.rules.parachute && !this.modes.zombies;
    const from = drop ? this.dropFrom(x, z, yaw) : { x, z }; // behind the place: without steering it lands there
    Object.assign(p.state, { x: from.x, y: drop ? ground + DROP.height : ground, z: from.z });
    p.budget = p.vbudget = 0.5;
    p.movedAt = now;
    this.moved(p);
    if (drop) {
      this.startDrop(p, now);
      this.send(p.ws, { t: 'spawn', ok: true, drop: 1, x, z, yaw, sx: from.x, sz: from.z });
    }
  }

  /**
   * A fresh arrival at the house's start (the page's own start in the lane in front of the house, where the
   * server has everyone who joins): by parachute when the admin's rule is on, down the lane onto it
   * (HOME_DROP). Never a trip: taken once with the start places, only starting (starting), alive, on foot, and
   * only while the server still has the player within 30 m of that start (a drop onto where they are, as a
   * fresh join is). Otherwise nothing changes: the page stays on its feet.
   */
  /**
   * /parachute in the chat (Yoshi): a skydive from high over where the player stands, flown freely from there. The
   * server decides it: the admin's rule on, alive, on foot, outdoors, not in a drop already, no game of the menu going
   * on (Zombies or a party game: a drop is out of every fight), not hit nor hitting in the last HURT_CALM_MS (no escaping a fight
   * in the air, where nobody can be hurt), inside the game's edge, and at most once every CHUTE_MS. A refusal says
   * why with a code the page translates. It starts behind them facing their way (hands off, it lands where they
   * stand), or straight over them near the edge.
   */
  manualDrop(name, p, now) {
    const st = p.state;
    if (!st) return;
    const no = (code, args = {}) => this.send(p.ws, { t: 'chute', ok: false, code, args });
    if (!this.rules.parachute) return no('chuteOff');
    if (!p.alive || this.carOf(name) || this.horseOf(name) || this.bikeOf(name) || this.helis.of(name) || this.dropping(p, now) || this.modes.active || this.lan?.holds(p)) return no('chuteNotNow');
    if (this.inFight(p, now)) return no('chuteFight'); // hit or hitting someone (it was being hit only: a hit and away)
    if (now < (p.nextChute ?? 0)) return no('chuteWait', { s: Math.ceil((p.nextChute - now) / 1000) });
    if (INDOORS(st.x, st.z)) return no('chuteIndoors'); // go outside first
    if (!this.fence().inside(st.x, st.z)) return no('chuteNotNow');
    p.nextChute = now + CHUTE_MS;
    const x = st.x, z = st.z;
    const yaw = Number.isFinite(st.yaw) ? st.yaw : 0;
    const from = this.dropFrom(x, z, yaw);
    Object.assign(st, { x: from.x, y: HOUSE.ground + TERRAIN.height(x, z) + DROP.height, z: from.z });
    p.budget = p.vbudget = 0.5;
    p.movedAt = now;
    this.moved(p);
    this.startDrop(p, now);
    this.send(p.ws, { t: 'spawn', ok: true, drop: 1, x: Math.round(x * 100) / 100, z: Math.round(z * 100) / 100, yaw, sx: from.x, sz: from.z });
  }

  /**
   * A parachute opened in the air: the jump key on the way down, off the church's tower or out of flying (a base jump). The
   * message says no more than that they pulled the cord. Theirs is open already on their own page, so a yes goes without a
   * word and the drop goes on from where we have them; a no takes it away again and says why. No: the admin's rule off, a game
   * on, not on their own feet, beaten or held (by the host or an officer), less than DROP.jumpMin over our own floor (as out of a helicopter: helis.mayChute),
   * not coming down by the positions we have (standing on a roof is no jump), within BASE_MS of the last one, or right after a
   * fight: under a parachute nobody can be hurt, so it is no way out of one (as /parachute).
   *
   * Damage avoidance: a yes makes no fall cheaper. Their way down is watched on as anyone's (`base`: falls.mjs), and only a
   * canopy that brakes it is one: a page that says it has one and comes down like a stone pays for all of it, unprotected.
   */
  baseJump(name, p, now) {
    if (!p.state || this.dropping(p, now)) return;
    const no = (code) => this.send(p.ws, { t: 'chute', ok: false, air: 1, code });
    if (!this.rules.parachute) return no('chuteOff');
    if (this.inFight(p, now)) return no('chuteFight');
    const kept = this.carOf(name) || this.horseOf(name) || this.bikeOf(name) || this.helis.of(name) || this.lan?.holds(p) || this.police?.holds(p);
    if (kept || this.modes.active || now < (p.nextBase ?? 0) || !(p.fallWatch?.sinking() >= BASE_SINK) || !this.helis.mayChute(p, p.state)) return no('chuteNotNow');
    p.nextBase = now + BASE_MS;
    this.startDrop(p, now);
    p.drop.jump = p.drop.base = true; // no rise from its first state on; and their way down stays a fall until a canopy brakes it
  }

  homeDrop(name, p, now) {
    const st = p.state;
    if (p.spawned || !st) return;
    p.spawned = true;
    const { x, z, yaw } = HOME_DROP;
    if (!this.rules.parachute || this.modes.zombies || this.modes.flag || this.modes.teamsOn || !this.starting(p, now) || !p.alive || this.carOf(name) || this.horseOf(name) || this.bikeOf(name) || this.helis.of(name)) return;
    if (this.inFight(p, now)) return; // back in a fight by a reconnect (join): no drop, where nobody can be hurt
    if (Math.hypot(st.x - x, st.z - z) > 30 || !this.fence().inside(x, z)) return;
    const from = this.dropFrom(x, z, yaw); // behind the start, along the lane: without steering it lands there
    Object.assign(st, { x: from.x, y: HOUSE.ground + TERRAIN.height(x, z) + DROP.height, z: from.z });
    p.budget = p.vbudget = 0.5;
    p.movedAt = now;
    this.moved(p);
    this.startDrop(p, now);
    this.send(p.ws, { t: 'spawn', ok: true, drop: 1, x, z, yaw, sx: from.x, sz: from.z });
  }

  travel(name, p, id, chat, now) {
    const st = p.state;
    const to = PORTALS.find((q) => q.id === id) ?? PLACES.get(id);
    // The refusal's English text, and its code for a page in another language (src/i18n.ts).
    const no = (text = '', code = undefined) => this.send(p.ws, { t: 'travel', name, to: id, ok: false, text, code });
    if (!to || !st || !p.alive || now < (p.nextTravel || 0) || (to.street && !chat) || this.lan?.holds(p)) return no(); // frozen by the host: no trip from the chat either
    if (this.fenced() || this.modes.teamsOn) return no("You can't travel during the game.", 'travelGame'); // everyone stays near the house (see fence); the teams game: no hop to the other team's start
    // Steal the flag (server/flags.mjs): no portal and no trip from the chat for anyone while it is played; the bases are
    // reached on foot, by bike or by car.
    if (this.modes.flag) return no('No travelling during Steal the flag: go on foot, by bike or by car.', 'flagNoTravel');
    if (chat && !this.rules.travel && p.role !== 'admin') return no('The admin has turned travelling from the chat off. Walk to a portal.', 'travelChatOff');
    if (!chat && !this.rules.portals) return no('The admin has turned the portals off.', 'travelPortalsOff');
    const car = this.carOf(name);
    if (car && car.driver !== name) return no('Only the driver can take the car through.', 'travelDriverOnly');
    if (this.horseOf(name)) return no('Get off the horse first.', 'travelHorse');
    if (this.bikeOf(name)) return no('Get off the bike first.', 'travelBike');
    if (this.helis.of(name)) return no('Get out of the helicopter first.', 'travelHeli');
    // Not right after a fight (inFight), as the seats and /parachute: from the chat, and from a portal walked onto too
    // (Yoshi, 16 Nov 2026: both were a way out of a fight, the school grounds' spot among them). A driver takes the
    // passenger along, so the trip waits for the passenger's fight as well (no escape by being driven through).
    if (this.inFight(p, now)) return chat ? no('Not right after a fight. Wait a few seconds.', 'heliFight') : no('Not right after a fight: the portal waits a few seconds.', 'portalFight');
    const passenger = car?.passenger ? this.players.get(car.passenger) : null;
    if (passenger && this.inFight(passenger, now)) return no('Your passenger was just in a fight. Wait a few seconds.', 'portalFightRider');
    if (!chat) {
      const on = portalNear(st.x, st.z, (car ? CAR_REACH : REACH) + TRAVEL_SLACK);
      if (!on || on === to) return no();
    }
    const [x, z, yaw] = car ? to.car : to.out;
    if (!this.fence().inside(x, z)) return no();
    p.nextTravel = now + TRAVEL_MS;
    const y = TERRAIN.height(x, z); // near enough: the player's next update has their feet exactly
    const move = (q) => {
      if (q.drop) this.landed(q, now);
      Object.assign(q.state, { x, y, z });
      q.budget = q.vbudget = 0.5;
      q.movedAt = now;
      this.moved(q);
    };
    move(p);
    if (car) {
      Object.assign(car, { x, y, z, yaw, s: 0 });
      this.carAt[car.id] = mono();
      const rider = car.passenger ? this.players.get(car.passenger) : null;
      if (rider?.state) move(rider);
    }
    this.broadcast({ t: 'travel', name, to: id, ok: true, car: car?.id ?? null });
    if (car) this.broadcastThing({ t: 'car', car }, 'car', car);
  }

  /**
   * Put a player out of a home they have no right to (they stood inside when their code ended): in front of it, where its
   * portal brings you out, on the ground, as a trip does (the page goes to the same spot), inside the game's edge, with
   * the movement budgets reset, and the others see a jump.
   */
  putOut(p, next, home, now) {
    let [x, z] = this.gate.outOf(home);
    const fence = this.fence();
    if (!fence.inside(x, z)) ({ x, z } = fence.putBack(x, z, 0.3) ?? SPAWNS[0]); // a game whose edge leaves the portal outside
    Object.assign(next, { x, y: TERRAIN.height(x, z), z });
    p.budget = p.vbudget = 0.5;
    p.movedAt = now;
    this.moved(p);
  }

  /**
   * Once a second (the sessions clock): anyone inside a code-locked home without its right now (server/homeGate.mjs
   * strays) is put out as the move check does it (keepOut, putOut), out of any car, horse, bike or helicopter first, as
   * fenceAll does. Before, standing still kept them inside, seeing and seen as if they had the right. Their page is told
   * (`homelock`: it shuts the home and puts itself on the same spot); the others see a jump, and nothing more.
   */
  homeGuard(now) {
    for (const [name, p, home] of this.gate.strays(this.players)) {
      this.releaseCar(name);
      this.helis.release(name, now);
      this.releaseHorse(name);
      this.releaseBike(name);
      this.putOut(p, p.state, home, now);
      this.gate.tell(p, now);
      this.send(p.ws, { t: 'homelock', id: home });
    }
  }

  /**
   * The end house's garden is fenced and reached only through the house: a player in it without the code (they dropped
   * in) is put out at the portal, on the ground only: never in the air (falling, a parachute, flying), nor on the roof.
   */
  unstuck(name, p, now) {
    const st = p.state;
    if (!st || !p.alive || st.flying || this.dropping(p, now) || this.carOf(name) || this.horseOf(name) || this.bikeOf(name) || this.helis.of(name)) return;
    if (!inEndGarden(st.x, st.z, st.y) || this.gate.may(p, 'molenhoek_end')) return;
    this.putOut(p, st, 'molenhoek_end', now);
    this.send(p.ws, { t: 'unstuck', x: st.x, z: st.z });
  }

  /**
   * Hit, or hitting someone, in the last HURT_CALM_MS: no getting into a car (either seat) or onto a bike, where no shot
   * reaches them (inCar). Against damage avoidance: before, a driver got out, hit someone twice and was back in the seat
   * 0.42 s later. The helicopter's rule (server/helis.mjs board) on its clock (hurtAt, and hitAt for hitting), with its
   * message code; the page is told the thing as it is too, so it stops waiting. A thing in a home they may not see into:
   * refused without a word, as enterCar and mountBike keep it. Horses stay as they are (riding and shooting is allowed).
   */
  fightRefused(p, kind, thing, now) {
    if (!this.inFight(p, now)) return false;
    if (thing && this.seenBy(p, kind, thing)) {
      this.send(p.ws, { t: 'system', text: 'Not right after a fight. Wait a few seconds.', code: 'heliFight' });
      this.tellThing(p, kind, thing, true);
    }
    return true;
  }

  /**
   * Hit (by anyone, a strongman or a zombie too), or hitting someone, in the last HURT_CALM_MS: the one clock for the
   * seats (fightRefused), /parachute, the start places (spawn, homeDrop), trips from the chat or a portal (travel) and a reconnect
   * (join). A grenade of theirs that can still go off counts too (nadeLive): thrown on a portal's pad, its bang came
   * after the trip, from where nobody shoots. Holstering has its own, players only (inPlayerFight).
   */
  inFight(p, now) {
    return now - Math.max(p.hurtAt ?? -Infinity, p.hitAt ?? -Infinity, p.copHitAt ?? -Infinity) < HURT_CALM_MS || this.nadeLive(p, now);
  }

  /** A grenade thrown since the last respawn that may still go off (boom takes it up to GRENADE.fuse + 3 s on). */
  nadeLive(p, now) {
    const back = p.backAt ?? -Infinity;
    return (p.thrown ?? []).some((g) => g.at > back && now - g.at < (GRENADE.fuse + 3) * 1000);
  }

  /**
   * What holds a holster (state): hit by a player (hurtByPlayerAt) or hitting one (hitAt) in the last HURT_CALM_MS since
   * the last respawn (backAt), or a grenade of theirs not gone off yet (its bang is then their hit). Not a strongman's or
   * a zombie's hit: Explore near them stays safe at once. Nor a grenade during Zombies: it is thrown at zombies, not players.
   */
  inPlayerFight(p, now) {
    const back = p.backAt ?? -Infinity;
    const at = Math.max(p.hurtByPlayerAt ?? -Infinity, p.hitAt ?? -Infinity);
    return (now - at < HURT_CALM_MS && at > back) || (!this.modes.zombies && this.nadeLive(p, now));
  }

  /** What of a fight a connection leaves behind (join, its close): the clocks, and the health and arms while alive. */
  fightOf(p) {
    return { hurtAt: p.hurtAt, hurtByPlayerAt: p.hurtByPlayerAt, hitAt: p.hitAt, copHitAt: p.copHitAt, hp: p.hp, alive: p.alive, armed: !!p.state?.armed };
  }

  /** Get in, when the player stands next to it, is alive and in no car yet: at the wheel if nobody drives, else in the passenger seat if it's free. */
  enterCar(name, p, car) {
    if (!this.seenBy(p, 'car', car)) return; // standing inside a home they may not see into: not through its wall, and not a word
    if (!this.maySeat(name, p, car)) return this.tellThing(p, 'car', car, true);
    if (!car.driver) car.driver = name;
    else if (!car.passenger) car.passenger = name;
    else return this.tellThing(p, 'car', car, true);
    this.broadcastThing({ t: 'car', car }, 'car', car);
  }

  /** Whether `name` can get into `car` from where they are: alive, on foot, next to it (`more` m further off at most), and not in a home they may not enter. */
  maySeat(name, p, car, more = 0) {
    const st = p.state;
    if (this.carOf(name) || this.horseOf(name) || this.bikeOf(name) || this.helis.of(name) || !p.alive || !st) return false;
    // Close to its outline: the middle of the car plus its half diagonal and the reach.
    const spec = carSpec(car);
    const near = Math.hypot(spec.length, spec.width) / 2 + CARS.reach + 0.5 + more;
    if (Math.hypot(st.x - car.x, st.z - car.z) > near || Math.abs(st.y - car.y) > 1.5) return false;
    return this.gate.mayStand(p, car.x, car.y, car.z); // a car in a home they may not enter: no way in through it
  }

  /** The driver or the passenger got out, left, died or respawned: the car stays where it is. */
  releaseCar(name) {
    const car = this.carOf(name);
    if (!car) return;
    this.carSeats.out(name, car); // beside the car, on foot, the budgets started again (server/carSeats.mjs)
    if (car.driver === name) {
      car.driver = null;
      car.s = 0;
    } else car.passenger = null;
    this.broadcastThing({ t: 'car', car }, 'car', car);
  }

  /**
   * Get on a horse nobody rides, when the player stands next to it, is alive and in no car; not one called by someone
   * else while it runs to them or waits (server/horseRide.mjs). A horse someone else rides: behind them (board).
   */
  mountHorse(name, p, horse, now) {
    const st = p.state;
    if (!this.seenBy(p, 'horse', horse)) return; // left inside a home they may not see into: not through its wall, and not a word
    if (horse.rider && horse.rider !== name) return this.horseRide.board(name, p, horse, now);
    if (horse.rider || this.carOf(name) || this.horseOf(name) || this.bikeOf(name) || this.helis.of(name) || !p.alive || !st || this.horseRide.heldFrom(horse, name, now)) return this.tellThing(p, 'horse', horse, true);
    const at = this.horseRide.where(horse, now); // left, on its walk, or on its way to its caller
    if (Math.hypot(st.x - at.x, st.z - at.z) > HORSES.reach + 1) return this.tellThing(p, 'horse', horse, true);
    Object.assign(horse, { x: at.x, z: at.z, yaw: at.yaw, speed: 0, rider: name, parked: false, call: null, pillion: null });
    this.horseHomes.delete(horse.i);
    this.broadcastThing({ t: 'horse', horse }, 'horse', horse);
  }

  /**
   * The rider got off, left, died or respawned: the horse stays where it is and grazes, and the one behind them gets off
   * too. The one behind got off (the same ways): only they do (server/horseRide.mjs off).
   */
  releaseHorse(name) {
    const horse = this.horseOf(name);
    if (!horse) return;
    if (horse.pillion === name) {
      this.horseRide.off(name, horse);
      horse.pillion = null;
      return this.broadcastThing({ t: 'horse', horse }, 'horse', horse);
    }
    if (horse.pillion) this.horseRide.off(horse.pillion, horse);
    horse.pillion = null;
    // Where it is left (a rider who left the game is no longer among the players: their last place).
    this.horseHomes.set(horse.i, this.homeOf('point', this.players.get(name)?.state ?? this.lastPos.get(name)));
    Object.assign(horse, { rider: null, parked: true, speed: 0, jump: 0 });
    this.broadcastThing({ t: 'horse', horse }, 'horse', horse);
  }

  /** The horse `name` rides, or sits on behind its rider (server/horseRide.mjs); either is on horseback. */
  horseOf(name) {
    return this.horses.find((h) => h.rider === name || h.pillion === name) ?? null;
  }

  /**
   * Get on a bike nobody rides (taking a ridden bike is refused), when the player is alive, on foot
   * (in no car, on no horse or bike, not flying or in a drop) and stands next to it: within its half
   * diagonal plus the reach, and at its height. A refusal tells the page the bike as it is.
   */
  mountBike(name, p, bike, now) {
    const st = p.state;
    if (!this.seenBy(p, 'bike', bike)) return; // left inside a home they may not see into: not through its wall, and not a word
    if (bike.rider || this.carOf(name) || this.horseOf(name) || this.bikeOf(name) || this.helis.of(name) || !p.alive || !st || st.flying || this.dropping(p, now)) return this.tellThing(p, 'bike', bike, true);
    const near = Math.hypot(BIKES.length, BIKES.width) / 2 + BIKES.reach + 0.5;
    if (Math.hypot(st.x - bike.x, st.z - bike.z) > near || Math.abs(st.y - bike.y) > 1.5) return this.tellThing(p, 'bike', bike, true);
    bike.rider = name;
    this.bikeHits.mounted(bike); // a lying one stands up
    this.broadcastThing({ t: 'bike', bike }, 'bike', bike);
  }

  /** The rider got off, left, died or respawned: the bike stays where it is, on its stand. */
  releaseBike(name) {
    const bike = this.bikeOf(name);
    if (!bike) return;
    bike.rider = null;
    this.broadcastThing({ t: 'bike', bike }, 'bike', bike); // left inside a home: only those who may see in
  }

  /** The bike a player rides, if any. */
  bikeOf(name) {
    for (const k of Object.values(this.bikes ?? {})) if (k.rider === name) return k;
    return null;
  }

  /**
   * A game in the house is being played (not once its result shows): everyone stays near the two
   * houses and nobody travels. All four games are played round them (the teams start at their house).
   */
  fenced() {
    if (this.room) return true; // a room always keeps its players at its place, between games too
    return this.modes.active && this.modes.state.phase !== 'done' && !this.modes.flag && !this.modes.teamsOn; // Steal the flag has its field instead (fence); the teams game the open map
  }

  /**
   * Steal the flag refuses a helicopter seat to the carrier (server/flags.mjs); everyone else may fly, in both fields and
   * every look (a machine near each base). Says why and tells the page the machine as it is, so it stops waiting. True
   * when refused.
   */
  flagNoHeli(name, p, id) {
    const f = this.modes.flag;
    const refused = f?.refuseSeat?.(name, 'heli', id); // Attack and defend's break (server/assault.mjs)
    if (!f?.carrying(name) && !refused) return false;
    this.send(p.ws, { t: 'system', ...(refused ?? { text: 'No helicopter with the flag: carry it home.', code: 'flagHeli' }) });
    const h = typeof id === 'string' ? this.helis.machines.get(id) : null;
    if (h) this.send(p.ws, { t: 'heli', heli: this.helis.pub(h) });
    return true;
  }

  /**
   * The edge that holds now (shared/bounds.json): round the two houses during a game in the house, or
   * round the place Zombies is played at (shared/arenas.mjs), else round the built-up area.
   */
  fence() {
    if (this.room) return this.modes.zombies?.edge ?? this.room.edge;
    if (this.modes.flag) return this.modes.flag.edge; // Steal the flag's field (shared/flagFields.mjs)
    return this.fenced() ? (this.modes.zombies?.edge ?? BOUNDS.party) : BOUNDS.map;
  }

  /**
   * A player's new state `s` (a driver's is the car's, a rider's the horse's) kept inside the edge
   * and under the flying ceiling, in place: a point outside goes to the nearest point 30 cm inside;
   * if none is found, back to `prev` (or the street when that is outside too). Against a page that
   * was changed to walk, drive or fly out of the game (position spoofing): the others, the hit and
   * pickup checks and the portals only ever see a place inside. Cheap: one look-up in a grid for a
   * point well inside, a few edges near the edge (shared/bounds.mjs).
   */
  fenceIn(s, prev, top = -Infinity) {
    const fence = this.fence();
    const back = fence.putBack(s.x, s.z, 0.3);
    const to = back ?? (prev && fence.inside(prev.x, prev.z) ? prev : SPAWNS[0]);
    s.x = to.x;
    s.z = to.z;
    s.y = Math.min(s.y, Math.max(TERRAIN.height(s.x, s.z) + BOUNDS.ceiling + 2, top)); // `top`: a drop's own ceiling (see startDrop)
  }

  /**
   * Every tick: anyone outside the edge that holds now (a game in the house began while they were
   * elsewhere) goes inside it, and their figure jumps there for the others. A car or horse they had
   * stays where it is (their page gets out too: src/main.ts). One grid look-up a player when all are inside.
   */
  fenceAll() {
    const fence = this.fence();
    for (const [name, p] of this.players) {
      const s = p.state;
      if (!s) continue;
      if (fence.inside(s.x, s.z)) continue;
      this.releaseCar(name);
      this.helis.release(name, Date.now());
      this.releaseHorse(name);
      this.releaseBike(name);
      this.fenceIn(s, null, this.dropping(p, Date.now()) ? p.drop.top : -Infinity);
      this.moved(p);
    }
  }

  /** The car a player is in (driving or riding along), if any. */
  carOf(name) {
    return Object.values(this.cars).find((c) => c.driver === name || c.passenger === name) ?? null;
  }

  /** In a car, on a bike or in a helicopter: no firing from it (out of reach of shots: carHits.mjs shielded, not on a bike). */
  inCar(name) {
    return !!this.carOf(name) || !!this.bikeOf(name) || !!this.helis.of(name);
  }

  /** On their own feet: not driving, riding along, on a horse or in a helicopter (who may kick a football). */
  onFoot(name) {
    return !this.carOf(name) && !this.horseOf(name) && !this.helis.of(name);
  }

  /** `ms`: how long they stay out (server/auth.mjs: ten minutes; the host's kick for the evening, longer). */
  async kick(target, by, ms) {
    const p = this.players.get(target);
    if (p?.guard) return; // a guard (server/flagGuards.mjs): no session, browser or address; the host page sets how many
    // Memory first, so they are out right away; with the browser, address and cookies of their connection.
    const ended = this.auth.kick(target, p ? { devices: [p.device], addresses: [p.address] } : {}, ms);
    this.auth.log('kick', null, { username: target, detail: `by ${by}${ms ? ' for the evening' : ''}` });
    if (p) {
      this.send(p.ws, { t: 'kicked' });
      cutOff(p, 4001, 'Removed by the admin');
    }
    this.broadcast({ t: 'system', text: `${target} was removed by the admin`, code: 'kicked', args: { name: target } });
    await ended;
  }

  /** Furniture from the database, at start. */
  async loadFurniture() {
    const store = this.auth.store;
    let list = await store.listFurniture();
    // The starting layout: placed the first time, and replaced by a newer version of it as long
    // as nobody has placed, moved or removed anything (the 'furniture_edited' flag, kept since the
    // planner began).
    const seeded = await store.getMeta('furniture_seeded');
    this.furnitureEdited = (await store.getMeta('furniture_edited')) === '1';
    const restore = !!defaultLayout && (await store.getMeta('furniture_restore')) !== LAYOUT_RESTORE; // no layout (no private data): the stored furniture stays
    if (defaultLayout && (restore || (!seeded && !list.length) || (seeded && seeded !== LAYOUT_VERSION && !this.furnitureEdited))) {
      // With its marks in one change: broken off halfway it left the house half furnished, and marked as done.
      list = await store.replaceFurniture(DEFAULT_FURNITURE.map((f) => ({ ...f, by: 'layout' })), { furniture_seeded: LAYOUT_VERSION, ...(restore ? { furniture_restore: LAYOUT_RESTORE, furniture_edited: '0' } : {}) });
      if (restore) this.furnitureEdited = false;
      console.log(JSON.stringify({ event: 'furniture_layout', version: LAYOUT_VERSION, replaced: seeded }));
    }
    for (const f of list) this.furniture.set(f.id, f);
    await this.loadPlaced();
  }

  /**
   * The spawned Teslas, from the database: each where it was put (as a car is back in
   * its parking spot after a restart). A row the catalogue no longer knows, or with a broken number,
   * is left out.
   */
  async loadPlaced() {
    for (const r of await this.auth.store.listCars()) {
      const spot = [r.x, r.y, r.z, r.yaw].map(Number);
      if (!Object.hasOwn(PLACED.kinds, r.kind) || !spot.every(Number.isFinite) || this.placedList().length >= PLACED.max) continue;
      const [x, y, z, yaw] = spot;
      this.cars[`p${r.id}`] = { id: `p${r.id}`, kind: r.kind, x, y, z, yaw, s: 0, driver: null, passenger: null, by: typeof r.by === 'string' ? r.by : '' };
    }
  }

  /** House rules (flying, players spawning things with /name, names, how many may play, portals, travelling from the chat, child-friendly), kept across restarts. */
  async loadRules() {
    const saved = await storedJson(this.auth.store, 'rules', {}); // damaged: the defaults; an error of the store stops the start (server/storedJson.mjs)
    // The best wave ever in the Zombies game at each place (saveZombieBest): only a whole number and a short list of names.
    for (const { id } of ARENAS) {
      const best = await storedJson(this.auth.store, bestKey(id), null);
      if (best && Number.isInteger(best.wave) && best.wave > 0) {
        this.zombieBests[id] = { wave: best.wave, names: (Array.isArray(best.names) ? best.names : []).filter((n) => typeof n === 'string').slice(0, 16), at: String(best.at ?? '').slice(0, 10) };
      }
    }
    for (const k of Object.keys(RULES)) if (ruleOk(k, saved[k])) this.rules[k] = saved[k];
    // The limit to start with went from 4 to 16 players (1 Nov 2026: 16 cost about 2% of a core). The
    // saved rules carry every rule, so a 4 saved before then is most likely the old default: raised
    // once. A limit the admin sets from now on stays.
    if ((await this.auth.store.getMeta('rules_limit16')) !== '1') {
      if (this.rules.maxPlayers === 4) this.rules.maxPlayers = DEFAULT_PLAYERS;
      await this.auth.store.setMeta('rules', JSON.stringify(this.rules));
      await this.auth.store.setMeta('rules_limit16', '1');
    }
    // 32 was the number on a fresh server until 12 Dec 2026: a 32 saved before then is most likely that default, not the
    // admin's choice. Once, it becomes no number (server/capacity.mjs). A number the admin sets from now on stays.
    if ((await this.auth.store.getMeta('rules_auto')) !== '1') {
      if (this.rules.maxPlayers === 32) this.rules.maxPlayers = DEFAULT_PLAYERS;
      await this.auth.store.setMeta('rules', JSON.stringify(this.rules));
      await this.auth.store.setMeta('rules_auto', '1');
    }
    // 16, the number from 1 Nov 2026 (the step above), stayed saved too and still showed "1 of 16 online": the same,
    // once. A number the admin sets from now on stays.
    if ((await this.auth.store.getMeta('rules_auto16')) !== '1') {
      if (this.rules.maxPlayers === 16) this.rules.maxPlayers = DEFAULT_PLAYERS;
      await this.auth.store.setMeta('rules', JSON.stringify(this.rules));
      await this.auth.store.setMeta('rules_auto16', '1');
    }
  }

  /**
   * The admin changed rules in the settings: everyone is told at once, as they hold from that moment, then they are stored
   * (saveRules). Before, the pages heard of it only once the store had answered, and never when it failed, while the server
   * already played by them.
   */
  async setRules(m, by) {
    const changed = Object.keys(RULES).filter((k) => ruleOk(k, m[k]) && m[k] !== this.rules[k]);
    if (!changed.length) {
      // Nothing to store. Under a game's look the admin's box shows the look, not the house rule, so a click there can
      // ask for what is already stored: send the rules as played back, and the box springs back instead of lying.
      const p = this.players.get(by);
      if (p && (this.modes.look || this.modes.hardcore)) this.send(p.ws, { t: 'rules', rules: this.shownRules() });
      return;
    }
    for (const k of changed) this.rules[k] = m[k];
    const label = { flying: 'flying', spawn: 'spawning things with /name', names: 'names above players', portals: 'the portals', travel: 'travelling from the chat', paintball: 'child-friendly for everyone', parachute: 'arriving by parachute', heli: 'the helicopter' };
    const text = changed.map((k) => (k === 'maxPlayers' ? (this.rules[k] ? `the limit to ${this.rules[k]} players` : 'the player limit off') : `${label[k]} ${this.rules[k] ? 'on' : 'off'}`)).join(', ');
    this.auth.log('rules', null, { username: by, detail: text });
    this.broadcast({ t: 'rules', rules: this.shownRules() });
    // With the rules that changed and their new values (checked by ruleOk), for the page to word in its language.
    const args = { name: by, ...Object.fromEntries(changed.map((k) => [k, this.rules[k]])) };
    this.broadcast({ t: 'system', text: `${by} turned ${text}`, code: 'rules', args });
    // "For everyone" means the rooms too (server/rooms.mjs): each takes the new rules, keeping its own limit.
    if (!this.room) this.hub?.rulesChanged(this.rules, { t: 'system', text: `${by} turned ${text}`, code: 'rules', args });
    await this.saveRules(by);
  }

  /**
   * The rules to the store, one write after the other and each the rules as they are by then: two changes shortly after each
   * other can't pass one another on the way and leave the older one stored. A write that fails is logged, and whoever
   * changed them is told: they hold now, and are the old ones again after a restart.
   */
  saveRules(by) {
    return (this.rulesSaved = (this.rulesSaved ?? Promise.resolve()).then(async () => {
      try {
        await this.auth.store.setMeta('rules', JSON.stringify(this.rules));
      } catch (e) {
        console.error(JSON.stringify({ event: 'rules_not_saved', username: by, error: String(e?.message ?? e).slice(0, 200) }));
        const p = this.players.get(by) ?? this.hub?.gameOf(by)?.players.get(by); // in the game: also in a room
        if (p) this.send(p.ws, { t: 'system', text: 'The new rules hold now, but saving them failed: after a restart the old ones are back. Change one again to try once more.', code: 'rulesNotSaved' });
      }
    }));
  }

  /**
   * The rules as the pages play by them: the house rules, with child-friendly for everyone set by the look of the
   * host's game being played (server/modes.mjs LOOKS). Only what is sent changes: the stored rules stay as they are.
   */
  shownRules() {
    const look = this.modes.look ?? this.room?.look ?? null; // a duel room's look holds to its end, out or in its result (server/duel.mjs)
    const names = this.modes.hardcore ? { names: false } : null; // hardcore rules (server/part2.mjs): no names above heads
    return look || names ? { ...this.rules, ...(look ? { paintball: look === 'paint' } : {}), ...names } : this.rules;
  }

  /** A game with a look began or ended (modes.send): every page takes the rules it now plays by. Nothing stored. */
  lookChanged() {
    this.broadcast({ t: 'rules', rules: this.shownRules() });
  }

  /**
   * The admin picked the weather and time of day for everyone (shared/moods.mjs): a mood, or 'auto'. Only the admin
   * comes here (handle); only a name from the fixed list is taken, at most one change a second per admin, and the
   * same choice again changes nothing and tells nobody. Kept in memory: a restarted server starts on 'auto' again,
   * with a new cycle. The cycle itself goes on whatever is chosen, so 'auto' again picks it up where it is.
   */
  setMood(by, player, mood, now) {
    if (!isChoice(mood) || now < (player.nextMood || 0)) return;
    player.nextMood = now + 1000;
    if (mood === this.mood) return;
    this.mood = mood;
    if (mood !== 'auto') this.moodCycle = withSpeed(this.moodCycle, now, 1); // a fixed mood: the cycle back to its own pace
    this.broadcast({ t: 'mood', mood, by, op: 'set', ...this.moodView(now) }); // nothing logged or stored
  }

  /**
   * The admin's "Next weather" (Yoshi: "Fast forward should also be possible for the admin in production"): on Auto,
   * the mood shown ends now and the usual blend into the next begins. Only the admin (handle), only on Auto, not while
   * a change is under way, at most one every five seconds per admin.
   */
  skipMood(by, player, now) {
    if (this.mood !== 'auto' || now < (player.nextMoodSkip || 0)) return;
    player.nextMoodSkip = now + 5000;
    const next = skipCycle(this.moodCycle, this.moodRun, now);
    if (!next) return;
    this.moodCycle = next;
    this.broadcast({ t: 'mood', mood: this.mood, by, op: 'skip', ...this.moodView(now) });
  }

  /** The admin's pace for the cycle on Auto: only one of SPEEDS, at most one change a second per admin. */
  moodSpeed(by, player, speed, now) {
    if (this.mood !== 'auto' || !SPEEDS.includes(speed) || now < (player.nextMood || 0)) return;
    player.nextMood = now + 1000;
    if (speed === this.moodCycle.speed) return;
    this.moodCycle = withSpeed(this.moodCycle, now, speed);
    this.broadcast({ t: 'mood', mood: this.mood, by, op: 'speed', ...this.moodView(now) });
  }

  /**
   * Winter began or ended (December to February by the server's Belgian date): a new cycle, with snow on Auto or
   * without, starting in the mood shown so nothing jumps; while a change is under way or the ground is wet or white
   * it waits for the next minute. Told to everyone as the server's own change (no name).
   */
  moodSeason(now) {
    const next = seasonCycle(this.moodCycle, this.moodRun, now, winterAt(now), randomInt(0, 2 ** 32), marketAt(now));
    if (!next) return;
    this.moodCycle = next;
    this.moodRun = runOf(next);
    this.broadcast({ t: 'mood', mood: this.mood, op: 'season', ...this.moodView(now) });
  }

  /** The last admin left: the cycle back to its own pace (a fast cycle nobody can slow down again would stay). */
  moodAdminLeft(now) {
    if (this.moodCycle.speed === 1 || [...this.players.values()].some((p) => p.role === 'admin')) return;
    this.moodCycle = withSpeed(this.moodCycle, now, 1);
    this.broadcast({ t: 'mood', mood: this.mood, op: 'speed', ...this.moodView(now) });
  }

  /**
   * The weather's cycle for the pages: its timing (seed, its own clock and pace), the server's time, and where it is
   * now (the mood, the next, how far the blend is). The pages work it out from the first two, on the server's clock;
   * `cycleNow` says the same for whoever reads the messages.
   */
  moodView(now) {
    return { cycle: this.moodCycle, time: now, cycleNow: this.moodRun.at(cycleTime(this.moodCycle, now)) };
  }

  /** Remember whether the furniture differs from the starting layout (see loadFurniture). */
  async markFurniture(edited) {
    if (this.furnitureEdited === edited) return;
    this.furnitureEdited = edited;
    await this.auth.store.setMeta('furniture_edited', edited ? '1' : '0');
  }

  /** Furniture: spawn a piece ('put', with /name), take one away ('del'), or (admin) remove all ('clear') or put the starting layout back ('reset'). */
  async furnish(name, player, m) {
    const store = this.auth.store;
    // A refusal is said to the one who tried (it used to happen in silence: "nothing happens").
    const refuse = (code, text, args) => this.send(player.ws, { t: 'system', text, code, ...(args ? { args } : {}) });
    const admin = player.role === 'admin';
    if (m.op === 'clear' || m.op === 'reset') {
      if (player.role !== 'admin') return;
      const reset = m.op === 'reset';
      const list = await store.replaceFurniture(reset ? DEFAULT_FURNITURE.map((f) => ({ ...f, by: 'layout' })) : [], { furniture_edited: reset ? '0' : '1', ...(reset ? { furniture_seeded: LAYOUT_VERSION } : {}) });
      this.furnitureEdited = !reset;
      this.furniture.clear();
      this.owners.clear(); // the characters and Teslas go below too: nothing spawned is left
      for (const f of list) this.furniture.set(f.id, f);
      for (const [who, p] of this.players) { // each page gets the pieces it may see (those inside a home need its right)
        if (p.ws.readyState === p.ws.OPEN) p.ws.send(JSON.stringify({ t: 'furn', op: 'all', list: this.furnitureFor(p), by: name, reset: m.op === 'reset' }));
      }
      // The characters spawned go too: back to the starting clowns and strongmen.
      this.clowns = this.startingClowns();
      this.sendClowns(Date.now());
      await this.clearPlaced(); // and the Teslas (the four of the game stay)
    } else if (m.op === 'del' && this.furniture.has(m.id)) {
      // Taken away (/remove): the admin's any piece, everyone else's only what they spawned themselves.
      if (!admin && this.owners.get(`f${m.id}`) !== player.key) return refuse('spawnNotYours', 'You can only take away what you spawned yourself.');
      const home = pieceHome(this.furniture.get(m.id));
      await store.deleteFurniture(m.id);
      this.furniture.delete(m.id);
      this.owners.delete(`f${m.id}`);
      await this.markFurniture(true);
      this.broadcastHome({ t: 'furn', op: 'del', id: m.id }, home);
    } else if (m.op === 'put' && m.id === undefined && FURNITURE_IDS.has(m.item)) {
      // Spawned with /name (the planner, and moving pieces with it, is gone): the admin always, the others
      // when the admin allows it (off at first); in front of where the server has them, inside the game's edge.
      if (!admin && !this.rules.spawn) return refuse('spawnOff', 'The admin has turned spawning off.');
      const at = this.spawnSpot(player, m);
      const home = pieceHome(at); // on a wall of a home, or in its doorway: as in it
      if (!at || (home && !this.gate.may(player, home))) return refuse('spawnFar', 'That is too far from you.');
      // The pieces still on their way into the database count too: a burst of puts sent before the first was written
      // would otherwise all pass the limits.
      const mine = this.furnishingBy.get(player.key) ?? 0;
      if (this.furniture.size + this.furnishing >= FURNITURE.max) return refuse('furnFull', `There is no room for more furniture (${FURNITURE.max} pieces). The admin can remove some.`, { n: FURNITURE.max });
      if (!admin && this.ownedBy(player, 'f') + mine >= SPAWN_EACH) return refuse('spawnMany', `You have ${SPAWN_EACH} things out already. Take some away with /remove.`, { n: SPAWN_EACH });
      const f = { item: m.item, ...at, yaw: num(m.yaw, -7, 7), by: name };
      this.furnishing++;
      this.furnishingBy.set(player.key, mine + 1);
      try {
        f.id = await store.addFurniture(f);
      } finally {
        this.furnishing--;
        const left = (this.furnishingBy.get(player.key) ?? 1) - 1;
        if (left > 0) this.furnishingBy.set(player.key, left);
        else this.furnishingBy.delete(player.key);
      }
      this.furniture.set(f.id, f);
      this.owners.set(`f${f.id}`, player.key);
      await this.markFurniture(true);
      this.broadcastHome({ t: 'furn', op: 'put', f }, pieceHome(f));
    }
  }

  /** Everyone who may see home `home`'s inside gets `msg` (all pages when `home` is null), except `except`. */
  broadcastHome(msg, home, except) {
    if (!home) return this.broadcast(msg, except);
    const data = JSON.stringify(msg);
    for (const [name, p] of this.players) if (name !== except && p.ws.readyState === p.ws.OPEN && this.gate.may(p, home)) p.ws.send(data);
    // Not to the watch views: they have no home's right (homeGate.may).
  }

  /** The players and the watch views (named ''), for what each gets as it may see it: a watch view has no home's right. */
  audience() {
    return this.watchers.size ? [...this.players, ...[...this.watchers].map((w) => ['', w])] : this.players;
  }

  /** `msg` about where `p` is (a shot, a throw, a rally): to those who may see them there (homeGate.hides), except `except`. */
  broadcastFrom(msg, p, except) {
    this.broadcastHome(msg, this.gate.insideOf(p), except);
  }

  /**
   * The home a thing of any kind stands in now (shared/homes.mjs, its bands), or null: the one place every tick entry
   * and every message with a place asks (homeGate.hides). Kinds: 'player'; 'horse' (its rider's, or where it was left);
   * 'zombie' (a tick entry, shared/wire.mjs zombieEntry); 'piece' of furniture; 'clown' (a figure's spot, its y over the relief); 'car', 'bike', 'heli', 'brute' and 'point'
   * (anything with x, y, z).
   */
  homeOf(kind, t) {
    if (!t) return null;
    if (kind === 'player') return this.gate.insideOf(t);
    if (kind === 'horse') return t.rider ? this.gate.insideOf(this.players.get(t.rider)) : (this.horseHomes.get(t.i) ?? null);
    if (kind === 'zombie') return homeAt(t[1], t[2], t[6]); // [id, x, z, yaw, state, hp, y]
    if (kind === 'piece') return pieceHome(t);
    if (kind === 'clown') return homeAt(t.x, t.z, t.y + TERRAIN.height(t.x, t.z)); // a figure's spot: its y is over the relief
    return homeAt(t.x, t.z, t.y);
  }

  /**
   * An event with a place and a doer (a figure hit, a pickup): not to a page that may not see `at` (homeOf 'point'; null:
   * a place that is never inside a home); a page that may not see the doer `by` (homeGate.hides: inside a home) gets it
   * without their name (`by` empty: no line in its kill feed), so a shot out of a window gives nobody away. `from`: the
   * home the doer stood in when they acted (a grenade thrown from inside, gone off after they stepped out), hidden alike.
   * A page from before the out-of-sight notices (`sight`, the minutes of a deploy) would show an empty name: it is not
   * sent such an event at all.
   */
  broadcastEvent(msg, at, by, except, from = null) {
    const home = this.homeOf('point', at);
    const doer = by ? this.players.get(by) : null;
    if (!home && !from && !this.gate.insideOf(doer)) return this.broadcast(msg, except); // the usual case: nothing to hide
    const full = JSON.stringify(msg);
    let blind = null;
    for (const [name, p] of this.audience()) {
      if (name === except || p.ws.readyState !== p.ws.OPEN || (home && !this.gate.may(p, home))) continue;
      const hidden = (doer && this.gate.hides(doer, p)) || (from && !this.gate.may(p, from));
      if (hidden && !p.sight) continue;
      p.ws.send(hidden ? (blind ??= JSON.stringify({ ...msg, by: '' })) : full);
    }
  }

  /** The game's view (modes.mjs) as `viewer` may see it: in Zombies no item, mine, row of stakes, turret or music box inside a home they may not see into. */
  modeFor(viewer, now = Date.now()) {
    const mode = this.modes.view(now);
    return mode.zombies ? { ...mode, zombies: this.lootFor(mode.zombies, viewer) } : mode;
  }

  /** A Zombies view's loot (shared/loot.mjs view: [id, kind, x, y, z], the others [id, x, y, z, ...]) as `viewer` may see it. */
  lootFor(z, viewer) {
    const keep = (list, i) => list?.filter((e) => !this.gate.hidesAt(e[i], e[i + 2], e[i + 1], viewer));
    return { ...z, items: keep(z.items, 2), mines: keep(z.mines, 1), stakes: keep(z.stakes, 1), turrets: keep(z.turrets, 1), lulls: keep(z.lulls, 1) };
  }

  /** Whether anything of a Zombies view's loot lies inside a home (then each page gets its own view: lootFor). */
  lootInside(z) {
    const inside = (list, i) => (list ?? []).some((e) => homeAt(e[i], e[i + 2], e[i + 1]));
    return inside(z.items, 2) || ['mines', 'stakes', 'turrets', 'lulls'].some((k) => inside(z[k], 1));
  }

  /** May `viewer` see thing `t` of `kind` where it is (homeOf)? */
  seenBy(viewer, kind, t) {
    const home = this.homeOf(kind, t);
    return !home || this.gate.may(viewer, home);
  }

  /** `msg` about thing `t` of `kind` (homeOf): to those who may see it there, except `except`. */
  broadcastThing(msg, kind, t, except) {
    this.broadcastHome(msg, this.homeOf(kind, t), except);
  }

  /**
   * Tell player `p` a thing as it is (a refused mount): only when they may see it there, else nothing at all. `no`: it
   * answers their own ask with a no (`no: 1`), so the page stops waiting at once (src/carSeat.ts) instead of taking it for
   * news of someone else and waiting out its 1.5 s. It goes to the asker alone and tells nothing about the thing.
   */
  tellThing(p, kind, t, no = false) {
    if (this.seenBy(p, kind, t)) this.send(p.ws, no ? { t: kind, [kind]: t, no: 1 } : { t: kind, [kind]: t });
  }

  /** The door states a player may be told: no inside door of a home they have no right to. */
  doorsFor(player) {
    return Object.fromEntries(Object.entries(this.doors).filter(([id]) => this.gate.door(player, id)));
  }

  doorDirFor(player) {
    return Object.fromEntries(Object.entries(this.doorDir).filter(([id]) => this.gate.door(player, id)));
  }

  /** Whether door `id` stands open now: as a player or a zombie left it, else as it stood at the start. */
  doorNow(id) {
    return this.doors[id] ?? DOOR_START[id] ?? false;
  }

  /** The hall's outer doors fall shut as a game begins that it is shut in (shared/lanHall.mjs hallShutIn), and again behind whoever still came out. */
  hallTick(now) {
    if (!hallShutIn(this.modes.state.kind) || now < (this.hallUntil ?? 0)) return;
    for (const id of HALL.outer) {
      if (!this.doorNow(id)) continue;
      this.doors[id] = false;
      this.broadcastHome({ t: 'door', id, open: false, dir: this.doorDir[id] ?? 1, by: '' }, null);
    }
  }

  /** The broken panes a player may be told: none of a home they have no right to. */
  brokenFor(player) {
    return [...this.broken].filter((i) => this.gate.glass(player, i));
  }

  /** The cracked panes this player may know of (as the broken ones): [pane, x, y, z] each. */
  crackedFor(player) {
    return [...this.cracked].filter(([i]) => this.gate.glass(player, i)).map(([i, at]) => [i, at.x, at.y, at.z]);
  }

  /** The furniture a player may be told: not the pieces inside a home they have no right to. */
  furnitureFor(player) {
    return [...this.furniture.values()].filter((f) => { const home = pieceHome(f); return !home || this.gate.may(player, home); });
  }

  /**
   * A player has just got the right to home `id` (server/homes.mjs): they are told the state of its inside (doors, panes, furniture)
   * that welcome and the broadcasts held back. Their page also fetches the inside itself (GET /api/home/:id/inside).
   */
  homeGranted(key, id) {
    for (const p of this.players.values()) {
      if (p.key !== key || p.ws.readyState !== p.ws.OPEN) continue;
      const doors = Object.fromEntries(Object.entries(this.doors).filter(([d]) => homeOfDoor(d) === id));
      const doorDir = Object.fromEntries(Object.entries(this.doorDir).filter(([d]) => homeOfDoor(d) === id));
      const broken = [...this.broken].filter((i) => PANE_HOME(i) === id);
      const furniture = [...this.furniture.values()].filter((f) => pieceHome(f) === id);
      this.send(p.ws, { t: 'inside', id, doors, doorDir, broken, furniture, account: !!this.homes?.byAccount?.(key, id) }); // account: lasting access (the page's note)
    }
  }

  /** How many things of a kind (`prefix`: 'f' furniture, 't' Teslas, 'c' characters) player `p`'s session has spawned and still has out. */
  ownedBy(p, prefix) {
    let n = 0;
    for (const [k, owner] of this.owners) if (owner === p.key && k[0] === prefix) n++;
    return n;
  }

  /**
   * Where something spawned with /name may stand (furniture, a character): numbers, within SPAWN_REACH
   * of where the server has the player and 3 m above or below them, inside the edge that holds now.
   * { x, y, z }, or null. Against a changed page placing things across the map or out of the game.
   */
  spawnSpot(player, m) {
    const s = player.state;
    if (!s || ![m.x, m.y, m.z].every((v) => typeof v === 'number' && Number.isFinite(v))) return null;
    if (Math.hypot(m.x - s.x, m.z - s.z) > SPAWN_REACH || Math.abs(m.y - s.y) > 3 || !this.fence().inside(m.x, m.z)) return null;
    const home = homeAt(m.x, m.z, m.y);
    if (home && !this.gate.may(player, home)) return null; // not into a home whose code this session has not typed
    return { x: +m.x.toFixed(3), y: +m.y.toFixed(3), z: +m.z.toFixed(3) };
  }

  /** The spawned Teslas (not the four of the game). */
  placedList() {
    return Object.values(this.cars).filter((c) => c.kind);
  }

  /** Everyone's list of placed Teslas, after one was placed, moved or taken away. */
  sendPlaced() {
    const list = this.placedList();
    if (!list.some((c) => this.homeOf('car', c))) return this.broadcast({ t: 'teslas', list });
    for (const [, p] of this.audience()) if (p.ws.readyState === p.ws.OPEN) p.ws.send(JSON.stringify({ t: 'teslas', list: list.filter((c) => this.seenBy(p, 'car', c)) }));
  }

  /**
   * The spawned Teslas (shared/car.json: placed): one spawned ('put'), one moved ('put' with its id,
   * the admin's) or one taken away ('del'): the admin any, the others their own when the admin allows
   * spawning, and never one someone is in. The page checks the spot as it shows it, and the server
   * checks it again (parkingProblem): a changed page or a hand-written message gets no further than
   * the page would. Its own clock (TESLA_MS) on top of the flood guard: each one is a database write.
   * A refusal says why.
   */
  async placeCar(name, player, m, now) {
    if (now < (player.nextTesla || 0)) return;
    player.nextTesla = now + TESLA_MS;
    const no = ([code, text]) => this.send(player.ws, { t: 'system', text, code, args: { max: PLACED.max, n: SPAWN_CARS } });
    // Spawned with /tesla: the admin always (and only the admin moves one), the others when the admin
    // allows spawning, near where the server has them, SPAWN_CARS each; each takes away only their own.
    const admin = player.role === 'admin';
    const store = this.auth.store;
    const placed = typeof m.id === 'string' && Object.hasOwn(this.cars, m.id) && this.cars[m.id].kind ? this.cars[m.id] : null;
    if (placed?.flag || placed?.street) return; // Steal the flag's (server/flags.mjs) and the village's own (server/streetCars.mjs): never moved or taken away, never stored
    if (m.op === 'del') {
      if (!placed) return;
      if (!admin && this.owners.get(`t${placed.id}`) !== player.key) return no(['spawnNotYours', 'You can only take away what you spawned yourself.']);
      if (placed.driver || placed.passenger) return no(['teslaBusy', 'Someone is in that car.']);
      delete this.cars[placed.id];
      delete this.carAt[placed.id];
      this.owners.delete(`t${placed.id}`);
      this.sendPlaced();
      await store.deleteCar(Number(placed.id.slice(1)));
      return;
    }
    if (m.op !== 'put' || typeof m.kind !== 'string' || !Object.hasOwn(PLACED.kinds, m.kind)) return;
    if (!admin && !this.rules.spawn) return no(['spawnOff', 'The admin has turned spawning off.']);
    if (!admin && m.id !== undefined) return; // moving one: the admin's
    if (m.id !== undefined && (!placed || placed.kind !== m.kind)) return; // a move: a placed car, of the kind it is
    if (![m.x, m.y, m.z, m.yaw].every((v) => typeof v === 'number' && Number.isFinite(v))) return;
    if (!admin && (!player.state || Math.hypot(m.x - player.state.x, m.z - player.state.z) > SPAWN_REACH + 3 || Math.abs(m.y - player.state.y) > 3)) return no(['spawnFar', 'That is too far from you.']);
    if (!admin && !placed && this.ownedBy(player, 't') >= SPAWN_CARS) return no(['spawnCars', `You have ${SPAWN_CARS} Teslas out already. Take one away with /remove.`]);
    if (placed && (placed.driver || placed.passenger)) return no(['teslaBusy', 'Someone is in that car.']);
    const r = (v, k) => Math.round(v * k) / k;
    const spot = { x: r(m.x, 100), y: r(m.y, 100), z: r(m.z, 100), yaw: r(Math.atan2(Math.sin(m.yaw), Math.cos(m.yaw)), 1000) };
    const why = this.parkingProblem(m.kind, spot, placed?.id);
    if (why) return no(why);
    if (placed) {
      Object.assign(placed, spot, { s: 0 });
      this.carAt[placed.id] = mono();
      this.sendPlaced();
      await store.updateCar(Number(placed.id.slice(1)), { ...spot, by: name });
      return;
    }
    if (this.placedList().filter((c) => !c.flag && !c.street).length + this.placing >= PLACED.max) return no(['teslaFull', `${PLACED.max} Teslas is the most.`]);
    this.placing++;
    let row;
    try {
      row = await store.addCar({ kind: m.kind, ...spot, by: name });
    } finally {
      this.placing--;
    }
    const id = `p${row}`;
    this.cars[id] = { id, kind: m.kind, ...spot, s: 0, driver: null, passenger: null, by: name };
    this.owners.set(`t${id}`, player.key);
    this.carAt[id] = mono();
    this.sendPlaced();
  }

  /**
   * Why a placed car of `kind` can't stand at `spot` (a refusal's code and English text), or null when
   * it can: inside the edge of the game (shared/bounds.mjs) and the server's area; off the portals'
   * pads and the spots where people and cars come out of them (shared/portals.mjs); on the ground (not
   * on a roof, upstairs or in the air); outdoors (not over a floor of the house or the bungalow); clear
   * of every wall, hedge, fence and house (shared/parking.mjs, the page's own test); not on a car
   * parked in the village's streets, another car of the game (`self`: the one being moved) or a player
   * standing there. The page also keeps clear of the gardens' small things, bales and furniture.
   */
  parkingProblem(kind, { x, y, z, yaw }, self) {
    const spec = CARS.cars[PLACED.kinds[kind].base];
    const halfL = spec.length / 2;
    const halfW = spec.width / 2;
    const room = ['teslaRoom', "There's no room for the car there."];
    if (x < AREA.x0 || x > AREA.x1 || z < AREA.z0 || z > AREA.z1 || !BOUNDS.map.boxInside(x, z, yaw, halfL, halfW)) {
      return ['teslaEdge', "That's past the edge of the game."];
    }
    if (!clearOfPortals({ x, z, yaw, halfL, halfW }, PORTALS, REACH)) return ['teslaPortal', 'The portals stay free.'];
    const ground = HOUSE.ground + TERRAIN.height(x, z);
    if (y < ground - 1.5 || y > ground + 0.5) return room; // the page puts it on paving or a kerb at most 0.3 m up
    if (boxPoints(x, z, yaw, halfL, halfW, 0.5).some(([px, pz]) => INDOORS(px, pz) || homeAt(px, pz, y + 0.5))) return ['teslaInside', 'Cars stay outdoors.'];
    if (!SOLIDS.boxFree(x, z, yaw, halfL, halfW, y + 0.3, y + spec.height)) return room; // 0.3: kerbs and paving don't count, as for driving
    const box = { x, z, yaw, halfL, halfW };
    if (this.parkedNow().some((p) => boxesOverlap(box, p))) return room;
    for (const c of Object.values(this.cars)) {
      const s = carSpec(c);
      if (c.id !== self && boxesOverlap(box, { x: c.x, z: c.z, yaw: c.yaw, halfL: s.length / 2, halfW: s.width / 2 }, 0.1)) return room;
    }
    for (const [n, p] of this.players) {
      const st = p.state;
      if (st && !this.inCar(n) && Math.abs(st.y - y) < 2 && boxesOverlap(box, { x: st.x, z: st.z, yaw: 0, halfL: 0.35, halfW: 0.35 })) return room;
    }
    return null;
  }

  /**
   * The furniture's clear or reset: every placed Tesla goes. Whoever is in one gets out first (their
   * page puts them by the door, as when the server takes a car back), then the cars go, for everyone.
   */
  async clearPlaced() {
    const list = this.placedList();
    if (!list.length) return;
    for (const c of list) {
      if (c.driver) this.releaseCar(c.driver);
      if (c.passenger) this.releaseCar(c.passenger);
      delete this.cars[c.id];
      delete this.carAt[c.id];
      this.owners.delete(`t${c.id}`);
    }
    this.sendPlaced();
    await this.auth.store.clearCars();
  }

  /**
   * A shooter's browser says one shot of weapon `w` hit `targetName` with
   * `body` and `head` bullets (the shotgun fires 8 pellets). Apply it if it
   * is plausible: a weapon they carry, its fire rate, its pellet count, range.
   * `claim`: a page's word ({ at: when it came, held: judged again after the shooter's next state }), also weighed
   * against the walls, their aim and the gun's reach (server/hitCheck.mjs); null for the server's own shooters (the
   * guards, the officers), who aim by the server's sight already.
   */
  hit(name, shooter, targetName, w, body, head, now, claim = null) {
    const spec = WEAPONS[w];
    const target = this.players.get(targetName);
    if (spec.rocket || spec.lob) return; // rockets and the launcher's grenades hurt through their blast (see rocket, boom)
    if (!target || target === shooter || this.roundOver || !shooter.weapons.has(w) || shooter.state?.w !== w) return;
    if (this.modes.spares(name, targetName)) return; // the same team
    if (!this.gate.mayHurt(shooter, target)) return; // one of them inside a home the other may not see into
    if (shielded(this, targetName) || this.inCar(name)) return; // in a car or helicopter out of reach (its car takes it, server/carHits.mjs); no shooting from a seat or saddle
    if (body + head < 1 || body + head > spec.pellets) return;
    if (!shooter.alive || !target.alive || !shooter.state?.armed || !target.state?.armed) return;
    if (now < target.protectedUntil) return;
    // One clock for all weapons, on players and vehicles (server/hitCheck.mjs fireClock): a held claim's shot is on it already.
    if (!claim?.held && !fireClock(shooter, 'nextHit', spec, w, body + head, now, false)) return void (claim && metrics.hit('player', 'rate'));
    const a = shooter.state;
    const b = target.state;
    if (!claim && Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) > MAX_HIT_RANGE) return; // a page's claim: its reach and the lag in hitCheck
    if (this.fightCalm(shooter) || this.fightCalm(target)) return; // nobody shoots on the school grounds, in or out (but in a team match)
    if (claim) {
      const v = this.hitCheck.player(shooter, target, w, spec, head > 0, claim.at, now, !claim.held);
      if (v === WAIT) { // judged again at the shooter's next state (hitsHeld), the shot on the clock now
        if (this.hitCheck.hold(shooter, { target: targetName, w, body, head, at: claim.at })) fireClock(shooter, 'nextHit', spec, w, body + head, now);
        return;
      }
      if (!v.ok) return void metrics.hit('player', v.why);
      const onBody = head > 0 && !v.head; // the head not in sight or not aimed at: the pellets on the body
      if (onBody) [body, head] = [body + head, 0];
      metrics.hit('player', onBody ? 'body' : 'ok');
    }
    if (!claim?.held) fireClock(shooter, 'nextHit', spec, w, body + head, now);
    shooter.protectedUntil = 0; // shooting ends your own spawn protection
    this.damage(name, shooter, targetName, target, body * spec.body + head * spec.head, head > 0, w, now);
  }

  /**
   * `name`'s (`p`) claimed hits held for their next state (Game.hit, server/hitCheck.mjs WAIT), judged once more now: all
   * of them after a state (`all`), else those that waited HOLD_MS (a page gone quiet). Refused if still unproven.
   */
  hitsHeld(name, p, now, all) {
    for (const c of this.hitCheck.due(p, now, all)) {
      if (!Object.hasOwn(WEAPONS, c.w)) continue;
      this.hit(name, p, c.target, c.w, c.body, c.head, now, { at: c.at, held: true });
    }
  }

  /**
   * Whether message `m` of `name` (`p`) is no laser rifle's, or one its gun could have fired at its pace, heat, vent and
   * cell (server/laserGate.mjs): a 'shot' and the hits (on a player, a zombie, the Brook Spirit, a vehicle, a strongman)
   * of whoever carries it. A page claiming it without carrying it is refused by each message's own checks.
   */
  laserPace(name, p, m, now) {
    const w = m.t === 'clownhit' ? p.state?.w : m.w; // a strongman's hit counts for the gun the server has them hold
    if (w !== 'laser' || !p.weapons?.has('laser')) return true;
    const big = this.modes.zombies?.loot.kits.get(name)?.ammo.includes('laser'); // the Zombies game's bigger ammo pack
    return laserPull(p, m.t === 'shot' ? 'shot' : 'hit', now, WEAPONS.laser, Math.round(WEAPONS.laser.mag * (big ? LOOT.bigMag : 1)));
  }

  /** The Zombies game is over: everyone has every gun again (they came down to the pistol as it began), and is told. */
  gunsBack() {
    for (const p of this.players.values()) {
      p.weapons = loadout(p);
      this.send(p.ws, { t: 'weapons', list: [...p.weapons] });
    }
  }

  /**
   * The Zombies game begins: everyone down to the pistol, whatever they carried (the rest is found on the map), and told so,
   * as gunsBack tells them. A page takes its guns away itself as it sees the game begin, but not in a room that starts again
   * with the game still on (server/duel.mjs again): it went on showing and firing guns whose hits count for nothing here.
   * A later wave's rifle is given after it (server/zombies.mjs equip), so this never takes that one away again.
   */
  pistolsOnly() {
    for (const p of this.players.values()) {
      p.weapons = loadout(p, true);
      if (p.state) p.state.w = 'pistol';
      this.send(p.ws, { t: 'weapons', list: [...p.weapons] });
    }
  }

  /**
   * Bazooka: the rocket flies from the shooter to where they aimed (`tx, ty, tz`) and the server
   * sets off the blast when it arrives, hurting everyone near it by distance (walls do not
   * shield, the shooter is spared). Everyone sees the rocket and the explosion.
   */
  rocket(name, shooter, m, now) {
    const spec = WEAPONS.bazooka;
    if (!shooter.weapons.has('bazooka') || shooter.state?.w !== 'bazooka' || !shooter.alive || this.roundOver) return;
    if (this.inCar(name)) return; // no firing from the car (as in hit)
    if (this.fightCalm(shooter)) return;
    if (now < (shooter.nextRocket || 0)) return;
    if (this.modes.flag && !this.modes.flag.arms.fire(name, shooter, now)) return; // Steal the flag: only the rack's launcher, its rockets (server/flagBazooka.mjs)
    shooter.nextRocket = now + spec.reload * 800; // one rocket per load, with room for network jitter
    shooter.protectedUntil = 0;
    const s = shooter.state;
    const from = { x: s.x, y: s.y + 1.5, z: s.z };
    // The target within the area, as positions are (it was ±400 m, which turned rockets fired in the village or on
    // Molenhoek's far stretch back towards the house).
    let to = { x: num(m.tx, AREA.x0, AREA.x1), y: num(m.ty, -20, 200), z: num(m.tz, AREA.z0, AREA.z1) };
    let dist = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z);
    if (dist > spec.rocket.range) {
      const k = spec.rocket.range / dist;
      to = { x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k, z: from.z + (to.z - from.z) * k };
      dist = spec.rocket.range;
    }
    this.broadcastFrom({ t: 'rocket', name, x: from.x, y: from.y, z: from.z, tx: to.x, ty: to.y, tz: to.z }, shooter, name);
    const act = this.sight(shooter); // who could see whom when it was fired (mayBlast)
    // It lands in the game it was fired in: a game or round that began while it flew (epoch), or shooting off by then (a
    // party game, the host's freeze), and it goes off in nothing. Before, a rocket fired just before a start hurt
    // players in the new game.
    const epoch = this.epoch;
    setTimeout(guard('rocket', () => {
      if (this.epoch !== epoch || this.modes.noShooting || this.lan?.holds(shooter)) return;
      this.blast(name, to, 'bazooka', new Set(), act);
    }), (dist / spec.rocket.speed) * 1000);
  }

  /**
   * Grenades: everyone carries GRENADE.carry; a thrown one is back after GRENADE.back seconds.
   * The thrower's browser works out the flight (it bounces off the house) and sets it off;
   * the others see it fly from the throw.
   */
  throwNade(name, p, m, now) {
    if (!p.alive || !p.state?.armed || this.roundOver || this.inCar(name) || this.fightCalm(p)) return; // none from the car or the school grounds (but in a team match)
    const slot = p.nades.findIndex((t) => now >= t);
    // None back: in Zombies a spare from extra grenades, on the server's count (server/zombies.mjs spareNade).
    if (slot < 0 && !this.modes.zombies?.spareNade(name, p, now)) return;
    if (slot >= 0) p.nades[slot] = now + (GRENADE.back - 0.5) * 1000; // half a second early, for network jitter
    p.lastNade = now;
    p.protectedUntil = 0;
    const s = p.state;
    let from = where(m);
    if (Math.hypot(from.x - s.x, from.y - s.y - 1.5, from.z - s.z) > 3) from = { x: s.x, y: s.y + 1.5, z: s.z };
    const v = (k) => num(m[k], -40, 40);
    // Where the blast may be (server/grenade.mjs): from where the server has the thrower, at the speed the throw carried.
    const vh = typeof m.vx === 'number' && typeof m.vz === 'number' ? Math.hypot(v('vx'), v('vz')) : undefined;
    p.thrown.push({ at: now, x: s.x, y: s.y + 1.5, z: s.z, vh, act: this.sight(p) }); // who could see whom at the throw (mayBlast)
    if (p.thrown.length > GRENADE.carry + LOOT.nadesCarry) p.thrown.shift();
    this.broadcastFrom({ t: 'nade', name, ...from, vx: v('vx'), vy: v('vy'), vz: v('vz') }, p, name);
  }

  /**
   * The thrower's grenade went off at x, y, z. `cover`: players its browser saw behind a wall
   * or floor, spared (a browser can only spare people this way, never hurt more).
   */
  boom(name, p, m, now) {
    if (m.l) return void this.spirit?.launcher.boom(name, p, m, now); // the grenade launcher's (server/spiritLauncher.mjs), never a hand grenade's
    const i = p.thrown.findIndex((g) => !g.lob && now - g.at > (GRENADE.fuse - 1) * 1000 && now - g.at < (GRENADE.fuse + 3) * 1000);
    if (i < 0) return;
    const g = p.thrown.splice(i, 1)[0];
    const at = blastPoint(g, where(m), GRENADE); // never further than the throw could reach
    const cover = new Set(Array.isArray(m.cover) ? m.cover.slice(0, this.players.size).filter((n) => typeof n === 'string') : []); // never more names than are in
    this.blast(name, at, 'grenade', cover, g.act);
  }

  /** A rocket's or grenade's blast: everyone near it is hurt by distance, the shooter spared. */
  blast(name, at, w = 'bazooka', cover = new Set(), act = null) {
    const { radius, damage } = w === 'grenade' || w === 'wreck' ? GRENADE : WEAPONS.bazooka.rocket; // 'wreck': a destroyed vehicle's (server/vehicleDamage.mjs)
    const now = Date.now();
    // The thrower's browser has set off its own grenade already.
    // Inside a home: to those who may see in; the thrower's name only to those who could see them throw (`act`).
    this.broadcastEvent({ t: 'blast', by: name, w, x: at.x, y: at.y, z: at.z }, at, name, w === 'grenade' ? name : undefined, act?.home ?? null);
    const shooter = this.players.get(name);
    if (shooter) shooter.lastBlast = { x: at.x, y: at.y, z: at.z, at: now, w }; // for the villagers and cats its page says it caught (villagersHit, catInReach)
    if (!shooter || this.roundOver) return;
    this.vehicleDamage.blast(name, at, w, now, act); // cars and helicopters in a team match (server/vehicleDamage.mjs)
    // Zombies caught in it lose health (server/zombies.mjs), as the strongmen do.
    this.modes.zombies?.blast(name, at, radius, bruteDamage(w, WEAPONS), w, now); // on its floor (at.y)
    this.spirit?.blast(name, shooter, at, w, radius, damage, now); // the Brook Spirit's open heart and lit lights, for a thrower who fights it
    // Strongmen caught in it lose health too (less at the edge of the blast; they're big). Not during
    // the Zombies game, when they stand aside.
    for (const c of this.clowns.values()) {
      if (!c.brain || now < c.until || this.modes.state.kind === 'zombies') continue;
      const d = Math.hypot(c.brain.x - at.x, c.brain.z - at.z);
      if (d < radius + 1) this.hurtBrute(c, name, Math.round(bruteDamage(w, WEAPONS) * (1 - (0.5 * d) / (radius + 1))), w, now);
    }
    for (const [targetName, target] of [...this.players]) {
      if (target === shooter || cover.has(targetName) || !target.alive || !target.state?.armed || now < target.protectedUntil) continue;
      if (this.modes.spares(name, targetName)) continue; // the same team
      if (!this.mayBlast(shooter, target, targetName, at, act)) continue; // out of sight, at the throw or now, or behind a home's wall
      if (this.fightCalm(target)) continue; // on the school grounds (but in a team match)
      if (shielded(this, targetName)) continue; // in a car or a helicopter: out of reach, as for bullets (hit); a bike's rider is not (server/carHits.mjs)
      const s = target.state;
      const d = Math.hypot(s.x - at.x, s.y + (s.c ? 0.65 : 0.9) - at.y, s.z - at.z); // from the middle of the body (lower crouching)
      if (d < radius) this.damage(name, shooter, targetName, target, Math.round(damage * (1 - d / radius)), false, w, now);
    }
  }

  /**
   * May a blast of `shooter`'s at `at` hurt `target`? Nobody hurts or is hurt by someone they could not see, at the moment
   * of the act (the throw, the shot: `act`, see sight) nor at the bang (homeGate.mayHurt); and a blast inside a home hurts
   * only those who may see in (they are the ones told of it; for the others its walls stand between).
   */
  mayBlast(shooter, target, targetName, at, act) {
    if (!this.gate.mayHurt(shooter, target)) return false;
    if (act?.home && !this.gate.may(target, act.home)) return false; // it came from where they could not see
    if (act?.unseen?.has(targetName)) return false; // they were out of the thrower's sight when it was thrown
    const home = homeAt(at.x, at.z, at.y);
    return !home || this.gate.may(target, home);
  }

  /**
   * Who sees what at the moment `p` acts (a throw, a rocket): the home they stand in, and the players out of their sight
   * then (inside a home they may not see into). Null when nobody and nothing of them is inside any home (the usual case).
   */
  sight(p) {
    const home = this.gate.insideOf(p);
    let unseen = null;
    for (const [n, q] of this.players) if (q !== p && this.gate.hides(q, p)) (unseen ??= new Set()).add(n);
    return home || unseen ? { home, unseen } : null;
  }

  /** The clowns and strongmen everyone starts with (shared/clowns.json), before the admin adds any. */
  startingClowns() {
    return new Map(CLOWNS.spots.map(([x, y, z, kind], i) => [i + 1, this.character(i + 1, x, y, z, kindOf(kind))]));
  }

  /**
   * Villagers hit by a player's shot or blast (`m.ids`, at most VILLAGER_HIT_MAX): in Action they fall and are
   * back after a while, with paintball on the paint sticks to their clothes. Just for show: no points.
   *
   * The villagers walk on the shared clock (shared/villagers.mjs), so the server works out itself where each
   * one is now and takes nothing of that from the page. A hit counts only for a number in the list, a kind that
   * may be hit (never a child, a dog or someone with a child), a villager that is out and not down, outside
   * the school grounds, within the gun's reach of where the server has the player; from a player who is alive,
   * armed, not on the school grounds and not in a Zombies game or a room; one message every VILLAGER_HIT_MS.
   *
   * A blast (`m.w` 'grenade' or 'bazooka') is believed only when the server set one off for this player itself
   * (blast: its own grenade after `boom`, its rocket after the flight) no longer than BLAST_MS ago, and then only for
   * villagers within that blast's radius of where the server has it. Otherwise the message counts as a shot of
   * the gun the server has in the player's hands, which names fewer villagers (VILLAGER_SHOT_MAX). So the weapon in
   * the kill feed and the paint's colour never come from the page.
   * A page that lies can at most fell a villager it couldn't see (hit forgery without a prize).
   */
  villagersHit(name, player, m, now) {
    if (this.room || this.modes.zombies || !player.alive || !player.state?.armed || this.calm(player)) return;
    if (now < (player.nextVil || 0)) return;
    player.nextVil = now + VILLAGER_HIT_MS;
    const b = player.lastBlast;
    const blast = (m.w === 'grenade' || m.w === 'bazooka') && !!b && b.w === m.w && now - b.at >= 0 && now - b.at < BLAST_MS;
    const w = blast ? b.w : player.state.w;
    if (!Object.hasOwn(WEAPONS, w) && w !== 'grenade') return;
    const paint = !!this.shownRules().paintball;
    // From where: the blast's own place and radius, or the player's place and the gun's reach.
    const [fx, fz, reach] = blast ? [b.x, b.z, (w === 'grenade' ? GRENADE : WEAPONS.bazooka.rocket).radius] : [player.state.x, player.state.z, VILLAGER_RANGE];
    const ids = [];
    for (const i of m.ids.slice(0, blast ? VILLAGER_HIT_MAX : VILLAGER_SHOT_MAX)) {
      if (ids.includes(i) || !villagerHittable(VILLAGERS, i, now / 1000, fx, fz, reach)) continue;
      if (now < (this.vilDown.get(i) || 0)) continue;
      if (PARTY_GUESTS.has(i) && this.toyTables.isUp(PARTY_GUESTS.get(i), now)) continue; // nobody at a party is a target, with children among them
      ids.push(i);
      if (!paint) this.police?.crime(name, player, 'villager', 1, now); // knocked over: heat (server/police.mjs)
      if (paint) this.vilPaint.set(i, { until: now + VILLAGER_PAINT_S * 1000, w });
      else this.vilDown.set(i, now + VILLAGER_DOWN_S * 1000);
    }
    if (!ids.length) return;
    this.broadcastEvent({ t: 'vil', ids, by: name, w, paint, ms: (paint ? VILLAGER_PAINT_S : VILLAGER_DOWN_S) * 1000 }, null, name, name); // villagers never walk into a home (homeSight.test.mjs)
  }

  /**
   * Whether the cat a page says it hit (`m.i`, a number of the list) was within reach (hit forgery: before, a walker
   * anywhere on the map felled any cat). The cats walk on the shared clock (shared/cats.mjs), so the server works out
   * itself where it is now, on the server's ground, and takes nothing of that from the page. Within the guns' reach of
   * where the server has the shooter, as for the villagers (VILLAGER_RANGE and the slack), counted in three dimensions so
   * the height counts too; or, for a blast the page names, within that blast's radius (and the slack) of the one the
   * server set off for this player itself no longer than BLAST_MS ago (villagersHit's rule: a rocket's may land further
   * from where the shooter is by then).
   */
  catInReach(player, m, now) {
    const floor = (x, z) => HOUSE.ground + TERRAIN.height(x, z);
    const s = player.state;
    if (catWithin(CATS, m.i, now / 1000, s.x, s.y, s.z, VILLAGER_RANGE, floor)) return true;
    const b = player.lastBlast;
    const blast = (m.w === 'grenade' || m.w === 'bazooka') && !!b && b.w === m.w && now - b.at >= 0 && now - b.at < BLAST_MS;
    return blast && catWithin(CATS, m.i, now / 1000, b.x, b.y, b.z, (m.w === 'grenade' ? GRENADE : WEAPONS.bazooka.rocket).radius, floor);
  }

  /**
   * Whether the clown or strongman at `at` a page says it hit was within reach (hit forgery: before, one anywhere on the map
   * went down), as catInReach: as far as a page's shot goes (SHOT_REACH) from where the server has the player, or, for a
   * plain clown caught in a blast the page names (`w`), within that blast's radius of the one the server set off for them. A
   * strongman's blasts are worked out here (blast()), so he gets no `w`. The same slack as the cats'.
   */
  clownInReach(player, at, w, now) {
    const near = (from, reach) => Math.hypot(at.x - from.x, at.y - from.y, at.z - from.z) <= reach + CAT_SLACK;
    if (near(player.state, SHOT_REACH)) return true;
    const b = player.lastBlast;
    return (w === 'grenade' || w === 'bazooka') && !!b && b.w === w && now - b.at >= 0 && now - b.at < BLAST_MS
      && near(b, (w === 'grenade' ? GRENADE : WEAPONS.bazooka.rocket).radius);
  }

  /**
   * Whether pane `i`, which a page says it broke, was within reach (server/paneReach.mjs): within the guns' reach of
   * where the server has the player (SHOT_REACH, as far as a page's shot goes), or within the radius of a blast
   * the server set off for this player itself no longer than BLAST_MS ago (a rocket's may land further away). The page
   * breaks panes with a bullet, a grenade in flight or a blast (src/main.ts); each of them starts within this.
   */
  paneInReach(player, i, now) {
    const s = player.state;
    return paneWithin(PANE_SPOTS, PANE_HOME, i, s.x, s.y, s.z, SHOT_REACH) || this.paneByBlast(player, i, now);
  }

  /**
   * Whether pane `i` is near a blast of this player's own: one the server set off no longer than BLAST_MS ago (within its
   * radius), or a grenade of theirs still in the air (within its flight, NADE_FLIGHT, of where it was thrown). This alone
   * lets a player who died or holstered since break panes: never from where they now stand.
   */
  paneByBlast(player, i, now) {
    const b = player.lastBlast;
    if (b && now - b.at >= 0 && now - b.at < BLAST_MS
      && paneWithin(PANE_SPOTS, PANE_HOME, i, b.x, b.y, b.z, (b.w === 'grenade' || b.w === 'wreck' ? GRENADE : WEAPONS.bazooka.rocket).radius)) return true; // blast's radius
    if (!this.nadeLive(player, now)) return false;
    const back = player.backAt ?? -Infinity;
    return (player.thrown ?? []).some((g) => g.at > back && now - g.at < (GRENADE.fuse + 3) * 1000 && paneWithin(PANE_SPOTS, PANE_HOME, i, g.x, g.y, g.z, NADE_FLIGHT));
  }

  /** For a page that joins: the villagers that are down and those with paint on them, with the ms each has left. */
  villagersView(now) {
    for (const [i, until] of this.vilDown) if (now >= until) this.vilDown.delete(i);
    for (const [i, p] of this.vilPaint) if (now >= p.until) this.vilPaint.delete(i);
    return {
      vils: [...this.vilDown].map(([i, until]) => [i, until - now]),
      vilPaint: [...this.vilPaint].map(([i, p]) => [i, p.w, p.until - now]),
    };
  }

  /** Whether a player stands where nobody shoots (the school grounds, shared/zones.mjs). */
  calm(p) {
    return !!(p?.state && noShoot(p.state.x, p.state.z)) || this.dropping(p, Date.now());
  }

  /**
   * `calm` for a fight between players: a shot, a hit, a grenade, a rocket, a blast on a player, a vehicle's damage
   * (server/vehicleDamage.mjs). In a team match (modes.teamMatch: the teams game or Steal the flag being played) the
   * school grounds are open for it (Yoshi, 17 Nov 2026: "School zone ok to shoot in team v team"); a drop still protects.
   * Outside a team match the same as `calm`. The villagers', the cats', the strongmen's, the zombies' and the panes'
   * gates stay on `calm`, the raw zone: nobody and nothing else is hurt there, ever.
   */
  fightCalm(p) {
    return this.modes.teamMatch ? this.dropping(p, Date.now()) : this.calm(p);
  }

  /**
   * In a drop (shared/parachute.mjs): from a respawn, start or /parachute the server chose, until the page
   * says it landed, the server sees it on the ground or not coming down (dropCheck), or DROP.maxMs. Calm like
   * the school grounds (see calm): nobody shoots from the air and nobody, zombies and strongmen included,
   * hurts someone in it. Only meanwhile may they move as fast as a skydive (see the state's budgets).
   */
  dropping(p, now) {
    return !!p?.drop && now < p.drop.until;
  }

  /**
   * A drop begins, from where the player's state is now (high up): protected until it ends (see calm and
   * landed). `top`: its ceiling; `rise`: what is left of its tiny allowance to go up; `markY`, `markAt`: where it
   * was at the start of the stretch dropCheck measures; `low`: since when it is on the bare ground. (Set on it after:
   * `jump`, out of a machine or off a roof; `base`, a parachute they opened themselves, baseJump.)
   */
  startDrop(p, now) {
    const y = p.state?.y ?? 0;
    p.drop = { from: now, until: now + DROP.maxMs, top: y + 0.5, rise: DROP_RISE.max, markY: y, markAt: now, low: 0 };
    p.protectedUntil = p.drop.until;
  }

  /**
   * Where a drop onto (x, z) facing `yaw` starts (shared/parachute.mjs dropFrom): `reach` behind it (it lands
   * there without steering) when that whole way in is inside `fence` (the edge that holds now, or a Zombies
   * place's about to hold), else straight over it.
   */
  dropFrom(x, z, yaw, fence = this.fence(), reach = DROP.reach) {
    return dropFrom(x, z, yaw, (a, b) => fence.inside(a, b), reach);
  }

  /**
   * A drop ends when the server sees it over: the player on the bare ground under them for a second (a page
   * keeping its parachute flag on the ground stays protected no longer), or not coming down by DROP.hoverMin
   * m/s on average over DROP.hoverMs (nobody hovers: the slowest canopy sinks faster than that, and a roof
   * isn't the bare ground). Each state and each tick (a page gone quiet doesn't come down either).
   */
  dropCheck(p, now) {
    const d = p.drop;
    if (!d || !p.state || now - d.from <= DROP.graceMs) return;
    const { x, y, z } = p.state;
    if (y - (HOUSE.ground + TERRAIN.height(x, z)) < 0.5) {
      d.low ||= now;
      if (now - d.low >= 1000) return this.landed(p, now);
    } else d.low = 0;
    if (now - d.markAt >= DROP.hoverMs) {
      if (d.markY - y < (DROP.hoverMin * (now - d.markAt)) / 1000) return this.landed(p, now);
      d.markY = y;
      d.markAt = now;
    }
  }

  /** On the ground (or the drop took too long, or they travelled): the usual short protection after a respawn. */
  landed(p, now) {
    p.protectedUntil = p.drop?.base ? 0 : now + PROTECT_MS; // one they opened themselves protects them no longer than it carries them
    p.drop = null;
    if (p.state) p.state.chute = p.state.open = false;
  }

  /**
   * Take `amount` health from a target; a kill scores for the shooter (and can end the round). `tellKill(msg)`: who is told
   * of the kill instead of everyone who may see where it happened (a destroyed vehicle's rider: the attacker's name kept
   * from those they were hidden from at the hit, server/vehicleDamage.mjs).
   */
  damage(name, shooter, targetName, target, amount, head, w, now, tellKill = null) {
    if (!target.alive) return;
    // Hardcore rules (server/part2.mjs): one of their own side. Somebody who did that too often already hits themselves.
    const own = target !== shooter && this.modes.ownSide(name, targetName);
    if (own) {
      this.modes.ownHit(name, targetName);
      if (this.modes.turned(name)) return this.npcDamage(name, shooter, amount, now, 'a ricochet');
    }
    if (this.modes.flag?.soak) amount = this.modes.flag.soak(targetName, target, amount); // Attack and defend: a vest takes it first (server/assaultSupply.mjs)
    if (w !== 'wreck') amount = this.modes.softened(name, targetName, amount); // the help for beginners in the teams game (server/beginnerHelp.mjs); a wreck takes whoever sat in it, helped or not
    if (target.police) safely('damage.police', () => this.police?.struck(name, shooter, targetName, target, target.hp - amount <= 0, now)); // an officer hit: heat (server/police.mjs)
    const left = wound(target, amount);
    target.hurtAt = now; // no parachute out of a fight (manualDrop)
    // A fight with the village police holds no holster (inPlayerFight): putting the gun away is giving up, even under
    // fire, and the officer then takes them in (server/police.mjs). Being hit still holds a seat (hurtAt, inFight).
    const cop = !!shooter?.police || !!target.police;
    if (!cop) target.hurtByPlayerAt = now; // and no holster at once (inPlayerFight: a player's hit, not a strongman's or a zombie's)
    if (shooter && shooter !== target && !cop) shooter.hitAt = now; // nor a seat right after hitting someone (fightRefused)
    // Shooting an officer frees the holster (above) but still holds a seat: no shot at an officer and straight into a car.
    if (shooter && target.police) shooter.copHitAt = now;
    const counts = !!shooter && !target.guard && !shooter.guard && !cop && !own; // between players only: no guard, no officer, nobody of one's own side
    if (counts) this.wounds.hit(target, name, shooter, amount, now);
    if (counts && shooter !== target) this.modes.dry?.hit(name, targetName);
    if (target.hp > 0) return this.send(target.ws, { t: 'hurt', ...left, by: name });

    target.alive = false;
    target.respawnAt = now + (this.modes.backMs ?? RESPAWN_MS); // Steal the flag: a little longer (server/flags.mjs)
    safely('damage.police', () => this.police?.died(targetName, target)); // a death clears the heat (server/police.mjs)
    this.releaseCar(targetName);
    this.helis.release(targetName, now);
    this.releaseHorse(targetName);
    this.releaseBike(targetName);
    // A tag by or of a flag game's guard counts for nothing (server/flagGuards.mjs), nor does one of somebody's own side.
    const real = !target.guard && !shooter.guard && !own;
    if (own) this.modes.ownDown(name);
    if (real) target.score.deaths++;
    if (real) shooter.score.kills++;
    if (real) shooter.score.points += POINTS.kill + (head ? POINTS.headshot : 0);
    // Whoever hurt them badly a moment before has an assist: points of their own, no kill and nothing for the team's score.
    for (const n of counts ? this.wounds.helpers(target, name, this.players, now) : []) {
      const helper = this.players.get(n);
      if (helper === target) continue;
      helper.score.points += ASSIST.points;
      helper.score.assists = (helper.score.assists ?? 0) + 1; // beside their kills on every scoreboard
      this.modes.helped(n, targetName); // and in the team game's own counts (its results moment)
      this.send(helper.ws, { t: 'assist', victim: targetName, n: ASSIST.points });
    }
    target.weapons = this.loadout(targetName, target); // dropped what they picked up
    const told = { t: 'kill', killer: name, victim: targetName, head, w, ...(own ? { own: 1 } : {}) };
    if (tellKill) tellKill(told);
    else this.broadcastFrom(told, this.gate.insideOf(target) ? target : shooter); // not to those it is hidden from
    if (real) this.stats(name, { kills: 1, headshots: head ? 1 : 0 });
    if (real) this.stats(targetName, { deaths: 1 });
    this.broadcast({ t: 'scores', list: this.scoreList() });
    if (real) this.modes.scored(name, targetName);
    if (shooter.score.kills >= KILL_LIMIT && !this.roundOver && !this.modes.teamGame && !this.host?.calm?.()) { // in the teams game and Steal the flag the teams' score counts; a hosted evening's free play has no round (server/host.mjs calm)
      this.roundOver = { winner: name, until: now + ROUND_BREAK_MS };
      this.host?.roundWon(name);
      this.broadcast({ t: 'round', winner: name, ms: ROUND_BREAK_MS });
      this.auth.log('round_won', null, { username: name });
      this.stats(name, { wins: 1 });
    }
  }

  /** A player's full health now: 60 under hardcore rules (server/part2.mjs), else 100. */
  get whole() {
    return this.modes?.hardcore ? HARDCORE.health : HEALTH;
  }

  /**
   * Back to full health at the spawn point furthest from the others (one of the best three, for
   * variety), or at `at` ({ spawn, x, y, z }: a place near spawn point `spawn`, see gather).
   */
  respawn(name, p, now, at = null, drop = false, fence = this.fence()) {
    this.releaseCar(name);
    this.helis.release(name, now);
    this.releaseHorse(name);
    this.releaseBike(name);
    const whole = this.whole;
    p.hp = whole;
    p.extra = 0; // what hearts gave on top (server/hearts.mjs)
    p.alive = true;
    p.weapons = this.loadout(name, p);
    p.nades.fill(0);
    p.protectedUntil = now + (this.modes.safeMs ?? PROTECT_MS);
    p.backAt = now; // out of the fight before it: holstering counts at once (state)
    this.wounds?.forget(p); // whole again: no assist from before
    p.thrown = []; // and its grenades still in the air with it: they neither hold the holster nor go off for the one back
    // Steal the flag: always at the player's own base, on the ground (server/flags.mjs). The teams game: at their team's
    // start (server/modes.mjs teamSpot), by parachute after a death when the rule says so, as before.
    const base = at ? null : this.modes.baseSpot?.(name, drop);
    if (base) [at, drop] = [base, drop && !!base.drop];
    let spawn = at?.spawn;
    if (!at) {
      // At the player's team's house in the teams game, else round the house; away from the others.
      const team = this.modes.teamOf(name) ?? 'house';
      const others = [...this.players].filter(([n, o]) => n !== name && o.alive && o.state).map(([, o]) => o.state);
      const ranked = SPAWNS.map((s, i) => ({
        i, team: s.team, d: others.length ? Math.min(...others.map((o) => Math.hypot(o.x - s.x, (o.y - s.y) * 2, o.z - s.z))) : Math.random(),
      })).filter((s) => this.gate.mayStand(p, SPAWNS[s.i].x, SPAWNS[s.i].y, SPAWNS[s.i].z)) // never into a home without the right to it (the bungalow's team then starts outside)
        .filter((s, _, all) => s.team === team || !all.some((q) => q.team === team)).sort((x, y) => y.d - x.d);
      spawn = ranked[Math.floor(Math.random() * Math.min(3, ranked.length))].i;
    }
    const pos = at ?? SPAWNS[spawn];
    // By parachute (the admin's rule): only onto open ground, a place outside (never into a room).
    const fly = drop && this.rules.parachute && (at ? true : !!SPAWNS[spawn]?.outside);
    p.drop = null;
    // Until the player's own update arrives, they are at the spawn point (so the next pick avoids it).
    // A drop starts behind the place, facing it as the page does (the portal, else the house or the bungalow): without
    // steering it lands on it. Its whole way in inside `fence` (a Zombies place's edge for its gathering), else
    // straight over the place.
    const face = at?.face ?? (SPAWNS[spawn]?.team === 'bungalow' ? [83.5, 189.7] : [4.5, 6]);
    const low = fly && this.modes.teamGame; // a game of two teams: a lower drop, back among the others sooner (shared/parachute.mjs dropSize)
    const size = dropSize(low);
    const from = fly ? this.dropFrom(pos.x, pos.z, Math.atan2(-(face[0] - pos.x), -(face[1] - pos.z)), fence, size.reach) : pos;
    if (p.state) Object.assign(p.state, { x: from.x, y: pos.y + (fly ? size.height : 0), z: from.z, chute: false, open: false });
    if (fly) this.startDrop(p, now);
    p.movedAt = now;
    p.budget = p.vbudget = 0.5;
    this.moved(p);
    // In Smetlede (Zombies there) also the height to stand at and what to face: the spawn point is the house's.
    const msg = {
      t: 'respawn', name, spawn, ...(whole < HEALTH ? { hp: whole } : {}), ...(at ? { x: at.x, z: at.z } : {}), ...(at?.face ? { y: +at.y.toFixed(2), fx: at.face[0], fz: at.face[1] } : {}),
      ...(fly ? { drop: 1, ...(low ? { low: 1 } : {}), sx: from.x, sz: from.z, ...(at && !at.face ? { y: +at.y.toFixed(2) } : {}) } : {}),
    };
    // A place inside a home (brought by the host to where they stand, at.face their spot): its numbers only to the player
    // and to those who may see in; the others (their pages use only the name) get the name.
    const homes = at ? [homeAt(at.x, at.z, pos.y ?? p.state?.y ?? 0), at.face ? homeAt(at.face[0], at.face[1], pos.y ?? p.state?.y ?? 0) : null].filter(Boolean) : [];
    if (!homes.length) return this.broadcast(msg);
    const bare = JSON.stringify({ t: 'respawn', name, spawn });
    const full = JSON.stringify(msg);
    for (const [n, q] of this.audience()) if (q.ws.readyState === q.ws.OPEN) q.ws.send(n === name || homes.every((h) => this.gate.may(q, h)) ? full : bare);
  }

  /**
   * Everyone to the house in Briel for a party game (hide and seek, tag, the treasure hunt): spread
   * round its outside start places, each on open ground (no wall, hedge or fence within a metre, as
   * the strongmen need), clear of the cars and inside the game's edge (see fence), the places taken
   * in turn so the players share them out. As a respawn (out of cars, off horses, full health), not a
   * death. A nicer start than fenceAll alone, which only puts those outside the edge just inside it.
   * `drop`: by parachute, each drop starting over the place's edge with its whole way in inside it (respawn,
   * dropFrom). The edge keeps it there however it is steered (fenceIn: the game's fence is that edge as long
   * as the game runs). Zombies doesn't use it (Yoshi, 7 Nov 2026: no parachute drops in Zombies).
   */
  gather(names, arena = null, drop = false, keep = null) {
    const now = Date.now();
    // The places to spread round: the house's outside start places, or, for Zombies started at another
    // portal (the bungalow's has no outside start places), where you come out of it, facing it.
    const portal = arena && arena.id !== 'house' ? portalOf(arena) : null;
    const outside = portal
      ? [{ i: SPAWNS.findIndex((s) => s.team === 'house' && s.outside), x: portal.out[0], z: portal.out[1], y: HOUSE.ground + TERRAIN.height(portal.out[0], portal.out[1]), face: [portal.x, portal.z] }]
      : SPAWNS.map((s, i) => ({ ...s, i })).filter((s) => s.team === 'house' && s.outside);
    const cars = Object.values(this.cars);
    const fence = arena ? arenaEdge(arena, BOUNDS) : this.fence();
    const spots = [];
    for (const [r, n] of [[0, 1], [1.6, 6], [3.2, 10], [4.8, 14]]) { // each place's middle, then rings round it
      for (let k = 0; k < n; k++) {
        for (const s of outside) {
          const x = s.x + r * Math.sin((k / n) * Math.PI * 2);
          const z = s.z + r * Math.cos((k / n) * Math.PI * 2);
          const y = portal ? HOUSE.ground + TERRAIN.height(x, z) : s.y;
          // Never inside a home (the main house's walls are 3 m from a start place): those spots are left out for everyone.
          if (this.free(x, z) && fence.inside(x, z) && !homeAt(x, z, y) && cars.every((c) => Math.hypot(x - c.x, z - c.z) > 3.5)) spots.push({ spawn: s.i, x: +x.toFixed(2), y, z: +z.toFixed(2), ...(s.face ? { face: s.face } : {}) });
        }
      }
    }
    [...names].sort(() => Math.random() - 0.5).forEach((name, k) => {
      const p = this.players.get(name);
      if (!p) return;
      // `keep`: someone alive in a fight is moved, not healed: 'hp' keeps the health (the Zombies game starting) after a
      // fight with a player (inPlayerFight: a strongman's or a zombie's hit is healed, as a respawn would), 'fight' the
      // whole fight, no spawn protection either (back in a room by a reconnect: join, on inFight). Before, both healed a
      // player mid-fight.
      const fighting = keep === 'hp' ? this.inPlayerFight(p, now) : keep && this.inFight(p, now);
      const held = keep && p.alive && fighting ? { hp: p.hp, protectedUntil: p.protectedUntil, backAt: p.backAt } : null;
      this.respawn(name, p, now, spots.length ? spots[k % spots.length] : null, drop, fence);
      if (!held) return;
      p.hp = held.hp;
      if (keep === 'fight') Object.assign(p, { protectedUntil: held.protectedUntil, backAt: held.backAt });
      if (p.hp < HEALTH) this.send(p.ws, { t: 'hurt', hp: p.hp, by: '' }); // its page, back at full health by the respawn, told
    });
  }

  /**
   * The highest number the host's limit field takes (server/host.mjs): no ceiling of the game's, only the highest whole
   * number JavaScript holds exactly. Nothing is reserved for the limit: it is only compared with who is in.
   */
  get most() {
    return Number.MAX_SAFE_INTEGER;
  }

  /** The host's evening rules here (server/host.mjs: freeze, mute, chat off): the open world's host, in a room too. */
  get lan() {
    return this.host ?? this.hub?.main?.host ?? null;
  }

  /**
   * The host brings one player (or '*', everyone else) to where the host stands (server/host.mjs): spread round them,
   * inside the edge that holds now and never into a home they have no right to. As a respawn, not a death. False when
   * the host isn't in the game.
   */
  bring(by, who) {
    const me = this.players.get(by)?.state;
    if (!me) return false;
    const names = (who === '*' ? [...this.players.keys()].filter((n) => n !== by) : this.players.has(who) && who !== by ? [who] : []).filter((n) => !this.players.get(n).guard); // never a flag game's guards
    const fence = this.fence();
    const now = Date.now();
    names.forEach((name, k) => {
      const p = this.players.get(name);
      const ring = 1.5 + 1.2 * Math.floor(k / 8);
      const a = (k % 8) * (Math.PI / 4) + Math.floor(k / 8) * 0.4;
      let x = me.x + Math.sin(a) * ring;
      let z = me.z + Math.cos(a) * ring;
      if (!fence.inside(x, z) || !this.gate.mayStand(p, x, me.y, z)) [x, z] = [me.x, me.z];
      if (!this.gate.mayStand(p, x, me.y, z)) return;
      this.respawn(name, p, now, { spawn: 0, x: +x.toFixed(2), y: me.y, z: +z.toFixed(2), face: [me.x, me.z] });
    });
    return true;
  }

  /**
   * The guns `name` (`p`) has coming into play: the loadout, but in Attack and defend without a bazooka or a sniper rifle
   * they don't hold from its crates (server/assaultSupply.mjs trim), from the first moment, not a tick later.
   */
  loadout(name, p) {
    const list = loadout(p, !!this.modes.zombies);
    this.modes.flag?.arms?.trim?.(name, list);
    return list;
  }

  /**
   * The bare ground at (x, z) (the relief) and whether a player may stand there: no wall, hedge or fence within a metre
   * (groundMap), nothing solid at body height. For a start place the server picks (server/assault.mjs, by the truck).
   */
  standAt(x, z) {
    const y = HOUSE.ground + TERRAIN.height(x, z);
    return { y, ok: this.free(x, z) && SOLIDS.boxFree(x, z, 0, 0.35, 0.35, y + 0.3, y + 1.8) };
  }

  /** A player's colour: in the teams game their team's (their outfit with it), else their own. */
  colorOf(name, p) {
    const team = this.modes.teamOf(name);
    return team ? this.modes.teamColor(team) : p.color;
  }

  /**
   * Teams set, changed or over: everyone sees the new colours, and (`move`) the players named
   * start again at their team's house (not counted as a death).
   */
  teamsChanged(names, move = true) {
    const now = Date.now();
    if (move) {
      for (const name of names) {
        const p = this.players.get(name);
        if (p) this.respawn(name, p, now);
      }
    }
    this.broadcast({ t: 'colors', list: this.roster() });
    this.broadcast({ t: 'scores', list: this.scoreList() });
  }

  /**
   * Someone drew or holstered (the scoreboard's "armed" mark): every page gets the score list, at most once every
   * SCORES_MS for all players together. A flip within that is held back and sent by the tick, with the list as it is
   * then, so the last state always arrives. Before, each flip sent the whole list to everyone at once: a page toggling
   * 30 times a second sent 30 lists a second to every page.
   */
  armedScores(now = Date.now()) {
    if (now - this.scoresAt < SCORES_MS) {
      this.scoresDue = true;
      return;
    }
    this.scoresDue = false;
    this.scoresAt = now;
    this.broadcast({ t: 'scores', list: this.scoreList() });
  }

  /** A new fighting round, as after a won round (and after the teams game, see Modes). */
  freshRound() {
    if (this.host?.calm?.() && !this.roundOver) return this.newRound(null); // a hosted evening: the scores back to zero, no new round told (server/host.mjs calm); a round won before it, its banner ended as before
    this.newRound(`New round: first to ${KILL_LIMIT} kills`, 'newRound', { n: KILL_LIMIT });
  }

  /**
   * Scores back to zero; everyone who fights (or is dead) starts again at a spawn point, except during
   * a party game, where nobody fights and a hider would be pulled out of their hiding place. `code` and
   * `args`: `text` for a page in another language.
   */
  newRound(text, code, args) {
    const now = Date.now();
    this.epoch++; // a rocket still in flight lands in nothing (rocket)
    this.roundOver = null;
    this.scores.clear();
    for (const [name, p] of this.players) {
      p.score = { kills: 0, assists: 0, deaths: 0, points: 0 };
      this.scores.set(name, p.score);
    }
    if (text) this.broadcast({ t: 'newround', text, code, args }); // none (null) in a hosted evening's calm free play
    // Spread round the house's outside start places (gather), each on a spot of their own: the respawn's pick of the three
    // start places stacked thirty players after a team game on three spots, inside each other. In a room as before.
    const back = this.modes.peaceful ? [] : [...this.players].filter(([, p]) => p.state?.armed || !p.alive).map(([name]) => name);
    if (this.room) for (const name of back) this.respawn(name, this.players.get(name), now);
    else if (back.length) this.gather(back);
    this.broadcast({ t: 'scores', list: this.scoreList() });
  }

  /**
   * Each step guarded on its own (server/guard.mjs): one that throws is logged and skipped for this tick, and the others,
   * the snapshot above all, still run, so a mistake in one game's code never freezes everyone.
   */
  tick() {
    const now = Date.now();
    safely('tick.baubles', () => this.baubles.tick(this, now)); // broken baubles whole again
    safely('tick.churchLife', () => this.churchLife.tick(this, now)); // candles burnt out
    if (this.players.size) safely('tick.hearts', () => this.hearts.tick(now)); // hearts found, and the next ones
    safely('tick.items', () => this.items.forEach((item, i) => {
      if (item.until && now >= item.until) {
        item.until = 0;
        this.broadcast({ t: 'item', i, ready: true });
      }
    }));
    if (this.scoresDue && now - this.scoresAt >= SCORES_MS) safely('tick.scores', () => this.armedScores(now)); // a flip held back (armedScores)
    if (this.roundOver && now >= this.roundOver.until) safely('tick.round', () => this.freshRound(), () => this.endBreak(), now, this); // stuck (server/guard.mjs): the break ends anyway
    for (const [name, p] of this.players) safely('tick.trail', () => {
      if (p.state && now - notedAt(p) >= TICK_MS) note(p, now); // the guards, the officers, a seat's rider: moved by the server
      if (p.heldHits?.length) this.hitsHeld(name, p, now, false);
    });
    for (const [name, p] of this.players) safely('tick.respawn', () => {
      if (!p.alive && !this.roundOver && now >= p.respawnAt) {
        // After a death: by parachute onto open ground. In a room (Zombies only) at its place, on the ground.
        if (this.room) this.gather([name], this.room.arena);
        else if (this.spirit?.wakes(p, now)) this.respawn(name, p, now, this.spirit.wakeSpot()); // downed by the Brook Spirit: on the lane by its wood
        else this.respawn(name, p, now, null, true);
      }
      else if (p.drop && !this.dropping(p, now)) this.landed(p, now); // a drop that took too long (a page gone quiet)
      else if (p.drop) this.dropCheck(p, now); // or not coming down
    });
    safely('tick.modes', () => this.modes.tick(now, TICK_MS));
    // In a team game health comes back slowly, out of the fight only and not all of it (server/wounds.mjs).
    if (this.modes.teamGame && this.modes.state.phase === 'playing') {
      for (const [, p] of this.players) safely('tick.mend', () => { if (mend(p, TICK_MS, now, (MEND.to * this.whole) / HEALTH)) this.send(p.ws, { t: 'heal', hp: p.hp }); });
    }
    safely('tick.guards', () => this.flagGuards?.tick(now)); // Steal the flag's guards walk, look and shoot (server/flagGuards.mjs)
    safely('tick.police', () => this.police?.tick(now)); // the officers come, chase, take in or shoot; heat cools (server/police.mjs)
    safely('tick.bikes', () => this.bikeHits.home()); // a knocked bike left lying goes back to its spot
    safely('tick.smash', () => this.carSmash.tick(now)); // broken hedges, fences and young trees mend (server/carSmash.mjs)
    safely('tick.damage', () => this.vehicleDamage.tick(now)); // a burning vehicle burns down, a wreck goes and comes back (server/vehicleDamage.mjs)
    safely('tick.carBail', () => this._carBail?.tick(now)); // a car whose driver jumped out rolls on (server/carBail.mjs)
    safely('tick.carPush', () => this._carPush?.tick(now)); // pushed cars slide on until they rest (server/carPush.mjs)
    safely('tick.street', () => this._streetCars?.tick(now)); // the village's cars left alone go back (server/streetCars.mjs)
    safely('tick.heliCrash', () => this.heliCrash.tick(now)); // a helicopter left without a pilot high up comes down (server/heliCrash.mjs)
    safely('tick.helis', () => this.helis.tick(now)); // a game or the rule off empties the helicopters; one left without a pilot goes home (server/helis.mjs)
    safely('tick.pings', () => this.pings()); // the watch views too, when nobody plays (they would fall silent)
    safely('tick.spirit', () => this.spirit?.tick(now)); // the Brook Spirit (server/brookSpirit.mjs): its fighters, its attacks, `sp` to the pages near; with nobody left it mends and sleeps
    if (!this.players.size) return;
    safely('tick.fence', () => this.fenceAll());
    safely('tick.brutes', () => this.stepBrutes(now));
    safely('tick.football', () => this.football.tick(this.players, now, (n) => this.onFoot(n), (p, msg) => this.send(p.ws, msg)));
    safely('tick.toys', () => this.toyTables.tick(now));
    safely('tick.hall', () => this.hallTick(now)); // the hall beside the school shut in Zombies and the games of two teams
    safely('tick.treats', () => this.treats.tick(now));
    safely('tick.jumping', () => this.jumping?.tick());
    safely('tick.horses', () => this.horseRide.homeward(now)); // the jumping course's own horses, left somewhere, back in their bays (server/horseRide.mjs)
    safely('tick.snapshot', () => this.snapshot(now), () => wedged('tick.snapshot'), now, this); // a page's own part fails on its own (snapshot); this is the part every page shares
  }

  /**
   * The new round wouldn't start (freshRound threw for STUCK_MS, server/guard.mjs): the break ends without it, so the
   * dead respawn (tick.respawn waits for no roundOver) and the game goes on with the scores as they are.
   */
  endBreak() {
    this.roundOver = null;
    safely('tick.round.scores', () => this.broadcast({ t: 'scores', list: this.scoreList() }));
  }

  /**
   * When a player's state was taken, on the server's clock: their page's own time for it (`ct`), lined
   * up by the smallest gap seen between its clock and ours (the quickest a message came), so jitter
   * on the way here doesn't show on the other pages. Always between half a second ago and now, and
   * after the last one. Only used to draw them smoothly elsewhere, never to check anything.
   */
  stampState(p, ct) {
    const t = mono();
    let at = t;
    if (typeof ct === 'number' && Number.isFinite(ct)) {
      const gap = t - ct;
      // The quickest so far, let go of slowly (2 ms a second) to follow a slower route; a jump of more
      // than a second (a page whose clock stood still while it slept) starts again.
      if (p.ctGap === null || gap < p.ctGap || gap - p.ctGap > 1000) p.ctGap = gap;
      else p.ctGap += Math.min(gap - p.ctGap, (t - p.ctAt) * 0.002);
      p.ctAt = t;
      at = ct + p.ctGap;
    }
    p.stamp = Math.min(t, Math.max(at, t - 500, p.stamp + 1));
    p.fresh = true;
  }

  /** The server moved a player (respawn, portal, start place): their figure jumps there on the other pages. */
  moved(p) {
    p.warp = (p.warp + 1) & 3;
    p.fallWatch?.reset(); // nor is it a fall
    p.stamp = Math.max(mono(), p.stamp + 1);
  }

  /**
   * The tick (shared/wire.mjs) for every page: what moved or changed, and each thing in its turn of
   * the keyframe; everything for a page that just connected; each page's own player left out. Each
   * entry is written once and shared by the pages, so a tick costs about one line per thing plus one
   * list per page.
   */
  snapshot(now) {
    const st = mono();
    const turn = this.tickNo++ % KEYFRAME;
    const entry = (id, at, fields) => `[${JSON.stringify(id)},${Math.min(999, Math.max(0, Math.round(st - at)))},${fields.slice(1)}`;
    // Each entry with the home it is inside (homeGate): out of the ticks of a page without that home's right.
    const players = [];
    for (const [name, p] of this.players) {
      if (!p.state) continue;
      const fields = JSON.stringify(playerFields(p.state, p.alive, now < p.protectedUntil, p.warp));
      players.push({ name, home: this.gate.insideOf(p), json: entry(name, p.stamp, fields), due: p.fresh || fields !== p.sentKey || p.slot === turn });
      p.sentKey = fields;
    }
    // Cars, horses and strongmen: when their driver or rider sent something new, when they changed, in their turn.
    const things = { c: [], h: [], k: [], e: [], b: [], z: [] };
    const sent = new Map();
    const add = (list, key, slot, fields, json, fresh, home = null) => {
      things[list].push({ json, home, key, due: fresh || fields !== this.sent.get(key) || slot % KEYFRAME === turn });
      sent.set(key, fields);
    };
    Object.values(this.cars).forEach((c, i) => {
      const f = JSON.stringify(carFields(c));
      add('c', `c${c.id}`, i, f, entry(c.id, this.carAt[c.id] ?? 0, f), !!this.players.get(c.driver)?.fresh, this.homeOf('car', c));
    });
    for (const h of this.horses) {
      const f = JSON.stringify(horseFields(h));
      add('h', `h${h.i}`, h.i + 5, f, entry(h.i, this.horseAt[h.i], f), !!this.players.get(h.rider)?.fresh, this.homeOf('horse', h));
    }
    Object.values(this.bikes).forEach((k, i) => {
      const f = JSON.stringify(bikeFields(k));
      add('k', `k${k.id}`, i + 9, f, entry(k.id, this.bikeAt[k.id] ?? 0, f), !!this.players.get(k.rider)?.fresh, this.homeOf('bike', k));
    });
    [...this.helis.machines.values()].forEach((h, i) => {
      const f = JSON.stringify(heliFields(h));
      add('e', `e${h.id}`, i + 13, f, entry(h.id, this.helis.at[h.id] ?? 0, f), !!this.players.get(h.seats[0])?.fresh, this.homeOf('heli', h));
    });
    // The strongmen every other tick (ten a second is plenty for their walk), keeping what was sent until then.
    const brutes = turn % 2 === 0;
    for (const c of this.clowns.values()) {
      if (!c.brain) continue;
      const key = `b${c.id}`;
      const json = JSON.stringify(bruteEntry(c.id, c.brain));
      const home = this.homeOf('brute', c.brain);
      if (brutes) add('b', key, c.id * 2, json, json, false, home);
      else {
        things.b.push({ json, home, key, due: false }); // only for a page that just connected
        if (this.sent.has(key)) sent.set(key, this.sent.get(key));
      }
    }
    // The zombies of the Zombies game the same way, with the strongmen's ticks (each a line of about 30 bytes).
    const zombies = this.modes.state.kind === 'zombies' ? this.modes.state.z.entries() : null;
    for (const e of zombies ?? []) {
      const key = `z${e[0]}`;
      const json = JSON.stringify(e);
      const home = this.homeOf('zombie', e);
      if (brutes) add('z', key, e[0] * 2, json, json, false, home);
      else {
        things.z.push({ json, home, key, due: false });
        if (this.sent.has(key)) sent.set(key, this.sent.get(key));
      }
    }
    this.sent = sent;
    for (const p of this.players.values()) p.fresh = false;

    // `was`: what this page had out of sight until now (back in sight: sent whole at once, wherever it is in its turn).
    const join = (list, all, sees = null, was = null) => list.filter((e) => (all || e.due || was?.has(e.key)) && (!sees || !e.home || sees(e.home))).map((e) => e.json).join(',');
    const part = (k, text) => (text ? `,"${k}":[${text}]` : '');
    // The strongmen's list goes with every other tick even when empty: one left out of it stood still. The zombies' too, while the game runs.
    const rest = (all, sees = null, was = null) => part('c', join(things.c, all, sees, was)) + part('h', join(things.h, all, sees, was)) + part('k', join(things.k, all, sees, was)) + part('e', join(things.e, all, sees, was)) + (brutes || all ? `,"b":[${join(things.b, all, sees, was)}]` : '')
      + (zombies && (brutes || all) ? `,"z":[${join(things.z, all, sees, was)}]` : '');
    // Inside a home (homeGate.hides): only for those with its right. Shared when nothing is inside one, as before.
    const inside = players.some((e) => e.home) || Object.values(things).some((list) => list.some((e) => e.home));
    const changed = rest(false);
    let everything = null;
    let shared = null; // every thing's key this tick while none is inside a home: what each page on the shared lists has (hadThings)
    for (const [name, p] of this.audience()) { // the watch views too, as a page without any home's right
      // One page's part guarded on its own: a throw in it (its view, its socket) costs that page this tick, never the
      // others theirs. Its next tick is a full one; failing for STUCK_MS in a row, it is closed and connects again fresh.
      let failed = false;
      try {
        if (p.ws.readyState !== p.ws.OPEN) continue;
        if (backlog(p, name, now) !== 'send') continue; // behind on a slow link: no tick now, a full one once it caught up (server/backpressure.mjs)
        const all = p.full;
        const resync = p.resync; // that full tick: the page still holds what it had
        p.full = p.resync = false;
        if (!inside && !p.unseen?.size && !p.unseenThings?.size) {
          // Nothing inside any home, nothing out of this page's sight: the shared lists, as before the homes hid anything.
          const others = players.filter((e) => e.name !== name && (all || e.due)).map((e) => e.json).join(',');
          if (all) everything ??= rest(true);
          const tick = `{"t":"s","st":${st}${part('p', others)}${all ? everything : changed}}`;
          monitor.out(tick.length);
          metrics.out(tick.length);
          p.ws.send(tick);
          p.hadThings = (shared ??= new Set(Object.values(things).flatMap((list) => list.map((e) => e.key)))); // it has every thing of this tick (nothing is inside a home)
          continue;
        }
        const may = new Map();
        const sees = (home) => (may.has(home) ? may.get(home) : may.set(home, this.gate.may(p, home)).get(home));
        // The players out of sight now: those newly so are named once (`o`: the page takes their figure away, they
        // vanish at the door); one back in sight is sent whole at once, wherever it is in its turn.
        const unseen = new Set(players.filter((e) => e.name !== name && e.home && !sees(e.home)).map((e) => e.name));
        const was = p.unseen ?? new Set();
        const gone = [...unseen].filter((n) => !was.has(n));
        p.unseen = unseen;
        const others = players.filter((e) => e.name !== name && !unseen.has(e.name) && (all || e.due || was.has(e.name))).map((e) => e.json).join(',');
        if (all) everything ??= rest(true);
        // The things out of sight now, the same way: those newly so in `g` by list (the page takes them away).
        // Only things it had (seen in its last tick: a figure spawned inside a home it never saw is never named).
        const wasThings = p.unseenThings ?? new Set();
        // Only what this page itself was last sent (never another page's view: a thing inside a home it may not see is never
        // named to it). A page back from a skip (resync) has what it had before it.
        const had = all && !resync ? new Set() : (p.hadThings ?? new Set());
        const hadNow = new Set();
        const unseenThings = new Set();
        const goneThings = {};
        for (const [k, list] of Object.entries(things)) {
          for (const e of list) {
            if (!e.home || sees(e.home)) {
              hadNow.add(e.key);
              continue;
            }
            unseenThings.add(e.key);
            if (!wasThings.has(e.key) && had.has(e.key)) (goneThings[k] ??= []).push(JSON.parse(e.json)[0]);
          }
        }
        p.unseenThings = unseenThings;
        p.hadThings = hadNow;
        const own = inside || wasThings.size ? rest(all, sees, wasThings) : all ? everything : changed;
        const g = Object.keys(goneThings).length ? `,"g":${JSON.stringify(goneThings)}` : '';
        const tick = `{"t":"s","st":${st}${part('p', others)}${own}${gone.length ? `,"o":${JSON.stringify(gone)}` : ''}${g}}`;
        monitor.out(tick.length);
        metrics.out(tick.length);
        p.ws.send(tick);
      } catch (e) {
        failed = true;
        fault('tick.snapshot.page', e, { username: name });
        p.full = p.resync = true;
        if (!p.snapFail || now - p.snapAt > GAP_MS) p.snapFail = now; // a run only while the ticks come (guard.mjs GAP_MS)
        p.snapAt = now;
        if (now - p.snapFail >= STUCK_MS) {
          p.snapFail = 0;
          console.error(JSON.stringify({ event: 'stuck', what: 'tick.snapshot.page', username: name }));
          try {
            p.ws.close(SLOW_CLOSE, 'Starting over');
          } catch {
            // a socket that won't close is ended below
          }
          p.ws.terminate?.();
        }
      } finally {
        if (!failed) p.snapFail = 0;
      }
    }
  }

  /**
   * Every two seconds a ping to each page, carrying the last time there and back for it
   * to show, and the time (the page's src/net/serverTime.ts). The answer counts only for the ping asked (a random number), once: a page can't make its
   * time look shorter, and unasked answers are dropped. A page that sent nothing for SILENT_MS is let
   * go (its 'close' frees what it held); it connects again when it wakes up, back where it was.
   */
  pings() {
    const t = mono();
    for (const p of [...this.players.values(), ...this.watchers]) {
      if (t - p.heard > SILENT_MS) {
        p.ws.terminate();
        continue;
      }
      if (t < p.pingNext) continue;
      p.pingNext = t + PING_MS;
      p.pingN = randomInt(1, 2 ** 31);
      p.pingAt = t;
      this.send(p.ws, { t: 'ping', n: p.pingN, rtt: p.rtt, at: Date.now() });
    }
  }

  /** A player's time there and back (ms, smoothed) for the admin's live view; null before the first answer or for an old page. */
  pingOf(name) {
    const r = this.players.get(name)?.rttAvg;
    return typeof r === 'number' ? Math.round(r) : null;
  }

  /** A player's connection this evening for the host (server/linkQuality.mjs link): round trip, jitter, missed pings, reconnects. */
  link(name) {
    return links.link(name);
  }

  /** Add to someone's totals for the leaderboard (kept in the database): accounts and the admin (Yoshi, 7 and 8 Nov 2026). */
  stats(name, add) {
    if (!onBoard(this.roles.get(name))) return;
    this.auth.store.addStats(name, add).catch((e) => console.error('stats failed', String(e)));
  }

  /**
   * A Zombies game at `place` is over (server/zombies.mjs over, never a chosen wave): for each account in
   * it, the wave reached and the zombies they beat, kept when it beats their best there (the board).
   */
  zombieRun(place, names, wave, beaten) {
    for (const name of names) {
      // A guest still here: the run waits a while for an account made from this same session (server/keepRun.mjs).
      const p = this.players.get(name);
      if (this.roles.get(name) === 'guest' && p?.role === 'guest') this.hub?.guestRuns?.offer(p.key, { place, wave, kills: beaten[name] ?? 0, team: names.length });
      if (!onBoard(this.roles.get(name))) continue;
      this.auth.store.saveZombieRun(name, place, wave, beaten[name] ?? 0, names.length)
        .then((better) => better && this.hub?.scored())
        .catch((e) => console.error('zombie run failed', String(e)));
    }
  }

  /** A party game won (server/host.mjs gameOver: hide and seek, tag, the treasure hunt, the teams): one more win for each account in `winners`. */
  partyWon(kind, winners) {
    for (const name of new Set(winners)) {
      if (typeof name !== 'string' || !onBoard(this.roles.get(name))) continue;
      this.auth.store?.addGameWin?.(name, kind)
        ?.then((added) => added && this.hub?.scored())
        .catch((e) => console.error('game win failed', String(e)));
    }
  }

  send(ws, msg) {
    if (ws.readyState !== ws.OPEN) return;
    const data = JSON.stringify(msg);
    monitor.out(data.length);
    metrics.out(data.length);
    ws.send(data);
  }

  broadcast(msg, except) {
    const data = JSON.stringify(msg);
    let n = 0;
    for (const [name, p] of this.players) if (name !== except && p.ws.readyState === p.ws.OPEN) (p.ws.send(data), n++);
    for (const w of this.watchers) if (w.ws.readyState === w.ws.OPEN) (w.ws.send(data), n++); // the admin's watch views (src/watch.ts)
    monitor.out(data.length, n);
    metrics.out(data.length, n);
  }

  /**
   * `fn` (a game's start, its round change, a Stop: every player placed and told at once) with every page's socket
   * corked: the same messages in the same order, written once per socket as `fn` ends, not one write each (with 30
   * players a thousand writes, some 20 ms on Windows). Its result.
   */
  corked(fn) {
    const socks = [...this.players.values(), ...this.watchers].map((p) => p.ws?._socket).filter((s) => s && !s.destroyed && s.cork);
    for (const s of socks) s.cork();
    try {
      return fn();
    } finally {
      for (const s of socks) s.uncork();
    }
  }
}
