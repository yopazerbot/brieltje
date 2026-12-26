export type Crew = 'beach' | 'ward';
export type Clothes = 'waves' | 'usual' | Crew;
export const CREWS: readonly Crew[];
export const CLOTHES: readonly Clothes[];
export const CREW_FROM: number;
export const MIX_FROM: number;
export function crewsOf(seed: number, wave: number, clothes?: Clothes): Crew[];
