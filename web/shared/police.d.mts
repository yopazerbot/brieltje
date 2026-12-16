// Types for police.mjs (the village police's heat and officers, shared with the server).

export declare const HEAT: {
  readonly villager: number;
  readonly animal: number;
  readonly wreck: number;
  readonly ram: number;
  readonly ramDent: number;
  readonly carjack: number;
  readonly officerHit: number;
  readonly officerDown: number;
  readonly levels: readonly number[];
  readonly max: number;
  readonly quietMs: number;
  readonly keepMs: number;
};

export declare const OFFICER: {
  readonly perLevel: readonly number[];
  readonly max: number;
  readonly spawnMs: number;
  readonly spawnRetryMs: number;
  readonly spawnSearches: number;
  readonly spawnMin: number;
  readonly spawnMax: number;
  readonly walk: number;
  readonly run: number;
  readonly runFrom: number;
  readonly see: number;
  readonly lookMs: number;
  readonly pathMs: number;
  readonly pathBudget: number;
  readonly arrestRange: number;
  readonly stillMs: number;
  readonly stillM: number;
  readonly cuffMs: number;
  readonly shootRange: number;
  readonly closeIn: number;
  readonly react: number;
  readonly fireMs: number;
  readonly miss: number;
  readonly gun: string;
  readonly far: number;
  readonly tipMs: number;
  readonly tipBlur: number;
  readonly tipNear: number;
  readonly color: string;
  readonly hp: number;
};

export interface Heat {
  pts: number;
  crimeAt: number;
  seenAt: number;
  hostile: boolean;
}

export interface Officer {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  target: string;
  speed: number;
  aim: boolean;
  /** Its figure's gesture (GESTURE), and until when it shows `spot` */
  gs: number;
  spotUntil: number;
  path: { x: number; z: number }[] | null;
  pathAt: number;
  pathTo: { x: number; z: number } | null;
  lastSeen: { x: number; z: number } | null;
  seeing: boolean;
  seenAt: number;
  lookAt: number;
  fireAt: number;
  nextShot: number;
  bornAt: number;
  tipAt: number;
}

export interface OfficerTarget {
  x: number;
  y: number;
  z: number;
  alive: boolean;
  armed: boolean;
  hostile: boolean;
  onFoot: boolean;
  stillMs: number;
  hidden: boolean;
}

export interface OfficerEnv {
  budget?: number;
  free(x: number, z: number): boolean;
  solid(x: number, z: number): boolean;
  ground(x: number, z: number): number;
}

export declare const officerName: (i: number) => string;
export declare const OFFICER_NAME: RegExp;
export declare const isOfficer: (name: unknown) => boolean;
export declare function heatLevel(pts: number): number;
export declare const newHeat: (now: number) => Heat;
export declare function addHeat(h: Heat, pts: number, now: number): boolean;
export declare function cooled(h: Heat, now: number): boolean;
export declare function openWay(free: (x: number, z: number) => boolean, ax: number, az: number, bx: number, bz: number): boolean;
export declare function seesWay(solid: (x: number, z: number) => boolean, ax: number, az: number, bx: number, bz: number): boolean;
export declare function findPath(
  free: (x: number, z: number) => boolean, ax: number, az: number, bx: number, bz: number,
  opts?: { margin?: number; budget?: number; size?: number },
): { x: number; z: number }[] | null;
export declare function spawnSpot(
  px: number, pz: number,
  env: { ok(x: number, z: number): boolean; sees(ax: number, az: number, bx: number, bz: number): boolean; free(x: number, z: number): boolean; budget?: number; tries?: number; searches?: number },
  rand?: () => number,
): { x: number; z: number } | null;
export declare function newOfficer(x: number, y: number, z: number, target: string, now: number, at?: { x: number; z: number } | null): Officer;
export declare const officerMode: (t: OfficerTarget) => 'shoot' | 'arrest';
export declare const GESTURE: { readonly drawn: 0; readonly holster: 1; readonly spot: 2; readonly cuff: 3 };
export declare function stepOfficer(o: Officer, t: OfficerTarget | null, env: OfficerEnv, now: number, dt: number, rand?: () => number): 'arrest' | { miss: boolean } | null;
