/**
 * How the hidden party in the church stands (toys/churchParty.ts says so once a frame), for whoever dances there (toys/dance.ts)
 * and for the use key's line (toys/play.ts): whether there is dancing, from the first beat on, and when that was (s, the page's clock).
 */
export const churchNow: { on: boolean; since: number | null } = { on: false, since: null };
