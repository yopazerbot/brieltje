/**
 * What the zombies look like: the plain figures every page has (Low), the real-looking ones (world/horde.ts), and in place of
 * either the beach crew (world/beach.ts, on Low world/beachLow.ts), which the host can switch on in the part of a game night for
 * 16 and older. Each has files of its own, fetched when it is first wanted.
 */
export type Look = 'plain' | 'real' | 'beach' | 'beachLow';

/** Which they have now, `now` being the one they had: the one they should have, or while a file is missing what stands in for it.
 * The beach crew only while it is on. As long as that one is on its way no other comes in between: they change once, not twice. */
export function lookNow(now: Look, low: boolean, beach: boolean, is: (look: Look) => 'there' | 'coming' | undefined): Look {
  const order: Look[] = [...(beach ? [low ? 'beachLow' : 'beach'] as const : []), ...(low ? [] : ['real'] as const), 'plain'];
  const best = order.find((l) => is(l) === 'there') ?? 'plain';
  return best !== order[0] && is(order[0]) === 'coming' && order.includes(now) ? now : best;
}
