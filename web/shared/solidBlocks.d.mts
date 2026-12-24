import type { Prism } from '../src/world/houseData';

export function solidBlock<T extends Prism>(p: T): T;
export function solidBlocks(prisms?: readonly Prism[], walls?: readonly Prism[]): Prism[];
export function solidVillage<V extends { prisms?: Prism[]; walls?: Prism[] }>(village: V): V;
