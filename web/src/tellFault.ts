/**
 * A fault that is caught where it happens, so that the rest goes on (a message of the server, a part of a picture, a step
 * of the start), told all the same: the game's report of its own faults (ui/faultReport.ts) hears only what nobody
 * caught, so these broke things for a player and nobody ever knew. `where` says what failed, each once a visit, so a
 * fault that comes back with every picture or message makes one report; the reporter's own limits come on top of that.
 */
const told = new Set<string>();

/** A fetch that failed or was stopped: the network's, not a fault of the game. In the console, never in a report. */
export function ofTheNetwork(e: unknown): boolean {
  return e instanceof Error && (e.name === 'AbortError' || e.name === 'TimeoutError' || /fetch|network|load failed|dynamically imported/i.test(e.message));
}

/**
 * What an error says, without the values it repeats. A message handler works with names and chat lines, and a browser puts the
 * value it stumbled over in its message ("Unexpected token 'H', "Hello Ann" is not valid JSON"). The stack says where.
 */
export function withoutValues(message: string): string {
  if (/'in' operator/.test(message)) return "Cannot use 'in' operator";
  return message
    .replace(/(regular expression:? ).*/is, '$1…')
    .replace(/"[^]*"/, '"…"')
    .replace(/(^|[\s(])'[^]*'/, "$1'…'");
}

/** Hands `e` to the browser as an error nobody caught (its console and every listener for errors), without stopping what runs. */
function raise(e: Error): void {
  if (typeof reportError === 'function') reportError(e);
  else setTimeout(() => { throw e; });
}

export function tellFault(where: string, err: unknown, out: { raise: (e: Error) => void; log: (...args: unknown[]) => void } = { raise, log: console.error }): void {
  if (told.has(where)) return;
  told.add(where);
  if (ofTheNetwork(err)) return out.log(where, err);
  const e = err instanceof Error ? err : null;
  const say = new Error(`${where}: ${withoutValues(e ? `${e.name}: ${e.message}` : typeof err)}`);
  // The places of the error itself. A browser that begins a stack with the message (Chrome, Edge) has it there as well.
  if (e?.stack) say.stack = e.stack.startsWith(String(e)) ? `${String(say)}${e.stack.slice(String(e).length)}` : e.stack;
  out.raise(say);
}
