/** The rules of who plays (start.ts), apart from the page so that node tests them. */

/**
 * Whether the game follows a change of the account (main.ts followAccount): somebody joins, or somebody who was in leaves.
 * A refused join (no name, the 13+ box, a full server) only has something to say: nobody was in, so nobody leaves. It ran
 * the whole goodbye all the same: the game you played alone was cleared, the horses and bikes went back, the weather too.
 */
export const gameFollows = (account: object | null, was: object | null): boolean => account !== null || was !== null;

/**
 * The session from before (its cookie), asked for on arrival (/api/me). The answer can take seconds, and the player types a
 * name and joins meanwhile, or logs in: a late answer then counts for nothing. It put the old name back, or nobody at all
 * while the server had them in. A join on its way is waited for: refused, the session from before still welcomes them back.
 */
export async function sessionFromBefore<A>(answer: Promise<A>, page: {
  /** The join on its way, if any (it never rejects) */
  joining: () => Promise<unknown> | null;
  /** Somebody is in: joined or logged in */
  isIn: () => boolean;
  /** How often somebody left */
  left: () => number;
  welcome: (account: A) => void;
  /** No session from before. `late`: somebody came or left meanwhile, so nothing on the page may change for it. */
  nobody: (late: boolean) => void;
}): Promise<void> {
  const left = page.left();
  const account = await answer.catch(() => null);
  await page.joining();
  const late = page.isIn() || page.left() !== left;
  if (!account) page.nobody(late);
  else if (!late) page.welcome(account);
}
