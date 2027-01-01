import * as THREE from 'three';
import { BOARD_NEAR, BOARD_S } from './world/carBoard';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { gradedOutput, gradeShade, warmOutput } from './grade';
import { BloomPass } from './bloom';
import { VolumeLightPass } from './volumeLightPass';
import { MotionBlurPass } from './motionBlurPass';
import { rideFrame, ridesNear } from './rideFrames';
import { LazyAOPass, LazySMAAPass } from './lazyPasses';
import { SamplesPass } from './samplesPass';
import { setSoftCuts } from './world/softCut';
import { SceneComposer } from './sceneComposer';
import { Sharpness, type Size } from './sharpness';
import { ChipClock } from './chipClock';
import { AimAssist } from './controls/aimAssist';
import { NO_INPUT } from './controls/input';
import { onPadLabels } from './controls/padFamily';
import { timeFrames } from './frameTest';
import { BUDGET_MS, FAR_PHONE, gpuName, guessFromName, keepAuto, keepSize, lastAuto, lastSize, loadMode, mostDots, ORDER, pickQuality, PRESETS, resamples, samplesFit, saveMode, startQuality, type Mode, type Preset, type Quality } from './graphics';
import { phone } from './device'; // a phone or tablet (src/device.ts)
import { HEIGHT as BODY_HEIGHT, Player, STEP_UP } from './player';
import { Hud } from './ui/hud';
import { READ } from './ui/bigLine';
import { Speedometer } from './ui/speedometer';
import { HorseBreath } from './ui/horseBreath';
import { SEAT_WAIT_MS, SeatAsk, SeatClock, seatStep, Sunk } from './carSeat';
import { HeliPilot, heliView } from './heliPilot';
import { pavePads } from './world/heliPads';
import { heliModel, setHeliDetail } from './world/heli';
import { fillScreen, input, joinPending, me, menu, onAccount, onSession, sessionAccount, sessionAdmin, setAccount, startIntent, startName } from './start';
import { TouchControls } from './controls/touch';
import { Games, type ModeView } from './ui/games';
import { FlagHud } from './ui/flagHud';
import { FlagWorld } from './world/flags';
import { FlagRacks } from './world/flagRack';
import { AssaultCamp, type SupplyAim } from './world/assaultCamp';
import { WAIT_OF } from '../shared/assaultFields.mjs';
import { FLAG_COLORS, fieldEdge, fieldOf, vehicleTeam } from '../shared/flagFields.mjs';
import { CLOWN_DEFAULTS, Clowns, KINDS, type Kind } from './world/clowns';
import { bruteDamage, hurtBy } from '../shared/brutes.mjs';
import { prepareShotRaycasts } from './world/shotRaycast';
import { PUSH, Zombies } from './world/zombies';
import { partyPeople } from './world/partyPeople';
import { Villagers } from './world/villagers';
import { FootballGround } from './world/footballGround';
import { FootballLife } from './world/footballLife';
import { Christmas } from './world/christmas';
import { dayNow, fakeDay, leafYear, marketNow, seasonNow } from './world/season';
import { Sinterklaas } from './world/sinterklaas';
import { Santa, SANTA_VIEW } from './world/santa';
import { SintMaarten } from './world/sintmaarten';
import { TownBoard } from './world/townBoard';
import { BIG as BIG_ZOMBIE, bigOf, Horde, houseAreas, makeNav, waveKind } from '../shared/zombies.mjs';
import { crewsOf } from '../shared/crews.mjs';
import { Loot, LOOT } from '../shared/loot.mjs';
import { Stall, stallBox, stallSpot, type StallKind } from '../shared/stall.mjs';
import type { LootKind } from '../shared/loot.mjs';
import { Rewards } from './world/rewards';
import WEAPON_SPECS from '../shared/weapons.json';
import { Horses } from './world/horses';
import { HorseCam } from './world/horseCam';
import { FootCam, type OnFoot } from './world/footCam';
import { HorseFeel } from './world/horseFeel';
import { HorseCall } from './world/horseCall';
import { PILLION } from '../shared/horseCall.mjs';
import { Bikes } from './world/bike';
import { AdminPanel } from './ui/admin';
import { Chat } from './ui/chat';
import { Combat } from './ui/combat';
import { Leaderboard } from './ui/leaderboard';
import { Minimap, type Blip, type Shape } from './ui/minimap';
import { ASK_AFTER, FeedbackCard } from './ui/feedback';
import { HomeCodeCard } from './ui/homeCode';
import { gunInHand, startingWeapons } from '../shared/loadout.mjs';
import { HomeLocks } from './world/homeLocks';
import { barrierHeights, findHome, homeAt, inEndGarden, pieceHomeAt } from '../shared/homes.mjs';
import { ControlsCard } from './ui/controlsCard';
import { curtainDown, curtainTried, curtainUp } from './ui/curtain';
import type { ThingsBoard } from './ui/thingsBoard';
import type { CharacterPanel } from './ui/character';
import { FIRST, lookCode } from '../shared/look.mjs';
import { myLook, onMyLook, setMyLook } from './myLook';
import type { ReportPanel } from './ui/report';
import { watchFaults } from './ui/faultReport';
import { tellFault } from './tellFault';
import { buildOnce } from './buildOnce';
import { errorLog, FrameLog, grabFrame, watchErrors } from './ui/reportLog';
import { FirstSteps, drawStep, type Step } from './ui/firstSteps';
import spawns from '../shared/spawns.json';

/** The spawn points round the house (the bungalow's are for its team in the teams game). */
const HOUSE_SPAWNS = spawns.flatMap((s, i) => (s.team === 'house' ? [i] : []));
/** Those out of doors: alone the house is shut, so you come back in the street or the garden. */
const OUTSIDE_SPAWNS = HOUSE_SPAWNS.filter((i) => spawns[i].outside);
import { api, errorText, Net, type Me, type Rules, type ServerMsg } from './net/client';
import { Rooms } from './ui/rooms';
import { DuelLine } from './ui/duelLine';
import { beatenBanner, BigLine, waveBanner } from './ui/zombieLine';
import { MatchCalls } from './ui/matchCalls';
import { PadNav } from './ui/padNav';
import { StallChip } from './ui/stall';
import { PolicePage } from './world/police';
import { MarketStall } from './world/stall';
import { Avatars, officerShaders } from './net/avatars';
import { limpWorld, type Blow } from './net/limp';
import type { Body } from './net/swat';
import { NOTICE, setFigureDetail, setTeamGlow, shadowStandIn } from './net/swat';
import { Parachutes } from './world/parachutes';
import { DropView } from './world/dropView';
import { CarCrashes } from './world/carCrashes';
import { CarJacks } from './world/carJack';
import { CarPeople } from './world/carPeople';
import { QUAD_BOARD_S, QuadPeople } from './world/quadPeople';
import { SPOTS } from './world/riderEyes';
import type { CarCockpit } from './world/carCockpit';
import type { HeliCockpit } from './world/heliCockpit';
import { isStreet, StreetRide } from './streetRide';
import { warmStreet } from './world/streetCar';
import { STREET_KINDS } from '../shared/streetCars.mjs';
import type { StreetNear } from './world/traffic';
import { HeliPeople } from './world/heliPeople';
import { DROP, dropFrom, dropSize, dropStart, HOME_DROP } from '../shared/parachute.mjs';
import { FALL, fallCost, hardFall, softness } from '../shared/falls.mjs';
import { soak } from '../shared/hearts.mjs';
import { WALK } from '../shared/pace.mjs';
import { HARDCORE } from '../shared/hardcore.mjs';
import { HeartHunt } from './hearts';
import { netClock } from './net/track';
import { ServerTime } from './net/serverTime';
import { everyPicture, runSteps } from './net/steps';
import { HeardSteps } from './net/heardSteps';
import { linkMode } from './net/linkMode';
import { PROTO, readBike, readBrute, readCar, readHeli, readHorse, readPlayer, readZombie, type Tick } from '../shared/wire.mjs';
import { sound } from './sound';
import { music } from './music';
import { act, readyBody, saddled, setOff, takeOff, touchDown } from './bodySound';
import { hands, prepare, ready } from './handlingSound';
import { creaks, doorFar, doorLoud, doorParts, doorWorks } from './world/doorSound';
import { footstep, handhold, snowy, surfaceOf, underFoot } from './footsteps';
import { PlayTower, TOWER } from './world/playground';
import { creak, SlideSound } from './world/playgroundSound';
import { DropSound } from './world/dropSound';
import { towerPrompt } from './world/playgroundHint';
import { Roofs } from './roofs/roofs';
import { SettingsPanel, type Settings } from './settings';
import { ownKeysPanel } from './ui/ownKeysPanel';
import { SPECS, Weapon, type WeaponId } from './weapon';
import { GUN_PAINT, paintball, setPaintball, weaponName as shownWeapon } from './paintball';
import { PartTwo } from './partTwo';
import { VILLAGER_HIT_MAX, VILLAGER_HIT_MS, VILLAGER_PAINT_S, VILLAGER_SHOT_MAX } from '../shared/villagers.mjs';
import { Decals } from './world/decals';
import { Effects, type Spot } from './world/effects';
import { BlastLight } from './world/blastLight';
import { teamMatch, VehicleWear } from './world/vehicleWear';
import { clearPaint, figurePaint, gunOf, gunSplat, paintColour, paintCount, paintFromAt, paintFromShot, type ShotScene } from './world/paintOn';
import { splatSound } from './world/splats';
import { GRENADE, Grenades } from './world/grenades';
import { Pickups } from './world/pickups';
import { powerLeft } from './world/power';
import { Goals } from './world/goals';
import { Jumping } from './world/jumping';
import { jumpLamps, jumpSolids, worn as jumpWorn } from './world/jumpPlace';
import { Cats } from './world/cats';
import { Car, carWithin, placedSpec, PLACED_MAX, setCarDetail, type CarState } from './world/car';
import { WheelFx } from './world/wheelFx';
import { carLights } from './world/carLights';
import { skidMarks } from './world/skidMarks';
import { boxesOverlap, boxPoints, clearOfPortals, indoorName, indoorRings, makeIndoors } from '../shared/parking.mjs';
import CARS from '../shared/car.json';
import { hedgeCardMesh } from './world/hedgeCards';
import { buildTile, dipMesh, onTreesLeftOut, setTreeDetail, treeKey, treesLeftOut, waterMesh } from './world/surroundings';
import { neverCards, treesByDate, treesMayPaint, unpaintedOut } from './world/leafCards';
import { FLOAT, setWaterDetail, waterLevel, wetGround } from './world/water';
import { poolStep } from './world/poolWater';
import { poolCuts, poolDips } from './world/poolGround';
import { buildHorizon } from './world/horizon';
import { FarTrees, patchFarLand, setArea as setFarArea } from './world/farLand';
import { patchMeadowLook } from './world/meadowLook';
import { setWoodDetail } from './world/forestFloor';
import { modelRelief, modelTint } from './world/modelTints';
import { churchBrick } from './world/churchBrick';
import { brickSurface, setBrickDetail } from './world/brickSurface';
import { setSkyLight, useSkyGrid } from './world/skyLit';
import { forecourt } from './world/forecourt';
import { wearLonePatches, weatherYards } from './world/yards';
import { detailModelPaving, detailPaving, pavingMeshes, planPaving, usePavingPlan } from './world/pavingDetail';
import { Undergrowth } from './world/undergrowth';
import { Nursery } from './world/nursery';
import { BankPlants } from './world/bankPlants';
import { GrassTufts } from './world/grassTufts';
import { HostNotice } from './ui/hostNotice';
import { Objective } from './ui/objective';
import { ResultsPanel } from './ui/results';
import { GroundShade, grassWinter } from './world/groundShade';
import { castLayers, SunShadow } from './world/sunShadow';
import { groundPiece, groundPieceCoarse, groundPieces, groundSkirt, pieceOf, PIECE, terrain, type GroundCuts } from './world/terrain';
import { houseIndex } from './world/houseIndex';
import { behind } from './world/behindWalls';
import { Hidden, leaveOut } from './world/hidden';
import { lessWalk } from './world/lessWalk';
import { CAST_LAYER, SHADOW_LAYER, splitTiles, Tiles } from './world/tiles';
import { Furnishing, buildFixtures, footprint, type Piece } from './world/furnishing';
import { AloneFurniture } from './world/furnitureStore';
import { findThing, thingNames, type Thing } from './spawn';
import { Doors, glassMat } from './world/doors';
import { Glass } from './world/glass';
import { BaubleBreak } from './world/baubleBreak';
import { curtainNight, Curtains } from './world/curtains';
import { World } from './world/collision';
import { environment, loadEnvironment } from './world/environment';
import { churchBed, foldedPlants } from './world/churchBed';
import { ownPlants } from './world/frontGardens';
import { house, type DipSpec, type Prism, type Ring, type VillageData } from './world/houseData';
import { loadProps } from './world/props';
import { blockMaterial, buildHouseMeshes, claimCovers, grassMaterial, groundFamilies, ownBrick, prepareClippedHedges, setAnisotropy, surfaceMaterial, tintedMaterial } from './world/houseMeshes';
import { useStreaks } from './world/rainStreaks';
import { patchFields } from './world/fields';
import { addDiag, startDiag } from './ui/diag';
import { IndoorLight } from './world/indoorLight';
import { toneExposed } from './world/figureTone';
import { gunIndoors } from './world/gunSurface';
import { Weather } from './world/weather';
import { noonSun, wallNoon } from './world/wallDusk';
import { wind } from './world/wind';
import { Torch } from './world/torch';
import { compileWaiting, lowVariants, programsBuilt, shadowSpares } from './world/warmShaders';
import { blankets } from './world/snowBlanket';
import { snowFine, snowOnModel } from './world/snowCover';
import { SnowPrints, takesSnow } from './world/snowPrints';
import { marketFeet } from './world/marketFeet';
import { snowTracks } from './world/snowTracks';
import { Acoustics, acoustics } from './world/acoustics';
import { MoodAdmin, moodNotice } from './ui/moodAdmin';
import { Portals } from './world/portals';
import { TravelPanel } from './ui/travel';
import { PlacesList } from './ui/places';
import { destination, DESTINATIONS, findPlace, fold, foundLine, placeLines, portalsOwn, type Destination } from './places';
import { BigMap, type Mark } from './ui/bigmap';
import { pressOnce } from './controls/pressOnce';
import { key } from './shortcuts';
import { atHand } from './useKey';
import { typing } from './keys';
import { route, streetAt } from './ui/route';
import { setHomeClock } from './world/homeClock';
import { HomeLife } from './world/homeLife';
import { Football } from './world/football';
import { Smoke } from './world/smoke';
import type { VillageSmoke } from './world/villageSmoke';
import { LOOT_LABELS, Tactics } from './ui/tactics';
import { ZombieWaveControl } from './ui/zombieWave';
import { chooseSoloWave, soloRecord } from './ui/soloWave';
import { HomeStreet, withoutModelled } from './world/homeStreet';
import { aroundLawn, FIELD_GARDEN, fieldHouse } from './world/fieldHouse';
import { buildRoadDetail, buildRoadDetailSoon, roadPaint, withRoadDetail } from './world/roadDetail';
import { weatherModelStreet, weatherStreets } from './world/streetSurface';
import { villagePlots } from './world/villagePlots';
import { withoutLandmarks } from './world/withoutLandmarks';
import { gardenProps } from './world/gardenProps';
import { TOY_PLACES } from './toys/places';
import { tidyPaving } from './world/pavingTidy';
import { Streets } from './world/plots';
import { streetBeds, streetHeight, streetRuns, pavedEdges, vergedRuns } from './world/roadDetail';
import { laid, Roads } from './world/roadFeel';
import { RoadLife } from './world/roadLife';
import { LooseMovers } from './world/looseMovers';
import { looseProps } from './world/looseProps';
import { RotorWash } from './world/rotorWash';
import { Tread } from './world/tread';
import { TreadSheen } from './world/treadSheen';
import { Treaders } from './world/treaders';
import { Crash } from './world/crash';
import { Breakage } from './world/breakage';
import { CarWear } from './world/carDamage';
import { TyreSpray } from './world/tyreSpray';
import { clearCovers, clearFences, clearOpenGround, cutBlocks, cutOut, fitStreetModel, loadStreetModel } from './world/streetModel';
import { TrunkBlocks } from './world/trunkBlocks';
import { SPIRIT, SpiritFight, spiritDev } from './world/spiritFight';
import { render as spiritSound } from './world/spiritSound';
import { boxAround, RoofField } from './world/roofField';
import { addModelRoofs, privateHomes, villageRoofs } from './world/modelRoofs';
import { type TreeSpot, zombieTrunks } from '../shared/trees.mjs';
import { claimModelGround, claimModelGroundSoon } from './world/modelGround';
import { GroundCutter, releaseGroundClaims } from './world/groundCutter';
import { bakeLight, bakeShaders, setBakeDetail, sunWithoutBake } from './world/bakedLight';
import { setWindowDetail, setWindowNight } from './world/windows';
import { setRoofDetail } from './world/roofRelief';
import { wet, WetMirror, wetOnModel } from './world/wetGround';
import { glass as glassLook, GlassProbe, glassOnModel } from './world/glassLook';
import { leafyGreens } from './world/greenLeaves';
import { switchedOff, trackVillageHouse, VILLAGE_HOUSES } from './world/villageHouses';
import { darkBacks } from './world/wallBacks';
import { mood } from './world/mood';
import { Uplights } from './world/uplights';
import { ownLamps } from './world/lampLight';
import { FineParts } from './world/fineParts';
import { noGlare } from './world/noGlare';
import { ChurchLights } from './world/churchLights';
import { loadWalkIn, type WalkIn } from './world/walkIn';
import { isKeetPane, keetDoorway, keetForZombies, KeetLife, keetRooms, loadKeet } from './world/keet';
import { CafeRooms, SPARRENHOF } from './world/cafeRooms';
import { keetCafe } from './world/keetRooms';
import { ChurchRooms } from './world/churchRooms';
import { ChurchLife } from './world/churchLife';
import { cornerRooms } from './world/cornerCafe';
import { LAN_HALL } from './world/lanHall';
import { LanNear } from './world/lanNear';
import { inside as insideRing } from './world/houseKeys';
import { Insides, type InsidePack } from './world/insides';
import { CAR_REACH, CAR_SLOW, findPortal, PORTALS, portalNear, REACH, type Portal } from '../shared/portals.mjs';
import { noShoot } from '../shared/zones.mjs';
import { loadBounds, type Bounds } from '../shared/bounds.mjs';
import { arenaEdge, arenaHome, arenaOf, arenaSpots, portalOf, villageGround, type Arena } from '../shared/arenas.mjs';
import BOUNDS from '../shared/bounds.json';
import CHURCH_DATA from '../shared/church.json';
import CHURCH_GROUND from './data/church_ground.json';
import { churchPrisms, makeChurch } from '../shared/church.mjs';
import CAFE_DATA from '../shared/sparrenhof.json';
import CORNER_DATA from '../shared/corner_cafe.json';
import HALL_DATA from '../shared/lan_hall.json';
import HUTS_DATA from '../shared/tree_huts.json';
import { cafePrisms, makeCafe } from '../shared/sparrenhof.mjs';
import { cornerPrisms, makeCornerCafe } from '../shared/cornerCafe.mjs';
import { HALL_PANES, hallPrisms, hallShutPrisms, makeLanHall } from '../shared/lanHall.mjs';
import { ownBlocks, solidBlocks } from '../shared/solidBlocks.mjs';
import { carName, doorName, isGuard, isOfficerName, lang, num, onLang, placeName, playerName, portalName, serverText, setLang, t, whoName } from './i18n';
import { seat, tellHost } from './seat';
import { ViewGlide } from './viewGlide';
import { motionStrength } from './viewMotion';
import { CamWeight, sway, SWAY_MOST } from './camWeight';
import { filmed } from './net/seeThrough';
import { NameSight } from './net/nameSight';
import { passing, seen } from './blows';
import { afterInView, inView, soon } from './pause';
import { drawAhead } from './world/drawAhead';
import { chipDone, gather, pace, playBegins, restWith, StartWarm, type ChipQueue } from './startWarm';
import { onWatch, watch } from './watch';
import { WatchView } from './ui/watchView';

// The world. This module is fetched and run on the first start (src/start.ts, the page's entry,
// with the start screen): before that the page has loaded no texture, model, sky or sound.
const canvas = document.getElementById('view') as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
// three asks the graphics driver for a shader's error log the first time each one is used, and the driver makes
// the page wait for the answer: 5 to 31 ms a shader on this PC, also for shaders compiled in the background long
// before. A dozen of them fell in the first second of play (the stutter while you drop in). Only while developing,
// and with ?diag in the address (the panel for a phone that draws black): a broken shader then says why.
renderer.debug.checkShaderErrors = import.meta.env.DEV || new URLSearchParams(location.search).has('diag');
// Render at normal resolution even on high-DPI laptop screens: the extra
// pixels cost more frame time than they add on a mid-range GPU.
renderer.setPixelRatio(1);
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.9;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
// A device that runs out of graphics memory drops the 3D view and the screen goes black: say so.
canvas.addEventListener('webglcontextlost', () => {
  const note = document.createElement('div');
  note.className = 'context-lost';
  note.textContent = t('ctx.lost');
  document.body.append(note);
});

const scene = new THREE.Scene();
const walk = lessWalk(scene); // the places of what is hidden or stands still aren't worked out anew for every picture (world/lessWalk.ts)
const camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.05, 2000);
// three draws a render's shadow maps with the light counts of the scene's render before it (WebGLRenderer.render: the
// shadow maps come before the render's own lights are counted), and those counts are part of a shader's key. After a
// helper picture of the scene through a camera that sees no lights (the grass's relief: world/grassTufts.ts, the dusk
// shade) the next frame so looked for every shadow shader under another key, and built what it did not find inside
// the frame: the page stopped 1 to 3 s at the first figure drawn in such a frame (measured, 20 Dec 2026). Before each
// render of the scene its lights are counted for that render's own camera (a compile of nothing: no shader is built,
// nothing is drawn), so the shadow shaders have one key. Not for a render inside another: the
// count would empty the outer render's lists.
const NOTHING = new THREE.Object3D();
let sceneRenders = 0;
/** What lays out only what is in view, told the camera before each drawing of the scene through it. */
const pickers: ((through: THREE.Camera) => void)[] = [];
/** What stands behind the houses isn't drawn, nor what is too small to see (world/hidden.ts); from the moment you play, so the start draws everything once. */
let hidden: Hidden | null = null;
const canvasSize = new THREE.Vector2();
/** Of the trees, hedges and posts only those a picture takes in (world/tiles.ts): yours, a reflection, or any other, all of them. */
const pickCopies = (through: THREE.Camera): void => {
  if (through === camera) tiles.look(through, behind.walls);
  else if (through.userData.reflects) tiles.mirror(through, behind.walls);
  else tiles.drawAll();
};
/** The cameras the scene is being drawn through, one inside the other. */
const drawing: THREE.Camera[] = [];
scene.onBeforeRender = (_renderer, _scene, through) => {
  if (sceneRenders++ === 0) walk.lights(() => renderer.compile(NOTHING, through, scene));
  drawing.push(through);
  hidden?.look(through, renderer.getRenderTarget()?.height ?? renderer.getDrawingBufferSize(canvasSize).y);
  pickCopies(through);
  for (const pick of pickers) pick(through);
};
scene.onAfterRender = () => {
  sceneRenders = Math.max(0, sceneRenders - 1);
  drawing.pop();
  hidden?.done();
  if (drawing.length) for (const pick of [pickCopies, ...pickers]) pick(drawing[drawing.length - 1]);
  else tiles.lookAll();
};
startDiag(renderer, scene, () => quality); // only with ?diag in the address
scene.environmentIntensity = 0.9;

// The sun: sharp shadows. Its direction is set from the sky photo once that loads.
const center = new THREE.Vector3(4.5, 0, 3);
const sun = new THREE.DirectionalLight('#fff1de', 3.2);
sun.target.position.copy(center);
sun.position.copy(center).add(new THREE.Vector3(30, 40, 40));
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
const sc = sun.shadow.camera;
sc.left = sc.bottom = -17;
sc.right = sc.top = 17;
sc.near = 5;
sc.far = 140;
sun.shadow.bias = -0.0003;
sun.shadow.normalBias = 0.025;
castLayers(renderer, [SHADOW_LAYER, CAST_LAYER]); // the shadow-only stand-ins (world/tiles.ts): the near trees' lighter crowns, trunks, posts
scene.add(sun, sun.target);
// Where its shadow map lies: on the house (Low), or following the eye (Medium and up; world/sunShadow.ts).
const sunShadow = new SunShadow(sun, center, renderer);
scene.add(sunShadow.far, sunShadow.far.target); // the far shadow map's light, right after the sun (light 1)
// The photographed sky is empty below the horizon, so add the light that
// bounces off the ground and floors (it is what lights ceilings).
const hemi = new THREE.HemisphereLight('#dfe9f5', '#b9a487', 0.9);
scene.add(hemi);
const indoorLight = new IndoorLight(hemi, scene); // warmer and stronger indoors
const wantedSun = new THREE.Vector3(...((house.sun?.dir as [number, number, number]) ?? [0.55, 0.32, 0.77]));
const environmentReady = loadEnvironment(renderer, scene, sun, wantedSun);
// Loading, shown on the start button that was picked: textures and sky first (to 80%), then the
// graphics test. Once it is done, play begins (menu.ready).
let loadShare = 0;
function loading(share: number, text?: () => string): void {
  if (worldReady) return; // the last part has a bar of its own (getReady), the village's models no longer move it
  loadShare = Math.max(loadShare, share);
  menu.progress(loadShare * WORLD_SHARE, text);
}
/** The world itself fills the bar to here; getting everything else ready (src/startWarm.ts) the rest. */
const WORLD_SHARE = 0.75;
function getReady(share: number, text?: () => string): void {
  menu.progress(WORLD_SHARE + (1 - WORLD_SHARE) * Math.min(1, share), text, 'warm');
}
/** About when the start was clicked (this file is fetched then): a phone waits for the rest until a minute after it. */
const clickedAt = performance.now();
/** At most this long (ms) for everything else once the world is in (src/startWarm.ts); then play begins and it goes on. */
const START_WAIT = 20000;
// The server takes a 'spawn' (the start place, the drop) in the first 90 s after joining, and later from whoever hasn't
// taken a step yet (server/game.mjs starting).
const PHONE_WAIT = 60000;
restWith(soon); // the jobs before play go on in a hidden tab (src/pause.ts)
const warm = new StartWarm();
/** In the warm-up's views where you stand on the ground: the gun in your hands drawn too. */
let warmGun = false;
/** A Zombies start's game has begun (the villagers stay off until then, and are not loaded for it). */
let zombiesBegan = false;
let worldReady = false;
function loaded(): void {
  if (worldReady) return; // the time limit, and Auto chosen again later in the settings, come here too
  worldReady = true;
  void menu.started.then(readyToPlay); // the world may be in before the player has chosen (src/start.ts headStart)
}
/** The world is in and the start button pressed: the rest, then play. */
function readyToPlay(): void {
  // Where to start, picked on the start screen (src/start.ts): the main house as ever, or another
  // portal place, arrived at as through its portal. The village's places wait for the village.
  const at = startPlace();
  // Zombies picked on the start screen (alone or a room): on the ground at its place, no drop and no start place for
  // the server to drop you at either (Yoshi, 7 Nov 2026: no parachute in Zombies). The game puts you at its start.
  const zombiesStart = startIntent.zombies !== null;
  const begin = () => {
    if (menu.hold(begin)) return; // the way to the village still shows: play begins from its button (ui/waitStep.ts)
    if (!phone) curtainDown();
    if (at) {
      arrive(at, null);
      if (!zombiesStart) {
        if (!me && rules.parachute !== false) beginDrop(); // alone: by parachute (together the server says so, see 'spawn')
        // In multiplayer the server is told: now if its welcome came already (it usually does), or when it comes.
        if (welcomed) net.send({ t: 'spawn', to: at.id });
        else spawnPending = at;
      }
    } else if (!zombiesStart && rules.parachute !== false) {
      // The house's start by parachute too (Yoshi), down the lane onto it: alone now, together when the server says so.
      if (!me) beginDrop(HOME_DROP);
      if (welcomed) net.send({ t: 'spawn', to: 'home' });
      else spawnPending = 'home';
    }
    getReady(1);
    setTimeout(() => {
      prepaint(false);
      menu.ready(); // the bar full for a moment, then play
      playBegun();
      // In a drop once you lie on the wind (the first moment stands upright in the air); Zombies alone once you are at its place.
      setTimeout(curtainUp, player.chute !== null ? 320 : zombiesStart ? 450 : 60);
    }, 150);
  };
  // Everything else first, then a few frames drawn from where play begins, whatever the start (getEverythingReady).
  prepaint(true);
  void getEverythingReady(at, zombiesStart).catch((e) => tellFault('getting ready failed', e)).then(begin);
  setTimeout(() => rules.parachute !== false && void parachutes.load(), 1200); // and the parachute, if the start didn't bring it in
}
/**
 * Until play: the HUD and the controls card drawn unseen behind the start screen (style.css, body.prepaint), inert so
 * nothing in them takes a click or the focus. Their first drawing made the browser build GPU programs (the card's soft
 * shadow, the HUD's icons) while the GPU process waited: 15 to 90 ms, in the first frames of play.
 */
function prepaint(on: boolean): void {
  document.body.classList.toggle('prepaint', on);
  for (const id of ['hud', 'controls-card']) $(id).inert = on;
  controlsCard.prepaint(menu.startingMode, weapon.enabled, on);
  hud.prepaint(on, t('place.outside'));
  if (on && !phone) curtainTried();
  helis.prepaint(on); // and the helicopter's instruments (src/heliPilot.ts)
}
/** What the start waits for besides the world itself, each asked for once: on a computer as this file comes in (`early`). A job that fails counts as done. */
let besides: Promise<unknown>[] | null = null;
const besidesWorld = (): Promise<unknown>[] => (besides ??= [
  loadVillage().then(() => villageAfter),
  life.load(precompile), // the gardens' things, birds and the mower
  heliModel(), // the helicopter's model: the machine shows only once it is in (world/heli.ts)
  heliCabinIn(), // its cabin's shaders with the world's; its file comes as you come near one
  startCountryside(),
  // The leaf cards' pictures, when the preset asks for them (world/leafCards.ts).
  treesMayPaint(renderer, (textures) => {
    for (const t of textures) renderer.initTexture(t);
    return precompile(scene);
  }, pace),
].map((job) => job.catch(() => undefined)));
/** And the people, for a start that shows them (not Zombies). */
let people: Promise<unknown>[] | null = null;
const folk = (): Promise<unknown>[] => (people ??= [
  villagers.preloadAll(),
  seasonNow().sinterklaas ? sinterklaas.prepare() : Promise.resolve(),
  seasonNow().santa ? santa.prepare() : Promise.resolve(),
].map((job) => (job as Promise<unknown>).catch(() => undefined)));
/**
 * Before play begins, at every start (Yoshi, 14 Nov 2026: "take a bit longer to load but have a smooth start instead";
 * src/startWarm.ts): the village and what comes with it (the road's life, the town board, the shot index, the map's
 * village), the gardens' and the countryside's life, the parachute, the villagers and in his days Sinterklaas, the leaf
 * cards' pictures; then the scene's shaders once more (for the preset picked: nothing new if the same), and frames drawn
 * behind the start screen from where play begins, so their first use and the textures' uploads are paid there. At most
 * START_WAIT once the world is in (a phone: until PHONE_WAIT after the click); then play begins and the rest goes on.
 */
async function getEverythingReady(at: Portal | null, zombiesStart: boolean): Promise<void> {
  const now = performance.now();
  const until = now + (phone ? Math.max(START_WAIT, PHONE_WAIT - (now - clickedAt)) : START_WAIT);
  const drop = !zombiesStart && rules.parachute !== false && !watch;
  const text = () => t(village === 'ready' ? 'load.ready' : 'load.progress');
  getReady(0, text);
  performance.mark('briel:ready'); // the world is in; then 'briel:warm' and 'briel:play' (tools/dev/loadtime.mjs prints the three parts)
  await gather([...besidesWorld(), drop ? parachutes.load() : null, ...(zombiesStart ? [] : folk())], until, (share) => getReady(share * 0.85, text));
  // A start at a village place waits for the village itself whatever the time (its blocks, ponds and portals): only
  // the rest has the limit. A village that fails says so (loadVillage), and play begins at the place without it.
  if (at?.village) await loadVillage().catch(() => undefined);
  helis.warm(true); // the helicopter's rotor blur and far copy are compiled too, and its instruments laid out (src/heliPilot.ts)
  grassTufts.warm(renderer, scene.fog); // the pictures of the ground the grass stands on, for all that can come into them
  weather.nightReady(); // the stars and the moon: made now, they are compiled with the rest, not as the first night falls
  // The walls' shadow pictures' shaders too: the noon ones are made as play begins (world/wallDusk.ts warm).
  await Promise.race([Promise.all([precompile(scene), wallNoon.warm(renderer, scene)]), new Promise((r) => setTimeout(r, Math.max(0, until - performance.now())))]);
  await firstDrawings(() => performance.now() >= until); // what came in with the village
  // Every caster drawn once into the sun's maps from the day's sun (world/sunShadow.ts), unless the start's time is up.
  if (performance.now() < until) {
    sunShadow.warm(renderer, scene, camera);
    // The chip is at those maps for seconds: waited for with the page going on, or the next thing that asks the chip a
    // question (the first warm-up frame's first new shader) stops the page until it is done (src/startWarm.ts).
    await Promise.race([chipDone(renderer.getContext() as unknown as ChipQueue), new Promise((r) => setTimeout(r, Math.max(0, until - performance.now())))]);
  }
  helis.warm(false);
  performance.mark('briel:warm');
  warmingUp();
  if (!menu.onStartScreen || performance.now() >= until) {
    warm.hold(() => player.update(0, NO_INPUT, camera)); // no warm-up, but the camera where play begins (see below)
    performance.mark('briel:play');
    return;
  }
  // The warm-up: where play begins, at eye height, four ways round; then the drop's first view, your figure under its
  // parachute filmed from behind (world/dropView.ts), so their shaders and their shadows' are used once too.
  const keep = { x: player.x, z: player.z, feet: player.feet, yaw: player.yaw, pitch: player.pitch };
  const [x, z, yaw] = at ? at.out : drop ? [HOME_DROP.x, HOME_DROP.z, HOME_DROP.yaw] : [keep.x, keep.z, keep.yaw];
  const feet = at || drop ? groundY(x, z) : keep.feet;
  // Where the warm-up last put you: anything else that places you meanwhile (the server: a refused start place, a
  // respawn) stops the warm-up, and its place is kept.
  let placed: { x: number; z: number; feet: number } | null = null;
  let movedAway = false;
  const elsewhere = () => !!placed && (Math.abs(player.x - placed.x) > 1e-3 || Math.abs(player.z - placed.z) > 1e-3 || Math.abs(player.feet - placed.feet) > 1e-3);
  const ours = (put: () => void) => () => {
    if (movedAway || elsewhere()) {
      movedAway = true;
      warm.cancel();
      return;
    }
    put();
    placed = { x: player.x, z: player.z, feet: player.feet };
  };
  const views = [0, 1, 2, 3].map((k) => ours(() => {
    warmGun = true;
    player.place(x, z, feet, yaw + (k * Math.PI) / 2, 0);
    player.update(0, NO_INPUT, camera);
  }));
  // Santa's square in his days, on Medium and up: his fur's and his sleigh's shaders used once (world/santaTeam.ts).
  if (!phone && quality !== 'low' && !zombiesStart && seasonNow().santa) {
    views.push(ours(() => {
      player.place(SANTA_VIEW.x, SANTA_VIEW.z, groundY(SANTA_VIEW.x, SANTA_VIEW.z), SANTA_VIEW.yaw, -0.1);
      player.update(0, NO_INPUT, camera);
    }));
  }
  if (drop) {
    let dropping = false;
    // From your eyes as the drop begins, then from behind as it goes on.
    for (const behind of [false, true]) {
      views.push(ours(() => {
        warmGun = false;
        if (!dropping) {
          dropping = true;
          player.place(x, z, feet, yaw, 0);
          beginDrop(at ? undefined : HOME_DROP); // as play will begin (begin in loaded): the clock stands still behind the start screen
        }
        player.update(0, NO_INPUT, camera);
        if (behind) dropView.update(5, camera, player, parachutes.has('', ownFigure));
      }));
    }
    // Under the open canopy where the drop comes down (hands off it glides about 1.2 m for each metre it sinks) and 40 m
    // over the helicopter's pad (a jump from it), from behind and looking ahead and down as the canopy's view does: your
    // figure and the ground round there in the sun's shadow map, whose programs a drop or a jump otherwise builds in play.
    // Only the views that build one (measured): 19 m up on Medium and over (the figure enters the map from about 27 m),
    // 6 m on Low (from 9 m: its map is smaller); the pad on Medium and Low.
    const pad = helis.machines[0]?.park;
    const under: [number, number, number, number][] = [quality === 'low' ? 6 : 19].map((up) => [x + Math.sin(yaw) * up * 1.2, z + Math.cos(yaw) * up * 1.2, up, yaw]);
    if (pad && quality !== 'high' && quality !== 'ultra') under.push([pad.x, pad.z, 40, pad.yaw]);
    for (const [ux, uz, up, uyaw] of under) {
      views.push(ours(() => {
        player.place(ux, uz, groundY(ux, uz) + up, uyaw, -0.32);
        Object.assign(player, { chute: 8, canopy: 4 });
        player.update(0, NO_INPUT, camera);
        dropView.update(5, camera, player, parachutes.has('', ownFigure));
      }));
    }
  }
  villagers.warming(true, new THREE.Vector3(x + Math.sin(yaw) * 3, feet, z + Math.cos(yaw) * 3)); // one of the people near the eye
  goals.warming(true); // the routes' rings drawn once too (world/goals.ts)
  carPeople.warming(true); // and your figure seated, with the lighter glass (world/carPeople.ts)
  heliPeople.warming(true); // and as the helicopter's pilot (world/heliPeople.ts)
  helis.warm(true); // and the helicopter with its blur, blades and far copy, its shadows' programs too (src/heliPilot.ts)
  // What those four brought out has its shaders built now, beside the page's work: a shader first met inside a frame
  // stops the page until the chip has done all of that frame before it (measured: 4.8 s for one pane of glass).
  await Promise.race([Promise.all([precompile(scene), precompileShadows()]), new Promise((r) => setTimeout(r, Math.max(0, until - performance.now())))]);
  await firstDrawings(() => performance.now() >= until);
  try {
    await warm.frames(views, renderer.info, () => glassProbe.midSet, until, (done) => getReady(0.85 + (0.15 * done) / views.length, () => t('load.ready')));
    if (!phone) await warm.calm(views, until); // the driver's freezes pass behind the start screen (src/startWarm.ts)
  } finally {
    villagers.warming(false);
    goals.warming(false);
    carPeople.warming(false);
    heliPeople.warming(false);
    helis.warm(false);
    // Back as it was: the camera in your eyes (as the drop begins), the warm-up's parachute taken away (given no figure,
    // world/parachutes.ts lets it go) and you where you stood, unless something else placed you meanwhile. Play begins
    // from there (begin in loaded).
    warmGun = false;
    if (elsewhere()) movedAway = true;
    dropView.update(60, camera, { ...keep, chute: null, canopy: null, air: 0, steer: 0 }, false);
    parachutes.fly('', myChute, null, myColour(), false, false, 0, 0, camera.position, 0);
    if (!movedAway) player.place(keep.x, keep.z, keep.feet, keep.yaw, keep.pitch);
    player.update(0, NO_INPUT, camera);
    // Until play begins, the camera stays where play begins (in your eyes, as begin places you), not on the house.
    warm.hold(() => player.update(0, NO_INPUT, camera), !phone);
    performance.mark('briel:play');
  }
}
/**
 * Auto's test of the presets is under way (autoDetect): it puts you at its views and back, so play never begins under it.
 * It stops by itself after TEST_LONG (pickQuality `late`); one that hangs is given up (testDropped).
 */
let testing = false;
let testDropped = false;
const TEST_LONG = 9000;
// Never keep the player waiting forever; of a tab in view: none begins play unseen (src/pause.ts). Counted from the start
// button: the world loads from before it, and a player who took their time there had play begin in the middle of the test.
// 45 s: a slow computer's shaders take more than the 25 s this was, and play began without them.
void menu.started.then(() =>
  afterInView(45000, () => {
    testDropped = testing;
    loaded();
  }),
);
/** The start place picked on the start screen (the church by default), or null for the main house, where the world itself starts. */
let spawnPending: Portal | 'home' | null = null; // sent with the server's welcome: a start place, or the house's start by parachute
let welcomed = false; // the server's welcome has come (a start place can be sent straight away)
function startPlace(): Portal | null {
  let id = (document.getElementById('spawn') as HTMLSelectElement | null)?.value ?? 'church'; // the church square unless picked otherwise (Yoshi)
  try {
    id = localStorage.getItem('briel.spawn') ?? id;
  } catch {
    // storage blocked: the select's value
  }
  if (startIntent.place) id = startIntent.place; // Zombies picked on the start screen: its place (src/start.ts)
  return id === 'house' ? null : PORTALS.find((p) => p.id === id) ?? null;
}
THREE.DefaultLoadingManager.onProgress = (_url, done, total) => loading((done / Math.max(1, total)) * 0.8, () => t('load.progress'));
const texturesReady = new Promise<void>((resolve) => {
  THREE.DefaultLoadingManager.onLoad = () => resolve();
});
THREE.DefaultLoadingManager.itemStart('main'); // until this file is through: its pauses (breathe) would let the first few pictures count as all
/**
 * A pause in this file's own work, so the page answers while it loads (src/ui/waitStep.ts): in one go it stood still for
 * 1.3 s. Only up to the ring's tiles below: what comes after hooks into the page, all at once.
 */
let worked = performance.now();
const breathe = async (): Promise<void> => {
  if (performance.now() - worked < 50) return;
  await soon();
  worked = performance.now();
};

// Grass on the relief (world/terrain.ts), textured at real size (UVs in metres): the grid in
// pieces of 400 m (what is behind the camera is left out), the dips cut out of it, and a skirt
// beyond the grid out to 3 km.
if (phone) neverCards(); // a phone never shows the leaf-card trees: none are built (world/leafCards.ts)
const grassMat = grassMaterial(renderer);
// A little behind in depth: a field or yard a few millimetres above it would flicker with it far off.
grassMat.polygonOffset = true;
grassMat.polygonOffsetFactor = 2;
grassMat.polygonOffsetUnits = 2;
const poolHoles = poolCuts(house.surroundings?.prisms ?? [], house.groundCuts?.cells); // under the gardens' swimming pools (world/poolGround.ts)
const groundCuts: GroundCuts = { cells: [...(house.groundCuts?.cells ?? []), ...poolHoles.cells], tris: [...(house.groundCuts?.tris ?? []), ...poolHoles.tris] };
const grass = new THREE.Group();
/** Each piece of the ground: drawn in full near the eye, its coarse version (16 m squares) when all of it is further than GROUND_FAR. */
const groundMeshes = new Map<string, { near: THREE.Mesh; far: THREE.Mesh; box: THREE.Box3 }>();
const GROUND_FAR = 250;
/** (Re)make one piece of the ground, with the cuts known now. */
function layGround(pi: number, pj: number, geometry = groundPiece(house.ground, groundCuts, pi, pj)): void {
  const old = groundMeshes.get(`${pi},${pj}`);
  if (old) {
    grass.remove(old.near, old.far);
    old.near.geometry.dispose();
    old.far.geometry.dispose();
  }
  const cx = terrain.x0 + (pi + 0.5) * PIECE * terrain.step;
  const cz = terrain.z0 + (pj + 0.5) * PIECE * terrain.step;
  geometry.translate(-cx, 0, -cz);
  const pieces = [geometry, groundPieceCoarse(house.ground, pi, pj, cx, cz)].map((g) => {
    const mesh = new THREE.Mesh(g, grassMat);
    mesh.position.set(cx, 0, cz);
    mesh.receiveShadow = true;
    mesh.userData.material = 'grass';
    mesh.renderOrder = 1; // after the fields, yards and floors on it: the hidden lawn under them isn't shaded first
    grass.add(mesh);
    return mesh;
  });
  geometry.computeBoundingBox();
  const box = geometry.boundingBox!.clone().translate(new THREE.Vector3(cx, 0, cz));
  pieces[1].visible = false;
  groundMeshes.set(`${pi},${pj}`, { near: pieces[0], far: pieces[1], box });
}
/** The near or the far version of each piece of the ground, by how far the eye is from its nearest point. */
function groundDetail(eye: THREE.Vector3): void {
  for (const g of groundMeshes.values()) {
    const near = g.box.distanceToPoint(eye) < GROUND_FAR;
    g.near.visible = near;
    g.far.visible = !near;
  }
}
{
  const [pnx, pnz] = groundPieces();
  for (let pj = 0; pj < pnz; pj++) {
    for (let pi = 0; pi < pnx; pi++) layGround(pi, pj);
    await breathe();
  }
  const skirt = new THREE.Mesh(groundSkirt(house.ground), grassMat);
  skirt.receiveShadow = true;
  skirt.userData.material = 'grass';
  skirt.renderOrder = 1;
  grass.add(skirt);
}
scene.add(grass);
function addDips(dips: DipSpec[]): void {
  for (const d of dips) {
    scene.add(dipMesh(d, house.ground, grassMat));
    const water = waterMesh(d, house.ground);
    if (water) scene.add(water);
  }
}
addDips(house.dips ?? []);
await breathe();

// The house, the bungalow and the garden, in one group that is hidden from far off (the village).
const home = new THREE.Group();
scene.add(home);
// The blocks an inside stands in for (the solid slabs) are meshes of their own, hidden when the inside comes (world/insides.ts).
const built = buildHouseMeshes(house.prisms.filter((p) => p.k === undefined), renderer, true);
home.add(built.group);
const keyedMeshes = new Map<string, THREE.Object3D>(house.prisms.filter((p) => p.k !== undefined).map((p) => {
  const mesh = buildHouseMeshes([p], renderer, true).group;
  home.add(mesh);
  return [p.k!, mesh];
}));
const hedgeLeaves = hedgeCardMesh(house.prisms.filter((p) => p.m === 'hedge' && p.n !== 'shrub')); // the plot's hedges, on Medium and up
home.add(hedgeLeaves);
// The surroundings (Flemish open data: the neighbours' houses and roofs, roads, fields, hedges,
// trees) in tiles of 200 m (world/tiles.ts), each hidden beyond the draw distance: the ring's now,
// the village's once play has begun (loadVillage). The horizon moves with the eye.
const tiles = new Tiles();
tiles.sunFrom(sun.shadow.camera, sunShadow.far.shadow.camera);
const poles = [...(house.surroundings?.poles ?? [])];
// The weather and time of day (world/weather.ts): alone the settings' pick, together the admin's; lamps on these poles at night.
const weather = new Weather(renderer, scene, sun, indoorLight, environmentReady, poles, house.ground);
// The torch on your gun, on by itself in the dark (world/torch.ts): made now, before any shader is compiled. Not on phones.
const torch = phone ? null : new Torch(scene, () => (dropView.outside ? dropView.lamp(camera) : weapon.shotNear > 0 ? weapon.muzzlePoint() : null), (a, b) => world.clearance(a, b));
const detailAt: [number, number][] = [[4.45, -3]]; // trees get their full crowns within 160 m of these (and the village's landmarks)
const detail = (x: number, z: number) => detailAt.some(([cx, cz]) => Math.hypot(x - cx, z - cz) < 160);
// The houses round the two portals at home are our own models (world/homeStreet.ts): their open-data blocks aren't drawn.
const ringWorn = house.surroundings ? wearLonePatches(house.surroundings) : []; // light patches away from the buildings: worn ground (world/yards.ts)
const ringData = withoutModelled(house.surroundings ?? { roofs: [], trees: [] });
if (ringData.kept !== house.surroundings) ringData.kept.unfiltered = house.surroundings; // roofs look behind them there (world/roofPlan.ts)
const drawnRoofs = new RoofField(); // the roofs as the tiles draw them: the world's floor from above, solid under (world/roofField.ts)
const ringTile = ([key, t]: [string, Parameters<typeof buildTile>[0]]) => ({ key, pieces: buildTile(t, poles, renderer, house.ground, detail, drawnRoofs) });
const ringTiles = (s: typeof ringData.kept) => [...splitTiles(withRoadDetail(s))].map(ringTile);
// What the ring's tiles draw: without the farm tracks, which lie in it as worn ruts (Low on a phone keeps the plain strips).
const trackMod = phone ? null : await import('./world/farmTracks').catch(() => null);
const ringDrawn = { ...withRoadDetail(ringData.kept) };
const pavedStreets = new Streets([...streetRuns()]);
// The houses there get what the village's have: paths, drives, hedges and gardens, windows on bare walls (world/ringPlots.ts). Not on a phone.
const plotsMod = phone ? null : await import('./world/ringPlots').catch(() => null);
const ringPlots = (await plotsMod?.ringPlots(house, ringData.kept, ringDrawn, (x, z) => !!pavedStreets.at(x, z), breathe, ringWorn)) ?? null;
const ringRuts = trackMod?.takeRuts(ringDrawn) ?? [];
// The streets in detail (world/roadDetail.ts) in place of the plain road surface: the ring's now, the village's with it.
// One surface per spot (world/groundLayers.ts): the house's and the bungalow's own ground claimed first
// (world/modelGround.ts), then the ring's covers, then the streets built (cut under both) and the covers last.
await breathe();
claimModelGround([built.group], house.ground);
claimCovers(ringDrawn.prisms ?? [], house.ground);
await breathe();
const ringRoads = buildRoadDetail(false, renderer, house.ground);
const ring: ReturnType<typeof ringTiles> = [];
for (const one of splitTiles(ringDrawn)) {
  await breathe();
  ring.push(ringTile(one));
}
await breathe();
await tiles.addSetSoon(ring, true, breathe);
await tiles.addSetSoon(ringRoads.tiles, true, breathe);
const homeStreet = new HomeStreet(tiles, renderer, house.ground, ringData.removed, (s) => tiles.addSet(ringTiles(s), true));
/**
 * The houses at home's baked light and wear (world/bakedLight.ts), part of loading as the sky and the textures: their
 * materials change and compile behind the loading screen, before the graphics test measures a frame. Pages that
 * fail, or don't come within HOME_BAKE_MS, are left out: loading goes on and the houses keep real-time light.
 */
const HOME_BAKE_MS = 8000;
const homeBakeReady: Promise<void> = homeStreet.ready
  .then(() => {
    claimModelGround([homeStreet.group], house.ground); // their own surfaces one over another cut (world/modelGround.ts)
    const until = performance.now() + HOME_BAKE_MS;
    return Promise.race([bakeLight(homeStreet.group, renderer, until), new Promise<void>((r) => setTimeout(r, HOME_BAKE_MS))]);
  })
  .then(() => precompile(homeStreet.group))
  .then(() => undefined, () => undefined);
const horizon = buildHorizon(center, house.ground);
weather.horizon = horizon as THREE.Mesh; // fades into the weather's haze
scene.add(tiles.group, horizon);
walk.still(tiles.group);
// Shadows and soft corners on the ground of the whole neighbourhood, worked out once the sun's
// direction is known (the real-time sun shadow only covers the house).
const groundShade = new GroundShade(center, sunShadow.uniforms);
groundShade.apply(grassMat, 0.35, true);
// Farmland on the grass where the data has none: outside its area and beyond the draw distance (world/farLand.ts).
patchFarLand(grassMat, renderer, () => tiles.drawDistance);
patchMeadowLook(grassMat); // patches of drier and damper grass at the scale of a field (world/meadowLook.ts)
const farTrees = new FarTrees(renderer, house.ground); // and its tree lines stood up (Medium and up, applyQuality)
let trackAhead: ((x: number, z: number) => void) | null = null; // on a phone and Low: still to be laid
const trailMod = import('./world/trail').catch(() => null); // the track in the woods (world/trail.ts), laid with the village
/** The farm tracks' ruts in the ground's shading (the lawn beside them), a square of the map at a time. `all`: with those laid before. */
const layRuts = (ruts: typeof ringRuts, all = ruts) => {
  for (const some of trackMod?.bySquare(ruts) ?? []) {
    const lying = trackMod!.rutMesh(trackMod!.rutGeometry(some, (x, z) => house.ground + terrain.height(x, z), (x, z) => !!pavedStreets.at(x, z), all), groundShade, renderer);
    tiles.group.add(lying);
    tiles.track(lying, undefined, trackMod!.SEEN);
  }
};
layRuts(ringRuts);
if (trackMod) {
  // The jumping course's trodden grass, before and after each fence (world/jumpPlace.ts), in the same earth.
  const lying = trackMod.rutMesh(trackMod.patchGeometry(jumpWorn(), (x, z) => house.ground + terrain.height(x, z)), groundShade, renderer);
  tiles.group.add(lying);
  tiles.track(lying, undefined, trackMod.SEEN);
}
scene.add(farTrees.mesh);
groundShade.addGrass(aroundLawn(house.surroundings?.grass), ringPlots?.lawns); // the gardens' stripes and the meadows
groundShade.addGrass({ lawns: FIELD_GARDEN.lawns, meadows: [] });
/** The house on the field side of the main house, a model of its own (world/fieldHouse.ts): in before the ground round home is shaded. */
const fieldHouseReady = fieldHouse(loadModel, tiles, groundShade, house.ground).then(async (m) => (m && (await precompile(m)), m), () => null);
// The garden's own paths, drive and planted borders too (not the terraces: one is on the roof).
// The hard ones (all but the fields' soil and the borders' earth) take earth and green where they meet the grass; not the
// main house's own drive and paths, which are new: green blotches lay on them from edge to edge.
const softGround = new Set<THREE.Material>([blockMaterial('field_soil', renderer).material, surfaceMaterial('bed', renderer)]);
const newPaving = surfaceMaterial('paving', renderer);
for (const m of [...groundFamilies(renderer), ...(phone ? [] : [blockMaterial('bed_soil', renderer).material]), roadPaint, surfaceMaterial('paving', renderer), surfaceMaterial('bed', renderer)]) groundShade.apply(m as THREE.MeshStandardMaterial, 1, false, !softGround.has(m) && m !== newPaving, m === blockMaterial('gravel', renderer).material, softGround.has(m));
// The yards and gravel round the houses weathered, after the shading (world/yards.ts).
weatherYards(['pave_light', ...(phone ? ['pave_walk'] : []), 'gravel'].map((n) => blockMaterial(n, renderer).material as THREE.MeshStandardMaterial));
// The streets' own surfaces: patches, stains, silt and a shade for every paver (world/streetSurface.ts).
weatherStreets((name) => blockMaterial(name, renderer).material as THREE.MeshStandardMaterial);
// Ferns, brambles and shrubs on the woods' floor round the eye (world/undergrowth.ts), in the ground's shade.
const undergrowth = new Undergrowth(groundShade.uniforms);
undergrowth.addWoods(house.surroundings?.prisms, house.surroundings?.trees);
scene.add(undergrowth.group);
let frontPlants: typeof import('./world/frontPlants').frontPlants | null = null;
let schoolYard: typeof import('./world/schoolYard').schoolYard | null = null;
// The declared tree nurseries' young trees and shrubs, standing in the fields' rows (world/nursery.ts).
const nursery = new Nursery(groundShade.uniforms);
nursery.addFields(house.surroundings?.prisms, { dips: house.dips, lawns: house.surroundings?.grass?.lawns, trees: house.surroundings?.trees });
scene.add(nursery.group);
const bankPlants = new BankPlants(groundShade.uniforms); // reed, rushes and grass along the water (world/bankPlants.ts)
scene.add(bankPlants.group);
// Rush, tussocks, dead dock and molehills on the meadows (world/pasture.ts): only fetched on Medium and up.
let pasture: import('./world/pasture').Pasture | null = null;
let pastureJob: Promise<void> | null = null;
const meadowGround: import('./world/pasture').MeadowGround[] = phone ? [] : [{ ...house.surroundings, dips: house.dips }, { prisms: house.prisms, grass: { lawns: house.garden ? [{ p: [house.garden] }] : [] } }, { grass: { lawns: FIELD_GARDEN.lawns } }];
function showPasture(q: string): void {
  if (q !== 'low' && !phone) {
    pastureJob ??= import('./world/pasture').then((m) => {
      pasture = m.growPasture(meadowGround, (x, z) => house.ground + terrain.height(x, z), groundShade.uniforms);
      pasture.setQuality(quality, phone);
      scene.add(pasture.group);
    }, () => void (pastureJob = null)); // offline for a moment: the next change of preset tries again
  }
  pasture?.setQuality(q, phone);
}
// The fields' earth standing up round the eye (world/fieldGround.ts): only fetched on Medium and up.
let fieldGround: import('./world/fieldGround').FieldGround | null = null;
let fieldGroundJob: Promise<void> | null = null;
function showFieldGround(q: string): void {
  if (q !== 'low' && !phone) {
    fieldGroundJob ??= import('./world/fieldGround').then((m) => {
      fieldGround = new m.FieldGround(renderer, groundShade.uniforms);
      for (const piece of meadowGround) fieldGround.add(piece as Parameters<typeof fieldGround.add>[0]);
      fieldGround.setQuality(quality, phone);
      scene.add(fieldGround.group);
    }, () => void (fieldGroundJob = null));
  }
  fieldGround?.setQuality(q, phone);
}
// Blades of grass round the eye on Medium and up (world/grassTufts.ts).
const grassTufts = new GrassTufts(groundShade.uniforms, grassMat, () => [built.group, hedgeLeaves, doors.group, tiles.group, helis.pads], sunShadow.uniforms);
scene.add(grassTufts.group);
pickers.push((through) => grassTufts.look(through)); // no blades behind you (world/scatterCells.ts)
pickers.push((through) => frontPlants?.look(through)); // nor plants (world/inSight.ts)

/**
 * The trees and the grass by the date (world/season.ts leafYear): how far the crowns have turned and browned and how
 * many leaves have fallen (world/wind.ts, read by the leaf shaders; the far trees pick their pictures by it when they
 * are built), and the grass's winter: duller, darker and a little browner, the ground and the blades round the eye
 * alike so they stay one. Once at the start (the far trees are built after it); the dev build's fake day sets it again.
 */
function applyLeafYear(): void {
  const y = leafYear(dayNow());
  wind.setYear(y); // the crowns, the fields, the hedges and the low plants (world/wind.ts)
  treesByDate(); // no leaf cards on bare crowns, no bare twigs in full leaf (world/leafCards.ts)
  grassWinter.value = y.dull;
}
applyLeafYear();
// The fields' rows (world/fields.ts) from the start: their large shader is compiled while loading. Added when the
// countryside came, the fields waited for it, and the game stopped for up to two seconds just after it began.
patchFields(blockMaterial('field_soil', renderer).material as THREE.MeshStandardMaterial);
/** The light that knows what stands round it (Medium and up): before the first bake, which it reads. */
const skyGridReady = phone ? null : import('./world/skyLight').then((m) => useSkyGrid(m.skyLight)).catch(() => undefined); // the light that knows what stands round it (Medium and up)
/** The shading round the house: its shaders first, beside the page's work (the village is built meanwhile), then the bake. */
const homeShaded = Promise.all([environmentReady, homeStreet.ready, skyGridReady, fieldHouseReady]).then(async () => {
  const casters = [built.group, hedgeLeaves, doors.group, tiles.group];
  tiles.showAll();
  groundShade.warm(renderer, scene, sun, casters, house.ground);
  await programsBuilt(renderer, soon);
  tiles.showAll(); // the ring's tiles beyond the draw distance throw shadows too
  groundShade.bake(renderer, scene, sun, casters, house.ground);
});

// Post-processing: ambient occlusion darkens corners and contact areas the
// way real light does (computed at half resolution, which is hard to tell
// apart and far cheaper); SMAA smooths jagged edges; the output pass applies
// tone mapping and the colour grade (src/grade.ts).
// The scene has a target of its own, with several samples a pixel from Medium up (src/sceneComposer.ts).
const composer = new SceneComposer(renderer, window.innerWidth, window.innerHeight);
// Wet ground mirrors the street (world/wetGround.ts): its picture is drawn first, while it is wet, on Medium and up.
// Glass mirrors the street round the eye (world/glassLook.ts): one of its six views drawn a frame, Medium and up.
const notInGlass: THREE.Object3D[] = [camera, weather.rain.mesh, weather.snowfall.mesh];
const glassProbe = new GlassProbe(scene, camera, notInGlass);
composer.addPass(glassProbe);
const wetMirror = new WetMirror(scene, camera, [camera, weather.rain.mesh, weather.snowfall.mesh], house.ground);
composer.addPass(wetMirror);
wetMirror.paused = () => menu.open && !menu.onStartScreen; // behind the pause menu the puddles keep their last picture
glassProbe.sun = sun; // the light it was drawn in, to tell when to draw it again
glassProbe.views = seat?.views ?? watch?.views ?? 1; // the split screen's views each draw their own: rarely there
composer.addPass(new RenderPass(scene, camera));
const samplesPass = new SamplesPass(composer); // the extra samples made into one picture (src/samplesPass.ts)
composer.addPass(samplesPass);
// The ambient occlusion, High and Ultra (src/aoPass.ts): fetched, made and compiled the first time a preset asks for it.
const ao = new LazyAOPass(renderer, scene, camera, composer.scene);
composer.addPass(ao);
const volumeLight = new VolumeLightPass(renderer, scene, camera, sun, composer.scene.depthTexture!); // mist and sun shafts, High and Ultra (src/volumeLight.ts)
composer.addPass(volumeLight);
const motionBlur = new MotionBlurPass(renderer, camera, composer.scene.depthTexture!); // the road smears at speed, in a car or a helicopter, High and Ultra (src/motionBlur.ts)
composer.addPass(motionBlur);
const bloom = new BloomPass(); // the glow round bright light, Medium and up (src/bloom.ts)
composer.addPass(bloom);
/** The eyes that adjust to what you look at (src/eyes.ts), Medium and up: a part of its own, before the glow. */
let eyes: import('./eyes').EyePass | null = null;
const output = gradedOutput(bloom.output);
composer.addPass(output);
const smaa = new LazySMAAPass(renderer); // edge smoothing, Medium and up, as the ambient occlusion (src/lazyPasses.ts)
composer.addPass(smaa);

// Graphics quality: a preset sets resolution, soft shadows, sun shadow detail,
// edge smoothing and texture sharpness. On top of that, the resolution can dip
// to 75% for a moment when frames take too long.
const gpu = gpuName(renderer);
let mode: Mode = loadMode();
// A phone or tablet on Auto starts on Low and stays there: its chip is fast enough for more, but a higher preset's
// shadow maps, targets and sharper textures take more memory than its browser gives a page (an iPhone ended the page
// while it loaded, again and again, 21 Nov 2026). Choosing a preset by hand in the menu still works.
const autoTop: Quality = phone ? 'low' : 'ultra';
const autoGuess = (): Quality => ORDER[Math.min(ORDER.indexOf(guessFromName(gpu)), ORDER.indexOf(autoTop))];
let quality: Quality = startQuality(gpu, phone);
/**
 * High's and Ultra's sun shadow (world/sunShadow.ts CONTACT) is a ninth of every lit shader, and a browser keeps only so many
 * finished ones (web/leanThree.ts). So a computer that starts lower has them without. On Auto the first visit goes by the
 * chip's name and the next ones by what the test chose (graphics.ts lastAuto): a chip taken for High that lands on Medium
 * makes them once more, and then finds them again. A page that goes up to High keeps them so, its shadow's edges evenly
 * soft, until the next start: made in play they were 220 shaders at once, and stops of 10 s.
 */
const plainSun = phone || !PRESETS[quality].shadowContact;
sun.userData.plainShadow = plainSun;
// The houses' sashes, door mouldings, lamps and pipes near the eye (world/houseDetail.ts): fetched the first time Medium or up is on, never on a phone.
let houseDetail: import('./world/houseDetail').HouseDetail | null = null;
let houseDetailAsked = false;
/** The start's warm-up has begun (getEverythingReady): the page's own work is done, the chip's goes on. */
let warmingUp = () => {};
const warming = new Promise<void>((r) => (warmingUp = r));
let villageModelsIn: (models: THREE.Object3D[]) => void = () => undefined;
const villageModels = new Promise<THREE.Object3D[]>((resolve) => (villageModelsIn = resolve));
async function detailHouses(): Promise<void> {
  if (phone || houseDetailAsked || (import.meta.env.DEV && location.search.includes('nohousedetail'))) return;
  houseDetailAsked = true;
  // Read during the warm-up's frames, while the page waits for the chip: beside the village's building it took half a second of the start.
  const [{ houseDetail: made }, models] = await Promise.all([import('./world/houseDetail'), villageModels, homeStreet.ready, warming]);
  await made.prepare([...models, homeStreet.group], precompile);
  scene.add(made.group);
  houseDetail = made;
}
let preset: Preset = PRESETS[quality];
let dynScale = 1;
/**
 * A computer's picture is as sharp as its chip has time for (src/sharpness.ts), by the chip's own clock where the browser
 * has one. A phone or tablet, the split screen and the hall's screen keep the preset's dots, and dip under them (adaptQuality).
 */
const sharp = phone || seat || watch ? null : new Sharpness({
  draw: drawAt,
  ease: () => glassProbe.ease(), // fewer views a frame of the glass's picture of the street (world/glassLook.ts)
  unease: () => glassProbe.unease(),
  lower: lowerPreset,
  keep: (size) => keepSize(gpu, quality, size),
});
const chipClock = sharp && new ChipClock(renderer.getContext() as WebGL2RenderingContext);
const canResample = !!sharp && resamples(renderer);
/** What the scene is drawn at: times the window's own dots a side. */
const drawnScale = (): number => (sharp ? sharp.size.scale : preset.scale * dynScale);

/**
 * Resize everything to the window. The canvas keeps the preset's scale: a dip while frames run long changes only
 * what the scene is drawn into (rescale), stretched onto the canvas by the last pass. A new canvas size clears the
 * canvas, and on an iPhone that showed as a dark flicker in the sky whenever the resolution dipped or rose again.
 */
function resize(): void {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  if (sharp) return sharpen(sharp.size);
  renderer.setPixelRatio(preset.scale);
  renderer.setSize(window.innerWidth, window.innerHeight);
  rescale();
}

/** A computer: the sizes for this preset and window. `from`: begun at that size, or as near as they come; null: at the preset's own. */
function sharpen(from: Size | null): void {
  const { innerWidth: width, innerHeight: height, devicePixelRatio: ratio } = window;
  Object.assign(renderer.domElement.style, { width: `${width}px`, height: `${height}px` });
  sharp?.set({ own: { scale: preset.scale, samples: preset.samples }, width, height, ratio, most: mostDots(quality), resamples: canResample, falls: mode === 'auto' && quality !== 'low' }, from);
}

/** A computer: from the next picture on drawn at this size (src/sharpness.ts). The canvas has the preset's dots at least, and grows with a sharper picture. */
function drawAt(size: Size): void {
  const { innerWidth: w, innerHeight: h } = window, { width, height } = renderer.domElement;
  const scale = Math.max(preset.scale, size.scale);
  setSamples(size.samples);
  if (renderer.getPixelRatio() !== scale || width !== Math.floor(w * scale) || height !== Math.floor(h * scale)) renderer.setDrawingBufferSize(w, h, scale);
  rescale();
  chipClock?.forget();
}

/**
 * The scene's drawing resolution: the preset's, dipped while frames run long. In whole pixels, as the canvas is: a
 * window 747 high at 0.8 gave a canvas of 597 rows and a picture of 597.6, up to half a row apart where a step works
 * out its place from its size.
 */
function rescale(): void {
  const scale = drawnScale();
  const w = Math.floor(window.innerWidth * scale), h = Math.floor(window.innerHeight * scale);
  composer.setSize(w, h);
  const aoDiv = preset.ao === 'full' ? 1 : 2;
  ao.setSize(Math.ceil(w / aoDiv), Math.ceil(h / aoDiv));
}

/**
 * Before drawing: the sun's shadow map round the eye, or on the house (world/sunShadow.ts), and the tiles round
 * it drawn into it. The house's map isn't worked out far from the house (the village). Drawn once a frame: left
 * to three (autoUpdate), every draw of the scene in a frame drew it again, the ambient occlusion's too (High, Ultra).
 */
function placeShadow(): void {
  sunShadow.update(camera);
  tiles.shadowAt(sunShadow.middle.x, sunShadow.middle.z, sunShadow.follows);
  renderer.shadowMap.autoUpdate = false;
  if (sunShadow.farDue || (sunShadow.follows ? sunShadow.due : camera.position.distanceTo(center) < 250)) renderer.shadowMap.needsUpdate = true;
}

const tread = new Tread(); // plants that give way to whoever goes through them (world/tread.ts), wired further down
const snowPrints = new SnowPrints(scene, camera.position); // prints in the snow (world/snowPrints.ts), wired further down
/** Samples a pixel for the scene (0: one). On Low the chip's own plain mean of them: no pass over the whole screen there. */
function setSamples(n: number): void {
  const fine = n > 0 && quality !== 'low';
  if (fine && !samplesPass.enabled) samplesPass.warm(renderer);
  composer.samples = n;
  samplesPass.enabled = fine;
}

/** `from`: on a computer the picture begins this sharp (src/sharpness.ts), not with the preset's own dots. */
function applyQuality(q: Quality, from: Size | null = null): void {
  quality = q;
  preset = PRESETS[q];
  keetLife.setLights(!phone && q !== 'low'); // the café's two lights: Medium and up only (world/keet.ts)
  ao.setWanted(preset.ao !== 'off');
  smaa.setWanted(preset.smaa);
  if (!sharp) setSamples(phone ? 0 : preset.samples); // a computer's come with its size, below
  setSoftCuts(!phone && preset.samples > 0); // leaves' edges and wires, by the samples (world/softCut.ts)
  snowFine.value = phone || q === 'low' ? 0 : 1; // lying snow's dents and glints
  snowPrints.low = phone || q === 'low';
  blankets.on = !snowPrints.low;
  tread.on = !snowPrints.low;
  sun.castShadow = preset.shadowMap > 0;
  sun.shadow.radius = preset.shadowSoft; // softer edges on the bigger presets (graphics.ts)
  if (preset.shadowMap && sun.shadow.mapSize.x !== preset.shadowMap) {
    sun.shadow.mapSize.set(preset.shadowMap, preset.shadowMap);
    sun.shadow.map?.dispose();
    sun.shadow.map = null; // rebuilt at the new size on the next frame
    // Also away from the house, where the shadow isn't updated: without a map every surface that takes the
    // shadow drew nothing (Auto dropping a preset in the village emptied the screen).
    renderer.shadowMap.needsUpdate = true;
  }
  sunShadow.setup(preset.shadowReach, preset.shadowMap, phone ? 0 : preset.shadowFar, preset.shadowFarMap, preset.shadowFarEvery); // no far map on phones
  if (preset.shadowContact && !plainSun) sun.shadow.radius = sunShadow.contactRadius; // softer the further from what casts them
  placeShadow();
  bloom.setDivisor(preset.bloom);
  if (eyes) eyes.on = q !== 'low';
  volumeLight.setQuality(q, phone);
  motionBlur.setQuality(q, phone);
  setAnisotropy(preset.anisotropy);
  setBakeDetail(q !== 'low'); // the baked wear's fine pattern (world/bakedLight.ts)
  weather.setQuality(q, phone); // how many streaks of rain
  setWindowDetail(q !== 'low' && !phone); // rooms behind the village's windows (world/windows.ts)
  setRoofDetail(q !== 'low' && !phone); // the village's roof tiles in relief near the eye (world/roofRelief.ts)
  setBrickDetail(q !== 'low' && !phone); // the walls' mortar and a shade per brick (world/brickSurface.ts)
  ownBrick(q !== 'low' && !phone, renderer); // and the main house's (world/houseBrick.ts)
  setSkyLight(q !== 'low'); // the sky's light by what stands round a wall (world/skyLight.ts)
  setWaterDetail(q !== 'low' && !phone); // rain rings on the ponds (world/water.ts)
  wetMirror.fine = q !== 'low' && !phone; // wet streets mirror the scene, puddles ring (world/wetGround.ts)
  wet.fine.value = wetMirror.fine ? 1 : 0;
  wetMirror.scale = q === 'medium' || seat ? 4 : 2; // the puddles' picture at a quarter on Medium and in the split screen, else half
  glassProbe.fine = wetMirror.fine; // glass mirrors the street, rooms behind the models' windows (world/glassLook.ts)
  glassProbe.perFrame = q === 'ultra' ? 3 : q === 'high' ? 2 : 1; // views of the street's picture each frame: it keeps up
  glassLook.fine.value = wet.fine.value;
  if (q !== 'low') void detailHouses().catch(() => undefined); // the houses' small parts near the eye (world/houseDetail.ts)
  setTreeDetail(q !== 'low' && !phone); // the near trees' crowns and the trunks (world/surroundings.ts)
  homeStreet.setWires(q !== 'low' && !phone); // the orchard's and the meadow fence's wires (world/homeStreet.ts)
  setCarDetail(q !== 'low' && !phone); // the Teslas' clear-coated paint (world/car.ts)
  WheelFx.amount = q !== 'low' && !phone ? 1 : 0; // tyre smoke, dust and spray (world/wheelFx.ts)
  setFigureDetail(renderer, q === 'low' || phone); // the players' figures: their pictures, their lighter mesh from nearer (net/swat.ts)
  setHeliDetail(q === 'low' || phone); // the helicopter's simple copy from nearer (world/heli.ts)
  tiles.drawDistance = phone ? Math.min(FAR_PHONE, preset.far) : preset.far;
  undergrowth.setQuality(q, phone);
  nursery.setQuality(q, phone);
  bankPlants.setQuality(q, phone);
  showPasture(q);
  showFieldGround(q);
  farTrees.show(q !== 'low' && !phone); // the far land's trees: pictures of trees, fetched the first time
  setWoodDetail(q !== 'low' && !phone, renderer); // the woods' fallen leaves and sun flecks (world/forestFloor.ts)
  grassTufts.setQuality(q, phone);
  dynScale = 1;
  if (sharp) sharpen(from);
  else resize();
}
// The café's light (world/keet.ts): its two real lights are in the scene on Medium and up only (applyQuality), never on a phone.
const keetLife = new KeetLife(scene, indoorLight);
camera.aspect = window.innerWidth / window.innerHeight;
applyQuality(quality, lastSize(gpu, quality));
if (!phone) {
  void import('./eyes').then((m) => {
    eyes = new m.EyePass(() => composer.scene.depthTexture);
    eyes.on = quality !== 'low';
    eyes.warm(renderer);
    composer.insertPass(eyes, composer.passes.indexOf(bloom));
  }).catch(() => undefined); // without it one brightness for every view, as on Low
}
// A computer on Auto: the graphics test may try the presets with them, so they come now, while the world loads (src/lazyPasses.ts).
if (!phone && mode === 'auto') {
  ao.preload();
  smaa.preload();
}

let slowTime = 0;
let fastTime = 0;
/** Development only (briel.three.holdQuality): the preset and the resolution stay as they are, for measuring frame times */
let qualityHeld = false;
/** Seconds after play begins or resumes when the resolution is left alone: what comes into view loads then. */
const SETTLE = 4;
/** The page's own work on the last picture (ms): where everybody is, what is in view, telling the chip what to draw. */
let pageWork = 0;
/**
 * A computer on Auto steps down one preset at a time when frames run long in play (adaptQuality): Ultra, High, Medium,
 * Low. The step from Medium to Low changes the shaders of most of the world (about 157). So the first time a computer
 * wants to take it, it stays on Medium, asks for them a few at a time and waits until they are made; when its pictures are
 * still slow then, it goes. One that keeps its pace never asks. Until 27 Dec 2026 a start on Medium asked for them behind
 * the start screen: with Medium's own they are more than a browser keeps (web/leanThree.ts), so the next visit made most of
 * both again, and the chip was still at it as play began (stops of up to 14 s). And a slow computer, whose play begins
 * before Auto's test, never got them ahead: the step stopped it for 51 s. Not on a phone: it is on Low already.
 */
let lowWarmed = false;
/** adaptQuality leaves the quality alone: they are being asked for and made. After the asking at most so long (ms). */
let lowWarming = false;
const LOW_WARM_MOST = 30000;
/** Asks for the next few, and says whether there are more; null when there is nothing to ask for. */
let askLow: (() => boolean) | null = null;
/** Pictures drawn meanwhile. */
let lowPictures = 0;
/** Begins to ask for Low's shaders; false when that was done before. */
function warmLow(): boolean {
  if (phone || lowWarmed) return false;
  lowWarmed = lowWarming = true;
  const was = sharp?.size;
  askLow = lowVariants(renderer, scene, camera, (low) => applyQuality(low ? 'low' : 'medium', low ? null : was));
  return true;
}
/** Some of them at every third picture, before it is drawn (adaptQuality): the pictures go on, if slower. */
function moreOfLow(ask: () => boolean): void {
  if (quality !== 'medium') {
    askLow = null; // another preset chosen in the menu: from the beginning when Low is wanted again
    lowWarmed = lowWarming = false;
  } else if (++lowPictures % 3 === 0 && !ask()) {
    askLow = null;
    void programsBuilt(renderer, () => new Promise((r) => setTimeout(r, 100)), LOW_WARM_MOST).finally(() => (lowWarming = false));
  }
}
/** Auto, when pictures stay slow whatever their size: a preset lower, as sharp as before where that one can. */
function lowerPreset(): void {
  const next = ORDER[ORDER.indexOf(quality) - 1];
  if (next === 'low' && warmLow()) return; // its shaders first: asked again while the pictures stay slow
  applyQuality(next, sharp?.size);
  menu.setGraphics(mode, quality, gpu);
  if (sharp) keepAuto(gpu, quality, Infinity); // the next start, for a day, begins on it: it asks for no other shaders, and its test tries what is above
}
/**
 * During play: dip the resolution when frames run long; in Auto, drop a preset if that is not enough. A computer's
 * picture grows too, as far as its chip has time (src/sharpness.ts).
 * Called before the frame is drawn: a new size clears the canvas, and after drawing the page showed
 * through for a frame (a dark flash, two or three times while joining).
 */
function adaptQuality(took: number, now: number): void {
  if (askLow) moreOfLow(askLow);
  // The first seconds load and compile the world round you: hitches once, not a slow computer. (Held: a measurement's, below.)
  // Behind the big map the world isn't drawn, and a second without a picture was a hidden tab or a long stop.
  if (now - resumedAt < SETTLE * 1000 || lowWarming || qualityHeld || (sharp && (bigMap.open || took > 1))) {
    slowTime = fastTime = 0;
    sharp?.pause();
    return;
  }
  if (sharp) return sharp.tick(took * 1000, pageWork, chipClock!.read());
  const dt = Math.min(took, 0.05);
  if (dt > 1 / 52) slowTime += dt;
  else slowTime = Math.max(0, slowTime - dt);
  if (dt < 1 / 58) fastTime += dt;
  else fastTime = 0;
  if (slowTime > 0.6) {
    slowTime = 0;
    // Weak graphics are limited by pixels, so Low may dip further.
    const lowest = quality === 'low' ? 0.6 : 0.75;
    // First fewer views a frame of the glass's picture of the street (world/glassLook.ts), then the resolution.
    if (glassProbe.ease()) return;
    // Then the scene's extra samples (src/sceneComposer.ts), until a preset is chosen again: one hitch, not one each way.
    if (composer.samples) return setSamples(0);
    if (dynScale > lowest) {
      dynScale = Math.max(lowest, dynScale - 0.1);
      rescale();
    } else if (mode === 'auto' && quality !== 'low') lowerPreset();
  } else if (fastTime > 4 && dynScale < 1) {
    fastTime = 0;
    dynScale = Math.min(1, dynScale + 0.1);
    rescale();
  } else if (fastTime > 4 && glassProbe.unease()) fastTime = 0;
}

const churchAccess = makeChurch(CHURCH_DATA, house.ground + terrain.height(...CHURCH_DATA.origin as [number, number]));
const cafeAccess = makeCafe(CAFE_DATA, house.ground + terrain.height(...CAFE_DATA.origin as [number, number]), HUTS_DATA); // the café's blocks and stairs to its roofs, and the tree huts
const cornerAccess = makeCornerCafe(CORNER_DATA, house.ground + terrain.height(...CORNER_DATA.origin as [number, number])); // the café on the corner by the church (world/cornerCafe.ts)
const hallAccess = makeLanHall(HALL_DATA, house.ground + terrain.height(...HALL_DATA.origin as [number, number])); // the hall beside the school (world/lanHall.ts)
// The Sparrenhof's forecourt, terrace and café stand where the open data has wood: no ferns or logs on them, nor under the tree huts.
undergrowth.addBare([...cafeAccess.clear, ...cafeAccess.outlines, ...cafeAccess.huts.map((h) => h.footprint)].map((ring) => [ring as [number, number][]]));
const world = new World(house.prisms, house.ground, drawnRoofs);
const ringModelled = new Set(ringData.removed.prisms ?? []); // not drawn: our models round home stand for them
const ringWalked = (house.surroundings?.prisms ?? []).filter((p) => !ringPlots?.gone.has(p));
const ringFirst = world.addPrisms(ringWalked, (p) => ringModelled.has(p));
hidden = new Hidden(world.roofs, (x, z) => house.ground + terrain.height(x, z));
hidden.off = true;
leaveOut(renderer);
hidden.add(house.surroundings?.prisms ?? [], (p) => ringModelled.has(p));
world.addPrisms(homeStreet.blocks);
// Their roofs as drawn, once they are in (world/modelRoofs.ts); not over the main house or the bungalow.
void homeStreet.ready.then(() => addModelRoofs(world, [homeStreet.group], house.ground, privateHomes(house.prisms, house.surroundings?.roofs ?? [])));
void fieldHouseReady.then((m) => m && addModelRoofs(world, [m], house.ground));
world.addPrisms(ringRoads.blocks); // the pavements, a few centimetres up
world.addPrisms(ringPlots?.solid ?? []); // the gardens' hedges, walls and fences
const playTower = new PlayTower(TOWER, house.ground); // the school's play tower: its platform, ladder and slide (world/playground.ts)
world.addPrisms(playTower.prisms());
// A block for every drawn tree's trunk (world/trunkBlocks.ts): the ring's now, the village's and the street models' conifers when they come.
const trunkBlocks = new TrunkBlocks(world);
trunkBlocks.add([...(house.surroundings?.trees ?? []), ...(ringPlots?.trees ?? []), FIELD_GARDEN.trunk]);
const slideSound = new SlideSound();
const dropSound = new DropSound(); // the wind and the canopy in your own drop
world.setDips([...(house.dips ?? []), ...poolDips(house.surroundings?.prisms ?? [], house.ground)]);
bankPlants.addBodies(house.dips ?? [], world, house.surroundings?.grass?.lawns);
// The edge of the game (shared/bounds.json): round the built-up area, or round the two houses while a game in the house runs.
const edges = loadBounds(BOUNDS);
world.bounds = edges.map;
world.ceiling = edges.ceiling;
const player = new Player(world, house.spawn);
player.tower = playTower;
player.onRung = creak;
// Phones and tablets: touch controls (offered on any touch screen: src/start.ts).
const touch = new TouchControls();
document.getElementById('rotate-hint')!.before(touch.root);
input.touch = touch;
const hud = new Hud();
// The LAN night host's announcements and freeze (server/host.mjs, ui/hostNotice.ts).
const hostNotice = new HostNotice();
// Steal the flag's task line on the countdown card and its flag markers in the first seconds (ui/objective.ts).
const objective = new Objective(document.getElementById('host-bar'));
const resultsPanel = new ResultsPanel(); // a team game's results moment, once it is over (ui/results.ts)
// A view of the admin's watch page (src/watch.ts): the camera follows a player, their score in its tag.
const watchView = watch ? new WatchView() : null;
let watching = false;
onWatch((o) => watchView?.set(o.target, o.mode), () => welcomed && !net.ended && (net.switchTo(null), true)); // a player in a duel's room: this view connects there; never once the server ended it
let eveningTeam: keyof typeof EVENING_TEAMS | null = null;
const EVENING_TEAMS = { blue: 'eteam.blue', red: 'eteam.red', green: 'eteam.green', purple: 'eteam.purple' } as const;
const GAME_NAMES = { hide: 'game.hide', tag: 'game.tag', treasure: 'game.treasure', teams: 'game.teams', zombies: 'game.zombies', rooms: 'game.rooms', duel: 'game.duel', flag: 'game.flag', assault: 'game.assault' } as const;
const speedometer = new Speedometer(document.getElementById('hud')!);
const horseBreath = new HorseBreath(document.getElementById('hud')!); // the gallop's breath on horseback (ui/horseBreath.ts)
const doors = new Doors(house.doors, world, (name) => surfaceMaterial(name, renderer));
home.add(doors.group);
// The ground shading's shaders compile before its bake, in the background where the browser can (world/groundShade.ts warm).
groundShade.warm(renderer, scene, sun, [built.group, hedgeLeaves, doors.group, tiles.group], house.ground);
// Party games the admin starts (multiplayer): hide and seek, tag, treasure hunt.
const games = new Games();
scene.add(games.group);
const duelLine = new DuelLine(); // the host's Zombies duel, or Zombies in rooms: each room's wave (server/duel.mjs)
// Steal the flag (server/flags.mjs): its stands and flags in the world, its bar, flags and lines on screen.
const flagWorld = new FlagWorld();
scene.add(flagWorld.group);
const flagRacks = new FlagRacks(); // each team's bazooka rack (server/flagBazooka.mjs)
scene.add(flagRacks.group);
// Attack and defend (server/assault.mjs): the attackers' camp and the defenders' crates (world/assaultCamp.ts).
const assaultCamp = new AssaultCamp(world);
scene.add(assaultCamp.group);
games.flagHud = new FlagHud(document.getElementById('modebar')!);
loadProps(house.props ?? [], scene, world);
// Built-in furniture (it comes with a home's inside data): drawn like the other pieces, not movable.
const fixtures = buildFixtures(house.fixtures ?? [], world);
if (fixtures) home.add(fixtures);
scene.add(camera); // the weapon hangs off the camera
const weapon = new Weapon(camera, scene);
const glass = new Glass(built.panes, world, scene);
glass.add(doors.panes, (i, broken) => doors.setBroken(i, broken));
// The main house, the bungalow and the end house open only with their codes (src/world/homeLocks.ts): shut doors and panes, and a
// barrier the shape of each inside for walking. Panes of no home hold alone, as before.
const homeLocks = new HomeLocks({
  barrier: (key, ring, y0, y1) => world.setMoving(`home-${key}`, ring, ...barrierHeights(y0, y1, STEP_UP, BODY_HEIGHT), true), // the server's rule: the feet from y0 up to y1
  changed: () => doors.refresh(),
  relocked: () => (putOutside(), furnishing.redraw()),
}, house.prisms, house.doors);
doors.lockedHome = (id) => homeLocks.lockedOfDoor(id);
// The hall behind the school, which is a team's base: shut in Zombies and the games of two teams, for who stands outside it (the server's rule: shared/lanHall.mjs hallShutIn).
const hallShut = () => !!solo || games.zombies || games.flagOn || games.teamsOn;
doors.shutNow = (id) => hallAccess.outer.includes(id) && hallShut() && !hallAccess.contains(player.x, player.z);
// Curtains behind the panes of a home that is locked here: its inside isn't on this page, so the glass showed an empty box (world/curtains.ts).
const curtains = new Curtains(built.panes, (i) => homeLocks.homeOfPane(i), (id) => homeLocks.isOpen(id), (i) => doors.panes.has(i), scene);
let curtainsAt = -1e9;
doors.refresh();
glass.locked = (i) => {
  if (i >= HALL_PANES.glass) return true; // the hall beside the school: its panes never break (on the server neither)
  const home = homeLocks.homeOfPane(i);
  return home ? !homeLocks.isOpen(home) : !me && !isKeetPane(i) && !cafeAccess.publicPane(i) && !cornerAccess.publicPane(i); // the cafés' panes break alone as together (world/keet.ts, world/cafeRooms.ts)
};
const effects = new Effects(scene, new Decals(scene), (x, z, y) => world.groundAt(x, z, y, 0).y);
const blastLight = new BlastLight(scene, (x, z, y) => world.groundAt(x, z, y, 0).y);
looseProps.attach(scene, world, effects.particles); // the street's bins, bikes, letterboxes and posts that cars knock over (world/looseProps.ts)
const rotorWash = new RotorWash(scene, world, effects.particles, effects.splashes, looseProps); // the helicopters' downwash (world/rotorWash.ts)
const crash = new Crash(effects.particles);
Car.onCrash = (hit) => crash.hit(hit); // sparks, dust or leaves, and a crunch, by what a car hit (world/crash.ts)
Car.fx = crash.carFx(effects.splashes); // leaves in a hedge, the water a car throws, steam from a crumpled bonnet
Car.tyres = new WheelFx(() => effects, camera.position); // what a car's tyres throw up
// Feet, paws, hooves and wheels in the snow (world/snowPrints.ts).
snowPrints.prepare = blankets.prepare = (o) => precompile(o);
blankets.roofed = (x, y, z) => world.groundAt(x, z, y + 40, 0).y > y + 0.3;
snowPrints.floor = (x, z, y) => world.groundAt(x, z, y + 0.25, 0).y;
snowPrints.ground = (x, z) => world.groundAt(x, z, house.ground + terrain.height(x, z) + 0.6, 0).y;
const feetAtMarket = () => (marketNow() ? marketFeet() : undefined);
snowPrints.walks = async () => {
  const [{ Trails }, people] = await Promise.all([import('./world/snowPaths'), import('./data/villagers.json')]);
  return new Trails((people.default as unknown as { walks: number[][] }).walks, feetAtMarket());
};
Car.tracks = (c, wheels, turning, up, dt) => {
  if (mood.snow > 0) snowPrints.car(c, wheels, turning, up);
  treaders.wheels(wheels, up, dt);
};
// The plants give way to everyone who goes through them (world/tread.ts, treaders.ts), and dead leaves whirl up.
const treadSheen = phone ? null : new TreadSheen(house.ground); // their trail over a lawn
if (treadSheen) scene.add(treadSheen.mesh);
tread.leavesAt = (x, z) => grassTufts.leavesAt(x, z);
tread.onLeaves = (x, y, z, vx, vz, n) => rotorWash.dust.kick(x, y, z, vx, vz, n, mood.wet, 0.75);
rotorWash.dust.torch = torch?.light ?? null;
const treaders = new Treaders(tread, {
  me: () => (!driving && !riding && horses.mounted < 0 && !bikes.mounted && !helis.aboard && player.chute === null && combat.alive ? player : null),
  people: [(...a) => avatars.treading(...a), (...a) => villagers.treading(...a), (...a) => zombies.treading(...a)],
  horses: (...a) => horses.treading(...a),
  cats: (...a) => cats.treading(...a),
  bikes: () => bikes.riders(),
  cars: () => cars,
});
// Hedges and light fences a car breaks at speed, the same gap for everyone (world/breakage.ts, server/carSmash.mjs).
const breakage = new Breakage(world, tiles, crash);
breakage.addBlocks(ringFirst, ringWalked, ringWalked.filter((p) => !ringModelled.has(p)));
breakage.send = (m) => net.connected && net.send(m);
CarWear.breaker = breakage;
const tyreSpray = new TyreSpray(effects.particles, world); // behind the wheels on a wet road
const grenades = new Grenades(world);
scene.add(grenades.group);
grenades.hand = (by, out) => (by === null ? footCam.handAt(out) : avatars.handAt(by, out)); // drawn in the hand until the arm lets go of it
grenades.mine = (one) => weapon.inHand(one);
const pickups = new Pickups((x, z, y) => world.groundAt(x, z, y + 0.3, 0).y);
scene.add(pickups.group);
// The hearts to find all over the map (src/hearts.ts): the server's together, this page's own alone; none while you explore.
const hearts = new HeartHunt({
  particles: effects.particles, low: phone || quality === 'low', alone: () => alone(), ground: (x, z, y) => world.groundAt(x, z, y + 0.3, 0).y,
  on: () => (!solo ? (weapon.enabled ? 'free' : null) : solo.horde.wave > 0 && solo.horde.phase !== 'over' ? { wave: solo.horde.wave, inside: (x, z) => edgeOf(solo!.arena.id).inside(x, z) } : 'none'),
  me: () => ({ x: player.x, y: player.feet, z: player.z, hp: combat.hp, extra: combat.extra }),
  chest: (name) => (name ? (avatars.position(name)?.clone().add(new THREE.Vector3(0, 1.25, 0)) ?? null) : new THREE.Vector3(player.x, player.feet + 1.2, player.z)),
  got: gotHeart,
});
scene.add(hearts.look.mesh);
let heartTold = false; // what a heart does is said with your first one
/** A heart was yours: your health and what is on top of it now. */
function gotHeart(hp: number, extra: number): void {
  combat.healed(hp, extra);
  if (!heartTold) chat.system(() => t(solo || games.zombies ? 'heart.firstZombies' : 'heart.first'));
  heartTold = true;
}
// The Zombies game's rewards lying and the claymores down (shared/loot.mjs: the server's together, this page's alone).
const rewards = new Rewards((x, z, y) => world.groundAt(x, z, y + 0.4, 0).y,
  (id, ring, bottom, top) => world.setMoving(`stakes-${id}`, ring, bottom, top, true), (root) => precompile(root));
const tactics = new Tactics(scene, () => {
  if (net.connected && !menu.open && combat.alive) net.send({ t: 'rally' });
});
rewards.onBurst = (points) => {
  for (const p of points) effects.splinters(p);
};
rewards.onSpent = (at) => effects.puff(at);
scene.add(rewards.group);
// Medium and up: the Zombies game's gear as real things that move (world/gear/, fetched as a game with them begins).
rewards.gear = {
  fine: () => quality !== 'low' && !phone,
  load: (colors) => import('./world/gear').then((m) => m.gearView(renderer, {
    floor: (x, z, y) => world.groundAt(x, z, y + 0.35, 0),
    roofed: (x, y, z) => blankets.roofed(x, y, z),
    hand: (x, y, z) => {
      if (combat.alive && Math.hypot(player.x - x, player.z - z) < 2.2 && Math.abs(player.feet - y) < 2) return new THREE.Vector3(0.16, -0.32, -0.45).applyMatrix4(camera.matrixWorld);
      const e = avatars.nearestEyes(x, z, 2.4, () => true, new THREE.Vector3());
      return e && e.setY(e.y - 0.45);
    },
    walkers: (at, r, out) => zombies.walkers(at, r, out),
    dust: (at, mat, hard) => effects.landed(at, mat, hard),
    wisp: (at, steam, size) => effects.warmWisp(at, steam, size),
    eject: (at, speed) => effects.brass(at, speed),
    splinters: (at) => effects.splinters(at),
    puff: (at) => effects.puff(at),
    friend: () => !games.assault || games.view.flag?.assault?.def === games.team, // only the defenders set turrets up there (server/assaultSupply.mjs)
    paint: () => paintball.on,
  }, (root, shadow) => (shadow ? precompileShadows(root) : precompile(root)), camera.position, colors)).catch(() => null),
};
const cats = new Cats((x, z) => world.groundAt(x, z, 0.5, 0).y);
scene.add(cats.group);
// Clowns (our own model): a few from the start; more spawned with /clown or /strongman.
const clowns = new Clowns(
  (x, z, y) => world.groundAt(x, z, y + 0.5, 0).y,
  (x, z, y) => world.boxFree(x, z, 0, 0.3, 0.3, y + 0.35, y + 1.2),
);
clowns.setAll(CLOWN_DEFAULTS);
scene.add(clowns.group);
notInGlass.push(clowns.group); // the windows lay what stands near the eye flat over the ground: a clown on the lawn was a gaudy streak in them
let localClown = 1000; // ids for clowns placed alone
// The Zombies game's zombies (our own models, world/zombies.ts): the server's together, this page's alone.
const zombies = new Zombies((x, z, y) => world.groundAt(x, z, y, 0), world, () => quality === 'low' || phone, renderer, (root) => precompile(root), (root) => drawnOnce(root));
scene.add(zombies.group, zombies.hits);
zombies.onTread = (x, y, z, yaw, size, left, mat) => void (takesSnow(mat) && snowPrints.print('people', 'shoe', x, y, z, yaw, size, left));
// An opponent's name in a game of two teams, only while you can see them (net/nameSight.ts): no wall, hedge, car or rise of
// the ground between the camera and them. Without two teams, and for who only watches, every name shows as before.
const nameSight = new NameSight((eye, at) => {
  if (!world.sees(eye, at, player)) return false;
  const n = Math.floor(Math.hypot(at.x - eye.x, at.z - eye.z) / 4);
  for (let i = 1; i < n; i++) if (eye.y + ((at.y - eye.y) * i) / n < house.ground + terrain.height(eye.x + ((at.x - eye.x) * i) / n, eye.z + ((at.z - eye.z) * i) / n) - 0.3) return false;
  return true;
});
const foesNames = { foe: (name: string) => !games.friend(name), sight: nameSight };
// The controller's aim assist against zombies only (src/controls/aimAssist.ts): no snap through a wall.
const aimAssist = new AimAssist(zombies.hits, (a, b) => !world.blocked(a, b, 0.25), (eye) => spiritFight.assistTargets(eye)); // and the Brook Spirit's open heart and lit lights
// Their shaders compile in the background (see precompile) once the models and the sky's light are in, and again
// as a Zombies game begins (a moment if nothing changed): hidden until a wave comes, they would compile on first
// draw and stop the game just as the zombies appear. The sky's light changes their shader, so not before it.
// (?zcold in the dev build leaves it out, to measure that stop.)
function prepareZombies(): void {
  if (import.meta.env.DEV && location.search.includes('zcold')) return;
  void Promise.all([zombies.ready, environmentReady]).then(([ok]) => {
    if (!ok) return;
    for (const tx of zombies.textures()) renderer.initTexture(tx); // the bone picture (0.6 MB) up now, not with the first zombie
    return precompile(zombies.group);
  });
}
prepareZombies();
// Villagers walking and cycling round the village, in every mode but Zombies (world/villagers.ts); loaded the first time they are needed.
const villagers = new Villagers(world, () => quality === 'low' || phone, (root) => precompile(root), renderer);
villagers.onTread = (...step) => snowPrints.tread(...step);
partyPeople.door = (id) => void (doors.isOpen(id) || doors.set(id, true)); // for the guests who come to dance, alone; together the server does
const villagerLook = new THREE.Vector3();
scene.add(villagers.group);
// FC Smetlede's football ground (world/footballGround.ts) and its training and watchers (world/footballLife.ts).
// (?nofootball in the dev build leaves it out, to compare.)
const noFootball = import.meta.env.DEV && location.search.includes('nofootball');
const fcGround = new FootballGround(house.ground, phone, () => quality === 'low' || phone, renderer);
const fcLife = new FootballLife(villagers, fcGround.y, () => quality === 'low' || phone, (id) => fcGround.goal(id));
if (!noFootball) scene.add(fcGround.group, fcLife.group);
// December (world/season.ts): the Christmas lights and the tree, and Sinterklaas on the church square (only in Explore).
const christmas = new Christmas(world, (x, z) => house.ground + terrain.height(x, z), (root) => precompile(root));
const sinterklaas = new Sinterklaas(world, (x, z) => house.ground + terrain.height(x, z), (root) => precompile(root));
// November: Sint-Maarten on the square in the week up to the 11th, lanterns and carrots on his evenings (world/sintmaarten.ts).
const sintMaarten = new SintMaarten(world, (x, z) => house.ground + terrain.height(x, z), (root) => precompile(root));
scene.add(christmas.group, sinterklaas.group, sintMaarten.group);
const baubles = new BaubleBreak(scene, () => christmas.baubleTree(), (root) => precompile(root)); // the tree's baubles shot to pieces (world/baubleBreak.ts)
// From 7 December to 6 January: Santa, his sleigh and reindeer on the square, and at night his flight (world/santa.ts).
const santa = new Santa(world, (x, z) => house.ground + terrain.height(x, z), (root) => precompile(root), () => quality === 'low' || phone, renderer);
scene.add(santa.group);
// The notice board on the church square with the best Zombies runs behind its glass (world/townBoard.ts); its blocks from the start, its model with the village.
const townBoard = new TownBoard(world, (x, z) => house.ground + terrain.height(x, z));
scene.add(townBoard.group);
// The horses: three grazing in the meadow across the road, four saddled by the jumping course.
const horses = new Horses(world);
scene.add(horses.group);
const seatClock = new SeatClock(); // for every wait for a seat or a saddle: the page's own stops hardly count (src/carSeat.ts)
const horseAsk = new SeatAsk<number>(); // the horse asked the server for, while its wait lasts (src/carSeat.ts)
const horseCall = new HorseCall(horses, world, () => me?.username ?? 'you'); // the whistle, and the seat behind a rider
let clockOffset = 0; // the shared clock minus this page's (s), for the herds in the meadows
const sharedClock = () => performance.now() / 1000 + clockOffset; // and a home's pets (world/pets.ts)
const serverTime = new ServerTime();
/** Everything that walks, drives or strikes by the clock all players share is set by the server's (ms since 1970). */
function setSharedClock(serverMs: number): void {
  cats.setClock(serverMs);
  villagers.setClock(serverMs);
  clowns.setClock(serverMs);
  horses.setClock(serverMs);
  life.setClock(serverMs);
  setHomeClock(serverMs);
  santa.setClock(serverMs);
  clockOffset = serverMs / 1000 - performance.now() / 1000;
  roadLife.setClock(serverMs);
}
let countryside: import('./world/countryside').Countryside | null = null;
const horseFeel = new HorseFeel((at, n) => effects.hoofDust(at, n)); // dust, the wind and a whinny at a gallop (world/horseFeel.ts)
horses.onDust = (at) => horseFeel.dust(at);
horses.prepare = (o, shadow) => (shadow ? precompileShadows(o) : precompile(o));
if ([11, 12, 1, 2, 3].includes(dayNow().m)) horses.onBreath = (at, way, hard) => effects.breath(at, way, hard); // November to March: it shows in the cold
horses.onHoof = (x, y, z, yaw) => snowPrints.print('people', 'hoof', x, y, z, yaw);
horses.onSaddle = (at, up, mine) => saddle('horse', at, up, mine);
horses.onBalk = (at) => horseFeel.balk(at);
horses.onSpur = (at) => horseFeel.spur(at);
// On horseback filmed from behind, V to the saddle's view (world/horseCam.ts); your figure is the one the others see.
const horseCam = new HorseCam(() => avatars.figure(me?.username ?? '', myColour()), scene, world);
tactics.keyTaken = () => horses.mounted >= 0; // V switches the horse's view while you ride
// On foot filmed from behind (world/footCam.ts): V, P, R3 or the View button, kept with the settings.
const footCam = new FootCam(() => avatars.figure(me?.username ?? '', myColour()), () => `${me?.username}|${myColour()}|${avatars.suit(me?.username ?? '', myColour())}|${avatars.dressOf(me?.username ?? '')}`, scene, world);
footCam.onThird = (on) => settings.value.thirdPerson !== on && settings.toggle('thirdPerson');
weapon.figureMuzzle = () => footCam.muzzle();
// Its weight, and the one place every shot, blow and blast moves the view by (camWeight.ts); drawn with the view's own movement on foot.
const camWeight = new CamWeight();
player.motion.knock = camWeight.out;
const viewGlide = new ViewGlide(); // getting in and out: the camera goes there instead of cutting
/** You on foot, for the camera behind you. */
/** When you last fired (performance.now): from the hip your figure turns to where you look for a moment (world/footCam.ts). */
let lastShotAt = -Infinity;
// Someone close by for your figure to look at now and then (net/swat.ts NOTICE): the nearest other player or villager
// within reach and in front of the camera (behind you, the figure couldn't see them).
const noticeA = new THREE.Vector3();
const noticeB = new THREE.Vector3();
const noticeFor = (): THREE.Vector3 | null => {
  const ok = (x: number, z: number) => Math.abs(Math.atan2(Math.sin(Math.atan2(player.x - x, player.z - z) - player.yaw), Math.cos(Math.atan2(player.x - x, player.z - z) - player.yaw))) < NOTICE.front + 0.2;
  const a = avatars.nearestEyes(player.x, player.z, NOTICE.far, ok, noticeA);
  const v = villagers.nearestEyes(player.x, player.z, NOTICE.far, ok, noticeB);
  if (!a || !v) return a ?? v;
  return Math.hypot(a.x - player.x, a.z - player.z) <= Math.hypot(v.x - player.x, v.z - player.z) ? a : v;
};
const footNow = (aimHeld: boolean): OnFoot => {
  const play = toys?.play.mine ?? roofs.play; // at the darts, on a rope: both hands at it
  const hold = play || roofs.busy ? null : toys?.treats.hold ?? null; // a mug from the Christmas market (toys/treats.ts)
  const armed = weapon.enabled && !games.peaceful && !play && !hold && !roofs.busy;
  return {
    x: player.x, z: player.z, feet: player.feet, eyeY: player.eyeY, yaw: player.yaw, pitch: player.pitch, crouching: player.crouching, flying: player.flying, wants: { x: player.wantX, z: player.wantZ }, heavy: player.heavy, coils: player.coils,
    air: Math.max(0, player.feet - player.ground.y), alive: combat.alive, armed, aiming: armed && aimHeld && combat.alive,
    firing: armed && performance.now() - lastShotAt < 1200,
    scope: weapon.current === 'sniper' || weapon.hasScope(weapon.current), weapon: weapon.current, touch: menu.mode === 'touch',
    ledge: player.ledgeHold,
    swimming: !!player.water?.swimming,
    dropping: player.chute !== null,
    wade: player.water && !player.water.swimming ? player.water.depth : 0,
    ladder: player.ride?.kind === 'ladder' ? playTower.onLadder(player.x, player.z, player.feet, true) : roofs.ladder,
    slide: player.ride?.kind === 'slide' ? playTower.onSlide(player.x, player.z, player.feet, true) : toys?.mine ?? null,
    flip: toys?.flip,
    roll: player.rolling,
    play,
    hold,
    bodied: roofs.busy || !!lan?.seated, // at a computer of the LAN party too: your hands on its keys and mouse
    notice: noticeFor(),
    reload: armed ? weapon.reloadDone : null,
  };
};
// The cars (the Tesla on our driveway, the Model 3 at the bungalow, a Model Y and a Model 3 by the
// church, there once the village is); they stop against tree trunks too: these circles, which hold the trunks' blocks
// (trunkBlocks), so a car or a bike meets a tree as before and its crash is a tree's.
// `car` is the one you are in, or else the nearest.
const trunks = [...(house.surroundings?.trees ?? []), ...(ringPlots?.trees ?? [])].map((t) => ({ x: t.x, z: t.z, r: 0.35, young: t.h < 6 })); // a young tree gives a little (world/car.ts)
// Trees left out round the house and the church have no trunk to stop against (kept in place: cars and bikes share it).
const pruneTrunks = () => {
  for (let i = trunks.length - 1; i >= 0; i--) if (treesLeftOut.has(treeKey(trunks[i].x, trunks[i].z))) trunks.splice(i, 1);
};
onTreesLeftOut.add(pruneTrunks);
pruneTrunks();
breakage.addTrees(trunks); // the young ones snap when a car hits them at speed (world/breakage.ts)
const cars = Object.entries(CARS.cars).map(([id, spec]) => new Car(world, trunks, id, spec));
for (const c of cars) scene.add(c.group);
scene.add(skidMarks.mesh); // the tyre marks every car leaves when it slides (world/skidMarks.ts)
scene.add(carLights.group); // the cars' headlights and tail lights at night (world/carLights.ts)
const uplights = new Uplights();
scene.add(uplights.group); // home 4's trees lit from below, and its door's lantern, at night (world/uplights.ts)
const surfaces: Promise<unknown>[] = []; // the code of surfaces laid piece by piece (gameTextures): the models' shaders are built once it is in
const fineParts: FineParts[] = []; // the fine pieces round the two friends' houses, fetched near by on Medium and up (world/houseFine.ts)
void fieldHouseReady.then((m) => m && !phone && fineParts.push(new FineParts(m, [-11, 4.4], '/models/field_house_fine.glb', (o, shadow) => (shadow ? precompileShadows(o) : precompile(o)), (own) => weather.lamps.addOwn(own)))); // and of the house on the field side, its rooms behind the glass with them
const churchLights = new ChurchLights();
scene.add(churchLights.group); // the church floodlit at night, once the village is in (world/churchLights.ts)
let car = cars[0];
const carById = (id: string) => cars.find((c) => c.id === id);
let driving = false;
let riding = false; // in the passenger seat (multiplayer): the car moves you, the camera follows it
let wantCar = false; // asked the server to get in, waiting for its answer
let wantUntil = 0; // until when (seatClock, src/carSeat.ts SEAT_WAIT_MS): then no answer is a no
const sunk = new Sunk(); // how long the car you ride in has been well under the ground (src/carSeat.ts)
// The bikes (world/bike.ts): against the main house, at the bungalow, in racks by the village's portals.
const bikes = new Bikes(world, trunks, () => avatars.figure(me?.username ?? '', myColour()));
bikes.onRoll = (...on) => snowPrints.bike(...on);
bikes.tyres = Car.tyres;
bikes.light = () => phone || quality === 'low'; // the mountain bikes' simple model
bikes.onSaddle = (at, up, mine) => saddle('bike', at, up, mine);
scene.add(bikes.group);
const carPeople = new CarPeople((c) => avatars.figure(me?.username ?? '', c)); // who sits in the Teslas (world/carPeople.ts)
scene.add(carPeople.group);
const quadPeople = new QuadPeople((c) => avatars.figure(me?.username ?? '', c)); // and who rides the quads (world/quadPeople.ts)
scene.add(quadPeople.group);
let cockpit: CarCockpit | null = null; // V in a car: from its seat (world/carCockpit.ts), fetched the first time you get into one; a phone keeps the view from behind
let heliCabin: HeliCockpit | null = null; // the helicopter from its seats, on Medium and up (world/heliCockpit.ts)
const heliCabinIn = async (): Promise<void> => {
  if (phone || quality === 'low') return;
  const m = await import('./world/heliCockpit');
  heliCabin ??= new m.HeliCockpit(renderer, scene, camera, sun, { paint: (g, k, x, z, half) => bigMap.paintGroundGame(g, k, x, z, half), version: () => bigMap.groundVersion }, () => !phone && quality !== 'low');
};
const heliPeople = new HeliPeople((c) => avatars.figure(me?.username ?? '', c)); // who sits in the helicopters (world/heliPeople.ts)
scene.add(heliPeople.group);
// The helicopter on the meadow beside the main house (src/heliPilot.ts, world/heli.ts); the trees' crowns slow it.
const heliCrowns = [...(house.surroundings?.trees ?? []), ...(ringPlots?.trees ?? [])];
const helis = new HeliPilot(world, heliCrowns, (x, z) => treesLeftOut.has(treeKey(x, z)), document.getElementById('hud')!, (hit) => crash.hit(hit), (x, z, y, yaw) => {
  player.place(x, z, y, yaw, 0);
  player.update(0, NO_INPUT, camera);
}, { start: (at, jump) => { // a jump: the drop from the door, filmed from where the chase camera was (world/dropView.ts)
  player.place(at.x, at.z, at.feet, at.yaw, player.pitch);
  player.startDrop(jump);
  dropView.handover(camera, at.x, at.feet, at.z, at.side);
}, at: () => (player.jumped ? { x: player.x, z: player.z, feet: player.feet } : null) });
scene.add(helis.group);
if (!phone && quality !== 'low') pavePads(helis.pads, tintedMaterial('microcement', '#c4beb2', renderer)); // the pad's slab in the drive's concrete
weather.cover(world, heliCrowns, (x, z) => treesLeftOut.has(treeKey(x, z))); // what the rain and snow stop at: roofs, canopies, crowns (world/coverMap.ts)
helis.chuteRule = () => rules.parachute !== false; // together, the jump only with the admin's parachute rule on
// Cars and helicopters taking damage in a team match (world/vehicleWear.ts; the rules: server/vehicleDamage.mjs).
const vehicleWear = new VehicleWear(effects, (k, id) => {
  if (k === 'car') {
    const c = carById(id);
    return c ? { group: c.group, x: c.x, y: c.y, z: c.z, yaw: c.yaw, riders: [c.driver, c.passenger], setGone: (on) => (c.taken = on) } : null;
  }
  const h = helis.machines.find((q) => q.spec.id === id);
  return h ? { group: h.group, x: h.s.x, y: h.s.y, z: h.s.z, yaw: h.s.yaw, riders: [...h.seats], setGone: (on) => (h.taken = on) } : null;
}, document.getElementById('hud')!);
// The server's own rule (modes.teamMatch; in free play a car or a helicopter with someone in it, server/carHits.mjs).
vehicleWear.live = (_k, riders) => net.connected && (teamMatch(games.view) || (games.view.kind === 'free' && !games.peaceful && riders.some((n) => n !== null)));
/** No shooting here (the school grounds, shared/zones.mjs), but in a team match together (server: Game.fightCalm). */
const schoolCalm = (x: number, z: number): boolean => !!noShoot(x, z) && !(net.connected && teamMatch(games.view));
/** Nobody shoots on the school grounds, from under a parachute (the server passes no shot on from either) or at the darts. */
const holdsFire = (): boolean => schoolCalm(player.x, player.z) || player.chute !== null || !!player.rolling || !!toys?.play.busy || !!toys?.treats.busy || roofs.busy;
vehicleWear.friendly = (name) => name === me?.username || games.friend(name);
vehicleWear.ownTeam = (kind, id) => {
  const f = games.flagOn ? games.view.flag : null;
  return !!f && vehicleTeam(fieldOf(f.field), kind, id, !!f.swapped) === games.team;
};
vehicleWear.send = (msg) => net.send(msg);
helis.bailOk = (id) => vehicleWear.hurt('heli', id); // under fire, too low for the canopy: out anyway, a fall
helis.wrecked = (id) => vehicleWear.wrecked('heli', id); // a machine coming down: its stick no longer offered
vehicleWear.onHit = () => combat.hitMarker(false);
const bikeAsk = new SeatAsk<string>(); // the bike asked the server for, while its wait lasts (src/carSeat.ts)
// What knocks the loose things about (world/looseMovers.ts): what is driven and ridden, yours and the others', as drawn; you, the others on
// foot, the nearest zombies; and for what lies off its place the traffic and the villagers.
const looseMovers = new LooseMovers();
looseProps.movers = () => {
  const by = looseMovers.start(camera.position.x, camera.position.z);
  for (const c of cars) if (c.ready) by.car(c);
  for (const k of bikes.riders()) by.bike(k);
  horses.eachRidden(by.horse);
  if (!driving && !riding && !bikes.mounted && horses.mounted < 0 && horseCall.behind < 0 && !player.flying && player.chute === null) by.person('me', player.x, player.feet, player.z);
  avatars.eachOnFoot(by.player);
  zombies.eachUp(by.zombie);
  by.nearest();
  villagers.eachOnFoot(by.villager);
  roadLife.traffic.eachDriving(by.traffic);
  return by.list;
};
const minimap = new Minimap([...house.prisms, ...(house.surroundings?.prisms ?? [])], house.levels, house.rooms);
/** The ground out of doors at (x, z): the relief, and paving or a kerb on it. */
const groundY = (x: number, z: number) => world.groundAt(x, z, house.ground + terrain.height(x, z) + 0.6, 0).y;
const portals = new Portals(groundY);
scene.add(portals.group);
// Life round the house and the bungalow: things in the gardens, birds, a robot mower (world/homeLife.ts).
const life = new HomeLife(world, groundY, () => !phone && quality !== 'low', phone ? null : (x, y, z, r) => furnishing.near(x, y, z, r));
scene.add(life.group);
// The footballs on the school's playground and the back lawn (world/football.ts); a goal says so near it.
const football = new Football(scene, (x, z) => house.ground + terrain.height(x, z));
football.onKick = (who, hard) => (who === null ? footCam.kickBall(hard) : avatars.kickedBall(who, hard));
football.onGoal = (g) => {
  const pitch = football.views.find((v) => v.id === g.pitch)!.pitch;
  if (g.pitch === 'fc') fcGround.goal(pitch.goals[g.goal]?.id ?? ''); // the net swells
  if (Math.hypot(player.x - pitch.home.x, player.z - pitch.home.z) > 80) return;
  const score = t('ball.score', { a: g.score[0] ?? 0, b: g.score[1] ?? 0 });
  hud.announce(t('ball.goal'), g.by ? t('ball.goalBy', { name: g.by, score }) : score);
};
const roadLife = new RoadLife(world, tiles, groundY); // the traffic, parked cars, street signs and the church bells
roadLife.traffic.tyres = Car.tyres;
glassProbe.also = (at) => carWithin(at, 16) || roadLife.traffic.within(at, 16); // a car near you mirrors the street too (world/carPaint.ts)
scene.add(roadLife.group);
// The evening's part for 16 and older: horror night and blood, fetched once the server says that a game has them (partTwo.ts).
const partTwo = new PartTwo({
  horror: {
    lamps: weather.lamps, bells: roadLife.bells, heads: zombies.hits, torch,
    others: () => avatars.names().flatMap((n) => (avatars.position(n) ? avatars.view(n) ?? [] : [])),
    groundAt: (x, z, y) => world.groundAt(x, z, y, 0),
    dark: () => hud.announce(t('horror.dark'), t('horror.darkSub')),
  },
  blood: { splash: (at, way) => effects.blood(at, way), groundAt: (x, z, y) => world.groundAt(x, z, y, 0).y },
  add: (mesh) => (scene.add(mesh), void precompile(mesh)),
  came: () => followPartTwo(games.view),
});
const fleshHit: NonNullable<typeof weapon.onFlesh> = (at, way, behind, name) => {
  if (name === undefined || (!games.spares(name) && avatars.canBeHit(name))) partTwo.blood?.shot(at, way, behind);
};
// The village's everyday cars, taken by a player (src/streetRide.ts), and the scene of one being stopped (world/carJack.ts).
const jacks = new CarJacks({ villagers, traffic: () => roadLife.traffic, world, holder: scene, figure: (name) => avatars.figure(name, name === me?.username || !name ? myColour() : online.get(name) ?? myColour()), ground: (x, z, y) => world.groundAt(x, z, y, 0).y });
carPeople.boarding = (name) => jacks.boarding(name);
const streetRide = new StreetRide({
  traffic: () => roadLife.traffic, cars: () => cars, mine: () => (driving || riding ? car : null), add: (st) => addPlaced(st), remove: (c) => removePlaced(c),
  send: (m) => net.send(m as Parameters<typeof net.send>[0]), jack: (m, c) => jacks.start(m, c, true, { x: player.x, z: player.z, yaw: player.yaw }),
  hit: (c) => jacks.hit(c),
});
// Cars that run into each other push each other (world/carCrashes.ts); in a match, the Zombies or a room they are walls as before.
const carCrashes = (Car.rams = new CarCrashes({
  world, traffic: () => roadLife.traffic, cars: () => cars, mine: () => (driving ? car : null), open: () => !games.zombies && !games.flagOn && !rooms.current,
  add: (st) => addPlaced(st), remove: (c) => removePlaced(c), room: () => streetRide.room(), together: () => net.connected, send: (m) => net.send(m),
  people: () => [...avatars.obstacles(), ...(driving || riding ? [] : [{ x: player.x, z: player.z, r: 0.35 }])], trees: trunks,
}));
const travelPanel = new TravelPanel();
const bigMap = new BigMap(document.getElementById('map-mount')!, house.prisms, house.surroundings, house.rooms, house.dips ?? []);
// The inside of a home arrives with its right (a code, the admin, or a session the server says has it): world/insides.ts.
const insides = new Insides({
  renderer, home, scene, world, doors, glass, locks: homeLocks, minimap, bigMap, keyed: keyedMeshes,
  panes: [glassMat, ...new Set([...built.panes.values()].map((m) => m.material as THREE.Material).filter((m) => m.opacity < 0.5))],
  roofs: house.surroundings?.roofs ?? [],
  walkIn: (id) => (id === 'molenhoek_end' ? endHouse : id === 'kapellenhoek_home' ? brickHouse : id === 'friends_house' ? friendsHouse : id === 'molenhoek_home' ? home6House : null),
  installed: (pack) => insideInstalled(pack),
  rooms: {
    renderer, scene, sun, prepare: precompile, shots: (o) => void prepareShotRaycasts(o, pace),
    // The mirrors indoors show the room and you (world/roomMirror.ts): drawn before the scene, as the puddles' picture is.
    mirror: {
      insert: (pass) => composer.insertPass(pass, composer.passes.indexOf(wetMirror) + 1), camera, hide: [camera, weather.rain.mesh, weather.snowfall.mesh], you: footCam,
      paused: () => wetMirror.paused(), fineness: () => (quality === 'medium' ? { scale: 0.5, samples: 0 } : { scale: 0.75, samples: 4 }),
      outdoorsAside: (all, draw) => {
        // Where the mirror sees no window: nothing but the home, and who may be in it.
        const inside: THREE.Object3D[] = [home, footCam.root, avatars.group, cats.group, zombies.group, pickups.group, grenades.group];
        const elsewhere = [...avatars.group.children, ...cats.group.children].filter(({ position: { x, y, z } }) => !insides.sightAt(x, y + 0.2, z)?.seen); // a cat three rooms on
        const aside = (all ? [...scene.children.filter((o) => !inside.includes(o) && !o.userData.indoors && !(o as THREE.Light).isLight), ...elsewhere] : [farTrees.mesh, undergrowth.group, bikes.group, horses.group, villagers.group]).filter((o) => o.visible);
        for (const o of aside) o.visible = false;
        if (all) tiles.withoutCopies(draw);
        else draw();
        for (const o of aside) o.visible = true;
      },
    },
  },
});
homeLocks.onOpen = (id, pack) => void insides.open(id, pack);
hidden.indoors = (x, y, z) => insides.outlook(x, y, z); // from a home's rooms only what shows through its windows is drawn
glassProbe.outside = () => insides.beforeSatin(camera.position); // indoors the street is drawn for the satin glass alone
bigMap.setEdge(edges.map.ring);
minimap.setGround((g, k, x, z, half) => bigMap.paintGroundGame(g, k, x, z, half), () => bigMap.groundVersion); // the ground under the minimap, everywhere
// The timed routes, their best times kept in this browser (world/goals.ts).
const goals = new Goals({ ground: groundY, announce: (big, small) => hud.announce(big, small) });
goals.enabled = !(import.meta.env.DEV && location.search.includes('nogoals'));
if (goals.enabled) scene.add(goals.group);
// The jumping course for horses, in the meadow past theirs (world/jumping.ts): the race key asks for a round at its way in.
const jumpGround = (x: number, z: number) => house.ground + terrain.height(x, z);
const jumping = new Jumping({
  scene, world, horses, ground: jumpGround, prepare: precompile, low: () => phone || quality === 'low', life: (make) => new make(villagers, jumpGround),
  send: () => (net.connected ? (m) => net.send(m) : null), me: () => me?.username ?? 'you', announce: (big, small) => hud.announce(big, small),
});
goals.first = jumping;
world.addPrisms(jumpSolids(jumpGround));
const mapBtn = document.getElementById('map-btn')!;

// The furniture: shared through the server when logged in, kept in this browser otherwise. New pieces
// come with /name in the chat (src/spawn.ts), and /remove takes one away (see spawnThing).
const furnishing = new Furnishing(world);
home.add(furnishing.group);
// Furniture round the house and the bungalow hides with them from far off; a piece placed elsewhere
// (a chair on the church square) is drawn on its own, or it would vanish with the house as you place it.
const homeArea = new THREE.Box3().setFromObject(built.group).expandByScalar(20);
furnishing.homeArea = (x, z) => x >= homeArea.min.x && x <= homeArea.max.x && z >= homeArea.min.z && z <= homeArea.max.z;
scene.add(furnishing.away);
furnishing.finer({ renderer, prepare: precompile, on: () => !phone && quality !== 'low', airs: () => insides.airs(), airAt: (x, y, z) => insides.airAt(x, y, z), sightAt: (x, y, z) => insides.sightAt(x, y, z) });
tiles.track(home, new THREE.Box3().setFromObject(built.group));
let localId = -1;
// Pieces inside a home are neither drawn nor in the way until the home is open to this page (the starting layout is private
// data too: it comes with each home's inside, see seedLocalFurniture).
furnishing.visible = (p) => {
  const h = pieceHomeAt(p.x, p.z, p.y);
  return !h || homeLocks.isOpen(h);
};
// Alone, the furniture is this browser's; nothing of a code-locked home's inside is stored (world/furnitureStore.ts).
const aloneFurniture = new AloneFurniture();
function setLocalFurniture(list: Piece[]): void {
  furnishing.setAll(list);
  localId = Math.min(-1, ...list.map((p) => p.id)) - 1;
}
function loadLocalFurniture(): void {
  setLocalFurniture(aloneFurniture.load(insides.layout()));
}
/** Playing alone, a home's starting pieces go in once a visit, when its inside has come. */
function seedLocalFurniture(pack: InsidePack): void {
  if (!alone()) return;
  const list = aloneFurniture.seedHome(pack.id, insides.layout(), [...furnishing.pieces.values()]);
  if (!list) return;
  setLocalFurniture(list);
  saveLocalFurniture();
}
function saveLocalFurniture(): void {
  aloneFurniture.save([...furnishing.pieces.values()]);
}
loadLocalFurniture();
/** A new piece of furniture (spawned with /name): the server's together, this browser's alone. */
function putFurniture(p: Omit<Piece, 'id'>): void {
  if (net.connected) net.send({ t: 'furn', op: 'put', ...p });
  else if (alone()) {
    furnishing.put({ ...p, id: localId-- });
    saveLocalFurniture();
  }
}
function removeFurniture(id: number): void {
  if (net.connected) net.send({ t: 'furn', op: 'del', id });
  else if (alone()) {
    furnishing.remove(id);
    saveLocalFurniture();
  }
}
/** A clown or a strongman spawned with /clown or /strongman, or taken away. */
function addClown(at: { x: number; y: number; z: number; kind: Kind }): void {
  if (net.connected) net.send({ t: 'clown', op: 'add', ...at });
  else if (alone()) clowns.setAll([...clowns.list, { id: localClown++, ...at }]);
}
function removeClown(id: number): void {
  if (net.connected) net.send({ t: 'clown', op: 'remove', id });
  else if (alone()) clowns.setAll(clowns.list.filter((c) => c.id !== id));
}

// Teslas spawned with /tesla (shared/car.json: placed): real cars like the four above, in `cars` with a
// `kind`. In multiplayer the server keeps them, checks every spot and decides who drives (the admin's
// any, a player's their own when the admin allows spawning). Alone anyone's, kept in this browser.
let indoorsAt = makeIndoors([...house.prisms, ...(house.surroundings?.prisms ?? [])], []);
grassTufts.setIndoors('homes', indoorRings(house.prisms, [], (x, z) => house.ground + terrain.height(x, z)));
grassTufts.setIndoors('field_house', [FIELD_GARDEN.floor]);
// The echo of where you are and the walls between you and the sounds of out of doors (world/acoustics.ts).
const roomSound = (acoustics.now = new Acoustics({ ...CHURCH_DATA, ground: churchAccess.point([0, 0, 0]).y }, (x, z, y) => indoorsAt(x, z, y)));
roomSound.walls = world;
const placedCars = () => cars.filter((c) => c.kind && !isStreet(c)); // not the village's own, taken (src/streetRide.ts)
/** The ids of Steal the flag's parked cars seen so far (addPlaced): not counted as spawned Teslas. */
const fieldCars = new Set<string>();
/** A placed Tesla taken away: if you sit in it, you get out first. */
function removePlaced(c: Car): void {
  if (c === car && (driving || riding)) getOut(false);
  jacks.end(c.id);
  if (c === car) {
    wantCar = false;
    car = cars[0];
  }
  c.dispose();
  if (cars.includes(c)) cars.splice(cars.indexOf(c), 1);
}
/** A placed Tesla into the game (drawn, solid, drivable); null for an unknown kind or one too many. */
function addPlaced(st: CarState): Car | null {
  const spec = placedSpec(st.kind ?? '', st);
  // Steal the flag's cars (server/flags.mjs, `flag`) don't count against the spawned Teslas' most, as on the server.
  if (st.flag) fieldCars.add(st.id);
  if (!spec || (!st.flag && !isStreet(st) && placedCars().filter((c) => !fieldCars.has(c.id)).length >= PLACED_MAX)) return null;
  const c = new Car(world, trunks, st.id, spec, st.kind);
  c.wear?.damage.unpack(st.dm, true); // dented before you came
  cars.push(c);
  scene.add(c.group);
  return c;
}
/**
 * The placed Teslas as `list` has them (the server's, or this browser's alone): new ones in, the
 * others taken away, a parked one put where the list says (the admin moved it). One someone else
 * drives follows its ticks; the one you drive stays yours.
 */
function setPlaced(list: CarState[]): void {
  const want = new Map(list.filter((st) => typeof st.id === 'string' && st.kind).map((st) => [st.id, st]));
  for (const c of cars.filter((o) => o.kind)) if (want.get(c.id)?.kind !== c.kind && !carCrashes.keeps(c.id)) removePlaced(c);
  for (const st of want.values()) {
    carCrashes.sure(st.id);
    const c = carById(st.id) ?? addPlaced(st);
    if (!c) continue;
    if (st.id === streetRide.asked && wantCar) car = c; // the village's car you asked for
    c.driver = st.driver ?? null;
    c.passenger = st.passenger ?? null;
    c.park = { x: st.x, y: st.y, z: st.z, yaw: st.yaw };
    const turned = Math.abs(Math.atan2(Math.sin(c.yaw - st.yaw), Math.cos(c.yaw - st.yaw))) > 0.002;
    const off = Math.hypot(c.x - st.x, c.z - st.z);
    const moved = off > 0.02 || Math.abs(c.y - st.y) > 0.02;
    // Together, one a little off is sliding after a knock (world/carCrashes.ts): its ticks take it there, dents and all.
    if (net.connected && off < 4) continue;
    if (!st.driver && !(driving && c === car) && (moved || turned)) c.place(st.x, st.y, st.z, st.yaw);
  }
}
/**
 * Whether a Tesla of `kind` may stand at (x, z) facing `yaw`, as the server checks it again
 * (game.mjs parkingProblem), and its height there: on the ground (the drive, the road or the grass,
 * not on a wall or a roof), inside the edge of the game, off the portals, outdoors, clear of walls,
 * hedges, fences, furniture, trees, other cars and people. `id`: the placed one being moved.
 */
function teslaFits(kind: string, x: number, z: number, yaw: number, floorY: number, id?: string): { ok: boolean; y: number } {
  const bare = house.ground + terrain.height(x, z);
  const y = world.groundAt(x, z, bare + 0.3, 0).y; // paving and kerbs, a few centimetres up
  const spec = placedSpec(kind, { x, y, z, yaw });
  if (!spec || floorY > bare + 2) return { ok: false, y };
  const halfL = spec.length / 2;
  const halfW = spec.width / 2;
  const box = { x, z, yaw, halfL, halfW };
  const people = [...avatars.obstacles(), ...(driving || riding ? [] : [{ x: player.x, z: player.z, r: 0.35 }]), ...trunks];
  const ok = y >= bare - 1.5
    && edges.map.boxInside(x, z, yaw, halfL, halfW) && (!world.bounds || world.bounds.boxInside(x, z, yaw, halfL, halfW))
    && clearOfPortals(box, PORTALS, REACH)
    && !boxPoints(x, z, yaw, halfL, halfW, 0.5).some(([px, pz]) => indoorsAt(px, pz))
    && !cars.some((c) => c.ready && c.id !== id && boxesOverlap(box, { x: c.x, z: c.z, yaw: c.yaw, halfL: c.spec.length / 2, halfW: c.spec.width / 2 }, 0.1))
    && !people.some((o) => boxesOverlap(box, { x: o.x, z: o.z, yaw: 0, halfL: o.r, halfW: o.r }))
    && world.boxFree(x, z, yaw, halfL, halfW, y + 0.3, y + spec.height, id ? `car-${id}` : undefined);
  return { ok, y };
}
/** The spawned Tesla a ray hits (/remove), with how far along it and whether someone is in it. */
function pickTesla(ray: THREE.Raycaster): { c: Car; distance: number; busy: boolean } | null {
  const hit = ray.intersectObjects(placedCars().filter((c) => c.group.visible).map((c) => c.group), true).find((h) => !h.object.userData.ignoreRay);
  let o: THREE.Object3D | null = hit?.object ?? null;
  while (o && o.userData.car === undefined) o = o.parent;
  const c = o ? carById(o.userData.car) : undefined;
  if (!hit || !c?.kind) return null;
  const mine = c === car && (driving || riding || wantCar);
  return { c, distance: hit.distance, busy: mine || !!c.driver || !!c.passenger };
}
const LOCAL_CARS = 'briel.cars';
let localCar = 1; // ids for the Teslas placed alone ('l1', 'l2' ...)
/** A new Tesla of `kind` (spawned with /tesla): the server's together, this browser's alone. */
function placeTesla(c: { kind: string; x: number; y: number; z: number; yaw: number }): void {
  if (net.connected) return net.send({ t: 'tesla', op: 'put', ...c });
  if (!alone()) return; // reconnecting: the server would never hear of it
  addPlaced({ id: `l${localCar++}`, kind: c.kind, x: c.x, y: c.y, z: c.z, yaw: c.yaw, s: 0, driver: null });
  saveLocalCars();
}
function removeTesla(id: string): void {
  if (net.connected) return net.send({ t: 'tesla', op: 'del', id });
  if (!alone()) return;
  const c = carById(id);
  if (c?.kind) removePlaced(c);
  saveLocalCars();
}
/** Alone: the Teslas placed in this browser, each where it was put (one driven off is back there next time). */
function loadLocalCars(): void {
  let list: CarState[] = [];
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(LOCAL_CARS) ?? '[]');
    const ok = (v: unknown): v is CarState =>
      !!v && typeof v === 'object' && /^l\d{1,6}$/.test(String((v as CarState).id)) && typeof (v as CarState).kind === 'string'
      && [(v as CarState).x, (v as CarState).y, (v as CarState).z, (v as CarState).yaw].every((n) => typeof n === 'number' && Number.isFinite(n));
    if (Array.isArray(saved)) list = saved.filter(ok).slice(0, PLACED_MAX).map(({ id, kind, x, y, z, yaw }) => ({ id, kind, x, y, z, yaw, s: 0, driver: null }));
  } catch {
    // unreadable, or a private window: none
  }
  for (const c of cars.filter((o) => o.kind)) removePlaced(c); // all of them anew, where they were put
  setPlaced(list);
  localCar = Math.max(0, ...list.map((st) => Number(st.id.slice(1)))) + 1;
}
function saveLocalCars(): void {
  try {
    localStorage.setItem(LOCAL_CARS, JSON.stringify(placedCars().map((c) => ({ id: c.id, kind: c.kind, ...c.park }))));
  } catch {
    // private window: they last for this visit
  }
}
// Removing all the furniture, for everyone, asks a second click (a stray Enter or ✕ in the menu took it all once).
{
  const clear = document.getElementById('clearfurn-btn')!;
  const label = clear.querySelector('b')!;
  let armed = 0;
  clear.addEventListener('click', () => {
    if (!armed) {
      label.textContent = t('adm.clearFurnSure');
      armed = window.setTimeout(() => {
        armed = 0;
        label.textContent = t('adm.clearFurn');
      }, 4000);
      return;
    }
    clearTimeout(armed);
    armed = 0;
    label.textContent = t('adm.clearFurn');
    net.send({ t: 'furn', op: 'clear' });
  });
}
document.getElementById('resetfurn-btn')!.addEventListener('click', () => {
  if (net.connected) net.send({ t: 'furn', op: 'reset' });
  else if (alone()) {
    setLocalFurniture(aloneFurniture.reset(insides.layout()));
    clowns.setAll(CLOWN_DEFAULTS); // and the characters spawned go
    for (const c of placedCars()) removePlaced(c); // and the Teslas (the four of the game stay)
    saveLocalFurniture();
    saveLocalCars();
  }
});
let mapTimer = 0;
window.addEventListener('keydown', (e) => {
  if (e.code === 'KeyN' && !e.repeat && !typing(e)) settings.toggle('minimap'); // the setting's shortcut (Settings: Minimap)
});
/** A bullet hole's size by gun, of the usual one: a shotgun pellet's is small, a sniper's bullet's large. */
const HOLE_SIZE: Partial<Record<WeaponId, number>> = { pistol: 0.9, rifle: 1, shotgun: 0.6, sniper: 1.5 };
weapon.onImpact = (point, normal, material, on, w) => {
  if (w !== 'laser') effects.shot(point, normal, material, on, HOLE_SIZE[w] ?? 1); // a laser's mark is its beam's (onBeam)
  alarm(point, 'impact');
  looseProps.shot(point, normal, on); // a post rings, a bin rocks
  toys?.shot(point, camera.position, on); // a trampoline's mat quivers, a swing's seat swings
  vehicleWear.shot(on, w); // a car or a helicopter in a team match: the server is told
};
weapon.onPaintball = (from, to, paint) => effects.paintShot(from, to, paint);
weapon.onEject = (w) => effects.casing(camera, w, weapon.aimAmount, horseCam.gun() ?? footCam.gun(), player.velocity); // out of your figure's gun, filmed from behind
weapon.onTracer = (from, to) => effects.tracer(from, to);
weapon.onBullet = (from, to, dt) => effects.bullet(from, to, dt);
// The laser rifle: its beam (in Steal the flag's paint look your team's colour), the hot spot on a pane it passes, a locked home's pane stops it, its vent's steam.
weapon.onBeam = (from, to, hit) => effects.laser(from, to, hit, flagTeam() ? FLAG_COLORS[flagTeam()!] : undefined, true);
weapon.onBeamPane = (point) => effects.laserPane(point);
weapon.paneHolds = (i) => glass.locked(i);
weapon.onVent = (at) => effects.laserVent(at, 0.22); // at the gun in your hands, drawn small

/** The walking speed together: the real pace for everyone (alone, the menu's own). Running is 2.5 times it. */
const REAL_WALK = WALK;
player.walkSpeed = menu.walkSpeed;

// Settings (pause menu): look speed, field of view, volume, inverted look, vibration.
const settings = new SettingsPanel();
function applySettings(s: Settings): void {
  player.mouseSens = s.mouse;
  player.stickSens = s.stick;
  player.invertY = s.invert;
  weapon.baseFov = s.fov;
  if (!weapon.enabled) {
    camera.fov = s.fov;
    camera.updateProjectionMatrix();
  }
  sound.setVolume(s.volume);
  music.setLevel(s.music);
  touch.haptics = s.vibration; // a tick on the touch buttons where the phone can vibrate
  // The minimap (N) and the FPS counter (F, Create): settings, so touch and controller players have them too.
  document.getElementById('minimap')!.classList.toggle('hidden', !s.minimap);
  mapBtn.classList.toggle('hidden', !s.minimap);
  hud.showFps(s.fps);
  motionBlur.wanted = s.motionBlur;
  weather.setSolo(s.mood); // alone; together the admin's holds
}
settings.onChange = applySettings;
applySettings(settings.value);
ownKeysPanel(document.getElementById('own-keys')!, document.getElementById('own-note')!, document.getElementById('own-reset') as HTMLButtonElement);
// The admin's weather for everyone (ui/moodAdmin.ts; the server checks the sender and the value). The settings' picker shows it, greyed.
const moodAdmin = new MoodAdmin((msg) => {
  if (net.connected && me?.role === 'admin') net.send(msg);
});
const followMood = () => {
  const admin = net.connected && me?.role === 'admin';
  moodAdmin.update(admin, weather.serverMood, weather.serverSpeed);
  // The admin, together: the settings' own weather picker sets it for everyone too (Yoshi: "ik ben admin maar kan
  // het weer niet aanpassen"), through the same message and the same checks on the server.
  settings.setAdminMood(admin ? (mood) => net.send({ t: 'mood', mood }) : null, admin ? () => net.send({ t: 'moodskip' }) : null);
};
weather.onServer = (m) => {
  settings.lockMood(m);
  followMood();
};
settings.onSkip = () => weather.skip(); // "Next weather" alone
const rumble = (strong: number, weak: number, ms: number) => settings.value.vibration && input.rumble(strong, weak, ms);

// Footsteps: yours from the middle, the others' from where they walk; louder when running.
snowy.at = (mat, x, y, z) => snowPrints.on && takesSnow(mat) && !weather.roofed(x, y, z); // it crunches under every foot there
const myFloor = () => underFoot(player.ground.mat, player.x, player.feet, player.z);
player.onStep = (speed) => {
  footstep(myFloor(), Math.min(1, 0.25 + speed / 7));
  if (player.water) effects.splashes.step(player.x, player.z, player.water, speed, player.velocity.x, player.velocity.z); // world/splashes.ts
  else if (takesSnow(player.ground.mat)) snowPrints.step(player, footCam.root, player.x, player.feet, player.z, player.yaw);
};
player.drawnStep = () => footCam.stepped;
player.onLand = (speed, fallen, rolled) => {
  touchDown(myFloor(), speed, undefined, rolled);
  if (speed > 1.5 && !rolled && takesSnow(player.ground.mat)) snowPrints.land(player, player.x, player.feet, player.z, player.yaw);
  if (fallen > FALL.free) fell(fallen, rolled);
  if (rolled) parachutes.stow(''); // one still folding up behind you would go over with you
  const level = waterLevel(player.x, player.z); // a jump into the water (the ground under you is its floor)
  if (level !== null && (player.ground.mat === 'water' || player.ground.mat === 'swim' || player.ground.mat === 'pool_water')) effects.splashes.plunge(player.x, player.z, level, speed);
  weapon.land(speed);
  if (!player.water?.swimming) camWeight.land(speed);
  // A drop you feel in your hands: from 4 m/s (about a metre) a short thump on the controller, heavier the harder.
  if (speed > 4) rumble(Math.min(1, (speed - 4) / 8), Math.min(0.6, speed / 15), Math.min(220, 60 + speed * 12));
};
/**
 * Down from a height of `m` (shared/falls.mjs): the view knocked and the ground's dust, by how far it was. What it costs is the
 * server's to say together ('hurt' and 'kill' by 'a fall': server/falls.mjs); alone it is counted here, for whoever fights.
 */
function fell(m: number, rolled: boolean): void {
  const mat = player.ground.mat, share = softness(mat);
  const hard = hardFall(m) * share * (rolled ? 0.6 : 1); // rolling on you feel less of it; it costs the same
  sent.quick = performance.now() + 250;
  if (share > 0) {
    camWeight.quake(0.16 + 0.6 * hard);
    effects.landed(new THREE.Vector3(player.x, player.feet, player.z), mat, hard);
  }
  if (!alone() || !combat.alive || !combat.counts() || schoolCalm(player.x, player.z)) return;
  const cost = fallCost(m, share);
  if (cost > 0) tellRoll();
  const { extra, left } = soak(combat.extra, cost);
  combat.fell(combat.hp - left, extra);
  if (combat.hp <= 0) soloOut('');
}
let rollTold = false; // how to roll on out of a landing is said with the first one that hurts
function tellRoll(): void {
  if (!rollTold && !player.rolling) chat.system(() => t('fall.roll', { key: key('down', menu.mode ?? 'kbm') }));
  rollTold = true;
}
player.onClimb = (mat) => handhold(surfaceOf(mat)); // onto a ledge or over a fence: your hands on it
player.onJump = () => takeOff(myFloor());
/** Your body on foot, heard (bodySound.ts): down on a knee and up again, and the push as you set off. */
const heardBody = { low: false, going: false, still: 0 };
function hearBody(dt: number, going: boolean): void {
  const b = heardBody, free = combat.alive && !player.ride && !toys?.mine && !player.flying && player.chute === null;
  if (player.crouching !== b.low && free) act(player.crouching ? 'crouch' : 'rise');
  b.low = player.crouching;
  if (going && !b.going && b.still > 0.4 && free && !player.crouching && !player.water) setOff(myFloor());
  b.still = Math.hypot(player.velocity.x, player.velocity.z) < 0.3 ? b.still + dt : 0;
  b.going = going;
}
let belt: (() => void) | null = null; // the belt, clicked in once the door is shut
readyBody();
menu.onSpeed = (v) => (player.walkSpeed = me ? REAL_WALK : v);
// Paintball is Action with paint guns: the same weapon and fight, shown the friendly way (src/paintball.ts).
weapon.setEnabled(menu.playing !== 'explore');
setPaintball(menu.playing === 'paintball');
menu.onPlayMode = (play) => {
  weapon.setEnabled(play !== 'explore');
  avatars.setCasual(play === 'explore');
  setPaintball(play === 'paintball');
  combat.setActive((!!me || !!solo) && play !== 'explore'); // health shows together, and in a Zombies game alone
};

window.addEventListener('keydown', (e) => {
  // By the letter on the key, not its place: on an AZERTY keyboard M is where QWERTY has ; (movement stays by place: ZQSD is WASD).
  // Shift+M is the sound (src/start.ts, with the Sound and Full screen buttons).
  if (e.key.toLowerCase() !== 'm' || e.shiftKey || e.repeat || typing(e)) return;
  toggleMap();
});

// ---- Multiplayer: join on the start screen; the players (16 at once unless the admin allows fewer) share the house.
const net = new Net();
loadLocalCars(); // here and not sooner: it asks `net` whether you play together
/** Alone, live, or joined with the connection down and reconnecting (src/net/linkMode.ts): down is never alone. */
const link = () => linkMode(!!me || watching, net.connected);
const alone = () => link() === 'alone';
const down = () => link() === 'down';
helis.send = (m) => net.send(m); // together the server decides who sits in the helicopters (src/heliPilot.ts)
// ?diag: the connection, worked out again every second (ui/diag.ts).
let netSeen = { ...net.counts, at: performance.now() };
addDiag(() => {
  const c = net.counts;
  const now = performance.now();
  const s = Math.max(0.001, (now - netSeen.at) / 1000);
  const rate = (a: number, b: number) => ((a - b) / 1024 / s).toFixed(1);
  const line = net.connected
    ? `net: ping ${net.rtt ?? '?'} ms · ${netClock.rate} ticks/s · others drawn ${Math.round(netClock.delay)} ms behind (late ${Math.round(netClock.late)}, age ${Math.round(netClock.age)})\n` +
      `net: in ${rate(c.bytesIn, netSeen.bytesIn)} KB/s, ${Math.round((c.msgsIn - netSeen.msgsIn) / s)}/s · out ${rate(c.bytesOut, netSeen.bytesOut)} KB/s, ${Math.round((c.msgsOut - netSeen.msgsOut) / s)}/s`
    : '';
  netSeen = { ...c, at: now };
  return line;
});
const avatars = new Avatars();
avatars.setCasual(menu.playing === 'explore'); // no fight: everyday clothes, for whoever lets the game choose
Object.assign(officerShaders, { compile: precompile, shadows: precompileShadows });
limpWorld(world);
scene.add(avatars.group);
Car.onFoot = () => (driving || riding ? avatars.obstacles() : [...avatars.obstacles(), player]);
avatars.onAir = (at, speed, rolled) => {
  const ground = world.groundAt(at.x, at.z, at.y + 0.3, 0.6);
  if (ground.mat === 'trampoline') return; // its springs are heard (toys/toys.ts)
  if (speed) {
    touchDown(underFoot(ground.mat, at.x, at.y, at.z), speed, at, rolled);
    const m = (speed * speed) / (2 * FALL.g);
    if (m > FALL.free && softness(ground.mat) > 0) effects.landed(at, ground.mat, hardFall(m) * softness(ground.mat)); // from a height: the ground's dust
  } else takeOff(underFoot(ground.mat, at.x, at.y, at.z), at);
};
/** A saddle, yours or one within 16 m of you. */
function saddle(what: 'horse' | 'bike', at: { x: number; y: number; z: number }, up: boolean, mine: boolean): void {
  if (mine) saddled(what, up);
  else if (Math.hypot(at.x - camera.position.x, at.z - camera.position.z) < 16) saddled(what, up, { x: at.x, y: at.y + 1, z: at.z });
}
avatars.onHands = (at, what, w) => weapon.remoteHands(at.clone().setY(at.y + 1.2), what, w); // another's reload, close by
const heardSteps = new HeardSteps();
avatars.onStep = (_name, at, speed, root) => {
  const far = at.distanceTo(camera.position);
  if (far > 60 || roofs.floorAt(at.x, at.z, at.y) !== null) return; // on a rope: it creaks (src/roofs/ways.ts)
  const ground = world.groundAt(at.x, at.z, at.y + 0.3, 0.6);
  const wet = wetGround(at.x, at.z, ground); // in a pond or ditch: a splash (world/water.ts)
  const loud = Math.min(1, 0.35 + speed / 5), how = heardSteps.take(performance.now() / 1000, far, loud);
  if (how) footstep(underFoot(ground.mat, at.x, at.y, at.z), loud, at, 0, how === 'near');
  if (wet) effects.splashes.step(at.x, at.z, wet, speed);
  else if (takesSnow(ground.mat)) snowPrints.step(root, root, at.x, at.y, at.z, root.rotation.y);
};
avatars.groundAt = (x, z, y) => toys?.floorAt(x, z, y) ?? roofs.floorAt(x, z, y) ?? world.groundAt(x, z, y + 0.3, 0.6).y;
/** The ladders and ropes over the roofs round the church (src/roofs/), fetched when you come near. */
const roofs = new Roofs({ world, scene, renderer, phone, prepare: precompile, shots: (o) => void prepareShotRaycasts(o, pace), bulbs: (n) => christmas.bulbsAt(n), lamps: (l) => weather.lamps.addOwn(l), stands: () => villagers.lookAgain() });
player.ways = avatars.ways = roofs;
// Out of their depth: their feet as low under a pond's level as a swimmer floats (world/water.ts FLOAT); they swim.
avatars.ladderAt = (x, z, y) => playTower.onLadder(x, z, y); // on the play tower's ladder: facing it, climbing
avatars.slideAt = (x, z, y) => playTower.onSlide(x, z, y); // going down its slide: sitting, facing down it
/** The trampolines and swings to play on (src/toys/toys.ts), once the gardens are there; never on a phone. */
let toys: import('./toys/toys').Toys | null = null;
// Standing in a pond or ditch: how deep the water is over their feet (the hands and the gun come up out of it).
avatars.wadeAt = (x, z, y) => {
  const level = waterLevel(x, z);
  return level === null ? 0 : Math.max(0, level - y);
};
avatars.swimAt = (x, z, y) => {
  const level = waterLevel(x, z);
  return level !== null && level - y > FLOAT - 0.1;
};
// The paint look's paint on the players' figures and the zombies (world/paintOn.ts): in a team match the shooter's team's colour.
const teamOf = (name: string) => (games.view.kind === 'teams' || games.view.kind === 'flag' ? games.view.teams?.[name] ?? null : null);
figurePaint.team = (name) => (teamOf(name ?? me?.username ?? '') ? online.get(name ?? me?.username ?? '') ?? null : null);
const paintScene: ShotScene = {
  figures: (out) => avatars.hitBoxes(out), zombies: zombies.hits, blocked: (a, b) => world.blocked(a, b, 0.25),
  target: (name, by) => avatars.canBeHit(name) && (!teamOf(name) || teamOf(name) !== teamOf(by)),
  zombie: (id, ray, color, size) => zombies.paint(id, ray, color, size),
  burst: (point, normal, color) => (effects.splash(point, normal, color, 0.45), splatSound(point)),
};
/** Paint from player `by` on `name` (you too), a hit this page only heard of: on the side facing `by`. */
function paintedBy(name: string, by: string): void {
  const mine = name === me?.username;
  const from = avatars.position(by);
  const at = mine ? new THREE.Vector3(player.x, player.feet, player.z) : avatars.position(name);
  const yaw = mine ? player.yaw : avatars.view(name)?.yaw;
  const gun = gunOf(by) ?? 'pistol';
  if (from && at && yaw !== undefined) paintFromAt(name, from, at, yaw, paintColour(by, new THREE.Color(GUN_PAINT[gun] ?? GUN_PAINT.pistol)), gunSplat(gun));
}
// Arriving by parachute (shared/parachute.mjs): everyone's on their figures (world/parachutes.ts), yours filmed
// from behind while you jump (world/dropView.ts).
const parachutes = new Parachutes();
parachutes.prepare = precompile; // its shaders built before it shows
parachutes.ground = (x, z, y) => world.groundAt(x, z, y, 0).y;
const myChute = new THREE.Group();
scene.add(myChute);
const dropView = new DropView((colour) => avatars.figure(me?.username ?? '', colour), myChute, (x, z, y) => world.groundAt(x, z, y, 0).y, (a, b) => world.blocked(a, b, 0.25));
dropView.wears = carPeople.wears = quadPeople.wears = heliPeople.wears = () => avatars.dressOf(me?.username ?? '');
dropView.motion = () => player.motion.strength; // the camera's movement, as the settings have it
dropView.fov = () => (weapon.enabled ? 0 : weapon.baseFov); // the view set back each frame (above) while no gun is up
avatars.onFigure = (name, root, body, colour, chute, open, air, dt, gaze) => parachutes.fly(name, root, body, colour, chute, open, air, dt, camera.position, gaze);
avatars.harnessed = (name) => parachutes.wears(name);
/**
 * Start a drop onto where you stand now (on the ground there, facing your way), or onto `at` facing its
 * yaw: from the drop's height over it, its reach behind it so it lands there without steering
 * (shared/parachute.mjs dropSize: lower in a game of two teams, which the server says with `low`). A skydive you steer yourself: the free fall, the canopy you open (or that opens by
 * itself), and a landing wherever you steer to. Alone when the rules allow it; together when the server says so,
 * from where it says (`sx`, `sz`). Alone a way in that leaves `edge` (the game's, or a Zombies place's) starts
 * straight over the place instead (shared/parachute.mjs dropFrom), and the edge keeps the drop inside.
 */
function beginDrop(at?: { x: number; z: number; yaw: number; feet?: number; sx?: number; sz?: number }, from?: { sx?: number; sz?: number; low?: 1 }, edge = world.bounds): void {
  if (driving || riding || horses.mounted >= 0 || horseCall.behind >= 0 || bikes.mounted) return;
  void parachutes.load(); // in case it isn't in yet
  const [x, z, yaw] = at ? [at.x, at.z, at.yaw] : [player.x, player.z, player.yaw];
  const told = from ?? at;
  const given = typeof told?.sx === 'number' && typeof told?.sz === 'number';
  const size = dropSize(from?.low === 1);
  const start = given ? { x: told!.sx!, z: told!.sz! } : edge ? dropFrom(x, z, yaw, (a, b) => edge.inside(a, b), size.reach) : dropStart(x, z, yaw, size.reach);
  player.place(start.x, start.z, (at ? at.feet ?? groundY(x, z) : player.feet) + size.height, yaw, player.pitch);
  player.startDrop();
  player.update(0, NO_INPUT, camera);
  dropView.begin();
}
/** Your figure for your parachute (world/dropView.ts), from your first drop on. */
let ownFigure: Body | null = null;
/** Your colour, as the others see it. */
const myColour = () => (me && online.get(me.username)) || '#e0733a';
/** After the player has moved: a drop filmed from behind (or the camera on its way back into your eyes). */
function filmDrop(dt: number): void {
  dropView.update(dt, camera, player, parachutes.has('', ownFigure));
}
/** The hint in a drop, with the keys of the way you play: the free fall's, then the canopy's. */
function dropPrompt(mode: 'kbm' | 'pad' | 'touch'): string {
  const move = mode === 'touch' ? t('prompt.stick') : key('move', mode);
  if (player.canopy !== null) return t('prompt.chute', { move });
  const [dive, open] = mode === 'touch' ? [t('touch.dive'), t('touch.open')] : [key('down', mode), key('jump', mode)];
  return t('prompt.fall', { move, dive, open });
}
/**
 * Jump pressed on the way down, as high up as out of a helicopter (shared/parachute.mjs DROP.jumpMin): your parachute opens, off the
 * church's tower as out of flying, with the admin's rule on and no game going on. Together the server looks at it too and
 * takes it away if it may not (server/game.mjs baseJump).
 */
player.base = () => {
  if (!mayBase()) return false;
  cordPulled = net.connected; // told right after where you are now, which the server judges it by
  if (footCam.outside) dropView.handover(camera, player.x, player.feet, player.z);
  return true;
};
let cordPulled = false;
let baseHint = 8; // s left to say so, standing that high up
const mayBase = (): boolean => rules.parachute !== false && combat.alive && !games.active && !rooms.current && !solo && !soloStarting && !trip && (net.connected || alone());
avatars.seatOf = (name) => carPeople.seat(name) ?? quadPeople.seat(name) ?? heliPeople.seat(name) ?? horses.seat(name) ?? bikes.seat(name); // a rider sits in the saddle as their horse (or bike, or car) is drawn
const chat = new Chat();
chat.paused = () => menu.open; // T and Enter belong to the menu while it is open
const combat = new Combat();
combat.counts = () => weapon.enabled && !games.peaceful;
const leaderboard = new Leaderboard();
// The controller in the pause menu: the D-pad moves between the open page's controls, ✕ presses (src/ui/padNav.ts).
const padNav = new PadNav(() => document.querySelector<HTMLElement>('#pause-panel [data-page]:not(.hidden)'));
// Zombies rooms in the Together tab (src/ui/rooms.ts, server/rooms.mjs): the list asked for while that tab shows.
const rooms = new Rooms(net, {
  me: () => me,
  watching: () => menu.open && !menu.onStartScreen && menu.tab === 'together',
  say: (text) => chat.system(text),
});
duelLine.room = () => rooms.current?.duel; // Zombies in rooms: which one is yours
const admin = new AdminPanel();
const netStatus = document.getElementById('net-status')!;
const onlineBox = document.getElementById('online')!;
const online = new Map<string, string>(); // name -> colour
/** Who is online: in the HUD, and in the menu's Together tab with a dot in each player's colour. Names are text, never HTML. */
function showOnline(): void {
  const here = new Map([...online].filter(([n]) => !isGuard(n))); // the people: a flag game's guards are not online
  onlineBox.replaceChildren();
  const list = document.getElementById('tog-players')!;
  list.replaceChildren();
  document.getElementById('tog-online')!.classList.toggle('hidden', !me || here.size === 0);
  if (!me || here.size === 0) return;
  const count = rules.maxPlayers === 0 ? t('online.countOpen', { n: here.size }) : t('online.count', { n: here.size, max: rules.maxPlayers ?? 16 }); // 0: no number (server/capacity.mjs)
  const title = document.createElement('div');
  title.textContent = count;
  onlineBox.append(title);
  document.getElementById('tog-count')!.textContent = count;
  // In the HUD you and at most three others, then how many more (32 at a LAN night would run down the screen);
  // the menu's Together tab lists everyone.
  const HUD_NAMES = 4;
  let shown = 0;
  for (const [name, color] of [...here].sort(([a], [b]) => Number(b === me?.username) - Number(a === me?.username))) {
    const label = name === me.username ? t('online.you', { name }) : name;
    if (shown < HUD_NAMES) {
      const row = document.createElement('div');
      row.textContent = label;
      row.style.color = color;
      onlineBox.append(row);
    } else if (shown === HUD_NAMES) {
      const more = document.createElement('div');
      more.textContent = t('online.more', { n: here.size - HUD_NAMES });
      onlineBox.append(more);
    }
    shown++;
    const item = document.createElement('li');
    const dot = document.createElement('i');
    dot.style.background = color;
    item.append(dot, label);
    list.append(item);
  }
}

const $ = (id: string) => document.getElementById(id)!;
/** House rules in multiplayer, set by the admin in the settings; alone everything is allowed. */
const ANYTHING_GOES: Rules = { flying: true, spawn: true, names: true, maxPlayers: 16, portals: true, travel: true, paintball: false, parachute: true, heli: true };
let rules = ANYTHING_GOES;
const flyBox = $('set-flying') as HTMLInputElement;
const spawnBox = $('set-spawn') as HTMLInputElement;
const namesBox = $('set-names') as HTMLInputElement;
const maxSlider = $('set-max') as HTMLInputElement;
const portalsBox = $('set-portals') as HTMLInputElement;
const travelBox = $('set-travel') as HTMLInputElement;
const paintballBox = $('set-paintball') as HTMLInputElement;
const parachuteBox = $('set-parachute') as HTMLInputElement;
const heliBox = $('set-heli') as HTMLInputElement;
// The admin can move extremely fast (Yoshi): their own choice, kept on this device; the server lets an admin that fast.
const turboBox = $('set-turbo') as HTMLInputElement;
try {
  turboBox.checked = localStorage.getItem('briel.turbo') === '1';
} catch {
  // storage blocked: off
}
function applyTurbo(): void {
  // Together the admin; alone the admin's session too (its role from the server), as the speed is this page's own then.
  player.turbo = (me?.role === 'admin' || (!me && sessionAdmin())) && turboBox.checked ? 15 : 1;
}
turboBox.addEventListener('change', () => {
  try {
    localStorage.setItem('briel.turbo', turboBox.checked ? '1' : '0');
  } catch {
    // storage blocked: for this visit
  }
  applyTurbo();
});
// L turns the admin's turbo on or off without the menu (Yoshi, 18 Nov 2026: "a dedicated letter"); L is free and on
// the same place on AZERTY and QWERTY. Only for the admin: for anyone else the key does nothing.
window.addEventListener('keydown', (e) => {
  if (e.code !== 'KeyL' || e.repeat || e.ctrlKey || e.metaKey || e.altKey || typing(e)) return;
  if (!(me?.role === 'admin' || (!me && sessionAdmin()))) return;
  turboBox.checked = !turboBox.checked;
  turboBox.dispatchEvent(new Event('change')); // kept on this device and applied, as a click on the box
  hud.announce(t(turboBox.checked ? 'adm.turboOn' : 'adm.turboOff'), t('adm.turboKey'));
});
function applyRules(next: Rules): void {
  rules = next;
  // No flying in the Zombies game (out of their reach for good; the server holds to it too).
  player.canFly = next.flying && !games.zombies && !games.flagOn; // nor in Steal the flag
  if (!player.canFly) player.flying = false;
  flyBox.checked = next.flying;
  spawnBox.checked = next.spawn ?? false;
  namesBox.checked = next.names;
  portalsBox.checked = next.portals ?? true;
  travelBox.checked = next.travel ?? true;
  paintballBox.checked = next.paintball ?? false;
  parachuteBox.checked = next.parachute ?? true;
  heliBox.checked = next.heli ?? true;
  menu.setChildSafe(next.paintball ?? false); // child-friendly for everyone: Action plays as Paintball
  if (document.activeElement !== maxSlider) maxSlider.value = next.maxPlayers ? String(next.maxPlayers) : ''; // a number field now: not while the admin types; empty: no number
  avatars.showNames = next.names && !games.hideOthers;
}
/** Spawning with /name: alone always; together the admin always, the others when the admin allows it (off at first). */
function maySpawn(): boolean {
  return !me || rules.spawn || me.role === 'admin';
}
/**
 * A house rule switch: sent to the server, which tells everyone (and this page) the new rules. Flipped
 * while the connection is down (a tab woken from sleep, reconnecting), it springs back and says so:
 * it used to stay on while the server never heard of it.
 */
function ruleSwitch(box: HTMLInputElement, rule: keyof Rules): void {
  box.addEventListener('change', () => {
    if (!net.connected) {
      box.checked = !box.checked;
      chat.system(() => t('adm.notConnected'));
      hud.setPrompt(t('adm.notConnected'));
      return;
    }
    net.send({ t: 'rules', [rule]: box.checked });
  });
}
ruleSwitch(flyBox, 'flying');
ruleSwitch(spawnBox, 'spawn');
ruleSwitch(namesBox, 'names');
ruleSwitch(portalsBox, 'portals');
ruleSwitch(travelBox, 'travel');
ruleSwitch(paintballBox, 'paintball');
ruleSwitch(parachuteBox, 'parachute');
ruleSwitch(heliBox, 'heli');
// How many may play: any whole number from 2 up, or empty (0) for as many as the server carries (server/capacity.mjs; the
// server checks it again). Else back to the rule.
maxSlider.addEventListener('change', () => {
  const n = Number(maxSlider.value.trim());
  if (Number.isSafeInteger(n) && (n === 0 || n >= 2)) net.send({ t: 'rules', maxPlayers: n });
  else maxSlider.value = rules.maxPlayers ? String(rules.maxPlayers) : '';
});
let wasTogether = false; // playing with the others until this account change
let homeUser: string | null = null; // the account the homes' locks were last set for
/** Out of a home that is locked for this player (its lock came back while they stood in it): in front of it, at its portal. */
function putOutside(): void {
  if (driving || riding || helis.aboard) return;
  let home = homeAt(player.x, player.z, player.feet);
  if (!home && !player.flying && player.chute === null && inEndGarden(player.x, player.z, player.feet) && !homeLocks.isOpen('molenhoek_end')) {
    // The end house's fenced garden, which is only reached through the house: together the server moves the player (its copy
    // walks under the movement budget, so a move of the page's own would be pulled back across the house); alone the page does.
    if (net.connected) return net.send({ t: 'unstuck' });
    if (down()) return; // reconnecting: the server moves them once it is back
    home = 'molenhoek_end';
  }
  if (!home || homeLocks.isOpen(home)) return;
  const to = PORTALS.find((p) => p.id === home);
  if (to) return arrive(to, null);
  const out = findHome(home)?.out; // a home without a portal: its own spot in front of it, as the server's (server/homeGate.mjs)
  if (out) {
    player.place(out[0], out[1], groundY(out[0], out[1]), out[2], 0);
    player.update(0, NO_INPUT, camera);
  }
}
/**
 * Alone or together: joining with the PIN and the admin's login work on the start screen, before
 * the world exists (src/start.ts). The world follows, once it is there and on every change
 * (onAccount, below the server's messages): the menu's Together and admin parts, the house rules,
 * and the connection to the others.
 */
/**
 * Every home open to the admin, from the start button on: the world can be here before it (src/start.ts headStart), while
 * whoever sits down at this computer may still log the admin out. Nothing private is fetched until it is known who plays.
 */
function homesForAdmin(account: Me | null): void {
  homeLocks.setAdmin(menu.world !== 'none' && (account?.role === 'admin' || (!account && sessionAdmin())));
  if (!account) void homesForAccount();
}
/** Playing alone while logged in: the homes your account opens (together the server's welcome says so). */
async function homesForAccount(): Promise<void> {
  const alone = () => !me && !joinPending() && menu.world !== 'none' && sessionAccount();
  if (!alone()) return;
  const mine = await api.account().catch(() => null);
  if (mine?.homes?.length && alone() && mine.username === startName()) homeLocks.grant(mine.homes, mine.homes);
}
function followAccount(account: Me | null): void {
  queueMicrotask(applyTurbo); // after `me` is set below: the admin's speed, or back to normal
  // The main house, the bungalow and the end house open only with their codes, alone and together (src/world/homeLocks.ts).
  // The admin needs none; a new session (joining, another account) starts locked, as the server has no grant for it. A Zombies game alone stops, on
  // leaving too (an account that played alone logs out): what follows clears its zombies and guns, and it ran on without them.
  stopSolo();
  if (account) helis.leaveNow(); // a new session: out of the helicopter (together the server's welcome says who sits where)
  // The admin sees every inside, playing together and playing alone (the session is the admin's then: the server
  // gives a home's inside to an admin session, and to no other without the code).
  homesForAdmin(account);
  if (account && (!wasTogether || account.username !== homeUser)) homeLocks.lockAll();
  homeUser = account?.username ?? null;
  // Together everyone walks and runs at the real pace; alone, the speed you chose (the server holds
  // running to the real pace too, server/game.mjs).
  player.walkSpeed = account ? REAL_WALK : menu.walkSpeed;
  menu.lockSpeed(account ? REAL_WALK : null);
  if (!account) glass.repair(); // leaving the others: whole panes again
  if (!account) weather.setServer(null); // alone: the settings' own weather again
  wasTogether = !!account;
  $('mp-join-here').classList.toggle('hidden', !!account);
  $('mp-leave').classList.toggle('hidden', !account);
  $('scores-col').classList.remove('hidden'); // the board of best Zombies runs, alone too
  chat.setEnabled(true); // alone too, for commands (/location kerk)
  chat.setAlone(!account);
  admin.show(account?.role === 'admin' ? account.username : null);
  $('newround-btn').classList.toggle('hidden', account?.role !== 'admin');
  $('clearfurn-btn').classList.toggle('hidden', account?.role !== 'admin');
  $('resetfurn-btn').classList.toggle('hidden', !!account && account.role !== 'admin');
  showAdminParts();
  if (!account) applyRules(ANYTHING_GOES);
  weapon.setAdminWeapons(!account || account.role === 'admin');
  leaderboard.show(!!account); // the best Zombies runs for everyone to see; the fights' totals together only
  rooms.follow(account);
  if (!account) duelLine.set(null);
  $('game-admin').classList.toggle('hidden', account?.role !== 'admin');
  if (!account) {
    followGame({ kind: 'free' }); // with its clean-up: the server's zombies, rewards and Zombies kit go too
    clowns.setAll(CLOWN_DEFAULTS); // alone: the starting clowns again
  }
  if (account) net.connect();
  else {
    net.disconnect();
    avatars.clear();
    online.clear();
    for (const c of cars) c.driver = c.passenger = null; // alone, the cars are yours
    helis.apart(); // and the helicopters (src/heliPilot.ts)
    getOffBehind(false); // off from behind a rider who is gone now
    horses.reset(); // and the horses back on their walks
    jumping.welcome(null);
    horseCall.forget(); // none called by anyone now
    bikes.reset(); // and the bikes nobody else rides now
    combat.me = '';
    combat.reset([], 10, null);
    loadLocalFurniture();
    loadLocalCars(); // the Teslas placed alone, instead of the shared ones
  }
  showOnline();
  combat.setActive(!!account && weapon.enabled);
  showSoloButton();
}
// Another language: the texts made here that aren't drawn every frame (the modules redraw their own).
onLang(() => {
  showOnline();
  netStatus.textContent = netText();
  if (menu.open && !menu.onStartScreen && me?.role === 'admin') admin.show(me.username);
});

chat.onSend = (text) => {
  if (text.startsWith('/')) command(text);
  else if (me) net.send({ t: 'chat', text });
  else chat.system(() => t('chat.aloneHint')); // alone nothing is sent anywhere: only commands
};
games.onSend = (msg) => net.send(msg);
// Zombies: a short banner as each wave begins (the big italic line, as on arriving through a portal).
games.onWave = (z) => hud.announce(...waveBanner(z, zombies.worn.filter((c) => z.crew?.includes(c))), READ);
games.onBeaten = (wave, mine, whole) => {
  hud.announce(...beatenBanner(wave, mine, whole), READ);
  if (weapon.enabled) combat.waveBeaten();
};
const bigLine = new BigLine();
const matchCalls = new MatchCalls();
/** A match between teams calls out the lead, the last tags, the last minute and the last ten seconds (ui/matchCalls.ts). */
function callMatch(): void {
  const now = net.connected ? games.match() : null;
  for (const call of matchCalls.step(now)) {
    if (combat.alive || call !== 'tick') combat.matchCall(call);
    if (call === 'tick' || !now) continue;
    const how = now.mine > now.theirs ? 'match.ahead' : now.mine < now.theirs ? 'match.behind' : 'match.even';
    const sub = now.round ? t(games.view.flag?.assault?.def === games.team ? 'match.hold' : 'match.take') : t(how, { a: now.mine, b: now.theirs });
    hud.announce(t(`match.${call}`), call === 'nearly' || call === 'nearlyThem' ? t('match.goal', { a: now.mine, b: now.theirs, goal: now.goal ?? 0 }) : sub);
  }
}
/** Zombies together: the teammates who are down, where they lie (ui/tactics.ts, both maps); not yourself. */
const downedMates = () => (games.zombies && me ? games.view.zombies?.down ?? [] : []).flatMap((name) => {
  const at = name === me?.username ? null : avatars.position(name);
  return at ? [{ name, x: at.x, y: at.y, z: at.z }] : [];
});
// The admin's games: a game starts at once; stopping one is asked again in the page, since a slip of the
// finger would end it for everyone.
const stopAsk = $('stop-confirm');
const zombieWaveControl = new ZombieWaveControl((wave) => {
  if (net.connected && me?.role === 'admin') net.send({ t: 'zwave', wave });
  else if (!me) soloWave(wave); // alone: the horde in this page (the admin's session only)
});
/** The wave picker works: together for the admin (the server decides), alone in Zombies for the admin's session. */
const waveAllowed = () => (net.connected && me?.role === 'admin') || (!me && !!solo && sessionAdmin());
/**
 * The admin tab's parts: all of them together; for the admin's session playing alone, what works in this page
 * (turbo, the solo Zombies' wave picker) and a line that the rest is for playing together (index.html .adm-together).
 */
function showAdminParts(): void {
  const alone = !me && sessionAdmin();
  $('set-admin').classList.toggle('hidden', me?.role !== 'admin' && !alone);
  $('set-admin').classList.toggle('alone', alone);
  applyTurbo();
  zombieWaveControl.update(games.view, waveAllowed());
}
document.querySelectorAll<HTMLButtonElement>('[data-game]').forEach((b) =>
  b.addEventListener('click', () => {
    stopAsk.classList.toggle('hidden', b.dataset.game !== 'free' || !games.active);
    if (b.dataset.game !== 'free') net.send({ t: 'mode', kind: b.dataset.game, ...(b.dataset.game === 'zombies' ? { place: ($('zombies-place-admin') as HTMLSelectElement).value } : b.dataset.field ? { place: b.dataset.field } : {}) });
  }),
);
// "Blue starts here" (or red): the teams game's start where the server has the admin (server/host.mjs mark); the message
// names only the team, and the server's answer comes as a line in the chat.
document.querySelectorAll<HTMLButtonElement>('[data-teamstart]').forEach((b) => b.addEventListener('click', () => net.send({ t: 'teamstart', team: b.dataset.teamstart })));
$('stop-yes').addEventListener('click', () => {
  stopAsk.classList.add('hidden');
  net.send({ t: 'mode', kind: 'free' });
});
$('stop-no').addEventListener('click', () => stopAsk.classList.add('hidden'));
// Lift every lockout on joining (wrong PINs, kicks), for a meetup where a few typos or one kick keep people out.
$('set-unlock').addEventListener('click', async () => {
  const msg = $('set-unlock-msg');
  try {
    await api.unlock();
    msg.textContent = t('adm.unlocked');
    msg.classList.remove('bad');
  } catch (e) {
    msg.textContent = errorText(e)();
    msg.classList.add('bad');
  }
});
weapon.onGlassHit = (i, point, from, normal, pane, w) => {
  // A pistol's or a rifle's first bullet cracks a pane, the next one breaks it; the shotgun and the sniper rifle break it at once.
  const light = w === 'pistol' || w === 'rifle';
  if (light && glass.crack(i, point)) net.send({ t: 'crack', i, x: Math.round(point.x * 100) / 100, y: Math.round(point.y * 100) / 100, z: Math.round(point.z * 100) / 100 });
  else if (glass.cracked(i) || !light ? glass.break(i, point, from) : false) net.send({ t: 'glass', i });
  else if (glass.locked(i)) {
    // A locked home's panes hold: the bullet chips off, and the way in is explained.
    effects.shot(point, normal, 'black_glass', pane);
    if (i >= HALL_PANES.glass) return;
    lockHint = 4;
    lockKey = homeLocks.homeOfPane(i) ? 'prompt.locked' : 'prompt.multiplayerOnly';
  }
};
/** A blow by `who` (a player, an officer, a zombie) with `w`, from where they are: which way a figure rocks or falls (net/limp.ts). */
function blowBy(who: string, w?: string): Blow | undefined {
  const at = who === me?.username ? player : who === 'a zombie' || who === 'a big zombie' ? zombies.nearest(player.x, player.z) : avatars.position(who);
  return at ? { x: at.x, z: at.z, power: PUSH[w ?? ''], up: w === 'bazooka' || w === 'grenade' || w === 'claymore' ? 0.5 : 0 } : undefined;
}
let blowFrom: Blow | undefined; // where the hurt that comes next is from
combat.onDamage = (hard) => {
  // Your figure flinches when you are hurt, as others' do when you hit them; the view is knocked the way the blow goes, by how hard it was.
  footCam.flinch(blowFrom);
  const push = blowFrom ? seen(player.x - blowFrom.x, player.z - blowFrom.z, player.yaw) : { ahead: -1, right: 0 };
  camWeight.blow(push.ahead, push.right, hard);
  rumble(0.25 + 0.6 * hard, 0.2 + 0.35 * hard, 90 + 110 * hard);
  blowFrom = undefined;
};
weapon.onPlayerHit = (name, body, head, point, spot, w) => {
  if (games.spares(name)) return; // your own team in the teams game, unless hardcore rules have it count
  effects.hit(point, spot, point.clone().sub(camera.position).normalize());
  if (down()) return; // reconnecting: no hit is decided here, and none could be sent
  if (alone() && police.hit(name, body * WEAPON_SPECS[w].body + head * WEAPON_SPECS[w].head, { x: player.x, z: player.z, power: PUSH[w], at: point, head: head > 0 })) return combat.hitMarker(false, head > 0); // alone, an officer (world/police.ts)
  avatars.flinch(name, { x: player.x, z: player.z, power: PUSH[w], at: point, head: head > 0 }); // it takes them where it landed (net/limp.ts)
  if (!avatars.canBeHit(name)) return;
  if (games.friend(name)) combat.ownSide();
  else combat.hitMarker(false, head > 0);
  net.send({ t: 'hit', target: name, w, body, head }); // `w`: the gun that fired it (a sniper's bullet lands a moment later)
};

/** Which way a hit came from, relative to where you look (0 = ahead, positive = left). */
function hitAngle(by: string): number | null {
  // A zombie's swipe: from the nearest one (the server names only the kind).
  const at = by === 'a zombie' || by === 'a big zombie' ? zombies.nearest(player.x, player.z) : avatars.position(by);
  if (!at) return null;
  return Math.atan2(-(at.x - player.x), -(at.z - player.z)) - player.yaw;
}
const weaponName = (w: string) => (w === 'grenade' || w in SPECS ? shownWeapon(w as WeaponId | 'grenade') : w === 'claymore' ? mineName() : w === 'turret' ? t('loot.turret') : w === 'wreck' ? t(paintball.on ? 'veh.feedPaint' : 'veh.feed') : '');
/** A claymore's name, or in paintball a paint mine's. */
const mineName = () => t(paintball.on ? 'loot.paintMine' : 'loot.claymore');

/**
 * Zombies' rewards (shared/loot.mjs): what you have (`kit`: the guns with bigger magazines, the scope,
 * claymores and rows of stakes carried), from the server together or this page's own loot alone.
 * `holdT`: how long the grenade key is held (a tap throws a grenade, held it places a claymore you
 * carry); `stakeT` the reload key (a tap reloads, held it plants a row of the stakes you carry);
 * `useT` the Use key with nothing to use (held, it sets up the turret you carry).
 */
type Kit = { ammo: string[]; scope: boolean; claymores: number; stakes?: number; turrets?: number; armor?: number; nades?: number };
const NO_KIT = { ammo: [], scope: false, claymores: 0, stakes: 0, turrets: 0, armor: 0, nades: 0 };
let kit = { ammo: [] as string[], scope: false, claymores: 0, stakes: 0, turrets: 0, armor: 0, nades: 0 };
let holdT = 0;
let stakeT = 0;
let useT = 0;
let rewardWait = 0;
let placementRequest = 0;
let placementSent = 0;
let placementResult: { id: number; ok: boolean; why?: string; a?: number; b?: number } | null = null;
let placementPoint: { x: number; z: number; kind: string; yaw: number } | null = null;
const HOLD_S = 0.8;
function applyKit(k: Kit, fresh?: string): void {
  const soaked = k !== NO_KIT && combat.alive && (k.armor ?? 0) < kit.armor; // your vest took a swipe
  kit = { ammo: [...k.ammo], scope: k.scope, claymores: k.claymores, stakes: k.stakes ?? 0, turrets: k.turrets ?? 0, armor: k.armor ?? 0, nades: k.nades ?? 0 };
  weapon.setKit(kit.ammo, kit.scope, fresh);
  grenades.extra = kit.nades;
  combat.setArmor(kit.armor);
  if (soaked) rewards.soaked();
}
/** The scope found in Zombies off the guns, or back on (B, R3, or a tap on the ammo counter on a phone). */
function switchScope(): void {
  if (!weapon.scopeOwned) return;
  const on = weapon.toggleScope();
  hud.announce(t(on ? 'loot.scopeOn' : 'loot.scopeOff'), t(on ? 'loot.scopeOnSub' : 'loot.scopeOffSub', { key: key('scope', menu.mode ?? 'kbm') }));
}
document.getElementById('ammo')!.addEventListener('click', () => {
  if (document.body.classList.contains('touch')) switchScope();
});

/** What you just took: on your gun or in your pocket, said in a banner and the chat. `hp`: your health after a first-aid kit. */
function gift(kind: string, w: string | undefined, k: Kit, hp?: number): void {
  applyKit(k, kind === 'ammo' ? w : undefined);
  if (bought === kind) paid(kind);
  const here = new THREE.Vector3(player.x, player.feet, player.z);
  if (kind === 'medkit' && hp !== undefined) {
    const n = Math.max(0, hp - combat.hp);
    combat.hurt(hp);
    rewards.pickup('medkit', here);
    hud.announce(t('loot.medkit'), t('loot.medkitSub', { n }));
  } else if (kind === 'gun' && w && w in SPECS) {
    weapon.give(w as WeaponId);
    rewards.pickup('gun', here);
    hud.announce(t('loot.gun'), t('loot.gunSub', { w: weaponName(w) }));
  } else if (kind === 'rifle' && w === 'rifle') {
    weapon.give('rifle');
    rewards.pickup('rifle', here);
    hud.announce(t(paintball.on ? 'paint.rifle' : 'loot.rifle'), t('loot.rifleSub'));
  } else if (kind === 'laser' && w === 'laser') {
    weapon.giveLaser(); // cool, its cell full, in your hands; its keys shown a moment (the server's own gun the same: server/laserGate.mjs)
    hud.announce(t(paintball.on ? 'paint.laser' : 'loot.laser'), t('loot.laserSub'));
  } else if (kind === 'armor') hud.announce(t('loot.armor'), t('loot.armorSub', { n: LOOT.armor }));
  else if (kind === 'nades') hud.announce(t(paintball.on ? 'loot.nadesPaint' : 'loot.nades'), t('loot.nadesSub', { n: LOOT.nades, key: key('grenade', menu.mode ?? 'kbm') }));
  else if (kind === 'lull') hud.announce(t('loot.lull'), t('loot.lullSub', { n: LOOT.lullMs / 1000 }));
  if (kind === 'ammo' && w && w in SPECS) {
    const name = weaponName(w);
    const n = weapon.magOf(w as WeaponId);
    hud.announce(t(paintball.on ? 'loot.ammoPaint' : 'loot.ammo'), t('loot.ammoSub', { w: name, n }));
  } else if (kind === 'scope') hud.announce(t('loot.scope'), t('loot.scopeSub', { key: key('scope', menu.mode ?? 'kbm') }));
  else if (kind === 'claymore') hud.announce(mineName(), t('loot.mineSub', { key: key('grenade', menu.mode ?? 'kbm') }));
  else if (kind === 'stakes') hud.announce(t('loot.stakes'), t('loot.stakesSub', { key: key('reload', menu.mode ?? 'kbm') }));
  else if (kind === 'turret') hud.announce(t('loot.turret'), t('loot.turretSub', { key: key('use', menu.mode ?? 'kbm') }));
}
/** Where something goes on the ground `ahead` m in front of you, or null (a wall between, a drop or a step up). */
function spotAhead(ahead: number): { x: number; y: number; z: number } | null {
  const fx = -Math.sin(player.yaw), fz = -Math.cos(player.yaw);
  const x = player.x + fx * ahead, z = player.z + fz * ahead;
  const y = world.groundAt(x, z, player.feet + 0.4, 0).y;
  if (Math.abs(y - player.feet) > 0.6 || world.blocked({ x: player.x, y: player.feet + 0.3, z: player.z }, { x, y: y + 0.3, z })) return null;
  return { x, y, z };
}
/** Place a claymore you carry on the ground a step in front of you, facing where you look. */
function placeClaymore(): void {
  const at = spotAhead(0.9);
  if (!at) {
    chat.system(() => serverText('zMineSpot', {}, ''));
    return;
  }
  if (net.connected) net.send({ t: 'claymore', ...at, yaw: player.yaw });
  else if (solo) {
    const r = solo.loot.place(SOLO_ME, { x: player.x, y: player.feet, z: player.z }, { ...at, yaw: player.yaw }, performance.now());
    if (r.mine) weapon.planting(), applyKit(solo.loot.kit(SOLO_ME));
    else chat.system(() => serverText(r.why === 'max' ? 'zMineMax' : r.why === 'none' ? 'zMineNone' : 'zMineSpot', {}, ''));
  }
}
/** Set up the turret you carry on the ground a step in front of you; it aims and shoots by itself (the server's, together). */
function setUpTurret(): void {
  const at = spotAhead(1.0);
  if (!at) {
    chat.system(() => serverText('zMineSpot', {}, ''));
    return;
  }
  if (net.connected) net.send({ t: 'turret', ...at, yaw: player.yaw });
  else if (solo) {
    const r = solo.loot.placeTurret(SOLO_ME, { x: player.x, y: player.feet, z: player.z }, { ...at, yaw: player.yaw }, performance.now());
    if (r.turret) weapon.planting(), applyKit(solo.loot.kit(SOLO_ME));
    else chat.system(() => serverText({ none: 'zTurretNone', max: 'zTurretMax', all: 'zTurretAll', spot: 'zMineSpot' }[r.why ?? 'spot'], {}, ''));
  }
}
/**
 * A turret shot at zombie `zid`: it turns there and flashes, its shot is heard (softly, near ones only),
 * and the zombie gets a puff (or paint).
 */
function turretShot(tid: number, zid: number, rounds: number): void {
  const at = zombies.chest(zid);
  const muzzle = rewards.fire(tid, at, rounds);
  if (!muzzle || camera.position.distanceTo(muzzle) > 45) return;
  weapon.remoteShot(muzzle, 'rifle', 0.35);
  if (!at) return;
  const way = at.clone().sub(muzzle).normalize();
  effects.zombieHit(at, way);
  partTwo.blood?.struck(at, way);
}
/** Plant a row of the stakes you carry across where you look, a long step in front of you (how wide is the floor's, on the server together). */
function plantStakes(): void {
  const at = spotAhead(1.3);
  if (!at) {
    chat.system(() => serverText('zStakesSpot', {}, ''));
    return;
  }
  if (net.connected) net.send({ t: 'stakes', ...at, yaw: player.yaw });
  else if (solo) {
    const r = solo.loot.placeStakes(SOLO_ME, { x: player.x, y: player.feet, z: player.z }, { ...at, yaw: player.yaw });
    if (r.row) weapon.planting(), applyKit(solo.loot.kit(SOLO_ME));
    else chat.system(() => serverText(r.why === 'max' ? 'zStakesMax' : r.why === 'none' ? 'zStakesNone' : 'zStakesSpot', {}, ''));
  }
}
const youName = () => me?.username ?? t('char.you');
/** A cat hit by a bullet, or caught in your blast (`w` 'grenade' or 'bazooka'). */
function catHit(i: number, point: THREE.Vector3, w: string): void {
  effects.puff(point); // a cartoon puff (or paint), no blood
  if (noShoot(player.x, player.z)) return; // not from the school grounds, in a team match too (the server refuses it)
  if (!cats.hit(i)) return;
  combat.hitMarker(true);
  combat.kill(youName(), t('char.cat'), false, weaponName(w));
  police.crime('animal'); // alone: heat (world/police.ts); together the server's (server/police.mjs)
  net.send({ t: 'cat', i, w });
}
weapon.onCatHit = (i, point) => catHit(i, point, weapon.current);
/**
 * A villager hit by your bullet or paintball, or caught in your blast (`w` 'grenade' or 'bazooka'): in Action it
 * cries out and tips over (a cartoon puff, no blood; no points), in Paintball the paint sticks to its clothes and
 * it jumps. world/villagers.ts says who can be hit (never a child, a dog or someone with a child, never on the
 * school grounds); in multiplayer the server checks it again and tells the others.
 */
const villagerSent: { ids: number[]; w: string; next: number; waiting: boolean } = { ids: [], w: '', next: 0, waiting: false };
function villagerHit(id: number, point: THREE.Vector3, w: string): void {
  if (noShoot(player.x, player.z)) return; // not from the school grounds, in a team match too (the server refuses it)
  if (down()) return; // reconnecting: no fall the server never hears of
  // Together, no more than the server will take in its next message (a blast's few, a shot's fewer): what it would
  // drop is not shown here either, so this page never shows a fall the others don't see.
  const blast = w === 'grenade' || w === 'bazooka';
  if (net.connected && !villagerSent.ids.includes(id) && villagerSent.ids.length >= (blast ? VILLAGER_HIT_MAX : VILLAGER_SHOT_MAX)) return;
  if (net.connected && blast && villagers.strayed(id) > 9) return; // run off (world/fright.ts): the server counts a blast from where its clock has them
  if (paintball.on) {
    if (!villagers.canPaint(id)) return;
    villagers.splat(id, GUN_PAINT[w] ?? GUN_PAINT.pistol, VILLAGER_PAINT_S);
    effects.puff(point);
    combat.hitMarker(false);
  } else {
    if (!villagers.hit(id, { x: player.x, z: player.z, power: PUSH[w] })) return;
    effects.puff(point);
    combat.hitMarker(true);
    combat.kill(youName(), t('char.villager'), false, weaponName(w));
    police.crime('villager'); // alone: heat (world/police.ts); together the server's (server/police.mjs)
  }
  // One message for all a shot or a blast caught (a shotgun's pellets, a grenade), and no sooner after the last
  // than the server takes one (VILLAGER_HIT_MS, with room for the network's jitter): held fire is gathered.
  if (!net.connected || villagerSent.ids.includes(id)) return;
  villagerSent.ids.push(id);
  villagerSent.w = w;
  if (villagerSent.waiting) return;
  villagerSent.waiting = true;
  setTimeout(() => {
    villagerSent.waiting = false;
    villagerSent.next = performance.now() + VILLAGER_HIT_MS + 60;
    if (net.connected) net.send({ t: 'vil', ids: villagerSent.ids, w: villagerSent.w });
    villagerSent.ids = [];
  }, Math.max(0, villagerSent.next - performance.now()));
}
weapon.villagerAt = (ray, max) => villagers.rayHit(ray.origin, ray.direction, max);
weapon.onVillagerHit = (id, point, w) => villagerHit(id, point, w);
weapon.baubleAt = (ray, max, out) => baubles.at(ray, max, out);
weapon.onBaubleHit = (id, paint) => baubles.hit(id, paint);
// A zombie's cobblestone in the air (world/hurler.ts): your shot breaks it. Together the server checks that and says so; without its word the stone is back.
weapon.stoneAt = (ray, max, out) => zombies.stoneOn(ray, max, out);
weapon.onStoneHit = (n, w) => {
  if (down() || noShoot(player.x, player.z)) return;
  zombies.shootStone(n);
  combat.hitMarker(false);
  if (net.connected) net.send({ t: 'zpop', n, w });
  else if (solo?.horde.pop(n, performance.now())) {
    zombies.stoneEnds(n, 'shot', null);
    solo.stall.stone(SOLO_ME);
    stallChip.set(solo.stall.view(SOLO_ME));
  }
};
zombies.stonesTo = {
  scene, effects,
  me: () => (net.connected && combat.alive && !driving && !riding ? { x: player.x, feet: player.feet, z: player.z, tall: player.crouching ? 1.25 : 1.8 } : null),
  onEnd: (at, how, struck) => {
    if (struck) looseProps.shot(struck.point, struck.normal, struck.on); // a post rings, a bin rocks
    if (struck) toys?.shot(struck.point, camera.position, struck.on);
    const near = 1 - camera.position.distanceTo(at) / 7;
    if (near > 0 && how !== 'shot') camWeight.quake(0.35 * near);
  },
};
/** One hit you: you stumble, and on a single rope your balance is gone. */
function stoned(): void {
  player.stagger(0.7);
  roofs.struck();
}
baubles.send = (i) => (net.send({ t: 'bauble', i }), net.connected); // the server checks and tells everyone (server/baubles.mjs)
// The candles and the bell's rope in the church, its clock and bells (world/churchLife.ts); the server checks both (server/churchLife.mjs).
const churchLife = new ChurchLife(churchAccess, { bells: roadLife.bells, send: (m) => (net.send(m), net.connected) });
const churchWay = new THREE.Vector3();
/** A clown hit by your bullet or caught in your blast: it honks and falls over. `spot`: where paintball's paint sticks on him. */
function clownHit(id: number, point: THREE.Vector3, w: string, spot?: Spot): void {
  effects.puff(point, spot); // the same cartoon puff
  if (noShoot(player.x, player.z)) return; // not from the school grounds, in a team match too (the server refuses it)
  if (down()) return; // reconnecting: no hit decided here
  const result = clowns.hit(id, w, alone()); // a strongman takes many hits
  if (!result) return;
  combat.hitMarker(result === 'down');
  if (result === 'down') combat.kill(youName(), whoName(clowns.name(id)), false, weaponName(w));
  net.send({ t: 'clownhit', id, w });
}
/** Where a strongman's rock lands or he stomps: dust, a shake if you're close, and (alone) your health. */
clowns.onLand = (at, what) => {
  effects.impact(at, new THREE.Vector3(0, 1, 0), 'cat');
  const near = Math.max(0, 1 - camera.position.distanceTo(at) / (what === 'stomp' ? 25 : 14));
  if (near > 0) {
    camWeight.quake(near * (what === 'stomp' ? 0.8 : 0.5));
    rumble(near, near * 0.6, 200);
  }
  // In multiplayer the server decides who is hurt; alone it's decided here.
  if (!alone() || !combat.alive || driving || riding || helis.aboard || !weapon.enabled || Math.abs(player.feet - at.y) > 2.5) return;
  const f = KINDS.strongman.fight;
  const hp = what === 'stomp' ? hurtBy(Math.hypot(player.x - at.x, player.z - at.z), f.stompRadius, f.stompDamage) : hurtBy(Math.hypot(player.x - at.x, player.z - at.z), f.rockRadius, f.rockDamage);
  if (hp > 0) {
    combat.hitFrom(Math.atan2(-(at.x - player.x), -(at.z - player.z)) - player.yaw);
    soloHurt(hp);
  }
};
/** Alone, a strongman (or `who`) hurt you: your health goes down here; at nothing you're out for 3 seconds (back at `back`, on foot, if given). */
function soloHurt(amount: number, who = t('char.strongman'), back?: { x: number; z: number; y: number; fx: number; fz: number }): void {
  const { extra, left } = soak(combat.extra, amount); // what hearts gave on top goes first
  combat.hurt(Math.max(0, combat.hp - left), extra);
  if (combat.hp <= 0) soloOut(who, back);
}
/** Alone and at nothing, by `who` ('': a fall). */
function soloOut(who: string, back?: { x: number; z: number; y: number; fx: number; fz: number }): void {
  combat.died(who, false);
  if (who) combat.kill(who, t('char.you'), false, '');
  else combat.tumbled('');
  setTimeout(() => {
    // In the Zombies game alone a fall is its end: it puts you back at its start, on the ground (stopSolo).
    if (!alone() || combat.alive || solo) return;
    respawnAt(OUTSIDE_SPAWNS[Math.floor(Math.random() * OUTSIDE_SPAWNS.length)], back);
    if (!back && rules.parachute !== false) beginDrop();
  }, 3000);
}
weapon.onClownHit = (id, point, spot) => clownHit(id, point, weapon.current, spot);
// The village police (world/police.ts): together the server's word on your wanted mark and the cuffs; alone it runs here.
const police = new PolicePage({
  scene, eye: () => camera.position,
  alone: () => alone() && !solo && !games.active && !games.peaceful,
  me: () => ({
    x: player.x, y: player.feet, z: player.z, alive: combat.alive, armed: weapon.enabled,
    onFoot: !driving && !riding && !helis.aboard && horses.mounted < 0 && horseCall.behind < 0 && !bikes.mounted && !player.flying && player.chute === null,
  }),
  ground: (x, z, y) => world.groundAt(x, z, y, 0).y,
  room: (x, z, y) => world.boxFree(x, z, 0, 0.3, 0.3, y + 0.35, y + 1.2),
  solid: (x, z, y) => !world.boxFree(x, z, 0, 0.05, 0.05, y + 1.3, y + 1.7),
  hurt: (hp, who, from) => (combat.hitFrom(Math.atan2(-(from.x - player.x), -(from.z - player.z)) - player.yaw), soloHurt(hp, who)),
  shot: (from) => (weapon.remoteShot(from, 'pistol'), alarm(from, 'pistol')),
  released: () => {
    respawnAt(OUTSIDE_SPAWNS[Math.floor(Math.random() * OUTSIDE_SPAWNS.length)]);
    if (rules.parachute !== false) beginDrop();
  },
  caught: (victim, officer) => combat.caught(victim, officer),
  name: (officer) => playerName(officer),
});
// The Brook Spirit in the wood by the brook (world/spiritFight.ts): alone its fight runs here, together the server's is drawn.
const spiritFight = new SpiritFight({
  scene, renderer, camera, ground: groundY, trees: house.surroundings?.trees ?? [], addBlock: (p) => world.addPrisms([p]), send: (m) => net.send(m),
  hurt: (hp, x, z) => (combat.hitFrom(Math.atan2(-(x - player.x), -(z - player.z)) - player.yaw), soloHurt(hp, t('char.spirit'), { ...SPIRIT.wake, fx: SPIRIT.grove.x, fz: SPIRIT.grove.z })),
  marker: () => combat.hitMarker(false), giveLauncher: (n) => weapon.giveLauncher(n), shake: (k) => camWeight.quake(k), splashes: effects.splashes, prints: snowPrints,
  launcherLeft: (n) => (weapon.lobSpare = Math.max(0, n - weapon.ammo.launcher)), // together: the server's count (server/spiritLauncher.mjs)
});
weapon.onSpiritHit = (part, point, w) => spiritFight.shot(part, point, w);
spiritFight.onEngaged = (on) => combat.setActive((!!me || !!solo || on) && weapon.enabled); // your health shows while you fight it alone
$('newround-btn').addEventListener('click', () => net.send({ t: 'newround' }));

// ---- The Zombies game (shared/zombies.mjs). Together the server runs it: a shot that hits zombies
// is told to it (zhit), which checks it and keeps their health. Alone it runs here (`solo`).
/** A zombie's name in the kill feed and on the death screen. */
const zombieName = (big: boolean) => whoName(big ? 'a big zombie' : 'a zombie');
/** One shot's hits on zombies: a puff (or paint that sticks to them), and the hits for the server, or here alone. */
weapon.onZombieHit = (hits, paint, w) => {
  const spec = WEAPON_SPECS[w];
  for (const h of hits) {
    effects.zombieHit(h.point, h.ray.direction);
    if (paint) zombies.paint(h.id, h.ray, paint.color, paint.size);
    else if (partTwo.blood?.stains(h.id)) zombies.paint(h.id, h.ray, partTwo.blood.stain.color, partTwo.blood.stain.size); // a few drops on its clothes
    zombies.struck(h.id, h.point, h.ray.direction, w, h.head > 0 ? 'head' : h.legs && h.legs * 2 >= h.body ? 'legs' : 'body'); // it takes it there; which way it falls, if this beats it
  }
  const headshot = hits.some((h) => h.head > 0);
  if (net.connected) {
    combat.hitMarker(false, headshot);
    net.send({ t: 'zhit', w, hits: hits.map((h) => (h.legs ? [h.id, h.body, h.head, h.legs] : [h.id, h.body, h.head])) }); // a fourth number: the body's hits that landed on the legs
    return;
  }
  if (!solo) return;
  const now = performance.now();
  let downs = 0;
  for (const h of hits) {
    if (h.legs) solo.horde.lame(h.id); // shot in the legs: it limps from now on
    const res = solo.horde.hit(h.id, h.body * spec.body + h.head * spec.head, SOLO_ME, now);
    if (res === 'down') downs++;
    zombieResult(h.id, res, w, h.head > 0);
  }
  if (downs > 1 && (spec as { pierce?: number }).pierce) combat.double(''); // one sniper's bullet, two zombies
};
/** A zombie you beat: a few coins hop out of it, on Medium and up (world/gear/coins.ts). */
function coinsOut(id: number): void {
  const at = rewards.view && zombies.chest(id);
  if (at) rewards.view!.coins.drop(at.setY(at.y - (zombies.isBig(id) ? 1.6 : 1.1)), zombies.isBig(id) ? 6 : 3, camera.position);
}
/** Alone: what a hit did. Beaten: it falls (or vanishes in paint) and the kill feed says so. */
function zombieResult(id: number, res: 'down' | 'hurt' | null, w: string, head = false): void {
  if (!res) return;
  if (res !== 'down') return w === 'turret' ? undefined : combat.hitMarker(false, head); // a turret's hits aren't yours to see
  coinsOut(id);
  zombies.beaten(id, { x: player.x, z: player.z, w });
  // Maybe a reward where it fell (the wave's last leaves one when none fell yet).
  const z = solo?.horde.zombies.get(id);
  if (solo && z) solo.loot.drop(z, performance.now(), solo.horde.left === 0, [SOLO_ME], weapon.owned.has('rifle'), solo.horde.wave, weapon.owned.has('laser')); // no rifle (no laser rifle) falls while you carry one
  if (solo && z) {
    solo.stall.earn(SOLO_ME, z.kind); // its coins (ui/stall.ts)
    stallChip.set(solo.stall.view(SOLO_ME));
  }
  combat.zombie('', zombieName(zombies.isBig(id)), weaponName(w)); // "You beat a zombie · Pistol" (marks the crosshair)
}
zombies.onVanish = (at) => effects.vanish(at);
zombies.onStruck = (at, way) => {
  effects.zombieHit(at, way);
  partTwo.blood?.struck(at, way);
};

/** Alone: the Zombies game in this page: the horde (shared/zombies.mjs), its end, the best wave kept in this browser. */
const SOLO_ME = 'me';
/** The best wave alone, per place (home's under its key from before the places), and the place picked last. */
const soloBestKey = (a: Arena) => (a.id === 'house' ? 'briel.zombiesBest' : `briel.zombiesBest.${a.id}`);
const SOLO_PLACE = 'briel.zombiesPlace';
let solo: { horde: Horde; loot: Loot; stall: Stall; stallAt: { x: number; y: number; z: number } | null; arena: Arena; endAt: number; best: number; record: boolean; custom: boolean; key: string; seed: number } | null = null;
let soloStarting = false;
function soloBest(a: Arena): number {
  try {
    return Math.max(0, Math.floor(Number(localStorage.getItem(soloBestKey(a))) || 0));
  } catch {
    return 0; // storage blocked
  }
}
/** The edge of the Zombies game at place `id` (shared/arenas.mjs), worked out once a place. */
const arenaEdges = new Map<string, Bounds>();
/** Where a player is drawn now and which way they face (yourself too), for a flag on their back; null when not drawn. */
function flagCarrier(name: string): { x: number; y: number; z: number; yaw: number } | null {
  if (name === me?.username) {
    const ride = driving || riding ? car : bikes.mounted ? bikes.ridden : null;
    return ride ? { x: ride.x, y: ride.y, z: ride.z, yaw: ride.yaw } : { x: player.x, y: player.feet, z: player.z, yaw: player.yaw };
  }
  const v = avatars.view(name);
  if (v) return { x: v.at.x, y: v.at.y, z: v.at.z, yaw: v.yaw };
  const at = avatars.position(name); // drawn, but not looked about yet: facing north
  return at ? { x: at.x, y: at.y, z: at.z, yaw: 0 } : null;
}
/** Steal the flag's field edge (shared/flagFields.mjs), worked out once per field. */
const flagEdges = new Map<string, Bounds>();
function flagEdge(id: string | undefined): Bounds {
  const field = fieldOf(id);
  let e = flagEdges.get(field.id);
  if (!e) flagEdges.set(field.id, (e = fieldEdge(field, edges)));
  return e;
}
function edgeOf(id: string | undefined): Bounds {
  const a = arenaOf(id);
  let e = arenaEdges.get(a.id);
  if (!e) arenaEdges.set(a.id, (e = arenaEdge(a, edges)));
  return e;
}
/**
 * Up at the start of Zombies place `a`: one of the house's outside places, or by its portal, facing it. On
 * the ground, as together: no parachute in Zombies (Yoshi, 7 Nov 2026).
 */
function respawnAtArena(a: Arena): void {
  const p = a.id === 'house' ? undefined : portalOf(a);
  if (!p) respawnAt(OUTSIDE_SPAWNS[Math.floor(Math.random() * OUTSIDE_SPAWNS.length)]);
  else respawnAt(OUTSIDE_SPAWNS[0], { x: p.out[0], z: p.out[1], y: house.ground + terrain.height(p.out[0], p.out[1]), fx: p.x, fz: p.z });
}
/**
 * Start the Zombies game alone (the Play tab's button) at place `id` (shared/arenas.mjs), out of any car
 * or saddle, at its start, with the cars where they stand. At home the grid round the house and the
 * bungalow: alone the houses stay shut (their doors in the grid as walls), but the outside stair and
 * the roof terrace are the zombies' too. In Smetlede the village comes in first (on a first visit it
 * takes a moment); its blocks, hedges and fences round the portal are the zombies' walls.
 */
/** The village's trees as village.json has them, as the server reads them: the zombies' trunks alone (startSolo). */
let villageTrees: VillageData['trees'] | null = null;
async function startSolo(id: string): Promise<void> {
  if (me || solo || soloStarting) return;
  const arena = arenaOf(id);
  const edge = edgeOf(arena.id);
  // The roofs, and the zombies' ways up there (shared/lofts.mjs).
  soloStarting = true;
  const lofts = await import('./roofs/lofts').then((m) => m.roofsOf(arena.id)).catch(() => null).finally(() => (soloStarting = false));
  if (me || solo) return;
  let prisms: Prism[];
  let ground: ReturnType<typeof villageGround> | null = null;
  let data: VillageData | null = null;
  if (arena.center) {
    soloStarting = true;
    try {
      if (village !== 'ready') hud.announce('Smetlede', t('travel.village'));
      if (!(await loadVillage(true).then(() => true, () => false))) return; // it says so itself
      data = (await import('./data/village.json')).default as unknown as VillageData;
      // The café's stairs and the trees' trunks too, from the trees as the server has them (before the models thin them out);
      // at the church the café there, its rooms and doors (world/keet.ts).
      const keetGround = arena.id === 'church' ? await keetForZombies() : null;
      data = { ...data, prisms: hallShutPrisms(data.prisms ?? [], hallAccess) }; // the hall beside the school is shut in Zombies, as on the server
      ground = villageGround(arena, edge, { ...data, trees: villageTrees ?? data.trees }, churchAccess, cafeAccess, keetGround, cornerAccess, (await import('../shared/roofways.json')).default.blocks as unknown as Prism[]);
      prisms = ground.prisms;
    } finally {
      soloStarting = false;
    }
    if (me || solo) return; // joined a game together meanwhile
  } else prisms = [...insides.housePrisms(house.prisms), ...solidBlocks(house.surroundings?.prisms), ...homeStreet.blocks, ...zombieTrunks(house.surroundings?.trees ?? [], edge)];
  for (const id of hallAccess.outer) doors.set(id, false); // the hall beside the school is shut while they come
  prepareZombies();
  rewards.wantModels(); // what they will drop
  zombies.bringHorde();
  helis.leaveNow(true); // flying: the machine back on its pad, never inside the game's fence
  getOut(false);
  getOffHorse(false);
  getOffBike(false);
  const boxes = cars.filter((c) => c.ready && edge.inside(c.x, c.z)).map((c) => ({ x: c.x, z: c.z, yaw: c.yaw, halfL: c.spec.length / 2, halfW: c.spec.width / 2 }));
  const stallSeat = stallSpot(arena.id); // the place's stall (shared/stall.mjs, world/stall.ts): zombies walk round it
  if (stallSeat) boxes.push(stallBox(arena.id)!);
  const nav = ground
    ? makeNav({ prisms, height: ground.relief((x, z) => terrain.height(x, z), house.ground), base: house.ground, edge, boxes, areas: ground.areas, doors: ground.doors, shut: false, panes: 0, lofts })
    : makeNav({ prisms, height: (x, z) => terrain.height(x, z), base: house.ground, edge, boxes, lofts, areas: houseAreas(insides.housePrisms(house.prisms)), doors: insides.houseDoors(house.doors), shut: true, panes: insides.housePrisms(house.prisms).length });
  // The café's doors at the church (none elsewhere): a zombie shoves a shut one open on this page, as the server does together.
  const horde = new Horde(nav, data ? arenaSpots(arena, nav.spawnSpots(), data, cafeAccess) : nav.spawnSpots(), { home: arenaHome(arena), doors: ground?.doors ?? [], doorOpen: (id) => doors.isOpen(id) });
  horde.start(performance.now());
  const stallAt = stallSeat ? { x: stallSeat.x, y: house.ground + terrain.height(stallSeat.x, stallSeat.z), z: stallSeat.z } : null;
  solo = { horde, loot: new Loot(nav), stall: new Stall(), stallAt, arena, endAt: 0, best: soloBest(arena), record: false, custom: false, key: '', seed: Math.floor(Math.random() * 2 ** 32) };
  applyKit(NO_KIT);
  respawnAtArena(arena);
  combat.setActive(weapon.enabled); // your health on screen while they come
  chat.system(() => t('z.soloStart'));
  if (arena.woods) chat.system(() => t('z.woods'));
  soloView(true);
  showSoloButton();
}

/** It didn't start: said and told as a fault, and what had begun of it ends. A village that won't load says so itself (startSolo). */
function soloFailed(e: unknown): void {
  tellFault('Zombies alone failed', e);
  if (!me) chat.system(() => t('z.soloFailed')); // together by now: nothing to say
  stopSolo();
}

/** Stop it (the button again, the end screen over, or playing together): the zombies go, you're back up. */
function stopSolo(): void {
  if (!solo) return;
  const wasDown = !combat.alive;
  const arena = solo.arena;
  solo = null;
  zombies.clear();
  rewards.clear();
  stallChip.set({ c: 0, n: [] });
  applyKit(NO_KIT);
  dressZombies({ kind: 'free' });
  games.set({ kind: 'free' });
  zombieWaveControl.update(games.view, false);
  combat.setActive(!!me && weapon.enabled);
  if (wasDown && !me) respawnAtArena(arena);
  showSoloButton();
}
/** The game's view for the bar and the end screen, as the server's would be (src/ui/games.ts); set when it changes. */
function soloView(force = false): void {
  if (!solo) return;
  const h = solo.horde;
  const now = performance.now();
  const over = h.phase === 'over';
  const mine = h.beaten[SOLO_ME] ?? 0;
  const name = menu.nickname.trim() || youName(); // alone: the name typed on the start screen
  const fighter = weapon.enabled && !driving && !riding;
  const key = [h.phase, h.wave, h.left, combat.alive, fighter, mine, lang(), solo.custom,
    [...solo.loot.items.keys()].join('-'), solo.loot.mines.size, solo.loot.rows.size, solo.loot.turrets.size, solo.loot.lulls.size].join();
  if (!force && key === solo.key) return;
  solo.key = key;
  const ms = over ? Math.max(0, solo.endAt - now) : h.phase === 'break' ? Math.max(0, h.until - now) : 0;
  const view: ModeView = {
    kind: 'zombies', phase: h.phase === 'over' ? 'done' : h.phase, ms, title: 'Zombies',
    result: `The zombies caught everyone at wave ${h.wave}.`, resultCode: solo.record ? 'zOverBest' : 'zOver', resultArgs: { n: h.wave },
    zombies: {
      ...solo.loot.view(),
      wave: h.wave, sort: waveKind(h.wave), left: h.left, big: h.bigWave, bigs: bigOf(h.wave), fighters: fighter ? 1 : 0, standing: fighter && combat.alive ? 1 : 0, beaten: { [name]: mine }, ms,
      down: [], best: solo.best ? { wave: solo.best, names: [name], at: '' } : null, record: solo.record, custom: solo.custom, place: solo.arena.id,
      crew: crewsOf(solo.seed, h.wave), next: crewsOf(solo.seed, h.wave + 1),
    },
  };
  dressZombies(view);
  games.set(view);
  zombieWaveControl.update(games.view, waveAllowed());
}
/** Alone, the admin's wave picker: the horde jumps to `wave` at once, and the run never counts for the best (src/ui/soloWave.ts). */
function soloWave(wave: number): void {
  if (!solo || me || !sessionAdmin()) return;
  const events = chooseSoloWave(solo, wave, performance.now());
  if (!events) return;
  const name = menu.nickname.trim() || youName();
  chat.system(() => t('srv.zWaveSelected', { name, n: wave }));
  for (const e of events) {
    if (e.type !== 'wave') continue; // the old zombies go with the next look at the horde (zombies.follow)
    solo.loot.wave(); // the banner says it (games.onWave)
  }
  soloView(true);
}
/** Alone, every frame: the horde's step and what came of it. */
function soloTick(dt: number): void {
  if (!solo) return;
  const h = solo.horde;
  const now = performance.now();
  if (h.phase === 'over' && now >= solo.endAt) return stopSolo();
  // Not in the air: the break holds while you come down by parachute, and ends 4 s after you land (as together:
  // server/zombies.mjs LANDED_MS).
  if (h.phase === 'break' && player.chute !== null) h.until = Math.max(h.until, now + 4000);
  const fighter = weapon.enabled && !driving && !riding;
  for (const e of h.tick(now, dt, [{ name: SOLO_ME, x: player.x, y: player.feet, z: player.z, alive: combat.alive, fighter, safe: false, tall: player.crouching ? 1.25 : 1.8 }])) {
    if (e.type === 'wave') {
      solo.loot.wave(); // the banner and the bar say it (games.onWave): not in the chat as well
    }
    else if (e.type === 'cleared') {
      chat.system(() => t('srv.zCleared', { n: e.wave, s: Math.round(e.ms / 1000) }));
      const n = solo.stall.cleared([SOLO_ME], [], e.wave).get(SOLO_ME) ?? 0; // the wave bonus (shared/stall.mjs)
      stallChip.set(solo.stall.view(SOLO_ME));
      if (n) chat.system(() => t('srv.zBonus', { n }));
      if (waveKind(e.wave) !== 'plain' && combat.alive) combat.hurt(LOOT.health); // as together: server/zombies.mjs restore
    }
    else if (e.type === 'runners') runnersComing(true);
    else if (e.type === 'throwers') runnersComing(true, 'throwers');
    else if (e.type === 'stone') zombies.threw(e);
    else if (e.type === 'stoneOn') zombies.stoneEnds(e.n, 'zombie', e);
    else if (e.type === 'stoneHit') {
      zombies.stoneEnds(e.n, 'player', e);
      soloZombieHurt(e.damage, false, e.from);
      stoned();
    } else if (e.type === 'stoneEnd') {
      const at = new THREE.Vector3(e.x, e.y, e.z);
      if (e.glass >= 0 && !glass.crack(e.glass, at) && glass.cracked(e.glass)) glass.break(e.glass, at, at); // cracked by one, broken by the next (as the server has it)
    }
    else if (e.type === 'perch') chat.system(() => t('srv.zPerch', { n: Math.round(e.ms / 1000) }));
    else if (e.type === 'perchOut' && combat.alive) {
      // Out of the zombies' reach too long: out (alone, the game is over).
      chat.system(() => t('srv.zPerchOut', { name: youName() }));
      soloZombieHurt(combat.hp, false, undefined, true);
    }
    else if (e.type === 'swipe') soloZombieHurt(e.damage, h.zombies.get(e.id)?.kind === BIG_ZOMBIE, h.zombies.get(e.id));
    else if (e.type === 'door') doors.set(e.id, true, e.dir, 'zombie'); // a zombie shoved a café door open (as the server's 'door')
    else if (e.type === 'over') {
      solo.endAt = now + 15000;
      solo.record = soloRecord(solo, e.wave); // never with a chosen wave
      if (solo.record) {
        solo.best = e.wave;
        try {
          localStorage.setItem(soloBestKey(solo.arena), String(e.wave));
        } catch {
          // storage blocked: the best for this visit only
        }
      }
      // As the server words it: its friendly twin in Paintball ("Iedereen was geraakt").
      const [n, code] = [e.wave, solo.record ? 'zOverBest' : 'zOver'];
      chat.system(() => serverText(code, { n }, `The zombies caught everyone at wave ${n}.`));
      soloView(true);
    }
  }
  // Alone the rewards are this page's: items lying too long go, a claymore a zombie walks into goes off,
  // a row of stakes the zombies wore through bursts.
  const { booms, broke, shots } = solo.loot.tick(now, h.zombies.values());
  for (const { mine: m, ids } of booms) {
    explode(new THREE.Vector3(m.x, m.y + 0.25, m.z), false, 'grenade');
    for (const id of ids) zombieResult(id, h.hit(id, LOOT.damage, SOLO_ME, now), 'claymore');
  }
  for (const r of broke) rewards.burst(r.id);
  // A turret's shot: no flinch (its steady fire would hold the zombie still).
  for (const { turret: tu, id } of shots) {
    turretShot(tu.id, id, tu.rounds);
    zombieResult(id, h.hit(id, LOOT.turretDamage, SOLO_ME, now, false), 'turret');
  }
  const lv = solo.loot.view();
  rewards.setItems(lv.items);
  rewards.setMines(lv.mines);
  rewards.setStakes(lv.stakes);
  rewards.setTurrets(lv.turrets);
  rewards.setLulls(lv.lulls);
  zombies.follow(h);
  soloView();
}
/** The game's first runners are out: a heads-up in the banner (`line`: and the chat, alone; together the server's line is there). */
/** A party game's name in the current language (the host's countdown), or the game's id if unknown. */
function gameName(kind: unknown): string {
  return typeof kind === 'string' && Object.hasOwn(GAME_NAMES, kind) ? t(GAME_NAMES[kind as keyof typeof GAME_NAMES]) : String(kind ?? '');
}
function runnersComing(line: boolean, who: 'runners' | 'throwers' = 'runners'): void {
  hud.announce(t(`z.${who}`), t(`z.${who}Sub`), READ);
  if (line) chat.system(() => t(who === 'runners' ? 'srv.zRunners' : 'srv.zThrowers'));
}
/**
 * Alone, a zombie's swipe (or a big one's pound) landed: your vest takes it first, then your health goes down;
 * at nothing the game is over (you were the only one). `raw`: past the vest (out of reach too long).
 */
function soloZombieHurt(amount: number, big: boolean, from?: { x: number; z: number }, raw = false): void {
  if (!combat.alive) return;
  const left = raw || !solo ? amount : solo.loot.soak(SOLO_ME, amount);
  if (solo && left !== amount) applyKit(solo.loot.kit(SOLO_ME));
  blowFrom = from;
  combat.hurt(Math.max(0, combat.hp - left));
  if (from) combat.hitFrom(Math.atan2(-(from.x - player.x), -(from.z - player.z)) - player.yaw);
  if (combat.hp > 0) return;
  combat.died(zombieName(big), false);
  combat.caught('', zombieName(big)); // "A zombie caught you"
}
/** The Play tab's button: Zombies alone, or Stop Zombies while it runs; together the admin starts it for everyone. */
function showSoloButton(): void {
  $('zombies-solo').classList.toggle('hidden', !!me);
  const title = $('zombies-btn-title');
  const sub = $('zombies-btn-sub');
  title.dataset.i18n = solo ? 'play.zombiesStop' : 'game.zombies';
  sub.dataset.i18n = solo ? 'game.stopSub' : 'play.zombiesSub';
  title.textContent = t(solo ? 'play.zombiesStop' : 'game.zombies');
  sub.textContent = t(solo ? 'game.stopSub' : 'play.zombiesSub');
  zombiesPlace.disabled = !!solo; // where it is played: picked before it starts
}
/** Where Zombies is played alone (the Play tab), kept from last time; together the admin picks (the admin tab). */
const zombiesPlace = $('zombies-place') as HTMLSelectElement;
try {
  const kept = localStorage.getItem(SOLO_PLACE);
  if (kept && [...zombiesPlace.options].some((o) => o.value === kept)) zombiesPlace.value = kept;
} catch {
  // storage blocked: home
}
zombiesPlace.addEventListener('change', () => {
  try {
    localStorage.setItem(SOLO_PLACE, zombiesPlace.value);
  } catch {
    // storage blocked: for this visit only
  }
});
$('zombies-btn').addEventListener('click', () => {
  if (solo) stopSolo();
  else {
    startSolo(zombiesPlace.value).catch(soloFailed);
    menu.resume(menu.mode ?? 'kbm');
  }
});

/**
 * The admin's bazooka. In multiplayer the server sets off the blast when the rocket arrives
 * (and decides who it hurts); alone, the rocket explodes here.
 */
const ROCKET = SPECS.bazooka.rocket!;
function fireRocket(from: THREE.Vector3, to: THREE.Vector3): void {
  if (net.connected) {
    net.send({ t: 'rocket', tx: to.x, ty: to.y, tz: to.z });
    effects.rocket(from, to, ROCKET.speed);
  } else effects.rocket(from, to, ROCKET.speed, () => explode(to, true));
}
/** An explosion everyone sees; the shooter's own also breaks windows and fells cats near it. */
function explode(at: THREE.Vector3, mine: boolean, w: 'bazooka' | 'grenade' = 'bazooka'): void {
  const radius = w === 'grenade' ? GRENADE.radius : ROCKET.radius, size = w === 'grenade' ? 0.7 : 1, away = camera.getWorldPosition(new THREE.Vector3()).distanceTo(at);
  effects.explosion(at, size, paintball.on ? 0 : blastLight.flash(at, size, away));
  weapon.boom(at);
  const near = Math.max(0, 1 - away / (w === 'grenade' ? 18 : 25));
  if (near > 0) {
    camWeight.quake(near);
    rumble(near, near, 300);
  }
  life.scare(at, 45);
  toys?.scare(at);
  alarm(at, 'blast');
  zombies.blast(at, radius, w); // the fallen near it thrown a little outward (only how they fall: the server decides who)
  tread.blast(at.x, at.y, at.z, radius * 0.7); // the grass laid flat round it, dead leaves blown out
  looseProps.blast(at, radius); // bins and bikes thrown, posts bent (on this page only)
  if (!mine || down()) return; // reconnecting: nothing it breaks or fells is decided here
  spiritFight.blast(at, radius, w === 'grenade' ? GRENADE.damage : ROCKET.damage); // alone only (together the server's blast)
  for (const i of glass.near(at, radius * 0.7)) if (glass.break(i, at, at)) net.send({ t: 'glass', i });
  baubles.blast(at, radius * 0.8); // the Christmas baubles caught in it
  for (const i of cats.near(at, radius)) catHit(i, at, w);
  for (const id of villagers.near(at, radius)) villagerHit(id, villagers.where(id)?.setY(at.y) ?? at, w);
  for (const id of clowns.near(at, radius)) clownHit(id, at, w);
  // Alone, zombies caught in it lose health here (together the server works it out from the blast).
  if (solo) for (const [id, res] of solo.horde.blast(at.x, at.z, radius, bruteDamage(w, WEAPON_SPECS), SOLO_ME, performance.now())) zombieResult(id, res, w);
}

/**
 * Grenades: thrown along the view, a little upwards, with your own running speed on top.
 * Yours go off here; the server is told where, and who stood behind a wall or floor (a blast
 * does not go through them), and works out the damage like a rocket's.
 */
function throwGrenade(): void {
  camera.updateMatrixWorld();
  const own = footCam.outside; // filmed from behind on foot: from your own eyes, to what is under the crosshair
  const from3 = footCam.sight(camera, 12);
  const eye = from3.getWorldPosition(new THREE.Vector3());
  const q = from3.getWorldQuaternion(new THREE.Quaternion());
  const ahead = new THREE.Vector3(0, 0, -1).applyQuaternion(q);
  const right = new THREE.Vector3(1, 0, 0).applyQuaternion(q);
  let from = eye.clone().addScaledVector(ahead, 0.35 + (own ? 0 : weapon.shotNear)).addScaledVector(right, 0.15).add(new THREE.Vector3(0, -0.12, 0)); // behind your horse: from where you sit
  if (world.blocked(eye, from) || world.collide(eye, from, 0.05)) from = eye; // up against a wall: from the eye
  const run = player.velocity;
  const vel = ahead.multiplyScalar(GRENADE.speed).add(new THREE.Vector3(run.x, 2.2, run.z));
  const thrown = grenades.throw(from, vel);
  if (!thrown) return;
  if (thrown === 'spare' && solo && !net.connected) {
    solo.loot.spare(SOLO_ME); // alone the page counts the spares (together the server does, and says)
    applyKit(solo.loot.kit(SOLO_ME));
  }
  weapon.throwing(grenades.last);
  footCam.throwNade();
  net.send({ t: 'nade', x: from.x, y: from.y, z: from.z, vx: vel.x, vy: vel.y, vz: vel.z });
}
grenades.onWater = (at, speed) => effects.splashes.plop(at.x, at.y, at.z, speed); // into a pond or a ditch (world/splashes.ts)
grenades.onPane = (i, at, from) => {
  if (!built.panes.has(i) || !glass.break(i, at, from)) return false;
  net.send({ t: 'glass', i });
  return true;
};
grenades.onExplode = (at, lob) => {
  explode(at, true, 'grenade');
  if (!net.connected) return;
  const cover = [...online.keys()].filter((name) => {
    const p = avatars.position(name);
    return !!p && p.distanceTo(at) < GRENADE.radius + 1 && world.blocked(at, { x: p.x, y: p.y + 0.9, z: p.z });
  });
  net.send({ t: 'boom', x: at.x, y: at.y, z: at.z, cover, ...(lob ? { l: 1 } : {}) }); // `l`: the grenade launcher's (its own count on the server)
};
/** Pull the trigger: recoil, and the shot (or rocket) for the others. */
function fire(): void {
  if (holdsFire()) return; // whoever asks: never a shot that goes off on this page alone
  const shot = weapon.shoot();
  if (!shot) return;
  lastShotAt = performance.now();
  weapon.kicked(shot); // the view climbs over the next frames (takeTurn, below); the shot itself has left
  camWeight.shot(SPECS[weapon.current].kick);
  if (solo) solo.horde.noise(player.x, player.z, weapon.current, performance.now(), SOLO_ME); // gunfire draws the zombies (together the server does this)
  if (alone()) police.fired(); // alone, in front of an officer: fighting on (world/police.ts)
  // Smoke at the muzzle: from every shot of the big guns, now and then from the others (not paint guns).
  const figureMuzzle = horseCam.flash() ?? footCam.flash(); // filmed from behind: the flash and the smoke at your figure's gun (world/horseCam.ts, world/footCam.ts)
  if (!paintball.on && !shot.rocket && weapon.current !== 'laser' && (weapon.current === 'shotgun' || weapon.current === 'sniper' || shot.lob || Math.random() < 0.3)) effects.muzzleSmoke(figureMuzzle ?? weapon.muzzlePoint());
  rumble(weapon.current === 'pistol' ? 0.25 : 0.6, 0.6, weapon.current === 'rifle' ? 50 : 90);
  if (shot.rocket) fireRocket(shot.rocket.from, shot.rocket.to);
  else if (shot.lob) {
    // The grenade launcher: its grenade flies and goes off here (onExplode); the server is told where it left.
    const at = grenades.launch(shot.lob.from, shot.lob.vel, camera.getWorldPosition(new THREE.Vector3()));
    const v = shot.lob.vel;
    net.send({ t: 'gl', x: at.x, y: at.y, z: at.z, vx: v.x, vy: v.y, vz: v.z });
  } else net.send({ t: 'shot', w: weapon.current, x: player.x, y: player.feet + 1.5, z: player.z, ...(shot.tracer ? { tx: Math.round(shot.tracer.x * 100) / 100, ty: Math.round(shot.tracer.y * 100) / 100, tz: Math.round(shot.tracer.z * 100) / 100 } : {}) }); // `tx`..: where a tracer goes, for the others to see
  life.scare(camera.getWorldPosition(new THREE.Vector3()));
  alarm(player, weapon.current);
}
/** A bang the people about run or duck from (world/fright.ts): real guns only, paint frightens nobody. */
function alarm(at: { x: number; z: number }, what: string): void {
  if (!paintball.on) villagers.alarm(at.x, at.z, what);
}
/** The bazooka is the admin's, and anyone's playing alone; in Steal the flag nobody's but the rack's (server/flagBazooka.mjs). */
function adminWeapons(): WeaponId[] {
  return (!me || me.role === 'admin') && !(games.flagOn && net.connected) ? ['bazooka'] : [];
}
/** Your team in Steal the flag while it is played, or null (its rack on your maps). */
function flagTeam(): 'blue' | 'red' | null {
  return games.flagOn && (games.team === 'blue' || games.team === 'red') ? games.team : null;
}

/**
 * The guns you come into play with, besides the pistol (shared/loadout.mjs): the rifle, the shotgun, the sniper rifle,
 * the laser rifle and the admin's; none in the Zombies game. Together the server holds the same by its own rule (its
 * 'weapons' on joining).
 */
function startGuns(): WeaponId[] {
  return startingWeapons(adminWeapons(), games.zombies).filter((w) => w !== 'pistol') as WeaponId[];
}
// The choice of guns this device kept while the guns were picked (until 15 Nov 2026): nothing reads it now.
try {
  localStorage.removeItem('briel.loadout');
} catch {
  // no storage
}
/** The coins and the stall in Zombies (ui/stall.ts, world/stall.ts, shared/stall.mjs): together the server decides each purchase. */
const stallChip = new StallChip();
const marketStall = new MarketStall(world, (x, z) => house.ground + terrain.height(x, z), (root) => precompile(root));
scene.add(marketStall.group);
marketStall.fine = () => rewards.view;
rewards.onView = (view) => (grenades.look = view && (() => view.nade()));
let stallWait = 0;
/** What you asked the stall for just now: as it comes, your coins go onto the table (world/gear/coins.ts). */
let bought: StallKind | null = null;
function paid(kind: StallKind): void {
  bought = null;
  const at = marketStall.table(kind);
  if (at) rewards.view?.coins.pay(at, Math.min(5, 2 + Math.round(stallChip.price(kind) / 40)), camera.position);
}
/** Where the stall stands, for the minimap and the big map: during the Zombies game you play in, armed (as its rewards), else none. */
const stallOnMap = (): { x: number; z: number }[] => {
  const s = weapon.enabled && games.zombies ? stallSpot(games.view.zombies?.place) : null;
  return s ? [{ x: s.x, z: s.z }] : [];
};
/**
 * Use at the stall on the thing you face: a purchase (not sooner than the server's 300 ms, nor with too few coins).
 * Whether it took Use: when it can't buy, Use goes on down the chain as if no stall were there (a turret beside it).
 */
function buyAtStall(kind: StallKind): boolean {
  const now = performance.now();
  if (now < stallWait || stallChip.coins < stallChip.price(kind)) return false;
  stallWait = now + 350;
  bought = kind;
  if (net.connected) {
    net.send({ t: 'zbuy', k: kind }); // the kind only: the server has the coins, the price, where you stand and the rest
    return true;
  }
  if (!solo) return true;
  const r = solo.stall.buy(solo.loot, SOLO_ME, { x: player.x, y: player.feet, z: player.z, w: weapon.current, hp: combat.hp, guns: [...weapon.owned] }, kind, solo.horde.phase, now, solo.stallAt);
  if (r.got) gift(r.got.kind, r.got.w, r.got.kit, r.got.kind === 'medkit' ? Math.min(LOOT.health, combat.hp + (r.got.heal ?? 0)) : undefined);
  const code = r.why && { shut: 'zStallShut', far: 'zStallFar', short: 'zStallShort', full: 'zStallFull' }[r.why as 'shut' | 'far' | 'short' | 'full'];
  if (code) chat.system(() => serverText(code, {}, ''));
  stallChip.set(solo.stall.view(SOLO_ME));
  return true;
}

/**
 * Attack and defend's supplies (world/assaultCamp.ts; the server decides, server/assaultSupply.mjs): the crate or vehicle of
 * your side you stand at, and each kind's wait as the server last told it (its `asup`: ms), for the prompt.
 */
let supplyWait = 0;
const supplyWaits = new Map<string, number>();
function supplyAim(seat: boolean): SupplyAim | null {
  const a = games.assault;
  if (!a || !games.team) return null;
  return assaultCamp.near(player.x, player.feet, player.z, games.team === a.def ? 'def' : 'att', seat, (kind, id) => {
    if (vehicleWear.out(kind, id)) return null;
    const m = kind === 'heli' ? helis.machines.find((q) => q.spec.id === id) : carById(id);
    if (!m) return null;
    return kind === 'heli' ? { d: (m as (typeof helis.machines)[number]).distanceTo(player.x, player.z), y: (m as (typeof helis.machines)[number]).s.y } : { d: (m as Car).distanceTo(player.x, player.z), y: (m as Car).y };
  });
}
const SUPPLY_LINE = { ammo: 'asup.ammo', med: 'asup.med', bazooka: 'asup.bazooka', sniper: 'asup.sniper', claymore: 'asup.claymore', turret: 'asup.turret' } as const;
const SUPPLY_PAINT = { ammo: 'asup.ammoPaint', bazooka: 'asup.bazookaPaint', claymore: 'asup.claymorePaint' } as const;
const SUPPLY_GOT = { ammo: 'asup.got.ammo', med: 'asup.got.med', bazooka: 'asup.got.bazooka', sniper: 'asup.got.sniper', claymore: 'asup.got.claymore', turret: 'asup.got.turret' } as const;
const SUPPLY_GOT_PAINT = { ammo: 'asup.got.ammoPaint', bazooka: 'asup.got.bazookaPaint', claymore: 'asup.got.claymorePaint' } as const;
/** The prompt at a supply: what Use takes, or how long until it gives again. */
function supplyLine(aim: SupplyAim, use: string): string {
  const k = aim.kind;
  const paint = paintball.on && k in SUPPLY_PAINT;
  const left = Math.ceil(((supplyWaits.get(WAIT_OF[k]) ?? 0) - performance.now()) / 1000);
  if (left > 0) return t('asup.wait', { what: t(paint ? SUPPLY_GOT_PAINT[k as keyof typeof SUPPLY_GOT_PAINT] : SUPPLY_GOT[k]), n: left });
  return t(paint ? SUPPLY_PAINT[k as keyof typeof SUPPLY_PAINT] : SUPPLY_LINE[k], { use });
}
/** A turret of the defenders' shot at `name` (server/assaultSupply.mjs): it turns there and flashes, its shot is heard near. */
function assaultTurretShot(tid: number, name: string, rounds: number): void {
  const feet = name === me?.username ? new THREE.Vector3(player.x, player.feet, player.z) : avatars.position(name);
  const muzzle = rewards.fire(tid, feet ? feet.clone().setY(feet.y + 1.1) : null, rounds);
  if (muzzle && camera.position.distanceTo(muzzle) <= 45) weapon.remoteShot(muzzle, 'rifle', 0.35);
}

/** Get in: alone right away; in multiplayer once the server says the car is yours. Not during the Zombies game (the server refuses too). */
function getIn(): void {
  if (games.zombies) return chat.system(() => t('srv.zNoCar'));
  if (down()) return; // reconnecting: no seat without the server's word
  if (!net.connected) return startDriving();
  net.send({ t: 'car', op: 'in', id: car.id });
  wantCar = true;
  wantUntil = seatClock.now + SEAT_WAIT_MS;
}
/** One of the village's own cars (src/streetRide.ts): a parked one you get into, one driving by you stop and pull its driver out of. */
function takeStreet(n: StreetNear): void {
  if (down()) return; // reconnecting: no seat without the server's word
  if (n.move && !net.connected) police.crime('carjack');
  if (net.connected) {
    streetRide.ask(n);
    wantCar = true;
    wantUntil = seatClock.now + SEAT_WAIT_MS;
    return;
  }
  const c = streetRide.take(n, me?.username ?? '');
  if (!c) return chat.system(() => t('srv.streetFull'));
  car = c;
  startDriving();
}
/** One everyday car kept out of the scene, its shaders made in the background: at the first crash the game would stop for them. */
function spareStreet(): void {
  const kind = 'hatch-b3261e';
  const spec = placedSpec(kind, { x: 0, y: -60, z: 0, yaw: 0 });
  if (!spec) return;
  const c = new Car(world, trunks, 'spare', spec, kind);
  c.ready = false; // nothing to drive into
  c.update(0, true);
  setTimeout(() => void precompile(c.group), 500); // its model is in by then
}
/**
 * Your figure on its way into the seat (world/carBoard.ts): from where you stood, if that is by the car; and on its way
 * out, to where you then stand (`leftCar`, while your figure on foot is not drawn).
 */
const boardIn = { t: BOARD_S, from: new THREE.Vector3() };
const boardS = () => (car.rig ? QUAD_BOARD_S : BOARD_S); // a leg over a quad takes longer
let leftCar: { car: Car; passenger: boolean; t: number; x: number; z: number } | null = null;
const _leftFrom = new THREE.Vector3();
function boardStart(): void {
  if (!phone && !cockpit && !car.rig) {
    void Promise.all([import('./world/carCockpit'), import('./world/carMirrors')]).then(([m, { CarMirrors }]) => {
      if (cockpit) return;
      const hide = [camera, weather.rain.mesh, weather.snowfall.mesh];
      const mirrors = new CarMirrors({ scene, camera, hide, fine: () => (quality === 'low' ? 0 : quality === 'medium' ? 1 : 1.5), samples: () => (quality === 'medium' ? 0 : 4) });
      composer.insertPass(mirrors, composer.passes.indexOf(wetMirror) + 1); // before the scene, as the puddles' picture is
      cockpit = new m.CarCockpit({
        calm: () => settings.value.motion === 'off' || matchMedia('(prefers-reduced-motion: reduce)').matches, mirrors, prepare: precompile, notInGlass, fine: () => quality !== 'low',
        chart: (...at) => minimap.chart(...at), heading: () => minimap.heading(camera), haze: () => (scene.fog as THREE.FogExp2).color,
      });
    });
  }
  boardIn.from.set(player.x, player.feet, player.z);
  boardIn.t = Math.hypot(player.x - car.x, player.z - car.z) < BOARD_NEAR + 1 ? 0 : boardS();
  leftCar = null;
}
function startDriving(): void {
  boardStart();
  driving = true;
  wantCar = false;
  streetRide.asked = null;
  warmStreet(spareStreet); // the village's cars you may run into (world/carCrashes.ts) are put together before you do
  car.enter();
  if (!jacks.mine(car)) car.openDoor(true, 0.7);
  if (!car.spec.quad) belt = act('belt', 0.8, undefined, 1.1);
}
/** In the passenger seat: the car (someone else drives) carries you, the camera behind it. */
function startRiding(): void {
  boardStart();
  riding = true;
  wantCar = false;
  sunk.reset();
  car.enter();
  if (!car.spec.quad) belt = act('belt', 0.8, undefined, 1.1);
}
/** The camera in a car: behind it, or from your seat (V, the square button: world/carCockpit.ts), once you sit in it. */
function carView(frame: typeof NO_INPUT, viewKey: boolean, dt: number, turn: number, tilt: number): void {
  if (car.rig) return quadPeople.view(car, camera, dt, turn, tilt, viewKey || frame.squarePressed, frame.lookBackHeld);
  if (viewKey || frame.squarePressed) cockpit?.toggle();
  const seated = !!cockpit && boardIn.t >= BOARD_S && !jacks.mine(car);
  const inside = seated && cockpit!.look(car, dt, turn, tilt, frame.lookBackHeld);
  car.chase(camera, dt, inside ? 0 : turn, inside ? 0 : tilt, frame.lookBackHeld);
  // From the seat: near it now (so its full model shows), at your eyes once the cars are drawn (below).
  if (inside) camera.position.set(car.x, car.y + 1.2, car.z);
}
/** Out by your door (or wherever there is room), facing where the camera looked. `tell`: let the server know. */
function getOut(tell = true): void {
  if (!driving && !riding) return;
  const wasRiding = riding;
  belt?.();
  belt = null;
  jacks.end(car.id); // still pulling its driver out: left at that
  const rolling = Math.abs(car.speed) > 2.5; // out of a moving car: on the ground at once (and tumbling)
  if (driving) car.leave();
  car.driver = driving ? null : car.driver;
  if (!wasRiding) car.openDoor(true, 0.45);
  driving = riding = false;
  const at = car.exitSpot(wasRiding);
  const yaw = Math.atan2(camera.position.x - car.x, camera.position.z - car.z);
  player.place(at.x, at.z, world.groundAt(at.x, at.z, car.y + 0.3, 0.5).y, yaw, 0);
  player.update(0, NO_INPUT, camera);
  leftCar = rolling || jacks.mine(car) ? null : { car, passenger: wasRiding, t: 0, x: player.x, z: player.z };
  if (tell) net.send({ t: 'car', op: 'out' });
}

/** Get on horse i: alone right away; in multiplayer once the server says it's yours. */
function mountHorse(i: number): void {
  if (games.zombies) return chat.system(() => t('srv.zNoHorse'));
  if (down()) return; // reconnecting: no saddle without the server's word
  if (!net.connected) {
    ontoHorse(i);
    return;
  }
  net.send({ t: 'horse', op: 'on', i });
  horseAsk.ask(i, seatClock.now);
}
/** On horse i; filmed from behind, your figure gets on from where you stand (world/horseBoard.ts). */
function ontoHorse(i: number): void {
  horseCam.from = footCam.behind > 0.5 ? stoodAt() : null;
  horseCam.stance = footCam.stance;
  horses.mount(i, me?.username ?? 'you');
}
/** Off the horse, beside its shoulder, facing where you looked. `tell`: let the server know. */
function getOffHorse(tell = true): void {
  const at = horses.dismount();
  if (!at) return;
  player.place(at.x, at.z, world.groundAt(at.x, at.z, at.y + 0.3, 0.5).y, camera.rotation.y, 0);
  player.update(0, NO_INPUT, camera);
  if (tell) net.send({ t: 'horse', op: 'off' });
}
/** Off from behind a horse's rider (world/horseCall.ts), by its hindquarters. `tell`: let the server know. */
function getOffBehind(tell = true): void {
  if (horseCall.behind < 0) return;
  const at = horseCall.off();
  if (at) {
    player.place(at.x, at.z, world.groundAt(at.x, at.z, at.y + 0.3, 0.5).y, camera.rotation.y, 0);
    player.update(0, NO_INPUT, camera);
  }
  if (tell) net.send({ t: 'horse', op: 'off' });
}
/**
 * Whistle for a horse (world/horseCall.ts): together the server sends the nearest free one, alone the page does. Not
 * indoors (a horse can't come in) nor in the Zombies game (nobody rides then).
 */
function whistle(quiet = false): void {
  if (games.zombies) return quiet ? undefined : chat.system(() => t('srv.zNoHorse'));
  if (inside || homeAt(player.x, player.z, player.feet + 0.1)) return quiet ? undefined : chat.system(() => t('srv.horseCallInside'));
  if (down()) return; // reconnecting: no horse without the server's word
  const r = horseCall.whistle(player.x, player.feet, player.z, net.connected);
  if (r === 'server') net.send({ t: 'whistle' });
  else if (r === false) chat.system(() => t('srv.horseCallNone'));
}
/** Where you stand, and the way your figure faces: from there it gets on (world/bikeBoard.ts), and back to there it gets off. */
const stoodAt = () => ({ x: player.x, y: player.feet, z: player.z, yaw: footCam.facing ?? player.yaw, ...footCam.limbs });
/** Get on bike `id`: alone right away; in multiplayer once the server says it's yours. Not during the Zombies game (the server refuses too). */
function getOnBike(id: string): void {
  if (games.zombies) return chat.system(() => t('srv.zNoBike'));
  if (down()) return; // reconnecting: no saddle without the server's word
  if (!net.connected) return bikes.mount(id, me?.username ?? 'you', stoodAt());
  net.send({ t: 'bike', op: 'on', id });
  bikeAsk.ask(id, seatClock.now);
}
/** Off the bike, on its left, facing its way. `tell`: let the server know. */
function getOffBike(tell = true): void {
  const at = bikes.dismount();
  if (!at) return;
  player.place(at.x, at.z, world.groundAt(at.x, at.z, at.y + 0.3, 0.5).y, at.yaw, 0);
  player.update(0, NO_INPUT, camera);
  if (tell) net.send({ t: 'bike', op: 'off' });
}

/**
 * Back in the game at spawn point `i` (chosen by the server, away from the others), or at `x, z` near
 * it when the server spreads everyone out (a party game gathers them at the house). Zombies at another
 * portal gathers them there: `y` the ground's height and `fx, fz` the portal to face.
 */
function respawnAt(i: number, at?: { x?: number; z?: number; y?: number; fx?: number; fz?: number; hp?: number }): void {
  helis.leaveNow();
  helis.tidy(); // a machine left where nobody can reach it goes back to its pad
  getOut(false);
  getOffHorse(false);
  getOffBehind(false);
  getOffBike(false);
  const s = spawns[i];
  if (s) {
    const [x, z] = typeof at?.x === 'number' && typeof at?.z === 'number' ? [at.x, at.z] : [s.x, s.z];
    const there = typeof at?.fx === 'number' && typeof at?.fz === 'number';
    const [mx, mz] = there ? [at!.fx!, at!.fz!] : s.team === 'bungalow' ? [83.5, 189.7] : [4.5, 6];
    const yaw = Math.atan2(-(mx - x), -(mz - z)); // facing the middle of the house (or the bungalow, or the portal)
    const y = there && typeof at?.y === 'number' ? at.y : s.y;
    player.place(x, z, world.groundAt(x, z, y + 0.3, 0).y, yaw, 0);
  }
  player.down = 0;
  player.update(0, NO_INPUT, camera);
  combat.respawned(finite(at?.hp) ? at.hp : undefined); // less under hardcore rules, as the server says
  weapon.resetLoadout(startGuns(), gunInHand(weapon.current, !!games.team) as WeaponId); // blue against red: not the pistol
  grenades.refill();
}

/**
 * Travelling through the portals (shared/portals.mjs), from a portal's pad or from the chat
 * (/church): a flash in the portal's colour and you come out at the other one, in the car if you
 * drive it (the passenger comes along). From the chat and the menu's list also to a street
 * (/location kapellenhoek: shared/places.json, src/places.ts). In multiplayer the server checks
 * the trip and moves you there for the others; meanwhile your position isn't sent, so it can't
 * pull you back. A place in the village waits for the village if it is still loading.
 */
let trip: { to: Destination; answer?: (ok: boolean) => void } | null = null;
let cameFrom: string | null = null; // the portal you last came from: "back" in the next list
let justArrived: string | null = null; // the portal you came out of: its pad waits until you have stepped off it
const warp = $('warp');
const portalMarks = PORTALS.map((p) => ({ x: p.x, z: p.z, color: p.color }));
travelPanel.onPick = (p) => void travel(p, 'portal');
async function travel(to: Destination, via: 'portal' | 'chat'): Promise<void> {
  if (trip || !combat.alive || games.blindfolded || down()) return; // reconnecting: no trip without the server's yes
  if (games.fenced) {
    chat.system(() => t('srv.travelGame')); // a game in the house: everyone stays near it (the server refuses too)
    return;
  }
  if (via === 'chat') {
    if (helis.together && helis.aboard) return chat.system(() => t('srv.travelHeli')); // together the server refuses it too
    helis.leaveNow(); // the helicopter stays (set down where it was)
    if (riding) getOut(); // the driver keeps the car
    if (horses.mounted >= 0) getOffHorse();
    if (bikes.mounted) getOffBike();
  }
  const from = portalNear(driving ? car.x : player.x, driving ? car.z : player.z, via === 'chat' ? 60 : CAR_REACH);
  if (from === to) return;
  trip = { to };
  // Together the server's yes comes first: a refused trip (a fight, say) shows no flash, no announcement and loads
  // nothing. Until you arrive your position isn't sent (trip.answer), so a village still loading can't pull you back.
  let ok = true;
  if (net.connected) {
    ok = await new Promise<boolean>((resolve) => {
      trip!.answer = resolve;
      net.send({ t: 'travel', to: to.id, via });
      setTimeout(() => resolve(false), 3000);
    });
  }
  if (!ok) {
    trip = null;
    return;
  }
  warp.style.setProperty('--warp', to.color);
  warp.classList.add('on');
  portals.pulse(player.x, player.feet, player.z, to.color, 'here');
  const there = jumping.expect(to.out[0], to.out[1]);
  // Whatever happens on the way (the village failing to load, say), the flash goes and you can travel
  // again: once it stayed on screen for good. Together the server has you there already, so you arrive all the same.
  let ready = false;
  try {
    if (to.village && village !== 'ready') {
      hud.announce('Smetlede', t('travel.village'));
      await loadVillage(true);
    }
    // Molenhoek's and Kapellenhoek's baked light, if it is still coming (buildVillage); never more than a few seconds.
    if (to.village) {
      streetBakesNow();
      await Promise.race([streetBakes, new Promise((r) => setTimeout(r, 6000))]);
    }
    await new Promise((r) => setTimeout(r, 180)); // the flash at its brightest (together too: the answer came before it)
    await Promise.race([there, new Promise((r) => setTimeout(r, 3000))]); // the jumping course's ring and horses
    ready = true;
  } catch (e) {
    console.error('travel failed', e);
  } finally {
    trip = null;
    warp.classList.remove('on');
  }
  if ((ready || net.connected) && combat.alive) arrive(to, from);
}
/** Out of portal `to`: in front of it looking at the place, or the car on its road. */
function arrive(to: Destination, from: Portal | null): void {
  const [x, z, yaw] = driving ? to.car : to.out;
  const y = groundY(x, z);
  if (driving) car.place(x, y, z, yaw);
  else {
    player.place(x, z, y, yaw, 0);
    player.update(0, NO_INPUT, camera);
  }
  cameFrom = from?.id ?? null;
  justArrived = to.id;
  portals.pulse(x, y, z, to.color, false);
  hud.announce(portalName(to), to.sub);
}
/** Words before the place that change nothing: /go church, /ga naar de kerk, /tp school, /locatie kapellenhoek. */
const TRAVEL_WORDS = new Set(['location', 'locatie', 'go', 'goto', 'to', 'tp', 'travel', 'teleport', 'ga', 'gaan', 'naar', 'reis', 'reizen', 'the', 'de', 'het']);
/** Words that ask for the list of every place, like /location alone. */
const LIST_WORDS = new Set(['places', 'plaatsen', 'list', 'lijst', 'help']);
/**
 * Chat commands: /church, /house, /location school, /location kapellenhoek, /kerk, /ga naar huis ...
 * A name fits one place, several (their list) or none (the closest names: src/places.ts);
 * /location alone lists every place.
 */
function command(text: string): void {
  const words = text.slice(1).trim().toLowerCase().split(/\s+/).filter(Boolean);
  // Spawning (src/spawn.ts): /spawn lists everything, /spawn sofa or just /sofa spawns one, /remove
  // takes away what you look at. A bare name only when every word is a whole word of a thing's name
  // (else it is a place: /church), and never after a travel word (/ga naar ...) or for a portal's own word (/track, not a track light).
  if (words.length === 1 && REMOVE_WORDS.has(words[0])) return removeThing();
  if (words.length === 1 && CHUTE_WORDS.has(words[0])) return chuteCommand();
  if (words.length && SPAWN_WORDS.has(words[0])) {
    const rest = words.slice(1).join(' ');
    if (!rest) return spawnList();
    const thing = findThing(rest);
    return thing ? spawnThing(thing) : chat.system(() => t('spawn.unknown', { name: rest }));
  }
  const exact = words.length && !TRAVEL_WORDS.has(words[0]) && !portalsOwn(words.join('')) ? findThing(words.join(' '), true) : null;
  if (exact) return spawnThing(exact);
  while (words.length && TRAVEL_WORDS.has(words[0])) words.shift();
  const typed = words.join(' ');
  if (!fold(typed) || (words.length === 1 && LIST_WORDS.has(words[0]))) {
    for (const line of placeLines()) chat.system(line);
    return;
  }
  const found = findPlace(typed);
  if ('to' in found) go(found.to);
  else chat.system(foundLine(typed, found));
}
/** /parachute: a skydive over where you stand. */
const CHUTE_WORDS = new Set(['parachute', 'chute', 'para']);
/**
 * /parachute (Yoshi): a skydive from high up over where you stand, flown freely from there, as at a start. Alone
 * the page starts it (on foot, alive, outdoors, not in the Zombies game); together it asks the server, which
 * checks again and decides it (server/game.mjs manualDrop: also a minute between drops and none just after being hit).
 */
function chuteCommand(): void {
  if (rules.parachute === false) return chat.system(() => t('srv.chuteOff'));
  if (!combat.alive || driving || riding || helis.aboard || horses.mounted >= 0 || horseCall.behind >= 0 || bikes.mounted || trip || player.chute !== null || solo || soloStarting) return chat.system(() => t('srv.chuteNotNow'));
  const ground = player.ground.name;
  if (indoorName(ground, roomNames)) return chat.system(() => t('srv.chuteIndoors'));
  if (net.connected) net.send({ t: 'chute' });
  else if (alone()) beginDrop({ x: player.x, z: player.z, yaw: player.yaw, feet: player.feet });
}
/** The words that list what can be spawned (/spawn) or spawn the name after them, and those that take a thing away. */
const SPAWN_WORDS = new Set(['spawn', 'zet', 'maak']);
const REMOVE_WORDS = new Set(['remove', 'weg', 'verwijder', 'delete', 'despawn']);
/** /spawn alone: how it works, and every thing's name in this page's language. */
function spawnList(): void {
  chat.system(() => t('spawn.help'));
  chat.system(() => t('spawn.listFurniture', { list: thingNames('furniture').join(', ') }));
  chat.system(() => t('spawn.listCars', { list: thingNames('tesla').join(', ') }));
  chat.system(() => t('spawn.listCharacters', { list: thingNames('character').join(', ') }));
}
/** An angle between -pi and pi. */
const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/**
 * Spawn `thing` in front of you: a piece of furniture 2 m ahead, its front to you (a quarter turn at a time), a character a little further
 * on the ground, a Tesla side-on where it fits (as the server checks a parking spot). Alone in this page;
 * together through the server, which checks it again (and refuses it with a word when it may not).
 */
function spawnThing(thing: Thing): void {
  if (!maySpawn()) return chat.system(() => t('srv.spawnOff'));
  if (!combat.alive || driving || riding || helis.aboard || bikes.mounted || trip) return chat.system(() => t('spawn.notNow'));
  const fx = -Math.sin(player.yaw), fz = -Math.cos(player.yaw);
  const eye = { x: player.x, y: player.feet + 1.2, z: player.z };
  // A spot `d` m ahead on the floor near your level, with no wall between it and you, and none of a home you may not enter at its back; or null.
  const ahead = (d: number) => {
    const x = player.x + fx * d, z = player.z + fz * d;
    const y = world.groundAt(x, z, player.feet + 0.8, 0).y;
    return Math.abs(y - player.feet) < 1.5 && !world.blocked(eye, { x, y: y + 0.5, z }) && furnishing.visible({ x, y, z }) ? { x: +x.toFixed(2), y: +y.toFixed(3), z: +z.toFixed(2) } : null;
  };
  if (thing.kind === 'tesla') {
    for (const d of [4.5, 6, 3.5]) {
      for (const yaw of [player.yaw + Math.PI / 2, player.yaw]) {
        const x = player.x + fx * d, z = player.z + fz * d;
        const fit = teslaFits(thing.id, x, z, yaw, player.feet);
        if (!fit.ok || world.blocked(eye, { x, y: fit.y + 0.8, z })) continue;
        placeTesla({ kind: thing.id, x: +x.toFixed(2), y: +fit.y.toFixed(3), z: +z.toFixed(2), yaw: +wrapAngle(yaw).toFixed(4) });
        return chat.system(() => t('spawn.done', { name: thing.label() }));
      }
    }
    return chat.system(() => t('spawn.noRoom'));
  }
  const spot = ahead(thing.kind === 'character' ? (thing.id === 'strongman' ? 5 : 3) : 2) ?? ahead(1.2);
  if (!spot) return chat.system(() => t('spawn.noRoom'));
  if (thing.kind === 'character') addClown({ ...spot, kind: thing.id as Kind });
  else putFurniture({ item: thing.id, ...spot, yaw: +wrapAngle(Math.round(player.yaw / (Math.PI / 2)) * (Math.PI / 2)).toFixed(4) }); // its front to you, square to where you look
  chat.system(() => t('spawn.done', { name: thing.label() }));
}
/**
 * /remove: the thing you look at within 12 m, the nearest of a piece of furniture, a spawned Tesla or a
 * character. Alone anything; together the server takes away your own (the admin's any) and says so if not.
 */
function removeThing(): void {
  const ray = new THREE.Raycaster();
  ray.far = 12;
  camera.updateMatrixWorld();
  ray.setFromCamera(new THREE.Vector2(0, 0), footCam.sight(camera, 6));
  const furn = furnishing.pickHit(ray);
  const tesla = pickTesla(ray);
  const character = ray.intersectObject(clowns.group, true).find((h) => h.object.userData.clown !== undefined);
  const options = [
    furn ? { d: furn.distance, go: () => removeFurniture(furn.piece.id) } : null,
    tesla ? { d: tesla.distance, go: () => (tesla.busy ? chat.system(() => t('spawn.teslaBusy')) : removeTesla(tesla.c.id)) } : null,
    character ? { d: character.distance, go: () => removeClown(character.object.userData.clown) } : null,
  ].filter((o) => o !== null);
  if (!options.length) return chat.system(() => t('spawn.lookAt'));
  options.sort((a, b) => a.d - b.d)[0].go();
}
/** Why you can't go somewhere from the chat or the menu's list now (the server refuses too), or null. */
function travelBlock(): (() => string) | null {
  if (games.fenced) return () => t('srv.travelGame');
  if (games.flagOn) return () => t('srv.flagNoTravel'); // Steal the flag: nobody travels while it is played
  if (!rules.travel && me?.role !== 'admin') return () => t('srv.travelChatOff');
  if (!combat.alive) return () => t('chat.notDown');
  return null;
}
/** To a place from the chat or the menu's list. */
function go(to: Destination): void {
  const why = travelBlock();
  if (why) chat.system(why);
  else void travel(to, 'chat');
}
const placesList = new PlacesList();
placesList.onPick = (to) => {
  menu.resume(menu.mode ?? 'kbm');
  go(to);
};
$('repair-btn').addEventListener('click', () => {
  glass.repair();
  net.send({ t: 'repair' });
});
doors.onToggle = (id, open, dir) => net.send({ t: 'door', id, open, dir });
doors.onMove = (door, does) => {
  const { at } = door, [dx, dz] = [player.x - at.x, player.z - at.z], far = Math.hypot(dx, dz);
  if (far > doorFar(does)) return;
  const works = doorWorks(door.kind, does, door.kind === 'inside' && creaks(door.id), door.from);
  const k = Math.min(1, 0.3 / Math.max(0.01, far)); // on your side of its leaf, which else muffles it
  const near = door.mine && far < 2;
  hands(works, doorLoud(does, near), near ? undefined : { x: at.x + dx * k, y: at.y, z: at.z + dz * k });
};
/** The connection's state at the top (drawn again in another language). */
let netText: () => string = () => '';
/** The connection unstable for a few seconds (src/net/link.ts): a small note on the map's lower edge, not over the game. */
net.onTime = (at) => {
  const now = serverTime.heard(at, performance.now());
  if (now !== null) setSharedClock(now); // the welcome was read late (a page still loading)
};
net.onUnstable = (on) => {
  const note = document.getElementById('net-note')!;
  note.textContent = on ? t('net.unstable') : '';
  note.classList.toggle('hidden', !on);
};
net.onStatus = (text) => {
  netText = text;
  netStatus.textContent = text();
  games.setOffline(!net.connected && !!me); // the game's bar greys and stops while the connection is down
  if (!net.connected) helis.apart(); // the helicopters the page's own again until the next welcome (src/heliPilot.ts)
  if (!net.connected) police.dropped(); // the server's wanted stars and cuffs go with the connection (world/police.ts)
  zombieWaveControl.update(games.view, waveAllowed());
  followMood();
};
/** Horror night and blood as this game has them (partTwo.ts): with each state of the game, and once more when they are fetched. */
function followPartTwo(view: ModeView): void {
  if (partTwo.follow(view)) hud.announce(t('horror.title'), t('horror.sub'), READ);
  weather.hold(partTwo.horror?.on ? 'night' : null);
}
/** The menu opens at the team picker the first time after the teams game starts (see openMenu). */
let teamsMenu = false;
/** How the zombies are dressed in this wave and the next (shared/crews.mjs: by the server, alone by this page's own game); before the banner says it. */
function dressZombies(view: ModeView): void {
  const z = view.kind === 'zombies' ? view.zombies : undefined;
  zombies.dress(z ? { wave: z.wave, on: view.phase !== 'break', crew: z.crew, next: view.phase === 'done' ? [] : z.next } : null);
}
/**
 * A game's state from the server: the bar and the coins, everyone's part on their figure ("it",
 * seekers), the scoreboard's heading in the teams game. When the teams game starts, an explorer is
 * told how to take part, and the next menu opens at the team picker.
 */
function followGame(view: ModeView): void {
  const before = games.view;
  dressZombies(view);
  games.set(view);
  resultsPanel.set(games.view, games.me, !watching); // a team game's results moment (ui/results.ts); none in a watch view
  combat.setCalm(games.view.kind === 'free' && games.view.calm === true); // a hosted evening's free play: the heading names no round
  combat.setWhole(games.hardcore ? HARDCORE.health : 100);
  if (games.hardcore && !(before.hardcore && before.kind === view.kind)) hud.announce(t('hc.title'), t('hc.sub', { n: HARDCORE.health }), READ); // said again in the chat, by the server
  homeLocks.setClosed(view.kind === 'hide' || view.kind === 'tag'); // no hiding inside a home (server/homeGate.mjs shut)
  document.getElementById('set-blood-row')!.classList.toggle('hidden', view.blood !== true);
  if (view.blood === true && before.blood !== true && !watching) chat.system(() => t('blood.on'));
  followPartTwo(view);
  // Together too, the hint where they come out of a wood (the Sparrenhof), once as the game starts.
  if (view.kind === 'zombies' && before.kind !== 'zombies' && arenaOf(view.zombies?.place).woods) chat.system(() => t('z.woods'));
  rooms.setPlaying(view.kind === 'zombies' && view.phase !== 'done');
  zombieWaveControl.update(view, net.connected && me?.role === 'admin');
  for (const name of online.keys()) avatars.setRole(name, games.roleOf(name));
  avatars.setTeams(view.kind === 'teams' || view.kind === 'flag' ? view.teams : undefined); // in a team game in its team's look (net/avatars.ts)
  const teams = games.view.kind === 'teams' && games.view.phase === 'playing';
  combat.setTeams(teams ? { goal: games.view.goal ?? 25, score: { house: games.view.score?.house ?? 0, bungalow: games.view.score?.bungalow ?? 0 }, names: { house: games.sideLabel('house'), bungalow: games.sideLabel('bungalow') } } : null);
  // Steal the flag (world/flags.ts, ui/flagHud.ts): its flags, its parked bikes, its longer wait when down, its heading.
  const flag = games.view.kind === 'flag' ? games.view.flag ?? null : null;
  flagWorld.set(flag);
  bigMap.setBases(games.flagOn ? flag : null, games.team === 'blue' || games.team === 'red' ? games.team : null); // the big map framed to both bases
  flagRacks.set(games.flagOn ? flag : null);
  assaultCamp.set(games.flagOn ? flag?.field ?? null : null, games.assault);
  if (!games.flagOn) weapon.rocketsLeft = null; // the rack's launcher is the game's only (the admin's own counts none)
  bikes.setGameBikes(flag?.vehicles?.bikes ?? [], flag?.vehicles?.off ?? [], !!flag?.swapped);
  combat.respawnSeconds = games.flagOn ? 5 : 3;
  combat.setFlag(games.flagOn ? { b: games.view.score?.blue ?? 0, r: games.view.score?.red ?? 0 } : null);
  if (games.flagOn && !(before.kind === 'flag' && before.phase === 'playing')) {
    teamsMenu = true;
    if (!weapon.enabled) chat.system(() => t('games.teamsExplore'));
  }
  // Zombies: the scoreboard (Tab) shows everyone's zombies beaten and times down, as the end screen does.
  combat.setZombies(games.view.kind === 'zombies' ? games.view.zombies ?? null : null);
  if (teams && !(before.kind === 'teams' && before.phase === 'playing')) {
    teamsMenu = true;
    if (!weapon.enabled) chat.system(() => t('games.teamsExplore'));
  }
  // Zombies: an explorer is told how to join in; its zombies gone after it.
  if (games.zombies && before.kind !== 'zombies') {
    prepareZombies(); // their shaders for the light as it is now, during the break before wave 1
    rewards.wantModels(); // and what they will drop
    if (!weapon.enabled) chat.system(() => t('z.explore'));
  }
  if (games.view.kind !== 'zombies') zombies.clear();
  // The rewards lying and the claymores down, as the server has them; your rewards end with the game.
  if (!solo) {
    rewards.setItems(games.view.kind === 'zombies' ? games.view.zombies?.items ?? [] : []);
    rewards.setMines(games.view.kind === 'zombies' ? games.view.zombies?.mines ?? [] : games.assault?.mines ?? []); // Attack and defend: the defenders' (server/assaultSupply.mjs)
    rewards.setStakes(games.view.kind === 'zombies' ? games.view.zombies?.stakes ?? [] : []);
    rewards.setTurrets(games.view.kind === 'zombies' ? games.view.zombies?.turrets ?? [] : games.assault?.turrets ?? [], games.view.kind !== 'zombies' && !games.assault);
    rewards.setLulls(games.view.kind === 'zombies' ? games.view.zombies?.lulls ?? [] : []);
    if (games.view.kind !== 'zombies' && !games.assault && (kit.claymores || kit.stakes || kit.turrets || kit.scope || kit.ammo.length || kit.armor || kit.nades)) applyKit(NO_KIT);
  }
}
// Ended for good (another tab took over, the session ended, logged out elsewhere): back to playing alone, as after
// a kick. Else the page stayed as it was: the others frozen in place, a game's bar counting down, and a
// seeker's eyes shut with no way to move.
net.onEnded = (why) => setAccount(null, why);
/** A real number: a bad value from the server never reaches a position or the health as NaN. */
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
net.onMessage = (m: ServerMsg) => {
  switch (m.t) {
    case 'welcome': {
      // Started somewhere else than the street: the server moves us there before our first update.
      // The page's own state first (plain values, nothing here can throw), then each part on its own
      // (src/net/steps.ts): one that fails is logged by name and the others still follow the server.
      const w = m;
      welcomed = true;
      eveningTeam = null;
      watching = !!watch && w.watch === true; // a watcher: the server sends everyone, takes nothing (src/watch.ts)
      wantCar = false;
      horseAsk.end();
      bikeAsk.end();
      helping = null; // a teammate's revive: the server forgot it with the old connection
      helpedBy = null;
      const spawnTo = spawnPending;
      spawnPending = null;
      runSteps('welcome', [
        ['heli', () => helis.leaveNow()], // flying alone: out of it, the machine set down below (the server's machines follow below)
        ['host', () => (hostNotice.freeze(false), games.setFrozen(false))], // the server says so again if everyone is still frozen
        ['clock', () => netClock.reset()], // perhaps a restarted server, with a clock of its own
        ['spawn', () => {
          // The house's start by parachute: only while still near it (not after walking off alone first).
          if (spawnTo === 'home') {
            if (Math.hypot(player.x - HOME_DROP.x, player.z - HOME_DROP.z) < 30) net.send({ t: 'spawn', to: 'home' });
          } else if (spawnTo) net.send({ t: 'spawn', to: spawnTo.id });
        }],
        ['avatars', () => avatars.clear()],
        ['zombies', () => zombies.clear()], // the server's, as its first tick has them
        ['football', () => football.reset()], // the server's balls from its first states
        ['players', () => {
          online.clear();
          police.reset(); // the server's wanted mark from here on (world/police.ts)
          for (const p of w.players) {
            if (!isOfficerName(p.name)) online.set(p.name, p.color); // an officer is no one online (server/police.mjs)
            if (p.name !== w.you) avatars.add(p.name, p.color);
            if (p.name !== w.you) avatars.setLook(p.name, p.look);
          }
          sendLook(); // yours, for everyone (the server checks it again)
          showOnline();
        }],
        ['doors', () => {
          doors.setAll(w.doors, w.doorDir);
          homeLocks.grant(w.homes ?? [], w.accountHomes ?? []); // what this session typed before (a rejoin, a restart that kept them), or the account did
          doors.refresh(); // the locked homes' outside doors stay shut here whatever the others left open
        }],
        ['glass', () => {
          glass.repair();
          for (const i of w.broken ?? []) glass.break(i, null, undefined, true);
          for (const [i, x, y, z] of w.cracked ?? []) glass.crack(i, new THREE.Vector3(x, y, z), true, true); // the cracks there are
        }],
        ['breakage', () => breakage.setAll(w.smashed ?? [])], // the hedges and fences broken in this game (server/carSmash.mjs)
        ['baubles', () => baubles.setAll(w.baubles ?? [])], // the Christmas baubles broken in this game (server/baubles.mjs)
        ['candles', () => churchLife.setAll(w.candles ?? [])], // the candles that burn in the church (server/churchLife.mjs)
        ['hearts', () => hearts.welcome(w.hearts)], // where a heart lies now (server/hearts.mjs)
        ['combat', () => {
          combat.me = w.you;
          combat.reset(w.scores ?? [], w.limit ?? 10, w.round ?? null);
          grenades.refill();
        }],
        ['pickups', () => pickups.setAll(w.items ?? [])],
        ['time', () => {
          if (!w.time) return;
          serverTime.welcome(w.time, performance.now());
          setSharedClock(w.time);
        }],
        ['cats', () => cats.setDown(w.cats ?? [])],
        ['villagers', () => {
          villagers.setDown(w.vils);
          villagers.setPaint((w.vilPaint ?? []).map(([i, gun, ms]) => [i, GUN_PAINT[gun] ?? GUN_PAINT.pistol, ms]));
        }],
        ['clowns', () => clowns.setAll(w.clowns ?? CLOWN_DEFAULTS)],
        ['spirit', () => spiritFight.welcome(w.spirit)], // missing in a room: no spirit there
        ['furniture', () => furnishing.setAll(w.furniture ?? [])],
        ['games', () => {
          games.me = w.you;
          games.guest = w.role === 'guest';
        }],
        ['room', () => rooms.setCurrent(w.room)], // the open world, or a Zombies room (src/ui/rooms.ts)
        ['duel', () => duelLine.set(null)], // the server sends the duel's line after the welcome when one is on
        ['game', () => followGame(w.mode ?? { kind: 'free' })],
        ['rules', () => applyRules(w.rules ?? ANYTHING_GOES)],
        ['online', () => showOnline()], // again, with this place's limit (a room holds fewer than the open world)
        ['weather', () => weather.setServer(w.mood, w.moodCycle?.cycle, w.moodCycle?.time)], // the admin's weather for everyone (Auto from an older server)
        ['car', () => getOut(false)], // alone you may have been driving: the shared cars are where the server has them
        ['horse', () => {
          getOffHorse(false); // or riding
          getOffBehind(false); // or behind a rider
        }],
        ['bike', () => getOffBike(false)], // or cycling
        ['seated', () => {
          driving = riding = false; // out of the car even if getting out failed
        }],
        ['cars', () => {
          carCrashes.reset();
          setPlaced((w.cars ?? []).filter((s) => s.kind)); // the Teslas spawned together, instead of those spawned alone
          for (const s of w.cars ?? []) carById(s.id)?.setPose(s, true);
        }],
        ['horses', () => {
          horseCall.forget(); // the calls as the server has them now
          for (const h of w.horses ?? []) horseCall.heard(h);
          horses.setAll(w.horses ?? [], w.you);
          jumping.welcome(w.jumps);
        }],
        ['bikes', () => bikes.setAll(w.bikes ?? [], w.you, true)],
        ['helis', () => helis.join((w.helis ?? []).map(heliView).filter((v) => v !== null), w.you)], // where the server has them, and who sits in them
        ['wear', () => vehicleWear.reset(w.vdmg)], // those damaged in a team match
        ['joined', () => {
          const [n, max] = [w.players.length, rules.maxPlayers ?? 16];
          chat.system(() => (max ? t('chat.joinedAs', { name: w.you, n, max }) : t('chat.joinedAsOpen', { name: w.you, n })));
          if (w.proto !== PROTO) chat.system(() => t('net.reload')); // the game was updated since this page loaded
        }],
      ]);
      break;
    }
    case 'rules':
      applyRules(m.rules);
      break;
    case 'mood': {
      weather.setServer(m.mood, m.cycle, m.time);
      followMood(); // the pace may have changed
      const notice = moodNotice(m, weather.serverMood, weather.serverSpeed);
      if (notice) chat.system(notice);
      break;
    }
    case 'weapons':
      weapon.setOwned(m.list); // the guns the server has for you (on joining, and when a Zombies game is over)
      gunAtStart = null;
      if (!m.list.includes('bazooka')) weapon.rocketsLeft = null; // Steal the flag: the rack's launcher gone from your hands
      break;
    case 'mode':
      followGame(m.mode);
      applyRules(rules); // names over heads off during hide and seek, back on after
      break;
    case 'rocket': {
      const from = new THREE.Vector3(m.x, m.y, m.z);
      weapon.remoteShot(from, 'bazooka');
      effects.rocket(from, new THREE.Vector3(m.tx, m.ty, m.tz), ROCKET.speed);
      break;
    }
    case 'blast':
      if (m.w === 'grenade') grenades.landed(m.by, new THREE.Vector3(m.x, m.y, m.z));
      // 'wreck': a destroyed car or helicopter (server/vehicleDamage.mjs), a grenade's size; nothing of it is this page's to tell.
      explode(new THREE.Vector3(m.x, m.y, m.z), m.by === me?.username && m.w !== 'wreck', m.w === 'grenade' || m.w === 'wreck' ? 'grenade' : 'bazooka');
      break;
    case 'vdmg':
      if (vehicleWear.set(m) === me?.username) combat.hitMarker(true); // you brought it down
      break;
    case 'nade': {
      const from = new THREE.Vector3(m.x, m.y, m.z);
      const vel = new THREE.Vector3(m.vx, m.vy, m.vz);
      if ('l' in m && m.l) {
        // From the grenade launcher: fired, not thrown.
        grenades.launched(m.name, from, vel);
        weapon.remoteShot(from, 'launcher');
      } else {
        grenades.thrown(m.name, from, vel);
        weapon.remoteThrow(from);
        avatars.threw(m.name);
      }
      break;
    }
    case 'look':
      avatars.setLook(m.name, m.l);
      break;
    case 'join':
      avatars.add(m.name, m.color);
      avatars.setRole(m.name, games.roleOf(m.name));
      if (isOfficerName(m.name)) break; // an officer (server/police.mjs): drawn, no one online, no line
      online.set(m.name, m.color);
      showOnline();
      if (!isGuard(m.name)) chat.system(() => t('chat.joined', { name: m.name })); // a flag game's guard comes without a line
      break;
    case 'leave':
      avatars.remove(m.name);
      if (isOfficerName(m.name)) break;
      online.delete(m.name);
      showOnline();
      if (!isGuard(m.name)) chat.system(() => t('chat.left', { name: m.name }));
      break;
    case 'officer': // an officer came or went (server/police.mjs): only drawn
      if (!isOfficerName(m.name)) break;
      if (m.on === 1) {
        avatars.add(m.name, typeof m.color === 'string' ? m.color : '#24324d');
        avatars.setRole(m.name, games.roleOf(m.name));
      } else avatars.remove(m.name);
      break;
    case 'wanted': // your wanted mark (server/police.mjs): told only to you
      police.wanted(m);
      break;
    case 'arrest': // an officer took someone in: a line in the feed; you: your moves held for the cuffs' moment
      police.arrest(m, me?.username ?? null);
      break;
    case 's':
      onTick(m);
      break;
    case 'ball': // a football as the server has it (world/football.ts)
      football.fromServer(m, me?.username ?? null);
      break;
    case 'toy': // how the darts in a café stand (server/toyTables.mjs)
      partyPeople.hear(m);
      toys?.play.hear(m);
      break;
    case 'ballgoal':
      football.goalFromServer(m);
      break;
    case 'horse': {
      const h = m.horse;
      // src/carSeat.ts, a saddle as a car with one seat: the wait ends with yours, someone else's, the server's no or the time.
      // Two seats: the saddle and behind it (world/horseCall.ts), full only when both are taken, as a car's.
      const waiting = horseAsk.waits(h.i, seatClock.now);
      const step = seatStep({ driver: !!me && h.rider === me.username, passenger: !!me && h.pillion === me.username, full: !!h.rider && !!h.pillion,
        ours: waiting || horses.mounted === h.i || horseCall.behind === h.i, driving: horses.mounted === h.i, riding: horseCall.behind === h.i, waiting, no: m.no === 1 });
      if (step === 'drive') {
        horseAsk.end();
        ontoHorse(h.i);
      } else if (step === 'ride') {
        horseAsk.end();
        horseCall.sit(h.i);
      } else if (step === 'giveBack') net.send({ t: 'horse', op: 'off' }); // not asked for (an old connection's): give it back
      else if (step === 'out') {
        if (horses.mounted === h.i) getOffHorse(false); // taken back: you died or respawned
        else getOffBehind(false); // or the rider got off
      } else if (step === 'stopWaiting') horseAsk.end(); // refused, or someone was quicker
      horseCall.heard(h); // called with a whistle, or no longer
      horses.setAll([h], me?.username ?? '');
      break;
    }
    case 'bike': {
      const k = m.bike;
      // As a horse's saddle (src/carSeat.ts).
      const waiting = bikeAsk.waits(k.id, seatClock.now);
      const step = seatStep({ driver: !!me && k.rider === me.username, passenger: false, full: !!k.rider, ours: waiting || bikes.mounted === k.id,
        driving: bikes.mounted === k.id, riding: false, waiting, no: m.no === 1 });
      if (step === 'drive') {
        bikeAsk.end();
        bikes.mount(k.id, me!.username, stoodAt());
      } else if (step === 'giveBack') net.send({ t: 'bike', op: 'off' }); // not asked for (an old connection's): give it back
      else if (step === 'out') getOffBike(false); // taken back: you died or respawned
      else if (step === 'stopWaiting') bikeAsk.end(); // refused, or someone was quicker
      bikes.setAll([k], me?.username ?? '', false, m.knock); // `knock`: a car knocked it over (server/bikeHits.mjs), it falls there
      break;
    }
    case 'bell':
      bikes.ring(m.id);
      break;
    case 'whistle': // someone near whistled for a horse (server/horseRide.mjs)
      horseCall.hear(m.x, m.y, m.z);
      break;
    case 'ram': // the server didn't take this page's word for a crash (server/carPush.mjs)
      if (m.no) carCrashes.refused(m.id);
      break;
    case 'shove': { // another player ran into your car
      const hit = driving && !jacks.mine(car) ? carCrashes.shoved(m) : 0;
      if (hit > 2.5) {
        car.bump(hit);
        rumble(Math.min(1, hit / 10), 0.6, 140);
        camWeight.quake(Math.min(0.5, hit / 20));
      }
      break;
    }
    case 'smash': // a hedge or fence a car broke, or (`no`) this page's own report refused (world/breakage.ts)
      if (m.no) breakage.refused(m.id, m.s);
      else breakage.heard(m.id, m.s, m.w, m.a);
      break;
    case 'mend':
      breakage.mend(m.all ? null : (m.list ?? []));
      break;
    case 'flag': // Steal the flag: taken, dropped, returned or captured (server/flags.mjs): a line and a sound
      games.flagHud?.event(m, me?.username ?? '', games.team === 'blue' || games.team === 'red' ? games.team : null, !!games.assault);
      objective.remind((m.ev as string) === 'swapped' ? undefined : 5000); // (server/flags.mjs swap; net/client.ts lists the others) // the markers again: your base is the other one now
      break;
    case 'fbz': // Steal the flag's bazooka (server/flagBazooka.mjs): your team's taken from its rack (a line, a sound), your rockets left
      if (m.ev === 'left') weapon.rocketsLeft = m.n;
      else {
        if (m.name === me?.username) {
          weapon.rocketsLeft = m.n;
          weapon.give('bazooka');
        }
        games.flagHud?.bazooka(m.name, me?.username ?? '', m.team, paintball.on, m.n);
      }
      break;
    case 'car': {
      const c = carById(m.car.id);
      if (!c) break;
      const mine = !!me && m.car.driver === me.username;
      const seat = !!me && m.car.passenger === me.username;
      // src/carSeat.ts: the wait for your seat ends with your seat, a full car or its time, not with news of someone else.
      const step = seatStep({ driver: mine, passenger: seat, full: !!m.car.driver && !!m.car.passenger, ours: c === car, driving, riding,
        waiting: wantCar && c === car && seatClock.now < wantUntil, no: m.no === 1 });
      if (step === 'drive' || step === 'ride') {
        car = c;
        (step === 'drive' ? startDriving : startRiding)();
      } else if (step === 'giveBack') net.send({ t: 'car', op: 'out' }); // not asked for (an old connection's, or asked too long ago): give it back
      else if (step === 'out') {
        wantCar = false;
        getOut(false); // the server took it back (you died or respawned)
      } else if (step === 'stopWaiting') wantCar = false; // someone was quicker (both seats taken), or the server's no
      if (!mine) c.setPose(m.car);
      else c.passenger = m.car.passenger ?? null; // who rides along with you (the ticks skip the car you drive)
      break;
    }
    case 'heli': { // a helicopter (src/heliPilot.ts): who sits in it, your answer, back on its pad, your step put back
      const v = heliView(m.heli);
      if (v && helis.fromServer(v, { home: m.home === 1, fix: m.fix === 1 })) chat.system(() => t('srv.heliHome'));
      break;
    }
    case 'jack': { // someone stopped one of the village's cars and pulls its driver out (server/streetCars.mjs)
      const c = carById(m.car.id) ?? addPlaced(m.car);
      if (!c) break;
      const mine = m.by === me?.username;
      if (mine) car = c;
      c.driver = m.by;
      const at = mine ? null : avatars.position(m.by);
      jacks.start(m, c, mine, mine || !at ? { x: mine ? player.x : c.doorSide(m.far).x, z: mine ? player.z : c.doorSide(m.far).z, yaw: player.yaw } : { x: at.x, z: at.z, yaw: 0 });
      break;
    }
    case 'teslas': // one was placed, moved or taken away (and whoever sat in a car taken away got out first, in a 'car')
      setPlaced(m.list);
      break;
    case 'chat':
      chat.add(m.from, m.color, m.text);
      break;
    case 'door':
      doors.set(m.id, m.open, m.dir, m.open && !m.by && games.zombies ? 'zombie' : 'other');
      break;
    case 'crack':
      glass.crack(m.i, new THREE.Vector3(m.x, m.y, m.z), true); // another player's first bullet in a pane
      break;
    case 'glass': {
      const at = glass.bounds(m.i)?.getCenter(new THREE.Vector3()) ?? null;
      glass.break(m.i, at, avatars.position(m.by)?.clone().setY((at?.y ?? 1) + 0) ?? undefined, true);
      break;
    }
    case 'bauble':
      baubles.told(m); // Christmas baubles broken by someone, or whole again
      break;
    case 'candle':
    case 'rope':
      churchLife.told(m); // in the church: a candle lit or burnt out, the bell rung
      break;
    case 'repair':
      glass.repair();
      if (!m.quiet) chat.system(() => t('chat.repaired', { name: m.by }));
      break;
    case 'shot': {
      const at = avatars.position(m.name);
      const from = at ? at.clone().setY(at.y + 1.4) : new THREE.Vector3(m.x, m.y, m.z);
      weapon.remoteShot(from, m.w as WeaponId);
      const aim = paintball.on && m.w in GUN_PAINT ? avatars.view(m.name) : null; // their paint on whoever their aim meets (world/paintOn.ts)
      if (aim) paintFromShot(paintScene, m.name, m.w, from, aim.yaw, aim.pitch);
      life.scare(from);
      toys?.scare(from);
      alarm(from, m.w);
      const muzzle = avatars.flash(m.name);
      if (muzzle && m.w !== 'laser') effects.muzzleSmoke(muzzle);
      if (m.tx !== undefined && m.ty !== undefined && m.tz !== undefined) {
        const to = new THREE.Vector3(m.tx, m.ty, m.tz);
        if (m.w === 'laser') effects.laser(muzzle ?? from, to); // their beam (its end as the server passed it on: held to the beam's reach, server/laserGate.mjs laserEnd)
        else effects.tracer(muzzle ?? from, to); // their tracer
        if (zombies.count) zombies.passed(from, to, m.w); // the zombie it hurts takes it that way
        // Going by your own head (blows.ts): you hear it, on its side; close by, from someone who can hit you, you flinch.
        const eye = footCam.outside ? footCam.eyePoint : camera.getWorldPosition(new THREE.Vector3());
        const by = combat.alive && weapon.enabled ? passing(from.toArray(), to.toArray(), eye.toArray(), player.yaw, m.w) : null;
        if (by) weapon.whizz(by);
        if (by && by.dark > 0 && !games.zombies && !games.spares(m.name)) {
          hud.nearMiss(by.dark, by.side);
          camWeight.blow(0, -by.side, 0.25 * by.dark);
        }
      }
      break;
    }
    case 'scores':
      combat.setScores(m.list);
      if (watchView) watchView.scores = m.list;
      break;
    case 'race': // the server timed a route you finished together: a moment in the route's line (world/goals.ts checks it)
      goals.server(m);
      break;
    case 'jumps': // a round over the jumping course: asked for, begun, a pole, a stop, its end (server/jumping.mjs)
      jumping.server(m);
      break;
    case 'hurt':
      if (!finite(m.hp)) break;
      if (m.by === 'a fall') { // felt as you landed (fell): the bar follows
        tellRoll();
        combat.fell(m.hp, finite(m.x) ? m.x : 0);
        break;
      }
      blowFrom = m.from && finite(m.from.x) && finite(m.from.z) ? { x: m.from.x, z: m.from.z } : blowBy(m.by);
      if (partTwo.blood?.on && blowFrom && footCam.outside) partTwo.blood.struck(new THREE.Vector3(player.x, player.feet + (player.crouching ? 0.9 : 1.25), player.z), new THREE.Vector3(player.x - blowFrom.x, 0, player.z - blowFrom.z).normalize()); // on your figure, filmed from behind; never on the lens
      combat.hurt(m.hp, finite(m.x) ? m.x : 0);
      blowFrom = undefined;
      if (m.from && finite(m.from.x) && finite(m.from.z)) combat.hitFrom(Math.atan2(-(m.from.x - player.x), -(m.from.z - player.z)) - player.yaw);
      else if (hitAngle(m.by) !== null) combat.hitFrom(hitAngle(m.by)!);
      if (paintball.on && me) paintedBy(me.username, m.by); // on your own figure (the parachute's view, a seat)
      break;
    case 'heal': // a team game, out of the fight (server/wounds.mjs); with `x` a heart you walked into (server/hearts.mjs)
      if (!finite(m.hp) || !combat.alive) break;
      if (finite(m.x)) gotHeart(m.hp, m.x);
      else combat.hurt(m.hp);
      break;
    case 'hearts':
      hearts.heard(m, me?.username ?? '');
      break;
    case 'assist':
      combat.assist(m.victim, finite(m.n) ? m.n : 0);
      break;
    case 'rally':
      tactics.called(m.name, m.x, m.y, m.z);
      break;
    case 'placement':
      if (m.id === placementRequest) placementResult = m;
      break;
    case 'kill':
      // A zombie's in plain words ("A zombie caught Robin"); a player's as "killer weapon victim".
      if (m.killer === 'a zombie' || m.killer === 'a big zombie') combat.caught(m.victim, whoName(m.killer));
      else if (m.killer === 'a fall') combat.tumbled(m.victim);
      else if (m.killer === 'a ricochet') combat.ricochet(m.victim); // hardcore rules: their own shot at their own side came back
      else combat.kill(whoName(m.killer), isOfficerName(m.victim) ? playerName(m.victim) : m.victim, m.head, weaponName(m.w), m.own === 1);
      if (paintball.on && m.killer !== 'a fall' && (m.victim === me?.username || !paintCount(m.victim))) paintedBy(m.victim, m.killer); // the shot that tagged them shows
      if (m.victim === me?.username) {
        footCam.flinch(blowBy(m.killer, m.w)); // and falls that way
        const back = m.killer === 'a ricochet';
        combat.died(m.killer === 'a fall' || back ? '' : whoName(m.killer), m.head, back ? 'ricochet' : m.own === 1 ? 'own' : '');
        rumble(1, 1, 450);
        if (hitAngle(m.killer) !== null) combat.hitFrom(hitAngle(m.killer)!);
      }
      else avatars.kill(m.victim, blowBy(m.killer, m.w));
      break;
    case 'cat':
      cats.down(m.i, m.ms / 1000);
      if (m.by) combat.kill(m.by, t('char.cat'), false, weaponName(m.w)); // no name: someone you may not see (server/game.mjs broadcastEvent)
      break;
    case 'vil': {
      // Someone else's shot: the server decided it. Each falls away from the shooter, or wears the gun's paint.
      const from = avatars.position(m.by);
      for (const id of Array.isArray(m.ids) ? m.ids.slice(0, VILLAGER_HIT_MAX) : []) {
        if (m.paint) villagers.splat(id, GUN_PAINT[m.w] ?? GUN_PAINT.pistol, m.ms / 1000);
        else {
          villagers.down(id, m.ms / 1000, from ? { x: from.x, z: from.z, power: PUSH[m.w] } : undefined);
          const at = villagers.where(id);
          if (at) effects.impact(at.setY(at.y + 1.1), new THREE.Vector3(0, 1, 0), 'cat');
          if (m.by) combat.kill(m.by, t('char.villager'), false, weaponName(m.w));
        }
      }
      break;
    }
    case 'clowns':
      clowns.setAll(m.list);
      break;
    case 'rock':
    case 'stomp':
      clowns.event(m);
      break;
    case 'sp':
    case 'spe':
    case 'sgl':
      spiritFight.message(m); // checked there (readSpirit and its own checks)
      break;
    case 'clownhit':
      clowns.down(m.id, m.ms / 1000);
      if (m.by) combat.kill(m.by, whoName(clowns.name(m.id)), false, weaponName(m.w));
      break;
    case 'zdown': { // a zombie beaten (server/zombies.mjs): it falls (away from whoever beat it), or vanishes in paint
      const by = m.by === me?.username ? player : avatars.position(m.by);
      if (m.by === me?.username) coinsOut(m.id);
      zombies.beaten(m.id, by && { x: by.x, z: by.z, w: m.w });
      // In the kill feed: your own, and the big ones (sixteen players beat over a hundred in a wave: a flood otherwise).
      if (m.by && (m.by === me?.username || zombies.isBig(m.id))) combat.zombie(m.by, zombieName(zombies.isBig(m.id)), weaponName(m.w));
      if (m.double && m.by) combat.double(m.by); // one sniper's bullet, two zombies: everyone's feed
      break;
    }
    case 'revive': // helping a teammate up (you: `name`), or being helped up (`by`): it starts or stops
      if (m.name && helping?.name === m.name) {
        if (m.op === 'start') Object.assign(helping, { start: performance.now(), ms: m.ms ?? 3000 });
        else helping = null;
      }
      if (m.by) helpedBy = m.op === 'start' ? m.by : null;
      break;
    case 'zgift': // a reward you took, or what you have now (placed a claymore, back after a dropped connection)
      if (m.kind === 'placed') weapon.planting();
      if (m.kind === 'placed' || m.kind === 'kit') applyKit(m.kit);
      else if (m.kind === 'whole') combat.hurt(m.hp ?? combat.hp); // a special wave beaten: whole again, as the server has it (the banner says so)
      else gift(m.kind, m.w, m.kit, m.hp);
      if (!wasZombies && (m.kind === 'rifle' || m.kind === 'gun') && weapon.owned.has(m.w as WeaponId)) gunAtStart = m.w as WeaponId;
      break;
    case 'zcoins': // your own coins and what you bought at the stall (ui/stall.ts checks them)
      stallChip.set(m);
      break;
    case 'zboom': // a claymore went off (the server hurt the zombies in front of it)
      explode(new THREE.Vector3(m.x, m.y + 0.25, m.z), false, 'grenade');
      rewards.boom(m.id);
      break;
    case 'zbroke': // a row of stakes the zombies wore through
      rewards.burst(m.id);
      break;
    case 'zstone': // a cobblestone leaves a zombie's hand (server/zombies.mjs): it flies the same arc here
      if ([m.n, m.z, m.e, ...m.p, ...m.v].every(finite)) zombies.threw({ n: m.n, by: m.z, x: m.p[0], y: m.p[1], z: m.p[2], vx: m.v[0], vy: m.v[1], vz: m.v[2], end: m.e });
      break;
    case 'zstop': { // it ended on its way: on a player, on another zombie, or shot
      const from = m.p.every(finite) ? zombies.stoneEnds(m.n, m.on, { x: m.p[0], y: m.p[1], z: m.p[2] }) : null;
      if (m.on !== 'player' || !m.who) break;
      if (m.who === me?.username) stoned();
      else if (from) avatars.flinch(m.who, { x: from.x, z: from.z, power: PUSH.shotgun, at: new THREE.Vector3(...m.p) });
      break;
    }
    case 'zfire': // the turrets' shots this tick: [turret, zombie, rounds left] (the server hurts the zombies)
      for (const [tid, zid, rounds] of m.s) turretShot(tid, zid, rounds);
      break;
    case 'afire': // Attack and defend: the defenders' turrets' shots this tick: [turret, player, rounds left]
      for (const [tid, name, rounds] of m.s) assaultTurretShot(tid, name, rounds);
      break;
    case 'asup': { // Attack and defend: what a crate gave you (server/assaultSupply.mjs), its wait
      supplyWaits.set(WAIT_OF[m.kind], performance.now() + m.ms);
      if (m.kind === 'ammo') {
        weapon.refill();
        grenades.refill();
      }
      if (m.kind === 'med' && typeof m.hp === 'number') combat.hurt(m.hp);
      if (m.kit) applyKit(m.kit);
      const k = m.kind;
      hud.announce(t(paintball.on && k in SUPPLY_GOT_PAINT ? SUPPLY_GOT_PAINT[k as keyof typeof SUPPLY_GOT_PAINT] : SUPPLY_GOT[k]), t('asup.again', { n: Math.round(m.ms / 1000) }));
      break;
    }
    case 'revived': // helped up where they lay, with part of their health
      if (m.name === me?.username) {
        helpedBy = null;
        player.down = 0;
        // Up where you went down, as the server has it.
        if (typeof m.x === 'number' && typeof m.z === 'number' && typeof m.y === 'number' && Math.hypot(m.x - player.x, m.z - player.z) > 0.05) {
          player.place(m.x, m.z, m.y, player.yaw, player.pitch);
          player.update(0, NO_INPUT, camera);
        }
        combat.respawned(m.hp);
        weapon.resetLoadout(startGuns()); // as the server has it: what you picked up stayed where you fell
      } else avatars.revive(m.name);
      if (helping?.name === m.name) helping = null;
      break;
    case 'zgone': // fallen zombies taken away, or all of them when the game ends
      zombies.gone(m.ids);
      break;
    case 'furn':
      if (m.op === 'put') furnishing.put(m.f);
      else if (m.op === 'del') furnishing.remove(m.id);
      else {
        furnishing.setAll(m.list);
        const [by, reset] = [m.by, m.reset];
        chat.system(() => t(reset ? 'chat.furnReset' : 'chat.furnCleared', { name: by }));
      }
      break;
    case 'item':
      if (!Number.isInteger(m.i) || m.i < 0 || m.i >= pickups.spots.length) break; // a spot this page knows
      pickups.setReady(m.i, m.ready);
      if (!m.ready && m.by === me?.username) weapon.give(pickups.spots[m.i].w);
      break;
    case 'colors': // the teams game started, changed or ended: everyone in their team's colours
      for (const p of m.list) {
        online.set(p.name, p.color);
        if (p.name !== me?.username) avatars.recolor(p.name, p.color);
      }
      showOnline();
      break;
    case 'respawn':
      clearPaint(m.name); // a fresh figure is clean
      parachutes.stow(m.name === me?.username ? '' : m.name); // a drop cut short: no canopy folding up round the new place
      if (m.name === me?.username) {
        respawnAt(m.spawn, m);
        if (m.drop) beginDrop(undefined, m); // the server chose open ground, by parachute (and where it starts)
      } else avatars.respawn(m.name);
      break;
    case 'round':
      combat.round(m.winner, m.ms);
      chat.system(() => t('combat.wins', { name: m.winner }));
      break;
    case 'newround':
      combat.endRound();
      chat.system(() => serverText(m.code, m.args, m.text));
      break;
    case 'system':
      // A wave: its banner and the bar say it (games.onWave), only who watches gets the line.
      if (watching || !/^zWave(Big|Bigs)?$/.test(String(m.code ?? ''))) chat.system(() => serverText(m.code, m.args, m.text));
      helis.refused(m.code); // a helicopter's seat refused: states go out again at once (src/heliPilot.ts hush)
      if (m.code === 'zRunners') runnersComing(false); // the game's first runners: the banner too
      if (m.code === 'zThrowers') runnersComing(false, 'throwers');
      break;
    case 'spawn':
      if (m.ok) {
        // The start place (or the house's start), by parachute: up over where the server has us land.
        if (m.drop && typeof m.sy === 'number' && typeof m.sx === 'number' && typeof m.sz === 'number') {
          void parachutes.load(); // the rule may have been switched on since the start
          helis.jumpTold(m.sx, m.sy, m.sz, m.yaw ?? player.yaw); // a jump from a helicopter (src/heliPilot.ts)
        }
        else if (m.drop && player.chute === null && finite(m.x) && finite(m.z)) beginDrop({ x: m.x, z: m.z, yaw: m.yaw ?? player.yaw, sx: m.sx, sz: m.sz });
        break;
      }
      // The start place was refused (the admin turned the portals off): back to where the server has us.
      if (!finite(m.x) || !finite(m.z)) break;
      player.place(m.x, m.z, groundY(m.x, m.z), player.yaw, 0);
      player.update(0, NO_INPUT, camera);
      break;
    case 'chute':
      if (m.air) player.cutAway(); // opened in the air, and it may not
      chat.system(() => serverText(m.code, m.args ?? {}, t('srv.chuteNotNow')));
      break;
    case 'travel': {
      const to = destination(m.to); // a portal or a street (src/places.ts)
      if (m.name === me?.username) {
        if (trip && trip.to === to && trip.answer) trip.answer(m.ok);
        else if (m.ok && to) arrive(to, null); // a late answer: the server has you there already
        if (!m.ok && m.text) chat.system(() => serverText(m.code, m.args, m.text ?? ''));
      } else if (m.ok && to) {
        // Someone else went: light where they were and where they come out; their figure jumps there.
        const at = avatars.position(m.name);
        if (at) portals.pulse(at.x, at.y, at.z, to.color, 'there');
        avatars.respawn(m.name);
        const [x, z] = m.car ? to.car : to.out;
        portals.pulse(x, groundY(x, z), z, to.color, 'there');
        if (riding && m.car === car.id) {
          // In their passenger seat: you come along (the car's new place follows in a 'car' message).
          warp.style.setProperty('--warp', to.color);
          warp.classList.add('on');
          setTimeout(() => warp.classList.remove('on'), 200);
          hud.announce(portalName(to), to.sub);
        }
      }
      break;
    }
    case 'unstuck': {
      // The server put this player out of the end house's garden (server/game.mjs unstuck): here too, at the same spot.
      if (!finite(m.x) || !finite(m.z)) break;
      player.place(m.x, m.z, groundY(m.x, m.z), player.yaw, 0);
      player.update(0, NO_INPUT, camera);
      break;
    }
    case 'inside': {
      // The state of a home's inside (doors, broken panes, furniture) now that this session has its right (server/game.mjs homeGranted).
      doors.setAll(m.doors ?? {}, m.doorDir ?? {});
      for (const i of m.broken ?? []) glass.break(i, null, undefined, true);
      for (const f of m.furniture ?? []) furnishing.put(f);
      homeLocks.grant([m.id], m.account ? [m.id] : []); // open here too when the account's code was typed on another device
      break;
    }
    case 'homelock':
      // The server holds this player out of a home (no grant, or it ended): shut it here too, so the page agrees.
      if (homeLocks.isOpen(m.id) && me?.role !== 'admin') {
        homeLocks.lock(m.id);
        chat.system(() => t('home.shut'));
      }
      break;
    case 'announce': // the host's announcement, or the next game's countdown (server/host.mjs)
      hostNotice.announce(typeof m.text === 'string' ? m.text : '', typeof m.ms === 'number' ? m.ms : 0,
        m.code === 'nextGame' ? gameName((m.args as { kind?: unknown } | undefined)?.kind) : undefined, !!m.count);
      objective.countdown(m.code === 'nextGame' && m.ms ? (m.args as { kind?: unknown } | undefined)?.kind : null, m.args);
      break;
    case 'freeze':
      hostNotice.freeze(!!m.on, typeof m.text === 'string' ? m.text : '');
      games.setFrozen(!!m.on);
      break;
    case 'eveningteams': { // the host's teams for the evening: told when yours changes
      const got = m.count && combat.me && m.teams && typeof m.teams === 'object' ? m.teams[combat.me] : null;
      const mine = typeof got === 'string' && Object.hasOwn(EVENING_TEAMS, got) ? (got as keyof typeof EVENING_TEAMS) : null;
      objective.setEvening(m.count, mine);
      if (mine !== eveningTeam) {
        if (mine) chat.system(() => t('host.yourTeam', { team: t(EVENING_TEAMS[mine]) }));
        else if (eveningTeam) chat.system(() => t('host.teamsOff'));
        eveningTeam = mine;
      }
      break;
    }
    case 'duel': // the host's Zombies duel: its live line (server/duel.mjs)
      duelLine.set(m.duel);
      break;
    case 'kicked':
      // Said at the top too: leaving drops the connection before its close could say it, and the
      // message under the join fields is out of sight while playing.
      net.onStatus(() => t('net.removed'));
      setAccount(null, () => t('net.removed'));
      break;
  }
};
/**
 * A tick (shared/wire.mjs, twenty a second): the other players, the cars, the horses and the
 * strongmen, each state with its time on the server's clock; they are drawn a little behind it
 * (net/track.ts). The car you drive is yours: its states from the server are left out.
 */
/** Things gone into a home this page may not see into (the tick's `g`, by list): each taken away, until a state comes. */
function goneOutOfSight(g: NonNullable<Tick['g']>): void {
  const ids = <T,>(list: unknown, ok: (v: unknown) => v is T): T[] => (Array.isArray(list) ? list.filter(ok) : []);
  const num = (v: unknown): v is number => typeof v === 'number';
  const str = (v: unknown): v is string => typeof v === 'string';
  for (const id of ids(g.c, str)) {
    const c = carById(id);
    if (c && !(driving && c === car)) c.away = true;
  }
  horses.outOfSight(ids(g.h, num));
  bikes.outOfSight(ids(g.k, str));
  clowns.outOfSight(ids(g.b, num));
  zombies.outOfSight(ids(g.z, num));
}
function onTick(m: Tick): void {
  const self = me?.username ?? '';
  netClock.tick(m.st, performance.now());
  if (m.o) avatars.outOfSight(m.o.filter((n) => typeof n === 'string')); // gone into a home this page may not see into
  if (m.g) goneOutOfSight(m.g); // the cars, horses, bikes, strongmen and zombies gone in likewise
  avatars.receive((m.p ?? []).map(readPlayer), m.st, self);
  for (const e of m.c ?? []) {
    const s = readCar(e);
    const c = carById(s.id);
    if (c && !(driving && c === car)) c.sample(m.st - s.age, s);
  }
  for (const e of m.e ?? []) {
    const v = readHeli(e);
    helis.fromServer(v, { tick: true, t: m.st - v.age }); // the one you fly keeps its own pose
  }
  horses.receive((m.h ?? []).map(readHorse), m.st, self);
  bikes.receive((m.k ?? []).map(readBike), m.st, self);
  if (m.b) clowns.receive(m.b.map(readBrute), m.st); // every other tick
  if (m.z) zombies.receive(seeBigs(m.z.map(readZombie)), m.st); // the same, during the Zombies game
}
// Alone or together from here on (perhaps joined on the start screen already): after the handlers
// above, so the connection's first status and messages reach them. A Zombies room picked there: straight into it.
if (startIntent.room) net.room = startIntent.room;
onAccount((account) => {
  if (menu.world === 'none' && startIntent.room) net.room = startIntent.room; // the world was here before the start button
  followAccount(account);
});
onSession(showAdminParts); // the admin's session alone too: the admin tab's parts for playing alone
onSession(() => {
  if (!me) homesForAdmin(null); // and every home's inside, alone too (logged in or out since)
});
void menu.started.then(() => homesForAdmin(me));

/**
 * The map is the menu's first tab (ui/bigmap.ts in its page). M, a short press on the controller's
 * touchpad or a tap on the minimap opens the menu there; again, with the map showing, goes back to
 * the game, and from another tab shows the map. Opening it this way doesn't change the tab Esc
 * opens the menu on.
 */
function toggleMap(): void {
  if (menu.onStartScreen || chat.typing) return;
  if (!menu.open) openMenu('map');
  else if (menu.tab === 'map') menu.resume(menu.mode ?? 'kbm');
  else menu.showTab('map', false);
}
/** The map draws only while its tab shows in the open menu; the world isn't drawn then (below). */
function syncMap(): void {
  const shown = menu.open && !menu.onStartScreen && menu.tab === 'map';
  if (shown === bigMap.open) return;
  act(shown ? 'mapOut' : 'mapAway');
  if (shown) bigMap.show(mapYou(), menu.mode ?? 'kbm');
  else bigMap.hide();
}
menu.onPage = syncMap;
/** You on the map: where you are and which way you look (in a car, which way it points). */
function mapYou(): { x: number; z: number; yaw: number } {
  return driving || riding ? { x: car.x, z: car.z, yaw: car.yaw } : { x: player.x, z: player.z, yaw: player.yaw };
}
mapBtn.addEventListener('click', () => toggleMap());
/** The way to the big map's waypoint along the roads, worked out again twice a second as you move. */
let routeTimer = 0;
function updateRoute(): void {
  routeTimer = 0;
  const you = mapYou();
  bigMap.route = bigMap.waypoint ? route([you.x, you.z], [bigMap.waypoint.x, bigMap.waypoint.z]) : null;
}
bigMap.onWaypoint = updateRoute;

/**
 * The pause menu, on the tab it was left on, or on `tab`. It opens before the mouse is let go, so
 * the pointer-lock change that follows finds it open and doesn't open it again on another tab. The
 * first time after the teams game starts, on the team picker (Together): on a phone the menu's tabs
 * show only their icons, and "switch teams in the menu" should lead straight there.
 */
function openMenu(tab?: string): void {
  if (!tab && teamsMenu && (games.view.kind === 'teams' || games.view.kind === 'flag') && games.view.phase === 'playing') {
    tab = 'together';
    teamsMenu = false;
  }
  menu.showPause(tab);
  document.exitPointerLock?.();
  if (me?.role === 'admin') admin.show(me.username);
  leaderboard.refresh();
}
/** Your last state sent: when, what, and whether it had changed (see the end of the frame). */
let sent = { at: -1e9, key: '', moved: true, quick: 0 };
let pickupWait = 0;
menu.setGraphics(mode, quality, gpu);
menu.onGraphics = (next) => {
  mode = next;
  saveMode(mode);
  if (mode === 'auto') {
    testDropped = false; // asked for in play: a test given up at the start is over
    void autoDetect(true);
  } else applyQuality(mode, lastSize(gpu, mode));
  menu.setGraphics(mode, quality, gpu);
};

function levelName(feet: number): string {
  const own = endHouse?.level(player.x, player.z, feet) ?? brickHouse?.level(player.x, player.z, feet) ?? friendsHouse?.level(player.x, player.z, feet) ?? home6House?.level(player.x, player.z, feet) ?? keet?.level(player.x, player.z, feet) ?? fromCafes((c) => c.level(player.x, player.z, feet)) ?? church?.level(player.x, player.z, feet); // a walked-into house: its own floors, at its own height
  if (own) return own;
  let name = house.levels[0].name;
  for (const lv of house.levels) if (feet >= lv.floor - 0.3) name = lv.name;
  return name;
}

// Always-visible hint for the menu key, matching how you play.
const menuHint = document.querySelector('#menu-hint kbd')!;
/**
 * How much the game is played, without cookies or anything per person (server/stats.mjs): one start
 * per visit, then a minute at a time while you play with the page in view, and an end on leaving.
 */
let countedStart = false;
let playClock = 0;
// A random number for this visit only (never stored), so the admin can see who plays alone right now.
const visit = Array.from(crypto.getRandomValues(new Uint8Array(12)), (v) => (v % 36).toString(36)).join('');
function beacon(e: 'start' | 'minute' | 'end'): void {
  // Only what you chose in the game, and on starting alone the name you typed (for the admin's log,
  // as the privacy policy says): nothing read from the device.
  const body = { e, id: visit, mode: weapon.enabled ? (paintball.on ? 'paintball' : 'action') : 'explore', control: menu.mode ?? 'kbm', together: !!me, lang: document.documentElement.lang === 'nl' ? 'nl' : 'en', ...(e === 'start' && !me ? { name: menu.nickname } : {}) };
  void fetch('/api/stats/beacon', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => {});
}
// Leaving the page: off the admin's list of who is playing at once, instead of after a quiet minute.
addEventListener('pagehide', () => {
  if (countedStart) beacon('end');
});
menu.onPlay = (mode) => {
  if (!countedStart) {
    countedStart = true;
    beacon('start');
    // The most important controls for the way you play, once, when you start (ui/controlsCard.ts).
    // On a touch screen after the drop: over the middle it hid how to open the parachute.
    if (mode === 'touch' && player.chute !== null) cardDue = true;
    else if (!menu.keysShown) controlsCard.show(mode, weapon.enabled); // unless the start screen had them already (ui/waitStep.ts)
    tellHost('playing'); // the split screen starts the next seat (src/seat.ts)
  }
  menuHint.textContent = key('menu', mode);
  touch.show(mode === 'touch');
  if (mode === 'touch') fillScreen(); // the first start asked for it in its tap already (src/start.ts)
  // Keyboard + mouse: capture the mouse so moving it turns the view.
  resumedAt = performance.now();
  if (mode === 'kbm') lockMouse();
  else document.exitPointerLock?.();
};
// Another controller (or the button names in Settings): the menu's button in the HUD by its name.
onPadLabels(() => {
  if (menu.mode) menuHint.textContent = key('menu', menu.mode);
});
/** Capture the mouse. After closing the menu with Esc the browser wants a click first (Esc
 * doesn't count as one), so then the "Click to look around" hint shows until you click. */
function lockMouse(): void {
  try {
    (canvas.requestPointerLock?.() as Promise<void> | undefined)?.catch?.(() => {});
  } catch {
    // Older browsers throw instead of returning a promise; the hint covers it.
  }
}
canvas.addEventListener('click', () => {
  if (!menu.open && menu.mode === 'kbm' && document.pointerLockElement !== canvas) lockMouse();
});
const captureHint = $('capture-hint');
// The most important controls when you start playing; the menu's Controls tab shows them again.
const controlsCard = new ControlsCard();
/** The start's card waits for the landing (a touch screen). */
let cardDue = false;
$('cc-reopen').addEventListener('click', () => controlsCard.show(menu.mode ?? 'kbm', weapon.enabled, true));
// After two minutes of play, once in this browser: stars and a comment for Yoshi (ui/feedback.ts).
const feedback = new FeedbackCard();
let askClock = 0; // seconds played with the menu closed and the page in view
let padStick = 0; // the controller's stick on the card: -1, 0 or 1 (a star per push)
feedback.send = (stars, comment) => api.feedback({
  stars, comment, name: me ? '' : menu.nickname, lang: document.documentElement.lang === 'nl' ? 'nl' : 'en',
  mode: weapon.enabled ? (paintball.on ? 'paintball' : 'action') : 'explore',
});
// The menu's Feedback button: the same card, above the menu, whenever a player wants.
$('menu-feedback').addEventListener('click', () => feedback.show());
// Closed with a click or a tap: back to looking around at once (a click may capture the mouse).
feedback.onClose = (click) => {
  if (click && !menu.open && menu.mode === 'kbm') lockMouse();
};
// The three homes with an access code (src/world/homeLocks.ts): Use at a locked door asks for the home's code.
const homeCard = new HomeCodeCard();
homeCard.try = (home, code) => homeLocks.unlock(home.id, code);
homeCard.onClose = (click) => {
  if (click && !menu.open && menu.mode === 'kbm') lockMouse();
};
// Things to do (ui/thingsBoard.ts, loaded the first time it opens): J, or the menu's button. It opened by itself after the
// first spawn before; now a small line says where it is (ui/firstSteps.ts; Yoshi, 24 Dec 2026: "uninterrupted"), as that
// module's other lines do for walking and running. Not in a seat, for a watcher, nor in a headless browser (the dev
// tools' pictures) without ?steps in the page's address.
const stepsAsked = /[?&]steps\b/.test(location.search);
const firstSteps = seat || watching || (!stepsAsked && /HeadlessChrome/.test(navigator.userAgent)) ? null : new FirstSteps(((): Storage | null => {
  try {
    return localStorage;
  } catch {
    return null; // storage blocked
  }
})());
const stepLine = $('step-line');
let stepAt = { x: 0, z: 0 };
/** Every frame of play: whether a line shows, and which. `calm`: a quiet moment on foot (the caller says). */
function showSteps(dt: number, calm: boolean, onGround: boolean, sprinting: boolean): void {
  if (!firstSteps) return;
  const way = Math.hypot(player.x - stepAt.x, player.z - stepAt.z);
  stepAt = { x: player.x, z: player.z };
  const mode = menu.mode ?? 'kbm';
  // With touch controls the stick and its buttons are on the screen: only where the board is.
  if (mode === 'touch') for (const s of ['move', 'sprint'] as const) firstSteps.learned(s);
  const step = firstSteps.step(dt, { calm: calm && onGround, walked: onGround && way < 1 ? way : 0, sprinting });
  drawStep(stepLine, step ? stepText(step, mode) : null);
}
function stepText(step: Step, mode: 'kbm' | 'pad' | 'touch'): { key: string; text: string } {
  if (step === 'move') return { key: key('move', mode), text: t('step.move') };
  if (step === 'sprint') return { key: mode === 'kbm' && !pressOnce.sprint ? t('key.hold', { key: key('sprint', mode) }) : key('sprint', mode), text: t('step.sprint') };
  return mode === 'kbm' ? { key: key('things', mode), text: t('step.todo') } : { key: key('menu', mode), text: t('step.todoMenu') };
}
window.addEventListener('keydown', (e) => {
  if (e.code !== 'KeyJ' || e.repeat || e.ctrlKey || e.metaKey || e.altKey || typing(e)) return;
  if (things?.open) things.close(false);
  else if (!menu.open && menu.mode === 'kbm' && combat.alive && !character?.open && !controlsCard.open && !feedback.open && !homeCard.open && !reporting() && !watching) void openThings(false);
});
let things: ThingsBoard | null = null;

// Your character (Yoshi, 18 Dec 2026): the look chosen on the start screen (ui/lookStep.ts) or in the menu's Character
// panel (ui/character.ts, loaded the first time it opens), kept by myLook.ts on this device and with your account; here it
// goes onto your figure and to the others (the `look` message, which the server checks with shared/look.mjs and passes on).
let character: CharacterPanel | null = null;
/** Your look on your own figure (alone your name is ''). */
function showMyLook(): void {
  const look = myLook();
  const code = look ? lookCode(look) : null;
  avatars.setLook(me?.username ?? '', code);
  if (me?.username) avatars.setLook('', code); // and the figure alone
}
/** And to the others when playing together. */
function sendLook(): void {
  showMyLook();
  const look = myLook();
  if (look && net.connected) net.send({ t: 'look', l: lookCode(look) });
}
onMyLook(sendLook);
showMyLook();
async function openCharacter(): Promise<void> {
  if (!character) {
    const mod = await import('./ui/character').catch(() => null);
    if (!mod) return;
    character ??= new mod.CharacterPanel();
    character.onChange = setMyLook;
    character.onClose = (click) => {
      if (click && !menu.open && menu.mode === 'kbm') lockMouse();
    };
  }
  character.show(myLook() ?? { ...FIRST }, myColour(), menu.mode ?? menu.startingMode, menu.playing === 'explore');
}
$('menu-character').addEventListener('click', () => void openCharacter());
async function openThings(fromMenu: boolean): Promise<void> {
  firstSteps?.learned('todo');
  if (!things) {
    // Offline, or a chunk gone after a deploy: nothing opens, and the menu's button tries again next time.
    const mod = await import('./ui/thingsBoard').catch(() => null);
    if (!mod) return;
    things ??= new mod.ThingsBoard();
    things.onClose = (click) => {
      if (click && !menu.open && menu.mode === 'kbm') lockMouse();
    };
    // "Show the way": the big map's waypoint there, and the minimap's line to it (as the map does it).
    things.onWay = (x, z, title) => {
      bigMap.waypoint = { x, z };
      updateRoute();
      if (menu.open) menu.resume(menu.mode ?? 'kbm');
      hud.announce(title, t('todo.wayDone'));
    };
  }
  things.show(menu.mode ?? 'kbm', fromMenu);
}
$('menu-things').addEventListener('click', () => void openThings(true));
// Report a problem or idea (ui/report.ts, loaded on its first opening; Yoshi, 17 Dec 2026): F1, or the menu's buttons
// (its header, and the Controls page, which a controller reaches). The frame is taken first, in this task, so nothing
// that opens is in it; then the panel, over the game, which plays on as it does behind the menu. Not in a seat of the
// split screen. ui/reportLog.ts keeps the last 10 s of frame times and the last errors for it.
const frameLog = new FrameLog();
watchErrors();
let report: ReportPanel | null = null;
let reportLoading = false; // the panel's code on its way: the mouse let go is no pause
const reporting = (): boolean => reportLoading || !!report?.open;
/** What a report says about the game when it was taken; the server keeps only the fields on its list (server/feedback.mjs). */
function reportState(): Record<string, unknown> {
  let near: Destination | null = null;
  let nearM = Infinity;
  for (const d of DESTINATIONS) {
    const m = Math.hypot(d.x - player.x, d.z - player.z);
    if (m < nearM) [near, nearM] = [d, m];
  }
  const frames = frameLog.stats();
  const small = Math.min(screen.width, screen.height);
  return {
    x: player.x, z: player.z, feet: player.feet, yaw: Math.atan2(Math.sin(player.yaw), Math.cos(player.yaw)), pitch: player.pitch,
    place: near?.id, placeM: near ? Math.round(nearM) : undefined,
    aim: $('prompt').textContent ?? '', // what the prompt under the crosshair says (a door, a car, a horse)
    mode: weapon.enabled ? (paintball.on ? 'paintball' : 'action') : 'explore', game: games.view.kind,
    on: helis.aboard ? 'helicopter' : driving ? 'car' : riding ? 'passenger' : horses.mounted >= 0 || horseCall.behind >= 0 ? 'horse'
      : bikes.mounted ? 'bike' : player.chute !== null ? 'parachute' : player.flying ? 'flying' : 'foot',
    together: net.connected, admin: me?.role === 'admin',
    weather: weather.shownMood, weatherPick: weather.chosen, day: (({ y, m, d }) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`)(dayNow()),
    season: Object.entries(seasonNow()).filter(([, on]) => on).map(([k]) => k),
    quality, device: phone ? (small >= 600 ? 'tablet' : 'phone') : 'desktop',
    screenW: innerWidth, screenH: innerHeight, dpr: devicePixelRatio,
    input: menu.mode ?? 'kbm', lang: lang(),
    frameAvg: frames?.avg, frameMax: frames?.max, errors: [...errorLog],
  };
}
// The game tells of its own faults, with the same state (ui/faultReport.ts): an error, a freeze, a lost context.
watchFaults({ state: reportState, active: () => countedStart && !seat, canvas });
async function openReport(): Promise<void> {
  if (seat || reporting() || chat.typing || feedback.open || homeCard.open || things?.open) return;
  const frame = grabFrame(canvas, () => composer.render(0));
  const state = reportState();
  const control = menu.mode ?? 'kbm';
  reportLoading = true;
  if (document.pointerLockElement) document.exitPointerLock();
  if (!report) {
    // Offline, or a part gone after a deploy: nothing opens, and the next press tries again.
    const mod = await import('./ui/report').catch(() => null);
    if (mod) {
      report ??= new mod.ReportPanel();
      report.onClose = (click) => {
        if (click && !menu.open && menu.mode === 'kbm') lockMouse();
      };
    }
  }
  reportLoading = false;
  report?.show({ frame, state, name: me ? '' : menu.nickname, control });
}
// F1 in the browser is its help page: here it is the report, whenever the game has the keyboard.
window.addEventListener('keydown', (e) => {
  if (e.code !== 'F1') return;
  e.preventDefault();
  if (!e.repeat) void openReport();
}, true);
$('menu-report').addEventListener('click', () => void openReport());
$('ctl-report').addEventListener('click', () => void openReport());
let resumedAt = -1e9; // when play last resumed (the menu closed)
document.addEventListener('pointerlockchange', () => {
  // Esc releases the mouse in the browser: treat that as pausing. When the game let it go itself (M,
  // the menu opening), the menu is open already and stays on its tab. Not just after the menu closed:
  // the Esc that closed it can still take back the capture asked for on closing, and the menu (on
  // the map) came straight back, as if Esc didn't close the map (Yoshi). The click hint shows then.
  if (!document.pointerLockElement && menu.mode === 'kbm' && !menu.open && !chat.typing && !feedback.open && !homeCard.open && !things?.open && !reporting() && performance.now() - resumedAt > 800) openMenu();
});

window.addEventListener('resize', resize);

// Eye adaptation: indoors the view brightens, outdoors it settles back,
// like your eyes (and the camera in GTA) adjusting when you walk through a door.
/** The main house and the bungalow, the middle of their plots: the bare ground round them is their garden (hud.setPlace). */
const GARDENS = [[4.5, 6], [83.5, 189.7]];
const roomNames = new Set<string>(); // the rooms of the insides that are installed (the pack's rooms)
/** Where it is indoors, looked up again once a floor has come in: for indoorsAt, and no grass or fallen leaves there. */
function findIndoors(): void {
  const floors = [...house.prisms, ...insides.prisms(), ...keetFloors, ...(house.surroundings?.prisms ?? [])];
  indoorsAt = makeIndoors(floors, [...roomNames]);
  grassTufts.setIndoors('homes', indoorRings(floors, [...roomNames], (x, z) => house.ground + terrain.height(x, z)));
  // The street lamps' light stays out of the rooms (a covered terrace is open to it), of those over a cellar or up steps too.
  weather.lamps.setIndoors('rooms', indoorRings(floors.filter((p) => p.n !== 'covered terrace'), [...roomNames], (x, z) => house.ground + terrain.height(x, z), 1.6));
}
/** A home's inside has been installed (world/insides.ts): its rooms count as indoors, its starting furniture goes in alone. */
function insideInstalled(pack: InsidePack): void {
  for (const r of (pack.rooms ?? []) as unknown as (string | { name: string })[]) roomNames.add(typeof r === 'string' ? r : r.name);
  findIndoors();
  furnishing.redraw();
  seedLocalFurniture(pack);
}
let exposure = renderer.toneMappingExposure;
let flyHint = 0; // seconds the flying controls still show after taking off
let furthest = 0; // m through the air off the big ramp in the woods, this visit
let edgeHint = 0; // seconds "you can't go further" still shows after pushing against the edge of the game
let calmHint = 0; // seconds "no shooting here" still shows on the school grounds
let calmTried = 0; // and over the line of what is at hand: only after you tried
let resting = false; // the gun rested on something in front of you (steadier), and when that was last looked up (ms)
let restAt = 0;
let wasZombies = false;
/** Who the two maps show: under hardcore rules your own side alone; a watch view shows everyone. */
const onMaps = (name: string): boolean => watching || games.onMap(name);
/** Who may shoot you: their dot is on the minimap only when they are close, however much of the street it shows. */
const mayShootMe = (name: string): boolean => weapon.enabled && !watching && !games.zombies && !(teamOf(name) && teamOf(name) === teamOf(me?.username ?? ''));
/** The gun the server gave you as you came in (a final from wave 6, a room you come late into), before this page saw the game begin: yours when it does. */
let gunAtStart: WeaponId | null = null;
let hadTeam = false;
let homePadX = 0; // the controller's stick on the home card, as padStick is on the feedback card
let homePadY = 0;
let lockKey: 'prompt.locked' | 'prompt.multiplayerOnly' = 'prompt.locked'; // what the hint says: a home is locked, or only in multiplayer (a pane of no home alone)
let gardenCheck = 0; // seconds to the next look at the end house's garden (it is only reached through the house)
player.onChuteLand = () => void (gardenCheck = 0); // a drop or a jump touching down there: put out in the same frame
let lockHint = 0; // seconds "only in multiplayer" still shows after trying a door or a pane alone
/**
 * Zombies together: helping a downed teammate up. You hold Use next to them; the server keeps the
 * time (server/zombies.mjs help) and says when it starts (`start`, then the ring fills), stops or is
 * done. `helpedBy`: who is helping you up while you're down.
 */
const REVIVE_REACH = 1.5; // m
let helping: { name: string; asked: number; start: number; ms: number } | null = null;
let helpedBy: string | null = null;
/** The nearest downed teammate within reach of you, or null. */
function downedNear(): string | null {
  let best: string | null = null;
  let bd = REVIVE_REACH;
  for (const name of games.view.zombies?.down ?? []) {
    const at = avatars.position(name);
    if (!at || Math.abs(at.y - player.feet) > 1.5) continue;
    const d = Math.hypot(at.x - player.x, at.z - player.z);
    if (d <= bd) [best, bd] = [name, d];
  }
  return best;
}
let horseHint = 0; // seconds the riding keys still show after getting on a horse
let wasOnHorse = false;
let carHint = 0; // the same for the car's speed and keys after getting in
let wasInCar = false;
let bikeHint = 0; // the same on a bike
let wasOnBike = false;
let wasCalm = false;
let wasFlying = false;
let inside = false; // in the house's rooms or on its stairs: the minimap names the floor only then

let last = performance.now();
/** Development only (briel.hold): input held on top of the real one each frame, for checks and recordings. */
let devHold: Partial<typeof NO_INPUT> | null = null;
/** While the world loads nothing of it is drawn (see `warm.draw` below): it is kept up to date so often (ms), not every frame, which took a tenth of the loading's time. */
const BEHIND_MS = 250;
/**
 * What moves round you, with every picture, in this order: the traffic, the people, the weather, the sounds, the maps, up to
 * the shadow the picture is drawn with. Each is a step of its own (net/steps.ts everyPicture): one that breaks is told once
 * by its name, the others go on and the picture is drawn. When they were one piece, whatever broke left the last picture
 * standing while you walked on. What a step hands to a later one stands at the top; a step that breaks leaves it as it was.
 */
const roundYou = (() => {
  let dt = 0, now = 0, took = 0, frame = NO_INPUT;
  let mySeat: Parameters<typeof carPeople.update>[2] = null; // you in a car's seat, or on the way in or out
  let cabin = false; // you look out of its cabin
  let onFoot = false;
  let foughtOver = false;
  const run = everyPicture('round you', [
    ["the others' clock", () => netClock.frame(now)], // the time the others are drawn at (net/track.ts)
    // The traffic stops for people and for cars someone drives, never for a parked car (Yoshi: a Tesla on the drive held it up);
    // one of the village's own left in the middle of its lane does hold it up.
    ['the street cars', () => streetRide.step(dt, alone(), player.x, player.z)],
    ['the road', () => {
      roadLife.update(dt, camera.position, [...avatars.obstacles(), { x: player.x, z: player.z, r: 0.35 }, ...villagers.obstacles(), ...helis.standing()], [
        ...cars.filter((c) => (driving && c === car) || !!c.driver),
        ...cars.filter((c) => isStreet(c) && !c.driver && c !== car).map((c) => ({ x: c.x, z: c.z, yaw: c.yaw, spec: c.spec, empty: true })),
      ]);
    }],
    ['car crashes', () => carCrashes.update(dt)], // the cars that slide after a knock
    ['taking a car', () => jacks.update(dt, camera.position)], // a car being taken, and the village's drivers at their wheels (world/carJack.ts)
    ['the cars', () => { for (const c of cars) c.update(dt, driving && c === car, camera.position); }],
    ['taking a car, filmed', () => jacks.shoot(dt, camera)],
    ['getting in and out', () => {
      if (boardIn.t < boardS()) boardIn.t += dt;
      if (leftCar && ((leftCar.t += dt) >= (leftCar.car.rig ? QUAD_BOARD_S : BOARD_S) || driving || riding || !combat.alive || Math.hypot(player.x - leftCar.x, player.z - leftCar.z) > 0.6)) leftCar = null; // walked off: on your feet at once
      mySeat = (driving || riding) && !jacks.mine(car)
        ? { car, passenger: riding, board: { w: boardIn.t / boardS(), from: boardIn.from } }
        : leftCar ? { car: leftCar.car, passenger: leftCar.passenger, board: { w: 1 - leftCar.t / (leftCar.car.rig ? QUAD_BOARD_S : BOARD_S), from: _leftFrom.set(player.x, player.feet, player.z) } } : null;
    }],
    ['the cockpit', () => {
      const astride = (driving || riding) && !!car.rig; // on a quad
      if ((!driving && !riding) || astride) cockpit?.leave();
      else if (cockpit?.on && boardIn.t >= BOARD_S && !jacks.mine(car)) {
        cockpit.mine = carPeople.mine;
        cockpit.place(camera, dt, riding, camWeight.shake); // your eyes in the cabin, as it is drawn now
      }
      cabin = helis.heli ? helis.heli.view === 'cockpit' : astride ? quadPeople.eyes && boardIn.t >= QUAD_BOARD_S : !!cockpit?.inside(car) && boardIn.t >= BOARD_S;
    }],
    ['the sound of your hands', () => prepare()], // what your hands and body sound like, one of them a frame (handlingSound.ts)
    ['the view gliding', () => {
      viewGlide.step(camera, dt, !combat.alive || watching || seat || watch || player.chute !== null || dropView.outside ? '' : driving || riding ? (cabin ? '' : 'car')
        : helis.aboard ? 'heli' : horses.mounted >= 0 || horseCall.behind >= 0 ? 'horse' : bikes.mounted ? 'bike' : 'foot', sway.by > 0, (a, b) => world.clearance(a, b, '*') >= 1); // walls only: no car, bike or machine is in its way
    }],
    ["the quads' riders", () => quadPeople.update(dt, cars, mySeat, myColour(), camera)],
    ["the cars' people", () => carPeople.update(dt, cars, mySeat, myColour(), camera)], // seated as the cars are drawn, or on the way in or out
    ['the helicopters', () => helis.update(dt, camera, !menu.open && combat.alive)], // the helicopters and, flying, their instruments
    ['the helicopter from its seats', () => {
      if (!heliCabin && helis.heli) void heliCabinIn(); // from Low to a higher preset in play
      heliCabin?.update(dt, helis.machines, helis.heli, camera.position);
    }],
    ['the motion blur', () => motionBlur.follow(dt, rideFrame(driving || riding ? car : null, helis.heli), () => ridesNear(camera.position, cars, car, roadLife.traffic))],
    ['the downwash', () => rotorWash.update(dt, helis.machines, camera.position, !phone && quality !== 'low')], // their downwash (world/rotorWash.ts): on Low and phones the dust only
    ["the helicopters' people", () => heliPeople.update(dt, helis.machines, helis.heli ? { heli: helis.heli, seat: helis.seat ?? 0 } : null, myColour(), camera)], // seated as the machines are drawn
    ['damage to vehicles', () => vehicleWear.update(dt, camera.position, driving || riding ? { k: 'car', id: car.id } : helis.heli ? { k: 'heli', id: helis.heli.spec.id } : null)], // smoke, fire, wrecks, your vehicle's health
    ['the speedometer', () => {
      const cycling = driving || riding ? null : bikes.ridden;
      speedometer.update(!menu.open && combat.alive ? (driving || riding ? car.speed : cycling?.speed ?? null) : null, cycling?.most ?? car.spec.maxSpeed);
    }],
    ["the horse's breath", () => horseBreath.update(!menu.open && horses.mounted >= 0 ? { breath: horses.stamina, winded: horses.winded } : null)], // the gallop's breath (ui/horseBreath.ts)
    ['the gallop', () => {
      horseFeel.low = phone || quality === 'low';
      horseFeel.update(dt, horses.ridden?.speed ?? null); // the wind in your ears at a gallop
    }],
    ['your health', () => combat.tick(dt)],
    ['the ears', () => sound.listen(camera)],
    ['the echo', () => roomSound.update(dt, inside, player.ground.name, camera.position)],
    ['the blood', () => {
      const bloody = !!partTwo.blood?.step(dt, games.view.blood, paintball.on, settings.value.showBlood); // never with the paint look, nor for who has it off
      weapon.onFlesh = bloody ? fleshHit : null;
      zombies.bloody(bloody);
    }],
    ['the weather', () => weather.update(dt, camera.position, inside, cabin)], // the rain round the eye (stopping at roofs), the wind, the street lamps
    ['tracks in the snow', () => { if (mood.snowing || mood.snow > 0) snowTracks(groundShade, renderer, feetAtMarket); }], // where wheels and a crowd go, the snow stays off
    ['the plants giving way', () => { // under feet, hooves and wheels (world/tread.ts)
      treaders.update(dt, camera.position);
      if (!treadSheen) return;
      treadSheen.follow(camera.position.x, camera.position.z);
      treadSheen.mesh.visible = tread.on && mood.snow < 0.15; // snow keeps its own prints (world/snowPrints.ts)
    }],
    ['prints in the snow', () => snowPrints.update(dt)], // and where feet and wheels went, they left a print
    ['the church café', () => keetLife.update(dt, camera.position, mood.night, !phone && quality !== 'low')], // the church café's two lights, its terrace (world/keet.ts)
    ['the cafés', () => { for (const c of cafes) c.update(dt, camera.position, mood.night, !phone && quality !== 'low', indoorLight); }], // the three cafés' rooms (world/cafeRooms.ts)
    ['the LAN party', () => lan?.update(dt, camera.position, driving || riding || horses.mounted >= 0 ? null : lanEye.set(player.x, player.feet + (toys?.rest.sitting ? 1.2 : 1.6), player.z), mood.night, !phone && quality !== 'low', hallShut())], // the LAN party in the hall (world/lanParty.ts)
    ['the church', () => church?.update(dt, camera, mood.night, !phone && quality !== 'low', indoorLight)], // the church's (world/churchRooms.ts)
    ['the homes', () => insides.update(camera.position, mood.night, !phone && quality !== 'low', indoorLight, camera.getWorldDirection(villagerLook))], // the homes' rooms with their light (world/homeRooms.ts)
    ["the corners' shade", () => {
      ao.soften(cockpit?.sat || heliCabin?.on ? 0.1 : cafes.some((c) => c.inside) || church?.inside ? 0.45 : insides.inRooms ? 0.12 : 1, dt); // a home's own light has its corners in it: on top of that this drew steps along the ceilings
      ao.spare(insides.lookedInto); // nor any in the lit rooms you look into from outside
    }],
    ['the sun indoors', () => sunShadow.inside(insides.inRooms, player.x, player.z)],
    ['lights at night', () => {
      setWindowNight(mood.night); // lights in about half of the village's rooms at night (world/windows.ts)
      curtainNight.value = mood.night * powerLeft.value; // and behind the curtains of the homes that are locked here (world/curtains.ts)
      setTeamGlow(mood.night); // a team game's marks on the figures catch light at night (net/swat.ts)
    }],
    ['the lit trees', () => uplights.update(mood.night * powerLeft.value, camera.position)], // home 4's trees lit from below at night (world/uplights.ts)
    ['the fine pieces', () => { for (const f of fineParts) f.update(camera.position, mood.night * powerLeft.value, !phone && quality !== 'low', now); }],
    ['the lit church', () => churchLights.update(mood.night * powerLeft.value)], // the church floodlit, with the street lamps (world/churchLights.ts)
    ['the turning zoomed in', () => { player.lookScale = camera.fov / weapon.baseFov; }], // slower turning while zoomed in (not faster for the car's wider view)
    ['the glass', () => glass.update(dt)],
    ['the baubles', () => baubles.update(dt)],
    // The curtains follow the locks and the panes that come later (a door's glass, the end house): looked at every second and a half.
    ['the curtains', () => {
      if (now - curtainsAt > 1500) {
        curtainsAt = now;
        curtains.sync();
      }
    }],
    ['the furniture', () => furnishing.update(dt, camera.position)],
    ['the splashes', () => {
      effects.particles.budget = quality === 'low' ? 0.5 : quality === 'medium' ? 0.75 : 1; // big smoke puffs are many pixels each
      // Splashes: rings round you afloat, spray from the wheels of a car through a ford (world/splashes.ts).
      effects.splashes.swim(player.x, player.z, player.water, dt);
      poolStep(dt, mood.night * powerLeft.value, (wade) => { // the gardens' pools (world/poolWater.ts)
        wade(player, player.x, player.feet, player.z);
        avatars.treading(camera.position, 40, wade);
      });
      for (const c of cars) {
        if (!c.ready || Math.hypot(c.x - camera.position.x, c.z - camera.position.z) >= 80) continue;
        effects.splashes.wheels(c.id, c.x, c.z, c.y, c.yaw, c.spec.length / 2, c.spec.width / 2, dt);
        tyreSpray.wheels(c.id, c.x, c.z, c.y, c.yaw, c.spec.length / 2, c.spec.width / 2, dt); // and spray in the rain (world/tyreSpray.ts)
      }
      for (const k of bikes.riders()) {
        effects.splashes.wheels(`bike-${k.id}`, k.x, k.z, k.y, k.yaw, 0.55, 0.12, dt); // yours and the others' bikes through a ditch
        tyreSpray.wheels(`bike-${k.id}`, k.x, k.z, k.y, k.yaw, 0.85, 0.1, dt, true);
      }
    }],
    ['the effects', () => effects.update(dt)],
    ['the grenades', () => grenades.update(dt)],
    ['the guns lying about', () => pickups.update(dt, alone())],
    ['the market stall', () => marketStall.update(dt)],
    ['the rewards', () => rewards.update(dt, camera.position)],
    ['placing', () => {
      const placing = !menu.open && combat.alive && (games.zombies || games.traps)
        ? holdT > 0 ? 'claymore' : stakeT > 0 ? 'stakes' : useT > 0 ? 'turret' : null
        : null;
      const placeAt = placing ? spotAhead(placing === 'stakes' ? 1.3 : placing === 'turret' ? 1 : .9) : null;
      let placeOK = !!placeAt;
      if (placing && placeAt) {
        if (solo) {
          placementResult = { id: 0, ...solo.loot.preview(placing, SOLO_ME, { x: player.x, y: player.feet, z: player.z }, { ...placeAt, yaw: player.yaw }, performance.now()) };
        } else if (net.connected) {
          const changed = !placementPoint || placementPoint.kind !== placing || Math.hypot(placeAt.x - placementPoint.x, placeAt.z - placementPoint.z) > .08 || Math.abs(player.yaw - placementPoint.yaw) > .08;
          if (changed) placementResult = null;
          if (performance.now() - placementSent > 180) {
            placementPoint = { ...placeAt, kind: placing, yaw: player.yaw };
            placementSent = performance.now();
            net.send({ t: 'placement', id: ++placementRequest, kind: placing, ...placeAt, yaw: player.yaw });
          }
        }
        placeOK = placeOK && !!placementResult?.ok;
      } else {
        placementResult = null;
        placementPoint = null;
      }
      tactics.placement(placing, placeAt, player.yaw, placeOK, placementResult?.why,
        placementResult?.a !== undefined && placementResult?.b !== undefined ? [placementResult.a, placementResult.b] : undefined);
    }],
    ["the teammates' marks", () => {
      const cooperative = games.zombies || games.view.kind === 'teams' || games.view.kind === 'flag';
      const teammates: { name: string; x: number; y: number; z: number; color?: string; down?: boolean; thing?: boolean }[] = cooperative && !games.hideOthers && !games.hardcore ? avatars.marks().filter((p) => games.zombies || games.friend(p.name))
        .map((p) => ({ ...p, y: avatars.position(p.name)?.y ?? player.feet })) : [];
      teammates.unshift(...downedMates().map((p) => ({ ...p, y: p.y - 1.2, down: true }))); // over someone lying
      if (games.zombies && games.view.phase === 'break') {
        for (const [, kind, x, y, z] of games.view.zombies?.items ?? []) {
          if (Math.hypot(x - player.x, z - player.z) < 45) teammates.push({ name: kind === 'claymore' ? mineName() : t(kind === 'nades' && paintball.on ? 'loot.nadesPaint' : kind === 'rifle' && paintball.on ? 'paint.rifle' : kind === 'laser' && paintball.on ? 'paint.laser' : LOOT_LABELS[kind]), x, y: y - 1.2, z, color: '', thing: true });
        }
      }
      // A team game: fewer, nearer names, and a teammate carrying a flag always (ui/tactics.ts).
      const carried = games.flagOn ? [games.view.flag?.flags.blue, games.view.flag?.flags.red].find((f) => f?.at === 'carried' && !!f.by && games.friend(f.by))?.by ?? null : null;
      tactics.update(camera, !menu.open && combat.alive && cooperative, teammates, net.connected, cooperative && !games.zombies ? { carrier: carried } : null);
    }],
    ['the cats', () => cats.update(dt, camera.position, mood.night, !phone && quality !== 'low')], // in their fur near you, on Medium and up
    ["the gardens' life", () => life.update(dt, camera.position)],
    ['the chimneys by the church', () => villageSmoke?.follow(dt, camera.position, !phone && quality !== 'low')],
    ['the chimneys', () => stoves?.follow(dt, camera.position, quality !== 'low')],
    // Alone, the strongmen fight here, going for you when you fight (in multiplayer the server runs them).
    ['the police', () => police.tick(dt)], // alone, the officers (world/police.ts); nothing before a misdeed
    ['the strongmen alone', () => { if (alone()) clowns.stepAlone(dt, combat.alive && weapon.enabled && !driving && !riding && !helis.aboard && !games.peaceful ? { x: player.x, y: player.feet, z: player.z } : null); }],
    ['the clowns', () => clowns.update(camera.position)],
    ['the Brook Spirit', () => {
      const afoot = !driving && !riding && !helis.aboard && horses.mounted < 0 && !bikes.mounted && !player.flying && player.chute === null;
      spiritFight.update(dt, camera, { x: player.x, feet: player.feet, z: player.z, fighter: combat.alive && weapon.enabled && afoot && !games.peaceful, armed: weapon.enabled, flying: player.flying, connected: !alone(), game: games.active || !!solo, control: menu.mode ?? 'kbm', low: phone || quality === 'low' });
    }],
    ['the light of a blast', () => {
      if (rewards.view) blastLight.hold(rewards.view.fireAt, rewards.view.fire(camera.position)); // the turrets' fire
      blastLight.update(dt); // after the creature, whose lamp it borrows
    }],
    // The Zombies game: alone its horde steps here; together the server's ticks move them. Then they're drawn.
    ['the horde alone', () => { if (alone()) soloTick(dt); }],
    ['the zombies', () => zombies.update(dt, camera.position)],
    ['the football ground', () => {
      if (!noFootball) {
        fcGround.update(dt, camera.position);
        weather.lamps.flood(fcGround.pitchAt, fcGround.flood); // those on the pitch stand in the floodlights too
        fcLife.update(dt, camera.position, driving || riding || horses.mounted >= 0 ? null : { x: player.x, z: player.z, feet: player.feet }); // its figures are drawn with the villagers; they make room for you on foot
      }
    }],
    ['the villagers', () => {
      villagers.update(dt, camera.position, camera.getWorldDirection(villagerLook), driving || riding || horses.mounted >= 0 ? null : { x: player.x, z: player.z, feet: player.feet }, [
        ...roadLife.traffic.cars,
        ...cars.filter((c) => (driving && c === car) || !!c.driver).map((c) => ({ x: c.x, z: c.z, yaw: c.yaw, length: c.spec.length, width: c.spec.width })),
      ]);
    }],
    ["the LAN party's end", () => lan?.end()],
    ['the horses', () => horses.update(dt, camera.position, !phone && quality !== 'low' ? renderer : null)], // on Medium and up the finer horses (world/horseFine.ts)
    // Your figure in the saddle while filmed from behind (world/horseCam.ts), where the horse is drawn this frame.
    ['you on a horse', () => {
      horseCam.pose(dt, horses.mySeat(), { yaw: camera.rotation.y, pitch: horses.look.pitch, armed: weapon.enabled && !games.peaceful, aim: false, weapon: weapon.current, eye: camera.position },
        combat.alive && footCam.third ? stoodAt() : null);
    }],
    // Your figure on foot while filmed from behind (world/footCam.ts).
    ['you on foot', () => {
      const landing = dropView.outside && player.chute === null;
      const offHorse = horses.mounted < 0 && horseCam.leaving;
      footCam.waits = combat.alive && (bikes.leaving || offHorse || leftCar !== null || landing);
      if (footCam.waits) footCam.standIn = landing ? ownFigure?.root ?? null : bikes.leaving ? bikes.rider : offHorse ? horseCam.rider : quadPeople.mine ?? carPeople.mine; // another figure of you, until yours takes over
      footCam.pose(dt, camera, driving || riding || helis.aboard || horses.mounted >= 0 || horseCall.behind >= 0 || bikes.mounted || watching ? null : footNow(weapon.aimAmount > 0.5 || (frame.aimHeld && !menu.open)), dropView.outside || leftCar !== null || ((bikes.leaving || offHorse) && combat.alive));
    }],
    // The weight of the camera behind you, and what knocks the view (camWeight.ts). Behind the menu it waits.
    ["the camera's weight", () => {
      if (!menu.open) {
        camWeight.strength = player.motion.strength;
        // The road under what you ride (world/roadFeel.ts).
        camWeight.road = driving || riding ? car.shakes : bikes.shakes;
        const joint = driving || riding ? car.beat : bikes.beat;
        if (joint) camWeight.joint(joint);
        const afoot = !(driving || riding || helis.aboard || horses.mounted >= 0 || horseCall.behind >= 0 || bikes.mounted || watching || seat || watch) && player.chute === null && !dropView.outside;
        filmed(afoot && footCam.behind > 0.5 && !toys?.filmsAll, player.x, player.feet, player.z);
        camWeight.step(dt, afoot ? {
          behind: footCam.behind, vx: player.velocity.x, vz: player.velocity.z, yaw: player.yaw, grounded: !player.flying && !player.water?.swimming && player.feet <= player.ground.y + 0.05,
          hips: footCam.hips, aim: weapon.enabled ? weapon.aimAmount : 0, scoped: weapon.scoped, room: footCam.free,
        } : null, !cockpit?.on, cabin || !!cockpit?.on || (!!bikes.mounted && bikes.eyes));
      }
    }],
    ['the bikes', () => bikes.update(dt, camera.position, bikes.leaving && combat.alive ? stoodAt() : null)],
    ['Christmas', () => christmas.update(dt, seasonNow().christmas, camera, renderer.domElement.height, !phone && quality !== 'low')],
    ['Sinterklaas', () => sinterklaas.update(dt, camera, driving || riding || horses.mounted >= 0 || bikes.mounted ? null : { x: player.x, z: player.z }, !menu.open, { w: window.innerWidth, h: window.innerHeight })],
    ['Sint-Maarten', () => sintMaarten.update(dt, camera, driving || riding || horses.mounted >= 0 || bikes.mounted ? null : { x: player.x, z: player.z }, !menu.open, { w: window.innerWidth, h: window.innerHeight }, villagers)],
    ['Santa', () => santa.update(dt, camera, driving || riding || horses.mounted >= 0 || bikes.mounted ? null : { x: player.x, z: player.z }, !menu.open, { w: window.innerWidth, h: window.innerHeight })],
    ['the notice board', () => townBoard.update(camera.position)],
    // The footballs: walked into on foot (alone here; together the server does it too, and leads).
    ['the hearts', () => {
      onFoot = combat.alive && !driving && !riding && !bikes.mounted && horses.mounted < 0 && !helis.aboard && !player.flying && player.chute === null;
      hearts.update(dt, now, camera.position, weapon.enabled && (!menu.onStartScreen || warm.on), onFoot && !menu.onStartScreen);
    }],
    ['the jumping course', () => {
      jumping.enabled = !games.active && !solo && !watching;
      jumping.update(dt, camera.position, combat.alive ? horses.body(horses.mounted) : null, horses.riders());
    }],
    ['the goals', () => {
      if (frame.speedStep > 0) goals.press(); // the controller's race button: the D-pad's right, free while playing (K and a tap: world/goals.ts)
      goals.update(dt, camera, { x: player.x, z: player.z, feet: player.feet, yaw: player.yaw, by: driving ? (car.spec.quad ? 'quad' : 'car') : bikes.ridden ? (bikes.ridden.kind === 'mtb' ? 'mtb' : 'bike') : onFoot ? 'foot' : null, on: goals.group.visible && !menu.open && !trip && combat.alive && !player.flying && player.chute === null && !toys?.play.busy && !lan?.inside });
    }],
    ['the footballs', () => football.update(dt, camera.position, onFoot ? { x: player.x, z: player.z, feet: player.feet, name: me?.username ?? '' } : null, net.connected)],
    // The others, after the horses and bikes: a rider sits in the saddle where it is drawn this frame.
    ['the others', () => {
      avatars.zoom = Math.tan(THREE.MathUtils.degToRad(camera.getEffectiveFOV()) / 2) / Math.tan(THREE.MathUtils.degToRad(weapon.baseFov) / 2); // a scope: the figures as near as they look
      avatars.nameSight = games.team && (games.teamsOn || games.flagOn) ? foesNames : null;
      if (avatars.nameSight) nameSight.turn(camera.position, now);
      avatars.tick(dt, camera.position, driving || riding || horses.mounted >= 0 || bikes.mounted ? null : player);
    }],
    ['the grenades in hand', () => grenades.inHands()],
    // Watching: the camera on the player followed, and this page's own player with them (the place name, the map, what loads).
    ['watching', () => {
      if (watching && watchView) {
        watchView.beaten = games.zombies ? games.view.zombies?.beaten ?? {} : null;
        const at = watchView.update(dt, camera, avatars, (n) => online.get(n) ?? '#fbf6ea', paintball.on || !!rules.paintball, (a, b) => world.clearance(a, b));
        if (at) player.place(at.x, at.z, at.y, player.yaw, 0);
      }
    }],
    ['horror night', () => partTwo.horror?.update(dt, camera, scene.fog instanceof THREE.FogExp2 ? scene.fog.density : 0, { x: player.x, y: player.feet, z: player.z, up: onFoot && weapon.enabled && !watching }, renderer.domElement.height)],
    ['the sound of the slide', () => slideSound.update(player.slideSpeed)], // the whoosh down the play tower's slide
    ['the sound of the drop', () => dropSound.update(dt, player.chute !== null, player.airSpeed, player.canopy, player.steer)],
    ['your parachute', () => {
      myChute.position.set(player.x, player.feet, player.z);
      const faces = player.chute === null ? footCam.facing ?? player.yaw : player.yaw; // down, your figure turns the way it walks (world/footCam.ts)
      myChute.rotation.y = faces;
      parachutes.far = quality === 'low' ? 15 : 35;
      // Your own figure while filmed from behind: its own animation first (as the others'), then the parachute poses it.
      ownFigure = dropView.own(myColour(), player.chute !== null);
      if (ownFigure && (ownFigure.root.visible || player.chute !== null)) { // unseen too: its harness is cut to it as it is dressed for a drop, without a soldier's own pack
        // Down, it walks the glide out and comes to a stand as your figure on foot does (standing still its feet slid along).
        const v = player.chute === null ? player.velocity : { x: 0, z: 0 }, sin = Math.sin(faces), cos = Math.cos(faces);
        ownFigure.animate(dt, {
          speed: Math.hypot(v.x, v.z), forward: -v.x * sin - v.z * cos, side: v.x * cos - v.z * sin, armed: false, alive: true, crouch: false, flying: false, pitch: 0, weapon: weapon.current,
          yaw: faces, air: player.air, vy: 0, seat: null, far: camera.position.distanceTo(myChute.position), chute: player.chute !== null || parachutes.wears(''),
          ...(player.chute === null && { wish: { x: player.wantX, z: player.wantZ }, rest: footCam.rests, ground: footCam.footing }),
        });
      }
      const keys = menu.open || !combat.alive ? NO_INPUT : frame; // behind the menu it goes on hands off
      parachutes.fly('', myChute, ownFigure, myColour(), player.chute !== null, player.canopy !== null, player.air, dt, camera.position, player.pitch,
        { open: player.canopy, ahead: keys.moveY, side: keys.moveX, dive: keys.downHeld, outside: dropView.outside });
    }],
    ['the parachutes put away', () => parachutes.sweep()],
    ['the countryside', () => countryside?.update(dt, camera)],
    ["the glass's mirror", () => { glassProbe.sparing = player.chute !== null || dropView.outside; }], // fewer reflections drawn while coming down
    ['the portals', () => {
      portals.aside = dropView.outside; // a drop onto a start place: its ring out of the picture
      portals.shut = games.fenced || games.flagOn; // no travelling in a game: no rings
      portals.update(dt, camera, renderer.domElement.height);
    }],
    ['the loose things', () => {
      looseProps.low = phone || quality === 'low';
      if (!looseProps.low) void roadLife.addThings();
      looseProps.update(dt, camera);
    }],
    ["the gardens' things", () => {
      foughtOver = !!games.zombies || games.flagOn; // the swings and trampolines in public places give way
      gardenProps.update(camera, phone || quality === 'low', foughtOver);
    }],
    ['the toys', () => toys?.update(dt, camera.position, quality === 'low', !games.zombies, foughtOver, Math.hypot(player.velocity.x, player.velocity.z))], // after the others' figures: who is on what
    ['the roofs', () => roofs.update(dt, camera.position, quality === 'low', games.flagOn || games.teamsOn, foughtOver || games.teamsOn, player.motion.strength, footCam.outside, mood.night)],
    ['the front gardens', () => frontPlants?.update(camera.position, quality === 'low')],
    ['the school yard', () => schoolYard?.update(camera.position, quality === 'low')],
    ["the minimap's marks", () => {
      mapTimer += dt;
      if (mapTimer > 0.05) {
        mapTimer = 0;
        const blips: Blip[] = [
          ...(weapon.enabled ? pickups.blips() : []).map((b) => ({ ...b, color: '', kind: 'item' as const })),
          ...(weapon.enabled ? rewards.blips() : []).map((b) => ({ ...b, kind: 'coin' as const })), // the Zombies game's rewards
          ...(weapon.enabled ? hearts.marks(player.x, player.z) : []).map((b) => ({ ...b, color: '', kind: 'heart' as const })), // the hearts near you
          ...cats.blips().map((b) => ({ ...b, color: '#e0a050', kind: 'cat' as const })),
          ...clowns.blips().map((b) => ({ ...b, color: b.kind === 'strongman' ? '#d0782e' : '#12a3a0', kind: 'cat' as const })),
          ...horses.blips().map((b) => ({ ...b, color: '#8a5a3a', kind: 'cat' as const })),
          ...(games.hideOthers ? [] : avatars.blips(onMaps).map((b) => ({ ...b, kind: 'player' as const, near: mayShootMe(b.name) }))),
          ...downedMates().map((b) => ({ ...b, color: '', kind: 'down' as const })),
          ...games.coinSpots().map((c) => ({ ...c, color: '#f2c14e', kind: 'coin' as const })), // the hunt's coins left
          ...zombies.blips().map((z) => ({ ...z, color: z.big ? '#5f9a45' : '#9cc478', kind: 'zombie' as const, near: !!partTwo.horror?.on })), // the Zombies game's, small dots; on horror night only what is close
          ...stallOnMap().map((s) => ({ ...s, y: player.feet, color: '', kind: 'stall' as const })),
          ...flagWorld.marks(flagCarrier).map((f) => ({ ...f, y: player.feet, kind: 'flag' as const })), // Steal the flag's, on every floor
          ...flagRacks.marks(flagTeam()).map((r) => ({ ...r, y: player.feet, kind: 'rack' as const })), // your team's bazooka
        ];
        const shapes: Shape[] = [...furnishing.pieces.values()].filter((p) => !p.item.startsWith('rug')).map((p) => ({ ring: footprint(p), y: p.y }));
        for (const c of cars) if (c.ready && !c.taken) shapes.push({ ring: c.footprint(), y: c.y, kind: 'ride' }); // gone: a wreck taken away (world/vehicleWear.ts)
        for (const h of helis.machines) if (!h.taken) shapes.push({ ring: h.footprint(), y: h.s.y, kind: 'ride' });
        shapes.unshift(...roadLife.traffic.outlines(player.x, player.z, 72).map((o) => ({ ...o, kind: 'car' as const })), ...christmas.outlines());
        // The floor by the height above the ground there (the village stands 5 m higher than the plot).
        // A waypoint from the big map is done when you reach it.
        if (bigMap.waypoint && Math.hypot(bigMap.waypoint.x - player.x, bigMap.waypoint.z - player.z) < 6) bigMap.waypoint = bigMap.route = null;
        if (bigMap.waypoint && (routeTimer += 0.05) > 0.5) updateRoute();
        minimap.race = bigMap.race = goals.nav(); // a timed race's way along the roads (world/goals.ts)
        minimap.facing = helis.heli ? helis.heli.s.yaw : driving || riding ? car.yaw : bikes.mounted ? bikes.ridden?.yaw ?? null : horses.mounted >= 0 ? (horses.ridden?.yaw ?? 0) + Math.PI : null; // your arrow: the way your car, bike or horse points
        minimap.set(player.feet - (endHouse?.floorAt(player.x, player.z) ?? brickHouse?.floorAt(player.x, player.z) ?? friendsHouse?.floorAt(player.x, player.z) ?? home6House?.floorAt(player.x, player.z) ?? keet?.floorAt(player.x, player.z) ?? fromCafes((c) => c.floorAt(player.x, player.z)) ?? church?.floorAt(player.x, player.z) ?? terrain.height(player.x, player.z)), weapon.enabled ? blips : blips.filter((b) => b.kind !== 'item'), shapes, [...(rules.portals && !portals.shut ? portalMarks : []), ...helis.padMarks()], bigMap.waypoint, bigMap.route, inside);
      }
    }],
    ['the minimap', () => { if (mapTimer === 0 || !phone) minimap.draw(player.x, player.feet, player.z, minimap.heading(camera)); }], // it turns with every picture
    ['the horizon', () => {
      horizon.position.x = camera.position.x;
      horizon.position.z = camera.position.z;
    }],
    ['the track ahead', () => { if (Car.inPlay) trackAhead?.(camera.position.x, camera.position.z); }],
    ['the tiles', () => tiles.update(dt, camera.position)],
    ["the houses' small parts", () => houseDetail?.update(camera.position, quality !== 'low')],
    ['the undergrowth', () => undergrowth.update(camera.position)],
    ['the nursery', () => nursery.update(camera.position)],
    ['the banks', () => bankPlants.update(camera.position)],
    ['the pasture', () => pasture?.update(camera.position)],
    ["the fields' earth", () => fieldGround?.update(camera.position)],
    ['the grass', () => { if (worldReady) grassTufts.update(renderer, scene, camera.position, performance.now() / 1000); }], // not while the world loads: its first images waited half a second for their shaders
    ['the ground', () => groundDetail(camera.position)],
    ['the home street', () => homeStreet.update(dt, camera.position)],
    ["the ground's shade", () => groundShade.follow(camera.position)],
    ["the sun's shadow", () => { if (!church?.still(camera.position)) placeShadow(); }],
    ["the picture's size", () => { if (!menu.open && !reporting()) adaptQuality(took, now); }], // before drawing (see there); not behind a report either
  ]);
  return (step: number, at: number, since: number, input: typeof NO_INPUT): void => {
    dt = step; // one by one: a list to take them from would be made anew with every picture
    now = at;
    took = since;
    frame = input;
    run();
  };
})();
renderer.setAnimationLoop((now: number) => {
  if (now <= last) return; // a second call for the same moment: no time went by, and a step of 0 s breaks what divides by it
  if (menu.onStartScreen && !warm.on && !testing && !input.padName && now - last < BEHIND_MS) return;
  const took = (now - last) / 1000, dt = Math.min(took, 0.05), began = performance.now();
  seatClock.frame(now - last);
  last = now;
  frameLog.tick(now); // the last 10 s of frame times, for a report (ui/reportLog.ts)
  input.pedals = !!bikes.mounted;
  // While the player still chooses (src/start.ts headStart) the start screen reads the controller itself.
  const polled = menu.world === 'none' ? { ...NO_INPUT } : import.meta.env.DEV && devHold ? { ...input.poll(), ...devHold } : input.poll();
  // The feedback card takes the keys while it shows, and for a moment after (its Esc isn't the menu's).
  const card = feedback.open || homeCard.open || !!things?.open || !!character?.open || reporting() || now - Math.max(feedback.closedAt, homeCard.closedAt, things?.closedAt ?? -1e9, report?.closedAt ?? -1e9, character?.closedAt ?? -1e9) < 250;
  if (character?.open && (menu.mode ?? menu.startingMode) === 'pad') character.pad(polled); // the D-pad between its buttons, ✕ presses, ○ closes
  if (things?.open && menu.mode === 'pad') things.pad(polled); // the D-pad between its buttons, ✕ presses, ○ closes
  if (report?.open && menu.mode === 'pad') report.pad(polled); // the same on the report
  // Frozen by the host: only looking round and the menu (the server keeps everyone where they stood too).
  const frame = card || watching ? { ...NO_INPUT } : hostNotice.frozen || police.cuffed // or in an officer's cuffs (world/police.ts)
    ? { ...NO_INPUT, mouseX: polled.mouseX, mouseY: polled.mouseY, lookX: polled.lookX, lookY: polled.lookY, menuPressed: polled.menuPressed, scoreHeld: polled.scoreHeld, confirmPressed: polled.confirmPressed, navX: polled.navX, navY: polled.navY, tabStep: polled.tabStep, jumpPressed: player.chute !== null && polled.jumpPressed } // a drop: the parachute still opens
    : polled;
  if (feedback.open && menu.mode === 'pad') {
    // A controller: the stick picks the stars, ✕ sends, ○ or Options closes.
    const stick = Math.abs(polled.moveX) > 0.6 ? Math.sign(polled.moveX) : 0;
    if (stick && stick !== padStick) feedback.step(stick);
    padStick = stick;
    if (polled.confirmPressed) void feedback.submit(false);
    else if (polled.deletePressed || polled.menuPressed) feedback.close(false);
  }
  // A controller types the code on the card's keypad: the stick or D-pad moves, ✕ types, ○ deletes (or closes when empty), Options closes.
  if (homeCard.open && menu.mode === 'pad') {
    const sx = Math.abs(polled.moveX) > 0.6 ? Math.sign(polled.moveX) : 0;
    const sy = Math.abs(polled.moveY) > 0.6 ? -Math.sign(polled.moveY) : 0; // stick up: the row above
    const dx = sx !== homePadX ? sx : 0;
    const dy = sy !== homePadY ? sy : 0;
    homePadX = sx;
    homePadY = sy;
    homeCard.padMove(dx + Math.sign(polled.speedStep), dy - Math.sign(polled.weaponCycle)); // D-pad: left and right, up and down
    if (polled.confirmPressed) homeCard.padPress();
    else if (polled.deletePressed) homeCard.padBack();
    else if (polled.menuPressed) homeCard.close(false);
  }
  // The Zombies game begins (alone or together): down to the pistol. The rest is found on the map.
  if (games.zombies && !wasZombies) {
    weapon.resetLoadout(gunAtStart ? [gunAtStart] : [], gunAtStart ?? 'pistol');
    gunAtStart = null;
  }
  // And when it is over: every gun, back (together the server says so too, 'weapons').
  if (!games.zombies && wasZombies) {
    stallChip.set({ c: 0, n: [] });
    weapon.resetLoadout(startGuns());
  }
  wasZombies = games.zombies;
  // A game of two sides begins, or you come into one: the rifle in your hands from the first moment (shared/loadout.mjs).
  if (games.team && !hadTeam) weapon.select(gunInHand(weapon.current, true) as WeaponId, true);
  hadTeam = !!games.team;
  followMusic();
  // The controls card shown at the start: a click or ✕ closes it and does nothing else (no shot,
  // no jump); opening the menu closes it too, unless the menu opened it.
  if (cardDue && player.chute === null && !menu.open) {
    cardDue = false;
    controlsCard.show(menu.mode ?? 'touch', weapon.enabled);
  }
  if (controlsCard.open && !controlsCard.fromMenu) {
    if (frame.clickPressed || (menu.mode === 'pad' && frame.jumpPressed)) {
      controlsCard.close();
      frame.clickPressed = frame.jumpPressed = false;
    } else if (menu.open) controlsCard.close();
  }
  if (frame.mapPressed) toggleMap(); // a short press on the touchpad, as M
  // The edge of the game: round the two houses while a game in the house runs (the map shows it at
  // once). Caught outside it (the game began while you were away), you get out of the car or off the
  // horse, and walking puts you in.
  const fence = games.flagOn ? flagEdge(games.view.flag?.field) : games.fenced && !games.teamsOn ? (games.view.kind === 'zombies' ? edgeOf(games.view.zombies?.place) : edges.party) : edges.map; // the teams game: the open map (its starts may be anywhere)
  if (world.bounds !== fence) {
    world.bounds = fence;
    bigMap.setEdge(fence.ring);
    if (!fence.inside(player.x, player.z)) {
      getOut();
      getOffHorse();
      getOffBike();
    }
  }
  menu.setPadState(input.padName);
  hud.setPad(input.padName, menu.mode === 'pad');
  if (frame.fpsPressed) settings.toggle('fps'); // F, or Create on the controller (Settings: FPS counter)
  if (menu.open) drawStep(stepLine, null);
  captureHint.classList.toggle('show', !menu.open && menu.mode === 'kbm' && document.pointerLockElement !== canvas && !chat.typing && !card);

  // The weapons lying around: only in Action mode (Yoshi), and never from the start view, where their
  // rings look like odd logos.
  pickups.group.visible = (!menu.onStartScreen || warm.on) && weapon.enabled; // in the warm-up's frames too (src/startWarm.ts)
  portals.group.visible = !menu.onStartScreen || warm.on;
  goals.group.visible = (!menu.onStartScreen || warm.on) && !games.active && !watching; // the gates, in the warm-up's frames too
  if (menu.onStartScreen) weapon.hidden = !(warm.on && warmGun); // nor the pistol in your hand: from the start view its barrel is a ring mid-screen
  games.setExploring(!weapon.enabled); // the teams game's and Zombies' hints follow a change of mode
  // The villagers in every mode, Action and Paintball too (Yoshi, 7 Nov 2026), but never during Zombies, its end
  // screen included. In Action a grown-up can be shot, in Paintball painted (Yoshi, 14 Nov 2026; world/villagers.ts).
  // They are built before play begins (getEverythingReady), and out for the warm-up's frames behind the start screen
  // too (src/startWarm.ts), so their shaders are used once before play.
  // A Zombies start (alone, or a room) keeps them off until its game has begun and is over: never loaded for it.
  if (games.view.kind === 'zombies') zombiesBegan = true;
  const zombiesComing = startIntent.zombies !== null && !zombiesBegan;
  const villagersOut = (!menu.onStartScreen || warm.on) && !zombiesComing && games.view.kind !== 'zombies';
  villagers.setActive(villagersOut);
  sinterklaas.setActive(villagersOut && seasonNow().sinterklaas); // the same rule
  sintMaarten.setActive(villagersOut && seasonNow().sintMaarten, seasonNow().sintMaartenEve);
  // Santa in Explore, and in a fight with guns or paintballs too (Yoshi, 20 Dec 2026); never in a game of the Games menu
  // or in Zombies. No shot or paintball finds him or his team (world/santa.ts): they pass through.
  santa.setActive(villagersOut && seasonNow().santa && !games.active);
  christmas.setSolid(games.zombies ? 'off' : weapon.enabled ? 'walk' : 'full'); // the tree, as the server knows the world
  christmas.setMarket(marketNow() && !zombiesComing && !games.active); // the Christmas market, with a weapon in your hands too (Yoshi, 25 Dec 2026); never in a game
  christmas.setTree(!games.flagOn); // no tree in a flag game: the church's flag stands a metre from it (world/christmas.ts)
  marketStall.show(games.zombies ? stallSpot(games.view.zombies?.place) : null, games.view.phase === 'break'); // the stall at the Zombies place (world/stall.ts)
  // The Zombies game: the clowns and strongmen stand aside, nobody flies, and whoever is down waits for the wave.
  clowns.paused = games.standAside || !!solo; // alone too (Yoshi: "Strongmen should stay out of zombie")
  player.canFly = rules.flying && !games.zombies && !games.flagOn;
  if (!player.canFly) player.flying = false;
  combat.waiting = games.view.kind !== 'zombies' ? null : games.zombies && !solo ? () => (helpedBy ? t('z.helping', { name: helpedBy }) : t('z.downWait')) : () => '';
  // A report open (ui/report.ts) holds the game as the menu does: you stay where you were, the world plays on.
  if (menu.open || reporting()) {
    holdT = stakeT = useT = 0; // a key held as it opened is no longer held: let go in the menu, it threw a grenade once you were back
    travelPanel.hide();
    stallChip.hide(); // the menu or the big map came up: the coins' chip goes
    if (menu.onStartScreen) warm.place(startCamera); // or the warm-up's view (src/startWarm.ts)
    else if (menu.open && menu.tab === 'play') placesList.show(driving ? car.x : player.x, driving ? car.z : player.z, menu.mode ?? 'kbm', travelBlock());
    // Controller in a menu: ✕ picks the controller on the start screen. In the pause menu Options
    // or ○ resumes, and ✕ too except on the map, where it sets a waypoint at the cross; L1 and R1
    // change tabs. Esc resumes (not the Esc that just opened it).
    const pause = !menu.onStartScreen;
    const back = pause && now - menu.openedAt > 300 && (frame.menuPressed || (menu.mode === 'pad' && frame.deletePressed));
    if (bigMap.open) {
      // The Map tab: the left stick (or W A S D) moves it, R2 and L2 zoom.
      bigMap.steer(dt, frame, menu.mode === 'pad');
      if (frame.confirmPressed) bigMap.pickCentre();
    }
    // In the pause menu (not the map) the D-pad moves between the page's controls and ✕ presses the one with
    // the focus; ✕ with nothing focused resumes, as before. Left and right change a slider or a list in place.
    const nav = pause && !bigMap.open;
    if (back) {
      padNav.reset();
      menu.resume(menu.mode ?? 'pad');
    } else if (frame.confirmPressed && !bigMap.open && !(nav && padNav.press())) {
      padNav.reset();
      menu.resume(menu.onStartScreen ? 'pad' : (menu.mode ?? 'pad'));
    } else if (pause && frame.tabStep) {
      padNav.reset();
      menu.stepTab(frame.tabStep);
    } else if (nav && (frame.navX || frame.navY)) {
      if (!(frame.navX && padNav.adjust(frame.navX))) padNav.step(frame.navX, frame.navY);
    } else if (frame.squarePressed) {
      menu.cycleGraphics(); // the square button on the controller changes the graphics setting
    } else if (!pause && frame.speedStep) {
      menu.setSpeed(menu.walkSpeed + frame.speedStep * 0.2); // the start screen: left and right, the walking speed
    }
    // A drop goes on behind the menu, hands off (the server holds it to the clock and to coming down).
    if (pause && player.chute !== null) {
      player.update(dt, NO_INPUT, camera);
      filmDrop(dt);
    }
  } else {
    if (frame.menuPressed && !chat.typing) openMenu();
    if (document.visibilityState === 'visible' && (playClock += dt) >= 60) {
      playClock -= 60;
      beacon('minute');
    }
    // The feedback card at a quiet moment after two minutes: not while down, driving, riding along,
    // furnishing, typing in the chat or travelling, nor in the middle of a slide, a swing or a game (a match, Zombies, the
    // free play between an evening's games): it waits until that is over.
    if (!seat && feedback.due && !feedback.open && document.visibilityState === 'visible' && (askClock += dt) >= ASK_AFTER
      && combat.alive && !driving && !riding && !helis.aboard && !chat.typing && !trip && !things?.open && !player.ride && !toys?.busy
      && games.view.kind === 'free' && !games.view.calm) feedback.show();
    // Dead: the view sinks to the floor; you can look around but not move or shoot.
    const dead = !combat.alive;
    player.down += ((dead && !(footCam.third && footCam.outside) ? 1 : 0) - player.down) * (1 - Math.exp(-dt * 5)); // filmed from behind you see yourself lie there (downView.ts)
    if (horseCall.behind < 0) avatars.tagless = null;
    if (helis.aboard && !helis.together && (games.fenced || games.zombies)) helis.leaveNow(true); // alone a game puts you on your feet, the machine back on its pad (together the server does)
    if (helis.aboard) {
      // In the helicopter (src/heliPilot.ts): it flies as you walk, turns as you look and rises as you fly on foot; riding along (together) it takes you.
      const hit = helis.piloting ? helis.fly(dt, frame, frame === polled ? input.heli : null, player.look(dt, frame), camera, avatars.obstacles())
        : (helis.rideFrame(dt, frame, frame === polled ? input.heli : null, player.look(dt, frame), camera), 0);
      if (hit > 2.5) {
        rumble(Math.min(1, hit / 10), 0.6, 140);
        camWeight.quake(Math.min(0.4, hit / 25));
      }
      const h = helis.heli!;
      if (h.touched) camWeight.joint(h.touched); // its skids on the ground
      h.touched = 0;
      player.place(h.s.x, h.s.z, h.s.y, helis.piloting ? h.s.yaw : helis.facing[0], helis.piloting ? player.pitch : helis.facing[1]);
      player.ground = world.groundAt(h.s.x, h.s.z, h.s.y + 0.1, 0.3);
    } else if (driving) {
      // At the wheel: W/S or R2/L2, steer with A/D or the left stick, Space or Cross for the handbrake.
      const [turn, tilt] = player.look(dt, frame);
      const hit = jacks.mine(car) ? 0 : car.drive(dt, { throttle: frame.throttle, brake: frame.brake, steer: frame.steer, handbrake: frame.jumpHeld }, avatars.obstacles());
      if (hit > 2.5) {
        car.bump(hit);
        rumble(Math.min(1, hit / 10), 0.6, 140);
        camWeight.quake(Math.min(0.5, hit / 20));
      }
      const look = net.connected ? car.wear?.toSend(performance.now()) : null; // its dents and mud, for the others (world/carDamage.ts)
      if (look) net.send({ t: 'dent', dm: look });
      const knocked = bikes.struck(car, dt, indoorsAt); // a free bike in its way is knocked aside (world/bike.ts): the car drives on
      if (knocked) { car.nudge(knocked); rumble(0.3, 0.3, 90); camWeight.quake(0.06); }
      carView(frame, frame === polled && input.heli.view, dt, turn, tilt);
      // You are where the car is: for the map, the place name, and what the others see.
      player.place(car.x, car.z, car.y, player.yaw, player.pitch);
      player.ground = world.groundAt(car.x, car.z, car.y + 0.1, 0.3);
    } else if (riding) {
      // Riding along: look around with the mouse or the right stick, the car takes you.
      const [turn, tilt] = player.look(dt, frame);
      carView(frame, frame === polled && input.heli.view, dt, turn, tilt);
      player.place(car.x, car.z, car.y, player.yaw, player.pitch);
      player.ground = world.groundAt(car.x, car.z, car.y + 0.1, 0.3);
      // A safety net: the car well under the ground for a second (the server's copy of it went wrong): out, on the
      // ground beside it (getOut), and the server told.
      if (sunk.step(dt, world.groundAt(car.x, car.z, car.y + 0.3, 0.3).y - car.y)) getOut();
    } else if (horseCall.behind >= 0) {
      // Behind a rider (world/horseCall.ts): look round with the mouse or the right stick, the horse takes you.
      avatars.tagless = horses.body(horseCall.behind)?.state.rider ?? null; // their name a hand's breadth from your eyes: not drawn
      const [turn, tilt] = player.look(dt, frame);
      const b = horseCall.view(camera, turn, tilt);
      if (b) {
        player.place(b.x, b.z, b.y, camera.rotation.y, camera.rotation.x);
        player.ground = world.groundAt(b.x, b.z, b.y + 0.1, 0.3);
      }
    } else if (horses.mounted >= 0) {
      // On horseback: W/S (or R2/L2) faster and slower, Shift to gallop, A/D to steer; look round from the saddle.
      const [turn, tilt] = player.look(dt, frame);
      horses.ride(dt, { throttle: frame.throttle, brake: frame.brake, steer: frame.moveX, gallop: frame.sprint, jump: frame.jumpPressed });
      // V, R3 or the View button: behind the horse or from the saddle (world/horseCam.ts); not the found scope's key here.
      if (horseCam.takeKey() || frame.scopePressed) horseCam.toggle();
      frame.scopePressed = false;
      horses.saddleView(camera, turn, tilt);
      horseCam.touch = menu.mode === 'touch';
      horseCam.reins = !phone && (!weapon.enabled || games.peaceful || (weapon.reloadDone === null && performance.now() - lastShotAt > 1600)); // a shot or a reload has the gun up for a moment
      horseCam.follow(dt, camera, { ...horses.ridden!, gallop: horses.gallopWeight }, horses.look, frame.aimHeld && weapon.enabled, turn !== 0 || tilt !== 0);
      const r = horses.ridden!;
      player.place(r.x, r.z, r.y, camera.rotation.y, camera.rotation.x);
      player.ground = world.groundAt(r.x, r.z, r.y + 0.1, 0.3);
    } else if (bikes.mounted) {
      // On a bike: W/S (or R2/L2, or the stick) pedal and brake, A/D steer, Shift sprints, the jump key rings the bell; the camera close behind.
      const [turn, tilt] = player.look(dt, frame);
      const hit = bikes.ride(dt, { throttle: Math.max(frame.throttle, frame.moveY), brake: Math.max(frame.brake, -frame.moveY), steer: frame.moveX, sprint: frame.sprint }, avatars.obstacles());
      if (hit > 2) {
        rumble(Math.min(1, hit / 8), 0.4, 100);
        camWeight.quake(Math.min(0.3, hit / 25));
      }
      if (bikes.flew > 9) { // down from the big ramp in the woods, on the far side
        hud.announce(`${num(bikes.flew, 1)} m`, t(bikes.flew > furthest && furthest ? 'ramp.best' : 'ramp.flew'));
        furthest = Math.max(furthest, bikes.flew);
      }
      if ((frame === polled && input.heli.view) || frame.squarePressed) bikes.eyes = !bikes.eyes; // V: from the rider's own eyes, or from behind
      if (frame.jumpPressed && !bikes.hop()) {
        bikes.bell();
        net.send({ t: 'bell' });
      }
      bikes.chase(camera, dt, turn, tilt, frame.lookBackHeld);
      const k = bikes.ridden!;
      player.place(k.x, k.z, k.y, player.yaw, player.pitch);
      player.ground = world.groundAt(k.x, k.z, k.y + 0.1, 0.3);
    } else {
      // Dead: only looking around. The seeker in hide and seek: eyes shut, not even that.
      aimAssist.shape(frame, dt, player, camera.position, settings.value.aimAssist && menu.mode === 'pad' && (games.zombies || spiritFight.assisting) && weapon.enabled && !dead, weapon.current === 'sniper');
      const still = games.blindfolded ? NO_INPUT : { ...NO_INPUT, mouseX: frame.mouseX, mouseY: frame.mouseY, lookX: frame.lookX, lookY: frame.lookY };
      player.facing = footCam.facing; // seen from behind: a climb standing still goes the way your figure faces
      player.ownWay = footCam.facing !== null; // from behind, not aiming: the figure runs every way at full pace
      player.filmed = footCam.films;
      lan?.keys(dt, frame, toys?.rest); // at a computer of the LAN party: its little game's keys (world/lanGame.ts)
      if (lan?.seated && !footCam.third) player.pitch = lan.look(player.pitch, camera.fov, dt); // at a computer of the LAN party: no further down than your hands
      player.braking(frame); // the brake held down to the ground is no step back
      player.update(dt, dead || games.blindfolded ? still : frame, camera, took - dt);
      // From behind you or your own eyes (world/footCam.ts). R3 stays the found scope's while you aim with that gun.
      const ownScope = frame.viewPressed && weapon.scopeOwned && frame.aimHeld;
      if (footCam.takeKey() || (frame.viewPressed && !ownScope)) {
        footCam.press(frame.aimHeld && weapon.enabled);
        if (frame.viewPressed) frame.scopePressed = false;
      }
      footCam.third = settings.value.thirdPerson;
      hearBody(dt, !dead && !games.blindfolded && Math.hypot(frame.moveX, frame.moveY) > 0.5);
      footCam.wish = player.asked(frame);
      footCam.film = lan?.film ?? toys?.film ?? null; // the darts' own camera, or your computer's screen at the LAN party
      footCam.follow(dt, camera, toys ? toys.calm(footNow(frame.aimHeld), dt) : footNow(frame.aimHeld));
    }
    dropView.stays = footCam.third && !frame.aimHeld && !frame.fireHeld;
    filmDrop(dt); // in a drop: filmed from behind
    combat.showBoard(frame.scoreHeld && !!me);
    const onBike = bikes.mounted !== null;
    const inCar = driving || riding || onBike || helis.aboard || horseCall.behind >= 0; // on a bike, in the helicopter or behind a rider as in a car: no weapons, no doors
    input.noAim = inCar;
    const onHorse = horses.mounted >= 0; // you may shoot from the saddle
    weapon.hidden = dead || inCar || games.peaceful || player.chute !== null || dropView.outside || watching || horseCam.outside || horseCam.inside || footCam.outside || !!toys?.sitting || roofs.busy; // in a drop, and until the camera is back in your eyes; behind your horse or yourself
    weapon.shotNear = horses.mounted >= 0 ? horseCam.shotNear : footCam.shotNear; // filmed from behind a shot starts where you are (world/horseCam.ts, world/footCam.ts)
    const sight = footCam.sight(camera); // what you reach for: from your eyes, also when filmed from behind

    // The portals: on a pad (or stopped on one in the car) the list of places opens, and takes the
    // number keys, the wheel or D-pad and E. Not on horseback, nor from the passenger seat.
    const mode = menu.mode ?? 'kbm';
    let pad = !rules.portals || trip || dead || riding || onHorse || onBike || helis.aboard || games.fenced || games.flagOn ? null
      : driving ? (Math.abs(car.speed) < CAR_SLOW ? portalNear(car.x, car.z, CAR_REACH) : null)
      : portalNear(player.x, player.z);
    if (pad && !driving && Math.abs(player.feet - portals.groundOf(pad)) > 1.5) pad = null; // flying over it
    if (pad && pad.id === justArrived) pad = null;
    else justArrived = null;
    portals.active = pad?.id ?? null;
    if (pad) {
      travelPanel.show(pad, cameFrom, mode, driving);
      if (travelPanel.handle(frame, mode)) {
        frame.weaponSlot = 0;
        frame.weaponCycle = 0;
        frame.usePressed = false;
      }
    } else travelPanel.hide();

    // Doors and the weapon. In Action mode a click (or R2) shoots and E (or Triangle) opens doors.
    doors.update(dt);
    const action = weapon.enabled && !games.peaceful; // no fighting during a party game (the teams game is one)
    // Party games: a seeker or "it" next to someone tags them with E (or a click).
    const tagWho = inCar || dead ? null : games.target([...online.keys()], (n) => avatars.position(n), player.x, player.feet, player.z);
    // Zombies together: next to a downed teammate, holding Use helps them up (not a door then).
    const downed = games.zombies && !!me && !dead && !inCar && !onHorse ? downedNear() : null;
    if (downed && frame.useHeld) {
      if (helping?.name !== downed || (!helping.start && now - helping.asked > 1000)) {
        helping = { name: downed, asked: now, start: 0, ms: helping?.name === downed ? helping.ms : 3000 };
        net.send({ t: 'revive', name: downed, on: true });
      }
    } else if (helping) {
      net.send({ t: 'revive', name: helping.name, on: false });
      helping = null;
    }
    const target = inCar || onHorse || tagWho || downed ? null : doors.lookedAt(sight) ?? keetDoorway(sight, doors); // an open café door: its doorway (world/keet.ts)
    if (target?.kind) ready(doorParts(target.kind, target.kind === 'inside' && creaks(target.id)));
    // A football within reach (world/football.ts): Use kicks it where you look, harder on the run; a click too where it
    // doesn't shoot (Explore, the school grounds). Before the cars and horses; a door you look at goes first.
    const ball = inCar || onHorse || tagWho || downed || target || dead || player.flying || player.chute !== null ? null : football.near(player.x, player.feet, player.z);
    // The stall at the Zombies place (world/stall.ts): the thing you face on its table, bought with Use in the break. Shut, or
    // with too few coins, Use is left alone (a turret beside it); a ball in reach is kicked first, and its line shows.
    const stallAim = action && !watching && !dead && !inCar && !onHorse && !tagWho && !downed && !target && !ball && games.zombies ? marketStall.aim(player.x, player.feet, player.z, player.yaw) : null;
    games.update(dt, player.x, player.feet, player.z, key('use', mode));
    duelLine.update();
    // Steal the flag: the flags where the server has them, a carried one on its carrier as drawn now; its line and chips.
    games.flagHud?.tickGround(games.flagOn ? games.view.flag ?? null : null, dt);
    flagWorld.update(dt, flagCarrier, camera.position);
    flagRacks.update(dt);
    assaultCamp.update();
    games.flagHud?.update(games.flagOn ? games.view.flag ?? null : null, me?.username ?? '');
    resultsPanel.update(games.left);
    callMatch();
    objective.update(games.flagOn ? games.view.flag ?? null : null, flagTeam(), combat.alive, camera, { x: player.x, y: player.feet, z: player.z }, flagCarrier, me?.username ?? '');
    // The cars: E or Triangle next to one gets you in (unless two are in it already), and out again.
    // A wreck or one gone in a team match (world/vehicleWear.ts) is none: no "get in", and the bike's and horse's prompts free.
    const carAway = (c: Car) => (vehicleWear.out('car', c.id) ? Infinity : c.distanceTo(player.x, player.z));
    if (wantCar && seatClock.now >= wantUntil) wantCar = false; // no answer in time: a no (src/carSeat.ts)
    if (!inCar && !wantCar) car = cars.reduce((a, b) => (carAway(b) < carAway(a) ? b : a));
    // Not during the Zombies game (getIn and mountHorse say why if tried anyway).
    // One of the village's own, parked or driving by (src/streetRide.ts), when it is nearer; not in a match or a room of its own.
    const nearStreet = !inCar && !onHorse && !onBike && !dead && !wantCar && !target && !ball && !games.zombies && !games.flagOn && !helis.aboard && !player.flying && player.chute === null && !watching && !rooms.current
      ? streetRide.near(player.x, player.z, player.feet, CARS.reach, carAway(car)) : null;
    // From here on: what is within reach on your own feet. None of them asks about the others; useKey.ts picks (below).
    const onFeet = !inCar && !onHorse && !dead;
    const nearCar = onFeet && !games.zombies && carAway(car) < CARS.reach && Math.abs(player.feet - car.y) < 1;
    // The horses: E next to one gets you on it, and off again.
    const nearHorse = onFeet && !games.zombies && horseAsk.of(seatClock.now) === null ? horses.nearest(player.x, player.z) : -1;
    // Someone riding by at a walk with nobody behind them (world/horseCall.ts): E gets you on behind them; together only.
    const nearBehind = onFeet && !games.zombies && net.connected && !!me && horseAsk.of(seatClock.now) === null ? horses.behindNear(player.x, player.z, me.username, PILLION.maxSpeed) : -1;
    // The bikes: E next to one gets you on it, and off again.
    const nearBike = onFeet && !games.zombies && bikeAsk.of(seatClock.now) === null ? bikes.nearest(player.x, player.z, player.feet) : null;
    const bikeTaken = !!nearBike?.rider && nearBike.rider !== me?.username;
    // Sinterklaas or Sint-Maarten on the church square in their days (world/sinterklaas.ts): E next to him, and he hands out a treat.
    const nearSint = onFeet ? [sinterklaas, sintMaarten.rider].find((s) => s.near(player.x, player.z, player.feet)) : undefined;
    // In front of the notice board on the square (world/townBoard.ts): E opens the menu's whole leaderboard.
    const nearBoard = onFeet && !games.zombies && townBoard.near(player.x, player.z, player.feet);
    const nearPoster = onFeet && !hallShut() && !!lan?.atPoster(player.x, player.z, player.feet, -Math.sin(player.yaw), -Math.cos(player.yaw)); // the game night's, by the hall's door
    // In the church: a candle on the stand, the rope of the bell (world/churchLife.ts).
    const nearChurch = onFeet && church?.level(player.x, player.z, player.feet) ? churchLife.near(player.x, player.feet, player.z, camera.getWorldDirection(churchWay)) : null;
    // A swing's seat within reach (toys/toys.ts): E sits you down on it, and again gets you off.
    const nearSwing = toys && onFeet ? toys.nearSeat(player.x, player.z, player.feet) : -1;
    // At the line before a dart board (toys/play.ts), or by a bench, a chair or a low wall (toys/rest.ts): E starts a game,
    // or sits you down; not while a team game is on.
    const idle = !toys || !onFeet || games.zombies || games.flagOn || games.teamsOn || player.flying || player.chute !== null || player.water || player.feet > player.ground.y + 0.05 ? null : toys;
    const pace = Math.hypot(player.velocity.x, player.velocity.z);
    const nearRest = idle ? idle.rest.look(player, pace, now / 1000) : null;
    const nearPlay = idle ? idle.play.look(player, pace, idle.rest.glance(player)) : null; // of a game and a seat at hand the one you look at
    const nearTreat = idle ? idle.treats.look(player, pace) : null; // at a counter of the Christmas market, or a table to put it down on (toys/treats.ts)
    if (toys) {
      toys.rest.outside = footCam.third;
      if (!nearRest) toys.rest.near = null;
      if (!nearPlay) toys.play.near = null;
    }
    const carTaken = !!car.driver && car.driver !== me?.username;
    const seatFree = carTaken && !car.passenger;
    // The helicopter (src/heliPilot.ts): E or Triangle beside it gets you in (together the server says which seat), outside a game; out on a floor.
    // On the way to the others (an account, a join pending, the welcome not come yet) nobody boards.
    const nearHeli = onFeet && (helis.together || !(me || joinPending() || net.connected)) ? helis.near(player.x, player.z, player.feet, (m) => !vehicleWear.out('heli', m.spec.id)) : null;
    const heliWhy = games.carrying ? 'prompt.flagHeli' : helis.why((games.fenced && !games.teamsOn) || games.zombies || games.flagNoHeli, rules.heli === false); // the teams game flies, as Steal the flag
    // Attack and defend: Use at a crate or vehicle of your side takes what it gives (the id only; the server checks the
    // rest). Getting in wins: by a car or a helicopter Use takes the seat, a step back it takes the ammo.
    const supply = action && !watching && !dead && !inCar && !onHorse && !onBike && !tagWho && !downed && !target && !ball && net.connected ? supplyAim(nearCar || !!nearStreet || !!nearHeli) : null;
    // The one thing the Use key does now, and the line at the bottom of the screen that says so: of all that is at hand
    // useKey.ts picks one for both. The keys in the lines come from the one table (src/shortcuts.ts).
    const use = key('use', mode), kmh = (v: number) => Math.round(Math.abs(v) * 3.6), toyLine = () => toys!.line(player, nearSwing, mode);
    const carLabel = carName(car.kind ?? car.id, car.spec.name), game = toys?.play.offer;
    const hand = atHand({
      portal: pad && { line: () => '', use: () => {} }, // the list says it all, and took the key above
      tag: tagWho && { click: true, line: () => t('prompt.tag', { use, name: tagWho }), use: () => games.tag(tagWho) },
      help: downed && { line: () => (helping?.start ? t('prompt.reviving', { name: downed }) : t('prompt.revive', { use, name: downed })), use: () => {} }, // held (above)
      heliOut: helis.aboard && { line: () => helis.line(mode, null, null), use: () => void helis.leave(camera.position) },
      // The car's speed and keys for the first few seconds in it only (Yoshi, as on a horse).
      carOut: (driving || riding) && {
        line: () => (carHint <= 0 || jacks.mine(car) ? '' : riding ? t('prompt.riding', { name: car.driver ?? t('prompt.nobody'), speed: kmh(car.speed), use })
          : car.spec.quad ? mode === 'touch' ? t('prompt.mtbTouch', { speed: kmh(car.speed), use }) : t('prompt.quadRiding', { speed: kmh(car.speed), brake: key('brake', mode), hb: key('handbrake', mode), view: key('carView', mode), use })
          : mode === 'touch' ? t('prompt.drivingTouch', { speed: kmh(car.speed), use }) : t('prompt.driving', { speed: kmh(car.speed), brake: key('brake', mode), hb: key('handbrake', mode), view: key('carView', mode), use })),
        use: () => getOut(),
      },
      riderOff: horseCall.behind >= 0 && { line: () => (horseHint > 0 ? t('prompt.horseBehind', { name: horses.body(horseCall.behind)?.state.rider ?? '', use }) : ''), use: () => getOffBehind() },
      // The riding keys for the first few seconds on horseback only (Yoshi, as the flying keys). On touch the buttons carry
      // the action's own name ("Jump", "View"): only the keys whose button says something else.
      horseOff: onHorse && {
        line: () => (horseHint <= 0 || !horses.ridden ? '' // (none in the frame you get off)
          : mode === 'touch' ? t('prompt.horseTouch', { speed: kmh(horses.ridden.speed), gallop: key('sprint', mode), use })
          : t('prompt.horse', { speed: kmh(horses.ridden.speed), gallop: key('sprint', mode), jump: key('jump', mode), view: key('horseView', mode), use })),
        use: () => getOffHorse(),
      },
      bikeOff: onBike && { line: () => (bikeHint <= 0 ? ''
        : mode === 'touch' ? t('prompt.bikeTouch', { speed: kmh(bikes.ridden?.speed ?? 0), sprint: key('bikeSprint', mode), use })
        : bikes.ridden?.kind === 'mtb' ? t('prompt.mtbRiding', { speed: kmh(bikes.ridden.speed), sprint: key('bikeSprint', mode), jump: key('jump', mode), view: key('horseView', mode), use })
        : t('prompt.cycling', { speed: kmh(bikes.ridden?.speed ?? 0), sprint: key('bikeSprint', mode), bell: key('bell', mode), use })), use: () => getOffBike() },
      seat: toys?.sitting && {
        line: () => (lan?.party?.hint ? t(lan.party.hint === 'run' ? 'prompt.lanRun' : 'prompt.lanPlay', { use, move: key('move', mode), fire: key(action ? 'shoot' : 'click', mode) }) : toyLine()),
        use: () => void (lan?.party?.stop() || toys!.stand()),
      },
      door: target && {
        click: !action, // in Explore a click opens doors too
        line: () => target.shut ? t('prompt.hallShut') : t(target.home ? 'home.door' : target.locked ? 'prompt.locked' : target.open ? 'prompt.close' : 'prompt.open', { key: key(action ? 'use' : 'click', mode), door: doorName(target.name) })
          + (homeLocks.accountDoor(target.id) ? `  ·  ${t('home.byAccount')}` : ''), // a home the account opens for good
        use: () => {
          const home = target.home && findHome(target.home); // a locked home (src/world/homeLocks.ts): the door asks for its code
          if (home) homeCard.show(home, menu.mode === 'pad');
          if (target.home || target.shut) return;
          target.toggle();
          if (target.locked) {
            lockHint = 4;
            lockKey = 'prompt.multiplayerOnly';
          }
        },
      },
      ball: ball && {
        click: !action || schoolCalm(player.x, player.z),
        line: () => t('prompt.kick', { key: key(action && !schoolCalm(player.x, player.z) ? 'use' : 'click', mode), run: key('sprint', mode) }),
        use: () => void football.kick(ball, player.yaw, player.pitch, me?.username ?? '', net.connected ? (msg) => net.send(msg) : null),
      },
      treat: nearTreat && { line: () => t(nearTreat.how === 'take' ? (`treat.${nearTreat.item}` as 'treat.1') : `treat.${nearTreat.how}`, { use }), use: () => toys!.treats.use() },
      stall: stallAim && (stallAim === 'shut' ? { line: () => t('srv.zStallShut') } : { line: () => stallChip.line(stallAim, mode), use: () => buyAtStall(stallAim) }), // too few coins: E is left for a turret
      supply: supply && {
        line: () => supplyLine(supply, use),
        use: () => {
          if (performance.now() <= supplyWait) return;
          supplyWait = performance.now() + 400;
          net.send({ t: 'asup', id: supply.id });
        },
      },
      street: nearStreet && {
        line: () => t(nearStreet.move ? 'prompt.hijack' : 'prompt.drive', { use, car: carName(nearStreet.kind, STREET_KINDS[nearStreet.kind.split('-')[0] as keyof typeof STREET_KINDS].name) }),
        use: () => takeStreet(nearStreet),
      },
      car: nearCar && (carTaken && !seatFree ? { line: () => t('prompt.carFull', { a: car.driver ?? '', b: car.passenger ?? '', car: carLabel }) }
        : { line: () => (carTaken ? t('prompt.rideAlong', { use, name: car.driver ?? '' }) : t('prompt.drive', { use, car: carLabel })), use: () => (wantCar ? undefined : getIn()) }),
      horse: nearHorse >= 0 && { line: () => t('prompt.mount', { use }), use: () => mountHorse(nearHorse) },
      bike: nearBike && (bikeTaken ? { line: () => t('prompt.bikeTaken', { name: nearBike.rider ?? '' }) } : { line: () => t(nearBike.kind === 'mtb' ? 'prompt.mtb' : 'prompt.bike', { use }), use: () => getOnBike(nearBike.id) }),
      heli: nearHeli && {
        line: () => helis.line(mode, nearHeli, heliWhy),
        use: heliWhy || helis.full(nearHeli) ? undefined : () => {
          player.flying = false;
          helis.ask(nearHeli);
        },
      },
      rider: nearBehind >= 0 && { line: () => t('prompt.horseAlong', { use, name: horses.body(nearBehind)?.state.rider ?? '' }), use: () => mountHorse(nearBehind) }, // the server seats you behind them
      sint: nearSint && { line: () => t(nearSint.spec.prompt, { use }), use: () => nearSint.treat(player.x, player.z) },
      church: nearChurch && { line: () => t(nearChurch === 'rope' ? 'prompt.rope' : 'prompt.candle', { use }), use: () => churchLife.use(nearChurch, camera.position, churchWay) },
      board: nearBoard && {
        line: () => t('prompt.board', { use }),
        use: () => {
          openMenu('together');
          leaderboard.reveal();
        },
      },
      poster: nearPoster && { line: () => t('prompt.lanPoster', { use }), use: () => lan!.sign() },
      swing: nearSwing >= 0 && { line: () => t('toy.sit', { use }), use: () => toys!.sit(nearSwing, { ...player.velocity, x: player.x, z: player.z, feet: player.feet, yaw: player.yaw }) },
      game: nearPlay && game && { line: () => t(game.line, { use }), use: game.how === 'full' ? undefined : () => toys!.play.start({ x: player.x, z: player.z, feet: player.feet, yaw: footCam.facing ?? player.yaw }) },
      bench: nearRest && { line: () => t('toy.rest', { use }), use: () => toys!.rest.sit(footCam.facing ?? player.yaw) },
      ladder: onFeet && player.towerHint && { line: () => (player.towerHint ? towerPrompt(player.towerHint, mode) : '') }, // the play tower's
      sip: toys?.treats.telling && { line: () => t(`treat.${toys!.treats.telling ?? 'sip'}`, { fire: key(action ? 'shoot' : 'click', mode) }) },
      ways: onFeet && roofs.hand(mode, player),
      mat: onFeet && toys && { line: toyLine }, // a trampoline's keys, and what you just did on it or off the swing
    });
    if (hand?.use && (frame.usePressed || (hand.click && frame.clickPressed))) {
      const pressed = frame.usePressed ? 'usePressed' : 'clickPressed';
      if (hand.use() !== false) frame[pressed] = false;
    }
    if (toys?.play.busy) frame.weaponSlot = frame.weaponCycle = 0; // the number keys play the café's keyboard
    toys?.treats.keys(frame, onFeet && !player.flying && player.chute === null && !player.ledgeHold && !player.ride && !player.water?.swimming && !games.active && !toys.busy, action); // a mug in your hand: the fire key sips, a gun puts it away
    if (action && !dead && !inCar) {
      if (frame.weaponSlot) weapon.selectSlot(frame.weaponSlot);
      if (frame.weaponCycle) weapon.cycle(frame.weaponCycle === 2 ? 0 : frame.weaponCycle);
      // Walk over a weapon to take it (the server decides in multiplayer).
      const item = pickups.near(player.x, player.feet, player.z);
      if (item >= 0 && performance.now() > pickupWait) {
        if (net.connected) {
          net.send({ t: 'pickup', i: item });
          pickupWait = performance.now() + 600;
        } else if (alone()) { // reconnecting: nothing is taken
          pickups.setReady(item, false);
          weapon.give(pickups.spots[item].w);
        }
      }
      // Accuracy: steady when crouching, worse when running or in the air.
      const moving = Math.hypot(frame.moveX, frame.moveY);
      // The gun rested on something: standing still with a ledge, a sill, a low wall or a car's roof in front at
      // chest height and nothing at eye height. Looked up four times a second.
      if (now - restAt > 250) {
        restAt = now;
        const fx = -Math.sin(player.yaw) * 0.8;
        const fz = -Math.cos(player.yaw) * 0.8;
        const chest = player.eyeY - 0.42;
        resting = moving < 0.1 && !player.flying
          && world.blocked({ x: player.x, y: chest, z: player.z }, { x: player.x + fx, y: chest, z: player.z + fz })
          && !world.blocked({ x: player.x, y: player.eyeY, z: player.z }, { x: player.x + fx, y: player.eyeY, z: player.z + fz });
      }
      weapon.rest = resting ? 0.6 : 1;
      weapon.spreadMul = player.crouching ? 0.6 : player.flying || player.feet > player.ground.y + 0.05 ? 2 : frame.sprint && moving ? 1.8 : moving ? (weapon.current === 'rifle' ? 1.1 : weapon.current === 'sniper' ? 1.8 : 1.25) : 1;
    }
    // The school grounds: no shooting or throwing (shared/zones.mjs; the server refuses too), but in a team match. Said
    // on the way in and whenever you try.
    const school = action && schoolCalm(player.x, player.z);
    if (school && !wasCalm) calmHint = 4;
    if (school && (frame.clickPressed || frame.throwPressed)) calmHint = calmTried = 2;
    wasCalm = school;
    const calm = holdsFire();
    weapon.advanceFire(dt, action && frame.fireHeld && !dead && !inCar && !calm);
    if (action && (frame.clickPressed || (weapon.isAuto && frame.fireHeld)) && !dead && !inCar && !calm) fire();
    if (action && frame.reloadPressed && !dead && !inCar) weapon.reload();
    // The reload key held, with stakes in your pocket (Zombies): it plants a row (the tap reloads as ever).
    if (action && !dead && !inCar && !calm && kit.stakes > 0 && games.zombies) {
      if (frame.reloadPressed) stakeT = 1e-4;
      if (stakeT > 0 && frame.reloadHeld) {
        stakeT += dt;
        if (stakeT >= HOLD_S) {
          stakeT = 0;
          plantStakes();
        }
      } else stakeT = 0;
    } else stakeT = 0;
    // The Use key held with a turret in your pocket (Zombies), with nothing else to use (no door, nobody to help up): it sets it up.
    if (action && !dead && !inCar && !calm && kit.turrets > 0 && (games.zombies || games.traps) && !downed && !target && !tagWho) {
      if (frame.usePressed) useT = 1e-4;
      if (useT > 0 && frame.useHeld) {
        useT += dt;
        if (useT >= HOLD_S) {
          useT = 0;
          setUpTurret();
        }
      } else useT = 0;
    } else useT = 0;
    // The grenade key: a tap throws a grenade; with a claymore in your pocket (Zombies), held it places it.
    if (action && !dead && !inCar && !calm) {
      if (kit.claymores > 0 && (games.zombies || games.traps)) {
        if (frame.throwPressed) holdT = 1e-4;
        if (holdT > 0 && frame.throwHeld) {
          holdT += dt;
          if (holdT >= HOLD_S) {
            holdT = 0;
            placeClaymore();
          }
        } else if (holdT > 0) {
          holdT = 0;
          throwGrenade();
        }
      } else if (frame.throwPressed) throwGrenade();
      if (frame.scopePressed) switchScope();
    } else holdT = 0;
    // Walk over a reward to take it (the server decides together).
    if (action && !dead && !inCar && games.zombies) {
      const it = rewards.near(player.x, player.feet, player.z);
      if (it >= 0 && now > rewardWait) {
        rewardWait = now + 400;
        if (net.connected) net.send({ t: 'zitem', id: it });
        else if (solo) {
          const got = solo.loot.take(SOLO_ME, { x: player.x, y: player.feet, z: player.z, w: weapon.current, hp: combat.hp, guns: [...weapon.owned] }, it, performance.now());
          if (got) gift(got.kind, got.w, got.kit, got.kind === 'medkit' ? Math.min(LOOT.health, combat.hp + (got.heal ?? 0)) : undefined);
        }
      }
    }
    // In a car the view widens a little at speed (world/car.ts: fovScale), from the player's own field of view.
    weapon.baseFov = settings.value.fov * (driving || riding ? car.fovScale : horses.mounted >= 0 ? horseCam.fovScale : bikes.mounted ? bikes.fovScale : helis.fovScale); // a horse's at a gallop: world/horseCam.ts
    if (!weapon.enabled && Math.abs(camera.fov - weapon.baseFov) > 0.01) {
      camera.fov = weapon.baseFov;
      camera.updateProjectionMatrix();
    }
    weapon.setSleeve(avatars.suit(me?.username ?? '', myColour())); // your sleeves as your figure's suit
    weapon.update(dt, inCar ? 0 : Math.min(1, Math.hypot(frame.moveX, frame.moveY)), frame.aimHeld && !inCar && !toys?.play.busy, {
      yaw: player.yaw, pitch: player.pitch, side: dead ? 0 : frame.moveX, sprint: frame.sprint && !player.crouching,
      air: player.flying || player.feet > player.ground.y + 0.05, steady: frame.steadyHeld,
      stride: inCar || onHorse || player.flying || player.chute !== null ? null : player.stride, // the bob on the stride's clock
      speed: player.velocity, vy: player.rising, still: settings.value.motion === 'off', // your arms' weight (ownArms.ts)
    });
    footCam.lens(camera); // how wide the darts' own camera sees
    // The view moving with your body on foot (viewMotion.ts; the setting Camera movement): only the drawing, below.
    player.motion.strength = motionStrength(settings.value.motion, menu.mode === 'touch');
    sway.by = Math.min(SWAY_MOST, player.motion.strength); // the car's, the bike's and the helicopter's cameras by the same setting
    player.motion.step(dt, !dead && !inCar && !onHorse && !watching && !seat && !watch && !dropView.outside && !footCam.outside, weapon.enabled ? weapon.aimAmount : 0, weapon.scoped);
    const climb = weapon.takeTurn(dt); // a shot's climb over a few frames, half of it back down after the burst
    player.pitch += climb.pitch;
    player.yaw += climb.yaw;
    player.carry = weapon.carrySpeed; // a heavy gun slows your walk, aiming more
    // The torch: from dusk on, with a gun in your hands and on your feet.
    torch?.update(footCam.sight(camera, 12), (weapon.enabled || (watching && partTwo.horror?.on)) && !dead && !inCar ? Math.max(0, Math.min(1, (mood.night - 0.35) / 0.35)) : 0, dt, weapon.light.flame, weapon.light.flame > 0 ? weapon.muzzlePoint() : undefined, mood.night, weapon.light.warmth);
    touch.setState(action, inCar, player.chute === null ? null : player.canopy === null ? 'fall' : 'canopy', onBike, driving, helis.aboard, onHorse, bikes.ridden?.kind === 'mtb');
    let prompt = hand?.line() ?? '';
    hud.setRing(helping ? (helping.start ? (now - helping.start) / helping.ms : 0) : null);
    if (!pad && !stallAim && !portals.shut && (!inCar || onBike) && portalNear(player.x, player.z) && (onHorse || onBike || (!rules.portals && !prompt))) prompt = t(onHorse ? 'prompt.horsePortal' : onBike ? 'prompt.bikePortal' : 'prompt.portalsOff');
    // High enough up for your parachute, the first times you stand there: over the bare ground, whatever is built there.
    if (!prompt && baseHint > 0 && player.feet - player.ground.y < 0.05 && !inCar && mayBase() && player.feet - world.groundAt(player.x, player.z, -1000, 0).y > DROP.jumpMin) {
      prompt = t('prompt.base', { jump: key('jump', mode) });
      baseHint -= dt;
    }
    if (!prompt && weapon.laserHint > 0 && weapon.current === 'laser') prompt = t(`laser.hint.${mode}`, { shoot: key('shoot', mode), reload: key('reload', mode) }); // its keys, a few seconds
    // When it says nothing else: a timed route's race on offer (world/goals.ts); not over your first steps, whose start is in a gate.
    hud.setPrompt(jacks.mine(car) ? '' : goals.settled && !lan?.inside ? goals.prompt(prompt, mode) : prompt);
    // The first steps' line (ui/firstSteps.ts), at a quiet moment: never over a game (Zombies alone too), a host's
    // announcement, countdown or freeze, while wanted, in a drop, or with a card or another prompt showing.
    const freeFeet = !dead && !inCar && !onHorse && !onBike && !helis.aboard && !player.flying && player.chute === null;
    showSteps(dt, !prompt && !pad && !card && !controlsCard.open && !games.active && !solo && !hostNotice.frozen && !hostNotice.showing && police.mark.level === 0
      && !chat.typing && !trip && (mode !== 'kbm' || document.pointerLockElement === canvas || stepsAsked), freeFeet, frame.sprint);
    goals.settled ||= !firstSteps || firstSteps.settled || inCar || onBike;
    // The whistle for a horse (world/horseCall.ts): H, the D-pad's left, or Use held with nothing to use; on foot.
    const onFootFree = !dead && !inCar && !onHorse && !watching && !player.flying && player.chute === null;
    const heldWhistle = horseCall.holdUse(dt, frame.useHeld, onFootFree && !prompt && !pad);
    if (onFootFree && (frame.whistlePressed || heldWhistle)) whistle(!frame.whistlePressed); // a held Use stays silent when refused
    const armed = action && !dead && !inCar && !toys?.play.busy;
    hud.setWeapon(armed, dead || inCar || toys?.play.busy ? '' : weapon.status);
    hud.setSlots(armed ? weapon.slots : null);
    const pocket = games.zombies || games.traps || kit.armor ? [
      kit.nades ? t('loot.nadesCount', { n: kit.nades }) : '',
      kit.claymores ? t('loot.mines', { name: mineName(), n: kit.claymores, key: key('grenade', mode) }) : '',
      kit.stakes ? t('loot.stakesCount', { n: kit.stakes, key: key('reload', mode) }) : '',
      kit.turrets ? t('loot.turretCount', { key: key('use', mode) }) : '',
      weapon.scopeOwned ? t(weapon.scopeFitted ? 'loot.scopeIsOn' : 'loot.scopeIsOff', { key: key('scope', mode) }) : '',
    ].filter(Boolean).join('   ·   ') : '';
    hud.setGrenades(armed ? grenades.count : null, GRENADE.carry, grenades.nextIn, key('grenade', mode), pocket);
    stallChip.update({ on: armed && games.zombies, brk: games.view.phase === 'break' });
    hud.setScope(weapon.scoped, inCar || dropView.outside || !!toys?.play.busy || !!toys?.treats.busy, weapon.scoped ? weapon.scopeView : undefined);
    touch.setScoped(weapon.scoped);
    if (armed) hud.setSpread(weapon.spread, weapon.current === 'bazooka' || footCam.outside ? 0 : weapon.aimAmount); // the bazooka aims with the crosshair, as everything does from behind
    // The flying controls for the first few seconds after taking off only (Yoshi: annoying when it stays).
    if (player.flying && !wasFlying) flyHint = 4;
    const onHorseNow = horses.mounted >= 0 || horseCall.behind >= 0;
    if (onHorseNow && !wasOnHorse) horseHint = 5;
    wasOnHorse = onHorseNow;
    horseHint = onHorseNow ? horseHint - dt : 0;
    if (onBike && !wasOnBike) bikeHint = 5;
    wasOnBike = onBike;
    bikeHint = onBike ? bikeHint - dt : 0;
    const inCarNow = driving || riding;
    if (inCarNow && !wasInCar) carHint = 5;
    wasInCar = inCarNow;
    carHint = inCarNow ? carHint - dt : 0;
    wasFlying = player.flying;
    flyHint = player.flying ? flyHint - dt : 0;
    if (flyHint > 0) hud.setPrompt(t('prompt.fly', { up: key('jump', mode), down: key('down', mode) }));
    // Against the edge of the game or its ceiling: a short line saying so (and why, during a game in the house).
    if (driving ? car.atEdge : onHorse ? horses.atEdge : onBike ? bikes.atEdge : !riding && player.atEdge) edgeHint = 2.5;
    edgeHint -= dt;
    // Zombies away from home: the edge is round its place, not the house.
    const away = games.view.kind === 'zombies' && arenaOf(games.view.zombies?.place).id !== 'house';
    if (edgeHint > 0) hud.setPrompt(t(games.fenced && !games.teamsOn ? (away ? 'prompt.edgeHere' : 'prompt.edgeGame') : 'prompt.edge'));
    calmHint = wasCalm ? calmHint - dt : 0;
    calmTried -= dt;
    if (player.chute !== null) hud.setPrompt(dropPrompt(mode));
    else if (calmHint > 0 && (calmTried > 0 || !prompt)) hud.setPrompt(t(noShoot(player.x, player.z)?.id === 'hall' ? 'prompt.noShootHall' : 'prompt.noShoot'));
    lockHint -= dt;
    if (lockHint > 0 || (target?.locked && !target.home)) hud.setPrompt(t(target?.locked && !target.home ? 'prompt.multiplayerOnly' : lockKey), true);
    // Somebody dropped into the end house's fenced garden without the code has no way out: put outside, in front of it.
    gardenCheck -= dt;
    if (gardenCheck <= 0) {
      gardenCheck = net.connected ? 2 : 0.5; // together it asks the server, which answers at most once a second
      if (!homeLocks.isOpen('molenhoek_end') && inEndGarden(player.x, player.z, player.feet)) putOutside();
    }

    // Tell the others where you are: 20 times a second while anything changes, and once more when
    // it stops (so they see you stand where you stopped), then about three times a second. Each
    // carries this page's time for it (`ct`), so the others draw it at an even pace (shared/wire.mjs).
    if (net.connected && !trip?.answer && !watching && !helis.hush) { // a watch view has no player of its own (src/watch.ts); none while a helicopter's seat is asked for
      const r = horses.ridden;
      const k = bikes.ridden;
      const cm = (v: number) => Math.round(v * 100) / 100;
      const mrad = (v: number) => Math.round(v * 1000) / 1000;
      const where = helis.stateFields() ?? horseCall.state(player.yaw, player.pitch) ?? (driving || riding // in a helicopter: its pose at the stick, its place riding along (src/heliPilot.ts)
        ? { x: cm(car.x), y: cm(car.y), z: cm(car.z), yaw: mrad(car.yaw), pitch: 0, flying: false, c: false, d: true, s: cm(car.steer) }
        : r
          ? { x: cm(r.x), y: cm(r.y + r.jump + 1.64), z: cm(r.z), yaw: mrad(player.yaw), pitch: mrad(player.pitch), flying: false, c: true, hy: mrad(r.yaw), hs: cm(r.speed), hj: cm(r.jump) } // seated in the saddle
          : k
            ? { x: cm(k.x), y: cm(k.y), z: cm(k.z), yaw: mrad(k.yaw), pitch: mrad(player.pitch), flying: false, c: false } // on the bike: its place and its way
          : { x: cm(player.x), y: cm(player.feet), z: cm(player.z), yaw: mrad(player.yaw), pitch: mrad(player.pitch), ...((toys?.faces ?? roofs.faces ?? footCam.facing) !== null ? { fy: mrad((toys?.faces ?? roofs.faces ?? footCam.facing)!) } : {}), flying: player.flying, c: player.crouching, ...(player.chute !== null ? { pc: 1, ...(player.canopy !== null ? { po: 1 } : {}) } : {}) });
      const state = { t: 'state', ...where, armed: weapon.enabled, w: weapon.current, ...(weapon.enabled && weapon.aimAmount > 0.6 ? { a: 1 } : {}), ...(weapon.enabled && weapon.reloadDone !== null ? { rl: 1 } : {}) }; // `a`: the gun at your eye, `rl` reloading: for how the others see you
      const key = JSON.stringify(state);
      const changed = key !== sent.key;
      const every = changed || sent.moved || now < sent.quick ? 50 : 300; // `quick`: just down from a height, so the server knows at once
      if (cordPulled || now - sent.at >= every - 4) {
        sent = { ...sent, at: Math.max(sent.at + every, now - 25), key, moved: changed }; // 20 a second on average at any frame rate
        net.send({ ...state, ct: Math.round(now) });
        if (cordPulled) net.send({ t: 'chute', air: true });
        cordPulled = false;
      }
    }

    // Bare ground is called 'Garden' everywhere: only so round the two houses whose garden it is; elsewhere the street it
    // lies on, and with none near the fields. High over it (a drop, flying) it has no name.
    const bare = player.ground.name === 'Garden' && !GARDENS.some(([x, z]) => Math.hypot(player.x - x, player.z - z) < 32);
    const aloft = player.chute !== null || player.feet - player.ground.y > 6;
    // A stage, a table or a bed has no name of its own: up there you are in the room whose floor lies under it.
    const under = player.ground.name || player.ground.drawn ? null : world.groundAt(player.x, player.z, player.ground.y - 0.02, 0);
    const surface = bare ? streetAt(player.x, player.z) ?? 'Fields' : under && player.ground.y - under.y < 1.3 && indoorName(under.name, roomNames) ? under.name : player.ground.name;
    // Not in a drop: the floor you jumped from keeps its name until you land (it lit the parachute as a room).
    const indoors = player.chute === null && indoorName(surface, roomNames); // shared/parking.mjs: rooms, floors, stairs; never roofs, terraces, the outside stair
    inside = indoors;
    // Outside, on the village's ground: the street you are in (its real name), not just "street".
    const at = driving || riding ? car : player;
    const street = !indoors && (driving || riding || !surface || surface === 'street') ? streetAt(at.x, at.z) : undefined;
    // The hamlet under the floor's name: the nearest portal's (Briel by the house and the bungalow, Smetlede in the village).
    const area = PORTALS.reduce((a, b) => (Math.hypot(b.x - at.x, b.z - at.z) < Math.hypot(a.x - at.x, a.z - at.z) ? b : a)).sub;
    const homeHere = indoors ? homeAt(player.x, player.z, player.feet + 0.1) : null; // a room's English name is its home's
    hud.setPlace(indoors ? placeName(levelName(player.feet), homeHere) : t('place.outside'), aloft && !indoors ? undefined : street ?? (surface && surface !== 'street' ? placeName(surface, homeHere) : undefined), area);
    // Real-time lighting brightens rooms itself, so the eyes need to adapt only a little.
    const wanted = (indoors ? 1.05 * insides.eyes(1.05 * weather.exposure) : 0.9 * (eyes?.factor ?? 1)) * weather.exposure; // white walls since 30 Oct: less brightening; the weather's eyes (world/weather.ts); outside by what you look at (src/eyes.ts)
    gradeShade.value = 1 - weather.night; // the dark tones as a camera has them, by day (src/grade.ts)
    if (eyes) (eyes.ground = weather.groundLight), (eyes.usual = weather.usualView), (eyes.night = weather.night);
    exposure += (wanted - exposure) * (1 - Math.exp(-dt * 1.5));
    renderer.toneMappingExposure = exposure;
    toneExposed(exposure);
    indoorLight.update(dt, indoors, 1);
    gunIndoors(dt, indoors); // the guns mirror a room indoors, not the sky (world/gunSurface.ts)
  }
  roundYou(dt, now, took, frame);
  if (bigMap.open) {
    const marks: Mark[] = [
      ...cars.filter((c) => c.ready && !c.taken).map((c) => ({ x: c.x, z: c.z, yaw: c.yaw, color: c.spec.paint, kind: 'car' as const })),
      ...horses.blips().map((h) => ({ ...h, color: '#8a5a3a', kind: 'horse' as const })),
      ...(games.hideOthers ? [] : avatars.marks(onMaps).map((a) => ({ ...a, kind: 'player' as const }))),
      ...downedMates().map((a) => ({ ...a, color: '#d43d34', kind: 'down' as const })),
      ...games.coinSpots().map((c) => ({ x: c.x, z: c.z, color: '#f2c14e', kind: 'coin' as const })),
      ...goals.marks(),
      ...stallOnMap().map((s) => ({ ...s, color: '#d0382e', name: t('stall.map'), kind: 'stall' as const })),
      ...flagWorld.marks(flagCarrier).map((f) => ({ x: f.x, z: f.z, color: f.color, carried: f.carried, name: f.name, kind: 'flag' as const })), // Steal the flag's, the carrier named
      ...flagRacks.marks(flagTeam()).map((r) => ({ x: r.x, z: r.z, color: r.color, away: r.away, name: t(paintball.on ? 'fbz.mapPaint' : 'fbz.map'), kind: 'rack' as const })), // your team's bazooka
    ];
    bigMap.tick(mapYou(), marks);
  } else if (!menu.onStartScreen) player.motion.draw(camera, weapon.root, () => (chipClock ? chipClock.time(() => composer.render(dt)) : composer.render(dt))); // the menu's Map tab covers most of the screen: the world isn't drawn behind it
  // Nor behind the start screen: its slideshow covers the canvas, and drawing there compiled the shaders one by one
  // on the page's thread while the world loaded (5.8 s of it). They compile in the background instead (compileWorld).
  // Only the warm-up's frames are drawn there, once everything is in and compiled (src/startWarm.ts).
  else warm.draw(() => composer.render(dt), renderer.getContext());
  hud.tick(dt, renderer.info.render.calls, drawnScale(), t(`gfx.${quality}`), net.connected ? net.rtt : null);
  pageWork = performance.now() - began;
});

// The scene in place behind the start screen while the rest loads.
player.update(0, input.poll(), camera);

/**
 * The band to the village and the village of Smetlede (web/src/data/village.json, 1.3 MB, about
 * a fifth of that sent compressed): fetched once play has begun, so starting is no slower, and
 * built a tile at a time between frames. Then its blocks for walking and driving, its ponds (the
 * ground pieces they cut are made again), its trees for the cars, and its own ground shading once
 * the sun is known.
 */
let village: 'waiting' | 'loading' | 'ready' = 'waiting';
/** Its build, once (buildOnce.ts): the player is told of a failure, and whether trying again is any use. */
const villageBuilt = buildOnce(buildVillage, (e, again) => {
  village = 'waiting';
  chat.system(() => t(again ? 'err.villageLoad' : 'err.villageReload'));
  tellFault('the village failed', e);
});
/** What comes in with the village once it is built (the road's life, the town board, the shot index, the map's village). */
let villageAfter: Promise<unknown> = Promise.resolve();
/** The end house of the new terrace at Molenhoek, to walk into (world/walkIn.ts), once its street model is in. */
let endHouse: WalkIn | null = null;
/** The brick house on Kapellenhoek, to walk into the same way, once its model is in. */
let brickHouse: WalkIn | null = null;
/** The friends' house west of Briel (world/walkIn.ts): a home behind a code, as the brick house. */
let friendsHouse: WalkIn | null = null;
let home6House: WalkIn | null = null; // home 6 on Molenhoek (tools/molenhoek_home.py)
/** The café at the church, to walk into for everyone, no code (world/keet.ts), once the town's model is in. */
let keet: WalkIn | null = null;
/** The café's floors once its rooms are in: indoors there (makeIndoors). */
let keetFloors: Prism[] = [];
/** The rooms of the cafés: the one at the church, the Sparrenhof and the one on the corner by the church, once their outsides are in: public (world/cafeRooms.ts). */
const cafes: CafeRooms[] = [];
/** The first of them that has an answer. */
function fromCafes<T>(ask: (c: CafeRooms) => T | null): T | null {
  for (const c of cafes) {
    const got = ask(c);
    if (got !== null) return got;
  }
  return null;
}
/** The LAN party in the hall beside the school (world/lanParty.ts), once the hall is there. */
let lan: LanNear | null = null;
const lanEye = new THREE.Vector3();
/** The church's inside, once its outside is in: public as well (world/churchRooms.ts). */
let church: ChurchRooms | null = null;
/**
 * The public rooms beside where you start: at the church square the two cafés and the church, elsewhere the Sparrenhof.
 * On a computer they come in while the start loads, with their full look (Yoshi, 25 Dec 2026, of the café by the church
 * still in its bare version: "this one doesn't seem so nice?"); asked for as play began, the last was there 25 s later.
 * A phone, and a start farther off, gets them in play as you come near.
 */
function roomsByTheStart(keetIn: Promise<void>): Promise<unknown> {
  if (phone) return Promise.resolve();
  const at = startPlace();
  const [x, z] = at ? at.out : [HOME_DROP.x, HOME_DROP.z];
  const fine = quality !== 'low';
  return Promise.all([keetIn.then(() => (fine ? keetLife.early(x, z) : undefined)), ...cafes.map((c) => c.early(x, z, fine)), church?.early(x, z, fine)]);
}
/** A café's rooms are in: indoors from now on, and its own floor on the minimap while in it. */
function publicRoomsIn(names: string[], floors: Prism[], whole: { prisms: Prism[]; floor: number; contains: (x: number, z: number) => boolean }): void {
  minimap.addBuilding(whole.prisms, [whole.floor], whole.contains);
  for (const n of names) roomNames.add(n);
  keetFloors = [...keetFloors, ...floors];
  findIndoors();
}
/** The church's rooms are in: its walls and its shut doors hide what stands behind them, seen from inside as from the street. */
function churchOpened({ church: c, indoors }: ChurchRooms): void {
  publicRoomsIn(indoors.names, indoors.floors, { prisms: c.prisms, floor: c.floor, contains: c.contains });
  hidden!.walls(c.sight);
  for (const d of c.doors) for (const { a, b } of d.panels) hidden!.leaf(a[0], a[1], b[0], b[1], d.y1, () => doors.ajar(d.id));
}
/** Resolved once play has begun (loaded). */
let playBegun = () => {};
const playing = new Promise<void>((r) => (playBegun = r));
void playing.then(() => setTimeout(() => (Car.inPlay = true), 1000)); // the camera is with you by then
// Zombies picked on the start screen (src/ui/startFlow.ts): alone, the game at its place at once, on the ground (as
// the Play tab's button starts it; never from the air, should a drop have begun); a room just opened, how to start
// it once the friends are in.
void playing.then(() => {
  if (startIntent.zombies === 'open') chat.system(() => t('zs.roomHint'));
  if (startIntent.zombies !== 'solo') return;
  const place = startIntent.place ?? 'house';
  const landed = setInterval(() => {
    if (player.chute !== null) return;
    clearInterval(landed);
    if (!me) startSolo(place).catch(soloFailed);
  }, 250);
});
void playing.then(() => {
  playBegins(); // what is left of getting ready goes on a little a frame (src/startWarm.ts)
  hidden!.off = import.meta.env.DEV && new URLSearchParams(location.search).has('nohide');
  noonSun.playing = performance.now(); // the baked walls' shadows for the day's sun are made a little after (world/wallDusk.ts wallNoon)
  warm.hold(null);
  sound.setWorld(true); // the world is heard from now on, not behind the start screen (src/sound.ts)
  // Your guns from the start: all four in Action and Paintball (together the server's 'weapons' on joining).
  if (!net.connected && !games.zombies) weapon.setOwned(startGuns());
});
/** The big zombies seen in this Zombies game, alone or together: the music's low stab for each new one (src/music.ts). */
const bigsSeen = new Set<number>();
function seeBigs<L extends Iterable<{ id: number; kind: number }>>(list: L): L {
  for (const s of list) if (s.kind === BIG_ZOMBIE) bigsSeen.add(s.id);
  return list;
}
let musicPhase: string | undefined;
let musicWave = 0;
/**
 * Every frame: the start screen's theme fades once play has begun, and the music follows the Zombies game as this page
 * knows it, for a player in the fight only (armed, not in Explore, not watching), and together only while connected
 * (a dropped connection leaves the game's view as it was).
 */
function followMusic(): void {
  const v = games.view;
  const wave = v.zombies?.wave ?? 0;
  if (!menu.onStartScreen) music.theme(false);
  // A new game (none now, one beginning again after its end, a lower wave): its own big ones.
  if (v.kind !== 'zombies' || (musicPhase === 'done' && v.phase !== 'done') || wave < musicWave) bigsSeen.clear();
  musicPhase = v.kind === 'zombies' ? v.phase : undefined;
  musicWave = wave;
  if (v.kind === 'zombies' && solo) seeBigs(solo.horde.zombies.values());
  const fighting = v.kind === 'zombies' && weapon.enabled && !watching && (!me || net.connected);
  // The fog wave: it closes in with the wave and lifts once it is beaten (world/weather.ts setMist). A horror night has some all the time.
  const foggy = v.kind === 'zombies' && v.phase === 'wave' && v.zombies?.sort === 'fog' && (weapon.enabled || !!watching);
  weather.setMist(foggy ? 1 : partTwo.horror?.fog ?? 0);
  bigLine.set(v.kind === 'zombies' && v.phase === 'wave' ? zombies.bigs() : []);
  music.zombies({ on: fighting && !partTwo.horror?.on, rest: v.phase === 'break', over: v.phase === 'done', wave, left: v.zombies?.left ?? 0, big: bigsSeen.size });
}
/**
 * The baked light of the streets away from where you start (Molenhoek's and Kapellenhoek's pages, about 4 MB): fetched
 * STREET_BAKES_AFTER seconds into play, or at once for a trip into the village (streetBakesNow), not before. They keep
 * real-time light until it is in; a trip into the village waits for it. Fetched with the first frames of play (until
 * 21 Dec 2026), they stopped the page for 1,8 and 2,2 s in two of three starts measured on this PC on Ultra: the chip
 * uploaded their pages and built their shaders while it drew the first frames without the start screen. 8 s in, no
 * frame of three starts took over 50 ms. On Medium they cost a frame of 0,07 to 2,2 s either way.
 */
const STREET_BAKES_AFTER = 8;
let streetBakes: Promise<unknown> = Promise.resolve();
let bakesAsked = false;
let askBakes: (() => void) | null = null;
/** The street bakes now, not STREET_BAKES_AFTER into play: a trip into the village waits for them. */
function streetBakesNow(): void {
  bakesAsked = true;
  askBakes?.();
}
/** Wood smoke from two chimneys by the church square (world/smoke.ts), once the town's model is in. */
let villageSmoke: Smoke | null = null;
/** And thin smoke from the houses' chimneys in cold weather (world/villageSmoke.ts). Not on a phone. */
let stoves: VillageSmoke | null = null;
/** The village, once: later calls wait for the same load (a trip through a portal to it). `asked`: a player asks for it now. */
function loadVillage(asked = false): Promise<void> {
  // A load whose file didn't come (a deploy took the old files away, the network dropped) isn't kept: the next trip tries
  // again. One that failed halfway is: only a reload helps then, and each trip there says so instead of failing in silence.
  return villageBuilt(asked);
}
/**
 * Compiles `root`'s shaders in the background (where the browser can), for the composer's target as the game draws
 * them (no tone mapping there, another colour space: other shaders). Kept out of the scene meanwhile, what comes in
 * later (the village, the countryside, the gardens' life) is drawn without the game stopping for the compiling.
 */
function precompile(root: THREE.Object3D): Promise<unknown> {
  const was = renderer.getRenderTarget();
  renderer.setRenderTarget(composer.readBuffer);
  const back = unpaintedOut(root); // not the leaf cards before their pictures are painted
  // On a computer the page isn't held up by the asking whether they are ready (world/warmShaders.ts compileWaiting).
  const done: Promise<unknown> = phone ? renderer.compileAsync(root, camera, scene) : compileWaiting(renderer, root, camera, scene, () => chipDone(renderer.getContext() as unknown as ChipQueue));
  back();
  renderer.setRenderTarget(was);
  return done.catch(() => undefined);
}
/**
 * The shaders of shadows that come later, built beside the page's work: a figure's (net/swat.ts shadowStandIn) and a few
 * more (world/warmShaders.ts shadowSpares). Compiled as the shadow maps draw them: three draws those through a scene of
 * its own without fog, and the fog is part of a shader's key. `own`: those of a thing that comes in later, and not these.
 */
function precompileShadows(own?: THREE.Object3D): Promise<unknown> {
  if (!renderer.shadowMap.enabled) return Promise.resolve();
  const [figure, standIns] = own ? [null, own] : [shadowStandIn(), new THREE.Group().add(...shadowSpares())];
  if (figure) standIns.add(figure);
  const fog = scene.fog;
  scene.fog = null;
  try {
    return precompile(standIns);
  } finally {
    scene.fog = fog;
  }
}
async function buildVillage(begun: () => void): Promise<void> {
  village = 'loading';
  // A frame between the big steps: built all at once, it stopped the game for a second just after it began.
  const between = soon; // in a hidden tab too: a timer there goes off once a second (src/pause.ts)
  const data = (await import('./data/village.json')).default as unknown as VillageData;
  if (!phone) await prepareClippedHedges(renderer);
  begun(); // from here on `data` and the world change: never a second time (buildOnce.ts)
  if (!phone) (data.poles ??= []).push(...jumpLamps((x, z) => house.ground + terrain.height(x, z))); // the jumping course's lamps, with the street's
  breakage.village(data); // what a car breaks, numbered from the data as it came (world/breakage.ts)
  let land = data.area;
  if (!phone && !(import.meta.env.DEV && location.search.includes('nofarm'))) {
    // The farmers' plots and the trees round the village its data left out (world/farmland.ts); a phone keeps the grass.
    const got = await Promise.all([import('./world/farmland'), import('./data/farmland.json')]).catch(() => null);
    if (got) {
      const plots = got[1].default;
      got[0].addFarmland(data, plots);
      farTrees.plant(plots.trees);
      land = plots.land as [number, number][];
    }
  }
  villageTrees ??= [...data.trees]; // before the football ground's join and the models' open ground takes some
  if (!noFootball) fcGround.addToVillage(data); // the football ground's car park, lane and trees
  const worn = wearLonePatches(data, house.surroundings?.prisms); // light patches away from the buildings: worn ground (world/yards.ts)
  if (!phone) laid.roads = new Roads(streetBeds()); // what a wheel rolls on, and the slabs' joints
  tidyPaving(data, (x, z) => !!pavedStreets.at(x, z), !phone, worn); // no loose scraps on the lawns, no slanting cuts (world/pavingTidy.ts)
  undergrowth.addWoods(data.prisms, data.trees);
  if (!phone) {
    meadowGround.push({ grass: data.grass, prisms: data.prisms, dips: data.dips });
    pasture?.add(meadowGround[meadowGround.length - 1]);
    fieldGround?.add(data as Parameters<NonNullable<typeof fieldGround>['add']>[0]);
  }
  nursery.addFields(data.prisms, { dips: data.dips, lawns: data.grass?.lawns, trees: data.trees });
  const first = poles.length;
  const landmarks = (data.landmarks ?? []).map((l) => {
    const box = new THREE.Box2().setFromPoints(l.p.map(([x, z]) => new THREE.Vector2(x, z)));
    return box.getCenter(new THREE.Vector2());
  });
  for (const c of landmarks) detailAt.push([c.x, c.y]);
  // Molenhoek past the old edge of the map comes in three parts along the street (molenhoek_end1..3), each drawn within 350 m as the band's tiles.
  const streetJobs = ['molenhoek', 'kapellenhoek', 'molenhoek_end1', 'molenhoek_end2', 'molenhoek_end3'].map((name) => loadStreetModel(renderer, house.ground, name).catch(() => null)); // world/streetModel.ts
  // The church and the school (with the square's fittings): our Blender models in place of the blocks
  // built from the open data, which stay for walking into. A model that didn't load leaves its blocks drawn.
  // The houses round the square (world/townCentre.ts) replace the blocks inside the outlines they name.
  // (?notown in the dev build leaves them out, to compare.)
  const town = import.meta.env.DEV && location.search.includes('notown')
    ? Promise.reject(new Error('left out'))
    : import('./world/townCentre').then(({ loadTown }) => loadTown(renderer, (x, z) => house.ground + terrain.height(x, z)));
  const models = (await Promise.all([loadChurch().catch(() => null), loadModel('/models/school.glb').catch(() => null), loadModel('/models/lan_hall.glb').catch(() => null), loadModel('/models/dormer_house.glb').catch(() => null), loadModel('/models/sparrenhof.glb').catch(() => null), loadModel('/models/tree_huts.glb').catch(() => null), loadModel('/models/kouter_house.glb').catch(() => null), ...VILLAGE_HOUSES.map(([n]) => loadModel(`/models/${n}.glb`).catch(() => null)), (noFootball ? Promise.resolve(null) : loadModel('/models/football.glb').catch(() => null)), town.catch(() => null)])).filter(
    (m): m is THREE.Object3D => m !== null,
  );
  const fcModel = models.find((m) => m.userData.landmark === 'football');
  if (fcModel) fcGround.dress(fcModel);
  // The houses of Molenhoek (and its street) and of Kapellenhoek, the same way: fitted into the village data before its tiles are built.
  for (const job of streetJobs) {
    const street = await job;
    if (street) {
      fitStreetModel(data, street, first);
      // Home 4's model stands where the street model had a house of its own: that one's triangles go (world/streetModel.ts cutOut).
      const home4 = street.userData.landmark === 'kapellenhoek' ? models.find((m) => m.userData.landmark === 'kapellenhoek_home') : undefined;
      for (const ring of (home4?.userData.replaces as [number, number][][] | undefined) ?? []) cutOut(street, ring, 0.9);
      // And home 6's, on Molenhoek's far stretch (tools/molenhoek_home.py), with that house's blocks: its walk-in brings its own.
      const home6 = street.userData.landmark === 'molenhoek_end2' ? models.find((m) => m.userData.landmark === 'molenhoek_home') : undefined;
      for (const ring of (home6?.userData.replaces as [number, number][][] | undefined) ?? []) {
        cutOut(street, ring, 0.9);
        cutBlocks(data, ring);
      }
      // A hand-made house where the street model drew one of its own (its root's `streetModel`, tools/village_houses_b27.py):
      // that one's triangles go; the village's block there stays for walking into, as under every hand-made house.
      for (const m of models) {
        if (m.userData.streetModel !== street.userData.landmark) continue;
        for (const ring of (m.userData.replaces as [number, number][][] | undefined) ?? []) cutOut(street, ring, 0.9);
      }
      models.push(street);
      if (street.userData.landmark === 'molenhoek_end3') endHouse = await loadWalkIn(renderer, { id: 'molenhoek_end', model: street, village: 'molenhoek_end3', open: () => homeLocks.isOpen('molenhoek_end'), clock: sharedClock, prepare: precompile, viewer: () => camera.position }).catch(() => null);
    }
    await between();
  }
  poles.push(...(data.poles ?? [])); // once the street models have put their own posts in: the lamps' glows are laid out from this list
  const brickModel = models.find((m) => m.userData.landmark === 'kapellenhoek_home');
  if (brickModel) brickHouse = await loadWalkIn(renderer, { id: 'kapellenhoek_home', model: brickModel, village: 'outline', open: () => homeLocks.isOpen('kapellenhoek_home'), clock: sharedClock, prepare: precompile, viewer: () => camera.position }).catch(() => null);
  brickHouse?.clearPlot(data); // its garden lies level, not on the relief: the village's covers there give way
  // The friends' house: no block of the village stands there, and its garden lies on the relief (nothing to clear).
  const friendsModel = models.find((m) => m.userData.landmark === 'friends_house');
  if (friendsModel) friendsHouse = await loadWalkIn(renderer, { id: 'friends_house', model: friendsModel, village: 'outline', open: () => homeLocks.isOpen('friends_house'), clock: sharedClock, prepare: precompile, viewer: () => camera.position }).catch(() => null);
  // Home 6 on Molenhoek: its plain block is the village's, its terrace and drive the model's own, on the relief (nothing to clear).
  const home6Walk = models.find((m) => m.userData.landmark === 'molenhoek_home');
  if (home6Walk) home6House = await loadWalkIn(renderer, { id: 'molenhoek_home', model: home6Walk, village: 'outline', open: () => homeLocks.isOpen('molenhoek_home'), clock: sharedClock, prepare: precompile, viewer: () => camera.position }).catch(() => null);
  const keetHouse = await loadKeet(renderer, models.find((m) => m.userData.landmark === 'town'), sharedClock, precompile, () => camera.position); // the café at the church (world/keet.ts)
  keet = keetHouse?.walk ?? null;
  // Their ground over the village's covers and streets, and each one's own surfaces one over another cut (world/modelGround.ts).
  // The cuts are worked out in a worker while the page goes on building (world/groundCutter.ts).
  const cutter = new GroundCutter();
  const modelsCut = await claimModelGroundSoon(models, house.ground, between, cutter);
  for (const m of models) snowOnModel(m); // their unbaked outdoor parts take the snow (world/snowCover.ts)
  for (const m of models) wetOnModel(m); // and their streets and yards the rain (world/wetGround.ts)
  models.forEach(weatherModelStreet); // Molenhoek's asphalt and cycle lanes (world/streetSurface.ts)
  for (const m of models) detailModelPaving(m); // their paving without a visible repeat (world/pavingDetail.ts)
  for (const m of models) glassOnModel(m); // their windows mirror the street over a room (world/glassLook.ts)
  villageModelsIn(models); // their windows and doors are read for the detail near the eye (world/houseDetail.ts)
  // The village's ground shading's shaders compile ahead of its bakes (world/groundShade.ts warm): the models' while
  // its tiles are built, then the tiles' and the ponds' once they are in.
  const loose = models.filter((m) => !m.parent);
  if (loose.length) {
    const warming = new THREE.Group().add(...loose);
    scene.add(warming);
    groundShade.warm(renderer, scene, sun, [warming], house.ground);
    scene.remove(warming);
    warming.remove(...loose);
  }
  // The models' baked light and wear (world/bakedLight.ts), fetched while the village's tiles are built.
  const start = startPlace()?.id ?? '';
  const later = (m: THREE.Object3D) => {
    const name = String(m.userData.landmark);
    return name === 'kapellenhoek' || (name.startsWith('molenhoek') && !start.startsWith('molenhoek'));
  };
  const bakes = Promise.all(models.filter((m) => !later(m)).map((m) => bakeLight(m, renderer)));
  // Their shaders, with the baked light on, compile while the tiles are built (the compile of what the village adds,
  // below, then finds them ready: it waited a quarter of a second for them).
  models.filter(later).forEach(sunWithoutBake);
  const modelsCompiled = Promise.all([bakes, ...surfaces]).then(() => Promise.all([...models.map((m) => precompile(m)), ...models.filter(later).map((m) => bakeShaders(m, precompile))]));
  // The rest STREET_BAKES_AFTER seconds into play, not with its first frames, or at once for a trip (see there).
  const due = new Promise<void>((r) => {
    if (bakesAsked) return r();
    askBakes = r;
    void playing.then(() => setTimeout(r, STREET_BAKES_AFTER * 1000));
  });
  streetBakes = due.then(() => Promise.all(models.filter(later).map((m) => bakeLight(m, renderer, Infinity, precompile))));
  await between();
  for (const m of models) clearOpenGround(data, m.userData.clear as [number, number][][] | undefined); // their forecourts free of trees
  await between();
  for (const m of models) clearFences(data, m.userData.fencesGone as [number, number][][] | undefined); // the cemetery's hedges in place of the data's fences
  await between();
  for (const m of models) clearCovers(data, m.userData.coversGone as [number, number][][] | undefined); // home 6 draws its own drive and terrace
  for (const m of models) data.trees.push(...((m.userData.trees as VillageData['trees'] | undefined) ?? [])); // their own trees (home 4's young birches), drawn as the village's
  for (const m of models) {
    // Its own garden (the friends' house): a mown lawn, in which nothing of a meadow grows. Its hedges and plants: below.
    const lawn = m.userData.lawn as Ring | undefined;
    if (!lawn) continue;
    data.grass?.lawns.push({ p: [lawn], a: 0, w: 1.2 });
    if (phone) continue;
    meadowGround.push({ grass: { lawns: [{ p: [lawn] }] } });
    pasture?.add(meadowGround[meadowGround.length - 1]);
  }
  if (brickModel) uplights.add(brickModel); // their spotlights and the door's lantern at night (world/uplights.ts)
  if (friendsModel) uplights.add(friendsModel); // the friends' house: its young trees' spotlights and the light by its front door
  if (friendsModel && !phone) fineParts.push(new FineParts(friendsModel, [-430.7, -388.2], '/models/friends_house_fine.glb', (o, shadow) => (shadow ? precompileShadows(o) : precompile(o)), (own) => weather.lamps.addOwn(own)));
  const home6Model = models.find((m) => m.userData.landmark === 'molenhoek_home');
  if (home6Model) uplights.add(home6Model); // home 6 on Molenhoek: the lantern by its front door
  const hallModel = models.find((m) => m.userData.landmark === 'lan_hall'); // the hall behind the school: its outside
  for (const m of [models.find((s) => s.userData.landmark === 'school'), hallModel]) {
    if (!m) continue;
    uplights.add(m); // the lamp in the lane to the hall, the one by its front door
    if (!phone) weather.lamps.addOwn(ownLamps(m)); // what they light at night, and what the lit rooms behind the hall's windows do
  }
  if (home6Model && !phone) fineParts.push(new FineParts(home6Model, [1279.0, -409.7], '/models/molenhoek_home_fine.glb', (o, shadow) => (shadow ? precompileShadows(o) : precompile(o)), (own) => weather.lamps.addOwn(own), (id) => doors.leaf(id, 0)));
  void precompile(uplights.ready()); // not as the first night falls
  const kept = withoutLandmarks(data, models.map((m) => m.userData.landmark as string), models.flatMap((m) => (m.userData.replaces as Ring[] | undefined) ?? []));
  await between();
  kept.unfiltered = data; // the roofs look behind them in the whole village, with the houses our models stand in for (world/roofPlan.ts)
  const drawn = withRoadDetail(kept);
  const ruts = trackMod?.takeRuts(drawn) ?? []; // the farm tracks as worn ruts
  const trail = await trailMod;
  if (trail) {
    const light = phone || quality === 'low'; // laid only once you come near (world/trail.ts)
    const track = new trail.Trail(groundShade, renderer, house.ground, trackMod?.loam ?? null, light);
    const lay = (mesh: THREE.Object3D, reach: number) => {
      tiles.group.add(mesh);
      tiles.track(mesh, undefined, reach);
    };
    if (!light) await track.build(lay, between);
    else trackAhead = (x, z) => {
      if (!track.near(x, z)) return;
      trackAhead = null;
      void track.build((mesh, reach) => void precompile(mesh).then(() => lay(mesh, reach)), () => new Promise((r) => setTimeout(r, 30))); // a stretch at a time between the frames
    };
    world.addPrisms(track.solids);
    undergrowth.addBare(trail.trailRings());
  }
  const pavingPlan = planPaving(kept.prisms ?? [], between); // the church square's use, iron and weeds (world/pavingDetail.ts)
  // Paths and drives, drawn only; the front gardens' boundaries; the back gardens (their sheds and props: world/gardenProps.ts; no props on a phone).
  const frontMod = phone ? null : await import('./world/frontPlants').catch(() => null); // what grows in the front gardens (Medium and up)
  const toysMod = phone ? null : await import('./toys/toys').catch(() => null); // the trampolines and swings to play on
  let gardenRings: Ring[] = []; // the back gardens' lawns, a tone each (world/groundShade.ts addGrass)
  const plotted = await villagePlots(kept, drawn, models, house.ground, between, { light: phone, props: (list, sheds, plants, plots) => {
    gardenRings = plots;
    if (ringPlots) {
      list.push(...ringPlots.props); // those round the start with them
      sheds.push(...ringPlots.sheds);
      plants.push(...ringPlots.plants);
    }
    plants.push(...FIELD_GARDEN.plants);
    for (const m of models) plants.push(...((m.userData.plants as typeof plants | undefined) ?? []));
    frontMod?.frontPlants.build([...plants, ...ownPlants(house.plants), ...churchBed((x, z) => house.ground + terrain.height(x, z))], (x, z) => house.ground + terrain.height(x, z), blockMaterial('bed_soil', renderer).material,
      [built.group.getObjectByName('shrub'), ...models.filter((m) => m.userData.landmark === 'school').flatMap((m) => [foldedPlants(m), m.getObjectByName('school_foliage')])]); // and in the main house's own borders
    if (!phone) gardenProps.build([...list, ...TOY_PLACES], (x, z) => house.ground + terrain.height(x, z), !toysMod);
    gardenProps.buildSheds(sheds, (x, z) => house.ground + terrain.height(x, z), phone);
    world.addPrisms(sheds.map((s) => s.solid)); // walked against
  } }, house.surroundings && { ...house.surroundings, prisms: [...(house.surroundings.prisms ?? []), ...(ringPlots?.added ?? [])], trees: [...house.surroundings.trees, ...(ringPlots?.trees ?? [])] });
  // Windows on the walls the data left bare, once the gardens are planned (they go by the data's own openings). Not on a phone.
  const wallMod = phone ? null : await import('./world/wallWindows').catch(() => null);
  if (wallMod) {
    const at = (x: number, z: number) => house.ground + terrain.height(x, z);
    wallMod.addWallWindows(drawn, houseIndex(drawn, at), at);
    await between();
  }
  drawn.prisms?.push(...plotted, ...models.flatMap((m) => (m.userData.hedges as Prism[] | undefined) ?? []));
  // One surface per spot (world/groundLayers.ts): the covers claimed, then the streets in detail built (cut under the
  // models' ground), then the covers' tiles (cut under both).
  claimCovers(drawn.prisms ?? [], house.ground);
  // The streets are claimed first: then every claim is in, and the tiles' covers are cut (in the worker) while the streets
  // and the tiles are built here, the streets between the tiles.
  const villageTiles = [...splitTiles(drawn, first)];
  let tileCuts: Promise<void>[] | null = null;
  const askTiles = () => (tileCuts ??= villageTiles.map(([, t]) => cutter.coversOf(t.prisms ?? [])));
  let claimed!: () => void;
  const roadsJob = buildRoadDetailSoon(true, renderer, house.ground, between, cutter, () => (askTiles(), claimed()));
  await Promise.race([new Promise<void>((r) => (claimed = r)), roadsJob]);
  await between();
  // The centre's clinkers (the church square and the main street) have a texture of their own, fetched with the village: shaded as the other ground covers.
  groundShade.apply(blockMaterial('pave_grey', renderer).material as THREE.MeshStandardMaterial, 1, false, true);
  detailPaving(blockMaterial('pave_grey', renderer).material as THREE.MeshStandardMaterial, 'clinker');
  detailPaving(blockMaterial('rd_tiles', renderer).material as THREE.MeshStandardMaterial, 'plain');
  const made: { key: string; pieces: ReturnType<typeof buildTile> }[] = [];
  const cuts = askTiles();
  for (let i = 0; i < villageTiles.length; i++) {
    const [key, t] = villageTiles[i];
    await cuts[i];
    made.push({ key, pieces: buildTile(t, poles, renderer, house.ground, detail, drawnRoofs) });
    await soon(); // one tile at a time, between frames
  }
  const roads = await roadsJob;
  // The grass over the edges of fields, gravel yards and gravel paths, while what lies over the lawn is still known. Not on a phone.
  const edgeMod = phone ? null : await import('./world/grassEdges').catch(() => null);
  const covers = [...(drawn.prisms ?? []), ...(ringDrawn.prisms ?? [])];
  const lawnAt = (x: number, z: number) => house.ground + terrain.height(x, z);
  const grassOver = (await edgeMod?.grassEdges(covers, streetRuns().filter((r) => r.pf === 'path_gravel'), edgeMod.vergeEdges(vergedRuns(), [...streetRuns()]), lawnAt, grassMat, groundShade, between)) ?? [];
  grassOver.push(...((await edgeMod?.pavingSeams(covers, [...drawn.roofs, ...ringDrawn.roofs], pavedEdges(), house.ground, lawnAt, edgeMod.looseGround(covers), grassMat, groundShade, between)) ?? [])); // and where hard paving meets the lawn
  // A set of its own, apart from the ring's (no shadow pass: the sun's shadow is round the house); Molenhoek's far
  // stretch (tile columns from x 904 on) too, as each set draws one run of tiles along the line from the house to the church.
  // Seen from the portal the stretch is a long row of houses down the road: its tiles are drawn within 350 m (the haze
  // hides a third at that distance) and their small details (frames, glass, posts, lamps) within 100 m, which keeps
  // its cost within the 1 ms allowed. The road detail (world/roadDetail.ts) the same way.
  const far = (m: { key: string }) => {
    const [i, j] = m.key.split(',').map(Number);
    return i >= 5 && j < 0;
  };
  // The way to the Sparrenhof and the wood round it (tiles from x 304 and z 297 on, north of the ring) the same way: a set
  // of its own, as it lies across the line from the house to the church, and mostly trees, drawn within 350 m.
  const northwest = (m: { key: string }) => {
    const [i, j] = m.key.split(',').map(Number);
    return i >= 2 && i < 5 && j >= 2;
  };
  // Blekte, from Kapellenhoek and Oud-Smetlede out to Klinkaard (tile columns from x 904 on, rows from z -103 on), the same
  // way; Molenhoek's far stretch keeps the rows south of it.
  const west = (m: { key: string }) => {
    const [i, j] = m.key.split(',').map(Number);
    return i >= 5 && j >= 0;
  };
  // What the village adds to the scene from here on is drawn once its shaders are compiled (below).
  const before = new Set([...scene.children, ...tiles.group.children]);
  scene.add(gardenProps.group); // compiled with what the village adds (below)
  if (toysMod && gardenProps.placed.length) {
    toys = player.toy = avatars.toy = new toysMod.Toys(world, gardenProps.placed);
    footCam.soft = (x, z, y) => toys!.floorAt(x, z, y);
    toys.rest.taken = (x, z) => villagers.satAt(x, z) || !!lan?.taken(x, z);
    minimap.games = toysMod.MARKS;
    toys.play.me = () => me?.username ?? '';
    toys.play.together = () => net.connected;
    toys.play.send = (m) => net.send(m);
    toys.play.scene = () => scene;
    toys.play.compile = (root) => precompile(root);
    toys.play.guest = (name, look, at) => avatars.guest(name, look, at);
    toys.play.low = () => quality === 'low';
    toys.play.inverted = () => player.invertY;
    toys.play.lamps = (...a) => keetLife.lend(...a);
    toys.play.dye = (colour, much, air = 1) => {
      indoorLight.dye(colour, much, air);
      if (quality === 'low') sun.intensity *= air; // (without its shadows it shines on people indoors; the weather says it anew each frame)
    };
    toys.play.music = () => music.level;
    toys.play.eyes = () => footCam.behind < 0.5;
    toys.play.sway = () => player.motion.strength;
    toys.play.night = () => mood.night;
    toys.play.renderer = () => renderer;
    toys.play.villagers = villagers;
    toys.play.who = (name) => { // you, or another player: where, and how high their head is
      const p = name && name !== me?.username ? avatars.position(name) : new THREE.Vector3(player.x, player.feet, player.z);
      return p && { x: p.x, y: p.y + 1.7, z: p.z };
    };
    toys.play.players = () => [player, ...avatars.names().flatMap((n) => avatars.position(n) ?? [])];
    toys.play.ready = () => footCam.ready();
    villagers.seatBusy = (x, z) => !!toys?.rest.sitAt(x, z);
    toys.onBounce = (speed) => rumble(Math.min(0.5, speed / 14), Math.min(0.5, speed / 12), 90);
    scene.add(toys.group);
  }
  if (frontMod) scene.add((frontPlants = frontMod.frontPlants).group);
  const yardMod = phone ? null : await import('./world/schoolYard').catch(() => null); // signs of children at the school (Medium and up)
  if (yardMod) {
    yardMod.schoolYard.build((x, z) => house.ground + terrain.height(x, z), [12, 1, 2].includes(dayNow().m));
    scene.add((schoolYard = yardMod.schoolYard).group);
  }
  const paving = await pavingPlan;
  if (paving) {
    usePavingPlan(paving);
    scene.add(pavingMeshes(paving, (m) => groundShade.apply(m, 0.5)));
  }
  for (const set of [made, roads.tiles]) {
    // A material at a time, a frame between (world/tiles.ts addSetSoon): merged in one go they piled up at the start.
    await tiles.addSetSoon(set.filter((m) => !far(m) && !northwest(m) && !west(m)), false, between);
    if (set.some(far)) await tiles.addSetSoon(set.filter(far), false, between, 100, 350);
    if (set.some(northwest)) await tiles.addSetSoon(set.filter(northwest), false, between, 100, 350);
    if (set.some(west)) await tiles.addSetSoon(set.filter(west), false, between, 100, 350);
  }
  world.addPrisms(roads.blocks);
  world.addPrisms(plotted.filter((p) => p.y1 > 0)); // the front gardens' hedges, walls and fences (world/plots.ts): walked against
  await modelsCut;
  cutter.close();
  await bakes;
  for (const m of grassOver) {
    scene.add(m);
    tiles.track(m, undefined, m.userData.reach ?? edgeMod!.REACH);
  }
  // What the lit rooms of our hand-made houses throw on the ground (world/modelLight.ts), on what you walk on there.
  const modelLight = phone ? null : await import('./world/modelLight').catch(() => null);
  for (const m of (await modelLight?.modelWindowLight(models, (x, z) => Math.max(world.groundAt(x, z, lawnAt(x, z), 0.35).y, lawnAt(x, z) + streetHeight(x, z)), between)) ?? []) {
    scene.add(m);
    tiles.track(m, undefined, m.userData.reach);
  }
  layRuts(ruts, [...ruts, ...ringRuts]);
  for (const m of models) {
    tiles.group.add(m); // a caster for the village's ground shading, a target for shots
    if (String(m.userData.landmark).startsWith('vh_')) leafyGreens(m); // real leaves on its ivy and hedges
    if (!trackVillageHouse(tiles, m)) tiles.track(m, undefined, String(m.userData.landmark).startsWith('molenhoek_end') || m.userData.landmark === 'kouter_house' ? 350 : Infinity);
  }
  const churchModel = models.find((m) => m.userData.landmark === 'church');
  if (churchModel) churchLights.attach(churchModel, groundY, precompile); // its floodlights (world/churchLights.ts)
  // The end house's own walls, floors and doors take the place of its plain block once its inside has come (until then
  // the plain block stands, and its doors, windows and lawn are the shell's).
  const off = switchedOff(models); // a model's open side: its data block not solid either (world/villageHouses.ts)
  const villageBlocks = hallPrisms(cornerPrisms(cafePrisms(churchPrisms(data.prisms ?? [], churchAccess), cafeAccess), cornerAccess), hallAccess).filter((p) => (!endHouse?.replaces(p) || endHouse.standIn(p)) && !brickHouse?.replaces(p) && !friendsHouse?.replaces(p) && !home6House?.replaces(p) && !keet?.replaces(p) && !off(p));
  const drawnBlocks = new Set([...(kept.prisms ?? []), ...churchAccess.prisms, ...cafeAccess.prisms, ...cornerAccess.prisms, ...hallAccess.prisms]);
  const firstBlock = world.addPrisms(villageBlocks, (p) => !drawnBlocks.has(p)); // the rest: a model stands for it
  breakage.addBlocks(firstBlock, villageBlocks, kept.prisms ?? []); // its hedges and light fences break (those the tiles draw)
  const open = new Set([...churchAccess.prisms, ...cafeAccess.prisms, ...cornerAccess.prisms, ...hallAccess.prisms]); // you see in through their doors and windows
  hidden!.add(villageBlocks, (p) => !drawnBlocks.has(p), (p) => open.has(p));
  helis.settle(); // the church's helicopter onto its deck, now there (src/heliPilot.ts)
  roofs.open(playing);
  if (endHouse) {
    endHouse.holdStandIns(villageBlocks.flatMap((p, i) => (endHouse!.standIn(p) ? [firstBlock + i] : [])));
    endHouse.install(world, doors, glass);
    scene.add(endHouse.group, endHouse.lawn(grassMat)); // its garden's lawn lies at its floor's level
    insides.walkInReady('molenhoek_end'); // its inside, if it came before the village

    data.groundCuts.cells.push(...endHouse.groundCuts.cells); // the ground cut out under it, with the ponds' below
    data.groundCuts.tris.push(...endHouse.groundCuts.tris);
  }
  if (brickHouse) { // the brick house on Kapellenhoek: its shell's solids stand in until its inside comes
    brickHouse.install(world, doors, glass);
    scene.add(brickHouse.group, brickHouse.lawn(grassMat));
    insides.walkInReady('kapellenhoek_home');
    data.groundCuts.cells.push(...brickHouse.groundCuts.cells);
    data.groundCuts.tris.push(...brickHouse.groundCuts.tris);
  }
  if (friendsHouse) { // the friends' house: its shell's solids stand in until its inside comes
    friendsHouse.install(world, doors, glass);
    scene.add(friendsHouse.group);
    bigMap.addHouse(friendsHouse.outline); // no block of the village stands there
    insides.walkInReady('friends_house');
  }
  if (home6House) { // home 6 on Molenhoek: its shell's solids stand in until its inside comes
    home6House.install(world, doors, glass);
    scene.add(home6House.group);
    insides.walkInReady('molenhoek_home');
  }
  for (const [i, h] of [endHouse, brickHouse, friendsHouse, home6House, keet].entries()) {
    if (!h) continue;
    grassTufts.setIndoors(`walkIn${i}`, [h.outline]);
    weather.lamps.setIndoors(`walkIn${i}`, [h.outline]);
  }
  let keetIn: Promise<void> = Promise.resolve();
  if (keet && keetHouse) { // the café at the church: its shell's lump stands in until its rooms come (a phone: once playing)
    keet.install(world, doors, glass);
    scene.add(keet.group);
    void keetLife.attach(keet, scene, (x, z, from) => world.groundAt(x, z, from, 0).y);
    data.groundCuts.cells.push(...keet.groundCuts.cells);
    data.groundCuts.tris.push(...keet.groundCuts.tris);
    keetIn = keetRooms(keetHouse, { world, doors, glass, prepare: precompile, after: phone ? playing : Promise.resolve(), done: (names, floors, whole) => {
      keetLife.roomsIn(precompile, world); // its terrace on Medium and up when near
      publicRoomsIn(names, floors, whole as unknown as Parameters<typeof publicRoomsIn>[2]);
    } });
  }
  // Two more cafés, each a solid block with its doors shut until its rooms come: with the start beside it, or once you are near.
  const cafeModel = models.find((m) => m.userData.landmark === 'sparrenhof');
  const townModel = models.find((m) => m.userData.landmark === 'town');
  const cafeDeps = { renderer, scene, world, doors, glass, sun, base: house.ground, phone, after: playing, prepare: precompile, people: (n: number) => villagers.cafeIn(n), shots: (o: THREE.Object3D) => void prepareShotRaycasts(o, pace), opened: (c: CafeRooms) => publicRoomsIn(c.cafe.rooms.map((r) => r.n!), c.cafe.rooms, { prisms: c.blocks, floor: c.cafe.floor, contains: c.cafe.contains }) };
  if (keetHouse) cafes.push(keetCafe(keetHouse, (on) => keetLife.setPlain(on), keetIn, cafeDeps)); // the one at the church: its rooms' looks, once its floors are in
  if (cafeModel) cafes.push(new CafeRooms(SPARRENHOF, cafeAccess, cafeModel, cafeDeps));
  if (townModel) cafes.push(cornerRooms(cornerAccess, townModel, (x, z) => house.ground + terrain.height(x, z), cafeDeps));
  if (hallModel) {
    const rooms = new CafeRooms(LAN_HALL, hallAccess, hallModel, cafeDeps), [x, z] = HALL_DATA.origin;
    cafes.push(rooms);
    hidden!.building(hallAccess.sight, () => rooms.shown); // it hides what stands behind it, but for what shows through its windows
    for (const d of hallAccess.doors) for (const { a, b, glass: pane } of d.panels) if (!pane) hidden!.leaf(a[0], a[1], b[0], b[1], hallAccess.sight.top, () => doors.ajar(d.id));
    lan = new LanNear({ hall: hallAccess, rooms, scene, villagers, origin: new THREE.Vector3(x, house.ground + terrain.height(x, z), z), low: phone || quality === 'low', prepare: precompile, after: playing, names: () => [...online.keys()].map(playerName), open: (id) => doors.isOpen(id), lamps: (...a) => keetLife.lend(...a) });
  }
  for (const c of cafes) {
    data.groundCuts.cells.push(...c.spec.ground.groundCuts.cells);
    data.groundCuts.tris.push(...c.spec.ground.groundCuts.tris);
  }
  if (churchModel) { // the same: solid until its rooms come, then its way up the tower to the roof
    church = new ChurchRooms(churchAccess, churchModel, { renderer, scene, world, doors, sun, base: house.ground, phone, after: playing, prepare: precompile, chipDone: () => chipDone(renderer.getContext() as unknown as ChipQueue), shots: (o) => void prepareShotRaycasts(o, pace), opened: churchOpened, life: churchLife });
    data.groundCuts.cells.push(...CHURCH_GROUND.groundCuts.cells);
    data.groundCuts.tris.push(...CHURCH_GROUND.groundCuts.tris);
  }
  const roomsIn = roomsByTheStart(keetIn);
  // The smoke: the long house on the square's west side (the chimney by its gable on the square) and a house on
  // the lane to the north-east, both in sight on arriving at the church; their tops measured on the town's model.
  // Thicker than at home: against the pale sky over the square the thin puffs were hard to see.
  if (models.some((m) => m.userData.landmark === 'town')) {
    villageSmoke = new Smoke([new THREE.Vector3(511.39, 13.95, -764.01), new THREE.Vector3(551.64, 16.79, -723.79)], 0.75);
    scene.add(villageSmoke.mesh);
  }
  const stoveMod = phone ? null : await import('./world/villageSmoke').catch(() => null);
  if (stoveMod) scene.add((stoves = new stoveMod.VillageSmoke(models)).mesh);
  // Their shaders compile first, out of the scene (in the background where the browser can): drawn at once, they
  // stopped the game for half a second while they compiled. Then they go back where they belong.
  const fresh = [...scene.children, ...tiles.group.children].filter((o) => !before.has(o));
  const homes = fresh.map((o) => o.parent!);
  const aside = new THREE.Group();
  aside.add(...fresh);
  await Promise.all([modelsCompiled, precompile(aside)]);
  fresh.forEach((o, i) => homes[i].add(o));
  // Each model's blocks for walking into (the town's; the streets' went into the village data above).
  const walls = (data.walls ?? []).filter((p) => !p.lm || models.some((m) => m.userData.landmark === p.lm));
  for (const m of models) {
    const blocks = ((m.userData.blocks as Prism[] | undefined) ?? []).filter((p) => !keet?.replaces(p)); // the café's wall strips give way to its walls
    world.addPrisms(ownBlocks(blocks, walls.filter((p) => p.lm === m.userData.landmark)));
    if (m.userData.landmark === 'town') hidden!.add(blocks, () => true, undefined, true);
  }
  // What only a model draws and the data has no block for: a low annex, a garden wall, a clipped hedge; and the bus
  // shelters (no model's: world/roadside.ts draws them). tools/match_walls.py makes them.
  world.addPrisms(walls, () => true);
  // Their roofs as drawn, a little a frame once play has begun, the nearest to you first (world/modelRoofs.ts); not the
  // school's play tower (its own ladder, platform, little roof and slide).
  const towerBox = boxAround(playTower.prisms().flatMap((p) => p.p[0]), 1);
  void playing.then(() => villageRoofs(world, models, house.ground, endHouse, [towerBox], () => player)).then(() => hidden!.roofsIn());
  world.addDips([...data.dips, ...poolDips(data.prisms ?? [], house.ground)]);
  const poolHoles = poolCuts(data.prisms ?? [], data.groundCuts.cells);
  data.groundCuts.cells.push(...poolHoles.cells);
  data.groundCuts.tris.push(...poolHoles.tris);
  addDips(data.dips);
  bankPlants.addBodies(data.dips, world, data.grass?.lawns);
  groundCuts.cells.push(...data.groundCuts.cells);
  groundCuts.tris.push(...data.groundCuts.tris);
  for (const key of new Set(data.groundCuts.cells.map((c) => pieceOf(c).join(',')))) {
    const [pi, pj] = key.split(',').map(Number);
    layGround(pi, pj);
  }
  for (const t of data.trees) trunks.push({ x: t.x, z: t.z, r: 0.35, young: t.h < 6 });
  heliCrowns.push(...data.trees); // the village's crowns for the helicopter
  pruneTrunks();
  breakage.addTrees(trunks);
  trunkBlocks.add(data.trees);
  for (const m of models) trunkBlocks.add((m.userData.conifers as TreeSpot[] | undefined) ?? []);
  portals.settle(); // the village's paving under its portals
  pickups.settle(); // the weapons up on the village's roofs (the church's roof walk, the Sparrenhof)
  goals.settle();
  await between();
  tiles.showAll(); // as for the bakes: every tile, the models in it and the ponds' water
  for (const m of models) m.visible = true;
  groundShade.warm(renderer, scene, sun, [tiles.group], house.ground);
  const mapped = bigMap.addVillage(data, pace); // in slices: before play flat out, after it a little a frame (ui/bigmap.ts, src/startWarm.ts)
  await environmentReady;
  await between();
  const c = landmarks[0] ?? new THREE.Vector2(521.5, -744.2); // the church
  const centre = new THREE.Vector3(c.x, house.ground + terrain.height(c.x, c.y), c.y);
  tiles.showAll(); // every tile throws its shadow, however far the camera is now
  for (const m of models) m.visible = true;
  groundShade.addGrass(data.grass, phone ? [] : gardenRings);
  setFarArea(land); // outside it the grass shows the far land (world/farLand.ts)
  groundShade.bakeVillage(renderer, scene, sun, [tiles.group], house.ground, centre, 345, phone ? 1024 : 2048);
  await between();
  tiles.showAll(); // the frame between may have hidden the far tiles again
  for (const m of models) m.visible = true;
  // Molenhoek's far stretch (the area east of the village, x 880 on) has a shaded area of its own.
  const farPts = (data.area ?? []).filter(([x, z]) => x > 880 && z < -150); // not Blekte's, north of it
  if (farPts.length > 2) {
    const [x0, x1] = [Math.min(...farPts.map((p) => p[0])), Math.max(...farPts.map((p) => p[0]))];
    const [z0, z1] = [Math.min(...farPts.map((p) => p[1])), Math.max(...farPts.map((p) => p[1]))];
    const fx = (x0 + x1) / 2;
    const fz = (z0 + z1) / 2;
    const at = new THREE.Vector3(fx, house.ground + terrain.height(fx, fz), fz);
    groundShade.bakeVillage(renderer, scene, sun, [tiles.group], house.ground, at, Math.max(x1 - x0, z1 - z0) / 2 + 10, phone ? 1024 : 2048, 'molenhoek');
  }
  // So has the Sparrenhof with its forecourt and the wood round it (its portal in shared/portals.mjs), 180 m round.
  const cafe = PORTALS.find((p) => p.id === 'sparrenhof');
  if (cafe) {
    await between();
    tiles.showAll();
    for (const m of models) m.visible = true;
    const at = new THREE.Vector3(cafe.x, house.ground + terrain.height(cafe.x, cafe.z), cafe.z);
    groundShade.bakeVillage(renderer, scene, sun, [tiles.group], house.ground, at, 180, phone ? 1024 : 2048, 'sparrenhof');
  }
  // And so has the friends' house on its open ground west of Briel (its portal), 120 m round: without one its shadow on
  // the grass would come from the coarse image of the whole map, where a house is a few texels.
  const friends = PORTALS.find((p) => p.id === 'friends_house');
  if (friends && friendsModel) {
    await between();
    tiles.showAll();
    for (const m of models) m.visible = true;
    const at = new THREE.Vector3(friends.x, house.ground + terrain.height(friends.x, friends.z), friends.z);
    groundShade.bakeVillage(renderer, scene, sun, [tiles.group], house.ground, at, 120, phone ? 512 : 1024, 'friends_house');
  }
  // And the whole map, coarse, for the ground beyond those areas; again if the chip dropped it (allThere).
  for (let i = 0; i < 3 && (i === 0 || !(await groundShade.allThere(renderer))); i++) {
    await between();
    tiles.showAll();
    for (const m of models) m.visible = true;
    groundShade.bakeAll(renderer, scene, sun, [built.group, hedgeLeaves, tiles.group], house.ground, phone ? 1024 : 2048);
  }
  village = 'ready';
  void homeBakeReady.then(releaseGroundClaims); // every surface is cut: the ground's claims go, but round the homes
  void prepareShotRaycasts(scene, pace); // the shot index, in a worker beside the rest (until then three's raycast)
  christmas.villageReady();
  for (const c of cars) c.ready = true; // the cars parked in the village (shared/car.json) with it
  bikes.villageReady(); // and the bikes in its racks (shared/bike.json)
  goals.villageReady(); // the gates of the village (world/goals.ts)
  // What comes with the village: a start waits for it too (getEverythingReady).
  // The street's letterboxes and bikes in home 4's plot, and in the rings a hand-made house names (its root's `boxesGone`): gone with the house they stood for.
  const boxesGone = models.flatMap((m) => (m.userData.boxesGone as [number, number][][] | undefined) ?? []);
  villageAfter = Promise.all([mapped, roomsIn, roadLife.load(renderer, scene, camera, precompile, (x, z) => !!brickHouse?.inPlot(x, z) || boxesGone.some((r) => insideRing(r, x, z)), !phone && quality !== 'low'), townBoard.load(renderer, precompile)].map((j) => j.catch(() => undefined)));
}

/** The countryside's life (world/countryside.ts): herds, birds, bales, field rows, wind and sounds; a chunk of its own. */
let countryJob: Promise<void> | null = null;
function startCountryside(): Promise<void> {
  return (countryJob ??= import('./world/countryside').then(async ({ Countryside }) => {
    const indoors = () => indoorName(player.ground.name, roomNames);
    countryside = new Countryside({ scene, renderer, world, now: () => performance.now() / 1000 + clockOffset, quality: () => quality, phone, far: () => tiles.drawDistance, indoors });
    // Its herds, birds, ducks and bales: out of the scene until their shaders are in.
    scene.remove(countryside.group);
    await precompile(countryside.group);
    scene.add(countryside.group);
  }));
}

/**
 * The Sint-Pharaïldiskerk, our own Blender model (tools/church.py, about 9,000 triangles), on its
 * spot on the church square. Its brick, stone and trim take the game's textures (the model names
 * them and their tint), so they add no graphics memory; slate, glass and fittings bring their own.
 */
async function loadChurch(): Promise<THREE.Object3D> {
  const root = (await new GLTFLoader().loadAsync('/models/church.glb')).scene;
  gameTextures(root);
  churchBrick(root); // the tower a shade darker, a shade per brick (world/churchBrick.ts)
  // The slates are dark blue-grey in every photo; in the game's bright sun the model's own texture came out pale.
  const slates = new Set<THREE.MeshStandardMaterial>();
  root.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
    if (m?.name === 'church_slate') slates.add(m);
  });
  for (const m of slates) {
    m.color.multiplyScalar(0.5);
    m.roughness = 0.92; // weathered slate: less of the bright sky in it
  }
  // The landing deck's green lamps (tools/church.py) glow as the night comes, as the other lamps do; far under the
  // half-float limit.
  const lamps = root.getObjectByName('church_fittings_glow') as THREE.Mesh | undefined;
  if (lamps) {
    const glow = lamps.material as THREE.MeshStandardMaterial;
    lamps.castShadow = false;
    lamps.onBeforeRender = () => void (glow.emissiveIntensity = (0.15 + 2.6 * mood.night) * powerLeft.value);
  }
  root.userData.landmark = 'church';
  // Its origin on the church's axis at ground level (Lambert 72 119018.72, 184084.24), turned so
  // its length runs 6.4 degrees north of grid east; walls and plinth reach 1.2 m down for the slope.
  const [x, z] = CHURCH_DATA.origin;
  root.position.set(x, house.ground + terrain.height(x, z), z);
  root.rotation.y = CHURCH_DATA.yaw;
  return root;
}

/**
 * A model of ours built in the game's own axes round a spot on the ground (tools/school.py: the primary
 * school and the church square's fittings, about 10,000 triangles). Its root node names that spot and the
 * landmark whose open-data blocks it replaces.
 */
async function loadModel(url: string): Promise<THREE.Object3D> {
  const scene = (await new GLTFLoader().loadAsync(url)).scene;
  gameTextures(scene);
  const root = scene.children.find((o) => o.userData.origin) ?? scene;
  const [x, z] = (root.userData.origin as [number, number] | undefined) ?? [0, 0];
  scene.position.set(x, house.ground + terrain.height(x, z), z);
  scene.userData.landmark = root.userData.landmark;
  if (scene.userData.landmark === 'sparrenhof') forecourt(scene); // its gravel worn, its tracks and old setts (world/forecourt.ts)
  scene.userData.replaces = root.userData.replaces;
  scene.userData.clear = root.userData.clear; // open ground the village's trees give way on (clearOpenGround)
  for (const k of ['trees', 'uplights', 'lantern', 'fencesGone', 'coversGone', 'blocksOff', 'streetModel', 'boxesGone', 'hedges', 'lawn', 'plants', 'ownLamps']) scene.userData[k] = root.userData[k]; // its own trees and their lights (world/uplights.ts)
  // Blocks measured from the origin's ground (`blocksOnGround`: tools/sparrenhof.py) go up with it.
  const lift = root.userData.blocksOnGround ? scene.position.y : 0;
  scene.userData.blocks = ((root.userData.blocks as Prism[] | undefined) ?? []).map((p) => ({ ...p, y0: p.y0 + lift, y1: p.y1 + lift }));
  return scene;
}

/** Materials whose glTF extras name a game texture and its tint take the shared texture (no graphics memory of their own). */
function gameTextures(root: THREE.Object3D): void {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const u = (mesh.material as THREE.Material).userData as { texture?: string; tint?: string; normalScale?: number; streaks?: boolean; shades?: boolean; matte?: boolean; tiles?: [wide: number, long: number]; laid?: boolean; worn?: string; phone?: [texture: string, tint: string] };
    if (phone && u.phone) [u.texture, u.tint] = u.phone; // one that is loaded anyway, on a phone
    if (u.streaks) return useStreaks(mesh); // the rain's streaks under the sills (world/rainStreaks.ts)
    if (u.texture) {
      const name = (mesh.material as THREE.Material).name;
      const m = tintedMaterial(u.texture, modelTint(name, u.tint ?? '#ffffff', u.texture), renderer, THREE.FrontSide);
      if (u.normalScale !== undefined) m.normalScale.setScalar(u.normalScale);
      const relief = modelRelief(name); // painted brick: the colour even, the courses in relief (world/modelTints.ts)
      if (relief) m.normalMap = tintedMaterial(relief, '#ffffff', renderer).normalMap;
      if (u.shades) m.vertexColors = true; // a shade a slab (tools/friends_house.py)
      if (u.matte) noGlare(m, 0).roughness = 2; // chippings and bark: no white sheet before a low sun (the texture's 0.5, doubled)
      if (u.texture === 'slim_brick') surfaces.push(import('./world/slimBrick').then((s) => s.slimBrick(m), () => {})); // its joints cut in, close by
      if (u.texture === 'moulded_brick') surfaces.push(import('./world/mouldedBrick').then((b) => b.mouldedBrick(m), () => {})); // each brick laid by hand
      if (u.tiles && !phone) surfaces.push(import('./world/pantiles').then((p) => p.pantiles(m, u.tiles!), () => {})); // pantiles that stand out of the roof
      if (u.laid && !phone) surfaces.push(import('./world/laidSlabs').then((s) => s.laidSlabs(m), () => {})); // a terrace slab by slab
      if (u.worn && !phone) surfaces.push(import('./world/wornGravel').then((g) => g.wornGravel(m, JSON.parse(u.worn!)), () => {})); // a drive with its wheels' tracks
      if (name.startsWith('vh_')) darkBacks(m, u.texture); // through a crack the dark inside, not the street behind (world/wallBacks.ts)
      if (u.texture === 'nb_brick' && name !== 'church_brick') brickSurface(m); // grey mortar, a shade per brick (world/brickSurface.ts); the church has its own
      mesh.material = m;
    } else if ((mesh.material as THREE.Material).name === 'vh_stone') {
      // The hand-made houses' sills, copings, plinths and concrete (tools/village_houses_kit.py, coloured per corner): in
      // the game's sun their pale greys came out nearly white beside the textured brick, which the texture darkens.
      const m = mesh.material as THREE.MeshStandardMaterial;
      m.color.setScalar(0.8);
      m.roughness = Math.max(m.roughness, 0.92);
    }
    mesh.receiveShadow = true;
  });
}

/**
 * Behind the start screen while the world loads: the house from 6 m up over the road in front of
 * the plot (clear of the houses across it), standing still (Yoshi: no moving start screen).
 */
function startCamera(): void {
  camera.position.set(15.3, house.ground + 6, 18.5);
  camera.lookAt(4.45, house.ground + 1.2, 0);
  if (innerWidth >= 1100) camera.rotateY(0.3); // the start panel is on the left: the house to the right of it
}

/**
 * The current preset's parts that come later (dynamic imports: the mist, the ambient occlusion, the edge smoothing),
 * in; at most PRESET_WAIT ms (a slow line or a failed fetch: timed without, as before).
 */
const PRESET_WAIT = 4000;
function presetReady(): Promise<unknown> {
  return Promise.race([Promise.all([volumeLight.ready, motionBlur.ready, ao.ready, smaa.ready]), new Promise((r) => setTimeout(r, PRESET_WAIT))]);
}
/**
 * Auto: test-render the real scene from two spots (the street and the garden) at
 * different presets as the last part of loading, and keep the best one that
 * holds 60 fps. Takes one to three seconds. `again`: Auto picked in the settings during play.
 */
async function autoDetect(again = false): Promise<void> {
  menu.setGraphics('auto', null, gpu);
  await compileWorld();
  await menu.started; // the test stops the page for moments: not while the player still chooses
  // From here the frames are timed.
  if (worldReady && !again) return; // play has begun without waiting for it: the preset guessed stays, and steps down by itself (adaptQuality)
  testing = !worldReady;
  const began = performance.now();
  const still = NO_INPUT;
  const home: [number, number, number, number, number] = [player.x, player.z, player.feet, player.yaw, player.pitch];
  const stand = (at: [number, number, number, number, number]) => {
    if (testDropped) throw new Error('the test of the presets took too long'); // play has begun: it moves you no more
    player.place(...at);
    player.update(0, still, camera);
  };
  const views: [number, number, number, number, number][] = [
    [house.spawn.x, house.spawn.z, -0.02, house.spawn.yaw, 0.1],
    [4.5, -8, -0.1, Math.PI, 0.1], // the garden side, out of doors (the inside is not in the game until a code opens it)
  ];
  const gl = renderer.getContext();
  loading(0.85, () => t('load.gfx'));
  const sharing = seat?.views ?? watch?.views ?? 1;
  const known = !worldReady && !phone && sharing === 1 ? lastAuto(gpu) : null; // Auto chosen again in the settings: tested afresh
  const px = new Uint8Array(4);
  const result = await pickQuality(known ?? autoGuess(), async (q) => {
    applyQuality(q);
    setSamples(0); // timed without: a computer that can't spare them does without them (samplesFit below, adaptQuality in play), not a preset less
    loading(Math.min(0.97, loadShare + 0.05));
    await presetReady(); // its late parts in before it is timed: the passes fetched when a preset first asks for them
    await inView(); // a hidden tab's frames are served last: timed there, a test stopped the page for 8 to 52 s (src/pause.ts)
    let total = 0;
    for (const v of views) {
      stand(v);
      grassTufts.prime(renderer, scene, camera.position); // the grass's pictures of the ground round the spot, as in play
      const frame = () => {
        placeShadow(); // the sun's shadow drawn in each test frame, as in play
        composer.render(1 / 60);
      };
      const drawn = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); // until the chip is really done
      if (phone) {
        frame(); // it stays on Low whatever the time: drawn once for the shaders and textures, not timed
        drawn();
        continue;
      }
      total += await timeFrames({ frame, drawn, limit: BUDGET_MS / sharing, news: () => renderer.info.programs?.at(-1)?.id ?? 0, settled: async () => {
        stand(home); // the page goes on meanwhile: chosen again in play, the others see you where you were
        await programsBuilt(renderer, soon);
        await chipDone(gl as unknown as ChipQueue);
        stand(v);
      } });
    }
    return total / views.length;
  }, sharing, autoTop, known !== null, () => !phone && !worldReady && performance.now() - began > TEST_LONG); // the split screen's (or the watch page's) views share the chip (src/seat.ts, src/watch.ts); a phone stays on Low
  if (!phone && sharing === 1) keepAuto(gpu, result.quality, result.ms);
  stand(home);
  const chosen = mode === 'auto' ? result.quality : mode; // a preset picked by hand meanwhile stays
  applyQuality(chosen, lastSize(gpu, chosen));
  if (mode === 'auto' && composer.samples && !samplesFit(result.ms, sharing)) sharp ? sharp.without() : setSamples(0); // no room for them: not first in play, with a hitch
  menu.setGraphics(mode, quality, gpu, phone ? undefined : Math.round(result.ms));
  composer.render(0); // the front of the house, then play
  testing = false;
  loaded();
}
/**
 * The world's shaders, compiled before it is shown, in the background where the browser can (KHR_parallel_shader_compile):
 * once the sky is in (it is part of every lit shader) while the textures still come, and again once they and the houses'
 * baked light are in, for what came or changed since. The graphics test, or one frame behind the start screen, then
 * draws the rest (the shadow's and the passes' own shaders), so play begins with nothing left to compile.
 */
const firstCompile = environmentReady.then(() => {
  const { sky } = environment;
  if (!phone) sky?.carryFair(); // (its clouds come in a moment later)
  if (sky) void precompile(sky.mesh); // before all others: a slow PC's play begins under it, whatever else is still being made
  return skyGridReady; // the walls' shaders read the sky's grid: asked for without it, twenty were made that nothing was ever drawn with
}).then(() => precompile(scene));
/**
 * A start in the village: the village loads from the click, alongside the sky, the textures and the shaders (it took
 * 2 s after them), and is in before the graphics test, so the test never meets it half built.
 */
const earlyVillage = startPlace()?.village ? loadVillage().catch(() => undefined) : null;
/**
 * On a computer the rest as well, from the moment this file is in: the page has the time while the graphics driver makes
 * the shaders, often with the player still choosing (src/start.ts headStart). A phone gets it after the world, as before.
 */
const early = phone ? [] : [...besidesWorld(), ...(startIntent.zombies === null ? folk() : [])];
const gl2 = renderer.getContext() as unknown as ChipQueue;
// Every shader asked for now, the small ones first: asked for at the first frame, that frame waited for them behind
// everything else the driver had to do (2 s). And each kind of thing drawn once as soon as its shader is there.
if (!phone) {
  if (preset.bloom) bloom.warm(renderer);
  warmOutput(renderer, output, composer.readBuffer, !smaa.enabled);
  void environmentReady.then(() => wallNoon.warm(renderer, scene)).catch(() => undefined);
  void environmentReady.then(() => drawAhead({ renderer, scene, camera, target: composer.readBuffer, done: () => chipDone(gl2), making: Promise.all([firstCompile, texturesReady, ...early]) })).catch(() => 0);
}
async function compileWorld(): Promise<void> {
  await Promise.all([environmentReady, texturesReady, homeBakeReady, homeShaded.catch(() => undefined), firstCompile, earlyVillage, ...early]);
  // With a figure like yours under the parachute at the first drop (skinned: shaders of its own), kept out of the
  // scene and never disposed, so its shaders stay compiled for yours and the others'.
  // In your everyday clothes, when you start in those: 4 s at most for them, a slow line starts in the plain figure.
  await Promise.race([avatars.wearing(''), new Promise((r) => setTimeout(r, 4000))]);
  const figure = new THREE.Group();
  figure.add(avatars.figure('', myColour()).root);
  // The parachute too, when the start is a drop: fetched and unpacked here, behind the start screen, instead
  // of in the first second of the fall (at most 1.5 s for it; a slow line starts without).
  const chute = rules.parachute !== false && startIntent.zombies === null ? Promise.race([parachutes.load(), new Promise((r) => setTimeout(r, 1500))]) : null;
  await Promise.all([precompile(scene), precompile(figure), chute]);
  await firstDrawings(undefined, [figure]);
}
/** Every kind of thing in the scene drawn once, a few at a time, so no later frame has them all to finish (world/drawAhead.ts). */
async function firstDrawings(stop = () => false, extra: THREE.Object3D[] = []): Promise<void> {
  if (phone) return;
  performance.mark('briel:ahead');
  const n = await drawAhead({ renderer, scene, camera, target: composer.readBuffer, extra, done: () => chipDone(gl2), stop }).catch(() => 0);
  performance.mark(`briel:ahead done ${n}`);
}
/** The same for what comes in while the game is on: only that. */
async function drawnOnce(root: THREE.Object3D): Promise<void> {
  if (phone) return;
  const n = await drawAhead({ renderer, scene, camera, target: composer.readBuffer, extra: [root], only: true, done: () => chipDone(gl2) }).catch(() => 0);
  performance.mark(`briel:came in, drawn ${n}`);
}
THREE.DefaultLoadingManager.itemEnd('main');
if (mode === 'auto') void autoDetect().catch((e) => (testDropped || tellFault('the graphics test failed', e), loaded())); // dropped on purpose: no fault
else {
  void compileWorld()
    .then(() => menu.started)
    .then(inView) // as on Auto: the first frame and the start once the tab is in view (src/pause.ts)
    .then(() => {
      placeShadow();
      composer.render(0);
    })
    .catch((e) => tellFault('the first picture failed', e))
    .then(loaded);
}

// Development only: lets automated checks move the player without a controller.
if (import.meta.env.DEV) {
  const idle = NO_INPUT;
  Object.assign(window, {
    briel: {
      padNav, // the controller's menu navigation (src/ui/padNav.ts), for checks without a controller
      player,
      beginDrop,
      parachutes,
      dropView,
      doors,
      weapon,
      glass,
      baubles, // the Christmas tree's (world/baubleBreak.ts)
      paintball, // whether the paint look is on (src/paintball.ts)
      effects,
      grenades,
      throwGrenade,
      /** Alone only: the grenade launcher with `n` grenades in your hands (false, and nothing, when playing together). */
      giveLauncher: (n = SPECS.launcher.lob!.rounds) => !net.connected && (weapon.giveLauncher(n), true),
      /** Alone only: the laser rifle in your hands, its cell full (false, and nothing, when playing together). */
      giveLaser: () => !net.connected && (weapon.giveLaser(), true),
      pickups,
      goals,
      jumping, // the jumping course for horses (world/jumping.ts)
      hearts, // the hearts to find (src/hearts.ts): hearts.lying their numbers in shared/hearts.json
      snowPrints, // the prints in the snow (world/snowPrints.ts)
      tread, // plants that give way (world/tread.ts)
      cats,
      car,
      cars,
      carPeople, quadPeople, fieldGround: () => fieldGround, SPOTS, // where the eyes are on a bike, a quad and a horse (world/riderEyes.ts)
      get heliCabin() {
        return heliCabin;
      },
      get cockpit() {
        return cockpit;
      },
      jacks, carCrashes,
      streetRide,
      /** What cars break (world/breakage.ts): breakage.nearest('hedge', x, z), breakage.count. */
      breakage,
      /** The people in the helicopters (world/heliPeople.ts): heliPeople.dummy(helis.machines[0], 1, '#d8452f') fills a seat, heliPeople.report(m) the fit. */
      heliPeople,
      currentCar: () => car,
      teslas: { fits: teslaFits, placed: placedCars },
      getIn,
      getOut,
      horses,
      footCam, // on foot from behind or from your eyes (world/footCam.ts)
      horseCam, // behind the horse or in the saddle (world/horseCam.ts)
      clowns,
      zombies,
      partTwo, // the evening's part for 16 and older (partTwo.ts)
      get blood() { return partTwo.blood; }, // world/blood.ts, null until a game has it
      get horror() { return partTwo.horror; }, // horror night (world/horror.ts): horror.state(), horror.stepsNow()
      /** The brook spirit's look alone at its grove (dev/spiritInWorld.ts): spiritLook({ open: 1 }), spiritLook({ remove: true }). */
      spiritLook: (o?: import('./dev/spiritInWorld').SpiritInWorld) => {
        spiritFight.quiet = !o?.remove; // the fight's own creature stands aside while this one is there
        return import('./dev/spiritInWorld').then((m) => m.standSpirit({ scene, camera, renderer, ground: (x, z) => world.groundAt(x, z, 200, 0).y }, o));
      },
      aimAssist,
      villagers,
      /** The village police (world/police.ts): police.mark.level, police.cuffed; alone its officers (tools/dev/police_mp.mjs). */
      police,
      christmas,
      sinterklaas,
      sintMaarten,
      /** Santa in December (world/santa.ts): santa.fly() starts his flight in 3 s, dark or not; santa.state() what he does; santa.it himself. */
      santa: { fly: () => santa.fly(), state: () => santa.state(), it: santa },
      townBoard,
      /** November and December on this page only: briel.season.fake('2026-12-01') pretends that day, fake(null) is today again (world/season.ts). */
      season: { fake: (day: string | null) => { const s = fakeDay(day); applyLeafYear(); return s; }, now: () => seasonNow(), leaves: () => leafYear(dayNow()) },
      zombiesSolo: { start: startSolo, stop: stopSolo, state: () => solo },
      duelLine, // the Zombies duel's live line (src/ui/duelLine.ts): set(view) for a picture without a server
      spirit: spiritDev(spiritFight, spiritSound), // the Brook Spirit's fight (world/spiritFight.ts): tools/dev/spirit_shots.mjs
      /** Zombies' rewards: those lying and the claymores down, and what you have. */
      rewards,
      kit: () => kit,
      /** Alone in Zombies: a reward of `kind` on the ground 2 m in front of you (its id), or null. */
      dropLoot: (kind: LootKind) => {
        if (!solo || net.connected) return null;
        const x = player.x - Math.sin(player.yaw) * 2, z = player.z - Math.cos(player.yaw) * 2;
        return solo.loot.put(kind, x, world.groundAt(x, z, player.feet + 0.4, 0).y, z, performance.now()).id;
      },
      mountHorse,
      getOffHorse,
      /** The whistle and the seat behind a rider (world/horseCall.ts): tools/dev/horse2p_mp.mjs */
      horseCall,
      whistle,
      getOffBehind,
      bikes,
      getOnBike,
      carById,
      /** Into car (or onto quad) `id`, as by its door: alone from anywhere, together as far as the server lets you. */
      getInCar: (id: string) => { const c = carById(id); if (c && !driving && !riding) { car = c; getIn(); } },
      getOffBike,
      driving: () => driving,
      /** The helicopters (src/heliPilot.ts): helis.dev.put('church', 1), helis.dev.deck(), helis.dev.state(). */
      helis,
      /** Their downwash (world/rotorWash.ts): rotorWash.state() */
      rotorWash,
      /** Back at outside spawn point `i`, as after a fall (a check for the helicopter's set-down and return). */
      respawn: (i = 0) => respawnAt(OUTSIDE_SPAWNS[i] ?? OUTSIDE_SPAWNS[0]),
      /** Your arrow's way on the minimap (null: on foot) and the plan's turn last drawn. */
      minimap,
      minimapFacing: () => ({ facing: minimap.facing, heading: (minimap as unknown as { drawnYaw: number }).drawnYaw }),
      furnishing,
      feedback,
      /** Things to do (ui/thingsBoard.ts): things() is the board once it has opened (null before), openThings(true) opens it. */
      things: () => things,
      openThings,
      /** Seconds played towards the feedback card, and what holds it back. */
      askState: () => ({ askClock, menuOpen: menu.open, trip: !!trip, typing: chat.typing, driving, riding, alive: combat.alive }),
      avatars,
      football,
      /** The drawing clock for the others (net/track.ts) and the connection, for the network checks. */
      net: () => ({ delay: netClock.delay, late: netClock.late, age: netClock.age, rate: netClock.rate, rtt: net.rtt, ...net.counts, held: net.outbox.held !== null, dropped: net.outbox.dropped }),
      combat,
      world,
      edges,
      spawns,
      respawnAt,
      homeLocks,
      insides,
      homeCard,
      stallChip,
      marketStall,
      fire,
      /** Input held in the real frames from now on, e.g. hold({ moveY: 1, sprint: true }); hold(null) lets go. */
      hold(partial: Partial<typeof NO_INPUT> | null) {
        devHold = partial;
      },
      /** One frame of input, e.g. { jumpPressed: true } or { usePressed: true }. */
      press(partial: Partial<typeof NO_INPUT>, seconds = 1 / 60) {
        for (let i = 0; i < Math.max(1, Math.round(seconds * 60)); i++) player.update(1 / 60, { ...idle, ...partial }, camera);
        return { x: +player.x.toFixed(3), z: +player.z.toFixed(3), feet: +player.feet.toFixed(3), flying: player.flying };
      },
      three: { renderer, scene, sun, ao, hidden, tiles, get eyes() { return eyes; }, get aoOpaque() { return ao.opaque; }, volumeLight, motionBlur, composer, setSamples, environmentReady, applyQuality, autoDetect, quality: () => quality, sharp, groundShade, weather, sunShadow, bloom, presets: PRESETS, holdQuality: (on: boolean) => (qualityHeld = on), glassProbe },
      /** The weather's cycle moved on by this many seconds, on this page only (world/weather.ts forward), and where it is. */
      weatherAhead: (seconds: number) => weather.forward(seconds),
      weatherState: () => weather.state(),
      /** Where the ears are for the echo, the echo's send and the walls' cutoff now (world/acoustics.ts). */
      acoustics: () => ({ room: roomSound.room, ...sound.echoState(), walls: sound.wallsCutoff(), ctx: sound.context()?.state ?? null, world: sound.worldLevel(), street: roomSound.answers, between: (x: number, y: number, z: number) => roomSound.between(x, y, z) }),
      bells: roadLife.bells,
      /** A car's or helicopter's damage as the server would tell it (world/vehicleWear.ts): vehicleWear.set({ k: 'car', id: 'tesla', hp: 30, st: 1 }). */
      vehicleWear,
      tiles,
      home,
      homeStreet,
      grass,
      horizon,
      village: () => village,
      loadVillage,
      endHouse: () => endHouse,
      brickHouse: () => brickHouse,
      friendsHouse: () => friendsHouse,
      home6House: () => home6House,
      keet: () => keet,
      keetLife, // the café's light and sounds (world/keet.ts)
      keetCafe: () => cafes.find((c) => c.spec.id === 'keet') ?? null,
      sparrenhof: () => cafes.find((c) => c.spec === SPARRENHOF) ?? null,
      cornerCafe: () => cafes.find((c) => c.spec.id === 'corner_cafe') ?? null,
      lanHall: () => cafes.find((c) => c.spec.id === 'lan_hall') ?? null,
      lan: () => lan,
      church: () => church,
      churchLife, // its candles, its rope, its clock (world/churchLife.ts)
      countryside: () => countryside,
      portals,
      roadLife,
      props: looseProps,
      toys: () => toys,
      roofs,
      travel: (word: string, via: 'portal' | 'chat' = 'chat') => travel(findPortal(word) ?? destination(word)!, via),
      /** Every portal and street spot (src/places.ts), and a chat command as if typed: command('/location kerk'). */
      places: DESTINATIONS,
      command,
      i18n: { t, setLang, lang, serverText },
      chat,
      bigMap,
      games,
      flagWorld, // Steal the flag's stands and flags (world/flags.ts)
      teleport(x: number, z: number, feet: number, yaw = player.yaw, pitch = 0) {
        player.place(x, z, feet, yaw, pitch);
        player.update(0, idle, camera);
      },
      /** Run the movement code for a number of 60 fps frames with fixed stick input. */
      walk(seconds: number, moveX: number, moveY: number, sprint = false) {
        for (let i = 0; i < seconds * 60; i++) player.update(1 / 60, { ...idle, moveX, moveY, sprint }, camera);
        return { x: +player.x.toFixed(3), z: +player.z.toFixed(3), feet: +player.feet.toFixed(3), on: player.ground.name };
      },
      /** Render n frames back to back and report the average GPU+CPU time per frame. */
      bench(n = 120) {
        const gl = renderer.getContext();
        const px = new Uint8Array(4);
        const t0 = performance.now();
        for (let i = 0; i < n; i++) {
          placeShadow();
          composer.render(1 / 60);
          gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); // wait for the GPU to finish
        }
        const ms = (performance.now() - t0) / n;
        return { msPerFrame: +ms.toFixed(2), fpsPossible: Math.round(1000 / ms), pixels: [renderer.domElement.width, renderer.domElement.height] };
      },
    },
  });
}
