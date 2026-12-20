// The homes' data for the tests: the public shell, and the private inside when web/.private/ holds it (a development PC,
// not a cloud clone or CI). Tests that need the inside use `HAVE_PRIVATE` to skip with a message. Holds no data of its own.
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { registerDoors } from './homes.mjs';
import { mergeHouse, PACK_IDS, packOf, WALK_IN_FILES } from './insideData.mjs';

const WEB = fileURLToPath(new URL('..', import.meta.url));
const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'));
const privateFile = (name) => {
  const path = `${WEB}.private/${name}`;
  return existsSync(path) ? readJson(path) : null;
};

export const shell = readJson(`${WEB}src/data/house_shell.json`);
export const endShell = readJson(`${WEB}src/data/molenhoek_end_shell.json`);
export const brickShell = readJson(`${WEB}src/data/kapellenhoek_home_shell.json`);
export const friendsShell = readJson(`${WEB}src/data/friends_house_shell.json`);
export const home6Shell = readJson(`${WEB}src/data/molenhoek_home_shell.json`);
export const inside = privateFile('house_inside.json');
export const endInside = privateFile(WALK_IN_FILES.molenhoek_end);
export const brickInside = privateFile(WALK_IN_FILES.kapellenhoek_home);
export const friendsInside = privateFile(WALK_IN_FILES.friends_house);
export const home6Inside = privateFile(WALK_IN_FILES.molenhoek_home);
export const HAVE_PRIVATE = !!(inside && endInside && brickInside && friendsInside && home6Inside);
export const SKIP = HAVE_PRIVATE ? false : 'web/.private/ is absent (cloud clone or CI): this check needs the private inside';

/** The packs as a page gets them. */
export const packs = PACK_IDS.map((id) => packOf(id, inside, { molenhoek_end: endInside, kapellenhoek_home: brickInside, friends_house: friendsInside, molenhoek_home: home6Inside })).filter(Boolean);
for (const p of packs) registerDoors(p.id, p.doors.map((d) => d.id));

/** The shell with the main house's and the bungalow's insides (the server's house data). */
export const house = mergeHouse(shell, packs.filter((p) => !Object.hasOwn(WALK_IN_FILES, p.id)));
/** A walked-into house: the shell, and its inside's doors and rooms when there. */
const walkIn = (s, i) => ({ ...s, doors: [...s.doors, ...(i?.doors ?? [])], rooms: i?.rooms ?? [] });
/** The end house. */
export const end = walkIn(endShell, endInside);
/** The brick house on Kapellenhoek. */
export const brick = walkIn(brickShell, brickInside);
/** The friends' house west of Briel. */
export const friends = walkIn(friendsShell, friendsInside);
/** Home 6 on Molenhoek. */
export const home6 = walkIn(home6Shell, home6Inside);
/** What the private files hold besides the packs (spawns and pickups inside the homes). */
const extras = privateFile('extras.json');
export const spawnsInside = extras?.spawns ?? [];
export const pickupsInside = extras?.pickups ?? [];
