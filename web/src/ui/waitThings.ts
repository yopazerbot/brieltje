/**
 * What the way to the village points out while the game loads (ui/waitStep.ts): three things to look out for. First what is on
 * now, the Christmas market or else the square; then two more, other ones at every start, so whoever plays often sees more
 * of what there is. The pictures and the words are the board's of things to do (ui/thingsBoard.ts).
 */
import type { PlainKey } from '../i18n';
import { marketNow, seasonNow } from '../world/season';

export interface Thing {
  /** public/things/<picture>.webp */
  picture: string;
  title: PlainKey;
  lead: PlainKey;
}
const thing = <K extends string>(picture: string, id: K): Thing => ({ picture, title: `todo.${id}.title` as PlainKey, lead: `todo.${id}.lead` as PlainKey });

/** What is on at the square. */
const square = (): Thing => (marketNow() ? thing('market', 'market') : seasonNow().christmas ? { ...thing('square-christmas', 'square'), lead: 'todo.square.leadXmas' } : thing('square', 'square'));
/** Walking about: places to see. In a fight: what there is to do there. (The gnomes' line has a number in it; they are left out.) */
const WALK = [thing('roofs', 'roofs'), thing('church', 'church'), thing('ride', 'ride'), thing('sparrenhof', 'sparrenhof'), thing('playground', 'school'), thing('cafe', 'cafe'), thing('jumps', 'jumps')];
const FIGHT = [thing('spirit', 'spirit'), thing('roofs', 'roofs'), thing('heli', 'heli'), thing('ride', 'ride')];
const ZOMBIES = [thing('zombies', 'zombies')];

/** Two of `list`, never the same one twice: `at` (0 to 1) says which. */
export function two<T>(list: readonly T[], at: number): T[] {
  const n = list.length;
  const pair = Math.min(n * (n - 1) - 1, Math.floor(at * n * (n - 1)));
  const i = pair % n;
  return [list[i], list[(i + 1 + Math.floor(pair / n)) % n]];
}

/** Which ones: the same as long as the page is open, others at the next start. */
const turn = Math.random();

export const waitThings = (zombies: boolean, casual: boolean, at = turn): Thing[] => (zombies ? ZOMBIES : [square(), ...two(casual ? WALK : FIGHT, at)]);

/** Every picture the next step can show, whatever is picked. */
export const waitPictureNames = (at = turn): string[] => [...new Set([...waitThings(false, true, at), ...waitThings(false, false, at), ...ZOMBIES].map((x) => x.picture))];
