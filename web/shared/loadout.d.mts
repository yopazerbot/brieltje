// Types for loadout.mjs (the guns a player starts with, shared with the server).

export function startingWeapons(extra?: string[], zombies?: boolean): string[];
export function gunInHand(had: string, sides?: boolean): string;
