import type * as THREE from 'three';
import CARS from '../../shared/car.json';
import FC from '../../shared/football.json';
import PLACES from '../../shared/places.json';
import type { Opening, Prism, Surroundings, VillageData } from './houseData';
import { gardenSteps, type GardenProp, type GardenShed } from './backGardens';
import type { FrontPlant } from './frontGardens';
import { houseIndex } from './houseIndex';
import { PANEL_FENCES } from './panelFences';
import { planSteps } from './housePlan';
import { frontClear, plotSteps, type PlotInput } from './plots';
import { streetFills, streetRuns } from './roadDetail';
import { terrain } from './terrain';
import { treePits } from './treePits';

type Ring = [number, number][];
/** A door's span on its outline: ax, az, bx, bz, outward nx, nz, kind ('d' a door, 'g' a garage door) */
type Door = [number, number, number, number, number, number, string];

/** A model's entry in data/modelDoors.json (tools/model_doors.mjs) */
interface ModelDoors {
  hash: string;
  doors: Door[][];
  paving: number[][];
}

/**
 * Our models' houses whose doors are known (data/modelDoors.json, tools/model_doors.mjs): a street model's houses each by
 * its outline, a house model's outlines together as one house; and the models' own paving (drives and yards), where no
 * boundary closes the way. A model the file has not seen, or whose outlines are not as many as the file's, and a street
 * model's house without a door are left out: no front garden before them. (A model changed since the file was written
 * fails world/modelDoors.test.mjs.)
 */
export function modelHouses(models: THREE.Object3D[], known: Record<string, ModelDoors>, groundAt: (x: number, z: number) => number): Required<Pick<PlotInput, 'modelHouses' | 'modelPaving'>> {
  const out: NonNullable<PlotInput['modelHouses']> = [];
  const paving: Ring[] = [];
  for (const m of models) {
    const name = String(m.userData.landmark);
    const street = m.userData.outlines as Ring[] | undefined;
    const rings = street ?? (m.userData.replaces as Ring[] | undefined) ?? [];
    const entry = known[name];
    if (!entry || entry.doors.length !== rings.length) continue;
    const doors = entry.doors;
    for (const r of entry.paving) paving.push(Array.from({ length: r.length / 2 }, (_, i) => [r[2 * i], r[2 * i + 1]] as [number, number]));
    const opening = ([ax, az, bx, bz, nx, nz, k]: Door): Opening => {
      const y = groundAt((ax + bx) / 2, (az + bz) / 2);
      return { a: [ax, az], b: [bx, bz], n: [nx, nz], y: [y, y + 2.1], k: k === 'g' ? 'g' : 'd', f: '' };
    };
    // A key of its own from its place (the village's house keys are its blocks' order; these stay clear of them).
    const keyOf = (ring: Ring) => 0x40000000 + (((Math.round(ring[0][0] * 10) * 73856093) ^ (Math.round(ring[0][1] * 10) * 19349663)) & 0x3fffffff);
    if (street) {
      rings.forEach((ring, i) => doors[i].length && out.push({ ring, key: keyOf(ring), doors: doors[i].map(opening) }));
    } else if (doors.some((d) => d.length)) {
      const key = keyOf(rings[0]);
      rings.forEach((ring, i) => out.push({ ring, key, doors: doors[i].map(opening) }));
    }
  }
  return { modelHouses: out, modelPaving: paving };
}

/** Development only: ?nogardens leaves the back gardens out, to compare. */
const NO_GARDENS = !!import.meta.env?.DEV && typeof location !== 'undefined' && location.search.includes('nogardens');

/** Development only: what the plots were planned from, as the page has it, the last planned first (the village; then the streets round the start, world/ringPlots.ts). tools/dev/houseSets.mjs reads it. */
export const plotInputs: PlotInput[] = [];

