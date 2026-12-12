/**
 * Who has their hands up: a player an officer took in (the server's `arrest`, world/police.ts), for the cuffs' time.
 * Their figure on every page raises both hands over the head (net/swat.ts Pose.handsUp) and lowers them when the time
 * is up, as they come back at a start place. Only names and times: no figure, no texture, nothing to load.
 */
const until = new Map<string, number>();

/** `name` (as the server spells it) is in cuffs for `ms` from now. */
export function raiseHands(name: string, ms: number): void {
  const now = performance.now();
  for (const [n, t] of until) if (t <= now) until.delete(n); // old ones go
  until.set(name.toLowerCase(), now + Math.max(0, Math.min(5000, ms)));
}

/** Whether `name`'s hands are up now. */
export function handsUp(name: string): boolean {
  if (!until.size) return false;
  const t = until.get(name.toLowerCase());
  return t !== undefined && performance.now() < t;
}

/** The connection changed: nobody is in cuffs any more. */
export function clearHands(): void {
  until.clear();
}
