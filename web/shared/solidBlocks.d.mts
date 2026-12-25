import type { Prism } from '../src/world/houseData';

export function solidBlock<T extends Prism>(p: T): T;
export function solidBlocks(prisms?: readonly Prism[], walls?: readonly Prism[]): Prism[];
export function ownBlocks<T extends Pick<Prism, 'p' | 'y0' | 'y1'>>(blocks: readonly T[], walls: readonly Pick<Prism, 'p' | 'y0' | 'y1'>[]): T[];
export function solidVillage<V extends { prisms?: Prism[]; walls?: Prism[] }>(village: V): V;
