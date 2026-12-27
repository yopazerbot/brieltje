/**
 * A long build that several ask for: they all wait for the same one. One that failed before it changed anything is
 * forgotten, and the next call tries again. Once it has begun to change what it works on (it says so: `begun`) a failure is
 * kept: a second build on half changed data puts everything in twice (the village: its trees, blocks and lamps). A reload of
 * the page starts clean. `failed` hears of it, with whether another try is any use.
 */
export function buildOnce(build: (begun: () => void) => Promise<void>, failed: (err: unknown, again: boolean) => void): (asked?: boolean) => Promise<void> {
  let job: Promise<void> | null = null;
  let changed = false;
  let lost: { err: unknown } | null = null;
  /** `asked`: a player asks for it now (a trip, a game), and hears it again when it failed for good. */
  return (asked = false) => {
    if (lost && asked) failed(lost.err, false);
    return (job ??= build(() => { changed = true; }).catch((err: unknown) => {
      if (changed) lost = { err };
      else job = null;
      failed(err, !changed);
      throw err;
    }));
  };
}
