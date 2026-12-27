// A file fetched once for everyone who asks for it, and again a while after a try that failed.

/** ms after a download that failed before the next try (as Santa's: world/santa.ts). */
export const TRY_AGAIN = 30_000;

/** `get`, and once more a moment later when it fails: for what is built one time at the start, where a later try has no place to go. */
export async function twice<T>(get: () => Promise<T>, wait = 1000): Promise<T> {
  try {
    return await get();
  } catch {
    await new Promise((r) => setTimeout(r, wait));
    return get();
  }
}

/** A file fetched once for everyone who asks for it (keptFile). */
export interface KeptFile<T> {
  /** As it stands: the file or its failure, for who goes on without it. A failure isn't kept: who asks `TRY_AGAIN` later gets a new try. */
  now(): Promise<T>;
  /** The file, however many tries it takes: for who puts it in the world when it comes. Never awaited by the start of the game. */
  when(): Promise<T>;
}

/**
 * A model or another file that is fetched the first time someone asks (`get`), and then kept. A `Promise` kept as it is
 * keeps a failure too: one lost connection, and the horses, the dog or a kind of car stayed away until the page was loaded again.
 */
export function keptFile<T>(get: () => Promise<T>): KeptFile<T> {
  let job: Promise<T> | null = null;
  let again = Infinity; // when a failed job may be tried again (performance.now()); Infinity while it runs or once it is in
  let coming: Promise<T> | null = null;
  const now = (): Promise<T> => {
    if (job && performance.now() < again) return job;
    again = Infinity;
    job = get();
    job.catch(() => (again = performance.now() + TRY_AGAIN));
    return job;
  };
  const come = async (): Promise<T> => {
    for (;;) {
      try {
        return await now();
      } catch {
        await new Promise((r) => setTimeout(r, Math.max(100, again - performance.now())));
      }
    }
  };
  return { now, when: () => (coming ??= come()) };
}
