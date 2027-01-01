// The insides of the locked homes, from the private data (server/privateData.mjs), for the game server and the
// unlock call. Without them (no key, a plain clone, CI) the homes have a shell only: no inside, so nothing to walk in, and
// they stay locked. That is logged once, without a name of any file.
//
// Nothing here goes to a page except through `pack` (the unlock call and GET /api/home/:id/inside, checked for the right
// there), `roomsFor` (GET /api/home/:id/rooms, the same check) and `furniture` of the layout (the game server filters it per
// recipient).
import { privateData } from './privateData.mjs';
import { PACK_IDS, packOf, ROOM_FILES, WALK_IN_FILES } from '../shared/insideData.mjs';
import { pieceHomeAt } from '../shared/homes.mjs';

function readJson(name) {
  const b = privateData.get(name);
  if (!b) return null;
  try {
    return JSON.parse(b.toString('utf8'));
  } catch {
    console.log(JSON.stringify({ event: 'private-data-unreadable' })); // never the name or the contents
    return null;
  }
}

const inside = readJson('house_inside.json');
const walkIns = Object.fromEntries(Object.entries(WALK_IN_FILES).map(([id, name]) => [id, readJson(name)]));

/** The starting layout of the furniture ({ version, restore, pieces: [item, x, y, z, yaw][] }), or null. */
const extras = readJson('extras.json'); // { layout, spawns, pickups }
export const defaultLayout = extras?.layout ?? null;

/** The bytes of one home's rooms with their light (tools/home_pack.py), or null: a name from ROOM_FILES, never one a page sent. */
export const roomsFor = (id) => (Object.hasOwn(ROOM_FILES, id) ? privateData.get(ROOM_FILES[id]) : null);

/**
 * home id -> its pack (only the homes whose inside is there). A pack also carries the starting pieces of its home (for a
 * page playing alone, which keeps its furniture itself), the layout's restore number, and `lit` when there is more to ask
 * for: its rooms with their light (roomsFor).
 */
const PACKS = new Map(PACK_IDS.flatMap((id) => {
  const pack = packOf(id, inside, walkIns);
  if (!pack) return [];
  // What stands in no home stands on the main house's terraces and in its garden: the layout is the main house's. Without this a page
  // playing alone had an empty roof terrace.
  const furniture = (defaultLayout?.pieces ?? []).filter(([, x, y, z]) => (pieceHomeAt(x, z, y) ?? 'house') === id);
  return [[id, { ...pack, furniture, layoutRestore: defaultLayout?.restore ?? 0, ...(roomsFor(id) ? { lit: true } : {}) }]];
}));
if (PACKS.size < PACK_IDS.length) console.log(JSON.stringify({ event: 'insides-missing', have: PACKS.size, of: PACK_IDS.length }));

/** One home's pack, or null. */
export const packFor = (id) => PACKS.get(id) ?? null;
/** The packs of the main house and the bungalow, for the server's own house data (shared/insideData.mjs mergeHouse). */
export const housePacks = () => [PACKS.get('house'), PACKS.get('bungalow')].filter(Boolean);
