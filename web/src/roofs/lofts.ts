import climbs from '../../shared/climbs.json';
import { loftsAt, type Lofts, type LoftsData } from '../../shared/lofts.mjs';
import type { ClimbSpec } from '../../shared/climbs.mjs';
import lofts from '../../shared/lofts.json';

/** The floors on a Zombies place's roofs and the zombies' ways up to them, for a game played alone (fetched as it begins; together the server has them). */
export const roofsOf = (id: string): Lofts | null => loftsAt(id, lofts as LoftsData, climbs as unknown as { places: Record<string, ClimbSpec[]> });
