/** The rules of who plays (start.ts), apart from the page so that node tests them. */

/**
 * Whether the game follows a change of the account (main.ts followAccount): somebody joins, or somebody who was in leaves.
 * A refused join (no name, the 13+ box, a full server) only has something to say: nobody was in, so nobody leaves. It ran
 * the whole goodbye all the same: the game you played alone was cleared, the horses and bikes went back, the weather too.
 */
export const gameFollows = (account: object | null, was: object | null): boolean => account !== null || was !== null;