/**
 * The village's plots (world/plots.ts) from what main.ts has when it builds the village: `kept`, the village without
 * the landmarks and the houses our models replace, `drawn`, the same as its tiles draw it (its houses are looked up
 * once for the tiles too: world/houseIndex.ts), and the models (no way comes near their outlines and open ground).
 * Worked out in slices with `between()` after each, as the village's build. Returns the covers to add to `drawn` before
 * its covers are claimed, and the front gardens' hedges, walls and fences (blocks standing above the ground: main.ts
 * also adds those to the blocks walked against); their fences' posts go into `drawn.posts`. Then the back gardens
 * (world/backGardens.ts) the same way: their terraces and vegetable patches with the covers, their sheds, hedges and
 * fences with the boundaries, their trees into the village's trees (`kept.trees`, the list the tiles draw and main.ts
 * makes trunks of), their props handed to `gardens.props`; on a phone (`gardens.light`) the terraces and sheds only.
 * `beside`: what lies round the start, in a data file of its own: nothing of the village's plots in its walls, on its
 * paving or under its trees; nor within the margin of its rings to keep `clear`, where it has any. The streets round the
 * start are planned by this too, with the village beside them (world/ringPlots.ts).
 */
export async function villagePlots(kept: VillageData, drawn: Surroundings, models: THREE.Object3D[], ground: number, between: () => Promise<unknown>, gardens?: { light: boolean; props: (list: GardenProp[], sheds: GardenShed[], plants: FrontPlant[], plots: Ring[]) => void }, beside?: Surroundings & { clear?: PlotInput['clearRings'] }): Promise<Prism[]> {
  const groundAt = (x: number, z: number) => ground + terrain.height(x, z);
  const index = houseIndex(drawn, groundAt);
  const villagers = (await import('../data/villagers.json')).default as unknown as { walks: number[][]; bikes: number[][]; links: number[][] };
  // A crossing from one walk's point to another's: a way of two points.
  const links = villagers.links.map(([a, ai, b, bi]) => [villagers.walks[a][2 * ai], villagers.walks[a][2 * ai + 1], villagers.walks[b][2 * bi], villagers.walks[b][2 * bi + 1]]);
  const roads = (await import('../data/roads.json')).default as unknown as {
    boxes: [number, number, number][];
    signs: [number, number, ...unknown[]][];
    bikes: [number, number, number][];
    stops: [number, number, number, string, [number, number, number] | null, [number, number, number] | null][];
    parked: [number, number, number, ...number[]][];
  };
  // The small things standing about, each with a radius (m).
  const things: [number, number, number][] = [
    ...roads.boxes.map(([x, z]) => [x, z, 0.2] as [number, number, number]),
    ...roads.signs.map(([x, z]) => [x, z, 0.15] as [number, number, number]),
    ...roads.bikes.map(([x, z]) => [x, z, 0.9] as [number, number, number]),
    ...roads.stops.flatMap(([x, z, , , bin, shelter]) => [[x, z, 0.3], ...(bin ? [[bin[0], bin[1], 0.3]] : []), ...(shelter ? [[shelter[0], shelter[1], 1.6]] : [])] as [number, number, number][]),
    ...(kept.posts ?? []).map(([x, z]) => [x, z, 0.1] as [number, number, number]),
    ...(kept.poles ?? []).map((p) => [p.x, p.z, 0.2] as [number, number, number]),
  ];
  const cars: [number, number, number][] = [
    ...roads.parked.map(([x, z, yaw]) => [x, z, yaw] as [number, number, number]),
    ...Object.values(CARS.cars as Record<string, { village: boolean; park: { x: number; z: number; yaw: number } }>).filter((c) => c.village).map((c) => [c.park.x, c.park.z, c.park.yaw] as [number, number, number]),
  ];
  const clear = frontClear(PLACES.places);
  const input: PlotInput = {
    prisms: [...(drawn.prisms ?? [])],
    openings: drawn.openings ?? [],
    trees: [...kept.trees, ...(beside?.trees ?? [])], // a copy: the back gardens add theirs to the village's list after
    beside: beside?.prisms,
    dips: kept.dips ?? [],
    runs: [...streetRuns()],
    fills: streetFills(),
    things,
    cars,
    keyAt: (x, z) => index.houses.at(x, z),
    keepOut: [FC.platform.ring as Ring, FC.plot as Ring],
    // The landmarks (the church, the school), the houses and streets our models stand for and their open ground.
    models: [
      ...(kept.landmarks ?? []).map((l) => l.p),
      ...models.flatMap((m) => [...((m.userData.replaces as Ring[] | undefined) ?? []), ...((m.userData.clear as Ring[] | undefined) ?? [])]),
    ],
    groundAt,
    // For the front gardens: the houses the models stand for (a house model's `replaces`, a street model's `outlines`),
    // their open ground and the landmarks, and what the models bring to walk against (`blocks`, a street model's `solids`:
    // its garden walls, hedges, posts and drives).
    walkways: [...villagers.walks, ...villagers.bikes, ...links],
    ...clear,
    clearRings: [...clear.clearRings, ...(beside?.clear ?? [])],
    standIns: models.flatMap((m) => [...((m.userData.replaces as Ring[] | undefined) ?? []), ...((m.userData.outlines as Ring[] | undefined) ?? [])]),
    panels: PANEL_FENCES,
    ...modelHouses(models, (await import('../data/modelDoors.json')).default.models as unknown as Record<string, ModelDoors>, groundAt),
    openGround: [...(kept.landmarks ?? []).map((l) => l.p), ...models.flatMap((m) => (m.userData.clear as Ring[] | undefined) ?? [])],
    standing: models.flatMap((m) => [
      ...((m.userData.blocks as Prism[] | undefined) ?? []),
      ...((m.userData.solids as { p: Ring; y0: number; y1: number; m?: string }[] | undefined) ?? []).map((s): Prism => ({ m: s.m ?? '', y0: s.y0, y1: s.y1, p: [s.p] })),
    ]),
    stepOf: (o) => Math.max(0, ...planSteps(o, index.houses, groundAt).map((s) => s.to)),
  };
  if (import.meta.env?.DEV) plotInputs.unshift(input);
  const steps = plotSteps(input);
  let r = steps.next();
  while (!r.done) {
    await between();
    r = steps.next();
  }
  // The front gardens' mesh fences stand on posts as the data's (world/surroundings.ts draws them with the tiles).
  drawn.posts = [...(drawn.posts ?? []), ...r.value.posts]; // a copy: the village's own list stays as loaded
  if (!gardens || NO_GARDENS) return [...r.value.covers, ...r.value.fronts];
  // Our hand-made houses among the generated ones (world/villageHouses.ts, named vh_) have back gardens as theirs.
  const modelHomes = models.filter((m) => String(m.userData.landmark).startsWith('vh_')).map((m) => (m.userData.replaces as Ring[] | undefined) ?? []);
  // And the houses of the street models (Kapellenhoek, Molenhoek), within what those bring themselves (`standing`).
  const streetHomes = models.filter((m) => /^(kapellenhoek|molenhoek(_end\d)?)$/.test(String(m.userData.landmark))).flatMap((m) => (m.userData.outlines as Ring[] | undefined) ?? []);
  const back = gardenSteps(input, { light: gardens.light, plots: r.value, grass: kept.grass, modelHomes, streetHomes });
  let g = back.next();
  while (!g.done) {
    await between();
    g = back.next();
  }
  drawn.posts.push(...g.value.posts);
  const pits = gardens.light ? [] : treePits(kept.trees, [...(drawn.prisms ?? []), ...r.value.covers]); // earth round those that stand in paving
  kept.trees.push(...g.value.trees); // the village's own list (drawn's too): drawn, walked against and on the map as the data's
  gardens.props(g.value.props, g.value.sheds, g.value.plants, g.value.gardens.map((q) => q.ring));
  return [...r.value.covers, ...r.value.fronts, ...g.value.covers, ...g.value.blocks, ...pits];
}

